import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import fs from 'node:fs';
import { renderFromHTML, renderToString } from 'wc-compiler';

function normalize(source: string) {
  return source.replace(/ /g, '').replace(/\n/g, '');
}

function expectOutput(source: string, fixture: string) {
  const expected = fs.readFileSync(new URL(`./fixtures/${fixture}.txt`, import.meta.url), 'utf-8');
  assert.ok(normalize(source).includes(normalize(expected)));
}

describe('JSX loops compiler output', () => {
  const sources = new Map<string, string>();

  before(async () => {
    for (const [file, tags] of [
      ['posts.jsx', ['wcc-loop-posts']],
      ['lists.jsx', ['wcc-loop-lists']],
      ['multiple-components.jsx', ['wcc-loop-first', 'wcc-loop-second']],
      ['shadow-dom.jsx', ['wcc-loop-shadow']],
      ['comments.tsx', ['wcc-loop-comments']],
      ['mixed.tsx', ['wcc-mixed-children']],
      ['imported.jsx', ['wcc-imported-mixed-children']],
      ['values.jsx', ['wcc-mixed-value-source']],
    ] as const) {
      const { metadata } = await renderFromHTML(tags.map((tag) => `<${tag}></${tag}>`).join(''), [
        new URL(`./src/${file}`, import.meta.url),
      ]);
      sources.set(file, metadata[tags[0]].source);
    }
  });

  it('emits map callbacks, joining, escaping and block returns', () => {
    const source = sources.get('posts.jsx')!;
    expectOutput(source, 'posts/render');
    expectOutput(source, 'posts/child-normalizer');
    assert.equal(source.match(/static \$\$wccChild\(value\)/g)?.length, 1);
  });

  it('emits saved maps, chains, nested maps, flatMap, forEach, helper returns and escaped attributes', () => {
    const source = sources.get('lists.jsx')!;
    expectOutput(source, 'lists/render');
    expectOutput(source, 'lists/helper');
    expectOutput(source, 'lists/module-helpers');
    assert.ok(source.includes("const $$wccMarkup = 'authored name';"));
    assert.equal(source.match(/static \$\$wcc_Child\(value\)/g)?.length, 1);
    assert.equal(source.match(/function \$\$wcc_Child\(value\)/g)?.length, 1);
    assert.equal(source.match(/static \$\$escapeHtml =/g)?.length, 1);
    assert.equal(source.match(/const \$\$wcc_EscapeHtml =/g)?.length, 1);
  });

  it('qualifies child normalizer calls with their owning component class', () => {
    const source = sources.get('multiple-components.jsx')!;
    expectOutput(source, 'multiple/first');
    expectOutput(source, 'multiple/second');
    assert.equal(source.match(/static \$\$wccChild\(value\)/g)?.length, 2);
  });

  it('wraps the default JSX component even when another registration follows it', async () => {
    const { html, metadata } = await renderToString(
      new URL('./src/multiple-components.jsx', import.meta.url),
    );

    assert.equal(normalize(html!), '<wcc-loop-first><ul><li>first</li></ul></wcc-loop-first>');
    assert.equal(metadata['wcc-loop-first'].isEntry, true);
    assert.equal(metadata['wcc-loop-second'].isEntry, false);
  });

  it('emits class-scoped callbacks inside direct mapped handlers', () => {
    const source = sources.get('lists.jsx')!;
    assert.ok(source.includes("$evRegister([['click', () => this.action()]])"));
    assert.ok(source.includes("$evRegister([['click', event => this.action(event)]])"));
  });

  it('emits Shadow DOM rendering and per-item mapped listeners', () => {
    expectOutput(sources.get('shadow-dom.jsx')!, 'shadow-dom/render');
    assert.ok(!sources.get('shadow-dom.jsx')!.includes('$$root('));
  });

  it('emits TSX reply maps alongside visibility effects, cleanup and grouped static methods', () => {
    const source = sources.get('comments.tsx')!;
    expectOutput(source, 'comments/render');
    expectOutput(source, 'comments/connected-callback');
    expectOutput(source, 'comments/disconnected-callback');

    const actual = normalize(source);
    assert.ok(actual.includes('exportdefaultclassCommentsextendsHTMLElement{$el0;$el1;static'));

    const parseIndex = actual.indexOf('staticparseAttribute');
    const childIndex = actual.indexOf('static$$wccChild');
    const callbackIndex = actual.indexOf('attributeChangedCallback(');
    assert.ok(parseIndex > -1);
    assert.ok(childIndex > parseIndex);
    assert.ok(callbackIndex > childIndex);
    assert.match(actual, /staticparseAttribute=[^;]*;static\$\$wccChild\(value\)/);
  });

  describe('Mixed arrays', () => {
    it('preserves JSX identity through mixed arrays, aliases, nested arrays and push', () => {
      const source = sources.get('mixed.tsx')!;
      expectOutput(source, 'mixed/render');
      expectOutput(source, 'mixed/wrapper');
    });

    it('emits recursive child serialization that preserves markup, escapes text and retains zero', () => {
      expectOutput(sources.get('mixed.tsx')!, 'mixed/child-serializer');
    });

    it('marks standalone helper JSX and shares module escaping for text and attributes', () => {
      const source = sources.get('values.jsx')!;
      expectOutput(source, 'values/create-children');
      expectOutput(source, 'values/wrapper');
      expectOutput(source, 'values/child-serializer');
    });

    it('recognizes imported JSX values with the same marker in the consuming component', () => {
      const source = sources.get('imported.jsx')!;
      expectOutput(source, 'imported/render');
      expectOutput(source, 'imported/child-serializer');
      assert.ok(source.includes("import {createChildren} from './values.jsx';"));
    });
  });
});
