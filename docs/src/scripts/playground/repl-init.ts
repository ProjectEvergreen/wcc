import * as monaco from 'monaco-editor';
import { prettify } from 'htmlfy';
import {
  createShareLink,
  getExtension,
  languages,
  readShareLink,
  ShareLimitError,
} from './share.ts';
import { declarations } from './declarations.ts';
import { createPreview } from './preview.ts';
import { dependencies } from './dependencies.ts';
import type { Output, PlaygroundFile, Result } from './repl.ts';
// TODO: https://github.com/brijeshb42/monaco-themes/issues/65
import nightOwlThemeSource from '../../../node_modules/monaco-themes/themes/Night Owl.json?type=text';

const inputContainer = document.getElementById('input-content') as HTMLDivElement;
const outputContainer = document.getElementById('output-content') as HTMLDivElement;
const outputEditorContainer = document.getElementById('output-editor')!;
const status = document.getElementById('playground-status')!;
const filename = document.getElementById('file-name')!;
const languageLabel = document.getElementById('file-language')!;
const rename = document.getElementById('rename-file') as HTMLButtonElement;
const workerUrl = new URL('./repl.ts', import.meta.url);

const starter = `
export default class Counter extends HTMLElement {
  count: number = 0;

  connectedCallback() {
    // Reuse the server-rendered shadow root.
    let root = this.shadowRoot;
    if (!root) {
      root = this.attachShadow({ mode: 'open' });
      root.innerHTML = \`
        <style>button { font-size: 1.25rem; }</style>
        <button>Clicks: \${this.count}</button>
      \`;
    }

    const button = root.querySelector('button');
    button?.addEventListener('click', () => {
      button.textContent = \`Clicks: \${++this.count}\`;
    });
  }
}

customElements.define('wcc-counter', Counter);
`;

const commonSettings = {
  fontFamily: 'Geist-Mono',
  fontSize: 16,
  lineHeight: 1.5,
  lineNumbersMinChars: 4,
  wordWrap: 'on' as const,
  padding: { top: 14, bottom: 14 },
  scrollBeyondLastLine: false,
  // Standalone Monaco uses the dotted setting for model-level bracket colors
  'bracketPairColorization.enabled': false,
  minimap: { enabled: false },
  colorDecorators: false, // Disables hex color swatches and picker
  automaticLayout: true,
  theme: 'night-owl',
};

function configureMonaco() {
  // Use static paths so Greenwood can discover and bundle each worker at build time.
  globalThis.MonacoEnvironment = {
    getWorkerUrl(_workerId, label) {
      switch (label) {
        case 'javascript':
        case 'typescript':
          return new URL(
            '../../../node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js',
            import.meta.url,
          ).href;
        case 'html':
          return new URL(
            '../../../node_modules/monaco-editor/esm/vs/language/html/html.worker.js',
            import.meta.url,
          ).href;
        case 'json':
          return new URL(
            '../../../node_modules/monaco-editor/esm/vs/language/json/json.worker.js',
            import.meta.url,
          ).href;
        case 'css':
          return new URL(
            '../../../node_modules/monaco-editor/esm/vs/language/css/css.worker.js',
            import.meta.url,
          ).href;
        default:
          return new URL(
            '../../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js',
            import.meta.url,
          ).href;
      }
    },
  };

  const nightOwl = JSON.parse(nightOwlThemeSource) as monaco.editor.IStandaloneThemeData;

  // Prism and Monaco maintain separate Night Owl palettes.
  // Recheck these mappings against prism-night-owl.css when upgrading prism-themes or monaco-themes.
  function themeRule(token: string, scope: string, fontStyle = '') {
    const foreground = nightOwl.rules.find((rule) => rule.token === scope)?.foreground;

    return { token, foreground, fontStyle };
  }

  monaco.editor.defineTheme('night-owl', {
    ...nightOwl,
    inherit: false,
    rules: [
      themeRule('comment', 'comment', 'italic'),
      // Prism uses teal for keywords. Night Owl's default `keyword` scope is purple.
      themeRule('keyword', 'keyword.control'),
      themeRule('delimiter', 'punctuation.accessor'),
      themeRule('type.identifier', 'entity.name.class'),
      themeRule('string', 'string'),
      themeRule('number', 'constant.numeric'),
      themeRule('string.key.json', 'entity.other.attribute-name'),
      themeRule('tag.html', 'entity.name.tag'),
      themeRule('attribute.name.html', 'entity.other.attribute-name', 'italic'),
      // Prism gives HTML attribute values the same gold as class names.
      themeRule('attribute.value.html', 'entity.name.class'),
      themeRule('tag.css', 'meta.selector', 'italic'),
      themeRule('attribute.name.css', 'support.type.property-name'),
      themeRule('attribute.value.number.css', 'constant.numeric'),
    ],
  });

  const { typescriptDefaults, javascriptDefaults, JsxEmit, ModuleKind, ModuleResolutionKind } =
    monaco.typescript;
  for (const defaults of [typescriptDefaults, javascriptDefaults]) {
    defaults.setCompilerOptions({
      ...defaults.getCompilerOptions(),
      module: ModuleKind.ESNext,
      moduleResolution: ModuleResolutionKind.NodeJs,
      jsx: JsxEmit.Preserve,
      jsxImportSource: 'wc-compiler',
      skipLibCheck: true,
    });
    defaults.setExtraLibs(declarations);
  }
}

