/*
 * Use Case
 * Run wcc against custom elements with declarative shadow dom that use `<slot>` and other custom content.
 *
 * User Result
 * Should return the expected slotted HTML output for all custom elements.
 *
 * User Workspace
 * src/
 *   components/
 *     my-paragraph.js
 *   pages/
 *     index.js
 */

import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Element w/ Declarative Shadow DOM and using children and <slot> content';
  let dom: JSDOM;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    dom = new JSDOM(html);
  });

  describe(LABEL, function () {
    it('should have one two top level <wcc-paragraph> custom elements with a <template> with an open shadowroot', function () {
      assert.equal(
        dom.window.document.querySelectorAll('wcc-paragraph template[shadowrootmode="open"]')
          .length,
        2,
      );
      assert.equal(dom.window.document.querySelectorAll('wcc-paragraph template').length, 2);
    });

    describe('<my-paragraph> with default <slot> content', function () {
      let paragraphContentsDom: JSDOM;

      before(function () {
        paragraphContentsDom = new JSDOM(
          dom.window.document.querySelectorAll(
            'wcc-paragraph.default template[shadowrootmode="open"]',
          )[0].innerHTML,
        );
      });

      it('should have one <my-paragraph> tag for the default content', function () {
        assert.equal(paragraphContentsDom.window.document.querySelectorAll('p').length, 1);
      });

      it('should have one <my-paragraph> tag with the default content', function () {
        assert.equal(
          paragraphContentsDom.window.document.querySelector('p')?.textContent,
          'My default text',
        );
      });
    });

    describe('<my-paragraph> with custom <slot> content', function () {
      let paragraphContentsDom: JSDOM;
      let paragraphContentsLightDom: JSDOM;

      before(function () {
        paragraphContentsDom = new JSDOM(
          dom.window.document.querySelectorAll(
            'wcc-paragraph.custom template[shadowrootmode="open"]',
          )[0].innerHTML,
        );
        paragraphContentsLightDom = new JSDOM(
          dom.window.document.querySelectorAll('wcc-paragraph.custom')[0].innerHTML,
        );
      });

      it('should have one <my-paragraph> tag for the default content', function () {
        assert.equal(paragraphContentsDom.window.document.querySelectorAll('p').length, 1);
      });

      it('should have one <span> tag with the custom content in the light DOM', function () {
        assert.equal(
          paragraphContentsLightDom.window.document.querySelector('span')?.textContent,
          "Let's have some different text!",
        );
      });
    });
  });
});
