import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderToString } from 'wc-compiler';

// https://github.com/ProjectEvergreen/wcc/issues/117
describe('renderToString with multiple components in one module', () => {
  it('should render an unregistered Header without using Navigation as its wrapper', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/unregistered-root.js', import.meta.url),
    );

    assert.equal(html, '<header>My Personal Blog</header>');
    assert.deepEqual(Object.keys(metadata), ['wcc-navigation']);
    assert.equal(metadata['wcc-navigation'].isEntry, false);
  });

  it('should match the default export registered through an alias before Navigation', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/default-export-registered-first.js', import.meta.url),
    );

    assert.equal(
      html!.replace(/>\s+</g, '><').trim(),
      '<wcc-first-header><header><wcc-first-nav><nav>First</nav></wcc-first-nav></header></wcc-first-header>',
    );
    assert.equal(metadata['wcc-first-header'].isEntry, true);
    assert.equal(metadata['wcc-first-nav'].isEntry, false);
  });

  it('should match the default export registered after Navigation', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/default-export-registered-last.js', import.meta.url),
    );

    assert.equal(
      html!.replace(/>\s+</g, '><').trim(),
      '<wcc-last-header><template shadowrootmode="open"><header><wcc-last-nav><nav>Last</nav></wcc-last-nav></header></template></wcc-last-header>',
    );
    assert.equal(metadata['wcc-last-header'].isEntry, true);
    assert.equal(metadata['wcc-last-nav'].isEntry, false);
  });
});
