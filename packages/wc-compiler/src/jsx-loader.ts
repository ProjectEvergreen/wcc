// https://nodejs.org/api/esm.html#esm_loaders
import * as acorn from 'acorn';
import { generate } from 'astring';
import fs from 'fs';
// ideally we can eventually adopt an ESM compatible version of this plugin
// https://github.com/acornjs/acorn-jsx/issues/112
// but it does have a default export?
import jsx from '@projectevergreen/acorn-jsx-esm';
import { transform } from 'sucrase';
import * as ast from './jsx-ast-utils.js';
import { Signal } from 'signal-polyfill';
import { html } from 'parse5';
import type * as E from 'estree-jsx';
import type { DefaultTreeAdapterTypes as H } from 'parse5';
import type { ResolveHook, LoadHook } from 'node:module';
import type { PathOrFileDescriptor } from 'node:fs';
import type { base as acornWalkBase } from 'acorn-walk';

// expose global Signal polyfill to SSR environment
(globalThis as typeof globalThis & { Signal: typeof Signal }).Signal = Signal;

const jsxRegex = /\.(jsx)$/;
const tsxRegex = /\.(tsx)$/;

// Provide the JSX parser and walker, e.g. `getParser(new URL('./counter.tsx', import.meta.url))`.
export function getParser(moduleURL: URL):
  | {
      parser: typeof acorn.Parser;
      config: typeof acornWalkBase & { JSXElement: () => void; JSXFragment: () => void };
    }
  | undefined {
  const ext = moduleURL.pathname.split('.').pop();
  const isJSX = ext === 'jsx' || ext === 'tsx';

  if (!isJSX) {
    return;
  }

  return {
    parser: acorn.Parser.extend(jsx()),
    config: {
      // https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
      ...ast.baseWalker,
      JSXElement: () => {},
      JSXFragment: () => {},
    },
  };
}

// Read an identifier's name, e.g. the AST for `count` or the JSX tag `span` yields its name.
function identifierName(node: E.Node | null | undefined): string | undefined {
  return node?.type === 'Identifier' || node?.type === 'JSXIdentifier' ? node.name : undefined;
}

// signal-style reads, e.g. `count.get()` or `this.count.get()`.
function isSignalRead(node: E.Node | null | undefined): node is E.CallExpression & {
  callee: E.MemberExpression & { property: E.Identifier };
} {
  return (
    node?.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'get'
  );
}

type ReactiveAttribute = E.JSXAttribute & {
  name: E.JSXIdentifier;
  value: E.JSXExpressionContainer & {
    expression: E.CallExpression & { callee: E.MemberExpression & { property: E.Identifier } };
  };
};

// signal-backed JSX attribute, e.g. `<span title={label.get()} />`.
function isReactiveAttribute(
  attribute: E.JSXAttribute | E.JSXSpreadAttribute,
): attribute is ReactiveAttribute {
  return (
    attribute.type === 'JSXAttribute' &&
    attribute.name.type === 'JSXIdentifier' &&
    attribute.value?.type === 'JSXExpressionContainer' &&
    isSignalRead(attribute.value.expression)
  );
}

// Extract the signal name, e.g. `count.get()` and `this.count.get()` both yield `count`.
function getSignalName(
  node: E.CallExpression & { callee: E.MemberExpression },
): string | undefined {
  const object = node.callee.object;
  if (object.type === 'MemberExpression' && object.object.type === 'ThisExpression') {
    return identifierName(object.property);
  }
  return identifierName(object);
}

// Track component properties, e.g. `this.count = 0`, `const count = this.count`, or `const { count } = this`.
// TODO: track branch-local aliases and conditional initialization with scope-aware control-flow analysis.
// https://github.com/ProjectEvergreen/wcc/issues/311
function findThisReferences(
  context: 'render' | 'constructor',
  statement: E.Statement,
): Array<string | E.VariableDeclarator> {
  const references: Array<string | E.VariableDeclarator> = [];

  if (context === 'constructor' && statement.type === 'ExpressionStatement') {
    const expression = statement.expression;

    if (
      expression.type === 'AssignmentExpression' &&
      expression.left.type === 'MemberExpression' &&
      expression.left.object.type === 'ThisExpression'
    ) {
      const name = identifierName(expression.left.property);

      if (name) references.push(name);
    }
  } else if (context === 'render' && statement.type === 'VariableDeclaration') {
    for (const declaration of statement.declarations) {
      const { init, id } = declaration;

      if (init?.type === 'MemberExpression' && init.object.type === 'ThisExpression') {
        const name = identifierName(init.property);

        if (name) references.push(name);
      } else if (init?.type === 'ThisExpression' && id.type === 'ObjectPattern') {
        for (const property of id.properties) {
          if (property.type === 'Property') {
            const name = identifierName(property.key);

            if (name) references.push(name);
          }
        }
      } else {
        // Keep derived declarations for the later signal-analysis pass.
        references.push(declaration);
      }
    }
  }
  return references;
}

// Fragments group siblings without introducing a DOM node or selector level.
// e.g. the children of <div><span>A</span><><span>B</span><><span>C</span></></></div>
// flattens to [<span>A</span>, <span>B</span>, <span>C</span>]
function flattenJsxChildren(children: E.JSXElement['children']): E.JSXElement['children'] {
  return children.flatMap((child) =>
    child.type === 'JSXFragment' ? flattenJsxChildren(child.children) : [child],
  );
}

