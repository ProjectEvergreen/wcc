class Header extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<header><wcc-first-nav></wcc-first-nav></header>';
  }
}

class Navigation extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<nav>First</nav>';
  }
}

const HeaderAlias = Header;
customElements.define('wcc-first-header', HeaderAlias);
customElements.define('wcc-first-nav', Navigation);

export { Header as default };
