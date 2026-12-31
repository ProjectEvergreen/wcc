/*
 * Use Case
 * Run WCC against a custom element that imports already-compiled JavaScript.
 *
 * User Result
 * Should parse the dependency without passing it through Sucrase.
 *
 * User Workspace
 * src/
 *   contentful-error.js
 *   index.js
 */
import { expect } from 'chai';
import { readFile } from 'node:fs/promises';
import { renderToString } from 'wc-compiler';

// https://github.com/ProjectEvergreen/wcc/issues/284
describe('Run WCC For ', function () {
  const LABEL = 'Custom Element with a JavaScript dependency';

  describe(LABEL, function () {
    it('should not transform compiled JavaScript dependencies', async function () {
      const entry = new URL('./src/index.js', import.meta.url);
      const { html, metadata } = await renderToString(entry);

      expect(html).to.contain('Compiled JavaScript parsed successfully');
      expect(metadata['wcc-compiled-javascript'].source).to.equal(await readFile(entry, 'utf8'));
    });
  });
});
