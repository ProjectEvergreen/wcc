export default class Greeting extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return <h1>Hello World</h1>;
  }
}

customElements.define('wcc-greeting', Greeting);