// Monaco uses the URI's extension to distinguish JSX and TSX from JS and TS.
function createModel(name: string, source: string) {
  const suffix = getExtension(name)!;
  const mode = suffix.startsWith('ts') ? 'typescript' : 'javascript';
  const model = monaco.editor.createModel(source, mode, monaco.Uri.file(`/${name}`));

  filename.textContent = name;
  languageLabel.textContent = languages[suffix];
  rename.setAttribute('aria-label', `Rename ${name}`);

  return model;
}

function setupRename(inputEditor: monaco.editor.IStandaloneCodeEditor) {
  const form = document.getElementById('rename-form') as HTMLFormElement;
  const field = document.getElementById('file-input') as HTMLInputElement;
  const error = document.getElementById('rename-error')!;

  function clearError() {
    error.textContent = '';
    field.removeAttribute('aria-invalid');
  }

  function closeRename() {
    clearError();
    form.hidden = true;
    rename.hidden = false;
    rename.focus();
  }

  rename.disabled = false;
  rename.addEventListener('click', () => {
    rename.hidden = true;
    form.hidden = false;
    field.value = filename.textContent;
    field.focus();
    field.select();
  });
  field.addEventListener('input', clearError);
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeRename();
  });
  document.getElementById('cancel-rename')!.addEventListener('click', closeRename);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = field.value.trim();
    if (!getExtension(name)) {
      field.setAttribute('aria-invalid', 'true');
      error.textContent = 'Use .js, .ts, .jsx or .tsx and leave out folder names.';
      field.focus();
      return;
    }
    if (name !== filename.textContent) {
      // Model URIs are immutable. Carry the current draft and selection across renames.
      const view = inputEditor.saveViewState();
      const previous = inputEditor.getModel()!;
      inputEditor.setModel(createModel(name, previous.getValue()));
      previous.dispose();
      inputEditor.restoreViewState(view);
    }
    closeRename();
  });
}

