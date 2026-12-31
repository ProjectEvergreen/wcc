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
    return <header>{this.heading.get()}</header>;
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

  render() {
    return <nav>{this.link.get()}</nav>;
  }
}

customElements.define('wcc-reactive-header', Header);
customElements.define('wcc-reactive-nav', Navigation);

export { Header as default };
