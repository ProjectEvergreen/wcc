class Navigation extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<nav>Last</nav>';
  }
}

export default class Header extends HTMLElement {
  connectedCallback() {
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = '<header><wcc-last-nav></wcc-last-nav></header>';
  }
}

customElements.define('wcc-last-nav', Navigation);
customElements.define('wcc-last-header', Header);
