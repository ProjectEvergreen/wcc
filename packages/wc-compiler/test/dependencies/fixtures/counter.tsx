// Tests for dependencies loaded when compiling TSX.
export default class Counter extends HTMLElement {
  count = new Signal.State<number>(0);

  connectedCallback(): void {
    this.render();
  }

  render() {
    return <p>Count: {this.count.get()}</p>;
  }
}

customElements.define('wcc-counter', Counter);
