import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { LoadHookSync } from 'node:module';

export const load: LoadHookSync = (url, context, nextLoad) => {
  if (path.extname(url) === '.css') {
    const css = readFileSync(new URL(url), 'utf-8').replace(/\r?\n|\r/g, ' ');

    return {
      format: 'module',
      shortCircuit: true,
      source: `export default ${JSON.stringify(css)};`,
    };
  }

  return nextLoad(url, context);
};
