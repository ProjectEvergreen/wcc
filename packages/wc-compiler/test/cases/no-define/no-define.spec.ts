/*
 * Use Case
 * Render modules that do not register a custom element on import.
 *
 * User Result
 * Should run without any errors from the DOM shim.
 *
 * User Workspace
 * src/
 *   no-define.js
 *   footer.js
 *   header.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderToString, renderFromHTML, type Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Unregistered custom elements';

  describe(LABEL, function () {
    describe('renderToString', () => {
      let rawHtml: string | undefined;
      let meta: Metadata;

      before(async function () {
        const { html, metadata } = await renderToString(
          new URL('./src/no-define.js', import.meta.url),
        );

        rawHtml = html;
        meta = metadata;
      });

      it('should not throw an error', function () {
        assert.equal(rawHtml, undefined);
      });

      it('should not have any definition', function () {
        assert.equal(Object.keys(meta).length, 0);
      });

      it('renders an unregistered default export without returning a metadata key', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/footer.js', import.meta.url),
        );

        assert.ok(html !== undefined);
        assert.ok(html.includes('<footer>This is the footer component.</footer>'));
        assert.deepEqual(metadata, {});
      });

      it('does not wrap a root whose define call never ran', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/header.js', import.meta.url),
        );

        assert.ok(html !== undefined);
        assert.ok(html.includes('<header>This is the header component.</header>'));
        assert.ok(!html.includes('<app-no-define-header>'));
        assert.equal(metadata['app-no-define-header'].isEntry, false);
      });
    });

    describe('renderFromHTML', () => {
      let rawHtml: string;
      let meta: Metadata;
      const contents = `
        <html>
          <head>
            <title>No Registration Test</title>
          </head>
          <body>
            <app-no-define-header></app-no-define-header>
            <h1>Hello World</h1>
            <app-no-define-footer></app-no-define-footer>
          </body>
        </html>
      `;

      before(async function () {
        const { html, metadata } = await renderFromHTML(contents, [
          new URL('./src/footer.js', import.meta.url),
          new URL('./src/header.js', import.meta.url),
        ]);

        rawHtml = html;
        meta = metadata;
      });

      it('should leave unregistered tags unchanged even with a default export', function () {
        assert.equal(
          rawHtml.replace(/ /g, '').replace(/\n/g, ''),
          contents.replace(/ /g, '').replace(/\n/g, ''),
        );
      });

      it('should only discover the definition in the header module', function () {
        assert.deepEqual(Object.keys(meta), ['app-no-define-header']);
      });

      it('should preserve fallback content without registration or a default export', async function () {
        const input = '<app-no-define>Fallback content</app-no-define>';
        const { html, metadata } = await renderFromHTML(input, [
          new URL('./src/no-define.js', import.meta.url),
        ]);

        assert.equal(html, input);
        assert.deepEqual(metadata, {});
      });
    });
  });
});
