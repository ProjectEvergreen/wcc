import { readFileSync } from 'node:fs';
import { createRequire, type LoadHookSync, type ResolveHookSync } from 'node:module';

const require = createRequire(import.meta.url);
const jsxRegex = /\.[jt]sx$/;

export const resolve: ResolveHookSync = (specifier, context, nextResolve) => {
  if (jsxRegex.test(specifier)) {
    return {
      url: new URL(specifier, context.parentURL).href,
      shortCircuit: true,
    };
  }

  return nextResolve(specifier, context);
};

export const load: LoadHookSync = (url, context, nextLoad) => {
  if (url.startsWith('file:') && jsxRegex.test(url)) {
    // WCC loads transforms on demand. A static import would load the JSX compiler
    // whenever an app preloads wc-compiler/register, even for plain JavaScript.
    // This hook can't await import(), so we use require() only for JSX/TSX.
    // The compiler and its dependencies must therefore avoid top-level await.
    // https://nodejs.org/api/modules.html#loading-ecmascript-modules-using-require
    //
    // If an app also imports wc-compiler/jsx, require() can race with Node
    // linking that same module. See https://github.com/nodejs/node/issues/62432
    const { compileJsx } = require('./compiler.js') as typeof import('./compiler.js');

    return {
      format: 'module',
      source: compileJsx(readFileSync(new URL(url), 'utf-8')),
      shortCircuit: true,
    };
  }

  return nextLoad(url, context);
};
