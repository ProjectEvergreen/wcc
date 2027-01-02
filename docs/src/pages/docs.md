---
layout: docs
collection: nav
order: 2
tocHeading: 2
---

# Docs

Below are the various APIs and capabilities of WCC.

## API

### renderToString

This function takes the `URL` of a JavaScript module and returns the static HTML rendered by its default export. Use `export default` to identify the root component, even if the module also registers it with `customElements.define()`.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="server.js">

  ```js
  const { html } = await renderToString(new URL('./src/index.js', import.meta.url));
  ```

</wcc-ctc-block>

</br>

<wcc-ctc-block variant="snippet" heading="index.js">

  ```js
  import './components/footer.js';
  import './components/header.js';

  const template = document.createElement('template');

  template.innerHTML = `
    <style>
      :root {
        --accent: #367588;
      }
    </style>

    <wcc-header></wcc-header>

    <main>
      <h1>My Blog Post</h1>
    </main>

    <wcc-footer></wcc-footer>
  `;

  export default class Home extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.appendChild(template.content.cloneNode(true));
      }
    }
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

You can also manually set the `innerHTML` of a Shadow Root if you don't want to use a template element

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="index.js">

  ```js
  import './components/footer.js';
  import './components/header.js';

  export default class Home extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.innerHTML = `
          <style>
            :root {
              --accent: #367588;
            }
          </style>

          <wcc-header></wcc-header>

          <main>
            <h1>My Website</h1>
          </main>

          <wcc-footer></wcc-footer>
        `;
      }
    }
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

#### Wrapping the Root Component

By default, WCC wraps the rendered HTML in the tag registered to the default export. In the examples above, `Home` has no registered tag, so WCC returns its contents without a wrapper.

Suppose _header.js_ exports `Header` as its default and registers both `Header` and `Navigation`. WCC uses `<wcc-header>` as the wrapper regardless of registration order. If the module registers only `Navigation`, WCC renders `Header` without a wrapper.

To omit the outer tag for a registered component, pass `false` as the second argument (`wrappingEntryTag`).

```js
import { renderToString } from 'wc-compiler';

const headerURL = new URL('./src/components/header.js', import.meta.url);
const wrapped = await renderToString(headerURL);
const unwrapped = await renderToString(headerURL, false);
```

_wrapped.html_

```html
<wcc-header>
  <header>
    <wcc-navigation>
      <nav>Home</nav>
    </wcc-navigation>
  </header>
</wcc-header>
```

_unwrapped.html_

```html
<header>
  <wcc-navigation>
    <nav>Home</nav>
  </wcc-navigation>
</header>
```

