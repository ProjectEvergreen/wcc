import { rollup } from 'rollup';
import { transform } from 'sucrase';
import { declarations } from './src/scripts/playground/declarations.ts';
import { fileURLToPath } from 'node:url';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import type { Plugin } from 'rollup';
import type { RollupCommonJSOptions } from '@rollup/plugin-commonjs';
import type { ResourcePlugin } from '@greenwood/cli';

// WCC reads source files through node:fs/promises. The worker fetches Blob URLs.
function polyfillNodeBuiltInsRollupPlugin(): Plugin {
  return {
    name: 'polyfill-node-built-ins',
    resolveId(source) {
      return source === 'node:fs/promises' ? source : null;
    },
    load(id) {
      if (id !== 'node:fs/promises') return null;

      return `
        export async function readFile(url) {
          const response = await fetch(url);
          if (!response.ok) throw new Error('Unable to read ' + url.href + ': ' + response.status);
          return response.text();
        }
      `;
    },
  };
}

class ReplBundlerResource {
  extensions: string[];

  constructor() {
    this.extensions = [];
  }

  async shouldIntercept(url: URL) {
    return (
      url.pathname.endsWith('/scripts/playground/repl.ts') ||
      url.pathname.endsWith('/scripts/playground/declarations.ts')
    );
  }

  async intercept(url: URL) {
    if (url.pathname.endsWith('/declarations.ts')) {
      return new Response(`export const declarations = ${JSON.stringify(declarations)};`, {
        headers: { 'Content-Type': 'text/javascript' },
      });
    }

    const bundle = await rollup({
      input: fileURLToPath(url),
      treeshake: true,
      plugins: [
        // This separate Rollup build reads TypeScript from disk, bypassing Greenwood's type stripping.
        {
          name: 'strip-types',
          transform(code, id) {
            if (id.endsWith('.ts')) {
              const result = transform(code, {
                transforms: ['typescript'],
                disableESTransforms: true,
                keepUnusedImports: true,
              });
              return { code: result.code, map: null };
            }
          },
        },
        polyfillNodeBuiltInsRollupPlugin(),
        nodeResolve(),
        // The package's CJS declarations do not describe its ESM default export under NodeNext.
        (commonjs as unknown as (options?: RollupCommonJSOptions) => Plugin)(),
      ],
      onLog(level, log, handler) {
        // silence circular dependency warnings from sucrase
        if (log.code === 'CIRCULAR_DEPENDENCY' && log.message.includes('node_modules/sucrase')) {
          return;
        }
        handler(level, log);
      },
    });
    try {
      const { output } = await bundle.generate({ format: 'esm' });
      return new Response(output[0].code, {
        headers: { 'Content-Type': 'text/javascript' },
      });
    } finally {
      await bundle.close();
    }
  }
}

export function replBundlerResourcePlugin(): ResourcePlugin {
  return {
    type: 'resource',
    name: 'repl-bundler-resource-plugin',
    provider: () => new ReplBundlerResource(),
  };
}
