/*
 * Use Case
 * Render custom elements without a default export.
 *
 * User Result
 * Only the root component passed to renderToString requires a default export.
 *
 * User Workspace
 * src/
 *   no-export.js
 *   header.js
 *   footer.js
 */

import { expect } from 'chai';
import { renderToString, renderFromHTML } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom elements without a default export';

  describe(LABEL, function () {
    describe('renderToString', () => {
      let rawHtml;
      let meta;

      before(async function () {
        const { html, metadata } = await renderToString(
          new URL('./src/no-export.js', import.meta.url),
        );

        rawHtml = html;
        meta = metadata;
      });

      it('should return undefined for a root without a default export', function () {
        expect(rawHtml).to.equal(undefined);
      });

      it('should keep the definition without selecting it as the root', function () {
        expect(meta['app-no-export-example'].isEntry).to.equal(false);
      });

      it('should not render a registered custom element with only a named export', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/header.js', import.meta.url),
        );

        expect(html).to.equal(undefined);
        expect(metadata['app-no-export-header'].isEntry).to.equal(false);
      });
    });

    describe('renderFromHTML', () => {
      // https://github.com/ProjectEvergreen/wcc/issues/360
      it('should render a named export consistently across instances and calls', async function () {
        const header = new URL('./src/header.js', import.meta.url);
        const contents = '<app-no-export-header></app-no-export-header>'.repeat(2);
        const expected =
          '<app-no-export-header><template shadowrootmode="open">' +
          '<header>This is the header component.</header>' +
          '</template></app-no-export-header>';
        const first = await renderFromHTML(contents, [header]);
        const second = await renderFromHTML(contents, [header]);

        expect(first.html.replace(/>\s+</g, '><')).to.equal(expected.repeat(2));
        expect(second.html).to.equal(first.html);
        expect(first.metadata['app-no-export-header'].isEntry).to.equal(true);
      });

      it('should render a registered element with no exports', async function () {
        const { html, metadata } = await renderFromHTML(
          '<app-no-export-footer></app-no-export-footer>',
          [new URL('./src/footer.js', import.meta.url)],
        );

        expect(html).to.include('<footer>This is the footer component.</footer>');
        expect(metadata['app-no-export-footer'].isEntry).to.equal(true);
      });
    });
  });
});
