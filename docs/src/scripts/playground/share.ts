import type { PlaygroundFile } from './repl.ts';

type Snapshot = Pick<PlaygroundFile, 'filename' | 'source'>;

export const languages = {
  js: 'JavaScript',
  ts: 'TypeScript',
  jsx: 'JSX',
  tsx: 'TSX',
} satisfies Record<PlaygroundFile['extension'], string>;

export function getExtension(name: string) {
  const dot = name.lastIndexOf('.');
  const suffix = name.slice(dot + 1);

  if (dot < 1 || /[/\\]/.test(name) || !Object.hasOwn(languages, suffix)) return;

  return suffix as keyof typeof languages;
}

const prefix = '#v1=';
const maxFragmentLength = 16 * 1024;
const maxSnapshotBytes = 64 * 1024;
const fragmentTooLong = `The URL fragment exceeds the ${maxFragmentLength.toLocaleString('en-US')}-character limit.`;
const snapshotTooLarge = `The uncompressed snapshot exceeds the ${maxSnapshotBytes / 1024} KiB limit.`;

export class ShareLimitError extends RangeError {}

export async function createShareLink({ filename, source }: Snapshot) {
  const snapshot = new Blob([JSON.stringify({ filename, source })]);
  if (snapshot.size > maxSnapshotBytes) throw new ShareLimitError(snapshotTooLarge);

  const compressed = snapshot.stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  // Unpadded base64 uses four characters for every three bytes.
  if (prefix.length + Math.ceil((bytes.length * 4) / 3) > maxFragmentLength) {
    throw new ShareLimitError(fragmentTooLong);
  }

  const payload = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const url = new URL(location.pathname, location.origin);

  url.hash = prefix + payload;

  return url.href;
}

export async function readShareLink(hash: string): Promise<Snapshot> {
  if (hash.length > maxFragmentLength) throw new ShareLimitError(fragmentTooLong);
  if (!hash.startsWith(prefix)) throw new Error('Invalid or unsupported playground link');

  const payload = hash.slice(prefix.length);
  if (!/^[\w-]+$/.test(payload)) throw new Error('Invalid playground link');

  const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();

  // Enforce the limit while reading, before buffering the entire decompressed snapshot.
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxSnapshotBytes) {
      await reader.cancel();
      throw new ShareLimitError(snapshotTooLarge);
    }
    chunks.push(value);
  }

  const { filename, source } = JSON.parse(await new Blob(chunks).text());

  if (
    typeof filename !== 'string' ||
    filename !== filename.trim() ||
    !getExtension(filename) ||
    typeof source !== 'string'
  ) {
    throw new Error('Invalid playground file');
  }

  return { filename, source };
}
