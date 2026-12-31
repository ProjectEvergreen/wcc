// this must come first
import { getParse } from './dom-shim.js';
import { walkSimple, parseModule } from './ast.js';
import { serialize } from 'parse5';
import { readFile } from 'node:fs/promises';
import type { SsrNode, CustomElementConstructor, SsrElement } from './dom-shim.js';
import type { DefaultTreeAdapterTypes as H } from 'parse5';
import type * as E from 'estree-jsx';

export type Metadata = {
  [key: string]: {
    instanceName: string;
    moduleURL: URL;
    isEntry: boolean;
    source: string;
  };
};

// Rendering tracks additional implementation details without adding public types.
type ComponentDefinition = Metadata[string] & {
  url: URL;
  hydrate?: string;
};
type Definitions = Record<string, ComponentDefinition>;

interface RenderResult {
  html: string | undefined;
  metadata: Metadata;
}

interface HtmlRenderResult extends RenderResult {
  html: string;
}

interface ComponentModule {
  default?: CustomElementConstructor;
  getData?: (props: unknown) => unknown | Promise<unknown>;
}

// Preserve the existing public function-type names alongside the functions.
export type renderToString = typeof renderToString;
export type renderFromHTML = typeof renderFromHTML;

function definitionTagName(
  node: E.CallExpression['arguments'][number] | undefined,
): string | undefined {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.raw;
  return undefined;
}

async function transformModule(moduleURL: URL, moduleContents: string): Promise<string> {
  const extension = moduleURL.pathname.split('.').pop();

  if (extension === 'jsx' || extension === 'tsx') {
    const { compileJsx } = await import('./jsx/compiler.js');
    // Install Signals in the SSR context before importing the component.
    const globals = globalThis as typeof globalThis & {
      Signal?: typeof import('signal-polyfill').Signal;
    };
    globals.Signal ??= (await import('signal-polyfill')).Signal;
    return compileJsx(moduleContents);
  }

  if (extension === 'ts') {
    const { transform } = await import('sucrase');
    return transform(moduleContents, { transforms: ['typescript'] }).code;
  }

  // Passing executable JavaScript through Sucrase can break valid syntax (#284).
  return moduleContents;
}

function isCustomElementDefinitionNode(
  node: E.ExpressionStatement,
): node is E.ExpressionStatement & { expression: E.CallExpression } {
  const { expression } = node;
  return (
    expression.type === 'CallExpression' &&
    expression.callee.type === 'MemberExpression' &&
    expression.callee.object.type === 'Identifier' &&
    expression.callee.object.name === 'customElements' &&
    expression.callee.property.type === 'Identifier' &&
    expression.callee.property.name === 'define'
  );
}

async function renderComponentRoots<T extends SsrNode>(
  tree: T,
  definitions: Definitions,
): Promise<T> {
  for (const node of tree.childNodes ?? []) {
    if (node.tagName && node.tagName.indexOf('-') > 0) {
      const { tagName } = node;
      const attrs = node.attrs ?? [];

      if (definitions[tagName]) {
        const { moduleURL } = definitions[tagName];
        const elementInstance = await initializeCustomElement(moduleURL, tagName, node);

        if (elementInstance) {
          const hasShadow = elementInstance.shadowRoot;

          node.childNodes = hasShadow
            ? [...hasShadow.childNodes, ...(node.childNodes ?? [])]
            : elementInstance.childNodes;
        } else {
          console.warn(
            `WARNING: customElement <${tagName}> was not registered after importing ${moduleURL.href}.`,
          );
        }
      } else {
        console.warn(
          `WARNING: customElement <${tagName}> is not defined.  You may not have imported it.`,
        );
      }

      attrs.forEach((attr) => {
        if (attr.name === 'hydrate') {
          definitions[tagName].hydrate = attr.value;
        }
      });
    }

    if (node.childNodes && node.childNodes.length > 0) {
      await renderComponentRoots(node, definitions);
    }

    if (node.shadowRoot && node.shadowRoot.childNodes?.length > 0) {
      await renderComponentRoots(node.shadowRoot, definitions);
    }

    // does this only apply to `<template>` tags?
    if (node.content && node.content.childNodes?.length > 0) {
      await renderComponentRoots(node.content, definitions);
    }
  }

  return tree;
}

type ModuleDependency = URL | { tagName: string; instanceName: string };
type ModuleAnalysis = {
  moduleURL: URL;
  source: string;
  tagName: string | undefined;
  dependencies: ModuleDependency[];
};
type ModuleCache = Map<string, ModuleAnalysis>;

/**
 * Read and transform a module into JavaScript, then discover its imports
 * and custom element definitions in source order.
 *
 * Cache only the analysis for this render. Registration still follows each
 * import path because entry point detection depends on the module's depth.
 */
