/*
 * Use Case
 * Run wcc against a custom element using JSX render function with inferredObservability enabled
 *
 * User Result
 * Should return the expected JavaScript output.
 *
 * User Workspace
 * src/
 *   badge.jsx
 *   counter.jsx
 *   greeting.jsx
 *   greeting-disabled.jsx
 *   mixed.jsx
 *   multiple.jsx
 *   multiple-separate.jsx
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import fs from 'fs/promises';
import { JSDOM } from 'jsdom';
import { renderFromHTML, renderToString } from 'wc-compiler';
import type { Metadata } from 'wc-compiler';

// TypeScript's CustomElementConstructor omits observedAttributes.
// These tests also check for WCC's generated static parseAttribute helper.
// https://github.com/microsoft/TypeScript-DOM-lib-generator/issues/1338
type Component = CustomElementConstructor & {
  observedAttributes?: string[];
  parseAttribute?: unknown;
};

describe('Run WCC For ', function () {
  const LABEL = 'Custom Elements using JSX and Inferred Observability';
  const effectImport = `import{effect}from'wc-compiler/effect';`;

  describe(LABEL, function () {
    let fixtureAttributeChangedCallback: string;
    let fixtureGetObservedAttributes: string;
    let fixtureStaticTemplates: string;
    let fixtureEffects: string;
    let meta: Metadata;
    let dom: JSDOM;

    before(async function () {
      const { html, metadata } = await renderToString(
        new URL('./src/counter.jsx', import.meta.url),
      );

      meta = metadata;
      dom = new JSDOM(html);

      fixtureAttributeChangedCallback = await fs.readFile(
        new URL('./fixtures/counter/attribute-changed-callback.txt', import.meta.url),
        'utf-8',
      );
      fixtureGetObservedAttributes = await fs.readFile(
        new URL('./fixtures/counter/get-observed-attributes.txt', import.meta.url),
        'utf-8',
      );
      fixtureStaticTemplates = await fs.readFile(
        new URL('./fixtures/counter/static-templates.txt', import.meta.url),
        'utf-8',
      );
      fixtureEffects = await fs.readFile(
        new URL('./fixtures/counter/effects.txt', import.meta.url),
        'utf-8',
      );
    });

    describe('<Counter> component w/ <Badge> and Inferred Observability', function () {
      it('should consume the inferredObservability flag at compile time', () => {
        assert.ok(!meta['wcc-counter-jsx'].source.includes('inferredObservability'));
      });

      it('should infer observability by generating a get observedAttributes method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureGetObservedAttributes.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it('should infer observability by generating an attributeChangedCallback method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureAttributeChangedCallback.replace(/ /g, '').replace(/\n/g, '');
        const [parseAttribute, callback] = expected.split('attributeChangedCallback');

        assert.ok(actual.includes(parseAttribute));
        assert.ok(actual.includes(`attributeChangedCallback${callback}`));
      });

      it('should infer observability by merging disconnectedCallback', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = `
          disconnectedCallback() {
            console.log('Counter disconnected!');
            this.$eff0();
            this.$eff1();
            this.$eff2();
            this.$eff3();
          }
        `
          .replace(/ /g, '')
          .replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it('should infer observability by generating a static attribute method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureStaticTemplates.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it('should infer observability by generating an effects method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureEffects.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it("should infer observability by generating an import for WCC's effect function", () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(effectImport));
      });

      // <wcc-badge count="0"></wcc-badge>
      it('should have the expected observability attributes on the <wcc-badge> component', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const badge = counterDom.querySelector('wcc-badge')!;
        const conditionalClassSpan = badge.querySelector('span[class="unmet"]')!; // conditional class rendering

        assert.equal(badge.getAttribute('count'), '0');
        assert.equal(conditionalClassSpan.textContent.trim(), '0');
      });

      // <span id="one-deep" data-count={count.get()}>Top level count is {count.get()}</span>
      it('should have the expected value for the nested count signal', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#one-deep')!;

        assert.equal(span.textContent.trim(), 'Top level count is 0');
        assert.equal(span.getAttribute('data-count'), '0');
      });

      // <span>You have clicked{' '}<span class="red" id="expression">{count.get()}</span>times</span>
      it('should have the expected value for the nested count signal', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#two-deep span[class="red"]')!;

        assert.equal(span.textContent.trim(), '0');
      });

      // <span id="three-deep">Parity is: {parity.get()}</span>
      it('should have the expected value for a signal used in another tag with the same name', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector(' span#three-deep')!;

        assert.equal(span.textContent.trim(), 'Parity is: even');
      });

      // <span id="non-reactive">Just some non-reactive text</span>
      it('should have the expected static content for a non-reactive element that has the same tag as another reactive tag', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#non-reactive')!;

        assert.equal(span.textContent, 'Just some static text');
      });
    });

    describe('<Greeting> component and Inferred Observability', function () {
      let fixtureAttributeChangedCallback: string;
      let fixtureGetObservedAttributes: string;
      let fixtureStaticTemplates: string;
      let fixtureEffects: string;
      let meta: Metadata;
      let dom: JSDOM;

      before(async function () {
        const { html, metadata } = await renderToString(
          new URL('./src/greeting.jsx', import.meta.url),
        );

        fixtureAttributeChangedCallback = await fs.readFile(
          new URL('./fixtures/greeting/attribute-changed-callback.txt', import.meta.url),
          'utf-8',
        );
        fixtureGetObservedAttributes = await fs.readFile(
          new URL('./fixtures/greeting/get-observed-attributes.txt', import.meta.url),
          'utf-8',
        );
        fixtureStaticTemplates = await fs.readFile(
          new URL('./fixtures/greeting/static-templates.txt', import.meta.url),
          'utf-8',
        );
        fixtureEffects = await fs.readFile(
          new URL('./fixtures/greeting/effects.txt', import.meta.url),
          'utf-8',
        );

        meta = metadata;
        dom = new JSDOM(html);
      });

      it('should infer observability by generating a get observedAttributes method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureGetObservedAttributes.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it('should generate a disconnectedCallback with effect cleanup', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/\s+/g, '');

        assert.ok(actual.includes('disconnectedCallback(){this.$eff0();this.$eff1();}'));
      });

      it('should infer observability by generating an attributeChangedCallback method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureAttributeChangedCallback.replace(/ /g, '').replace(/\n/g, '');
        const [parseAttribute, callback] = expected.split('attributeChangedCallback');

        assert.ok(actual.includes(parseAttribute));
        assert.ok(actual.includes(`attributeChangedCallback${callback}`));
      });

      it('should infer observability by generating a static attribute method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureStaticTemplates.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it('should infer observability by generating an effects method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureEffects.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(expected));
      });

      it("should infer observability by generating an import for WCC's effect function", () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');

        assert.ok(actual.includes(effectImport));
      });

      // <h3>Hello {name.get()} 👋</h3>
      it('should have the expected value for a top level tag with reactive content', () => {
        const greetingDom = new JSDOM(
          dom.window.document.querySelector('wcc-greeting-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const heading = greetingDom.querySelector('h3')!;

        assert.equal(heading.textContent.trim(), 'Hello World 👋');
      });

      // <h3 data-name={name.get()}>Hello {name.get()} 👋</h3>
      it('should have the expected value for a top level tag with reactive attributes', () => {
        const greetingDom = new JSDOM(
          dom.window.document.querySelector('wcc-greeting-jsx template[shadowrootmode="open"]')!
            .innerHTML,
        ).window.document;
        const heading = greetingDom.querySelector('h3')!;

        assert.equal(heading.getAttribute('data-name'), 'World');
      });
    });

    describe('<GreetingSeparate> component with a separately exported class', function () {
      it('renders the class and generates template references under its declared name', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/greeting-separate.jsx', import.meta.url),
        );
        const source = metadata['wcc-greeting-separate-jsx'].source;

        assert.ok(html!.includes('Hello World 👋'));
        assert.ok(source.includes('GreetingSeparate.$$tmpl'));
        assert.ok(!source.includes('undefined.$$tmpl'));
        assert.ok(source.includes('attributeChangedCallback'));
      });
    });

    // https://github.com/ProjectEvergreen/wcc/issues/366
    describe('Multiple custom element classes in one JSX module', function () {
      it('keeps signal aliases and effects local to each class with a separate default export', async () => {
        const { html, metadata } = await renderFromHTML(
          '<wcc-alias-header></wcc-alias-header><wcc-alias-nav></wcc-alias-nav>',
          [new URL('./src/multiple-separate.jsx', import.meta.url)],
        );
        const source = metadata['wcc-alias-header'].source;
        const [header, navigation] = source.split('class Navigation');

        assert.equal(
          html,
          '<wcc-alias-header><header>Home</header></wcc-alias-header>' +
            '<wcc-alias-nav><template shadowrootmode="open"><nav>About</nav></template></wcc-alias-nav>',
        );
        assert.ok(header.includes('Header.$$tmpl0(this.heading.get())'));
        assert.ok(!header.includes('this.link'));
        assert.ok(!header.includes('attachShadow'));
        assert.ok(header.replace(/\s+/g, '').includes('disconnectedCallback(){this.$eff0();}'));
        assert.ok(navigation.includes('Navigation.$$tmpl0(this.link.get())'));
        assert.ok(!navigation.includes('this.heading'));
        assert.ok(
          navigation
            .replace(/\s+/g, '')
            .includes('disconnectedCallback(){this.detached=true;this.$eff0();}'),
        );
      });

      it('preserves ordinary attributes on a non-reactive sibling', async () => {
        const { html } = await renderFromHTML(
          '<wcc-mixed-counter></wcc-mixed-counter><wcc-mixed-badge></wcc-mixed-badge>',
          [new URL('./src/mixed.jsx', import.meta.url)],
        );
        const Counter: Component = customElements.get('wcc-mixed-counter')!;
        const Badge: Component = customElements.get('wcc-mixed-badge')!;

        assert.equal(
          html,
          '<wcc-mixed-counter><p>1</p></wcc-mixed-counter>' +
            '<wcc-mixed-badge><span>Count: 0</span></wcc-mixed-badge>',
        );
        assert.deepEqual(Counter.observedAttributes, ['count']);
        assert.equal(typeof Counter.prototype.attributeChangedCallback, 'function');
        assert.deepEqual(Badge.observedAttributes, ['count']);
        assert.equal(Badge.prototype.attributeChangedCallback, undefined);
        assert.equal(Badge.prototype.disconnectedCallback, undefined);
        assert.equal(Badge.parseAttribute, undefined);
      });

      it('keeps reactive templates and shadow roots local to each class with an aliased default', async () => {
        const url = new URL('./src/multiple.jsx', import.meta.url);
        const { html, metadata } = await renderFromHTML(
          '<wcc-reactive-header></wcc-reactive-header><wcc-reactive-nav></wcc-reactive-nav>',
          [url],
        );
        const source = metadata['wcc-reactive-header'].source;
        const Header: Component = customElements.get('wcc-reactive-header')!;
        const Navigation: Component = customElements.get('wcc-reactive-nav')!;

        assert.equal(
          html,
          '<wcc-reactive-header><header>Home</header></wcc-reactive-header>' +
            '<wcc-reactive-nav><template shadowrootmode="open"><nav>About</nav></template></wcc-reactive-nav>',
        );
        assert.deepEqual(Header.observedAttributes, ['heading']);
        assert.deepEqual(Navigation.observedAttributes, ['link']);
        assert.ok(source.includes('Header.$$tmpl0(this.heading.get())'));
        assert.ok(source.includes('Navigation.$$tmpl0(this.link.get())'));
        assert.equal(source.replace(/\s+/g, '').split(effectImport).length, 2);
      });
    });

    describe('<GreetingDisabled> component with Inferred Observability disabled', function () {
      it('should not generate observability output when inferredObservability is false', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/greeting-disabled.jsx', import.meta.url),
        );
        const source = metadata['wcc-greeting-disabled-jsx'].source.replace(/\s+/g, '');

        assert.ok(!source.includes('inferredObservability'));
        assert.ok(!source.includes('observedAttributes'));
        assert.ok(!source.includes('attributeChangedCallback'));
        assert.ok(!source.includes('disconnectedCallback'));
        assert.ok(!source.includes('$$tmpl'));
        assert.ok(!source.includes('$eff'));
        assert.ok(!source.includes(effectImport));
        assert.ok(html!.includes('Hello World 👋'));
      });
    });

    describe('<Markup> component with signal-backed innerHTML', () => {
      let source: string;

      before(async () => {
        const { metadata } = await renderToString(new URL('./src/markup.jsx', import.meta.url));
        source = metadata['wcc-markup-jsx'].source.replace(/\s+/g, '');
      });

      it('should emit an innerHTML effect targeting the shadow root element', async () => {
        const expected = await fs.readFile(
          new URL('./fixtures/markup/effects.txt', import.meta.url),
          'utf-8',
        );
        assert.ok(source.includes(expected.replace(/\s+/g, '')));
      });
    });
  });
});
