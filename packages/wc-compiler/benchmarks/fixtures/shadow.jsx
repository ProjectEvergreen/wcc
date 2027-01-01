export default class Greeting extends HTMLElement {
  connectedCallback() {
    this.attachShadow({ mode: 'open' });
    this.render();
  }

  render() {
    const name = this.getAttribute('name');

    return <h1>{name ? <strong>{name}</strong> : <slot>World</slot>}</h1>;
  }
}

customElements.define('wcc-greeting', Greeting);
