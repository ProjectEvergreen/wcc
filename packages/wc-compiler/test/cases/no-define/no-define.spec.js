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

import { expect } from 'chai';
import { renderToString, renderFromHTML } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Unregistered custom elements';

  describe(LABEL, function () {
    describe('renderToString', () => {
      let rawHtml;
      let meta;

      before(async function () {
        const { html, metadata } = await renderToString(
          new URL('./src/no-define.js', import.meta.url),
        );

        rawHtml = html;
        meta = metadata;
      });

      it('should not throw an error', function () {
        expect(rawHtml).to.equal(undefined);
      });

      it('should not have any definition', function () {
        expect(Object.keys(meta).length).to.equal(0);
      });

      it('renders an unregistered default export without returning a metadata key', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/footer.js', import.meta.url),
        );

        expect(html).to.include('<footer>This is the footer component.</footer>');
        expect(metadata).to.deep.equal({});
      });

      it('does not wrap a root whose define call never ran', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/header.js', import.meta.url),
        );

        expect(html).to.include('<header>This is the header component.</header>');
        expect(html).not.to.include('<app-no-define-header>');
        expect(metadata['app-no-define-header'].isEntry).to.equal(false);
      });
    });

    describe('renderFromHTML', () => {
      let rawHtml;
      let meta;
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
        expect(rawHtml.replace(/ /g, '').replace(/\n/g, '')).to.equal(
          contents.replace(/ /g, '').replace(/\n/g, ''),
        );
      });

      it('should only discover the definition in the header module', function () {
        expect(Object.keys(meta)).to.deep.equal(['app-no-define-header']);
      });

      it('should preserve fallback content without registration or a default export', async function () {
        const input = '<app-no-define>Fallback content</app-no-define>';
        const { html, metadata } = await renderFromHTML(input, [
          new URL('./src/no-define.js', import.meta.url),
        ]);

        expect(html).to.equal(input);
        expect(metadata).to.deep.equal({});
      });
    });
  });
});
