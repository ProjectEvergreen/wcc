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
 *     navigation.js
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

    describe('Entry Points', () => {
      it('should mark the footer module as an entry point', function () {
        expect(assetMetadata['wcc-footer'].isEntry).to.equal(true);
      });

      it('should mark the header module as an entry point', function () {
        expect(assetMetadata['wcc-header'].isEntry).to.equal(true);
      });

      it('should mark the navigation module as NOT entry point', function () {
        expect(assetMetadata['wcc-navigation'].isEntry).to.equal(false);
      });

      it('should register a nested dependency again when it is also an explicit entry point', async function () {
        const { metadata } = await renderFromHTML(
          '<wcc-header></wcc-header><wcc-navigation></wcc-navigation>',
          [
            new URL('./src/components/header.js', import.meta.url),
            new URL('./src/components/navigation.js', import.meta.url),
          ],
        );

        expect(metadata['wcc-navigation'].isEntry).to.equal(true);
      });
    });
  });
});
