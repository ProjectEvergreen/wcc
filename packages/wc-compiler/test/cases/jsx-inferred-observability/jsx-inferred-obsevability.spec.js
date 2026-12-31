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
import { expect } from 'chai';
import fs from 'fs/promises';
import { JSDOM } from 'jsdom';
import { renderFromHTML, renderToString } from 'wc-compiler';

describe('Run WCC For ', function () {
  const LABEL = 'Custom Elements using JSX and Inferred Observability';
  const effectImport = `import{effect}from'wc-compiler/effect';`;

  describe(LABEL, function () {
    let fixtureAttributeChangedCallback;
    let fixtureGetObservedAttributes;
    let fixtureStaticTemplates;
    let fixtureEffects;
    let meta;
    let dom;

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
        expect(meta['wcc-counter-jsx'].source).not.to.contain('inferredObservability');
      });

      it('should infer observability by generating a get observedAttributes method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureGetObservedAttributes.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(expected);
      });

      it('should infer observability by generating an attributeChangedCallback method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureAttributeChangedCallback.replace(/ /g, '').replace(/\n/g, '');
        const [parseAttribute, callback] = expected.split('attributeChangedCallback');

        expect(actual).to.contain(parseAttribute);
        expect(actual).to.contain(`attributeChangedCallback${callback}`);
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

        expect(actual).to.contain(expected);
      });

      it('should infer observability by generating a static attribute method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureStaticTemplates.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(expected);
      });

      it('should infer observability by generating an effects method', () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureEffects.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(expected);
      });

      it("should infer observability by generating an import for WCC's effect function", () => {
        const actual = meta['wcc-counter-jsx'].source.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(effectImport);
      });

      // <wcc-badge count="0"></wcc-badge>
      it('should have the expected observability attributes on the <wcc-badge> component', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const badge = counterDom.querySelector('wcc-badge');
        const conditionalClassSpan = badge.querySelector('span[class="unmet"]'); // conditional class rendering

        expect(badge.getAttribute('count')).to.equal('0');
        expect(conditionalClassSpan.textContent.trim()).to.equal('0');
      });

      // <span id="one-deep" data-count={count.get()}>Top level count is {count.get()}</span>
      it('should have the expected value for the nested count signal', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#one-deep');

        expect(span.textContent.trim()).to.equal('Top level count is 0');
        expect(span.getAttribute('data-count')).to.equal('0');
      });

      // <span>You have clicked{' '}<span class="red" id="expression">{count.get()}</span>times</span>
      it('should have the expected value for the nested count signal', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#two-deep span[class="red"]');

        expect(span.textContent.trim()).to.equal('0');
      });

      // <span id="three-deep">Parity is: {parity.get()}</span>
      it('should have the expected value for a signal used in another tag with the same name', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector(' span#three-deep');

        expect(span.textContent.trim()).to.equal('Parity is: even');
      });

      // <span id="non-reactive">Just some non-reactive text</span>
      it('should have the expected static content for a non-reactive element that has the same tag as another reactive tag', () => {
        const counterDom = new JSDOM(
          dom.window.document.querySelector('wcc-counter-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const span = counterDom.querySelector('span#non-reactive');

        expect(span.textContent).to.equal('Just some static text');
      });
    });

    describe('<Greeting> component and Inferred Observability', function () {
      let fixtureAttributeChangedCallback;
      let fixtureGetObservedAttributes;
      let fixtureStaticTemplates;
      let fixtureEffects;
      let meta;
      let dom;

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

        expect(actual).to.contain(expected);
      });

      it('should generate a disconnectedCallback with effect cleanup', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/\s+/g, '');

        expect(actual).to.contain('disconnectedCallback(){this.$eff0();this.$eff1();}');
      });

      it('should infer observability by generating an attributeChangedCallback method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureAttributeChangedCallback.replace(/ /g, '').replace(/\n/g, '');
        const [parseAttribute, callback] = expected.split('attributeChangedCallback');

        expect(actual).to.contain(parseAttribute);
        expect(actual).to.contain(`attributeChangedCallback${callback}`);
      });

      it('should infer observability by generating a static attribute method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureStaticTemplates.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(expected);
      });

      it('should infer observability by generating an effects method', () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');
        const expected = fixtureEffects.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(expected);
      });

      it("should infer observability by generating an import for WCC's effect function", () => {
        const actual = meta['wcc-greeting-jsx'].source.replace(/ /g, '').replace(/\n/g, '');

        expect(actual).to.contain(effectImport);
      });

      // <h3>Hello {name.get()} 👋</h3>
      it('should have the expected value for a top level tag with reactive content', () => {
        const greetingDom = new JSDOM(
          dom.window.document.querySelector('wcc-greeting-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const heading = greetingDom.querySelector('h3');

        expect(heading.textContent.trim()).to.equal('Hello World 👋');
      });

      // <h3 data-name={name.get()}>Hello {name.get()} 👋</h3>
      it('should have the expected value for a top level tag with reactive attributes', () => {
        const greetingDom = new JSDOM(
          dom.window.document.querySelector('wcc-greeting-jsx template[shadowrootmode="open"]')
            .innerHTML,
        ).window.document;
        const heading = greetingDom.querySelector('h3');

        expect(heading.getAttribute('data-name')).to.equal('World');
      });
    });

    describe('<GreetingSeparate> component with a separately exported class', function () {
      it('renders the class and generates template references under its declared name', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/greeting-separate.jsx', import.meta.url),
        );
        const source = metadata['wcc-greeting-separate-jsx'].source;

        expect(html).to.contain('Hello World 👋');
        expect(source).to.contain('GreetingSeparate.$$tmpl');
        expect(source).not.to.contain('undefined.$$tmpl');
        expect(source).to.contain('attributeChangedCallback');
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

        expect(html).to.equal(
          '<wcc-alias-header><header>Home</header></wcc-alias-header>' +
            '<wcc-alias-nav><template shadowrootmode="open"><nav>About</nav></template></wcc-alias-nav>',
        );
        expect(header).to.include('Header.$$tmpl0(this.heading.get())');
        expect(header).not.to.include('this.link');
        expect(header).not.to.include('attachShadow');
        expect(header.replace(/\s+/g, '')).to.include('disconnectedCallback(){this.$eff0();}');
        expect(navigation).to.include('Navigation.$$tmpl0(this.link.get())');
        expect(navigation).not.to.include('this.heading');
        expect(navigation.replace(/\s+/g, '')).to.include(
          'disconnectedCallback(){this.detached=true;this.$eff0();}',
        );
      });

      it('preserves ordinary attributes on a non-reactive sibling', async () => {
        const { html } = await renderFromHTML(
          '<wcc-mixed-counter></wcc-mixed-counter><wcc-mixed-badge></wcc-mixed-badge>',
          [new URL('./src/mixed.jsx', import.meta.url)],
        );
        const Counter = customElements.get('wcc-mixed-counter');
        const Badge = customElements.get('wcc-mixed-badge');

        expect(html).to.equal(
          '<wcc-mixed-counter><p>1</p></wcc-mixed-counter>' +
            '<wcc-mixed-badge><span>Count: 0</span></wcc-mixed-badge>',
        );
        expect(Counter.observedAttributes).to.deep.equal(['count']);
        expect(Counter.prototype.attributeChangedCallback).to.be.a('function');
        expect(Badge.observedAttributes).to.deep.equal(['count']);
        expect(Badge.prototype.attributeChangedCallback).to.be.undefined;
        expect(Badge.prototype.disconnectedCallback).to.be.undefined;
        expect(Badge.parseAttribute).to.be.undefined;
      });

      it('keeps reactive templates and shadow roots local to each class with an aliased default', async () => {
        const url = new URL('./src/multiple.jsx', import.meta.url);
        const { html, metadata } = await renderFromHTML(
          '<wcc-reactive-header></wcc-reactive-header><wcc-reactive-nav></wcc-reactive-nav>',
          [url],
        );
        const source = metadata['wcc-reactive-header'].source;

        expect(html).to.equal(
          '<wcc-reactive-header><header>Home</header></wcc-reactive-header>' +
            '<wcc-reactive-nav><template shadowrootmode="open"><nav>About</nav></template></wcc-reactive-nav>',
        );
        expect(customElements.get('wcc-reactive-header').observedAttributes).to.deep.equal([
          'heading',
        ]);
        expect(customElements.get('wcc-reactive-nav').observedAttributes).to.deep.equal(['link']);
        expect(source).to.include('Header.$$tmpl0(this.heading.get())');
        expect(source).to.include('Navigation.$$tmpl0(this.link.get())');
        expect(source.replace(/\s+/g, '').split(effectImport)).to.have.length(2);
      });
    });

    describe('<GreetingDisabled> component with Inferred Observability disabled', function () {
      it('should not generate observability output when inferredObservability is false', async () => {
        const { html, metadata } = await renderToString(
          new URL('./src/greeting-disabled.jsx', import.meta.url),
        );
        const source = metadata['wcc-greeting-disabled-jsx'].source.replace(/\s+/g, '');

        expect(source).not.to.contain('inferredObservability');
        expect(source).not.to.contain('observedAttributes');
        expect(source).not.to.contain('attributeChangedCallback');
        expect(source).not.to.contain('disconnectedCallback');
        expect(source).not.to.contain('$$tmpl');
        expect(source).not.to.contain('$eff');
        expect(source).not.to.contain(effectImport);
        expect(html).to.contain('Hello World 👋');
      });
    });

    describe('<Markup> component with signal-backed innerHTML', () => {
      let source;

      before(async () => {
        const { metadata } = await renderToString(new URL('./src/markup.jsx', import.meta.url));
        source = metadata['wcc-markup-jsx'].source.replace(/\s+/g, '');
      });

      it('should emit an innerHTML effect targeting the shadow root element', async () => {
        const expected = await fs.readFile(
          new URL('./fixtures/markup/effects.txt', import.meta.url),
          'utf-8',
        );
        expect(source).to.contain(expected.replace(/\s+/g, ''));
      });
    });
  });
});
