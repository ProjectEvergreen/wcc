import './menu.js';

export default class Toolbar extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<wcc-menu></wcc-menu>';
  }
}

class Search extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<input type="search">';
  }
}

customElements.define('wcc-toolbar', Toolbar);
customElements.define('wcc-search', Search);