Only the outer `<wcc-header>` tag changes. Both calls preserve the nested `<wcc-navigation>` element and return the same [metadata](#metadata).

### renderFromHTML

This function takes an HTML string and an optional array of module URLs for the top-level custom elements in that HTML. **WCC** follows their imports to discover nested components.

For each custom element, **WCC** imports its module and looks up the tag name in the Custom Element Registry. Register the class with `customElements.define()` when the module loads. The class can have a named export, a default export, or no export at all.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="server.js">

  ```js
  const { html } = await renderFromHTML(
    `
    <html>
      <head>
        <title>WCC</title>
      </head>
      <body>
        <wcc-header></wcc-header>
        <h1>Home Page</h1>
        <wcc-footer></wcc-footer>
      </body>
    </html>
  `,
    [
      new URL('./src/components/footer.js', import.meta.url),
      new URL('./src/components/header.js', import.meta.url),
    ],
  );
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

If `Header` imports `Navigation`, you can omit the navigation module from the array. Supplying the header and navigation URLs in either order makes both components [entry points](#entry-points).

## Metadata

`renderToString()` and `renderFromHTML()` return a `metadata` object alongside the rendered HTML. Each key is the tag name of a custom element definition WCC discovered.

### Entry Points

Use `isEntry` to identify which modules to load in the browser. WCC sets the flag for each definition based on how you render the HTML.

- **`renderToString()` with a registered root** marks only the tag registered to the default export as `isEntry: true`, even when wrapping is disabled.
- **`renderToString()` with an unregistered root** treats the root as a layout. The layout has no metadata key of its own. Only definitions in modules it imports directly have `isEntry: true`.
- **`renderFromHTML()`** marks every definition in the modules you explicitly supply as `isEntry: true`, even if the HTML uses only one of their tags. Definitions discovered only through imports have `isEntry: false`.

Suppose _index.js_ is a [layout component](/examples/#static-sites-ssg) that renders the following HTML without defining a tag of its own.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```html
  <wcc-header></wcc-header>

  <h1>Hello World</h1>

  <wcc-footer></wcc-footer>
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

In this example, _index.js_ imports the header and footer directly, so WCC marks both as entry points. The header imports `<wcc-navigation>`, which appears in the metadata as a nested dependency.

```js
import { renderToString } from 'wc-compiler';

const { metadata } = await renderToString(new URL('./src/index.js', import.meta.url));

console.log(metadata['wcc-header'].isEntry); // true
console.log(metadata['wcc-footer'].isEntry); // true
console.log(metadata['wcc-navigation'].isEntry); // false

const header = metadata['wcc-header'];
console.log(header.instanceName); // 'Header'
console.log(header.moduleURL); // URL of the module that defines the header
console.log(header.source); // JavaScript for the entire module
```

### Avoiding Duplicate Script Tags

Several tags can share a single module. For example, if _toolbar.js_ registers both `<wcc-toolbar>` and `<wcc-search>`, supplying its URL to `renderFromHTML()` makes both tags entry points. If you generate script tags from the metadata, use a `Set` of `moduleURL.href` strings to avoid including the same script twice.

```js
import { renderFromHTML } from 'wc-compiler';

const toolbarURL = new URL('./src/components/toolbar.js', import.meta.url);
const { metadata } = await renderFromHTML('<wcc-search></wcc-search>', [toolbarURL]);

const entryURLs = new Set();
for (const { isEntry, moduleURL } of Object.values(metadata)) {
  if (isEntry) entryURLs.add(moduleURL.href);
}

console.log(metadata['wcc-toolbar'].isEntry); // true
console.log(metadata['wcc-search'].isEntry); // true
console.log(entryURLs.size); // 1
```

### Module Source

`metadata[tagName].source` contains the JavaScript for the entire module that defines the element.

- **JavaScript** - returns the original source, including JavaScript you've already compiled.
- **TypeScript** - strips the types and returns JavaScript.
- **JSX and TSX** - returns the JavaScript generated by the [JSX compiler](#programmatic-compilation).

Formatting and comments in generated code can vary between compiler versions, even when the input stays the same.

## Progressive Hydration

Add a `hydrate` attribute to a custom element to give your application a hint about when to load its JavaScript. WCC recognizes the attribute name, and **you choose the value and what it means**.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```html
  <wcc-footer hydrate="true"></wcc-footer>
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

Both `renderToString` and `renderFromHTML` return the attribute value as a string in the component's `metadata` entry. If the attribute is absent, `hydrate` is `undefined`.

```js
/*
 * {
 *   metadata: {
 *     'wcc-footer': { instanceName: 'Footer', moduleURL: [URL], hydrate: 'true' },
 *     'wcc-header': { instanceName: 'Header', moduleURL: [URL] },
 *     'wcc-navigation': { instanceName: 'Navigation', moduleURL: [URL] }
 *   }
 * }
 *
 */
```

Even `hydrate="true"` is just a hint. Your application decides when to load the component's JavaScript in the browser.

In the [slider example](/examples/#progressive-hydration), the handler checks for `hydrate="lazy"` and generates a script that uses an [`IntersectionObserver`](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) to load the slider when it comes into view. You could also define `hydrate="interaction"` and have your application load a menu the first time someone clicks its button.

## Data

WCC provide a couple mechanisms for data loading.

### Constructor Props

Often for frameworks that might have their own needs for data loading and orchestration, a top level "constructor prop" can be provided to `renderToString` as the final param. The prop will then be passed to the custom element's `constructor` when loading the module URL.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```js
  const request = new Request({
    /* ... */
  });
  const { html } = await renderToString(new URL(moduleUrl), false, request);
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

This pattern plays really nice with file-based routing and SSR!

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/pages/post.js">

  ```js
  export default class PostPage extends HTMLElement {
    constructor(request) {
      super();

      const params = new URLSearchParams(request.url.slice(request.url.indexOf('?')));
      this.postId = params.get('id');
    }

    async connectedCallback() {
      const { postId } = this;
      const post = await fetch(`https://jsonplaceholder.typicode.com/posts/${postId}`).then((resp) =>
        resp.json(),
      );
      const { title, body } = post;

      this.innerHTML = `
        <h2>${title}</h2>
        <p>${body}</p>
      `;
    }
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### Loader

