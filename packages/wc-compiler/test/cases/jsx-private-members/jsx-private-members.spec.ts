import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import fs from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

// WCC keeps RenderResult internal, so derive the type shared by the before hook and tests.
type RenderResult = Awaited<ReturnType<typeof renderToString>>;

const compact = (source: string) => source.replace(/\s+/g, '');

describe('JSX private members and event listeners', () => {
  let counter: RenderResult;
  let heading: RenderResult;
  let signals: RenderResult;
  let loopEvents: RenderResult;

  before(async () => {
    counter = await renderToString(new URL('./src/counter.jsx', import.meta.url));
    heading = await renderToString(new URL('./src/heading.tsx', import.meta.url));
    signals = await renderToString(new URL('./src/signals-counter.jsx', import.meta.url));
    loopEvents = await renderToString(new URL('./src/loop-events.tsx', import.meta.url));
  });

  it('should render private fields, accessors, and instance and static method calls with escaping', () => {
    const source = counter.metadata['wcc-private-counter'].source;
    const document = new JSDOM(counter.html).window.document;

    assert.equal(
      document.querySelector('section')!.getAttribute('title'),
      'Private <counter> & "label"',
    );
    assert.equal(document.querySelector('p')!.textContent, 'Count: 0');
    assert.equal(document.querySelectorAll('p')[1].textContent, 'Value: 0');
    assert.equal(document.querySelector('#title')!.textContent, 'Private <counter> & "label"');

    assert.ok(source.includes('PrivateCounter.$$wccChild(this.#getTitle())'));
    assert.ok(source.includes('PrivateCounter.$$wccChild(PrivateCounter.#format(this.#count))'));
  });

  it('should emit class-scoped listeners after mounting, preserving private and local references', async () => {
    const source = counter.metadata['wcc-private-counter'].source;
    const expected = await fs.readFile(
      new URL('./fixtures/counter/listeners.txt', import.meta.url),
      'utf8',
    );

    assert.ok(compact(source).includes(compact(expected)));
    assert.ok(
      source.indexOf('this.innerHTML =') < source.indexOf("this.querySelector(':scope > section"),
    );
    assert.equal(
      source.match(/this\.querySelector\(':scope > section:nth-of-type\(1\)'\)/g)?.length,
      1,
    );
  });

  it('should compile typed private handlers against the shadow root after mounting', () => {
    const source = heading.metadata['wcc-private-heading'].source;
    const document = new JSDOM(heading.html).window.document;

    assert.ok(
      compact(source).includes(
        compact(`
      const $evRoot0 = this.$$root('h1:nth-of-type(1)');
      $evRoot0?.addEventListener('click', event => this.#sayHello(event));
    `),
      ),
    );
    assert.ok(source.indexOf('this.shadowRoot.innerHTML =') < source.indexOf('const $evRoot0 ='));

    assert.equal(
      document.querySelector('template')!.content.querySelector('h1')!.textContent.trim(),
      'Hello',
    );
  });

  it('should reuse populated Shadow DOM for initial listener setup and mount content on later renders', async () => {
    const source = heading.metadata['wcc-private-heading'].source;
    const expected = await fs.readFile(
      new URL('./fixtures/heading/render.txt', import.meta.url),
      'utf8',
    );

    assert.ok(compact(source).includes('#evInitialized=false;'));
    assert.ok(compact(source).includes(compact(expected)));
  });

  it('should generate effects for private signal reads and aliases', async () => {
    const source = signals.metadata['wcc-private-signals'].source;
    const document = new JSDOM(signals.html).window.document;
    const expected = await fs.readFile(
      new URL('./fixtures/signals-counter/effects.txt', import.meta.url),
      'utf8',
    );

    assert.ok(compact(source).includes(compact(expected)));
    // <p>Public: {this.count.get()}</p> observes the public State even alongside this.#count.
    assert.ok(compact(source).includes("staticgetobservedAttributes(){return['count'];}"));
    assert.ok(
      compact(source).includes(
        'disconnectedCallback(){this.$eff0();this.$eff1();this.$eff2();this.$eff3();this.$eff4();this.$eff5();}',
      ),
    );
    assert.ok(source.includes('PrivateSignals.$$tmpl2(this.count.get())'));

    assert.equal(document.querySelector('span')!.textContent, 'Alias: 0');
    assert.equal(document.querySelector('p')!.textContent, 'Direct: 0');
    assert.equal(document.querySelector('section')!.getAttribute('title'), 'even');
  });

  it('should infer effects for direct private signal reads', () => {
    const source = heading.metadata['wcc-private-heading'].source;

    assert.ok(source.includes('PrivateHeading.$$tmpl0(this.#greeting.get())'));
    assert.ok(source.includes("this.$el0.setAttribute('title', this.#greeting.get())"));
    assert.ok(compact(source).includes('staticgetobservedAttributes(){return[];}'));
  });
  it('should emit per-item private loop listeners and a binding-only pass for existing DSD', async () => {
    const source = loopEvents.metadata['wcc-private-loop-events'].source;
    const expected = await fs.readFile(
      new URL('./fixtures/loop-events/render.txt', import.meta.url),
      'utf8',
    );

    assert.ok(compact(source).includes(compact(expected)));
  });

  it('should compile a helper-returned public handler alongside direct private loop listeners', async () => {
    const source = loopEvents.metadata['wcc-private-loop-events'].source;
    const expected = await fs.readFile(
      new URL('./fixtures/loop-events/helper.txt', import.meta.url),
      'utf8',
    );

    assert.ok(compact(source).includes(compact(expected)));
  });
});
