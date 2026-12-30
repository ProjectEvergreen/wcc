// The REPL plugin evaluates this on the server and serves just the declarations to Monaco.
// TODO: Replace this loader and its REPL plugin interception with direct .d.ts?type=text
// imports once Greenwood skips type stripping and preserves newlines and template literals.
// https://github.com/ProjectEvergreen/greenwood/issues/1899
import { readFile, readdir } from 'node:fs/promises';

export const declarations = [
  {
    filePath: 'file:///globals.d.ts',
    content: "declare const Signal: typeof import('signal-polyfill').Signal;",
  },
];

for (const name of ['wc-compiler', 'signal-polyfill']) {
  const directory = new URL('.', import.meta.resolve(name));
  const files =
    name === 'wc-compiler'
      ? ['jsx-runtime.d.ts', 'jsx.d.ts', 'jsx-attributes.d.ts', 'effect.d.ts']
      : (await readdir(directory)).filter((file) => file.endsWith('.d.ts'));
  for (const file of files) {
    declarations.push({
      filePath: `file:///node_modules/${name}/${file}`,
      content: await readFile(new URL(file, directory), 'utf8'),
    });
  }
}
