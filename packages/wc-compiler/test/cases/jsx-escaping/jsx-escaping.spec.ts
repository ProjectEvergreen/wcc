import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import fs from 'fs/promises';
import { renderFromHTML, renderToString } from 'wc-compiler';

describe('JSX HTML escaping', () => {
  it('should share one static helper for escaped text and attributes', async () => {
    const { metadata } = await renderFromHTML('<wcc-escaping></wcc-escaping>', [
      new URL('./src/escaping.jsx', import.meta.url),
    ]);
    const expected = await fs.readFile(
      new URL('./fixtures/escaping/escape-html.txt', import.meta.url),
      'utf-8',
    );
    const source = metadata['wcc-escaping'].source;

    assert.ok(source.replace(/\s+/g, '').includes(expected.replace(/\s+/g, '')));
    assert.equal(source.match(/static \$\$escapeHtml =/g)?.length, 1);
    assert.ok(source.includes('return Escaping.$$escapeHtml(`${value}`);'));
  });

  for (const [attribute, text] of [
    ['<template>', '<template>'],
    ['&lt;template&gt;', '<template>'],
    ['&quot;&lt;template&gt;&quot; &amp; text', '"<template>" & text'],
    ['&amp;lt;template&amp;gt;', '&lt;template&gt;'],
    ['&lt;/h4&gt;&lt;strong&gt;text&lt;/strong&gt;', '</h4><strong>text</strong>'],
  ]) {
    // <wcc-escaping heading="&lt;template&gt;">...</wcc-escaping>
    // const heading = this.getAttribute('heading');
    // <h4 title={heading}>{heading}</h4>
    it(`should preserve attribute-derived text: ${attribute}`, async () => {
      const { html } = await renderFromHTML(
        `<wcc-escaping heading="${attribute}"><p>Original content</p></wcc-escaping>`,
        [new URL('./src/escaping.jsx', import.meta.url)],
      );
      const document = new JSDOM(html).window.document;
      const heading = document.querySelector('h4');
      assert.ok(heading);

      assert.equal(heading.textContent, text);
      assert.equal(heading.getAttribute('title'), text);
      assert.equal(heading.attributes.length, 1);
      assert.equal(heading.childElementCount, 0);
      assert.equal(document.querySelector('textarea')?.textContent, text);
      assert.equal(document.querySelector('#content > p')?.textContent, 'Original content');
      assert.equal(document.querySelector('template'), null);
    });
  }

  // const values = { text: '&lt;template&gt; "quoted" & <strong>text</strong>' };
  // <p title={values.text}>{values.text}</p>
  // <p title='"Hello" &amp; &amp;lt;'>{'<template> &lt;template&gt;'}</p>
  // <p title={'"Hello" &lt;template&gt;'} data-number={0x10}>{42}</p>
  it('should escape member expressions and decode source literals exactly once', async () => {
    const { html } = await renderFromHTML('<wcc-escaping></wcc-escaping>', [
      new URL('./src/escaping.jsx', import.meta.url),
    ]);
    const document = new JSDOM(html).window.document;
    const member = document.querySelector('#member');
    assert.ok(member);

    assert.equal(member.textContent.trim(), '&lt;template&gt; "quoted" & <strong>text</strong>');
    assert.equal(member.getAttribute('title'), member.textContent.trim());
    assert.equal(member.childElementCount, 0);
    assert.equal(
      document.querySelector('#literal')?.textContent.trim(),
      '<template> &lt;template&gt;',
    );
    assert.equal(document.querySelector('#literal')?.getAttribute('title'), '"Hello" & &lt;');
    assert.equal(document.querySelector('#literal')?.attributes.length, 2);
    assert.equal(
      document.querySelector('#expression-literal')?.getAttribute('title'),
      '"Hello" &lt;template&gt;',
    );
    assert.equal(document.querySelector('#expression-literal')?.getAttribute('data-number'), '16');
    assert.equal(document.querySelector('#expression-literal')?.textContent.trim(), '42');
  });

  // const markup = '<strong>Intentional HTML</strong>';
  // const css = 'p > span { color: red; }';
  // const script = 'const comparison = 1 < 2 && 3 > 2;';
  // <div innerHTML={markup}></div>
  // <div innerHTML="&lt;strong&gt;Literal HTML&lt;/strong&gt;"></div>
  // <style>{css}</style>
  // <script>{script}</script>
  it('should insert explicit HTML and preserve style and script contents', async () => {
    const { html } = await renderFromHTML('<wcc-escaping></wcc-escaping>', [
      new URL('./src/escaping.jsx', import.meta.url),
    ]);
    const document = new JSDOM(html).window.document;

    assert.equal(document.querySelector('#markup > strong')?.textContent, 'Intentional HTML');
    assert.equal(document.querySelector('#literal-markup > strong')?.textContent, 'Literal HTML');
    assert.equal(document.querySelector('[innerhtml]'), null);
    assert.equal(document.querySelector('style')?.textContent, 'p > span { color: red; }');
    assert.equal(
      document.querySelector('script')?.textContent,
      'const comparison = 1 < 2 && 3 > 2;',
    );
  });

  // const label = new Signal.State('"<template>" & &lt;');
  // const markup = new Signal.State('<strong>Initial HTML</strong>');
  // <section title={label.get()}>
  //   <p title={label.get()}>Label &amp; &dollar; value: {label.get()}</p>
  //   <div innerHTML={markup.get()}></div>
  // </section>
  it('should preserve signal values and emit text, attribute, and HTML updates', async () => {
    const { html, metadata } = await renderFromHTML(
      '<wcc-reactive-escaping></wcc-reactive-escaping>',
      [new URL('./src/reactive.jsx', import.meta.url)],
    );
    const document = new JSDOM(html).window.document;
    const paragraph = document.querySelector('wcc-reactive-escaping p');
    assert.ok(paragraph);

    assert.equal(paragraph.textContent, 'Label & $ value: "<template>" & &lt;');
    assert.equal(paragraph.getAttribute('title'), '"<template>" & &lt;');
    assert.equal(paragraph.childElementCount, 0);
    assert.equal(
      document.querySelector('wcc-reactive-escaping div > strong')?.textContent,
      'Initial HTML',
    );
    assert.equal(
      document.querySelector('wcc-reactive-escaping section')?.getAttribute('title'),
      '"<template>" & &lt;',
    );
    assert.equal(document.querySelector('[innerhtml]'), null);

    const source = metadata['wcc-reactive-escaping'].source;
    assert.ok(
      source.includes('this.$el0.textContent = ReactiveEscaping.$$tmpl0(this.label.get());'),
    );
    assert.ok(source.includes("this.$el0.setAttribute('title', this.label.get());"));
    assert.ok(source.includes('this.$el1.innerHTML = this.markup.get();'));
    assert.ok(
      source.includes("this.$el2 = this.querySelector(':scope > section:nth-of-type(1)');"),
    );
    assert.ok(source.includes("this.$el2.setAttribute('title', this.label.get());"));
  });

  describe('Shared helper render output', () => {
    // const readText = () => `Value ${++reads}`;
    // const values = { get label() { return readText(); } };
    // <section title={readText()} data-reads={++reads}>
    //   <p>{readText()}</p>
    //   <p>{values.label}</p>
    // </section>
    // Each authored occurrence evaluates once, including the separate readText() calls.
    it('should evaluate calls, getters, and increments once per authored occurrence', async () => {
      const { metadata } = await renderToString(
        new URL('./src/expression-evaluation.jsx', import.meta.url),
      );
      const expected = await fs.readFile(
        new URL('./fixtures/expression-evaluation/render.txt', import.meta.url),
        'utf-8',
      );
      const actual = metadata['wcc-expression-evaluation'].source.replace(/\s+/g, '');

      assert.ok(actual.includes(expected.replace(/\s+/g, '')));
    });

    for (const [label, component, className] of [
      ['Light DOM', 'light-dom-escape-helper', 'LightDomEscapeHelper'],
      ['Shadow DOM', 'shadow-dom-escape-helper', 'ShadowDomEscapeHelper'],
    ]) {
      it(`should emit the complete ${label} render method`, async () => {
        const { metadata } = await renderToString(
          new URL(`./src/${component}.jsx`, import.meta.url),
        );
        const expected = await fs.readFile(
          new URL(`./fixtures/${component}/render.txt`, import.meta.url),
          'utf-8',
        );

        const actual = metadata[`wcc-${component}`].source.replace(/\s+/g, '');
        assert.ok(actual.includes(expected.replace(/\s+/g, '')));
        assert.ok(actual.includes(`return${className}.$$escapeHtml_(\`\${value}\`);`));
      });
    }

    describe('Attribute expressions', () => {
      for (const component of ['non-reactive-attributes', 'reactive-attributes']) {
        it(`should emit the complete ${component} render method`, async () => {
          const { metadata } = await renderToString(
            new URL(`./src/${component}.jsx`, import.meta.url),
          );
          const expected = await fs.readFile(
            new URL(`./fixtures/${component}/render.txt`, import.meta.url),
            'utf-8',
          );
          const actual = metadata[`wcc-${component}`].source.replace(/\s+/g, '');

          assert.ok(actual.includes(expected.replace(/\s+/g, '')));
        });
      }
    });
  });

  describe('Initial signal escaping', () => {
    for (const [label, component, extension, tag] of [
      ['Light DOM JSX', 'reactive', 'jsx', 'wcc-reactive-escaping'],
      ['Shadow DOM TSX', 'reactive-shadow', 'tsx', 'wcc-reactive-shadow-escaping'],
    ]) {
      it(`should escape signal text and attributes while preserving explicit markup in ${label}`, async () => {
        const { metadata } = await renderToString(
          new URL(`./src/${component}.${extension}`, import.meta.url),
        );
        const expected = await fs.readFile(
          new URL(`./fixtures/${component}/render.txt`, import.meta.url),
          'utf-8',
        );
        assert.ok(metadata[tag].source.replace(/\s+/g, '').includes(expected.replace(/\s+/g, '')));
      });
    }
  });
});
