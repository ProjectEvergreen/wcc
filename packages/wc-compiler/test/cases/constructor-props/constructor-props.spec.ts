/*
 * Use Case
 * Run wcc against a custom element passing in constructor props.
 *
 * User Result
 * Should return the expected HTML output based on the fetched content from constructor props.
 *
 * User Workspace
 * src/
 *   index.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Element w/ constructor props';
  const postId = 1;
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(
      new URL('./src/index.js', import.meta.url),
      false,
      postId,
    );

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have a heading tag with the postId', function () {
      assert.equal(
        dom.window.document.querySelectorAll('h1')[0].textContent,
        `Fetched Post ID: ${postId}`,
      );
    });

    it('should have a second heading tag with the title', function () {
      assert.equal(
        dom.window.document.querySelectorAll('h2')[0].textContent,
        'sunt aut facere repellat provident occaecati excepturi optio reprehenderit',
      );
    });

    it('should have a heading tag with the body', function () {
      assert.equal(
        dom.window.document.querySelectorAll('p')[0].textContent.startsWith('quia et suscipit'),
        true,
      );
    });
  });
});
