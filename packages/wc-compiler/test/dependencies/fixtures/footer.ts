// Tests for dependencies loaded when compiling TypeScript.
export default class Footer extends HTMLElement {
  connectedCallback(): void {
    this.innerHTML = '<footer>Contact us</footer>';
  }
}

customElements.define('wcc-footer', Footer);
