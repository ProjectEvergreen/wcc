/*
 * Use Case
 * Run wcc against a custom element with getData function and declarative shadow dom
 *
 * User Result
 * Should return the expected HTML output based on the attribute values.
 *
 * User Workspace
 * src/
 *   components/
 *     counter.js
 *   index.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Element w/ getData and Shadow DOM';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/index.js', import.meta.url));

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have one top level <wcc-counter> custom element with a <template> with an open shadowroot', function () {
      assert.equal(
        dom.window.document.querySelectorAll('wcc-counter template[shadowrootmode="open"]').length,
        1,
      );
      assert.equal(dom.window.document.querySelectorAll('wcc-counter template').length, 1);
    });

    describe('static page content', function () {
      it('should have the expected static content for the page', function () {
        assert.equal(dom.window.document.querySelector('h1')?.textContent, 'Counter');
      });
    });

    describe('custom <wcc-counter> element', function () {
      let counterContentsDom: JSDOM;
      let count: number;

      before(function () {
        counterContentsDom = new JSDOM(
          dom.window.document.querySelectorAll('wcc-counter template[shadowrootmode="open"]')[0]
            .innerHTML,
        );
        const script = counterContentsDom.window.document.querySelector(
          'script[type="application/json"]',
        );
        assert.ok(script);
        const data: unknown = JSON.parse(script.textContent);
        assert.ok(
          data && typeof data === 'object' && 'count' in data && typeof data.count === 'number',
        );
        count = data.count;
      });

      it('should have two <button> tags within the <wcc-counter> shadowroot', function () {
        assert.equal(counterContentsDom.window.document.querySelectorAll('button').length, 2);
      });

      it('should have a <span> with the value of the attribute as its text content', function () {
        const innerCount =
          counterContentsDom.window.document.querySelector('span#count')?.textContent;

        assert.ok(innerCount !== undefined);
        assert.equal(count, parseInt(innerCount, 10));
      });
    });
  });
});
