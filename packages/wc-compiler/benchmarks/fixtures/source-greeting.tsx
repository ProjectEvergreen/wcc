export default class Greeting extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    const name: string = 'World';
    return <h1>Hello {name}!</h1>;
  }
}

customElements.define('wcc-greeting', Greeting);
