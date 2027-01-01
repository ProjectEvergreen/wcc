/*
 * Use Case
 * Run wcc against nested custom elements with declarative shadow dom
 *
 * User Result
 * Should return the expected HTML output for all levels of element nesting.
 *
 * User Workspace
 * src/
 *   assets/
 *     navigation.js
 *   components/
 *     footer.js
 *     header.js
 *   pages/
 *     index.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Nested Custom Element w/ Declarative Shadow DOM';
  let dom: JSDOM;
  let pageContentsDom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    dom = new JSDOM(html);
    pageContentsDom = new JSDOM(
      dom.window.document.querySelectorAll('wcc-home template[shadowrootmode="open"]')[0].innerHTML,
    );
  });

  describe(LABEL, function () {
    it('should have one top level <template> with an open shadowroot', function () {
      assert.equal(
        dom.window.document.querySelectorAll('template[shadowrootmode="open"]').length,
        1,
      );
      assert.equal(dom.window.document.querySelectorAll('template').length, 1);
    });

    describe('custom footer element', function () {
      let footerContentsDom: JSDOM;

      before(function () {
        footerContentsDom = new JSDOM(
          pageContentsDom.window.document.querySelectorAll(
            'wcc-footer template[shadowrootmode="open"]',
          )[0].innerHTML,
        );
      });

      it('should have a <footer> tag within the <template> shadowroot', function () {
        assert.equal(footerContentsDom.window.document.querySelectorAll('footer').length, 1);
      });

      it('should have expected content within the <footer> tag', function () {
        const content = footerContentsDom.window.document.querySelector('footer h4 a')?.textContent;

        assert.ok(content?.includes('My Blog'));
      });
    });

    describe('static page content', function () {
      it('should have the expected static content for the page', function () {
        assert.equal(pageContentsDom.window.document.querySelector('h1')?.textContent, 'Home Page');
      });
    });

    describe('custom header element with nested navigation element', function () {
      let headerContentsDom: JSDOM;

      before(function () {
        headerContentsDom = new JSDOM(
          pageContentsDom.window.document.querySelectorAll(
            'wcc-header template[shadowrootmode="open"]',
          )[0].innerHTML,
        );
      });

      it('should have a <header> tag within the <template> shadowroot', function () {
        assert.equal(headerContentsDom.window.document.querySelectorAll('header').length, 1);
      });

      it('should have expected content within the <header> tag', function () {
        const content = headerContentsDom.window.document.querySelector('header a h4')?.textContent;

        assert.ok(content?.includes('My Personal Blog'));
      });

      describe('nested navigation element', function () {
        let navigationContentsDom: JSDOM;

        before(function () {
          navigationContentsDom = new JSDOM(
            headerContentsDom.window.document.querySelectorAll(
              'wcc-navigation template[shadowrootmode="open"]',
            )[0].innerHTML,
          );
        });

        it('should have a <nav> tag within the <template> shadowroot', function () {
          assert.equal(navigationContentsDom.window.document.querySelectorAll('nav').length, 1);
        });

        it('should have three links within the <nav> element', function () {
          const links = navigationContentsDom.window.document.querySelectorAll('nav ul li a');

          assert.equal(links.length, 3);
        });
      });
    });
  });
});
