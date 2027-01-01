export const inferredObservability = true;

const label = (text: string) => <strong>{text}</strong>;

export default class ItemCount extends HTMLElement {
  count;

  constructor() {
    super();
    this.count = new Signal.State<number>(0);
  }

  connectedCallback() {
    this.count.set(Number(this.getAttribute('count')));
    this.render();
  }

  render() {
    return (
      <div>
        {label('Items')}
        <span>{this.count.get()}</span>
      </div>
    );
  }
}

customElements.define('wcc-item-count', ItemCount);
