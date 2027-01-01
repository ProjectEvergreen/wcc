import assert from 'node:assert/strict';

const metrics = ['js', 'html', 'gzip'] as const;
const entries = ['renderToString', 'renderFromHTML'] as const;
const LARGE_INCREASE_BYTES = 100;

export type Sizes = Record<(typeof metrics)[number], number>;
type BundleSizes = Record<(typeof entries)[number], { initial: number; total: number }>;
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

function cell(after: number, before?: number | null) {
  const bytes = `${after.toLocaleString('en-US')} B`;

  if (before === null) return `N/A → ${bytes}`;
  if (before === undefined) return bytes;
  if (before === after) return `⚪ ${bytes}`;

  const diff = after - before;
  const indicator = diff < 0 ? '🟢' : diff < LARGE_INCREASE_BYTES ? '🟡' : '🔴';
  const sign = diff > 0 ? '+' : '';
  const percent = before ? ` (${sign}${((100 * diff) / before).toFixed(2)}%)` : '';

  return `${before.toLocaleString('en-US')} → ${bytes}<br>${indicator} ${sign}${diff.toLocaleString('en-US')} B${percent}`;
}

function table(rows: Row[]) {
  return [
    '| Fixture | JavaScript | HTML | Gzip |',
    '| :--- | ---: | ---: | ---: |',
    ...rows.map(({ name, before, after }) => {
      const cells = metrics.map((key) => cell(after[key], before === null ? null : before?.[key]));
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

  const sections = [
    '### WCC Compiler Stats',
    '#### Compiler bundle',
    [
      '| Entry | Initial | Total |',
      '| :--- | ---: | ---: |',
      ...entries.map((entry) => {
        const initial = cell(after[entry].initial, before?.[entry].initial);
        const total = cell(after[entry].total, before?.[entry].total);
        return `| \`${entry}\` | ${initial} | ${total} |`;
      }),
    ].join('\n'),
    'Each entry is bundled separately. Initial includes static imports. Total also includes lazy-loaded chunks.',
    '#### Generated output',
  ];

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
      `⚪ Unchanged · 🟢 Decrease · 🟡 +1–${LARGE_INCREASE_BYTES - 1} B · 🔴 +${LARGE_INCREASE_BYTES} B or more`,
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

  assert(bundle?.before && bundle.after, 'Missing compiler bundle measurements');
  for (const entry of entries) {
    for (const size of [bundle.before[entry], bundle.after[entry]]) {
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
