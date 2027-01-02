import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import timers from 'node:timers/promises';
import semver from 'semver';
import { releaseTag } from './validate.ts';

type Metadata = {
  'dist-tags': { latest: string; alpha?: string };
  versions: Record<string, { version: string; dist: { integrity: string } }>;
};

function checkRegistry(metadata: Metadata, version: string, integrity?: string) {
  const tag = releaseTag(version);
  const tags = metadata['dist-tags'];
  const current = tags[tag];
  assert(tags.latest, 'Missing wc-compiler@latest');
  if (tag === 'alpha') {
    assert(semver.gt(version, tags.latest), `wc-compiler@latest is already ${tags.latest}`);
  }
  if (current) {
    assert(!semver.gt(current, version), `Refusing to move ${tag} back from ${current}`);
  }

  const published = metadata.versions[version];
  if (!published) return current === version ? 'inconsistent' : 'missing';
  assert.equal(published.version, version);
  if (integrity) {
    assert.equal(
      published.dist.integrity,
      integrity,
      `Unexpected tarball for wc-compiler@${version}`,
    );
  }
  return current === version ? 'verified' : 'inconsistent';
}

async function readRegistry(timeout: number): Promise<Metadata | undefined> {
  const signal = AbortSignal.timeout(timeout);
  try {
    const response = await fetch('https://registry.npmjs.org/wc-compiler', {
      headers: { Accept: 'application/vnd.npm.install-v1+json' },
      signal,
    });
    if ([404, 408, 429].includes(response.status) || response.status >= 500) return;
    assert(response.ok, `npm returned ${response.status}`);
    return await response.json();
  } catch (error) {
    if (signal.aborted || error instanceof TypeError) return;
    throw error;
  }
}

// npm may accept the upload well before the new version and dist-tag become visible.
async function verifyPublished(version: string, integrity?: string) {
  const deadline = Date.now() + 20 * 60_000;
  let inconsistent = false;
  while (Date.now() < deadline) {
    const metadata = await readRegistry(Math.min(15_000, deadline - Date.now()));
    const state = metadata && checkRegistry(metadata, version, integrity);
    if (state === 'verified') {
      console.log(`Verified wc-compiler@${version} and its npm dist-tag`);
      return;
    }
    if (state === 'inconsistent') inconsistent = true;
    console.log(`Waiting for wc-compiler@${version} (${state ?? 'registry unavailable'})`);
    await timers.setTimeout(Math.min(30_000, deadline - Date.now()));
  }
  const message = `Check wc-compiler@${version} from the release commit with node .github/scripts/release/registry.ts after`;
  assert(!inconsistent, `Version and npm dist-tag disagree. ${message}`);
  console.warn(`::warning::npm verification timed out after 20 minutes. ${message}`);
}

if (import.meta.main) {
  const [, , mode, tarball] = process.argv;
  const { version } = JSON.parse(readFileSync('packages/wc-compiler/package.json', 'utf8'));
  const integrity =
    tarball && 'sha512-' + createHash('sha512').update(readFileSync(tarball)).digest('base64');

  if (mode === 'before') {
    assert(integrity, 'Expected the release tarball');
    const metadata = await readRegistry(15_000);
    assert(metadata, 'Cannot verify the current npm release. Retry before publishing.');
    const state = checkRegistry(metadata, version, integrity);
    assert(
      state !== 'inconsistent',
      `Check wc-compiler@${version} and its dist-tag before retrying`,
    );
    console.log(`wc-compiler@${version}: ${state}`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `publish=${state === 'missing'}\n`);
    }
  } else {
    assert.equal(mode, 'after');
    await verifyPublished(version, integrity);
  }
}
