import type { dependencies } from './dependencies.ts';
import type { Output } from './repl.ts';

export function createPreview(
  { html, javascript }: Pick<Output, 'html' | 'javascript'>,
  modules: typeof dependencies,
) {
  const frame = document.createElement('iframe');
  frame.title = 'Interactive component preview';
  frame.sandbox.add('allow-scripts');
  frame.referrerPolicy = 'no-referrer';

  // Keep JavaScript (including literal </script> tags) inside the bootstrap.
  // Only the HTML goes through the document parser, for declarative shadow roots.
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const sources = JSON.stringify([modules, javascript]).replaceAll('<', '\\u003c');
  frame.srcdoc = `<!doctype html>
<html lang="en">
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' blob:; style-src 'unsafe-inline'; worker-src 'none'; base-uri 'none'; form-action 'none'">
  <script nonce="${nonce}">
    function showError(error) {
      const message = document.createElement('pre');
      message.setAttribute('role', 'alert');
      message.style.whiteSpace = 'pre-wrap';
      message.textContent = 'Preview error: ' + (error?.message || error);
      document.body.replaceChildren(message);
    }

    addEventListener('error', event => showError(event.message));
    addEventListener('unhandledrejection', event => showError(event.reason));

    // Blob URLs belong to this document and expire when the frame is removed.
    function moduleUrl(source) {
      return URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    }

    const [modules, component] = ${sources};
    const imports = {};
    for (const [name, source] of Object.entries(modules)) imports[name] = moduleUrl(source);

    const map = document.createElement('script');
    map.type = 'importmap';
    map.nonce = document.currentScript.nonce;
    map.textContent = JSON.stringify({ imports });
    document.head.append(map);

    addEventListener('DOMContentLoaded', async () => {
      try {
        globalThis.Signal = (await import('signal-polyfill')).Signal;
        await import(moduleUrl(component));
      } catch (error) {
        showError(error);
      }
    }, { once: true });
  </script>
</head>
<body>${html}</body>
</html>`;
  return frame;
}
