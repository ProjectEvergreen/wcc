export default class PageFragment extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <>
        <head>
          <title>My page</title>
        </head>
        <body>
          <p>Hello</p>
        </body>
      </>
    );
  }
}

customElements.define('wcc-page-fragment', PageFragment);