To support component-level data loading and hydration scenarios, a file with a custom element definition can also export a `getData` function to inject into the custom elements constructor at build time. This can be serialized right into the component's Shadow DOM!

For example, you could preload a counter component with an initial counter state, which would also come through the `constructor`.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/components/counter.js">

  ```js
  class Counter extends HTMLElement {
    constructor(props = {}) {
      super();

      this.count = props.count;
      this.render();
    }

    // setup your shadow root ...

    render() {
      this.shadowRoot.innerHTML = `
        <script type="application/json">
          ${JSON.stringify({ count: this.count })}
        </script>

        <div>
          <button id="inc">Increment</button>
          <span>Current Count: <span id="count">${this.count}</span></span>
          <button id="dec">Decrement</button>
        </div>
      `;
    }
  }

  export async function getData() {
    return {
      count: Math.floor(Math.random() * (100 - 0 + 1) + 0),
    };
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

## Conventions

- Register elements used in HTML with `customElements.define()`
- Use `export default` for the root component passed to `renderToString()`
- Avoid [touching the DOM in `constructor` methods](https://twitter.com/techytacos/status/1514029967981494280)

## TypeScript

TypeScript is supported through "type stripping", which is effectively just removing all the types and leaving only valid JavaScript, before handing off to WCC to do its compiling.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/components/greeting.ts">

  ```ts
  interface User {
    name: string;
  }

  export default class Greeting extends HTMLElement {
    connectedCallback() {
      const user: User = {
        name: this.getAttribute('name') || 'World',
      };

      this.innerHTML = `
        <h3>Hello ${user.name}! 👋</h3>
      `;
    }
  }

  customElements.define('wcc-greeting', Greeting);
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### Prerequisites

There are of couple things you will need to do to use WCC with TypeScript parsing:

1. NodeJS version needs to be >= `22.18.0`
1. You will need to use the _.ts_ extension
1. You'll want to enable the [`erasableSyntaxOnly`](https://devblogs.microsoft.com/typescript/announcing-typescript-5-8/#the---erasablesyntaxonly-option) flag in your _tsconfig.json_

## JSX

> ⚠️ _Very Experimental!_

WCC provides the option to author a `render` function for native `HTMLElements` that can compile down to a zero run time, web ready custom element! It handles resolving event handling and `this` references and can manage some basic re-rendering lifecycles.

### Example

