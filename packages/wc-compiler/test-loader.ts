import fs from 'node:fs';
import path from 'node:path';
import type { LoadHook } from 'node:module';

export async function load(
  url: Parameters<LoadHook>[0],
  context: Parameters<LoadHook>[1],
  defaultLoad: Parameters<LoadHook>[2],
): Promise<Awaited<ReturnType<LoadHook>>> {
  if (path.extname(url) === '.css') {
    return {
      format: 'module',
      shortCircuit: true,
      source: `const css = \`${(await fs.promises.readFile(new URL(url), 'utf-8')).replace(/\r?\n|\r/g, ' ').replace(/\\/g, '\\\\')}\`;\nexport default css;`,
    };
  }

  return defaultLoad(url, context);
}
