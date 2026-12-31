import { expect } from 'chai';
import { renderToString } from 'wc-compiler';

// https://github.com/ProjectEvergreen/wcc/issues/117
describe('renderToString with multiple components in one module', () => {
  it('should render an unregistered Header without using Navigation as its wrapper', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/unregistered-root.js', import.meta.url),
    );

    expect(html).to.equal('<header>My Personal Blog</header>');
    expect(Object.keys(metadata)).to.deep.equal(['wcc-navigation']);
    expect(metadata['wcc-navigation'].isEntry).to.equal(false);
  });

  it('should match the default export registered through an alias before Navigation', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/default-export-registered-first.js', import.meta.url),
    );

    expect(html.replace(/>\s+</g, '><').trim()).to.equal(
      '<wcc-first-header><header><wcc-first-nav><nav>First</nav></wcc-first-nav></header></wcc-first-header>',
    );
    expect(metadata['wcc-first-header'].isEntry).to.equal(true);
    expect(metadata['wcc-first-nav'].isEntry).to.equal(false);
  });

  it('should match the default export registered after Navigation', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/default-export-registered-last.js', import.meta.url),
    );

    expect(html.replace(/>\s+</g, '><').trim()).to.equal(
      '<wcc-last-header><template shadowrootmode="open"><header><wcc-last-nav><nav>Last</nav></wcc-last-nav></header></template></wcc-last-header>',
    );
    expect(metadata['wcc-last-header'].isEntry).to.equal(true);
    expect(metadata['wcc-last-nav'].isEntry).to.equal(false);
  });
});
