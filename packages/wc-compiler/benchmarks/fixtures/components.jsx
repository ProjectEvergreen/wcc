class Badge extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return <strong>New</strong>;
  }
}

export default class Card extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    return (
      <article>
        <wcc-badge></wcc-badge>
      </article>
    );
  }
}

customElements.define('wcc-badge', Badge);
customElements.define('wcc-card', Card);
