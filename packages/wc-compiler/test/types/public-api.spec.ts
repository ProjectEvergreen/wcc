import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

describe('Published TypeScript declarations', function () {
  it('should support public declarations and JSX augmentation for strict consumers', function () {
    // Compile a virtual consumer beside the tests so package self-resolution
    // exercises the same exports and declaration files as an installed package.
    // TypeScript uses forward slashes for filenames on Windows too.
    const filename = fileURLToPath(new URL('./consumer.mts', import.meta.url)).replaceAll(
      '\\',
      '/',
    );
    const source = `
      import { renderToString, renderFromHTML, renderFromSource } from 'wc-compiler';
      import { getParse } from 'wc-compiler/dom-shim';
      import { compileJsx, compileJsxToAst } from 'wc-compiler/jsx';
      import { effect } from 'wc-compiler/effect';
      import 'wc-compiler/register';
      import 'wc-compiler/jsx-runtime';
      import type { Metadata, renderToString as RenderToString, renderFromHTML as RenderFromHTML } from 'wc-compiler';
      import type { RenderFromSourceOptions, renderFromSource as RenderFromSource } from 'wc-compiler';

      // @ts-expect-error - parser selection is internal to WCC
      import { getParser } from 'wc-compiler/jsx';
      // @ts-expect-error - use wc-compiler/register to install the internal JSX loader
      import * as loader from 'wc-compiler/jsx-loader';
      // @ts-expect-error - SSR implementation types are not public API
      import type { SsrNode } from 'wc-compiler/dom-shim';
      // @ts-expect-error - SSR implementation types are not public API
      import type { SsrParent } from 'wc-compiler/dom-shim';
      // @ts-expect-error - SSR implementation types are not public API
      import type { SsrElement } from 'wc-compiler/dom-shim';
      // @ts-expect-error - SSR implementation types are not public API
      import type { CustomElementConstructor } from 'wc-compiler/dom-shim';
      // @ts-expect-error - implementation result interfaces are not public API
      import type { RenderResult } from 'wc-compiler';
      // @ts-expect-error - implementation result interfaces are not public API
      import type { HtmlRenderResult } from 'wc-compiler';

      const render: RenderToString = renderToString;
      const fromHtml: RenderFromHTML = renderFromHTML;
      const result = await render(new URL('file:///component.js'));
      const metadata: Metadata = result.metadata;
      const hint: string | undefined = metadata['wcc-footer'].hydrate;
      const htmlResult = await fromHtml('<wcc-footer hydrate="lazy"></wcc-footer>', [new URL('file:///footer.js')]);
      const htmlHint: string | undefined = htmlResult.metadata['wcc-footer'].hydrate;
      await fromHtml('<div></div>');
      await fromHtml('<div></div>', undefined);
      const fromSource: RenderFromSource = renderFromSource;
      let compiledSource: string | undefined;
      const options: RenderFromSourceOptions = {
        extension: 'tsx', baseURL: new URL('file:///components/'), wrappingEntryTag: false, props: { name: 'World' },
        importMap: { 'wc-compiler/effect': 'https://example.com/worker.js' },
        onCompile(code) { compiledSource = code; },
      };
      const rendered = await fromSource('export default class Greeting extends HTMLElement {}', options);
      const output: string | undefined = rendered.html;
      const graph: Metadata = rendered.metadata;
      const compiled: string = rendered.metadata['wcc-greeting'].source;
      await fromSource('');
      // @ts-expect-error - only JavaScript, TypeScript, JSX and TSX are supported
      await fromSource('', { extension: 'html' });
      // @ts-expect-error - importMap maps specifiers directly to URL strings
      await fromSource('', { importMap: { imports: {} } });
      getParse('<div></div>');
      const tree = compileJsxToAst('export const count: number = 0;');
      const javascript: string = compileJsx('export const count: number = 0;');
      const statement = tree.body[0];
      if (statement?.type === 'ExpressionStatement' && statement.expression.type === 'JSXElement') {
        const opening: 'JSXOpeningElement' = statement.expression.openingElement.type;
      }
      effect(() => {});

      const button: JSX.IntrinsicElements['button'] = { popover: 'auto', tabindex: -1 };
      const svg: JSX.IntrinsicElements['svg'] = { viewBox: '0 0 10 10' };
      declare global {
        namespace JSX {
          interface IntrinsicElements { 'wcc-example': { count?: number }; }
        }
      }
      const custom: JSX.IntrinsicElements['wcc-example'] = { count: 1 };
    `;
    const options = {
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      module: ts.ModuleKind.NodeNext,
      target: ts.ScriptTarget.ESNext,
      types: ['node'],
      lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
    } satisfies ts.CompilerOptions;
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, ...args) =>
      name === filename
        ? ts.createSourceFile(name, source, options.target)
        : getSourceFile(name, ...args);

    const program = ts.createProgram([filename], options, host);
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));

    assert.deepEqual(diagnostics, []);
  });
});