// Create HTML nodes from JSX, e.g. `<p>{count}</p>` becomes an element with an interpolation marker.
function createHtmlTreeFromJsx(
  element: E.JSXElement['children'][number],
  template: ast.HtmlTemplateLiteralBuilder,
  parent: H.ParentNode = ast.createHtmlFragment(),
  context?: JsxCompilationContext,
  hasShadowRoot = false,
  currentDepth = 1,
  bindListeners = true,
): H.ParentNode {
  const { type } = element;

  if (type === 'JSXFragment') {
    for (const child of element.children) {
      createHtmlTreeFromJsx(
        child,
        template,
        parent,
        context,
        hasShadowRoot,
        currentDepth,
        bindListeners,
      );
    }
  }

  if (type === 'JSXElement') {
    const { openingElement } = element;
    if (openingElement.name.type !== 'JSXIdentifier') return parent;
    const node = ast.createHtmlElement(openingElement.name.name);
    const innerHtml = openingElement.attributes.find(
      (attribute) =>
        attribute.type === 'JSXAttribute' &&
        attribute.name.type === 'JSXIdentifier' &&
        attribute.name.name === 'innerHTML',
    );

    if (innerHtml) {
      const hasChildren = element.children.some(
        (child) =>
          !(child.type === 'JSXText' && child.value.trim() === '') &&
          !(
            child.type === 'JSXExpressionContainer' &&
            child.expression.type === 'JSXEmptyExpression'
          ),
      );
      if (hasChildren) throw new Error('JSX innerHTML cannot be combined with children.');
      if (ast.isVoidHtmlElement(node.tagName)) {
        throw new Error(`JSX innerHTML cannot be used on void element <${node.tagName}>.`);
      }
    }

    ast.appendHtmlChild(parent, node);

    for (const attribute of openingElement.attributes) {
      if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier') continue;
      const { name } = attribute.name;
      const { value } = attribute;
      const expression = value?.type === 'JSXExpressionContainer' ? value.expression : value;

      // WCC's innerHTML prop inserts unescaped child markup instead of emitting an HTML attribute.
      if (name === 'innerHTML') {
        if (!expression || expression.type === 'JSXEmptyExpression') {
          throw new Error('JSX innerHTML requires a value.');
        }
        // A quoted JSX attribute's raw source still contains entities; its value is decoded.
        const content =
          value?.type === 'Literal'
            ? {
                ...value,
                value: ast.createHtmlLiteralAttributes(name, value, true)[0].value,
                raw: undefined,
              }
            : expression;
        ast.appendHtmlChild(node, ast.createHtmlTextNode(template.expression(content, 'raw')));
      } else if (name.startsWith('on')) {
        // Save `onclick={this.#increment}` as a callback AST. Its marker identifies the target
        // after parse5 applies HTML parsing rules; listener statements are emitted after mounting.
        if (value?.type === 'JSXExpressionContainer') {
          const { expression } = value;
          if (!bindListeners) {
            const hasPrivateReference = (value: unknown): boolean =>
              value !== null &&
              typeof value === 'object' &&
              (('type' in value && value.type === 'PrivateIdentifier') ||
                Object.values(value).some((child) =>
                  Array.isArray(child)
                    ? child.some(hasPrivateReference)
                    : hasPrivateReference(child),
                ));
            if (hasPrivateReference(expression)) {
              // TODO: Preserve private callbacks and their captured values in saved JSX and helper returns.
              // https://github.com/ProjectEvergreen/wcc/issues/306
              // https://github.com/ProjectEvergreen/wcc/issues/307
              throw new Error(
                'Private event handlers in saved JSX or helper returns are not supported.',
              );
            }
            if (expression.type === 'ArrowFunctionExpression') {
              node.attrs.push(
                ast.createHtmlAttribute(
                  name,
                  template.inlineHandler((depth) =>
                    ast.generateInlineEventHandler(expression, depth, hasShadowRoot),
                  ),
                ),
              );
            } else if (
              ast.generateEventHandler(expression, currentDepth, hasShadowRoot) !== undefined
            ) {
              node.attrs.push(
                ast.createHtmlAttribute(
                  name,
                  template.inlineHandler((depth) =>
                    ast.generateEventHandler(expression, depth, hasShadowRoot),
                  ),
                ),
              );
            }
          } else if (expression.type !== 'JSXEmptyExpression') {
            const marker = template.handler(name, expression);
            if (marker) node.attrs.push(ast.createHtmlAttribute(name, marker));
          }
        }
      } else if (!expression) {
        // A valueless attribute such as `<button disabled>` is serialized as a boolean attribute.
        node.attrs.push(ast.createHtmlAttribute(name));
      } else if (expression.type === 'Literal') {
        // Literal JSX values (e.g. `title="&amp;"` or `hidden={false}`) can be serialized now.
        node.attrs.push(
          ...ast.createHtmlLiteralAttributes(name, expression, value?.type === 'Literal'),
        );
      } else if (expression.type !== 'JSXEmptyExpression') {
        // Keep dynamic values such as `title={this.#label}` as AST for runtime interpolation and escaping.
        node.attrs.push(
          ast.createHtmlAttribute(name, template.expression(expression, 'attribute')),
        );
      }
    }

    if (!innerHtml) {
      for (const child of element.children) {
        createHtmlTreeFromJsx(
          child,
          template,
          node,
          context,
          hasShadowRoot,
          currentDepth + 1,
          bindListeners,
        );
      }
    }
  }

  if (type === 'JSXText') {
    ast.appendHtmlChild(
      parent,
      ast.createHtmlTextNode(element.raw, 'tagName' in parent ? parent.tagName : undefined),
    );
  }

  if (type === 'JSXExpressionContainer' && element.expression.type !== 'JSXEmptyExpression') {
    const parentTag = 'tagName' in parent ? parent.tagName : '';
    const raw = html.hasUnescapedText(parentTag, true);
    const expression = context
      ? raw
        ? (compileJsxValueExpressions(
            element.expression,
            context,
            hasShadowRoot,
            currentDepth,
          ) as E.Expression)
        : compileJsxChildExpression(element.expression, context, hasShadowRoot, currentDepth)
      : element.expression;
    // Keep `{items.map(...)}` as an AST expression while parse5 handles the surrounding HTML.
    // E.g. `<tbody>{rows}</tbody>` temporarily contains `<!--wcc-expression-0-end-->`.
    const slot = template.expression(expression, context || raw ? 'raw' : 'text');
    ast.appendHtmlChild(
      parent,
      raw || parentTag === 'textarea' || parentTag === 'title'
        ? ast.createHtmlTextNode(slot, parentTag)
        : ast.createHtmlChildSlot(slot),
    );
  }
  return parent;
}

// State for compiling one module; this object is not emitted into the generated JavaScript.
// E.g. remember a `$$wccChild(title)` CallExpression so it can later become `Posts.$$wccChild(title)`.
interface JsxCompilationContext {
  markupFunctionName: string;
  childNormalizerName: string;
  moduleContents: string;
  needsMarkupWrapper: boolean;
  childNormalizerCalls: E.CallExpression[];
  escapeHtml?: (expression: E.Expression, context: 'text' | 'attribute') => E.Expression;
  moduleEscapeHelperName: string;
  needsModuleEscapeHelper: boolean;
  loopEvents?: LoopEventContext;
}

// Nested render expressions share a callback registry while retaining their lexical bindings.
// e.g. `items.map(item => <button onclick={() => this.#select(item.id)} />)` registers
// one callback per item in `$evBindings`, with a marker index identifying each button.
interface LoopEventContext {
  registryName: string;
  registerName: string;
  markerName: string;
  templates: Set<E.TemplateLiteral>;
  used: boolean;
}

// Find registrations even inside nested loops, e.g.
// `rows.map(row => row.items.map(item => $evRegister(handlers)))` still needs a DSD binding pass.
function containsLoopRegistration(value: unknown, registerName: string): boolean {
  if (!value || typeof value !== 'object') return false;
  const node = value as E.Node;
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === registerName
  )
    return true;
  return Object.values(value).some((child) =>
    Array.isArray(child)
      ? child.some((value) => containsLoopRegistration(value, registerName))
      : containsLoopRegistration(child, registerName),
  );
}

// DSD needs the same per-item callbacks as a normal render, but already has the markup.
// Clone the compiled loop, replacing only generated HTML templates with registration expressions.
// e.g. a generated `<button data-wcc-ev-...="${$evRegister(handlers)}">${label}</button>`
// becomes `($evRegister(handlers), '')`: collect callbacks without evaluating the label or HTML.
// Authored locals such as `const id = item.id` keep their values and lexical scope.
function compileLoopBindingsOnly(
  node: E.Node,
  context: JsxCompilationContext,
  events: LoopEventContext,
): E.Node {
  if (node.type === 'TemplateLiteral' && events.templates.has(node)) {
    const expressions = node.expressions
      .filter((expression) => containsLoopRegistration(expression, events.registerName))
      .map((expression) => compileLoopBindingsOnly(expression, context, events) as E.Expression);
    return expressions.length
      ? {
          type: 'SequenceExpression',
          expressions: [...expressions, { type: 'Literal', value: '', raw: "''" }],
        }
      : { type: 'Literal', value: '', raw: "''" };
  }
  // Child serialization and JSX-value wrapping are unnecessary when only collecting callbacks.
  // e.g. `$$wccChild([$$wccMarkup(buttonTemplate)])` becomes an array of registrations.
  if (
    node.type === 'CallExpression' &&
    (context.childNormalizerCalls.includes(node) ||
      (node.callee.type === 'Identifier' && node.callee.name === context.markupFunctionName))
  ) {
    return compileLoopBindingsOnly(node.arguments[0] as E.Expression, context, events);
  }
  const copy = { ...node } as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(copy)) {
    if (Array.isArray(value))
      copy[key] = value.map((child) =>
        child?.type ? compileLoopBindingsOnly(child, context, events) : child,
      );
    else if (value && typeof value === 'object' && 'type' in value)
      copy[key] = compileLoopBindingsOnly(value as E.Node, context, events);
  }
  return copy as unknown as E.Node;
}

