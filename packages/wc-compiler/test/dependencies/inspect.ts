import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { extname } from 'node:path';
import type { RenderFromSourceOptions } from 'wc-compiler';

const imports = new Set<string>();

registerHooks({
  resolve(specifier, context, nextResolve) {
    imports.add(specifier);
    return nextResolve(specifier, context);
  },
});

const [api, fixture] = process.argv.slice(2);
switch (api) {
  case 'wc-compiler/jsx': {
    const { compileJsx } = await import('wc-compiler/jsx');
    compileJsx('export const view = <p>Hello</p>;');
    break;
  }
  case 'renderToString': {
    await import('wc-compiler/register');
    const { renderToString } = await import('wc-compiler');
    const { html } = await renderToString(new URL(fixture, import.meta.url));
    assert(html, `Expected rendered HTML for ${fixture}`);
    break;
  }
  case 'renderFromSource': {
    const { renderFromSource } = await import('wc-compiler');
    const source = readFileSync(new URL(fixture, import.meta.url), 'utf8');
    const { html } = await renderFromSource(source, {
      extension: extname(fixture).slice(1) as RenderFromSourceOptions['extension'],
    });
    assert(html, `Expected rendered HTML for ${fixture}`);
    break;
  }
  default:
    throw new Error(`Unknown compiler API: ${api}`);
}

console.log(JSON.stringify({ imports: [...imports], signal: typeof Signal !== 'undefined' }));
