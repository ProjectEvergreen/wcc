/*
 * Use Case
 * Run wcc against a custom element using constructible stylesheets.
 *
 * User Result
 * Should return the expected HTML and no error instatiating a CSSStyleSheet..
 *
 * User Workspace
 * src/
 *   components/
 *     header/
 *       header.js
 *   pages/
 *     index.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Constructible Stylesheets usage';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have one top level <wcc-header> element with a <template> with an open shadowroot', function () {
      assert.equal(
        dom.window.document.querySelectorAll('wcc-header template[shadowrootmode="open"]').length,
        1,
      );
      assert.equal(dom.window.document.querySelectorAll('template').length, 1);
    });
  });
});
