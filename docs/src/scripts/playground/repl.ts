import { renderFromSource } from 'wc-compiler';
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

scope.onmessage = async ({ data }) => {
  let javascript: string | undefined;

  try {
    const { html, metadata } = await renderFromSource(data.source, {
      extension: data.extension,
      importMap: {
        'wc-compiler/effect': import.meta.url,
        'signal-polyfill': import.meta.url,
      },
      onCompile(code) {
        javascript = code;
      },
    });
    if (html === undefined) throw new Error('Export a custom element class as the default export.');

    scope.postMessage({
      html,
      javascript: javascript ?? '',
      metadata: JSON.stringify(
        metadata,
        (key, value) => (key === 'moduleURL' ? data.filename : value),
        2,
      ),
    });
  } catch (error) {
    scope.postMessage(getDiagnostic(error, data, javascript));
  }
};
