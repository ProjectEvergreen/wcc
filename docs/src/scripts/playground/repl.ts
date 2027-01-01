import { renderToString } from 'wc-compiler';
import { compileJsx } from 'wc-compiler/jsx';
import { Signal } from 'signal-polyfill';
import { transform } from 'sucrase';
import { parse } from 'acorn';
import { typescriptOptions } from '../../../../packages/wc-compiler/src/sucrase-options.ts';
import { getDiagnostic } from './diagnostics.ts';

// Blob modules can import these bindings from this worker's own module URL.
export { effect } from 'wc-compiler/effect';
export { Signal };

export type PlaygroundFile = {
  filename: string;
  extension: 'js' | 'ts' | 'jsx' | 'tsx';
  source: string;
};
export type Output = { html: string; javascript: string; metadata: string };
export type Result =
  | Output
  | {
      error: string;
      position?: { lineNumber: number; column: number };
      javascript?: string;
    };

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<PlaygroundFile>) => Promise<void>;
  postMessage: (message: Result) => void;
};

function moduleUrl(source: string) {
  return URL.createObjectURL(new Blob([source], { type: 'application/javascript' }));
}

function compileSource({ extension, source }: PlaygroundFile) {
  if (extension === 'ts') {
    return transform(source, typescriptOptions).code;
  }

  if (extension === 'jsx' || extension === 'tsx') {
    // WCC sees the compiled JavaScript Blob, so initialize Signals here for JSX.
    (globalThis as typeof globalThis & { Signal?: typeof Signal }).Signal ??= Signal;
    return compileJsx(source);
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
  let javascript: string | undefined;

  try {
    // Keep the compiled module available even if importing or rendering it fails.
    javascript = compileSource(data);
    inputURL = moduleUrl(resolveImports(javascript));

    const { html, metadata } = await renderToString(new URL(inputURL), true);
    if (html === undefined) throw new Error('Export a custom element class as the default export.');

    // Serialize URL objects before crossing the worker boundary. The blob expires below.
    scope.postMessage({
      html,
      javascript,
      metadata: JSON.stringify(
        metadata,
        (_, value) => (value === inputURL ? data.filename : value),
        2,
      ),
    });
  } catch (error) {
    scope.postMessage(getDiagnostic(error, data, javascript));
  } finally {
    if (inputURL) URL.revokeObjectURL(inputURL);
  }
};
