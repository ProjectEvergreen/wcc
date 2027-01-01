import { readFile } from 'node:fs/promises';

// The REPL plugin reads these dependencies in Node so the sandboxed preview
// can load Signals and effects from local Blob URLs without network access.
export const dependencies = {
  'signal-polyfill': await readFile(new URL(import.meta.resolve('signal-polyfill')), 'utf8'),
  'wc-compiler/effect': await readFile(new URL(import.meta.resolve('wc-compiler/effect')), 'utf8'),
};
