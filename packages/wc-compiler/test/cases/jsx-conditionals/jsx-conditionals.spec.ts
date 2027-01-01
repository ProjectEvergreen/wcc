import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { renderFromHTML } from 'wc-compiler';

const component = new URL('./src/conditions.tsx', import.meta.url);

function expectOutput(source: string, fixture: string) {
  const expected = fs.readFileSync(
    new URL(`./fixtures/conditions/${fixture}.txt`, import.meta.url),
    'utf-8',
  );
  assert.ok(source.replace(/\s+/g, '').includes(expected.replace(/\s+/g, '')));
}

describe('JSX conditionals', () => {
  describe('Active condition', () => {
    let document: Document;
    let source: string;

    before(async () => {
      const { html, metadata } = await renderFromHTML('<wcc-conditions active></wcc-conditions>', [
        component,
      ]);
      document = new JSDOM(html).window.document;
      source = metadata['wcc-conditions'].source;
    });

    // active = true:
    // {active ? <b>{this.#label}</b> : <i>Inactive</i>}
    // {active && <span>Active</span>} {active || <span>Fallback</span>}
    it('renders the consequent and short-circuit children', () => {
      assert.equal(document.querySelector('#ternary > b')?.textContent, '<selected> & text');
      assert.equal(document.querySelector('#ternary selected'), null);
      assert.equal(document.querySelector('#and > span')?.textContent, 'Active');
      assert.equal(document.querySelector('#or')?.textContent, '');
    });

    // const saved = active ? <em>Saved</em> : '<fallback>';
    // const heading = active => active ? <strong>Helper</strong> : null;
    // {saved} {heading(active)} {active ? <><b>First</b><i>Second</i></> : null}
    it('preserves JSX saved in variables, returned by helpers and grouped in fragments', () => {
      assert.equal(document.querySelector('#saved > em')?.textContent, 'Saved');
      assert.equal(document.querySelector('#saved > strong')?.textContent, 'Helper');
      const fragment = document.querySelector('#fragment');
      assert.ok(fragment);
      assert.deepEqual(
        [...fragment.children].map((child) => child.textContent),
        ['First', 'Second'],
      );
    });

    // const fallback = this.getAttribute('fallback');
    // {fallback ?? <span>Nullish</span>} {0 && <span>Unused</span>} {active ? null : false}
    it('renders nullish fallbacks and zero while omitting empty conditional results', () => {
      assert.equal(document.querySelector('#nullish > span')?.textContent, 'Nullish');
      assert.equal(document.querySelector('#zero')?.textContent, '0');
      assert.equal(document.querySelector('#empty')?.textContent, '');
    });

    // let reads = 0; const read = () => ++reads;
    // {read() === 1 ? <span>{read()}</span> : fail()} {false && fail()} {true || fail()}
    it('evaluates the selected branch once and skips unselected expressions', () => {
      assert.equal(document.querySelector('#lazy')?.textContent.trim(), '2');
      assert.equal(document.querySelector('#reads')?.textContent, '2');
    });

    // {true ? <p>Conditional sibling</p> : null}
    // <p title={this.#value.get()}>{this.#value.get()}</p>
    it('targets the reactive sibling independently of conditional sibling counts', () => {
      const sibling = document.querySelector('#reactive-sibling');
      assert.ok(sibling);
      const marker = sibling
        .getAttributeNames()
        .find((name) => name.startsWith('data-wcc-target-'));
      assert.ok(typeof marker === 'string');
      const selector = `[${marker}]`;
      expectOutput(source, 'connected-callback');
      expectOutput(source, 'root-lookup');
      assert.equal(document.querySelector(selector)?.id, 'reactive-sibling');
      assert.equal(document.querySelector(selector)?.getAttribute('title'), 'Reactive sibling');
      assert.equal(
        document.querySelector('#conditional-sibling')?.textContent,
        'Conditional sibling',
      );
      assert.ok(!source.includes('p:nth-of-type'));
    });

    // {active ? <><button onclick={() => this.select(user.id)} />
    //             <button onclick={this.#reset} /></> : null}
    // {active && <button onclick={() => this.#select(user.id)} />}
    // {fallback ?? <button onclick={this.#reset} />}
    it('keeps captured locals and private handlers in render-scoped branch callbacks', () => {
      expectOutput(source, 'render');
      assert.equal(document.querySelectorAll('[onclick]').length, 0);
      const buttons = [
        'captured-handler',
        'private-handler',
        'logical-handler',
        'nullish-handler',
        'static-handler',
      ].map((id) => {
        const button = document.getElementById(id);
        assert.ok(button);
        return button;
      });
      const marker = buttons[0].getAttributeNames().find((name) => name.startsWith('data-wcc-ev-'));
      assert.ok(typeof marker === 'string');
      assert.deepEqual(
        buttons.map((button) => button.getAttribute(marker)),
        ['0', '1', '2', '3', '4'],
      );
    });
  });

  describe('Inactive condition', () => {
    let document: Document;

    before(async () => {
      const { html } = await renderFromHTML('<wcc-conditions></wcc-conditions>', [component]);
      document = new JSDOM(html).window.document;
    });

    // active = false:
    // {active ? <b>{this.#label}</b> : <i>Inactive</i>}
    // {active && <span>Active</span>} {active || <span>Fallback</span>}
    // {active ? <><b>First</b><i>Second</i></> : null} {active ? null : false}
    it('renders the alternate and logical fallback while omitting unselected JSX', () => {
      assert.equal(document.querySelector('#ternary > i')?.textContent, 'Inactive');
      assert.equal(document.querySelector('#and')?.textContent, '');
      assert.equal(document.querySelector('#or > span')?.textContent, 'Fallback');
      assert.equal(document.querySelector('#fragment')?.children.length, 0);
      assert.equal(document.querySelector('#empty')?.textContent, '');
    });

    // const saved = active ? <em>Saved</em> : '<fallback>';
    // const heading = active => active ? <strong>Helper</strong> : null;
    // {saved} {heading(active)} // Text fallback, no helper markup when active is false.
    it('escapes an ordinary fallback value and omits the helper result', () => {
      assert.equal(document.querySelector('#saved')?.textContent.trim(), '<fallback>');
      assert.equal(document.querySelector('#saved')?.children.length, 0);
    });

    // Unselected ternary/&& buttons register nothing; the ?? fallback and static button remain.
    it('registers callbacks only for the selected branches', () => {
      assert.equal(document.getElementById('captured-handler'), null);
      assert.equal(document.getElementById('private-handler'), null);
      assert.equal(document.getElementById('logical-handler'), null);
      const fallback = document.getElementById('nullish-handler');
      assert.ok(fallback);
      const marker = fallback.getAttributeNames().find((name) => name.startsWith('data-wcc-ev-'));
      assert.ok(typeof marker === 'string');
      assert.equal(fallback.getAttribute(marker), '0');
      assert.equal(document.getElementById('static-handler')?.getAttribute(marker), '1');
    });
  });

  describe('Conditionals nested with loops', () => {
    // {week.map(day => <div class="day">
    //   {!day.date ? <span class="empty"></span> : null}
    //   {day.date && !day.events.length ? day.date : null}
    //   {day.events.length ? day.events.map(event =>
    //     <a href={`/events/${day.date}/`} title={event}>{event}</a>) : null}
    // </div>)}
    it('renders conditions inside maps and maps inside conditions', async () => {
      const { html } = await renderFromHTML('<wcc-conditions></wcc-conditions>', [component]);
      const document = new JSDOM(html).window.document;
      const days = document.querySelectorAll('.day');

      assert.equal(days.length, 3);
      assert.notEqual(days[0].querySelector('.empty'), null);
      assert.equal(days[0].textContent.trim(), '');
      assert.equal(days[1].textContent.trim(), '1');
      assert.equal(days[1].children.length, 0);
      assert.deepEqual(
        [...days[2].querySelectorAll('a')].map((link) => [
          link.textContent.trim(),
          link.title,
          link.getAttribute('href'),
        ]),
        [
          ['Music <live>', 'Music <live>', '/events/2/'],
          ['Art & craft', 'Art & craft', '/events/2/'],
        ],
      );
      assert.equal(days[2].querySelector('live'), null);
    });
  });

  describe('Unsupported reactive text combinations', () => {
    // <section>{true ? <p>Conditional</p> : null}{this.#value.get()}</section>
    // A parent textContent effect would erase the conditional paragraph.
    it('rejects reactive text sharing its parent with dynamic markup', async () => {
      await assert.rejects(
        renderFromHTML('<wcc-mixed-conditional-text></wcc-mixed-conditional-text>', [
          new URL('./src/mixed-reactive-text.tsx', import.meta.url),
        ]),
        {
          message:
            'Reactive text cannot share a parent with dynamic JSX. Wrap the signal read in its own element.',
        },
      );
    });
  });
});
