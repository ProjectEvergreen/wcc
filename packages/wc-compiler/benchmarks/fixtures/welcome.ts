export default class Greeting extends HTMLElement {
  connectedCallback(): void {
    const name: string = this.getAttribute('name') ?? 'World';
    this.innerHTML = `<h1>Hello ${name} 👋</h1>`;
  }
}

customElements.define('wcc-greeting', Greeting);
