export default class Greeting extends HTMLElement {
  fallback: string = 'World';

  connectedCallback(): void {
    const name: string = this.getAttribute('name')?.trim() ?? this.fallback;
    this.innerHTML = `<h1>Hello ${name} 👋</h1>`;
  }
}

customElements.define('wcc-greeting', Greeting);
