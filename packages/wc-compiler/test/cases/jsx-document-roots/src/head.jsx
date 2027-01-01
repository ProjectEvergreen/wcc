export default class PageHead extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <head>
        <title>My page</title>
      </head>
    );
  }
}

customElements.define('wcc-page-head', PageHead);
