/*
 * Use Case
 * Run wcc against a custom elements using TypeScript
 *
 * User Result
 * Should return the expected HTML and JavaScript output.
 *
 * User Workspace
 * src/
 *   greeting.ts
 *   app.ts
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element using TypeScript';
  let dom: JSDOM;
  let greetingSource: string;

  before(async function () {
    const { html, metadata } = await renderToString(new URL('./src/app.ts', import.meta.url));

    dom = new JSDOM(html);
    greetingSource = metadata['wcc-greeting'].source;
  });

  describe(LABEL, function () {
    describe('Greeting component in TypeScript', function () {
      let headings: NodeListOf<HTMLHeadingElement>;

      before(async function () {
        headings = dom.window.document.querySelectorAll('h3');
      });

      it('should server render the expected greeting', () => {
        assert.equal(headings.length, 1);
        assert.equal(headings[0].textContent, 'Hello TypeScript!');
      });

      it('should return JavaScript for the TypeScript dependency in metadata', () => {
        assert.ok(greetingSource.includes('class Greeting extends HTMLElement'));
        assert.ok(!greetingSource.includes('interface User'));
        assert.ok(!greetingSource.includes('const user: User'));
      });
    });
  });
});
