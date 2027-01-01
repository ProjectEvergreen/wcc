import assert from 'node:assert/strict';
import { build } from 'rolldown';

// Build each consumer separately so Rolldown can tree-shake the other renderer.
export async function measureBundles(directory: string) {
  return {
    renderToString: await measureBundle(directory, './consumers/render-to-string.ts'),
    renderFromHTML: await measureBundle(directory, './consumers/render-from-html.ts'),
  };
}

async function measureBundle(directory: string, input: string) {
  // Each copy of the consumer resolves wc-compiler from its own revision.
  const { output } = await build({
    cwd: directory,
    input,
    platform: 'node',
    transform: { target: 'node24' },
    output: { format: 'esm', codeSplitting: true, minify: true },
    write: false,
    onLog(level, log, handler) {
      // A missing dependency would otherwise look like a size reduction.
      handler(log.code === 'UNRESOLVED_IMPORT' ? 'error' : level, log);
    },
  });

  const chunks = output.filter((item) => item.type === 'chunk');
  const entry = chunks.find((chunk) => chunk.isEntry);
  assert(entry, `Missing compiler bundle entry for ${input}`);

  // Follow static imports only, counting shared chunks once and skipping Node built-ins.
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const loaded = new Set<string>();

  function initialBytes(name: string): number {
    const chunk = byName.get(name);
    if (!chunk || loaded.has(name)) return 0;
    loaded.add(name);

    let bytes = Buffer.byteLength(chunk.code);
    for (const dependency of chunk.imports) bytes += initialBytes(dependency);
    return bytes;
  }

  return {
    initial: initialBytes(entry.fileName),
    total: chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0),
  };
}
