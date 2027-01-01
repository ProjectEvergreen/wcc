/*
 * Use Case
 * Run wcc against a nested custom elements using JSX render function and written in TypeScript
 *
 * User Result
 * Should return the expected HTML and JavaScript output.
 *
 * User Workspace
 * src/
 *   badge.tsx
 *   counter.tsx
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';
import type { Metadata } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Single Custom Element using TSX';
  let dom: JSDOM;
  let meta: Metadata;

  before(async function () {
    const { html, metadata } = await renderToString(new URL('./src/counter.tsx', import.meta.url));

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
        it('should preserve SVG namespaces and attribute casing', () => {
          const svg = dom.window.document.querySelector('wcc-counter-jsx svg')!;

          assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
          assert.equal(svg.getAttribute('viewBox'), '0 0 448 512');
          assert.equal(svg.querySelector('path')!.getAttribute('fill'), 'currentColor');
        });

        // <wcc-badge count={completedTodos.length}></wcc-badge>
        it('should handle a member expression', () => {
          const badge = dom.window.document.querySelectorAll('wcc-badge')[0];
          const span = badge.querySelectorAll('span span')[0];

          assert.equal(badge.getAttribute('count'), '0');
          assert.equal(span.getAttribute('class'), 'unmet');
          assert.equal(span.textContent.trim(), '0');
        });

        //  <img src="badge-icon.png" alt="Badge Icon" width={16} height={16} />
        it('should preserve literal attribute expressions when using TS', () => {
          const badge = dom.window.document.querySelectorAll('wcc-badge')[0];
          const img = badge.querySelectorAll('span img')[0];

          assert.equal(img.getAttribute('src'), 'badge-icon.png');
          assert.equal(img.getAttribute('alt'), 'Badge Icon');
          assert.equal(img.getAttribute('width'), '16');
          assert.equal(img.getAttribute('height'), '16');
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

        // <button onclick={(e: Event) => { console.log({ e }); }}> Click Me</button>
        it('should handle an inline event handler with custom event identifier', () => {
          assert.ok(
            meta['wcc-counter-jsx'].source
              .replace(/\s+/g, '')
              .includes("addEventListener('click',e=>{console.log({e});})"),
          );
        });
      });

      describe('Expressions', () => {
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
        });
      });
    });
  });
});
