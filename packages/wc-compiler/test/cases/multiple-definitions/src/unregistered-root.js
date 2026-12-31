class Navigation extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<nav>Home</nav>';
  }
}

customElements.define('wcc-navigation', Navigation);

class Header extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<header>My Personal Blog</header>';
  }
}

export default Header;
