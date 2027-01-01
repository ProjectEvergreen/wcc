/*
 * Use Case
 * Compile literal `this` reads, destructured aliases, and derived render locals.
 *
 * User Result
 * HTML preserves instance expressions; effects resolve signals in instance scope.
 * Only public State fields become observed attributes.
 *
 * User Workspace
 * src/
 *   this-references.jsx
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import fs from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { renderToString } from 'wc-compiler';

const compact = (source: string) => source.replace(/\s+/g, '');
const readFixture = async (name: string) =>
  compact(await fs.readFile(new URL(`./fixtures/${name}.txt`, import.meta.url), 'utf8'));

describe('JSX literal and derivative this references', () => {
  let content: DocumentFragment;
  let source: string;

  before(async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/this-references.jsx', import.meta.url),
    );
    const template = new JSDOM(html).window.document.querySelector('template');
    assert.ok(template);
    content = template.content;
    source = compact(metadata['wcc-this-references'].source);
  });

  // <h2 title={this.todos.length}>You have {this.todos.length} TODOs left</h2>
  // <p data-count={this.count.get()}>The count is {this.count.get()}</p>
  it('renders literal this expressions and signal values in Shadow DOM', () => {
    assert.equal(content.querySelector('h2')?.textContent, 'You have 2 TODOs left');
    assert.equal(content.querySelector('h2')?.getAttribute('title'), '2');
    assert.equal(content.querySelector('section > p')?.textContent.trim(), 'The count is 2 / 2');
    assert.equal(content.querySelector('section > p')?.getAttribute('data-count'), '2');
    assert.equal(content.querySelector('span')?.className, 'even');
    assert.equal(content.querySelector('span')?.textContent, 'even');
  });

  // const { count: total, user, predicate } = this;
  // const conditionClass = predicate ? 'met' : 'unmet';
  it('renders destructured and derived values', () => {
    assert.equal(content.querySelector('h3')?.textContent.trim(), 'Alex');
    assert.equal(content.querySelector('h3')?.className, 'met');
    assert.equal(content.querySelector('h3')?.getAttribute('title'), 'Alex: met');
    assert.equal(content.querySelector('section > p:nth-of-type(2)')?.textContent, 'Total: 2');
    assert.equal(
      content.querySelector('section > p:nth-of-type(2)')?.getAttribute('data-count'),
      '2',
    );
    assert.equal(content.querySelector('span:nth-of-type(2)')?.textContent, 'Current: 2');
    assert.equal(content.querySelector('span:nth-of-type(2)')?.getAttribute('title'), '2');
  });

  // <p data-count={total.get()}>Total: {total.get()}</p>
  // <span title={current.get()}>Current: {current.get()}</span>
  it('emits direct and aliased effects against the original instance fields and Shadow DOM targets', async () => {
    assert.ok(source.includes(await readFixture('effects')));
    assert.ok(!source.includes('__this__'));
    assert.ok(!source.includes('this.current.get()'));
    assert.ok(!source.includes('this.conditionClass.get()'));
    assert.ok(!source.includes('this.todos.get()'));
  });

  // this.count = new Signal.State(2);
  // this.parity = new Signal.Computed(() => (this.count.get() % 2 ? 'odd' : 'even'));
  it('generates static templates and observes only the public State, excluding Computeds and derived locals', async () => {
    assert.ok(source.includes(await readFixture('reactive-members')));
  });

  // <button onclick={() => this.deleteUser(user.id)}>Delete {user.name}</button>
  it('keeps destructured locals in the compiled event callback scope', async () => {
    assert.ok(source.includes('const{count:total,user,predicate}=this;'));
    assert.ok(source.includes(await readFixture('listeners')));
  });

  // <p title={this.total.get()}>Tasks: {this.total.get()}</p>
  it('renders a root-level Computed read alongside the aliased State', () => {
    const paragraph = content.querySelector('section + p');
    assert.ok(paragraph);
    assert.equal(paragraph.textContent, 'Tasks: 2');
    assert.equal(paragraph.getAttribute('title'), '2');
  });

  // <p>{this.count.get()} / {this.count.get()}</p>
  // const { parity: count } = this;
  // <p>{count.get()} / {this.count.get()}</p> -> "even / 2", with independent parameters.
  it('renders repeated reads and alias/direct-name collisions independently', () => {
    assert.equal(content.querySelector('#repeated')?.textContent.trim(), '2 / 2');
    assert.equal(content.querySelector('#collision')?.textContent.trim(), 'even / 2');
  });

  // const { count: defaultCount = this.count, missing: fallbackCount = this.getFallback() } = this;
  // const { optional: localCount = current, nullable = this.unexpectedFallback() } = this;
  // Missing values use their fallback; an existing null must not call unexpectedFallback().
  it('captures defaulted aliases after destructuring while preserving local fallbacks and null', async () => {
    assert.ok(source.includes(await readFixture('default-aliases')));
    assert.equal(
      content.querySelector('#defaults')?.textContent.replace(/\s+/g, ' ').trim(),
      '2 / 9 / 2 / 2',
    );
    assert.equal(content.querySelector('#defaults')?.getAttribute('title'), '9');
    assert.equal(content.querySelector('#nullable')?.textContent, 'null preserved');
  });
});
