const template = document.createElement('template');

template.innerHTML = `
  <header>This is the header component.</header>
`;

export class HeaderComponent extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.shadowRoot.appendChild(template.content.cloneNode(true));
  }
}

customElements.define('app-no-export-header', HeaderComponent);
