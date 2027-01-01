import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { execFileSync } from 'node:child_process';
import * as nodeModule from 'node:module';
import { fileURLToPath } from 'node:url';

const jsx = ['sucrase', 'astring', '@projectevergreen/acorn-jsx-esm'];
const deferred = [...jsx, 'signal-polyfill'];

// Each case needs a fresh module cache and an uninitialized Signal global.
function inspect(fixture) {
  const script = fileURLToPath(new URL('./inspect.ts', import.meta.url));
  const { imports, signal } = JSON.parse(
    execFileSync(process.execPath, ['--experimental-strip-types', script, fixture], {
      encoding: 'utf8',
    }),
  );
  const loaded = deferred.filter((name) =>
    imports.some((specifier) => specifier === name || specifier.startsWith(`${name}/`)),
  );

  return { loaded, signal };
}

// Bundle stats measure initial and total bytes. They can stay unchanged if, for
// example, rendering TypeScript starts loading a lazy JSX chunk. Check which
// dependencies each input actually requests and when WCC installs Signal.
//
// TODO: Once the minimum Node version is 22.18.0, remove the registerHooks skip,
// the nodeModule import, and --experimental-strip-types from inspect().
describe('On-demand compiler dependencies', { skip: !nodeModule.registerHooks }, function () {
  it('renders JavaScript without loading any transforms or signals', function () {
    const { loaded, signal } = inspect('./fixtures/greeting.js');

    assert.deepEqual(loaded, []);
    assert.equal(signal, false);
  });

  it('loads only the TypeScript transform for TypeScript', function () {
    const { loaded, signal } = inspect('./fixtures/footer.ts');

    assert.deepEqual(loaded, ['sucrase']);
    assert.equal(signal, false);
  });

  it('compiles JSX through the public export without installing signals', function () {
    const { loaded, signal } = inspect('wc-compiler/jsx');

    assert.deepEqual(loaded.sort(), [...jsx].sort());
    assert.equal(signal, false);
  });

  for (const [format, fixture] of Object.entries({ JSX: 'header.jsx', TSX: 'counter.tsx' })) {
    it(`loads JSX transforms and installs signals when rendering ${format}`, function () {
      const { loaded, signal } = inspect(`./fixtures/${fixture}`);

      assert.deepEqual(loaded.sort(), [...deferred].sort());
      assert.equal(signal, true);
    });
  }
});