function setupOutput(editor: monaco.editor.IStandaloneCodeEditor) {
  const tabs = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.editor-toolbar [role="tab"]'),
  );
  const copy = document.getElementById('copy-output') as HTMLButtonElement;
  const preview = document.getElementById('preview-tab') as HTMLButtonElement;
  const restart = document.getElementById('restart-preview') as HTMLButtonElement;
  const copyLabel = copy.querySelector('span')!;
  let frame: HTMLIFrameElement | undefined;
  let copyTimer: ReturnType<typeof setTimeout>;
  let active = tabs[0];
  let output: Partial<Output> = {};

  // Firefox can restore button state across reloads, including a new shared link.
  preview.disabled = true;

  function resetCopy() {
    clearTimeout(copyTimer);
    copy.removeAttribute('data-copy-feedback');
    copyLabel.textContent = 'Copy';
    copy.title = `Copy ${active.textContent.trim()}`;
  }

  copy.addEventListener('click', async () => {
    const tab = active;
    const current = output;
    let message: string;

    try {
      await navigator.clipboard.writeText(editor.getValue());
      message = 'Copied!';
    } catch {
      message = 'Copy failed';
    }

    if (tab !== active || current !== output) return;
    clearTimeout(copyTimer);

    copyLabel.textContent = message;
    copy.setAttribute('data-copy-feedback', '');
    copyTimer = setTimeout(resetCopy, 2000);
  });

  function stopPreview() {
    frame?.remove();
    frame = undefined;
    restart.disabled = true;
  }

  function startPreview() {
    stopPreview();
    const { html, javascript } = output;
    if (typeof html !== 'string' || typeof javascript !== 'string') return;

    frame = createPreview({ html, javascript }, dependencies);
    outputContainer.append(frame);
    restart.disabled = false;
  }

  restart.addEventListener('click', startPreview);

  function display() {
    const value = output[active.value as keyof Output];

    outputEditorContainer.hidden = value === undefined;
    // Formatting can change whitespace in the markup used for hydration.
    editor.setValue(active.value === 'html' && value ? prettify(value) : (value ?? ''));
    copy.disabled = !value;

    resetCopy();
  }

  function select(tab: HTMLButtonElement) {
    if (tab === active) return;

    if (active === preview) stopPreview();
    active.tabIndex = -1;
    active.setAttribute('aria-selected', 'false');
    active = tab;
    active.tabIndex = 0;
    active.setAttribute('aria-selected', 'true');
    outputContainer.setAttribute('aria-labelledby', active.id);
    copy.hidden = active === preview;
    restart.hidden = active !== preview;

    if (active === preview) {
      outputEditorContainer.hidden = true;
      startPreview();
      return;
    }

    const metadata = active.value === 'metadata';
    monaco.editor.setModelLanguage(editor.getModel()!, metadata ? 'json' : active.value);
    editor.updateOptions({
      ariaLabel: `${active.textContent.trim()} output`,
      // Keep each component's escaped source on one line in the metadata view.
      wordWrap: metadata ? 'off' : 'on',
    });

    display();
  }

  window.addEventListener('pagehide', () => {
    if (active === preview) select(tabs[0]);
  });

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      const enabled = tabs.filter((button) => !button.disabled);
      const index = enabled.indexOf(tab);
      let next: HTMLButtonElement;
      if (event.key === 'ArrowLeft') next = enabled.at(index - 1)!;
      else if (event.key === 'ArrowRight') next = enabled[(index + 1) % enabled.length];
      else if (event.key === 'Home') next = enabled[0];
      else if (event.key === 'End') next = enabled.at(-1)!;
      else return;

      event.preventDefault();
      // Moving focus past Preview must never execute a component.
      if (next !== preview) select(next);
      next.focus();
    });
  });

  function updateOutput(result?: Result) {
    if (!result) {
      // Leave text in place while typing, but stop running the previous component.
      stopPreview();
      output = {};
      copy.disabled = true;
      resetCopy();
      return;
    }
    output = 'error' in result ? { javascript: result.javascript } : result;
    if ('html' in output) preview.disabled = false;
    if (active === preview) startPreview();
    else display();
  }

  function resetOutput() {
    output = {};
    if (active === tabs[0]) display();
    else select(tabs[0]);
  }

  return { updateOutput, resetOutput };
}

