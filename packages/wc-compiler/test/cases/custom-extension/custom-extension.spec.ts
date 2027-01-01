/*
 * Use Case
 * Run wcc against a single custom element that uses a custom extension for a CSS file.
 *
 * User Result
 * Should return the expected HTML output.
 *
 * User Workspace
 * src/
 *   banner.css
 *   banner.js
 *   footer.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderFromHTML } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element w/ a custom extension reference (CSS)';
  let dom: JSDOM;
  let rawHtml: string;

  before(async function () {
    const { html } = await renderFromHTML('<wcc-footer></wcc-footer>', [
      new URL('./src/footer.js', import.meta.url),
    ]);

    rawHtml = html;
    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should NOT have a <head> tag in the content of the page', function () {
      assert.equal(rawHtml.indexOf('<head>') >= 0, false);
    });

    it('should NOT have a <title> tag in the content of the page', function () {
      assert.equal(rawHtml.indexOf('<title>') >= 0, false);
    });

    it('should NOT have a <body> tag in the content of the page', function () {
      assert.equal(rawHtml.indexOf('<body>') >= 0, false);
    });

    it('should have one top level <wcc-footer> element with a <template> with an open shadowroot', function () {
      assert.equal(
        dom.window.document.querySelectorAll('wcc-footer template[shadowrootmode="open"]').length,
        1,
      );
      assert.equal(dom.window.document.querySelectorAll('template').length, 1);
    });

    describe('<footer> component and content', function () {
      let footer: JSDOM;

      before(async function () {
        footer = new JSDOM(
          dom.window.document.querySelectorAll('wcc-footer template[shadowrootmode="open"]')[0]
            .innerHTML,
        );
      });

      it('should have one <footer> tag within the <template> shadowroot', function () {
        assert.equal(footer.window.document.querySelectorAll('footer').length, 1);
      });

      it('should have the expected content for the <footer> tag', function () {
        const banner = footer.window.document.querySelector('wcc-banner template');
        assert.ok(banner instanceof footer.window.HTMLTemplateElement);
        const links = banner.content.querySelectorAll('h4 a');

        assert.equal(links.length, 1);
        assert.match(links[0].textContent, /My Blog/);
      });
    });
  });
});
