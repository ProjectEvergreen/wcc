/*
 * Use Case
 * Run wcc against nested custom elements using just innerHTML to intentionally NOT render Shadow DOM.
 *
 * User Result
 * Should return the expected HTML with no template tags or Shadow Roots.
 *
 * User Workspace
 * src/
 *   components/
 *     navigation.js
 *     header.js
 *   pages/
 *     index.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Nested Custom Element using only innerHTML (no Shadow DOM)';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should not have any <template> tags within the document', function () {
      assert.equal(dom.window.document.querySelectorAll('template').length, 0);
    });

    describe('static page content', function () {
      it('should have the expected static content for the page', function () {
        assert.equal(dom.window.document.querySelector('h1')?.textContent, 'Home Page');
      });
    });

    describe('custom header element with nested navigation element', function () {
      let headerContentsDom: JSDOM;

      before(function () {
        headerContentsDom = new JSDOM(dom.window.document.querySelectorAll('header')[0].innerHTML);
      });

      it('should have a <header> tag within the document', function () {
        assert.equal(dom.window.document.querySelectorAll('header').length, 1);
      });

      it('should have expected content within the <header> tag', function () {
        const content = headerContentsDom.window.document.querySelector('a h4')?.textContent;

        assert.ok(content?.includes('My Personal Blog'));
      });

      describe('nested navigation element', function () {
        let navigationContentsDom: JSDOM;

        before(function () {
          navigationContentsDom = new JSDOM(
            dom.window.document.querySelectorAll('wcc-navigation')[0].innerHTML,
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
