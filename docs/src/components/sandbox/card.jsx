// JSX does not support inline style tags
// https://stackoverflow.com/questions/27530462/tag-error-react-jsx-style-tag-error-on-render
// https://github.com/ProjectEvergreen/wcc/issues/136
const styles = `
  :host .card {
    width: 100%;
    max-width: 240px;
    margin: 0 auto;
    text-align: center;
  }

  :host button {
    margin: 0 auto;
    display: block;
  }
`;

export default class CardJsx extends HTMLElement {
  selectItem() {
    alert(`selected item is => ${this.title}!`);
  }

  connectedCallback() {
    this.thumbnail = this.getAttribute('thumbnail');
    this.title = this.getAttribute('title') ?? '';

    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }

    this.render();
  }

  render() {
    const { thumbnail, title } = this;

    return (
      <>
        <style>{styles}</style>
        <div class="card">
          <h3>{title}</h3>
          <img src={thumbnail} alt={title} loading="lazy" width="200" height="140" />
          <button onclick={this.selectItem}>View Item Details</button>
        </div>
      </>
    );
  }
}

customElements.define('sb-card-jsx', CardJsx);
