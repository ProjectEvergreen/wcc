import './shared/item-count.tsx';

export const inferredObservability = true;

export default class Cart extends HTMLElement {
  constructor() {
    super();
    this.count = new Signal.State(3);
  }

  connectedCallback() {
    this.render();
  }

  clear() {
    this.count.set(0);
  }

  render() {
    return (
      <section>
        <wcc-item-count count={this.count.get()}></wcc-item-count>
        <button onclick={this.clear}>Clear cart</button>
      </section>
    );
  }
}

customElements.define('wcc-cart', Cart);
