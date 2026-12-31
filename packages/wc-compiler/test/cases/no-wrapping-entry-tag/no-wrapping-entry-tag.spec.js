import { expect } from 'chai';
import { renderToString } from 'wc-compiler';

describe('renderToString wrappingEntryTag', () => {
  const headerURL = new URL('./src/no-wrap.js', import.meta.url);
  const contents = '<header><wcc-nested-nav><nav>Home</nav></wcc-nested-nav></header>';

  it('should wrap the registered root by default', async () => {
    const { html } = await renderToString(headerURL);

    expect(html.replace(/>\s+</g, '><').trim()).to.equal(
      `<wcc-outer-header>${contents}</wcc-outer-header>`,
    );
  });

  it('should omit only the outer tag when wrapping is disabled', async () => {
    const { html } = await renderToString(headerURL, false);

    expect(html).to.equal(contents);
  });
});
