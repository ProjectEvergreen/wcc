import type SignalGreeting from '../components/sandbox/signal-greeting.tsx';

const sandbox = document.querySelector('.sandbox')!;
const examples = [...sandbox.querySelectorAll<HTMLElement>('.example')];
const links = [...sandbox.querySelectorAll<HTMLAnchorElement>('nav a')];
const greetingInput = sandbox.querySelector<HTMLInputElement>('#signal-greeting-input')!;
const greeting = sandbox.querySelector<SignalGreeting>('sb-signal-greeting-tsx')!;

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

greetingInput.addEventListener('input', () => {
  greeting.setName(greetingInput.value);
});
sandbox.querySelector('#signal-counter-reset')!.addEventListener('click', () => {
  sandbox.querySelectorAll('sb-signal-counter-tsx').forEach((element) => {
    element.setAttribute('count', randomReset());
  });
});
