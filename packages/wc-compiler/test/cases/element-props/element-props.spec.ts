/*
 * Use Case
 * Run wcc against a component that passes properties to a child component.
 *
 * User Result
 * Should return the expected HTML output based on the content of the passed property.
 *
 * User Workspace
 * src/
 *   index.js
 *   renderer.js
 *   components/
 *     prop-passer.js
 *     prop-receiver.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Element w/ Element Properties';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/index.js', import.meta.url));
    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have a prop-receiver component with a heading tag with text content equal to "bar"', function () {
      assert.equal(dom.window.document.querySelector('prop-receiver h2')?.textContent, 'bar');
    });
  });
});
