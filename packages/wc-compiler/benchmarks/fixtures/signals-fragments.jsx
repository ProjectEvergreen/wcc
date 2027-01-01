export const inferredObservability = true;

export default class LineItem extends HTMLElement {
  constructor() {
    super();
    this.quantity = new Signal.State(2);
    this.price = new Signal.State(5);
    this.total = new Signal.Computed(() => this.quantity.get() * this.price.get());
  }

  connectedCallback() {
    this.render();
  }

  render() {
    const { quantity: units, price, total } = this;

    return (
      <>
        <p data-quantity={units.get()} data-price={price.get()}>
          {units.get()} at ${price.get()} each
        </p>
        <div>
          <button onclick={() => units.set(units.get() + 1)}>Add one</button>
          <span data-total={total.get()}>Subtotal: ${total.get()}</span>
        </div>
        <p>Items: {this.quantity.get()}</p>
      </>
    );
  }
}

customElements.define('wcc-line-item', LineItem);
