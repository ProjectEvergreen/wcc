// Tests for dependencies loaded when compiling JSX.
export default class Header extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return <header>Welcome</header>;
  }
}

customElements.define('wcc-header', Header);
