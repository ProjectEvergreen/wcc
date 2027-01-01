import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { transform } from 'sucrase';
import {
  jsxOptions,
  typescriptOptions,
} from '../../../../packages/wc-compiler/src/sucrase-options.ts';
import type { PlaygroundFile } from './repl.ts';

function sourcePosition(
  error: SyntaxError & { loc: unknown },
  file: PlaygroundFile,
  javascript?: string,
) {
  const { line, column } = error.loc as { line: number; column: number };
  if (!Number.isInteger(line) || !Number.isInteger(column)) return;

  // Sucrase reports one-based source columns. Acorn also supplies raisedAt
  // and reports zero-based columns in the code it parsed.
  if (!('raisedAt' in error)) return { lineNumber: line, column };
  if (file.extension === 'js') return { lineNumber: line, column: column + 1 };

  const jsx = file.extension === 'jsx' || file.extension === 'tsx';
  // Once JSX has been emitted, its generated helpers have no source mapping.
  if (jsx && javascript !== undefined) return;

  // Recreate the Sucrase pass used by compileSource or WCC's JSX parser.
  // Only pay for a source map when Acorn rejects the transformed input.
  const { sourceMap } = transform(file.source, {
    ...(jsx ? jsxOptions : typescriptOptions),
    filePath: file.filename,
    sourceMapOptions: { compiledFilename: 'output.js' },
  });
  if (!sourceMap) return;

  const map = new TraceMap({ ...sourceMap, version: 3 });
  const original = originalPositionFor(map, { line, column });
  if (original.line !== null) {
    return { lineNumber: original.line, column: original.column + 1 };
  }
}

export function getDiagnostic(error: unknown, file: PlaygroundFile, javascript?: string) {
  const message = error instanceof Error ? error.message || error.name : String(error);
  if (error instanceof SyntaxError && 'loc' in error) {
    try {
      const position = sourcePosition(error, file, javascript);
      return { error: message.replace(/ \(\d+:\d+\)$/, ''), position };
    } catch {
      // A failed mapping should never obscure the original error.
      return { error: message };
    }
  }
  return { error: message, javascript };
}
