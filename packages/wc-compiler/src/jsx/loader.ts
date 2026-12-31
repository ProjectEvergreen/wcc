// https://nodejs.org/api/esm.html#esm_loaders
import { readFile } from 'node:fs/promises';
import type { ResolveHook, LoadHook } from 'node:module';

const jsxRegex = /\.(jsx)$/;
const tsxRegex = /\.(tsx)$/;

export function resolve(
  specifier: Parameters<ResolveHook>[0],
  context: Parameters<ResolveHook>[1],
  defaultResolve: Parameters<ResolveHook>[2],
): ReturnType<ResolveHook> {
  const { parentURL } = context;

  if (jsxRegex.test(specifier) || tsxRegex.test(specifier)) {
    return {
      url: new URL(specifier, parentURL).href,
      shortCircuit: true,
    };
  }

  // Preserve the original hook forwarding, including its legacy third argument.
  return (defaultResolve as (...args: unknown[]) => ReturnType<typeof defaultResolve>)(
    specifier,
    context,
    defaultResolve,
  );
}

export async function load(
  url: Parameters<LoadHook>[0],
  context: Parameters<LoadHook>[1],
  defaultLoad: Parameters<LoadHook>[2],
): Promise<Awaited<ReturnType<LoadHook>>> {
  if (jsxRegex.test(url) || tsxRegex.test(url)) {
    const { compileJsx } = await import('./compiler.js');

    return {
      format: 'module',
      source: compileJsx(await readFile(new URL(url), 'utf-8')),
      shortCircuit: true,
    };
  }

  return (defaultLoad as (...args: unknown[]) => ReturnType<typeof defaultLoad>)(
    url,
    context,
    defaultLoad,
  );
}