// Compiled modules share this marker so an imported JSX helper's values retain their identity.
// `Symbol.for(...)` uses the same symbol across modules without a shared runtime import.
const jsxMarkupSymbol = 'wc-compiler.jsx-markup';

// Build the child serializer function, e.g. `{post.summary}` becomes `Posts.$$wccChild(post.summary)`.
// It escapes ordinary text (`'<reply>'` -> '&lt;reply&gt;') and joins array children without commas.
function createJsxChildSerializer(
  name: string,
  escapeReference: E.Expression,
  reference: E.Expression = ast.createIdentifier(name),
): E.FunctionExpression {
  // Recognize JSX from this module or an imported helper before escaping ordinary objects.
  // E.g. `[makeHeading(), '<b>text</b>']` preserves the heading markup and escapes the string.
  // Parse this function source into an ESTree Program; parsing does not execute the body.
  // Its FunctionExpression is later emitted as `static $$wccChild(value) { ... }`, which runs
  // during normal server/browser rendering, e.g. `Posts.$$wccChild(children)`.
  const program = ast.parseModule(`(function ${name}(value) {
    if (value == null || typeof value === 'boolean') return '';
    if (Array.isArray(value)) return value.map(${name}).join('');
    if (typeof value === 'object' && value[Symbol.for('${jsxMarkupSymbol}')] === true) return value.html;
    return escapeHtml(\`\${value}\`);
  });`);
  const normalize = (program.body[0] as E.ExpressionStatement).expression as E.FunctionExpression;
  // Rewrite the recursive function reference, e.g. `value.map($$wccChild)` ->
  // `value.map(Posts.$$wccChild)`, so passing the method as a callback does not depend on `this`.
  // Ordinary values share the HTML helper: `return Posts.$$escapeHtml(`${value}`)`.
  // Keep string coercion after the array, empty-child and JSX-markup checks above.
  const replaceReferences = (node: E.Node): E.Node => {
    if (node.type === 'Identifier' && node.name === name) return structuredClone(reference);
    if (node.type === 'Identifier' && node.name === 'escapeHtml')
      return structuredClone(escapeReference);
    const fields = node as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(fields)) {
      if (Array.isArray(value))
        fields[key] = value.map((child) => (child?.type ? replaceReferences(child) : child));
      else if (value && typeof value === 'object' && 'type' in value)
        fields[key] = replaceReferences(value as E.Node);
    }
    return node;
  };
  replaceReferences(normalize.body);
  return normalize;
}

// Distinguish JSX callbacks (`post => <li>{post.title}</li>`) from data callbacks (`post => post.title`).
function containsJsx(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if ('type' in value && (value.type === 'JSXElement' || value.type === 'JSXFragment')) return true;
  return Object.values(value).some((child) =>
    Array.isArray(child) ? child.some(containsJsx) : containsJsx(child),
  );
}

// Conditional markup can change sibling counts even when its condition is constant.
function containsDynamicJsx(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (
    'type' in value &&
    (value.type === 'ConditionalExpression' ||
      value.type === 'LogicalExpression' ||
      value.type === 'JSXExpressionContainer') &&
    containsJsx(value)
  )
    return true;
  return Object.values(value).some((child) =>
    Array.isArray(child) ? child.some(containsDynamicJsx) : containsDynamicJsx(child),
  );
}

function validateReactiveTextChildren(children: E.JSXElement['children']): void {
  if (
    children.some(
      (child) => child.type === 'JSXExpressionContainer' && isSignalRead(child.expression),
    ) &&
    children.some(
      (child) => child.type === 'JSXExpressionContainer' && containsJsx(child.expression),
    )
  ) {
    throw new Error(
      'Reactive text cannot share a parent with dynamic JSX. Wrap the signal read in its own element.',
    );
  }
}

// Compile a child expression, e.g. `{title}` -> `${Posts.$$wccChild(title)}`.
// JSX elements become templates; `.map()` / `.flatMap()` expressions use compileJsxChildLoop.
function compileJsxChildExpression(
  node: E.Expression,
  context: JsxCompilationContext,
  hasShadowRoot: boolean,
  depth: number,
): E.Expression {
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    return compileJsxTemplate(node, context, hasShadowRoot, depth);
  }
  const loop = compileJsxChildLoop(node, context, hasShadowRoot, depth);
  if (loop) return loop;
  const call = ast.createCallExpression(ast.createIdentifier(context.childNormalizerName), [
    compileJsxValueExpressions(node, context, hasShadowRoot, depth) as E.Expression,
  ]);
  context.childNormalizerCalls.push(call);
  return call;
}

// Lower a direct child map into template-returning callbacks plus a join:
// `{posts.map(post => <li>{post.title}</li>)}` ->
// `${posts.map(post => `<li>${Posts.$$wccChild(post.title)}</li>`).join('')}`.
function compileJsxChildLoop(
  node: E.Expression,
  context: JsxCompilationContext,
  hasShadowRoot: boolean,
  depth: number,
): E.CallExpression | undefined {
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    ['map', 'flatMap'].includes(identifierName(node.callee.property) ?? '')
  ) {
    const callback = node.arguments[0];
    if (
      callback &&
      (callback.type === 'ArrowFunctionExpression' || callback.type === 'FunctionExpression') &&
      !callback.async
    ) {
      // `posts.map(post => post.title)` stays a data map, wrapped in `Posts.$$wccChild(...)`.
      // A callback returning `<li>...</li>` instead returns HTML templates that can be joined.
      if (containsJsx(callback.body)) {
        if (callback.body.type !== 'BlockStatement') {
          callback.body = compileJsxChildExpression(callback.body, context, hasShadowRoot, depth);
        } else {
          // Preserve block statements: `post => { const title = post.title; return <li>{title}</li>; }`
          // keeps its declaration and replaces only the returned JSX with a template literal.
          // A nested `function helper() { return ...; }` owns its returns and is skipped here.
          const compileReturns = (statement: E.Node): void => {
            if (
              statement.type === 'FunctionDeclaration' ||
              statement.type === 'FunctionExpression' ||
              statement.type === 'ArrowFunctionExpression'
            )
              return;
            if (statement.type === 'ReturnStatement') {
              statement.argument = statement.argument
                ? compileJsxChildExpression(statement.argument, context, hasShadowRoot, depth)
                : { type: 'Literal', value: '' };
              return;
            }
            for (const value of Object.values(statement)) {
              if (Array.isArray(value))
                value.forEach((child) => {
                  if (child?.type) compileReturns(child);
                });
              else if (value && typeof value === 'object' && 'type' in value)
                compileReturns(value as E.Node);
            }
          };
          compileReturns(callback.body);
        }
        // Add a CallExpression/MemberExpression around the transformed map: `posts.map(...).join('')`.
        // Missing block returns become undefined; Array#join omits these naturally.
        return ast.createCallExpression(ast.createMemberExpression(node, 'join'), [
          { type: 'Literal', value: '', raw: "''" },
        ]);
      }
    }
  }
  return undefined;
}

