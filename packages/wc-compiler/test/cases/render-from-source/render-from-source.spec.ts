import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderFromSource } from 'wc-compiler';

describe('renderFromSource', function () {
  const source = `
    export default class Greeting extends HTMLElement {
      connectedCallback() {
        this.innerHTML = '<h1>Hello #1 • 100%!</h1>';
      }
    }
    customElements.define('source-greeting', Greeting);
  `;

  it('renders JavaScript by default and keeps the original source in metadata', async function () {
    const result = await renderFromSource(source);
    assert.deepEqual(Object.keys(result).sort(), ['html', 'metadata']);
    const { html, metadata } = result;
    const entry = metadata['source-greeting'];

    assert.equal(
      html!.trim().replace(/>\s+</g, '><'),
      '<source-greeting><h1>Hello #1 • 100%!</h1></source-greeting>',
    );
    assert.equal(entry.source, source);
    assert.equal(entry.isEntry, true);
    assert.equal(entry.instanceName, 'Greeting');
    assert.ok(entry.moduleURL instanceof URL);
  });

  it('keeps data URLs ending in a JSX filename out of the file loader', async function () {
    const { html } = await renderFromSource(`
      export default class Layout extends HTMLElement {
        connectedCallback() { this.innerHTML = 'Hello'; }
      }
      //# sourceURL=playground.tsx`);

    assert.equal(html, 'Hello');
  });

  it('strips TypeScript and passes props to the constructor without wrapping', async function () {
    const { html, metadata } = await renderFromSource(
      `
        export default class Message extends HTMLElement {
          constructor(props: { text: string }) {
            super();
            this.text = props.text;
          }
          connectedCallback() { this.innerHTML = this.text; }
        }
        customElements.define('source-message', Message);
      `,
      { extension: 'ts', wrappingEntryTag: false, props: { text: 'Hello' } },
    );

    assert.equal(html, 'Hello');
    assert.ok(!metadata['source-message'].source.includes('text: string'));
  });

  it('compiles TSX without a file or a loader', async function () {
    const { html, metadata } = await renderFromSource(
      `
        export default class Greeting extends HTMLElement {
          connectedCallback() { this.render(); }
          render() {
            const name: string = 'World';
            return <h1>Hello {name}!</h1>;
          }
        }
        customElements.define('source-tsx', Greeting);
      `,
      { extension: 'tsx' },
    );

    assert.ok(html!.includes('<h1>Hello World!</h1>'));
    assert.ok(!metadata['source-tsx'].source.includes('name: string'));
  });

  it('initializes Signals and resolves the effect import only for execution', async function () {
    const compiled: string[] = [];
    const { html, metadata } = await renderFromSource(
      `
        export const inferredObservability = true;
        export default class Counter extends HTMLElement {
          constructor() {
            super();
            this.count = new Signal.State(3);
          }
          connectedCallback() { this.render(); }
          render() { return <span>{this.count.get()}</span>; }
        }
        customElements.define('source-counter', Counter);
      `,
      { extension: 'jsx', onCompile: (code) => compiled.push(code) },
    );

    assert.ok(html!.includes('>3</span>'));
    assert.ok(metadata['source-counter'].source.includes('wc-compiler/effect'));
    assert.deepEqual(compiled, [metadata['source-counter'].source]);
  });

  it('uses the base URL for nested elements and preserves module specifiers in output', async function () {
    const baseURL = new URL('./src/', import.meta.url);
    const module = `
      import './badge.js';
      export default class ProductCard extends HTMLElement {
        connectedCallback() { this.innerHTML = './badge.js<source-badge></source-badge>'; }
      }
      customElements.define('source-product-card', ProductCard);
    `;
    const { html, metadata } = await renderFromSource(module, { baseURL });

    assert.ok(html!.includes('./badge.js<source-badge><span>New</span></source-badge>'));
    assert.equal(metadata['source-badge'].moduleURL.href, new URL('./badge.js', baseURL).href);
    assert.equal(metadata['source-badge'].isEntry, false);
    assert.equal(metadata['source-product-card'].source, module);
  });

  it('resolves worker imports without changing the compiled output', async function () {
    const module = `
      import { label } from 'playground-helper';
      export default class Message extends HTMLElement {
        connectedCallback() { this.innerHTML = label; }
      }
      customElements.define('source-mapped', Message);
    `;
    const { html, metadata } = await renderFromSource(module, {
      importMap: { 'playground-helper': 'data:text/javascript,export const label = "Hello";' },
    });

    assert.ok(html!.includes('Hello'));
    assert.equal(metadata['source-mapped'].source, module);
  });

  it('uses exact import mappings to discover and render local components', async function () {
    const baseURL = new URL('./src/', import.meta.url);
    const { html, metadata } = await renderFromSource(
      `
        import 'ui/badge';
        export default class Layout extends HTMLElement {
          connectedCallback() { this.innerHTML = '<source-badge></source-badge>'; }
        }
      `,
      { baseURL, importMap: { 'ui/badge': './badge.js' } },
    );

    assert.equal(html, '<source-badge><span>New</span></source-badge>');
    assert.equal(metadata['source-badge'].moduleURL.href, new URL('./badge.js', baseURL).href);
    assert.equal(metadata['source-badge'].isEntry, true);
  });

  it('provides compiled JavaScript even when the module throws', async function () {
    let javascript: string | undefined;
    await assert.rejects(
      renderFromSource('const message: string = "oops"; throw new Error(message);', {
        extension: 'ts',
        onCompile(code) {
          javascript = code;
        },
      }),
      /oops/,
    );
    assert.ok(javascript!.includes('throw new Error(message)'));
    assert.ok(!javascript!.includes(': string'));
  });

  it('does not call onCompile when transformation fails', async function () {
    const compiled: string[] = [];
    await assert.rejects(
      renderFromSource('const value: string = ;', {
        extension: 'ts',
        onCompile: (code) => compiled.push(code),
      }),
      SyntaxError,
    );
    assert.deepEqual(compiled, []);
  });

  it('stops before executing the module if onCompile throws', async function () {
    const error = new Error('Compilation callback failed');
    await assert.rejects(
      renderFromSource('throw new Error("Module executed");', {
        onCompile() {
          throw error;
        },
      }),
      (cause) => cause === error,
    );
  });

  it('resolves re-exports and literal dynamic imports against the same base URL', async function () {
    const { html, metadata } = await renderFromSource(
      `
        export * from './badge.js';
        export { Badge } from './badge.js';
        export default class Layout extends HTMLElement {
          async connectedCallback() {
            const { Badge } = await import('./badge.js');
            this.innerHTML = Badge.name;
          }
        }
      `,
      { baseURL: new URL('./src/entry.js', import.meta.url) },
    );

    assert.equal(html, 'Badge');
    assert.equal(metadata['source-badge'].isEntry, true);
  });

  it('explains how to resolve relative imports without a base URL', async function () {
    const compiled: string[] = [];
    const module = "import './badge.js';";
    await assert.rejects(
      renderFromSource(module, { onCompile: (code) => compiled.push(code) }),
      /baseURL.*badge\.js/,
    );
    assert.deepEqual(compiled, [module]);
  });

  it('returns undefined HTML and empty metadata for a module with no component', async function () {
    const { html, metadata } = await renderFromSource('export const n: number = 1;', {
      extension: 'ts',
    });
    assert.equal(html, undefined);
    assert.deepEqual(metadata, {});
  });
});
