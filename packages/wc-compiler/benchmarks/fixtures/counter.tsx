export const inferredObservability = true;

export default class Counter extends HTMLElement {
  count = new Signal.State<number>(0);

  connectedCallback() {
    this.render();
  }

  increment() {
    this.count.set(this.count.get() + 1);
  }

  render() {
    const { count } = this;

    return (
      <button onclick={this.increment} data-count={count.get()}>
        Clicks: {count.get()}
      </button>
    );
  }
}

customElements.define('wcc-counter', Counter);
