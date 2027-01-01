/*
 * Use Case
 * Run wcc against an "HTML" Web Component.
 * https://blog.jim-nielsen.com/2023/html-web-components/
 *
 * User Result
 * Should return the expected HTML with no template tags or Shadow Roots.
 *
 * User Workspace
 * src/
 *   components/
 *     caption.js
 *     picture-frame.js
 *   pages/
 *     index.js
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import fs from 'fs/promises';
import { renderToString } from 'wc-compiler';
import { parseFragment, serialize } from 'parse5';

describe('Run WCC For ', function () {
  const LABEL = 'HTML (Light DOM) Web Components';
  let dom: JSDOM;
  let pictureFrame: NodeListOf<Element>;
  let expectedHtml: string;
  let actualHtml: string;

  before(async function () {
    const { html } = await renderToString(new URL('./src/pages/index.js', import.meta.url));

    assert.ok(html !== undefined);
    actualHtml = html;
    dom = new JSDOM(actualHtml);
    pictureFrame = dom.window.document.querySelectorAll('wcc-picture-frame');

    // We want to compare using canonical html (i.e. strip self-closing tags)
    const rawExpectedHtml = await fs.readFile(new URL('./expected.html', import.meta.url), 'utf-8');
    expectedHtml = serialize(parseFragment(rawExpectedHtml));
  });

  describe(LABEL, function () {
    it('should not have any <template> tags within the document', function () {
      assert.equal(dom.window.document.querySelectorAll('template').length, 0);
    });

    it('should only have one <wcc-picture-frame> tag', function () {
      assert.equal(pictureFrame.length, 1);
    });

    it('should have the expected image from userland in the HTML', () => {
      const img = pictureFrame[0].querySelectorAll('.picture-frame img');

      assert.equal(img.length, 1);
      assert.equal(img[0].getAttribute('alt'), 'Greenwood logo');
      assert.equal(
        img[0].getAttribute('src'),
        'https://www.greenwoodjs.io/assets/greenwood-logo-og.png',
      );
    });

    it('should have the expected Author name <span> from userland in the HTML', () => {
      const img = pictureFrame[0].querySelectorAll('.picture-frame img + br + span');

      assert.equal(img.length, 1);
      assert.equal(img[0].textContent, 'Author: WCC');
    });

    it('should have the expected title attribute content in the nested <wcc-caption> tag', () => {
      const caption = pictureFrame[0].querySelectorAll('.picture-frame wcc-caption .caption');
      const heading = caption[0].querySelectorAll('.heading');

      assert.equal(caption.length, 1);
      assert.equal(heading.length, 1);
      assert.equal(heading[0].textContent, 'Greenwood');
    });

    it('should have the expected copyright content in the nested <wcc-caption> tag', () => {
      const caption = pictureFrame[0].querySelectorAll('.picture-frame wcc-caption .caption');
      const span = caption[0].querySelectorAll('span');

      assert.equal(span.length, 1);
      assert.equal(span[0].textContent, '© 2024');
    });

    it('should have the expected recursively generated HTML', () => {
      assert.equal(
        actualHtml.replace(/ /g, '').replace(/\n/g, ''),
        expectedHtml.replace(/ /g, '').replace(/\n/g, ''),
      );
    });
  });
});
