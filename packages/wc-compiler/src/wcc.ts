// this must come first
import { getParse } from './dom-shim.js';
import { walkSimple, parseModule } from './ast.js';
import { typescriptOptions } from './sucrase-options.js';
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
    hydrate?: string;
  };
};

interface RenderResult {
  html: string | undefined;
  metadata: Metadata;
}

interface HtmlRenderResult extends RenderResult {
  html: string;
}

export interface RenderFromSourceOptions {
  extension?: 'js' | 'ts' | 'jsx' | 'tsx';
  baseURL?: URL;
  /** Exact specifier-to-URL mappings for imports in the source entry. */
  importMap?: Record<string, string>;
  /** Called once with the entry's JavaScript before import resolution and execution. */
  onCompile?: (javascript: string) => void;
  wrappingEntryTag?: boolean;
  props?: unknown;
}

interface ComponentModule {
  default?: CustomElementConstructor;
  getData?: (props: unknown) => unknown | Promise<unknown>;
}

// Preserve the existing public function-type names alongside the functions.
export type renderToString = typeof renderToString;
export type renderFromHTML = typeof renderFromHTML;
export type renderFromSource = typeof renderFromSource;

function definitionTagName(
  node: E.CallExpression['arguments'][number] | undefined,
): string | undefined {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.raw;
  return undefined;
}

