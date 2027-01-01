/*
 * Use Case
 * Run wcc against a single custom element using addEventListener
 *
 * User Result
 * Should run without any errors from the DOM shim.
 *
 * User Workspace
 * src/
 *   my-component.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element using addEventListener';
  let rawHtml: string;

  before(async function () {
    const { html } = await renderToString(new URL('./src/my-component.js', import.meta.url));

    assert.ok(html !== undefined);
    rawHtml = html;
  });

  describe(LABEL, function () {
    it('should do something', function () {
      assert.ok(rawHtml.includes('<h1>It worked!</h1>'));
    });
  });
});
