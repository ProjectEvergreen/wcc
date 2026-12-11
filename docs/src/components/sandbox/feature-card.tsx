import icon from '../../assets/html.svg?type=text';

export default class FeatureCard extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    const heading = this.getAttribute('heading') ?? '';
    const { innerHTML } = this;

    return (
      <article class="feature-card">
        <h3>
          <span class="feature-card-icon" aria-hidden="true" innerHTML={icon}></span>
          <span>{heading}</span>
        </h3>
        <div class="feature-card-content" innerHTML={innerHTML}></div>
      </article>
    );
  }
}

customElements.define('sb-feature-card-tsx', FeatureCard);
