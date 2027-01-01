/*
 * Use Case
 * Run wcc against a nested custom elements using JSX render function
 *
 * User Result
 * Should return the expected HTML and JavaScript output.
 *
 * User Workspace
 * src/
 *   badge.jsx
 *   counter.jsx
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString, type Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element using JSX';
  let dom: JSDOM;
  let meta: Metadata;
  let output: string;

  before(async function () {
    const { html, metadata } = await renderToString(new URL('./src/counter.jsx', import.meta.url));

    assert.ok(html !== undefined);
    output = html;
    meta = metadata;
    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    describe('<Counter> component w/ <Badge>', function () {
      describe('Metadata', () => {
        it('should return a JSX definition in metadata', () => {
          assert.equal(Object.keys(meta).length, 2);
          assert.notEqual(meta['wcc-counter-jsx'].source, undefined);
          assert.notEqual(meta['wcc-badge'].source, undefined);
        });
      });

      describe('Attributes', () => {
        // <wcc-badge count={completedTodos.length}></wcc-badge>
        it('should handle a member expression', () => {
          const badge = dom.window.document.querySelectorAll('wcc-badge')[0];
          const span = badge.querySelectorAll('span')[0];

          assert.equal(badge.getAttribute('count'), '0');
          assert.equal(span.getAttribute('class'), 'unmet');
          assert.equal(span.textContent.trim(), '0');
        });
      });

      describe('Event Handling', () => {
        // <button onclick={this.decrement}> - </button>
        it('should handle a this expression', () => {
          assert.ok(
            meta['wcc-counter-jsx'].source.includes(
              "addEventListener('click', event => this.decrement(event))",
            ),
          );
        });

        // <button onclick={this.count -= 1}> - </button>
        it('should handle an assignment expression with implicit reactivity using this.render', () => {
          assert.ok(
            meta['wcc-counter-jsx'].source
              .replace(/\s+/g, '')
              .includes("addEventListener('click',()=>{this.count-=1;this.render();})"),
          );
        });
      });

      describe('Expressions', () => {
        it('should preserve HTML entities in static text and attribute values', () => {
          const element = dom.window.document.querySelector('#html-entities');
          assert.ok(element);

          assert.equal(element.textContent.trim(), '$ & <template>');
          assert.equal(element.getAttribute('title'), '$ &');
        });

        // <span>You have clicked {count} times</span>
        it('should handle an expression', () => {
          const element = dom.window.document.querySelectorAll('span#expression')[0];

          assert.equal(element.textContent.trim(), '0');
        });
      });

      describe('Inferred Observability', () => {
        it('should not infer observability by default', () => {
          const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');

          assert.ok(!actual.includes('staticgetobservedAttributes()'));
          assert.ok(!actual.includes('attributeChangedCallback'));
          assert.ok(!output.includes('data-wcc'));
        });
      });
    });
  });
});
