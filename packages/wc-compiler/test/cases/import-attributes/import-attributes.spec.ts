/*
 * Use Case
 * Run wcc against a custom element using import attributes.
 *
 * User Result
 * Should return the expected HTML and no error parsing an import attribute.
 *
 * User Workspace
 * src/
 *   components/
 *     header/
 *       data.json
 *       header.js
 *   pages/
 *     index.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Import Attributes usage';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have the expected static content for the page', function () {
      assert.equal(dom.window.document.querySelector('h1')!.textContent, 'Home Page');
    });

    it('should have a <header> tag within the document', function () {
      assert.equal(dom.window.document.querySelectorAll('header').length, 1);
    });

    it('should have two links within the <nav> element sourced from a JSON file', function () {
      const links = dom.window.document.querySelectorAll('header nav ul li');

      assert.equal(links.length, 2);
    });
  });
});