async function analyzeModule(moduleURL: URL, modules: ModuleCache): Promise<ModuleAnalysis> {
  const cached = modules.get(moduleURL.href);
  if (cached) return cached;

  const moduleContents = await readFile(moduleURL, 'utf-8');
  const source = await transformModule(moduleURL, moduleContents);
  const dependencies: ModuleDependency[] = [];
  let tagName: string | undefined;

  // Acorn walks synchronously. Collect imports and definitions in encounter order
  // so we can await each imported module before registering later definitions.
  walkSimple(parseModule(source), {
    ImportDeclaration(node) {
      const specifier = node.source.value;
      if (typeof specifier !== 'string' || !/^[./]/.test(specifier)) return;

      if (/\.(?:js|jsx|ts|tsx)$/.test(specifier)) {
        dependencies.push(new URL(specifier, moduleURL));
      }
    },
    ExpressionStatement(node) {
      if (!isCustomElementDefinitionNode(node)) return;
      const [tag, component] = node.expression.arguments;
      tagName = tag?.type === 'Literal' && typeof tag.value === 'string' ? tag.value : undefined;
      const name = definitionTagName(tag);
      if (name && component?.type === 'Identifier') {
        dependencies.push({ tagName: name, instanceName: component.name });
      }
    },
  });

  const analysis = { moduleURL, source, tagName, dependencies };
  modules.set(moduleURL.href, analysis);
  return analysis;
}

/**
 * Recursively analyze imported modules and register custom element definitions in the order they were discovered.
 */
async function registerDependencies(
  module: ModuleAnalysis,
  definitions: Definitions,
  depth: number,
  modules: ModuleCache,
  ancestors = new Set<string>(),
): Promise<void> {
  const { moduleURL, source, dependencies } = module;
  ancestors.add(moduleURL.href);
  for (const dependency of dependencies) {
    if (dependency instanceof URL) {
      // Stop circular imports without skipping a shared dependency on a different path.
      if (ancestors.has(dependency.href)) continue;
      const child = await analyzeModule(dependency, modules);
      await registerDependencies(child, definitions, depth + 1, modules, ancestors);
    } else {
      definitions[dependency.tagName] = {
        instanceName: dependency.instanceName,
        moduleURL,
        source,
        url: moduleURL,
        isEntry: depth === 1,
      };
    }
  }
  ancestors.delete(moduleURL.href);
}

async function initializeCustomElement(
  elementURL: URL,
  tagName?: string,
  node: Partial<SsrNode> = {},
  props: unknown = {},
): Promise<SsrElement | undefined> {
  // Import first so the module can register its elements before we look up the tag.
  const component = (await import(elementURL.href)) as ComponentModule;
  const registry = customElements as unknown as {
    get(name: string): CustomElementConstructor | undefined;
  };
  const element = tagName === undefined ? component.default : registry.get(tagName);
  const dataLoader = component.getData;
  const data = props ? props : dataLoader ? await dataLoader(props) : {};

  if (element) {
    const elementInstance = new element(data);

    Object.assign(elementInstance, node);

    await elementInstance.connectedCallback();

    return elementInstance;
  }
}

// Keep the existing public props contract while checking the implementation as unknown.
function renderToString(
  elementURL: URL,
  wrappingEntryTag?: boolean,
  props?: any,
): Promise<RenderResult>;
async function renderToString(
  elementURL: URL,
  wrappingEntryTag = true,
  props: unknown = {},
): Promise<RenderResult> {
  const definitions: Definitions = {};
  const modules: ModuleCache = new Map();
  const entry = await analyzeModule(elementURL, modules);
  const elementTagName = wrappingEntryTag ? entry.tagName : undefined;
  await registerDependencies(entry, definitions, elementTagName ? 1 : 0, modules);
  const elementInstance = await initializeCustomElement(elementURL, undefined, undefined, props);

  let html;

  // in case the entry point isn't valid
  if (elementInstance) {
    elementInstance.nodeName = elementTagName ?? '';
    elementInstance.tagName = elementTagName ?? '';

    await renderComponentRoots(
      elementInstance.shadowRoot
        ? {
            nodeName: '#document-fragment',
            childNodes: [elementInstance],
          }
        : elementInstance,
      definitions,
    );

    html =
      wrappingEntryTag && elementTagName
        ? `
        <${elementTagName}>
          ${serialize(elementInstance as unknown as H.ParentNode)}
        </${elementTagName}>
      `
        : serialize(elementInstance as unknown as H.ParentNode);
  } else {
    console.warn('WARNING: No custom element class found for this entry point.');
  }

  return {
    html,
    metadata: definitions,
  };
}

async function renderFromHTML(html: string, elements: URL[] = []): Promise<HtmlRenderResult> {
  const definitions: Definitions = {};
  const modules: ModuleCache = new Map();

  for (const url of elements) {
    const entry = await analyzeModule(url, modules);
    await registerDependencies(entry, definitions, 1, modules);
  }

  const elementTree = getParse(html)(html);
  const finalTree = await renderComponentRoots(elementTree, definitions);

  return {
    html: serialize(finalTree as unknown as H.ParentNode),
    metadata: definitions,
  };
}

export { renderToString, renderFromHTML };
