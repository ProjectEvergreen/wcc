export class Badge extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<span>New</span>';
  }
}

customElements.define('source-badge', Badge);
