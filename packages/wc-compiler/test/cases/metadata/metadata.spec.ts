/*
 * Use Case
 * Run wcc against custom elements with declarative shadow dom and get the metadata graph.
 *
 * User Result
 * Should return the expected asset graph and entries.
 *
 * User Workspace
 * src/
 *   components/
 *     footer.js
 *     header.js
 *     menu.js
 *     navigation.js
 *     toolbar.js
 *   pages/
 *     index.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderFromHTML, renderToString } from 'wc-compiler';
import type { Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Metadata graph';
  let assetMetadata: Metadata;

  before(async function () {
    const { metadata } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    assetMetadata = metadata;
  });

  describe(LABEL, function () {
    it('should have three custom elements in the asset graph', function () {
      assert.equal(Object.keys(assetMetadata).length, 3);
    });

    it('should have the correct attributes for each asset', function () {
      Object.entries(assetMetadata).forEach((asset) => {
        assert.notEqual(asset[0], undefined);
        assert.notEqual(asset[1].instanceName, undefined);
        assert.notEqual(asset[1].moduleURL, undefined);
      });
    });

    it('should return the footer moduleURL from both renderers', async () => {
      const footerURL = new URL('./src/components/footer.js', import.meta.url);
      const { metadata } = await renderFromHTML('<wcc-footer></wcc-footer>', [footerURL]);

      assert.equal(assetMetadata['wcc-footer'].moduleURL.href, footerURL.href);
      assert.equal(metadata['wcc-footer'].moduleURL.href, footerURL.href);
    });

    it('should return a hydrate hint only for the footer', function () {
      assert.equal(assetMetadata['wcc-footer'].hydrate, 'lazy');
      assert.equal(assetMetadata['wcc-header'].hydrate, undefined);
      assert.equal(assetMetadata['wcc-navigation'].hydrate, undefined);
    });

    describe('renderToString entry points for a layout', () => {
      it('should mark the footer module as an entry point', function () {
        assert.equal(assetMetadata['wcc-footer'].isEntry, true);
      });

      it('should mark the header module as an entry point', function () {
        assert.equal(assetMetadata['wcc-header'].isEntry, true);
      });

      it('should not mark the nested navigation module as an entry point', function () {
        assert.equal(assetMetadata['wcc-navigation'].isEntry, false);
      });
    });

    describe('renderFromHTML entry points when Header imports Navigation', () => {
      const html = '<wcc-header></wcc-header>';
      const headerURL = new URL('./src/components/header.js', import.meta.url);
      const navigationURL = new URL('./src/components/navigation.js', import.meta.url);

      it('should mark only Header when only its URL is supplied', async function () {
        const { metadata } = await renderFromHTML(html, [headerURL]);

        assert.equal(metadata['wcc-header'].isEntry, true);
        assert.equal(metadata['wcc-navigation'].isEntry, false);
      });

      it('should mark both modules when Navigation is listed after Header', async function () {
        const { metadata } = await renderFromHTML(html, [headerURL, navigationURL]);

        assert.equal(metadata['wcc-header'].isEntry, true);
        assert.equal(metadata['wcc-navigation'].isEntry, true);
      });

      it('should mark both modules when Navigation is listed before Header', async function () {
        const { metadata } = await renderFromHTML(html, [navigationURL, headerURL]);

        assert.equal(metadata['wcc-header'].isEntry, true);
        assert.equal(metadata['wcc-navigation'].isEntry, true);
      });
    });

    describe('Entry points when Toolbar imports Menu and each module defines two tags', () => {
      const toolbarURL = new URL('./src/components/toolbar.js', import.meta.url);

      it('renderFromHTML should mark both definitions in the supplied module even if only Search is used', async () => {
        const { html, metadata } = await renderFromHTML('<wcc-search></wcc-search>', [toolbarURL]);

        assert.equal(html, '<wcc-search><input type="search"></wcc-search>');
        assert.equal(metadata['wcc-toolbar'].isEntry, true);
        assert.equal(metadata['wcc-search'].isEntry, true);
        assert.equal(metadata['wcc-menu'].isEntry, false);
        assert.equal(metadata['wcc-menu-item'].isEntry, false);
      });

      it('renderToString should mark only the registered root by default', async () => {
        const { metadata } = await renderToString(toolbarURL);

        assert.equal(metadata['wcc-toolbar'].isEntry, true);
        assert.equal(metadata['wcc-search'].isEntry, false);
        assert.equal(metadata['wcc-menu'].isEntry, false);
        assert.equal(metadata['wcc-menu-item'].isEntry, false);
      });

      it('renderToString should return the same metadata with or without the wrapper', async () => {
        const wrapped = await renderToString(toolbarURL);
        const unwrapped = await renderToString(toolbarURL, false);

        assert.deepEqual(unwrapped.metadata, wrapped.metadata);
      });
    });
  });
});
