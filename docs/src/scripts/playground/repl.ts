import { renderFromSource } from 'wc-compiler';
import { compileJsx } from 'wc-compiler/jsx';
import { transform } from 'sucrase';
import { typescriptOptions } from '../../../../packages/wc-compiler/src/sucrase-options.ts';
import { getDiagnostic } from './diagnostics.ts';
import type { RenderFromSourceOptions } from 'wc-compiler';

// Workers don't inherit page import maps. Expose both bindings from the worker bundle.
export { effect } from 'wc-compiler/effect';
export { Signal } from 'signal-polyfill';

export type PlaygroundFile = {
  filename: string;
  extension: NonNullable<RenderFromSourceOptions['extension']>;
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

// If rendering fails or no entry was registered, recover the JavaScript tab without
// executing the component a second time.
function compileSource({ extension, source }: PlaygroundFile) {
  try {
    if (extension === 'ts') return transform(source, typescriptOptions).code;
    if (extension === 'jsx' || extension === 'tsx') return compileJsx(source);
    return source;
  } catch {
    // Preserve the original compiler diagnostic.
    return undefined;
  }
}

scope.onmessage = async ({ data }) => {
  try {
    const { html, metadata } = await renderFromSource(data.source, {
      extension: data.extension,
      importMap: {
        'wc-compiler/effect': import.meta.url,
        'signal-polyfill': import.meta.url,
      },
    });
    if (html === undefined) throw new Error('Export a custom element class as the default export.');

    const entry = Object.values(metadata).find((definition) => definition.isEntry);
    scope.postMessage({
      html,
      javascript: entry?.source ?? compileSource(data) ?? '',
      metadata: JSON.stringify(
        metadata,
        (key, value) => (key === 'moduleURL' ? data.filename : value),
        2,
      ),
    });
  } catch (error) {
    scope.postMessage(getDiagnostic(error, data, compileSource(data)));
  }
};
