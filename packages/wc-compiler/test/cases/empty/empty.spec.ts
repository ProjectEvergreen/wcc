/*
 * Use Case
 * Run wcc against a single custom element using with no internal definitions
 *
 * User Result
 * Should run without any errors from the DOM shim.
 *
 * User Workspace
 * src/
 *   empty.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element with an empty class definition';
  let rawHtml: string | undefined;

  before(async function () {
    const { html } = await renderToString(new URL('./src/empty.js', import.meta.url));

    rawHtml = html;
  });

  describe(LABEL, function () {
    it('should be an empty string', function () {
      assert.equal(rawHtml, '');
    });
  });
});
