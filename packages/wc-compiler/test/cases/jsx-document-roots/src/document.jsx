export default class PageDocument extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <html>
        <head>
          <title>My page</title>
        </head>
        <body>
          <p>Hello</p>
        </body>
      </html>
    );
  }
}

customElements.define('wcc-page-document', PageDocument);
