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

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderToString, renderFromHTML } from 'wc-compiler';
import type { Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom elements without a default export';

  describe(LABEL, function () {
    describe('renderToString', () => {
      let rawHtml: string | undefined;
      let meta: Metadata;

      before(async function () {
        const { html, metadata } = await renderToString(
          new URL('./src/no-export.js', import.meta.url),
        );

        rawHtml = html;
        meta = metadata;
      });

      it('should return undefined for a root without a default export', function () {
        assert.equal(rawHtml, undefined);
      });

      it('should keep the definition without selecting it as the root', function () {
        assert.equal(meta['app-no-export-example'].isEntry, false);
      });

      it('should not render a registered custom element with only a named export', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/header.js', import.meta.url),
        );

        assert.equal(html, undefined);
        assert.equal(metadata['app-no-export-header'].isEntry, false);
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

        assert.equal(first.html.replace(/>\s+</g, '><'), expected.repeat(2));
        assert.equal(second.html, first.html);
        assert.equal(first.metadata['app-no-export-header'].isEntry, true);
      });

      it('should render a registered element with no exports', async function () {
        const { html, metadata } = await renderFromHTML(
          '<app-no-export-footer></app-no-export-footer>',
          [new URL('./src/footer.js', import.meta.url)],
        );

        assert.ok(html.includes('<footer>This is the footer component.</footer>'));
        assert.equal(metadata['app-no-export-footer'].isEntry, true);
      });
    });
  });
});
