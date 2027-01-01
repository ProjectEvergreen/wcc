export default class PageBody extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <body>
        <p>Hello</p>
      </body>
    );
  }
}

customElements.define('wcc-page-body', PageBody);