// Convert the JSXElement to a TemplateLiteral without moving expressions out of scope.
// E.g. `<li>{this.#title}</li>` retains `this.#title` inside the generated class method.
function compileJsxTemplate(
  node: E.JSXElement | E.JSXFragment,
  context: JsxCompilationContext,
  hasShadowRoot: boolean,
  depth: number,
): E.TemplateLiteral {
  const events = context.loopEvents;
  // Nested JSX in a direct render expression shares its registry, including conditional
  // branches and nullish fallbacks lowered by Sucrase. Keep callbacks in lexical scope.
  // A separate `renderButton() { return <button ... />; }` has no active loop registry.
  const bindLoopEvents = events !== undefined;
  // Nested loop templates share the owning component's escaping helper, just like its root.
  // Standalone JSX helpers use one module helper because they have no owning component.
  const template = ast.createHtmlTemplateLiteralBuilder(
    context.moduleContents,
    context.escapeHtml ??
      ((expression, location) => {
        context.needsModuleEscapeHelper = true;
        return ast.createCallExpression(
          ast.createIdentifier(context.moduleEscapeHelperName),
          location === 'attribute' ? [expression, { type: 'Literal', value: true }] : [expression],
        );
      }),
    bindLoopEvents
      ? {
          registerName: events.registerName,
          markerName: events.markerName,
          onRegistration() {
            events.used = true;
          },
        }
      : undefined,
  );
  const tree = createHtmlTreeFromJsx(
    node,
    template,
    undefined,
    context,
    hasShadowRoot,
    depth,
    bindLoopEvents,
  );
  const result = template.build(tree, depth - 1);
  if (bindLoopEvents) events.templates.add(result);
  return result;
}

// Compile JSX used as JavaScript values while preserving their original lexical scope.
// E.g. `const saved = posts.map(post => <li>{post.title}</li>)` becomes a map returning
// `$$wccMarkup(`<li>${Posts.$$wccChild(post.title)}</li>`)`, recognized when `{saved}` is serialized.
function compileJsxValueExpressions(
  node: E.Node,
  context: JsxCompilationContext,
  hasShadowRoot = false,
  depth = 1,
): E.Node {
  // Traverse conditional branches just like other expressions. JSX values retain their markup
  // identity, while JavaScript preserves branch selection and short-circuit evaluation.
  // E.g. `active ? <p>{title}</p> : null` wraps only the selected JSX value at runtime.
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    context.needsMarkupWrapper = true;
    return ast.createCallExpression(ast.createIdentifier(context.markupFunctionName), [
      compileJsxTemplate(node, context, hasShadowRoot, depth),
    ]);
  }
  const fields = node as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      fields[key] = value.map((child) =>
        child && typeof child.type === 'string'
          ? compileJsxValueExpressions(child, context, hasShadowRoot, depth)
          : child,
      );
    } else if (value && typeof value === 'object' && 'type' in value) {
      fields[key] = compileJsxValueExpressions(value as E.Node, context, hasShadowRoot, depth);
    }
  }
  return node;
}

// FNV-1a over UTF-8 keeps server and browser markers in sync without an async digest.
function getModuleId(source: string): string {
  let hash = 0xcbf29ce484222325n;

  for (const byte of new TextEncoder().encode(source)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }

  // Use 12 hex digits to keep DOM markers compact while limiting collision risk.
  return hash.toString(16).padStart(16, '0').slice(0, 12);
}

