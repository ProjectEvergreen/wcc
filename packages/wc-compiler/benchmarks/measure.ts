import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import 'wc-compiler/register';
import * as compiler from 'wc-compiler';
import type { RenderFromSourceOptions } from 'wc-compiler';

const [fixture, output, revision, api] = process.argv.slice(2);

async function renderFixture() {
  try {
    const url = pathToFileURL(fixture);
    const result =
      api === 'renderFromSource'
        ? await compiler.renderFromSource(readFileSync(fixture, 'utf8'), {
            extension: parse(fixture).ext.slice(1) as RenderFromSourceOptions['extension'],
            baseURL: url,
          })
        : await compiler.renderToString(url);

    if (result.html === undefined || !Object.keys(result.metadata).length) {
      throw new Error('Missing compiler output');
    }

    return { html: result.html, metadata: result.metadata };
  } catch (error) {
    // A new feature may be unavailable in the older compiler.
    if (revision !== 'base') throw error;

    console.warn(`Baseline could not render ${fixture}:`, error);
    return null;
  }
}

async function measure() {
  const result = await renderFixture();
  if (!result) return null;

  const { html, metadata } = result;
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'rendered.html'), html);

  // A single module can register more than one element.
  const modules = new Map(
    Object.values(metadata).map(({ moduleURL, source }) => [moduleURL.href, source]),
  );
  let js = 0;
  let gzip = 0;
  let index = 0;

  for (const [url, source] of modules) {
    // In-memory entries have a data URL. Use the fixture name for their artifact.
    const { name } = parse(url.startsWith('data:') ? fixture : fileURLToPath(url));

    writeFileSync(join(output, `${index++}-${name}.js`), source);

    js += Buffer.byteLength(source);
    gzip += gzipSync(source, { level: 9 }).length;
  }

  return { js, gzip, html: Buffer.byteLength(html) };
}

console.log(JSON.stringify(await measure()));
