export default class List extends HTMLElement {
  connectedCallback() {
    this.render();
  }

  render() {
    const names: string[] = ['Sam & Jo', '<Alex>'];

    return (
      <ul>
        {names.map((name) => (
          <li title={name}>
            <span>{name}</span>
          </li>
        ))}
      </ul>
    );
  }
}

customElements.define('wcc-list', List);
