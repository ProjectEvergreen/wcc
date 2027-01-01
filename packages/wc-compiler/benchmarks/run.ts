import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { measureBundles } from './bundle.ts';
import { formatReport, type Sizes } from './report.ts';

const {
  values: { base },
} = parseArgs({ options: { base: { type: 'string' } } });
const current = import.meta.dirname;
const output = join(current, 'results');
const baseSha =
  base === undefined
    ? undefined
    : execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`], {
        encoding: 'utf8',
      }).trim();

function buildBase(sha: string, cwd: string) {
  // Archive the whole workspace so the baseline has its own lockfile and patches.
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const archive = join(cwd, 'base.tar');

  execFileSync('git', ['archive', '--format=tar', '--output', archive, sha], { cwd: root });

  execFileSync('tar', ['-xf', archive], { cwd });

  const options = {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, HUSKY: '0' },
    shell: process.platform === 'win32',
  } as const;
  execFileSync('pnpm', ['--filter', 'wc-compiler...', 'install', '--frozen-lockfile'], options);

  const compiler = join(cwd, 'packages/wc-compiler');
  execFileSync('pnpm', ['run', 'build'], { ...options, cwd: compiler });

  // Keep the inputs identical while resolving imports in generated code
  // (e.g. wc-compiler/effect) against the correct package for each revision.
  const baseline = mkdtempSync(join(compiler, 'benchmarks-'));
  cpSync(current, baseline, { recursive: true, filter: (source) => source !== output });

  return baseline;
}

function measure(directory: string, revision: 'base' | 'current', name: string): Sizes | null {
  // Each render needs a clean module cache and custom element registry.
  const result = execFileSync(
    process.execPath,
    [
      join(directory, 'measure.ts'),
      join(directory, 'fixtures', name),
      join(output, revision, name),
      revision,
    ],
    { cwd: join(directory, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );

  return JSON.parse(result);
}

const temporary = baseSha && mkdtempSync(join(tmpdir(), 'wcc-stats-'));

try {
  const baseline = temporary && baseSha ? buildBase(baseSha, temporary) : undefined;
  const names = readdirSync(join(current, 'fixtures'))
    .filter((name) => /\.[jt]sx?$/.test(name))
    .sort();

  rmSync(output, { recursive: true, force: true });

  const bundle = {
    before: baseline ? await measureBundles(baseline) : undefined,
    after: await measureBundles(current),
  };
  const rows = names.map((name) => {
    const after = measure(current, 'current', name);
    if (!after) throw new Error(`Missing current measurements for ${name}`);

    const before = baseline ? measure(baseline, 'base', name) : undefined;
    return { name, before, after };
  });
  const report = { baseSha, pr: Number(process.env.PR_NUMBER) || undefined, bundle, rows };
  const markdown = formatReport(report);

  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(output, 'report.md'), markdown);

  console.log(markdown);
} finally {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
}
