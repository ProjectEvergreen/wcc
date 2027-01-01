/*
 * Use Case
 * Run wcc against two components, one with an open shadow root and one with a closed shadow root.
 *
 * User Result
 * Should return the expected attribute value for shadowrootmode on the template tag based on the shadow root mode of each component.
 *
 * User Workspace
 * src/
 *   index.js
 *   components/
 *     closed-shadow-component.js
 *     open-shadow-component.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Elements w/ Closed and Open Shadowrootmode';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/index.js', import.meta.url));
    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have exactly one open shadowrootmode template', function () {
      assert.equal(
        dom.window.document.querySelectorAll(
          'open-shadow-component template[shadowrootmode="open"]',
        ).length,
        1,
      );
    });

    it('should preserve shadow templates when class names are minified', async function () {
      const root = new HTMLElement().attachShadow({ mode: 'open' });
      const constructor = Object.getPrototypeOf(root).constructor;
      const name = Object.getOwnPropertyDescriptor(constructor, 'name');
      assert.ok(name);

      try {
        Object.defineProperty(constructor, 'name', { value: 'MinifiedClass' });
        const { html } = await renderToString(new URL('./src/index.js', import.meta.url));
        const { window } = new JSDOM(html);

        for (const mode of ['open', 'closed']) {
          const template = window.document.querySelector(
            `${mode}-shadow-component template[shadowrootmode="${mode}"]`,
          );
          assert.ok(template instanceof window.HTMLTemplateElement, `${mode} shadow template`);
          assert.ok(template.content.querySelector('h2')?.textContent.includes('Shadow Root'));
        }
      } finally {
        Object.defineProperty(constructor, 'name', name);
      }
    });

    it('should have exactly one closed shadowrootmode template', function () {
      assert.equal(
        dom.window.document.querySelectorAll(
          'closed-shadow-component template[shadowrootmode="closed"]',
        ).length,
        1,
      );
    });

    // https://github.com/ProjectEvergreen/wcc/issues/330
    it('should preserve shadow templates when class names are minified', async function () {
      const root = new HTMLElement().attachShadow({ mode: 'open' });
      const constructor = Object.getPrototypeOf(root).constructor;
      const name = Object.getOwnPropertyDescriptor(constructor, 'name');
      assert.ok(name);

      try {
        Object.defineProperty(constructor, 'name', { value: 'MinifiedClass' });
        const { html } = await renderToString(new URL('./src/index.js', import.meta.url));
        const { window } = new JSDOM(html);

        for (const mode of ['open', 'closed']) {
          const template = window.document.querySelector(
            `${mode}-shadow-component template[shadowrootmode="${mode}"]`,
          );
          assert.ok(template instanceof window.HTMLTemplateElement, `${mode} shadow template`);
          assert.ok(template.content.querySelector('h2')?.textContent.includes('Shadow Root'));
        }
      } finally {
        Object.defineProperty(constructor, 'name', name);
      }
    });
  });
});
