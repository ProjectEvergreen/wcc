/*
 * Use Case
 * Run wcc against a nested custom elements using JSX render function and Declarative Shadow DOM.
 *
 * User Result
 * Should return the expected HTML and JavaScript output.
 *
 * User Workspace
 * src/
 *   heading.jsx
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString, type Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element using JSX and Declarative Shadow DOM';
  let dom: JSDOM;
  let meta: Metadata;

  before(async function () {
    const { html, metadata } = await renderToString(new URL('./src/heading.jsx', import.meta.url));

    meta = metadata;
    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    describe('<wcc-heading> component', function () {
      let heading: Element | null;

      before(async function () {
        heading = dom.window.document.querySelector('wcc-heading template[shadowrootmode="open"]');
      });

      describe('Metadata', () => {
        it('should return a JSX definition in metadata', () => {
          assert.equal(Object.keys(meta).length, 1);
          assert.notEqual(meta['wcc-heading'].source, undefined);
        });
      });

      describe('Declarative Shadow DOM (<template> tag)', () => {
        it('should handle a this expression', () => {
          assert.ok(heading);
        });
      });

      describe('Event Handling', () => {
        // <button onclick={this.sayHello}>Get a greeting!</button>
        it('should handle a this expression', () => {
          assert.ok(
            meta['wcc-heading'].source.includes(
              "$evRoot0?.querySelector(':scope > button:nth-of-type(",
            ),
          );
          assert.ok(
            meta['wcc-heading'].source.includes(
              "addEventListener('click', event => this.sayHello(event))",
            ),
          );
        });

        // <button onclick={(e) => { console.log({ e }); }}> Click Me</button>
        it('should handle an inline event handler with custom event identifier', () => {
          assert.ok(
            meta['wcc-heading'].source
              .replace(/\s+/g, '')
              .includes("addEventListener('click',e=>{console.log({e});})"),
          );
        });
      });

      describe('Attribute Contents', () => {
        it('should handle a this expression', () => {
          assert.ok(heading);
          const wrapper = new JSDOM(heading.innerHTML);
          const header = wrapper.window.document.querySelector('h1');
          assert.ok(header);

          assert.equal(header.textContent.trim(), 'Hello, World!');
        });
      });
    });
  });
});