async function transformModule(
  extension: string | undefined,
  moduleContents: string,
): Promise<string> {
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
    return transform(moduleContents, typescriptOptions).code;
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

async function renderComponentRoots<T extends SsrNode>(tree: T, definitions: Metadata): Promise<T> {
  for (const node of tree.childNodes ?? []) {
    if (node.tagName && node.tagName.indexOf('-') > 0) {
      const { tagName } = node;
      const attrs = node.attrs ?? [];

      if (definitions[tagName]) {
        const { moduleURL } = definitions[tagName];
        // Import first so the module can register its elements before we look up the tag.
        const component = (await import(moduleURL.href)) as ComponentModule;
        const elementInstance = await initializeCustomElement(
          component,
          registeredElement(tagName),
          node,
        );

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

interface SourceModule {
  moduleURL: URL;
  source: string;
  dependencies: ModuleDependency[];
}

type ResolvedSpecifier = { start: number; end: number; url: string };

// Discover imports and definitions in source order, including those emitted by the JSX compiler.
function analyzeModule(
  source: string,
  baseURL?: URL,
  specifiers?: ResolvedSpecifier[],
  importMap?: RenderFromSourceOptions['importMap'],
) {
  const dependencies: ModuleDependency[] = [];

  function resolveSpecifier(node: E.Literal, isStatic = true) {
    const specifier = node.value;
    if (typeof specifier !== 'string') return;

    const mapped =
      importMap && Object.hasOwn(importMap, specifier) ? importMap[specifier] : undefined;
    const target = mapped ?? specifier;
    const relative = /^(?:\/|\.\.?\/)/.test(target);
    if (!relative && !specifiers) return;
    if (relative && !baseURL) {
      throw new TypeError(`A baseURL is required to resolve "${target}" from source.`);
    }

    const url = relative
      ? new URL(target, baseURL)
      : new URL(mapped ?? import.meta.resolve(specifier));
    // Follow mapped component files for metadata, leaving runtime modules like the
    // playground's worker bundle to the native loader.
    const discover = relative || (mapped && url.protocol === 'file:');
    if (isStatic && discover && /\.(?:js|jsx|ts|tsx)$/.test(target)) {
      dependencies.push(url);
    }
    if (specifiers) {
      const { start, end } = node as E.Literal & { start: number; end: number };
      specifiers.push({ start, end, url: url.href });
    }
  }

  // Acorn walks synchronously. Collect imports and definitions in encounter order
  // so we can await each imported module before registering later definitions.
  walkSimple(parseModule(source), {
    ImportDeclaration(node) {
      resolveSpecifier(node.source);
    },
    ExportNamedDeclaration(node) {
      if (specifiers && node.source) resolveSpecifier(node.source);
    },
    ExportAllDeclaration(node) {
      if (specifiers) resolveSpecifier(node.source);
    },
    ImportExpression(node) {
      if (specifiers && node.source.type === 'Literal') resolveSpecifier(node.source, false);
    },
    ExpressionStatement(node) {
      if (!isCustomElementDefinitionNode(node)) return;
      const [tag, component] = node.expression.arguments;
      const name = definitionTagName(tag);
      if (name && component?.type === 'Identifier') {
        dependencies.push({ tagName: name, instanceName: component.name });
      }
    },
  });

  return { source, dependencies };
}

async function loadModule(moduleURL: URL) {
  const contents = await readFile(moduleURL, 'utf-8');
  const source = await transformModule(moduleURL.pathname.split('.').pop(), contents);
  return analyzeModule(source, moduleURL);
}

// A data URL has no directory or package scope. Resolve only module specifiers in
// the executable copy, keeping the original JavaScript intact for consumers.
function createSourceModule(
  source: string,
  { baseURL, importMap }: RenderFromSourceOptions,
): SourceModule {
  const specifiers: ResolvedSpecifier[] = [];
  const entry = analyzeModule(source, baseURL, specifiers, importMap);

  // Replace from the end so Acorn's source offsets remain valid.
  for (const { start, end, url } of specifiers.reverse()) {
    source = source.slice(0, start) + JSON.stringify(url) + source.slice(end);
  }

  const moduleURL = new URL(`data:text/javascript,${encodeURIComponent(source)}`);
  return { ...entry, moduleURL };
}

/**
 * Visit each module once per render. Return its direct imports so an unregistered
 * layout can select them as entries even when they also occur deeper in the graph.
 */
async function registerDependencies(
  input: URL | SourceModule,
  definitions: Metadata,
  visited = new Set<string>(),
): Promise<URL[]> {
  const moduleURL = input instanceof URL ? input : input.moduleURL;
  if (visited.has(moduleURL.href)) return [];
  visited.add(moduleURL.href);

  const { source, dependencies } = input instanceof URL ? await loadModule(input) : input;
  const imports: URL[] = [];

  for (const dependency of dependencies) {
    if (dependency instanceof URL) {
      imports.push(dependency);
      await registerDependencies(dependency, definitions, visited);
    } else {
      definitions[dependency.tagName] = {
        instanceName: dependency.instanceName,
        moduleURL,
        source,
        isEntry: false,
      };
    }
  }
  return imports;
}

function markEntryModules(definitions: Metadata, urls: URL[]): void {
  const entries = new Set(urls.map((url) => url.href));

  for (const definition of Object.values(definitions)) {
    definition.isEntry = entries.has(definition.moduleURL.href);
  }
}

function registeredElement(tagName: string): CustomElementConstructor | undefined {
  return customElements.get(tagName) as unknown as CustomElementConstructor | undefined;
}

async function initializeCustomElement(
  component: ComponentModule,
  element: CustomElementConstructor | undefined,
  node: Partial<SsrNode> = {},
  props: unknown = {},
): Promise<SsrElement | undefined> {
  const dataLoader = component.getData;
  const data = props ? props : dataLoader ? await dataLoader(props) : {};

  if (element) {
    const elementInstance = new element(data);

    Object.assign(elementInstance, node);

    await elementInstance.connectedCallback();

    return elementInstance;
  }
}

async function renderEntry(
  entry: URL | SourceModule,
  wrappingEntryTag: boolean,
  props: unknown,
): Promise<RenderResult> {
  const definitions: Metadata = {};
  const imports = await registerDependencies(entry, definitions);
  const elementURL = entry instanceof URL ? entry : entry.moduleURL;
  const component = (await import(elementURL.href)) as ComponentModule;
  const root = component.default;

  // A registration may use an alias, or its define call may never have run.
  const elementTagName = root
    ? Object.keys(definitions).find((tag) => registeredElement(tag) === root)
    : undefined;

  if (elementTagName) {
    definitions[elementTagName].isEntry = true;
  } else if (root) {
    markEntryModules(definitions, imports);
  }

  const elementInstance = await initializeCustomElement(component, root, undefined, props);
  let html;

  // in case the entry point isn't valid
  if (elementInstance) {
    elementInstance.nodeName = elementTagName ?? '';
    elementInstance.tagName = elementTagName ?? '';

    // The root has already been initialized. Only render its descendants.
    if (elementInstance.shadowRoot) {
      elementInstance.childNodes = [
        ...elementInstance.shadowRoot.childNodes,
        ...elementInstance.childNodes,
      ];
    }

    await renderComponentRoots(elementInstance, definitions);
    const contents = serialize(elementInstance as unknown as H.ParentNode);

    html =
      wrappingEntryTag && elementTagName
        ? `
        <${elementTagName}>
          ${contents}
        </${elementTagName}>
      `
        : contents;
  } else {
    console.warn('WARNING: No custom element class found for this entry point.');
  }

  return {
    html,
    metadata: definitions,
  };
}

function renderToString(
  elementURL: URL,
  wrappingEntryTag = true,
  props: any = {},
): Promise<RenderResult> {
  return renderEntry(elementURL, wrappingEntryTag, props);
}

/** Compile and execute a trusted component module without writing an entry file. */
async function renderFromSource(
  source: string,
  {
    extension = 'js',
    baseURL,
    importMap,
    onCompile,
    wrappingEntryTag = true,
    props,
  }: RenderFromSourceOptions = {},
): Promise<RenderResult> {
  const javascript = await transformModule(extension, source);
  onCompile?.(javascript);
  const entry = createSourceModule(javascript, { baseURL, importMap });
  return renderEntry(entry, wrappingEntryTag, props);
}

async function renderFromHTML(html: string, elements: URL[] = []): Promise<HtmlRenderResult> {
  const definitions: Metadata = {};
  const visited = new Set<string>();

  for (const url of elements) {
    await registerDependencies(url, definitions, visited);
  }

  markEntryModules(definitions, elements);

  const elementTree = getParse(html)(html);
  const finalTree = await renderComponentRoots(elementTree, definitions);

  return {
    html: serialize(finalTree as unknown as H.ParentNode),
    metadata: definitions,
  };
}

export { renderToString, renderFromHTML, renderFromSource };
