import { Parser } from 'acorn';
import jsx from '@projectevergreen/acorn-jsx-esm';
import { baseWalker } from '../ast.js';

export const jsxParser = Parser.extend(jsx());

// The compiler handles JSX subtrees itself. Acorn's walker skips them.
// https://github.com/acornjs/acorn/issues/829#issuecomment-1172586171
export const jsxWalker = {
  ...baseWalker,
  JSXElement: () => {},
  JSXFragment: () => {},
};
