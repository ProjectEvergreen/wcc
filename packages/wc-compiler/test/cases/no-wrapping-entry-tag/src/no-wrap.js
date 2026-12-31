class Navigation extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<nav>Home</nav>';
  }
}

export default class Header extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<header><wcc-nested-nav></wcc-nested-nav></header>';
  }
}

customElements.define('wcc-nested-nav', Navigation);
customElements.define('wcc-outer-header', Header);
