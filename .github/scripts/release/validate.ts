import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import semver from 'semver';

const manifest = 'packages/wc-compiler/package.json';

export function releaseTag(version: string) {
  const parsed = semver.parse(version);
  assert(parsed && parsed.version === version, `Unsupported release version: ${version}`);
  if (parsed.prerelease.length === 0) return 'latest';
  assert(
    /^alpha\.\d+$/.test(parsed.prerelease.join('.')),
    `Unsupported release version: ${version}`,
  );
  return 'alpha';
}

function checkManifest(original: string, current: string) {
  const { version: previous } = JSON.parse(original);
  const pkg = JSON.parse(current);
  const { version } = pkg;
  const tag = releaseTag(version);
  assert(semver.gt(version, previous), `Expected a newer version than ${previous}`);
  const expected = original.replace(`"version": "${previous}"`, `"version": "${version}"`);
  assert.equal(current, expected, 'Only the compiler version may change');
  assert.equal(pkg.name, 'wc-compiler');
  assert(!pkg.private && pkg.publishConfig?.access === 'public', 'Expected public wc-compiler');
  assert.equal(pkg.repository.url, 'git+https://github.com/ProjectEvergreen/wcc.git');
  assert.equal(pkg.repository.directory, 'packages/wc-compiler');
  return { previous, version, tag };
}

if (import.meta.main) {
  const base = process.argv[2];
  assert(base, 'Expected a base revision');
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
  assert.equal(
    git('diff', '--name-only', '-z', base, '--'),
    manifest + '\0',
    'Unexpected release files',
  );
  assert.equal(git('diff', '--summary', base, '--'), '', 'Unexpected file or mode change');
  for (const file of ['package.json', 'docs/package.json']) {
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).private, true, `Expected private ${file}`);
  }

  const release = checkManifest(git('show', `${base}:${manifest}`), readFileSync(manifest, 'utf8'));
  console.log(`wc-compiler: ${release.previous} → ${release.version} (${release.tag})`);
  if (process.env.GITHUB_OUTPUT) {
    for (const [key, value] of Object.entries(release)) {
      appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
    }
  }
}
