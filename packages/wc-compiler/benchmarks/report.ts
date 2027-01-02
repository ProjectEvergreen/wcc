import assert from 'node:assert/strict';

const metrics = ['js', 'html', 'gzip'] as const;
export const consumers = {
  renderToString: './consumers/render-to-string.ts',
  renderFromHTML: './consumers/render-from-html.ts',
  renderFromSource: './consumers/render-from-source.ts',
};
const LARGE_BUNDLE_INCREASE_PERCENT = 1;
const LARGE_OUTPUT_INCREASE_BYTES = 100;

export type Sizes = Record<(typeof metrics)[number], number>;
export type BundleSizes = Record<string, { initial: number; total: number } | null>;
type Bundle = { before?: BundleSizes; after: BundleSizes };
// A standalone run omits before. A failed baseline render sets it to null.
type Row = { name: string; before?: Sizes | null; after: Sizes };

function total(sizes: Sizes[]) {
  const sum = { js: 0, gzip: 0, html: 0 };

  for (const size of sizes) {
    for (const key of metrics) sum[key] += size[key];
  }

  return sum;
}

function cell(after: number, before: number | null | undefined, kind: 'bundle' | 'output') {
  const bytes = `${after.toLocaleString('en-US')} B`;

  if (before === null) return `N/A → ${bytes}`;
  if (before === undefined) return bytes;
  if (before === after) return `⚪ ${bytes}`;

  const diff = after - before;
  const change = before ? (100 * diff) / before : undefined;
  const largeIncrease =
    kind === 'bundle'
      ? change === undefined || change >= LARGE_BUNDLE_INCREASE_PERCENT
      : diff >= LARGE_OUTPUT_INCREASE_BYTES;
  const indicator = diff < 0 ? '🟢' : largeIncrease ? '🔴' : '🟡';
  const sign = diff > 0 ? '+' : '';
  let percent = '';
  if (change !== undefined) {
    const rounded = change.toFixed(2);
    // Avoid displaying a yellow increase just below the threshold as +1.00%.
    const roundsUp =
      kind === 'bundle' && !largeIncrease && Number(rounded) === LARGE_BUNDLE_INCREASE_PERCENT;
    percent = roundsUp ? ` (<${LARGE_BUNDLE_INCREASE_PERCENT}%)` : ` (${sign}${rounded}%)`;
  }

  return `${before.toLocaleString('en-US')} → ${bytes}<br>${indicator} ${sign}${diff.toLocaleString('en-US')} B${percent}`;
}

function table(rows: Row[]) {
  return [
    '| Fixture | JavaScript | HTML | Gzip |',
    '| :--- | ---: | ---: | ---: |',
    ...rows.map(({ name, before, after }) => {
      const cells = metrics.map((key) =>
        cell(after[key], before === null ? null : before?.[key], 'output'),
      );
      return `| ${name} | ${cells.join(' | ')} |`;
    }),
  ].join('\n');
}

