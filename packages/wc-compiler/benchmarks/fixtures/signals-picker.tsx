export const inferredObservability = true;

export default class SizePicker extends HTMLElement {
  #size = new Signal.State<string>('Medium');
  #label = new Signal.Computed(() => `Size: ${this.#size.get()}`);

  #select(size: string) {
    this.#size.set(size);
  }

  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.render();
  }

  render() {
    const size = this.#size;
    const sizes = ['Small', 'Medium', 'Large'];

    return (
      <section data-size={size.get()}>
        {sizes.map((option) => (
          <button onclick={() => this.#select(option)}>{option}</button>
        ))}
        <output title={this.#size.get()}>{this.#label.get()}</output>
      </section>
    );
  }
}

customElements.define('wcc-size-picker', SizePicker);
