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
