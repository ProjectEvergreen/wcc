import * as monaco from 'monaco-editor';
import { prettify } from 'htmlfy';
import { declarations } from './declarations.ts';
import type { PlaygroundFile, Result } from './repl.ts';
// TODO: https://github.com/brijeshb42/monaco-themes/issues/65
import nightOwlThemeSource from '../../../node_modules/monaco-themes/themes/Night Owl.json?type=text';

const nightOwlTheme = JSON.parse(nightOwlThemeSource) as monaco.editor.IStandaloneThemeData;

const inputContainer = document.getElementById('input-content') as HTMLDivElement;
const outputContainer = document.getElementById('output-content') as HTMLDivElement;
const workerUrl = new URL('./repl.ts', import.meta.url);

const starter = `
const template = document.createElement('template');

template.innerHTML = \`
  <style>
    .footer {
      color: white;
      background-color: #192a27;
    }
  </style>

  <footer class="footer">
    <h4>My Blog &copy; \${new Date().getFullYear()}</h4>
  </footer>
\`;

class Footer extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.appendChild(template.content.cloneNode(true));
    }
  }
}

export default Footer;

customElements.define('wcc-footer', Footer);
`;

monaco.editor.defineTheme('custom-theme', {
  ...nightOwlTheme,
  // have to specify `base` explicitly or else TS complains
  base: 'vs-dark',
});

const commonSettings = {
  fontFamily: 'Geist-Mono',
  fontSize: 15,
  lineHeight: 22,
  lineNumbersMinChars: 4,
  wordWrap: 'on' as const,
  padding: { top: 14, bottom: 14 },
  scrollBeyondLastLine: false,
  minimap: { enabled: false },
  colorDecorators: false, // Disables hex color swatches and picker
  automaticLayout: true,
  theme: 'custom-theme',
};

const languages = {
  js: 'JavaScript',
  ts: 'TypeScript',
  jsx: 'JSX',
  tsx: 'TSX',
} satisfies Record<PlaygroundFile['extension'], string>;

function getExtension(name: string) {
  const dot = name.lastIndexOf('.');
  const suffix = name.slice(dot + 1);
  if (dot < 1 || /[/\\]/.test(name) || !Object.keys(languages).includes(suffix)) return;
  return suffix as keyof typeof languages;
}

function initialize() {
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

  const filename = document.getElementById('file-name')!;
  const languageLabel = document.getElementById('file-language')!;
  const rename = document.getElementById('rename-file') as HTMLButtonElement;
  const form = document.getElementById('rename-form') as HTMLFormElement;
  const field = document.getElementById('file-input') as HTMLInputElement;
  const error = document.getElementById('rename-error')!;
  const copy = document.getElementById('copy-html') as HTMLButtonElement;
  const copyLabel = copy.querySelector('span')!;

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

  const inputEditor = monaco.editor.create(inputContainer, {
    model: createModel(filename.textContent, starter.trim()),
    ...commonSettings,
    ariaLabel: 'Web Component input',
  });
  const outputEditor = monaco.editor.create(outputContainer, {
    language: 'html',
    ...commonSettings,
    readOnly: true,
    ariaLabel: 'Rendered HTML output',
  });

  document.fonts.ready.then(() => monaco.editor.remeasureFonts());

  const status = document.getElementById('playground-status') as HTMLParagraphElement;
  let worker: Worker | undefined;
  let copyTimer: ReturnType<typeof setTimeout>;
  copy.addEventListener('click', async () => {
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(outputEditor.getValue());
      copyLabel.textContent = 'Copied!';
    } catch {
      copyLabel.textContent = 'Copy failed';
    }
    copyTimer = setTimeout(() => (copyLabel.textContent = 'Copy HTML'), 2000);
  });

  function showError(message: string) {
    status.dataset.state = 'error';
    status.textContent = message;
    outputEditor.setValue('');
  }

  let timer: ReturnType<typeof setTimeout>;

  function compile() {
    // A fresh worker resets WCC's module cache and custom element registry on every edit.
    clearTimeout(timer);
    worker?.terminate();
    worker = new Worker(workerUrl, { type: 'module' });
    copy.disabled = true;
    copyLabel.textContent = 'Copy HTML';
    status.dataset.state = 'pending';
    status.textContent = 'Compiling…';
    const model = inputEditor.getModel()!;
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      if ('error' in data) {
        showError(data.error);
      } else {
        outputEditor.setValue(prettify(data.output));
        copy.disabled = false;
        status.dataset.state = 'success';
        status.textContent = 'Compiled successfully.';
      }
    };
    worker.onerror = () => {
      showError('Unable to compile. Check the browser console for details.');
    };
    worker.postMessage({
      source: model.getValue(),
      extension: getExtension(model.uri.path.slice(1))!,
    } satisfies PlaygroundFile);
  }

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
      compile();
    }
    closeRename();
  });

  inputEditor.onDidChangeModelContent(() => {
    worker?.terminate();
    clearTimeout(timer);
    timer = setTimeout(compile, 300);
  });
  compile();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize, { once: true });
} else {
  initialize();
}
