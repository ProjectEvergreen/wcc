const template = document.createElement('template');

template.innerHTML = `
  <header>This is the header component.</header>
`;

export default class HeaderComponent extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.shadowRoot.appendChild(template.content.cloneNode(true));
  }
}

// WCC can discover the definition, but importing this module does not register it
export function register() {
  customElements.define('app-no-define-header', HeaderComponent);
}
