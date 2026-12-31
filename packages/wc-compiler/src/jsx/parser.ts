import { Parser } from 'acorn';
import jsx from '@projectevergreen/acorn-jsx-esm';
import { baseWalker } from '../ast.js';

// The compiler handles JSX subtrees itself. Acorn's walker skips them.
// https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
const jsxWalker = {
  ...baseWalker,
  JSXElement: () => {},
  JSXFragment: () => {},
};

/** @internal Provide the parser and walker for JSX or TSX source. */
export function getJsxParser() {
  return { parser: Parser.extend(jsx()), walker: jsxWalker };
}

/** @internal Select the parser and walker for dependency discovery. */
export function getParser(moduleURL: URL) {
  const extension = moduleURL.pathname.split('.').pop();
  return extension === 'jsx' || extension === 'tsx'
    ? getJsxParser()
    : { parser: Parser, walker: baseWalker };
}
