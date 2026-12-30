import { renderToString } from 'wc-compiler';
import { parseJsx } from 'wc-compiler/jsx-loader';
import { generate } from 'astring';
import { transform } from 'sucrase';
import { parse } from 'acorn';

// Blob modules can import these bindings from this worker's own module URL.
export { effect } from 'wc-compiler/effect';
export { Signal } from 'signal-polyfill';

export type PlaygroundFile = { extension: 'js' | 'ts' | 'jsx' | 'tsx'; source: string };
export type Result = { output: string } | { error: string };

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<PlaygroundFile>) => Promise<void>;
  postMessage: (message: Result) => void;
};

function moduleUrl(source: string) {
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

function compileSource({ extension, source }: PlaygroundFile) {
  if (extension === 'ts') {
    return transform(source, { transforms: ['typescript'] }).code;
  }

  if (extension === 'jsx' || extension === 'tsx') {
    const sourceURL = moduleUrl(source);
    try {
      return generate(parseJsx(new URL(sourceURL)));
    } finally {
      URL.revokeObjectURL(sourceURL);
    }
  }

  return source;
}

// Workers don't inherit page import maps.
// Rewrite only static module specifiers, including WCC's generated effect import, leaving component text untouched.
function resolveImports(code: string) {
  if (!code.includes('wc-compiler/effect') && !code.includes('signal-polyfill')) return code;

  const program = parse(code, { ecmaVersion: 'latest', sourceType: 'module' });

  for (const node of program.body.reverse()) {
    if (node.type !== 'ImportDeclaration') continue;
    const { value, start, end } = node.source;
    if (value === 'wc-compiler/effect' || value === 'signal-polyfill') {
      code = code.slice(0, start) + JSON.stringify(import.meta.url) + code.slice(end);
    }
  }

  return code;
}

scope.onmessage = async ({ data }) => {
  let inputURL: string | undefined;

  try {
    const code = compileSource(data);
    inputURL = moduleUrl(resolveImports(code));

    const { html } = await renderToString(new URL(inputURL), true);
    if (html === undefined) throw new Error('Export a custom element class as the default export.');

    scope.postMessage({ output: html });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  } finally {
    if (inputURL) URL.revokeObjectURL(inputURL);
  }
};
