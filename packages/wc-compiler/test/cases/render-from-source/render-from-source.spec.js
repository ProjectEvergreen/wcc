import { expect } from 'chai';
import { rejects } from 'node:assert/strict';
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
    expect(result).to.have.all.keys('html', 'metadata');
    const { html, metadata } = result;
    const entry = metadata['source-greeting'];

    expect(html.trim().replace(/>\s+</g, '><')).to.equal(
      '<source-greeting><h1>Hello #1 • 100%!</h1></source-greeting>',
    );
    expect(entry.source).to.equal(source);
    expect(entry.isEntry).to.equal(true);
    expect(entry.instanceName).to.equal('Greeting');
    expect(entry.moduleURL).to.be.an.instanceof(URL);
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

    expect(html).to.equal('Hello');
    expect(metadata['source-message'].source).not.to.include('text: string');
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

    expect(html).to.contain('<h1>Hello World!</h1>');
    expect(metadata['source-tsx'].source).not.to.include('name: string');
  });

  it('initializes Signals and resolves the effect import only for execution', async function () {
    const compiled = [];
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

    expect(html).to.contain('>3</span>');
    expect(metadata['source-counter'].source).to.contain('wc-compiler/effect');
    expect(compiled).to.deep.equal([metadata['source-counter'].source]);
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

    expect(html).to.contain('./badge.js<source-badge><span>New</span></source-badge>');
    expect(metadata['source-badge'].moduleURL.href).to.equal(new URL('./badge.js', baseURL).href);
    expect(metadata['source-badge'].isEntry).to.equal(false);
    expect(metadata['source-product-card'].source).to.equal(module);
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

    expect(html).to.contain('Hello');
    expect(metadata['source-mapped'].source).to.equal(module);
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

    expect(html).to.equal('<source-badge><span>New</span></source-badge>');
    expect(metadata['source-badge'].moduleURL.href).to.equal(new URL('./badge.js', baseURL).href);
    expect(metadata['source-badge'].isEntry).to.equal(true);
  });

  it('provides compiled JavaScript even when the module throws', async function () {
    let javascript;
    await rejects(
      renderFromSource('const message: string = "oops"; throw new Error(message);', {
        extension: 'ts',
        onCompile(code) {
          javascript = code;
        },
      }),
      /oops/,
    );
    expect(javascript).to.include('throw new Error(message)').and.not.include(': string');
  });

  it('does not call onCompile when transformation fails', async function () {
    const compiled = [];
    await rejects(
      renderFromSource('const value: string = ;', {
        extension: 'ts',
        onCompile: (code) => compiled.push(code),
      }),
      SyntaxError,
    );
    expect(compiled).to.be.empty;
  });

  it('stops before executing the module if onCompile throws', async function () {
    const error = new Error('Compilation callback failed');
    await rejects(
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

    expect(html).to.equal('Badge');
    expect(metadata['source-badge'].isEntry).to.equal(true);
  });

  it('explains how to resolve relative imports without a base URL', async function () {
    const compiled = [];
    const module = "import './badge.js';";
    await rejects(
      renderFromSource(module, { onCompile: (code) => compiled.push(code) }),
      /baseURL.*badge\.js/,
    );
    expect(compiled).to.deep.equal([module]);
  });

  it('returns undefined HTML and empty metadata for a module with no component', async function () {
    const { html, metadata } = await renderFromSource('export const n: number = 1;', {
      extension: 'ts',
    });
    expect(html).to.equal(undefined);
    expect(metadata).to.deep.equal({});
  });
});