export function formatReport({ bundle, rows }: { bundle: Bundle; rows: Row[] }) {
  assert(rows.length, 'No benchmark fixtures found');
  const { before, after } = bundle;
  const comparison = before !== undefined;
  const available = rows.filter((row) => row.before !== null);
  const unavailable = rows.filter((row) => row.before === null);
  const changed: Row[] = [];
  const unchanged: Row[] = [];

  for (const row of available) {
    if (metrics.some((key) => row.before?.[key] !== row.after[key])) changed.push(row);
    else unchanged.push(row);
  }

  let bundleIncreased = false;
  const sections = [
    '### WCC Compiler Stats',
    '#### Compiler bundle',
    [
      '| Entry | Initial | Total |',
      '| :--- | ---: | ---: |',
      ...Object.entries(after).map(([entry, current]) => {
        const base = before?.[entry];
        assert(current, `Missing current bundle measurements for ${entry}`);
        if (base && (current.initial > base.initial || current.total > base.total)) {
          bundleIncreased = true;
        }
        const initial = cell(current.initial, base === null ? null : base?.initial, 'bundle');
        const total = cell(current.total, base === null ? null : base?.total, 'bundle');
        return `| \`${entry}\` | ${initial} | ${total} |`;
      }),
    ].join('\n'),
    'Each entry is bundled separately. Initial includes static imports. Total also includes lazy-loaded chunks.',
  ];

  if (bundleIncreased) {
    sections.push(
      '> New compiler logic can increase bundle size. Check whether the extra bytes are proportional to the change. ' +
        'If **Initial** grows sharply while **Total** barely changes, check for dependencies that now load eagerly.',
    );
  }

  sections.push('#### Generated output');

  if (available.length) {
    if (comparison) {
      const label = available.length === 1 ? 'fixture' : 'fixtures';
      const qualifier = unavailable.length ? 'comparable ' : '';
      sections.push(`${changed.length} of ${available.length} ${qualifier}${label} changed size.`);
    }

    const totals = {
      name: '**Total**',
      before: comparison ? total(available.map((row) => row.before!)) : undefined,
      after: total(available.map((row) => row.after)),
    };

    sections.push(table([...changed, totals]));
  }

  if (unavailable.length) {
    sections.push(
      '🆕 **Baseline unavailable** - the base compiler could not render these fixtures. ' +
        'Their current sizes are excluded from comparison totals.',
      table(unavailable),
    );
  }

  if (unchanged.length) {
    const sizes = unchanged.map(({ name, after }) => ({ name, after }));
    sections.push(
      `<details><summary>⚪ Unchanged sizes (${unchanged.length})</summary>\n\n${table(sizes)}\n\n</details>`,
    );
  }

  if (comparison) {
    sections.push(
      '⚪ Unchanged · 🟢 Decrease · Size increases are informational.',
      [
        `- **Compiler bundle** · 🟡 Increase under ${LARGE_BUNDLE_INCREASE_PERCENT}% · 🔴 ${LARGE_BUNDLE_INCREASE_PERCENT}% or more`,
        `- **Generated output** · 🟡 +1–${LARGE_OUTPUT_INCREASE_BYTES - 1} B · 🔴 +${LARGE_OUTPUT_INCREASE_BYTES} B or more`,
      ].join('\n'),
    );
  }

  sections.push('Gzip is calculated per JavaScript module.');

  return sections.join('\n\n') + '\n';
}

function validateBytes(bytes: number) {
  assert(Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= 1_000_000_000);
}

// The comment workflow runs with write access. Only render validated data from
// the PR artifact, never its Markdown or generated code.
export function parseComparison(json: string) {
  const { pr, baseSha, bundle, rows } = JSON.parse(json);

  assert(Number.isSafeInteger(pr) && pr > 0);
  assert(typeof baseSha === 'string' && /^[a-f0-9]{40}$/.test(baseSha));
  assert(Array.isArray(rows) && rows.length > 0 && rows.length <= 100);

  for (const sizes of [bundle?.before, bundle?.after]) {
    assert(
      sizes && typeof sizes === 'object' && !Array.isArray(sizes),
      'Missing compiler bundle measurements',
    );
  }
  // Require every consumer on the default branch while allowing PRs to add APIs.
  for (const entry of Object.keys(consumers)) {
    assert(Object.hasOwn(bundle.after, entry), `Missing bundle entry for ${entry}`);
  }

  const entries = Object.keys(bundle.after);
  assert(entries.length > 0 && entries.length <= 100);
  assert(Object.keys(bundle.before).length === entries.length);

  for (const entry of entries) {
    assert(/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(entry));
    assert(Object.hasOwn(bundle.before, entry));
    const before = bundle.before[entry];
    const after = bundle.after[entry];

    for (const size of before === null ? [after] : [before, after]) {
      assert(size, `Missing bundle measurements for ${entry}`);
      validateBytes(size.initial);
      validateBytes(size.total);
      assert(size.initial <= size.total);
    }
  }

  for (const { name, before, after } of rows) {
    assert(typeof name === 'string' && /^[a-z0-9-]{1,64}\.[jt]sx?$/.test(name));
    for (const size of before === null ? [after] : [before, after]) {
      assert(size && typeof size === 'object');
      for (const key of metrics) validateBytes(size[key]);
    }
  }

  return { pr, baseSha, bundle: bundle as Bundle, rows: rows as Row[] };
}
