import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToString } from 'wc-compiler';

describe('renderToString wrappingEntryTag', () => {
  const headerURL = new URL('./src/no-wrap.js', import.meta.url);
  const contents = '<header><wcc-nested-nav><nav>Home</nav></wcc-nested-nav></header>';

  it('should wrap the registered root by default', async () => {
    const { html } = await renderToString(headerURL);

    assert.equal(
      html!.replace(/>\s+</g, '><').trim(),
      `<wcc-outer-header>${contents}</wcc-outer-header>`,
    );
  });

  it('should omit only the outer tag when wrapping is disabled', async () => {
    const { html } = await renderToString(headerURL, false);

    assert.equal(html, contents);
  });
});
