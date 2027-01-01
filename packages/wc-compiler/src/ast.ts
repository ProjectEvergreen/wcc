// Keep the shared Acorn utilities independent of JSX,
// so the renderer can analyze JavaScript modules without loading the JSX parser.
import { Parser } from 'acorn';
import * as acornWalk from 'acorn-walk';
import type * as E from 'estree-jsx';

type Visitors = {
  [K in E.Node['type']]?: (node: Extract<E.Node, { type: K }>) => void;
};
type WalkerBase = typeof acornWalk.base & {
  JSXElement?: () => void;
  JSXFragment?: () => void;
};

// Only the node/visitor assertions adapt generated ESTree nodes to Acorn's types.
export const baseWalker = acornWalk.base;

export function walkSimple(
  node: E.Node,
  visitors: Visitors,
  walker: WalkerBase = baseWalker,
): void {
  acornWalk.simple(
    node as unknown as import('acorn').Node,
    visitors as unknown as acornWalk.SimpleVisitors<undefined>,
    walker,
  );
}

export function parseModule(
  contents: string,
  parser = Parser,
): E.Program & { start: number; end: number } {
  // The JSX parser extends Acorn's runtime grammar, but not its bundled types.
  return parser.parse(contents, {
    ecmaVersion: 'latest',
    sourceType: 'module',
  }) as unknown as E.Program & { start: number; end: number };
}
