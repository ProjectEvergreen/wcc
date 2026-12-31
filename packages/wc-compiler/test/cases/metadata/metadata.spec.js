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
import { expect } from 'chai';
import { renderFromHTML, renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Metadata graph';
  let assetMetadata;

  before(async function () {
    const { metadata } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    assetMetadata = metadata;
  });

  describe(LABEL, function () {
    it('should have three custom elements in the asset graph', function () {
      expect(Object.keys(assetMetadata).length).to.equal(3);
    });

    it('should have the correct attributes for each asset', function () {
      Object.entries(assetMetadata).forEach((asset) => {
        expect(asset[0]).to.not.be.undefined;
        expect(asset[1].instanceName).to.not.be.undefined;
        expect(asset[1].moduleURL).to.not.be.undefined;
      });
    });

    it('should return the footer module with a hydrate hint', function () {
      const hydrateScripts = Object.entries(assetMetadata).filter(
        (asset) => asset[1].hydrate === 'lazy',
      );

      expect(hydrateScripts[0][0]).to.equal('wcc-footer');
    });

    describe('renderToString entry points for a layout', () => {
      it('should mark the footer module as an entry point', function () {
        expect(assetMetadata['wcc-footer'].isEntry).to.equal(true);
      });

      it('should mark the header module as an entry point', function () {
        expect(assetMetadata['wcc-header'].isEntry).to.equal(true);
      });

      it('should not mark the nested navigation module as an entry point', function () {
        expect(assetMetadata['wcc-navigation'].isEntry).to.equal(false);
      });
    });

    describe('renderFromHTML entry points when Header imports Navigation', () => {
      const html = '<wcc-header></wcc-header>';
      const headerURL = new URL('./src/components/header.js', import.meta.url);
      const navigationURL = new URL('./src/components/navigation.js', import.meta.url);

      it('should mark only Header when only its URL is supplied', async function () {
        const { metadata } = await renderFromHTML(html, [headerURL]);

        expect(metadata['wcc-header'].isEntry).to.equal(true);
        expect(metadata['wcc-navigation'].isEntry).to.equal(false);
      });

      it('should mark both modules when Navigation is listed after Header', async function () {
        const { metadata } = await renderFromHTML(html, [headerURL, navigationURL]);

        expect(metadata['wcc-header'].isEntry).to.equal(true);
        expect(metadata['wcc-navigation'].isEntry).to.equal(true);
      });

      it('should mark both modules when Navigation is listed before Header', async function () {
        const { metadata } = await renderFromHTML(html, [navigationURL, headerURL]);

        expect(metadata['wcc-header'].isEntry).to.equal(true);
        expect(metadata['wcc-navigation'].isEntry).to.equal(true);
      });
    });

    describe('Entry points when Toolbar imports Menu and each module defines two tags', () => {
      const toolbarURL = new URL('./src/components/toolbar.js', import.meta.url);

      it('renderFromHTML should mark both definitions in the supplied module even if only Search is used', async () => {
        const { html, metadata } = await renderFromHTML('<wcc-search></wcc-search>', [toolbarURL]);

        expect(html).to.equal('<wcc-search><input type="search"></wcc-search>');
        expect(metadata['wcc-toolbar'].isEntry).to.equal(true);
        expect(metadata['wcc-search'].isEntry).to.equal(true);
        expect(metadata['wcc-menu'].isEntry).to.equal(false);
        expect(metadata['wcc-menu-item'].isEntry).to.equal(false);
      });

      it('renderToString should mark only the registered root by default', async () => {
        const { metadata } = await renderToString(toolbarURL);

        expect(metadata['wcc-toolbar'].isEntry).to.equal(true);
        expect(metadata['wcc-search'].isEntry).to.equal(false);
        expect(metadata['wcc-menu'].isEntry).to.equal(false);
        expect(metadata['wcc-menu-item'].isEntry).to.equal(false);
      });

      it('renderToString should return the same metadata with or without the wrapper', async () => {
        const wrapped = await renderToString(toolbarURL);
        const unwrapped = await renderToString(toolbarURL, false);

        expect(unwrapped.metadata).to.deep.equal(wrapped.metadata);
      });
    });
  });
});
