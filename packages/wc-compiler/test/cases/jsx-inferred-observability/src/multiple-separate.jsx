export const inferredObservability = true;

class Header extends HTMLElement {
  constructor() {
    super();
    this.heading = new Signal.State('Home');
  }

  connectedCallback() {
    this.render();
  }

  render() {
    const text = this.heading;

    return <header>{text.get()}</header>;
  }
}

class Navigation extends HTMLElement {
  constructor() {
    super();
    this.link = new Signal.State('About');
  }

  connectedCallback() {
    this.attachShadow({ mode: 'open' });
    this.render();
  }

  disconnectedCallback() {
    this.detached = true;
  }

  render() {
    const text = this.link;

    return <nav>{text.get()}</nav>;
  }
}

customElements.define('wcc-alias-header', Header);
customElements.define('wcc-alias-nav', Navigation);

export default Header;
