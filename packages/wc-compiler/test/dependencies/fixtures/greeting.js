// Tests for dependencies loaded when compiling JavaScript.
export default class Greeting extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<p>Hello</p>';
  }
}

customElements.define('wcc-greeting', Greeting);