function setupStatus(inputEditor: monaco.editor.IStandaloneCodeEditor) {
  const panel = document.getElementById('compile-error')!;
  const heading = panel.querySelector('h2')!;
  const detail = panel.querySelector('p')!;
  const locationButton = panel.querySelector('button')!;

  return function updateStatus(result?: Result) {
    if (!panel.hidden) {
      panel.hidden = true;
      monaco.editor.setModelMarkers(inputEditor.getModel()!, 'wcc', []);
    }
    if (!result || !('error' in result)) {
      status.dataset.state = result ? 'success' : 'pending';
      status.textContent = result ? 'Compiled successfully.' : 'Compiling…';
      return;
    }

    const { position, error } = result;
    const rendering = result.javascript !== undefined;
    heading.textContent = `Error ${rendering ? 'rendering' : 'compiling'} ${filename.textContent}`;
    detail.textContent = error;
    locationButton.hidden = !position;
    if (position) {
      locationButton.textContent = `Line ${position.lineNumber}, column ${position.column}`;
      locationButton.onclick = () => {
        inputEditor.setPosition(position);
        inputEditor.revealPositionInCenterIfOutsideViewport(position);
        inputEditor.focus();
      };
      monaco.editor.setModelMarkers(inputEditor.getModel()!, 'wcc', [
        {
          severity: monaco.MarkerSeverity.Error,
          message: error,
          startLineNumber: position.lineNumber,
          startColumn: position.column,
          endLineNumber: position.lineNumber,
          endColumn: position.column + 1,
        },
      ]);
    }
    panel.hidden = false;
    status.dataset.state = 'error';
    status.textContent = rendering ? 'Rendering failed.' : 'Compilation failed.';

    const description = document.createElement('span');
    description.className = 'no-show-screen-reader';
    description.textContent = position ? ` ${error}. ${locationButton.textContent}` : ` ${error}`;
    status.append(description);
  };
}

function setupShare(editor: monaco.editor.IStandaloneCodeEditor) {
  const actions = document.querySelector<HTMLFieldSetElement>('.file-actions')!;
  const share = document.getElementById('share-file') as HTMLButtonElement;
  const label = share.querySelector('span')!;
  const message = document.getElementById('share-message')!;
  const link = document.getElementById('share-link') as HTMLInputElement;
  let timer: ReturnType<typeof setTimeout>;

  function clearShare() {
    clearTimeout(timer);
    label.textContent = 'Share';
    link.hidden = true;
    link.value = '';
    message.textContent = '';
  }

  actions.disabled = false;
  share.addEventListener('click', async () => {
    clearShare();
    actions.disabled = true;
    let url: string | undefined;
    try {
      url = await createShareLink({
        filename: filename.textContent,
        source: editor.getValue(),
      });
      await navigator.clipboard.writeText(url);
      label.textContent = 'Copied!';
      timer = setTimeout(() => (label.textContent = 'Share'), 2000);
    } catch (error) {
      if (url) {
        message.textContent = 'Copy this link to share your snapshot.';
        link.value = url;
        link.hidden = false;
        link.focus();
        link.select();
        return;
      }
      message.textContent =
        error instanceof ShareLimitError
          ? `${error.message} Shorten the example and try sharing again.`
          : 'Unable to create a share link in this browser.';
    } finally {
      actions.disabled = false;
    }
  });

  return clearShare;
}

