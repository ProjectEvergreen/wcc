import { expect } from 'chai';
import { renderToString } from 'wc-compiler';

describe('JSX document roots', () => {
  it('preserves a standalone <head> without adding <html> or <body>', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/head.jsx', import.meta.url),
      false,
    );
    const expected = '<head><title>My page</title></head>';

    expect(metadata['wcc-page-head'].source.replace(/>\s+</g, '><')).to.contain(
      `this.innerHTML = \`${expected}\``,
    );
    expect(html.replace(/>\s+</g, '><')).to.equal(expected);
  });

  it('preserves a standalone <body> without adding <html> or <head>', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/body.jsx', import.meta.url),
      false,
    );
    const expected = '<body><p>Hello</p></body>';

    expect(metadata['wcc-page-body'].source.replace(/>\s+</g, '><')).to.contain(
      `this.innerHTML = \`${expected}\``,
    );
    expect(html.replace(/>\s+</g, '><')).to.equal(expected);
  });

  it('keeps <head> and <body> siblings in a JSX fragment', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/fragment.jsx', import.meta.url),
      false,
    );
    const expected = '<head><title>My page</title></head><body><p>Hello</p></body>';

    expect(metadata['wcc-page-fragment'].source.replace(/>\s+</g, '><')).to.contain(
      `this.innerHTML = \`${expected}\``,
    );
    expect(html.replace(/>\s+</g, '><')).to.equal(expected);
  });

  it('preserves <head> content in an explicit HTML document', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/document.jsx', import.meta.url),
      false,
    );
    const expected = '<html><head><title>My page</title></head><body><p>Hello</p></body></html>';

    expect(metadata['wcc-page-document'].source.replace(/>\s+</g, '><')).to.contain(
      `this.innerHTML = \`${expected}\``,
    );
    expect(html.replace(/>\s+</g, '><')).to.equal(expected);
  });
});
