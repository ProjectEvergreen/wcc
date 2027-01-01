// Keep HTML parsing standalone so the DOM shim can use it without loading the JSX compiler,
// and the compiler can use it without installing DOM globals.
import { defaultTreeAdapter, html, parse, parseFragment } from 'parse5';
import type { DefaultTreeAdapterTypes as H } from 'parse5';

export function getParse(markup: string) {
  const comments = /<!--[\s\S]*?-->/g;
  const start = markup.trimStart();
  const first = start.startsWith('<!--') ? start.replace(comments, '').trimStart() : start;
  const root = /^<(html|!doctype|head|body)(?=[\s>])/i.exec(first)?.[1].toLowerCase();

  if (root === 'html' || root === '!doctype') return parse;
  if (root !== 'head' && root !== 'body') return parseFragment;

  // An <html> context keeps <head> and <body> tags that parseFragment normally drops.
  return (source: string): H.DocumentFragment => {
    const context = defaultTreeAdapter.createElement('html', html.NS.HTML, []);
    const fragment = parseFragment(context, source, {});

    // Both end tags are optional. An explicitly empty body can end in <body> or </body>.
    if (root === 'head' && /<\/?body\s*>\s*$/i.test(source.replace(comments, ''))) return fragment;

    const sibling = root === 'body' ? 'head' : 'body';
    const implied = fragment.childNodes.find(
      (node) =>
        'tagName' in node &&
        node.tagName === sibling &&
        node.attrs.length === 0 &&
        node.childNodes.length === 0,
    );

    if (implied) defaultTreeAdapter.detachNode(implied);

    return fragment;
  };
}
