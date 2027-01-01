// TODO: Once the minimum Node version is 22.18.0, replace this launcher with
// direct node --test commands and quoted spec globs in the package.json scripts.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const fullSuite = process.argv.includes('--jsx');
const casesDirectory = join('test', 'cases');

// Node 18 and 20 need explicit paths. Default discovery also runs fixture modules.
function findSpecs(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const { name } = entry;
    const file = join(directory, name);

    if (entry.isDirectory()) {
      if (name === 'node_modules') return [];
      if (!fullSuite && directory === casesDirectory && /^(jsx|ts|custom-extension$)/.test(name)) {
        return [];
      }

      return findSpecs(file);
    }

    return entry.isFile() && name.endsWith('.spec.js') ? [file] : [];
  });
}

const specs = findSpecs('test');
if (!specs.length) {
  throw new Error('No compiler specs found');
}

const args = ['--test'];
if (fullSuite) args.push('--experimental-strip-types', '--import', './test-register.ts');
if (process.argv.includes('--watch')) args.push('--watch');

const runner = spawn(process.execPath, [...args, ...specs], { stdio: 'inherit' });

// Let the watcher finish before c8 collects coverage on shutdown.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => runner.kill(signal));
}

runner.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
