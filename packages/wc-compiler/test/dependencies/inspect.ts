import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const imports = new Set<string>();

registerHooks({
  resolve(specifier, context, nextResolve) {
    imports.add(specifier);
    return nextResolve(specifier, context);
  },
});

const fixture = process.argv[2];
if (fixture === 'wc-compiler/jsx') {
  const { compileJsx } = await import('wc-compiler/jsx');
  compileJsx('export const view = <p>Hello</p>;');
} else {
  await import('wc-compiler/register');
  const { renderToString } = await import('wc-compiler');
  const { html } = await renderToString(new URL(fixture, import.meta.url));
  assert(html, `Expected rendered HTML for ${fixture}`);
}

console.log(JSON.stringify({ imports: [...imports], signal: typeof Signal !== 'undefined' }));