async function initialize() {
  configureMonaco();

  // Opening another snapshot in this tab must also reset the previous Run permission.
  const snapshotHash = /^#v\d+=/;
  window.addEventListener('hashchange', (event) => {
    if (snapshotHash.test(location.hash) || snapshotHash.test(new URL(event.oldURL).hash)) {
      location.reload();
    }
  });

  const notice = document.getElementById('shared-file')!;
  const message = document.getElementById('shared-message')!;
  const run = document.getElementById('run-shared') as HTMLButtonElement;
  let shared;

  if (snapshotHash.test(location.hash)) {
    try {
      shared = await readShareLink(location.hash);
      message.textContent =
        'Review this shared code before running it. Subsequent edits run automatically.';
      run.hidden = false;
    } catch (error) {
      message.textContent =
        error instanceof ShareLimitError
          ? `${error.message} Showing the starter example. Ask the sender for a shorter version.`
          : 'Unable to open this playground link. Showing the starter example.';
    }
    notice.hidden = false;
  }

  const initial = shared ?? { filename: filename.textContent, source: starter.trim() };
  const inputEditor = monaco.editor.create(inputContainer, {
    model: createModel(initial.filename, initial.source),
    ...commonSettings,
    ariaLabel: 'Web Component input',
  });
  const outputEditor = monaco.editor.create(outputEditorContainer, {
    language: 'html',
    ...commonSettings,
    readOnly: true,
    ariaLabel: 'HTML output',
  });

  document.fonts.ready.then(() => monaco.editor.remeasureFonts());

  setupRename(inputEditor);
  const clearShare = setupShare(inputEditor);

  const { updateOutput, resetOutput } = setupOutput(outputEditor);
  const reset = document.getElementById('reset-file') as HTMLButtonElement;
  const updateStatus = setupStatus(inputEditor);
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout>;

  function showResult(result?: Result) {
    updateOutput(result);
    updateStatus(result);
  }

  function compile() {
    // A fresh worker resets WCC's module cache and custom element registry.
    try {
      worker = new Worker(workerUrl, { type: 'module' });
    } catch (error) {
      showResult({
        error: error instanceof Error ? error.message : 'Unable to start the compiler.',
      });
      return;
    }
    const model = inputEditor.getModel()!;

    worker.onmessage = ({ data, target }: MessageEvent<Result>) => {
      if (target === worker) showResult(data);
    };
    worker.onerror = (event) => {
      if (event.target !== worker) return;
      showResult({
        error: event.message || 'Unable to compile. Check the browser console for details.',
      });
    };
    worker.onmessageerror = (event) => {
      if (event.target === worker) showResult({ error: 'Unable to read the compiler output.' });
    };
    worker.postMessage({
      filename: filename.textContent,
      source: model.getValue(),
      extension: getExtension(filename.textContent)!,
    } satisfies PlaygroundFile);
  }

  function scheduleCompilation(delay = 0) {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    showResult();

    if (delay) timer = setTimeout(compile, delay);
    else compile();
  }

  // Run approval lasts for this snapshot, including resets.
  let autoCompile = !shared;
  // Use Monaco's normalized text for both change detection and Reset.
  const initialSource = inputEditor.getValue();

  function hasEdits() {
    return (
      filename.textContent !== initial.filename ||
      inputEditor.getModel()!.getValueLength() !== initialSource.length ||
      inputEditor.getValue() !== initialSource
    );
  }

  function sourceChanged(delay: number) {
    reset.disabled = !hasEdits();
    if (autoCompile) scheduleCompilation(delay);
  }

  inputEditor.onDidChangeModelContent(({ isFlush }) => sourceChanged(isFlush ? 0 : 300));
  inputEditor.onDidChangeModel(() => sourceChanged(0));

  const resetTarget = shared ? 'the original shared example' : 'the starter example';
  reset.addEventListener('click', () => {
    if (!window.confirm(`Reset to ${resetTarget}? Your changes will be lost.`)) return;

    clearShare();
    resetOutput();
    if (filename.textContent === initial.filename) {
      inputEditor.setValue(initialSource);
    } else {
      const previous = inputEditor.getModel()!;
      inputEditor.setModel(createModel(initial.filename, initialSource));
      previous.dispose();
    }
    inputEditor.focus();
  });

  if (shared) {
    status.textContent = 'Waiting for Run.';
    run.addEventListener(
      'click',
      () => {
        notice.hidden = true;
        inputEditor.focus();
        autoCompile = true;
        scheduleCompilation();
      },
      { once: true },
    );
  } else {
    scheduleCompilation();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize, { once: true });
} else {
  initialize();
}