// Compile a JSX/TSX module into a JavaScript AST with render statements and inferred effects.
// e.g. JSX `<p>{count}</p>` in render() becomes an assignment to `this.innerHTML`.
export function parseJsx(
  moduleURL: PathOrFileDescriptor,
): E.Program & { start: number; end: number } {
  const moduleContents = fs.readFileSync(moduleURL, 'utf-8');
  let helperPrefix = '$$wcc';
  // Choose generated names that cannot collide with authored source. If it contains `$$wcc`,
  // try `$$wcc_`, then `$$wcc__`, etc. E.g. an authored `$$wccChild` produces `$$wcc_Child`.
  while (moduleContents.includes(helperPrefix)) helperPrefix += '_';

  // Share generated names and pending AST rewrites across this module's JSX transformations.
  // `childNormalizerCalls` collects calls like `$$wccChild(title)` for later class qualification;
  // `needsMarkupWrapper` records JSX saved as a value, e.g. `const item = <li>{title}</li>`.
  const context: JsxCompilationContext = {
    markupFunctionName: `${helperPrefix}Markup`,
    childNormalizerName: `${helperPrefix}Child`,
    moduleContents,
    needsMarkupWrapper: false,
    childNormalizerCalls: [],
    moduleEscapeHelperName: `${helperPrefix}EscapeHtml`,
    needsModuleEscapeHelper: false,
  };
  const result = transform(moduleContents, {
    transforms: ['typescript', 'jsx'],
    jsxRuntime: 'preserve',
  });
  const hasOwnObservedAttributes = undefined;
  let inferredObservability = false;
  let observabilityFlag: E.ExportNamedDeclaration | undefined;
  // TODO: "merge" observedAttributes tracking with constructor tracking
  let observedAttributes: Array<string | E.VariableDeclarator> = [];
  const constructorMembersSignals = new Map<string, { isState: boolean; isComputed: boolean }>();
  const reactiveElements: ast.ReactiveElement[] = [];
  const moduleId = getModuleId(moduleContents);
  let targetPrefix = `data-wcc-target-${moduleId}-`;
  while (moduleContents.includes(targetPrefix)) targetPrefix += 'x-';
  let targetIndex = 0;
  const reactiveTarget = (
    element: E.JSXElement,
    selector: string,
    stableTargets: boolean,
  ): Pick<ast.ReactiveElement, 'selector' | 'marker'> => {
    if (!stableTargets) return { selector };
    const marker = `${targetPrefix}${targetIndex++}`;
    element.openingElement.attributes.push({
      type: 'JSXAttribute',
      name: { type: 'JSXIdentifier', name: marker },
      value: null,
    });
    return { selector: `[${marker}]`, marker };
  };
  // Effects run outside render(), so aliases must resolve back to their class members.
  // e.g. `const count = this.#count; <span>{count.get()}</span>` needs `this.#count.get()` in its effect.
  const signalAliases = new Map<string, E.Expression>();
  let aliasIndex = 0;
  const signalReadExpression = (expression: E.CallExpression & { callee: E.MemberExpression }) => {
    const object = expression.callee.object;
    const reference = object.type === 'Identifier' ? signalAliases.get(object.name) : undefined;
    if (reference) {
      // An alias read such as `count.get()` becomes `this.#count.get()` when moved into an effect.
      return { ...expression, callee: { ...expression.callee, object: reference } };
    }
    // Direct `this.#count.get()` already has the right receiver; retain its PrivateIdentifier node.
    // Direct public reads retain their original receiver too, e.g. `this.count.get()`.
    return object.type === 'MemberExpression' && object.object.type === 'ThisExpression'
      ? expression
      : undefined;
  };
  let privateSignalIndex = 0;
  // e.g. `{this.#count.get()}` uses `$privateSignal0` as the static template's parameter,
  // while its caller passes the original `this.#count.get()` expression from instance scope.
  const signalReference = (
    expression: E.CallExpression & { callee: E.MemberExpression },
    signals: ast.ReactiveSignal[],
  ): ast.ReactiveSignal => {
    const object = expression.callee.object;
    // Start with the signal name: `count.get()` and `this.count.get()` both suggest `count`.
    let name = getSignalName(expression) ?? 'undefined';
    if (object.type === 'MemberExpression' && object.property.type === 'PrivateIdentifier') {
      // Private names cannot be template-function parameters. Use a generated parameter instead.
      name = `$privateSignal${privateSignalIndex++}`;
      while (moduleContents.includes(name)) name += '_';
    }
    // `<p>{this.count.get()} / {this.count.get()}</p>` -> `(count, count_1) => ...`.
    // `const { parity: count } = this; <p>{count.get()} / {this.count.get()}</p>`
    // also needs distinct parameters; the caller passes `this.parity.get(), this.count.get()`.
    const baseName = name;
    let suffix = 1;
    while (signals.some((signal) => signal.name === name)) name = `${baseName}_${suffix++}`;
    return {
      name,
      expression:
        signalReadExpression(expression) ??
        ast.createCallExpression(
          ast.createMemberExpression(
            ast.createMemberExpression({ type: 'ThisExpression' }, baseName),
            'get',
          ),
        ),
    };
  };
  let hasSignalReads = false;
  let componentName = '';
  let hasShadowRoot = false;
  let hasDisconnectedCallback = false;
  const tree = ast.parseModule(result.code, acorn.Parser.extend(jsx()));

  // initial pass to get certain information before running JSX transformations (could we do this in one pass?)
  // 1. if `inferredObservability` is set
  // 2. get the name of the component class for `static` references
  // 3, track observed attributes from `this` references in the template
  // 4. track if Shadow DOM is being used
  // 5. track if disconnectedCallback is already defined
  ast.walkSimple(
    tree,
    {
      ExportNamedDeclaration(node) {
        const { declaration } = node;

        if (
          declaration?.type === 'VariableDeclaration' &&
          declaration.kind === 'const' &&
          declaration.declarations.length === 1 &&
          identifierName(declaration.declarations[0].id) === 'inferredObservability'
        ) {
          const { init } = declaration.declarations[0];
          if (init?.type === 'Literal') {
            inferredObservability = Boolean(init.value);
            if (typeof init.value === 'boolean') observabilityFlag = node;
          }
        }
      },
      ExportDefaultDeclaration(node) {
        const { declaration } = node;

        if (
          declaration &&
          declaration.type === 'ClassDeclaration' &&
          declaration.id &&
          declaration.id.name
        ) {
          componentName = declaration.id.name;
        } else if (declaration.type === 'Identifier') {
          componentName = declaration.name;
        }
      },
      ClassDeclaration(node) {
        if (identifierName(node.superClass) === 'HTMLElement') {
          hasShadowRoot = false;

          ast.walkSimple(
            node.body,
            {
              CallExpression(call) {
                if (
                  call.callee.type === 'MemberExpression' &&
                  !call.callee.computed &&
                  call.callee.object.type === 'ThisExpression' &&
                  identifierName(call.callee.property) === 'attachShadow'
                ) {
                  hasShadowRoot = true;
                }
              },
            },
            { ...ast.baseWalker, JSXElement: () => {}, JSXFragment: () => {} },
          );

          for (const n1 of node.body.body) {
            if (n1.type === 'MethodDefinition') {
              const nodeName = identifierName(n1.key);
              if (nodeName === 'render') {
                // Direct reads such as `<p>{this.count.get()}</p>` need effects even without
                // a declaration such as `const count = this.count` to trigger alias tracking.
                const findSignalReads = (value: unknown): void => {
                  if (!value || typeof value !== 'object') return;
                  const expression = value as E.Node;
                  if (isSignalRead(expression)) {
                    hasSignalReads = true;
                    // `<span>{this.count.get()}</span>` has no render-local declaration.
                    // Observe its public State field just like `const { count } = this`.
                    const object = expression.callee.object;
                    if (
                      object.type === 'MemberExpression' &&
                      object.object.type === 'ThisExpression'
                    ) {
                      const name = identifierName(object.property);
                      if (name) observedAttributes.push(name);
                    }
                  }
                  for (const child of Object.values(value)) {
                    // JSX nodes are skipped by the general analysis walker, so inspect their expression
                    // containers here too, e.g. the read inside `<p title={this.#count.get()}>`.
                    if (Array.isArray(child)) child.forEach(findSignalReads);
                    else findSignalReads(child);
                  }
                };
                findSignalReads(n1.value.body);
                const captures = new Map<E.Statement, E.Statement[]>();
                for (const n2 in n1.value.body.body) {
                  const n = n1.value.body.body[n2];

                  if (n.type === 'VariableDeclaration') {
                    // Save public and private aliases for effect generation. Plain derived values
                    // such as `const label = predicate ? 'met' : 'unmet'` stay in render().
                    for (const { id, init } of n.declarations) {
                      if (
                        id.type === 'Identifier' &&
                        init?.type === 'MemberExpression' &&
                        init.object.type === 'ThisExpression'
                      ) {
                        signalAliases.set(id.name, init);
                      } else if (id.type === 'ObjectPattern' && init?.type === 'ThisExpression') {
                        // `const { count: total } = this; <p>{total.get()}</p>` must emit
                        // `this.count.get()` in effects, never `this.total.get()`.
                        for (const property of id.properties) {
                          if (
                            property.type === 'Property' &&
                            property.value.type === 'AssignmentPattern' &&
                            property.value.left.type === 'Identifier'
                          ) {
                            // `const { count: total = fallback } = this` evaluates the default
                            // once in render scope, and only for undefined (never null).
                            // Keep the declaration, then emit `this.$$wccAlias0 = total;`.
                            // Effects read `this.$$wccAlias0.get()`, preserving the selected
                            // signal without re-running `fallback` (which may be a local or a call).
                            const reference = ast.createMemberExpression(
                              { type: 'ThisExpression' },
                              `${helperPrefix}Alias${aliasIndex++}`,
                            );
                            signalAliases.set(property.value.left.name, reference);
                            const assignments = captures.get(n) ?? [];
                            assignments.push({
                              type: 'ExpressionStatement',
                              expression: {
                                type: 'AssignmentExpression',
                                operator: '=',
                                left: reference,
                                right: property.value.left,
                              },
                            });
                            captures.set(n, assignments);
                          } else if (
                            property.type === 'Property' &&
                            property.value.type === 'Identifier'
                          ) {
                            signalAliases.set(property.value.name, {
                              type: 'MemberExpression',
                              object: init,
                              property: property.key,
                              computed: property.computed,
                              optional: false,
                            } as E.MemberExpression);
                          }
                        }
                      }
                    }
                    observedAttributes = [
                      ...observedAttributes,
                      ...findThisReferences('render', n),
                    ];
                  }
                }
                // `const { count: total = getFallback() } = this;` must execute before
                // `this.$$wccAlias0 = total;`, so capture after its declaration, not before render().
                n1.value.body.body = n1.value.body.body.flatMap((statement) => [
                  statement,
                  ...(captures.get(statement) ?? []),
                ]);
              }
            }
          }
        }
      },
      MethodDefinition(node) {
        if (node.kind === 'method' && identifierName(node.key) === 'disconnectedCallback') {
          hasDisconnectedCallback = true;
        }

        if (
          node.kind === 'constructor' &&
          node?.value.type === 'FunctionExpression' &&
          node.value.body?.type === 'BlockStatement'
        ) {
          const root = node.value.body?.body;
          for (const n of root) {
            if (
              n.type === 'ExpressionStatement' &&
              n.expression?.type === 'AssignmentExpression' &&
              n.expression?.operator === '=' &&
              n.expression.left.type === 'MemberExpression' &&
              n.expression.left.object.type === 'ThisExpression'
            ) {
              const { left, right } = n.expression;
              // `this.count = new Signal.State(0)` can expose a public observed attribute.
              // `this.#count` is tracked separately for effects and must retain its private identity.
              if (
                right.type === 'NewExpression' &&
                right.callee.type === 'MemberExpression' &&
                right.callee.object.type === 'Identifier' &&
                right.callee.object.name === 'Signal' &&
                left.type === 'MemberExpression' &&
                left.property.type === 'Identifier'
              ) {
                const name = left.property.name;
                const isState = identifierName(right.callee.property) === 'State';
                const isComputed = identifierName(right.callee.property) === 'Computed';

                constructorMembersSignals.set(name, {
                  isState,
                  isComputed,
                });
              }
            }
          }
        }
      },
    },
    {
      // https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
      ...ast.baseWalker,
      JSXElement: () => {},
      JSXFragment: () => {},
    },
  );

  // Remove the compile-time flag after the walk so we don't skip the next statement.
  if (observabilityFlag) {
    tree.body = tree.body.filter((node) => node !== observabilityFlag);
  }

  // Analyze reads before replacing JSX with render statements. Private-only components still need
  // effects, e.g. `<p>{this.#count.get()}</p>`, even when observedAttributes has no public entries.
  if (
    inferredObservability &&
    (observedAttributes.length > 0 || signalAliases.size > 0 || hasSignalReads) &&
    !hasOwnObservedAttributes
  ) {
    // this scans for signals usage within the template and builds up a reactive list of templates + effects
    // TODO: recursive scanning for nested components
    // https://github.com/ProjectEvergreen/wcc/issues/256
    ast.walkSimple(
      tree,
      {
        MethodDefinition(node) {
          if (identifierName(node.key) === 'render') {
            const stableTargets = containsDynamicJsx(node.value.body);
            for (const n2 in node.value.body.body) {
              const n = node.value.body.body[n2];

              if (
                n.type === 'ReturnStatement' &&
                (n.argument?.type === 'JSXElement' || n.argument?.type === 'JSXFragment')
              ) {
                const roots = flattenJsxChildren([n.argument]);
                const rootCounts: Record<string, number> = {};

                for (const rootNode of roots) {
                  if (rootNode.type !== 'JSXElement') continue;

                  const parentTag =
                    rootNode.openingElement.name.type === 'JSXIdentifier'
                      ? rootNode.openingElement.name.name
                      : '';
                  rootCounts[parentTag] = (rootCounts[parentTag] ?? 0) + 1;

                  const parentSelector = `${parentTag}:nth-of-type(${rootCounts[parentTag]})`;
                  const childSelectorPrefix =
                    n.argument.type === 'JSXFragment' ? parentSelector : parentTag;
                  const children: Record<string, string[]> = {};
                  const parentTemplate = ast.createTemplateLiteralParts();
                  let parentHasReactiveTemplate;
                  const parentHasReactiveAttributes =
                    rootNode.openingElement.attributes.some(isReactiveAttribute);
                  const parentSignals: ast.ReactiveSignal[] = [];
                  validateReactiveTextChildren(flattenJsxChildren(rootNode.children));

                  for (const child of flattenJsxChildren(rootNode.children)) {
                    if (child.type === 'JSXText') {
                      // TODO: track top level reactivity for text nodes?
                      // https://github.com/ProjectEvergreen/wcc/issues/256
                      parentTemplate.text(ast.createHtmlTextNode(child.raw, parentTag).value);
                    } else if (child.type === 'JSXExpressionContainer') {
                      if (isSignalRead(child.expression)) {
                        const signal = signalReference(child.expression, parentSignals);
                        parentTemplate.expression(ast.createIdentifier(signal.name));
                        parentSignals.push(signal);
                        parentHasReactiveTemplate = true;
                      }
                    } else if (child.type === 'JSXElement') {
                      const childTag =
                        child.openingElement.name.type === 'JSXIdentifier'
                          ? child.openingElement.name.name
                          : '';

                      // track children for determining correct effect selector
                      if (!children[childTag]) {
                        children[childTag] = [];
                      }
                      children[childTag].push(childTag);

                      // TODO: I think we are only checking for State, I think we also need to handle Computeds (by themselves) here as well
                      // TODO: should we filter the things that call .get() out against actual signals found in the constructor / JSX?
                      // https://github.com/ProjectEvergreen/wcc/issues/256
                      const hasReactiveTemplate = flattenJsxChildren(child.children).some(
                        (c) => c.type === 'JSXExpressionContainer' && isSignalRead(c.expression),
                      );
                      const hasReactiveAttributes =
                        child.openingElement.attributes.some(isReactiveAttribute);

                      if (hasReactiveTemplate || hasReactiveAttributes) {
                        reactiveElements.push({
                          ...reactiveTarget(
                            child,
                            `${childSelectorPrefix} > ${childTag}:nth-of-type(${children[childTag].length})`,
                            stableTargets,
                          ),
                          attributes: [],
                        });
                      }

                      if (hasReactiveTemplate) {
                        validateReactiveTextChildren(flattenJsxChildren(child.children));
                        const signals: ast.ReactiveSignal[] = [];
                        const template = ast.createTemplateLiteralParts();

                        for (const c of flattenJsxChildren(child.children)) {
                          if (c.type === 'JSXText') {
                            template.text(ast.createHtmlTextNode(c.raw, childTag).value);
                          } else if (
                            c.type === 'JSXExpressionContainer' &&
                            isSignalRead(c.expression)
                          ) {
                            const signal = signalReference(c.expression, signals);
                            template.expression(ast.createIdentifier(signal.name));
                            signals.push(signal);
                          }
                        }

                        if (signals.length > 0) {
                          reactiveElements[reactiveElements.length - 1].effect =
                            ast.createReactiveTemplate(
                              `$$tmpl${reactiveElements.length - 1}`,
                              signals,
                              template,
                              componentName,
                            );
                        }
                      }

                      if (hasReactiveAttributes) {
                        for (const attr of child.openingElement.attributes) {
                          if (isReactiveAttribute(attr)) {
                            const value = getSignalName(attr.value.expression) ?? 'undefined';

                            reactiveElements[reactiveElements.length - 1].attributes.push({
                              name: attr.name.name,
                              value,
                              expression: signalReadExpression(attr.value.expression),
                            });
                          }
                        }
                      }
                    }
                  }

                  if (parentHasReactiveTemplate || parentHasReactiveAttributes) {
                    reactiveElements.push({
                      ...reactiveTarget(rootNode, parentSelector, stableTargets),
                      effect: parentHasReactiveTemplate
                        ? ast.createReactiveTemplate(
                            `$$tmpl${reactiveElements.length}`,
                            parentSignals,
                            parentTemplate,
                            componentName,
                          )
                        : undefined,
                      attributes: [],
                    });

                    if (parentHasReactiveAttributes) {
                      for (const attr of rootNode.openingElement.attributes) {
                        if (isReactiveAttribute(attr)) {
                          const value = getSignalName(attr.value.expression) ?? 'undefined';

                          reactiveElements[reactiveElements.length - 1].attributes.push({
                            name: attr.name.name,
                            value,
                            // Preserve `this.#count.get()` (including resolved aliases) instead of
                            // reconstructing a public read such as `this.count.get()` from its name.
                            expression: signalReadExpression(attr.value.expression),
                          });
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        },
      },
      {
        // https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
        ...ast.baseWalker,
        JSXElement: () => {},
        JSXFragment: () => {},
      },
    );
  }

  let rootLookupName = '$$root';
  while (moduleContents.includes(rootLookupName)) rootLookupName += '_';
  const rootLookups = new Map<E.ClassDeclaration, ast.RootElementLookup>();
  const escapeHelpers = new Map<E.ClassDeclaration, string>();
  const componentsNeedingEscape = new Set<E.ClassDeclaration>();
  // Stable module / return identifiers keep one component's loop targets distinct from another's.
  // Callback indices restart on every render, matching the markers emitted by the same SSR source.
  // e.g. `data-wcc-ev-abc123def456-0="2"` identifies callback group 2 in return template 0.
  let eventTemplateIndex = 0;
  // apply all JSX transformations
  ast.walkSimple(
    tree,
    {
      ClassDeclaration(node) {
        if (identifierName(node.superClass) === 'HTMLElement') {
          // Keep generated locals and static members distinct from authored names.
          // E.g. an existing $$escapeHtml makes the generated member $$escapeHtml_.
          const rootLookup = { name: rootLookupName, used: false };
          rootLookups.set(node, rootLookup);
          let templateName = '$$template';
          while (moduleContents.includes(templateName)) templateName += '_';
          let escapeHelperName = '$$escapeHtml';
          while (moduleContents.includes(escapeHelperName)) escapeHelperName += '_';
          escapeHelpers.set(node, escapeHelperName);
          // Initial HTML for both ordinary expressions and signal reads shares one helper.
          // Signal updates still use the existing effect-generation pass below.
          // Named classes call their static member directly; anonymous classes use this.constructor.
          const component =
            node.id ?? ast.createMemberExpression({ type: 'ThisExpression' }, 'constructor');
          const escapeHtml = (
            expression: E.Expression,
            location: 'text' | 'attribute',
          ): E.Expression => {
            // The builder supplies a string coercion, e.g. `${count.get()}`.
            // Share Counter.$$escapeHtml(`${count.get()}`, true) across root and loop attributes.
            componentsNeedingEscape.add(node);
            return ast.createCallExpression(
              ast.createMemberExpression(component, escapeHelperName),
              location === 'attribute'
                ? [expression, { type: 'Literal', value: true }]
                : [expression],
            );
          };
          context.escapeHtml = escapeHtml;
          let eventInitializationField = 'evInitialized';
          while (moduleContents.includes(eventInitializationField)) eventInitializationField += '_';
          let needsEventInitializationField = false;
          for (const n1 of node.body.body) {
            if (n1.type === 'MethodDefinition') {
              const nodeName = identifierName(n1.key);
              if (nodeName === 'render') {
                n1.value.body.body = n1.value.body.body.flatMap((statement) => {
                  if (
                    statement.type !== 'ReturnStatement' ||
                    (statement.argument?.type !== 'JSXElement' &&
                      statement.argument?.type !== 'JSXFragment')
                  ) {
                    return [statement];
                  }
                  let registryName = '$evBindings';
                  while (moduleContents.includes(registryName)) registryName += '_';
                  let registerName = '$evRegister';
                  while (moduleContents.includes(registerName)) registerName += '_';
                  const events: LoopEventContext = {
                    registryName,
                    registerName,
                    markerName: `data-wcc-ev-${moduleId}-${eventTemplateIndex++}`,
                    templates: new Set(),
                    used: false,
                  };
                  // Keep per-item registrations local to this render return, including nested loops.
                  // e.g. `<div>{items.map(item => <button onclick={() => this.#select(item.id)} />)}</div>`
                  // collects callbacks here; a later helper return uses its independent compilation path.
                  context.loopEvents = events;
                  // Root listeners need stable targets too: a preceding branch can insert
                  // another element of the same tag and invalidate nth-of-type selectors.
                  const template = ast.createHtmlTemplateLiteralBuilder(
                    moduleContents,
                    escapeHtml,
                    containsDynamicJsx(n1.value.body)
                      ? {
                          registerName,
                          markerName: events.markerName,
                          onRegistration() {
                            events.used = true;
                          },
                        }
                      : undefined,
                  );
                  const htmlTree = createHtmlTreeFromJsx(
                    statement.argument,
                    template,
                    undefined,
                    context,
                    hasShadowRoot,
                  );
                  const renderTemplate = template.build(htmlTree);
                  context.loopEvents = undefined;
                  const listeners = template.listeners(hasShadowRoot, rootLookup);
                  const reuseShadowRoot = hasShadowRoot && (listeners.length > 0 || events.used);
                  // Existing DSD only needs the event-bearing loops, e.g.
                  // `items.map(item => ($evRegister([['click', () => this.#select(item.id)]]), ''))`.
                  // Keep the server's HTML and create the closures that its marker indices refer to.
                  const initialBindings: E.Statement[] =
                    events.used && hasShadowRoot
                      ? renderTemplate.expressions
                          .filter((expression) =>
                            containsLoopRegistration(expression, registerName),
                          )
                          .map((expression) => ({
                            type: 'ExpressionStatement',
                            expression: compileLoopBindingsOnly(
                              expression,
                              context,
                              events,
                            ) as E.Expression,
                          }))
                      : [];
                  needsEventInitializationField ||= reuseShadowRoot;
                  // e.g. `return <button onclick={this.#increment}>` becomes an innerHTML
                  // assignment followed by its listener. The first Shadow DOM render reuses DSD
                  // nodes when present, while keeping local callback captures in render() scope.
                  return [
                    ...(events.used ? ast.createLoopEventSetup(registryName, registerName) : []),
                    ...ast.createRenderStatements(
                      renderTemplate,
                      hasShadowRoot,
                      templateName,
                      reuseShadowRoot ? eventInitializationField : undefined,
                      initialBindings,
                    ),
                    ...listeners,
                    ...(events.used
                      ? ast.createLoopEventBindings(registryName, events.markerName, hasShadowRoot)
                      : []),
                  ];
                });
              }
            }
          }
          if (needsEventInitializationField) {
            node.body.body.unshift(ast.createEventInitializationField(eventInitializationField));
          }

          compileJsxValueExpressions(node, context, hasShadowRoot);

          // Finished compiling this component
          // Clear out the internal `$$escapeHtml` escaping helper so it can't be referenced by accident in another component
          context.escapeHtml = undefined;
        }
      },
    },
    {
      ...ast.baseWalker,
      JSXElement: () => {},
      JSXFragment: () => {},
    },
  );

  compileJsxValueExpressions(tree, context);
  const valueClass = context.needsMarkupWrapper ? `${helperPrefix}Value` : undefined;
  const childCalls = new Set(context.childNormalizerCalls);
  const components = new Set<E.ClassDeclaration>();
  let needsModuleNormalizer = false;
  let anonymousClasses = 0;
  // Bind each generated CallExpression to its containing class, e.g.
  // `$$wccChild(text)` -> `First.$$wccChild(text)` in First and `Second.$$wccChild(text)` in Second.
  // Class qualification also works inside `map(function (item) { ... })` with its own `this`.
  const bindNormalizers = (node: E.Node, component?: E.ClassDeclaration): void => {
    if (node.type === 'ClassDeclaration' && identifierName(node.superClass) === 'HTMLElement') {
      component = node;
    }
    if (node.type === 'CallExpression' && childCalls.has(node)) {
      if (component) {
        component.id ??= ast.createIdentifier(`${helperPrefix}Component${anonymousClasses++}`);
        node.callee = ast.createMemberExpression(
          ast.createIdentifier(component.id.name),
          context.childNormalizerName,
        );
        components.add(component);
      } else {
        needsModuleNormalizer = true;
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value))
        value.forEach((child) => {
          if (child?.type) bindNormalizers(child, component);
        });
      else if (value && typeof value === 'object' && 'type' in value)
        bindNormalizers(value as E.Node, component);
    }
  };
  bindNormalizers(tree);
  // Turn the shared function body into one MethodDefinition: `static $$wccChild(value) { ... }`.
  const normalizers = new Map<E.ClassDeclaration, E.MethodDefinition>();
  for (const component of components) {
    const reference = ast.createMemberExpression(
      ast.createIdentifier(component.id!.name),
      context.childNormalizerName,
    );
    const escapeReference = ast.createMemberExpression(
      ast.createIdentifier(component.id!.name),
      escapeHelpers.get(component)!,
    );
    componentsNeedingEscape.add(component);
    const normalize = createJsxChildSerializer(
      context.childNormalizerName,
      escapeReference,
      reference,
    );
    normalizers.set(component, {
      type: 'MethodDefinition',
      key: ast.createIdentifier(context.childNormalizerName),
      value: { ...normalize, id: null },
      kind: 'method',
      computed: false,
      static: true,
    });
  }
  // Include text-only components too: `{title}` needs both $$wccChild and $$escapeHtml.
  // Emit one escaping helper per component, shared with any dynamic attributes.
  for (const component of componentsNeedingEscape) {
    component.body.body.unshift(ast.createHtmlEscapeHelper(escapeHelpers.get(component)!));
  }
  const declarations: E.Statement[] = [];
  if (valueClass) {
    declarations.push(
      ...(ast.parseModule(`
      class ${valueClass} {
        [Symbol.for('${jsxMarkupSymbol}')] = true;
        constructor(html) { this.html = html; }
        toString() { return this.html; }
      }
      function ${context.markupFunctionName}(html) { return new ${valueClass}(html); }
    `).body as E.Statement[]),
    );
  }
  // A module helper such as `const heading = text => <h3>{text}</h3>` has no owning class.
  // Its generated `$$wccChild(text)` calls share one module-level FunctionDeclaration.
  if (needsModuleNormalizer) {
    context.needsModuleEscapeHelper = true;
    const normalize = createJsxChildSerializer(
      context.childNormalizerName,
      ast.createIdentifier(context.moduleEscapeHelperName),
    );
    declarations.push({
      ...normalize,
      type: 'FunctionDeclaration',
      id: ast.createIdentifier(context.childNormalizerName),
    });
  }
  if (context.needsModuleEscapeHelper) {
    declarations.push({
      type: 'VariableDeclaration',
      kind: 'const',
      declarations: [
        {
          type: 'VariableDeclarator',
          id: ast.createIdentifier(context.moduleEscapeHelperName),
          init: ast.createHtmlEscapeHelper(context.moduleEscapeHelperName).value,
        },
      ],
    });
  }
  tree.body.unshift(...declarations);

  // TODO: why does this compilation run twice?  logging here will output the message twice
  if (
    inferredObservability &&
    (observedAttributes.length > 0 || signalAliases.size > 0 || hasSignalReads) &&
    !hasOwnObservedAttributes
  ) {
    const rootLookup = [...rootLookups].find(([node]) => node.id?.name === componentName)![1];
    // here we do the following with all the work we've done so far tracking attributes, signals, effects, etc
    // 1. setup static template functions and observed attributes that we've tracked so far to inject into the top of the class body
    // 2. append all effects to the end of the connectedCallback function
    // 3. setup cache references to all elements used in effects
    ast.walkSimple(
      tree,
      {
        ClassDeclaration(node) {
          if (
            node.id?.name === componentName &&
            node.type === 'ClassDeclaration' &&
            node.body.type === 'ClassBody'
          ) {
            // TODO: do we even need this filter?
            const trackingAttrs = observedAttributes.filter((attr) => typeof attr === 'string');
            // Only public State fields become HTML inputs, e.g. `<my-counter count="3">`.
            // Computeds derive their values, and private signals are kept outside this attribute list.
            const stateAttrs = [...new Set(trackingAttrs)].filter(
              (attr) => constructorMembersSignals.get(attr)?.isState,
            );
            node.body.body.unshift(
              ...ast.createReactiveClassMembers(
                componentName,
                reactiveElements,
                stateAttrs,
                hasDisconnectedCallback,
              ),
            );
          }
        },
        MethodDefinition(node) {
          // append DOM references and effect functions for signals
          if (identifierName(node.key) === 'connectedCallback') {
            node.value.body.body.push(
              ...ast.createElementReferenceStatements(reactiveElements, hasShadowRoot, rootLookup),
              ...ast.createEffectStatements(reactiveElements),
            );
          }

          // append cleanup functions.if component already has a disconnectedCallback
          if (identifierName(node.key) === 'disconnectedCallback' && hasDisconnectedCallback) {
            node.value.body.body.push(...ast.createEffectCleanupStatements(reactiveElements));
          }
        },
      },
      {
        // https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
        ...ast.baseWalker,
        JSXElement: () => {},
        JSXFragment: () => {},
      },
    );

    // inject WCC's effect function
    tree.body.unshift(ast.createEffectImportDeclaration());
  }

  // Insert the MethodDefinition after the generated attribute parser:
  // `$el0; static parseAttribute = ...; static $$wccChild(value) { ... } attributeChangedCallback(...) { ... }`.
  for (const [component, normalize] of normalizers) {
    const parseAttributeIndex = component.body.body.findIndex(
      (member) =>
        member.type !== 'StaticBlock' &&
        member.static &&
        identifierName(member.key) === 'parseAttribute',
    );
    component.body.body.splice(parseAttributeIndex + 1, 0, normalize);
  }

  for (const [component, rootLookup] of rootLookups) {
    if (rootLookup.used)
      component.body.body.push(ast.createRootLookupMethod(rootLookup.name, rootLookup.marked));
  }

  return tree;
}

// --------------

export function resolve(
  specifier: Parameters<ResolveHook>[0],
  context: Parameters<ResolveHook>[1],
  defaultResolve: Parameters<ResolveHook>[2],
): ReturnType<ResolveHook> {
  const { parentURL } = context;

  if (jsxRegex.test(specifier) || tsxRegex.test(specifier)) {
    return {
      url: new URL(specifier, parentURL).href,
      shortCircuit: true,
    };
  }

  // Preserve the original hook forwarding, including its legacy third argument.
  return (defaultResolve as (...args: unknown[]) => ReturnType<typeof defaultResolve>)(
    specifier,
    context,
    defaultResolve,
  );
}

export async function load(
  url: Parameters<LoadHook>[0],
  context: Parameters<LoadHook>[1],
  defaultLoad: Parameters<LoadHook>[2],
): Promise<Awaited<ReturnType<LoadHook>>> {
  if (jsxRegex.test(url) || tsxRegex.test(url)) {
    const jsFromJsx = parseJsx(new URL(url));

    return {
      format: 'module',
      source: generate(jsFromJsx),
      shortCircuit: true,
    };
  }

  return (defaultLoad as (...args: unknown[]) => ReturnType<typeof defaultLoad>)(
    url,
    context,
    defaultLoad,
  );
}