Below is an example of what is possible right now demonstrated through a [Counter component](https://github.com/thescientist13/greenwood-counter-jsx).

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/components/counter.tsx">

  ```tsx
  export default class Counter extends HTMLElement {
    count: number;

    constructor() {
      super();
      this.count = 0;
    }

    connectedCallback() {
      this.render(); // this is required
    }

    increment() {
      this.count += 1;
      this.render();
    }

    decrement() {
      this.count -= 1;
      this.render();
    }

    render() {
      const { count } = this;

      return (
        <div style="color:red;">
          <button onclick={(this.count -= 1)}> -</button>
          <span>
            You have clicked <span class="red">{count}</span> times
          </span>
          <button onclick={this.increment}> +</button>
          <button onclick={this.decrement}> -</button>
        </div>
      );
    }
  }

  customElements.define('wcc-counter', Counter);
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

A couple things to observe in the above example:

- The `this` reference is correctly bound to the `<wcc-counter>` element's state. This works for both `this.count` and the event handler, `this.increment`.
- No need for `className`! `class` just works ™️
- The `style` attribute is just a string, no need to pass an object (e.g. `style={{ color: "red" }}`)
- `this.count` will know it is a member of the `<wcc-counter>`'s state, and so will re-run `this.render` automatically in the compiled output.
- Event handlers need to manage their own render function updates.

> There is an [active discussion tracking features](https://github.com/ProjectEvergreen/wcc/discussions/84) and [issues in progress](https://github.com/ProjectEvergreen/wcc/issues?q=is%3Aopen+is%3Aissue+label%3AJSX) to continue iterating on this, so please feel free to try it out and give us your feedback!

### Private Members and Event Handlers

JSX expressions can access JavaScript private fields and methods, including in text, attributes, and event callbacks:

```jsx
class Counter extends HTMLElement {
  #count = 0;

  #increment(event) {
    this.#count += 1;
    this.render();
  }

  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <div>
        <p title={this.#count}>Count: {this.#count}</p>
        <button onclick={this.#increment}>Increment</button>
      </div>
    );
  }
}
```

Private event callbacks in direct `.map()` and `.flatMap()` loops can use each item's values:

```jsx
{
  items.map((item) => <button onclick={() => this.#select(item.id)}>{item.label}</button>);
}
```

- Event handlers receive the event, with `this` referring to the component. Call `render()` after changing ordinary state.
- Private Signals work with [inferred observability](#inferred-observability-signals) to update bound text and attributes automatically.

### Prerequisites

To import `.jsx` or `.tsx` files in Node.js, use Node.js 22.18.0 or later and register WCC's loader with `--import`. This also applies when `renderToString()` or `renderFromHTML()` imports those files for you.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="shell" paste-contents="node --import wc-compiler/register server.js">

  ```shell
  $ node --import wc-compiler/register server.js
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

You can also set `NODE_OPTIONS="--import wc-compiler/register"`. Skip the loader if your framework or build tool already compiles your JSX and TSX files.

> See the [JSX examples](/examples/#jsx) for components you can render with WCC.

### Programmatic Compilation

Use `wc-compiler/jsx` to compile JSX or TSX source strings without creating a file or registering the Node.js loader. The [Playground](/playground/) uses this API to compile code from the editor.

- `compileJsx(source)` returns JavaScript module code as a string.
- `compileJsxToAst(source)` returns a JavaScript abstract syntax tree (AST). Use it to inspect or modify the transformed code before generating JavaScript.

Both functions compile the source without executing the component.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="compile.js">

  ```js
  import { compileJsx, compileJsxToAst } from 'wc-compiler/jsx';

  const source = `
    export default class Greeting extends HTMLElement {
      connectedCallback() {
        this.render();
      }

      render() {
        const name: string = this.getAttribute('name') ?? 'World';
        return <p>Hello, {name}!</p>;
      }
    }

    customElements.define('wcc-greeting', Greeting);
  `;

  const javascript = compileJsx(source);
  console.log(javascript);

  // alternatively, inspect the transformed module as an AST
  const ast = compileJsxToAst(source);
  console.log(ast.type); // 'Program'
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### Node.js Loader Compatibility

If you use `--import wc-compiler/register` with another loader that needs to transform WCC's output, register that loader **after** WCC using [synchronous Node.js hooks](https://nodejs.org/api/module.html#moduleregisterhooksoptions).

If you use `--import wc-compiler/register` and also call `compileJsx()` or `compileJsxToAst()` in the same application, import `wc-compiler/jsx` statically and load your JSX or TSX components with `await import()` to avoid a [race condition](https://nodejs.org/api/errors.html#err_require_esm_race_condition).

For example, a development server might import a component for server-side rendering and use `compileJsx()` to serve the same component as JavaScript to the browser.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="server.js">

  ```js
  import { readFile } from 'node:fs/promises';
  import 'wc-compiler/dom-shim';
  import { compileJsx } from 'wc-compiler/jsx';

  const url = new URL('./src/components/counter.tsx', import.meta.url);
  const { default: Counter } = await import(url.href);

  const clientJavaScript = compileJsx(await readFile(url, 'utf8'));
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### HTML Interpolation

WCC escapes interpolated strings in ordinary JSX text and attribute values by default and inferred signal effects use DOM setters for subsequent updates. HTML inside those strings is preserved as text, helping prevent HTML injection and related XSS vulnerabilities.

For example, this would display the raw HTML tag:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```tsx
  render() {
    const heading = '<template>';
    return <h4>{heading}</h4>;
  }
  ```

</wcc-ctc-block>

<wcc-ctc-block variant="snippet">

  ```html
  <h4>&lt;template&gt;</h4>
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

To render HTML or SVG from a string, use WCC’s `innerHTML` JSX prop. WCC interprets the string as markup without escaping or sanitizing it.

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```tsx
  render() {
    const heading = '<strong>Hello</strong>';
    return <h4 innerHTML={heading}></h4>;
  }
  ```

</wcc-ctc-block>

<wcc-ctc-block variant="snippet">

  ```html
  <h4><strong>Hello</strong></h4>
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### Conditionals

Use ternaries and logical expressions to render JSX children, including inside lists:

```jsx
<section>
  {ready ? <p>Ready</p> : null}
  {events.length > 0 && (
    <ul>
      {events.map((event) => (
        <li>{event.title}</li>
      ))}
    </ul>
  )}
</section>
```

Only the selected branch is evaluated. `null`, `undefined`, and boolean children render nothing, and numbers such as `0` still render. Ordinary text remains escaped, while JSX renders as markup.

Event handlers in conditional JSX can use local variables and private methods:

```jsx
render() {
  const user = this.user;

  return (
    <section>
      {user && (
        <button onclick={() => this.#select(user.id)}>Select {user.name}</button>
      )}
    </section>
  );
}
```

When using [inferred observability](#inferred-observability-signals), put Signal-backed text in its own element beside a conditional:

```jsx
<section>
  {ready ? <p>Ready</p> : null}
  <span>{label.get()}</span>
</section>
```

Placing `{label.get()}` directly beside the conditional without the wrapping `<span>` is currently unsupported.

> Signal changes do not automatically update conditional content yet. Call `render()` to refresh it. Follow [#311](https://github.com/ProjectEvergreen/wcc/issues/311) for reactive conditional support.

### Lists

You can render lists in loops using `.map()`.

> Reactive loops are not supported yet; changing a Signal containing an array does not automatically update the list.

```jsx
openComment(event) {
  console.log('Opening comment:', event.currentTarget.href);
}

render() {
  const replies = [
    { author: 'Alex', text: 'First reply', url: '/comments/1/' },
    { author: 'Sam', text: 'Thanks for sharing!', url: '/comments/2/' },
  ];

  return (
    <ul>
      {replies.map(({ author, text, url }, index) => (
        <li data-index={index}>
          <h4>{author}</h4>
          <p>{text}</p>
          <a href={url} onclick={this.openComment}>Open comment</a>
        </li>
      ))}
    </ul>
  );
}
```

- Use nested maps for nested lists, or `.flatMap()` to return several elements per item.
- JSX can also be assigned to local variables or returned by helper functions.
- Interpolated text and attributes follow the escaping rules described above.

Chain array methods and use block callbacks for additional JavaScript logic:

```jsx
<ul>
  {replies
    .filter((reply) => reply.text.length > 0)
    .map((reply) => {
      const author = reply.author.toUpperCase();
      return (
        <li>
          <strong>{author}</strong>: {reply.text}
        </li>
      );
    })}
</ul>
```

- Return JSX explicitly from block callbacks.
- Use `.forEach()` to collect JSX in an array; `.forEach()` itself returns `undefined`.
- Wrap mapped table rows in an explicit `<tbody>`.

Arrays can contain both JSX and ordinary values:

```jsx
const children = [<strong>Rendered as HTML</strong>, '<strong>Displayed as text</strong>', 0, null];

return <div>{children}</div>;
```

```html
<div><strong>Rendered as HTML</strong>&lt;strong&gt;Displayed as text&lt;/strong&gt;0</div>
```

- JSX items render as markup, ordinary strings are escaped as text.
- Nested arrays are rendered in order without separator commas.
- `null`, `undefined`, and boolean children are omitted; `0` is preserved.
- Arrays can be saved in variables, updated with `.push()`, or returned by imported JSX helpers.
- Keep JSX values as array items. Concatenating them or calling `.join('')` creates an ordinary
  string, which is escaped when used as a child.

#### Event handlers in Light DOM

In Light DOM, event handlers in JSX saved to a variable or returned by a helper can target the wrong element when that JSX is inserted inside another element.

This works:

```jsx
return (
  <div>
    {replies.map((reply) => (
      <a href={reply.url} onclick={this.openComment}>
        Open comment
      </a>
    ))}
  </div>
);
```

But this would not work:

```jsx
const links = replies.map((reply) => (
  <a href={reply.url} onclick={this.openComment}>
    Open comment
  </a>
));

return <div>{links}</div>;
```

### TSX

TSX (.tsx) file are also supported and your HTML will also be **type-safe**. You'll need to configure JSX in your _tsconfig.json_ by adding these required (and recommend) entries into to your `compilerOptions` settings:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="tsconfig.json">


  ```json5
  {
    "compilerOptions": {
      // required options
      "jsx": "preserve",
      "jsxImportSource": "wc-compiler",
      "lib": ["DOM"],

      // additional recommended options
      "allowImportingTsExtensions": true,
      "erasableSyntaxOnly": true
    }
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

WCC's JSX aims to follow the HTML and SVG specifications:

- Use standard attribute names such as `class`, `for`, and `readonly`, and preserve SVG casing such as `viewBox`.
- TypeScript checks many fixed attribute values, so `loading="lzy"` is an error. These checks help catch mistakes but WCC does not validate every HTML or SVG rule at this time.
- Define attributes for your own custom elements by adding their tag names and prop types to `JSX.IntrinsicElements` in an app-level `.d.ts` file.

If you create your own custom elements and use them in your TSX components, you'll need to define your own `interface` for them:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet">

  ```ts
  declare global {
    namespace JSX {
      interface IntrinsicElements {
        'my-counter': {
          count?: number;
        };
      }
    }
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

### Declarative Shadow DOM

To opt in to Declarative Shadow DOM with JSX, call `attachShadow()` in `connectedCallback()` before calling `render()`, as shown below. WCC uses this call to identify Shadow DOM components.

During hydration, `this.shadowRoot` may already contain server-rendered HTML, but that HTML does not initialize ordinary JavaScript fields, like a class member. Read attributes and initialize the state needed by calling `render()` outside the shadow-root guard.

For example, the Counter component can read its initial count from an attribute:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/components/counter.jsx">

  ```js
  export default class Counter extends HTMLElement {
    connectedCallback() {
      this.count = Number(this.getAttribute('count') ?? 0);

      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
      }

      this.render();
    }

    // ...
  }

  customElements.define('wcc-counter', Counter);
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

> For Shadow DOM templates with event bindings, the first `render()` call reuses populated declarative Shadow DOM to attach listeners; later calls render updated content. Templates without event bindings can replace existing content on the first call. Light DOM components replace their content whenever `render()` runs.

### Inferred Observability (Signals)

An optional feature based on [TC39 Signals](https://github.com/tc39/proposal-signals) that when enabled, will map Signal reads in a component's JSX template to [observed attributes](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_custom_elements#responding_to_attribute_changes). This feature is inspired by projects such as [**SolidJS**](https://www.solidjs.com/) and [**Svelte**](https://svelte.dev/).

The JSX transformation will now also do the following:

1. Map each Signal to an entry in the `observedAttributes` array
1. Automatically handle / generate `attributeChangedCallback` updates
1. Setup effects (and tear them down in `disconnectedCallback`)

So taking the above counter example, enable the inferred observability behavior as an option in the component by exporting it as a `const`:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/components/counter.jsx">

  ```jsx
  // include this line
  export const inferredObservability = true;

  export default class Counter extends HTMLElement {
    constructor() {
      super();
      // using TC39 signals
      this.count = new Signal.State(0);
      this.parity = new Signal.Computed(() => (this.count.get() % 2 === 0 ? 'even' : 'odd'));
    }

    connectedCallback() {
      if (!this.shadowRoot) {
        this.attachShadow({
          mode: 'open',
        });
      }

      // initialize event handlers, reusing existing DSD
      this.render();
    }

    increment() {
      this.count.set(this.count.get() + 1);
    }

    decrement() {
      this.count.set(this.count.get() - 1);
    }

    render() {
      const { count, parity } = this;

      return (
        <div>
          <button onclick={this.increment}>Increment (+)</button>
          <button onclick={this.decrement}>Decrement (-)</button>

          <span>
            The count is {count.get()} ({parity.get()})
          </span>
        </div>
      );
    }
  }

  customElements.define('wcc-counter', Counter);
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

#### Signals Support

It is required to setup `Signal` as a global in the browser, and add import maps for the polyfill and WCC's `effect` function in the `<head>` of your HTML page(s):

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/index.html">

  ```html
  <script type="importmap">
    {
      "imports": {
        "signal-polyfill": "../path/to/node_modules/signal-polyfill/dist/index.js",
        "wc-compiler/effect": "../path/to/node_modules/wc-compiler/dist/effect.js"
      }
    }
  </script>
  <script type="module">
    import { Signal } from 'signal-polyfill';

    globalThis.Signal = Signal;
  </script>
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

For TypeScript support, you'll need to expose the Signal type-definition globally:

<!-- prettier-ignore-start -->

<wcc-ctc-block variant="snippet" heading="src/globals.d.ts">

  ```ts
  // alias Signal to avoid name conflicts with the global Signal type
  import { Signal as SignalInterface } from "signal-polyfill";

  declare global {
    const Signal: typeof SignalInterface;
  }
  ```

</wcc-ctc-block>

<!-- prettier-ignore-end -->

#### Limitations

- Reactivity is [only supported at one depth of the JSX tree](https://github.com/ProjectEvergreen/wcc/issues/256)
- Please be aware of the above linked discussion and issue filter which is tracking any known bugs / feature requests / open items related to all things WCC + JSX.
- If you're using Greenwood, the [JSX Import plugin](https://github.com/ProjectEvergreen/greenwood/tree/master/packages/plugin-import-jsx#inferred-observability-signals) can automatically handle setting up the `<script>` blocks.
