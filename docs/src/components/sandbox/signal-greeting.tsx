export const inferredObservability = true;

export default class SignalGreeting extends HTMLElement {
  #name;

  constructor() {
    super();
    this.#name = new Signal.State('World');
  }

  setName(name: string) {
    this.#name.set(name);
  }

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }

    this.render();
  }

  render() {
    const name = this.#name;

    return (
      <h3 style="text-align: center" data-name={name.get()}>
        Hello {this.#name.get()} 👋
      </h3>
    );
  }
}

customElements.define('sb-signal-greeting-tsx', SignalGreeting);
