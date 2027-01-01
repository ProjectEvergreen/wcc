export const inferredObservability = true;

export default class Counter extends HTMLElement {
  constructor() {
    super();
    this.count = new Signal.State(1);
  }

  connectedCallback() {
    this.render();
  }

  render() {
    return <p>{this.count.get()}</p>;
  }
}

class Badge extends HTMLElement {
  static get observedAttributes() {
    return ['count'];
  }

  connectedCallback() {
    this.render();
  }

  render() {
    const { count = 0 } = this;
    const label = `Count: ${count}`;

    return <span>{label}</span>;
  }
}

customElements.define('wcc-mixed-counter', Counter);
customElements.define('wcc-mixed-badge', Badge);
