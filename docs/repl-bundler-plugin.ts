import { rollup } from 'rollup';
import { transform } from 'sucrase';
import { declarations } from './src/scripts/playground/declarations.ts';
import { dependencies } from './src/scripts/playground/dependencies.ts';
import { stat } from 'node:fs/promises';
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
  extensions: string[] = [];
  private cached?: { code: string; files: string[]; startedAt: number };
  private pending?: Promise<string>;

  async shouldIntercept(url: URL) {
    return (
      url.pathname.endsWith('/scripts/playground/repl.ts') ||
      url.pathname.endsWith('/scripts/playground/dependencies.ts') ||
      url.pathname.endsWith('/scripts/playground/declarations.ts')
    );
  }

  async intercept(url: URL) {
    if (url.pathname.endsWith('/dependencies.ts')) {
      return new Response(`export const dependencies = ${JSON.stringify(dependencies)};`, {
        headers: { 'Content-Type': 'text/javascript' },
      });
    }

    if (url.pathname.endsWith('/declarations.ts')) {
      return new Response(`export const declarations = ${JSON.stringify(declarations)};`, {
        headers: { 'Content-Type': 'text/javascript' },
      });
    }

    let code: string;
    if (process.env.__GWD_COMMAND__ === 'develop') {
      // The dev server gets a new worker request on every edit.
      // Share the generated repl.ts bundle, but not the running worker or its custom element registry.
      this.pending ??= this.getDevelopmentBundle(url).finally(() => {
        this.pending = undefined;
      });
      code = await this.pending;
    } else {
      code = (await this.bundleWorker(url)).code;
    }

    return new Response(code, {
      headers: { 'Content-Type': 'text/javascript' },
    });
  }

  private async getDevelopmentBundle(url: URL) {
    const cached = this.cached;

    if (cached) {
      // Include the workspace compiler output so build:watch changes take effect.
      const unchanged = await Promise.all(
        cached.files.map(async (file) => {
          const info = await stat(file).catch(() => undefined);
          return info && Math.max(info.mtimeMs, info.ctimeMs) < cached.startedAt;
        }),
      );
      if (unchanged.every(Boolean)) return cached.code;
    }

    const startedAt = Date.now();
    this.cached = { ...(await this.bundleWorker(url)), startedAt };
    return this.cached.code;
  }

  private async bundleWorker(url: URL) {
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
      return { code: output[0].code, files: bundle.watchFiles };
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
