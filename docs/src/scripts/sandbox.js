const sandbox = document.querySelector('.sandbox');
const examples = [...sandbox.querySelectorAll('.example')];
const links = [...sandbox.querySelectorAll('nav a')];

function selectExample() {
  const selected = examples.find((example) => `#${example.id}` === location.hash) || examples[0];

  for (const example of examples) {
    example.hidden = example !== selected;
  }

  for (const link of links) {
    if (link.hash === `#${selected.id}`) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

window.addEventListener('hashchange', selectExample);
selectExample();

const randomReset = () => String(Math.floor(Math.random() * 100));

sandbox.querySelector('#signal-greeting-input').addEventListener('input', (event) => {
  sandbox.querySelector('sb-signal-greeting-tsx').setName(event.target.value);
});
sandbox.querySelector('#signal-counter-reset').addEventListener('click', () => {
  sandbox.querySelectorAll('sb-signal-counter-tsx').forEach((element) => {
    element.setAttribute('count', randomReset());
  });
});
