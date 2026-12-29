import * as monaco from 'monaco-editor';
import { prettify } from 'htmlfy';
import { declarations } from './declarations.ts';
import type { PlaygroundFile, Result } from './repl.ts';
// TODO: https://github.com/brijeshb42/monaco-themes/issues/65
import nightOwlThemeSource from '../../../node_modules/monaco-themes/themes/Night Owl.json?type=text';

const inputContainer = document.getElementById('input-content') as HTMLDivElement;
const outputContainer = document.getElementById('output-content') as HTMLDivElement;
const filename = document.getElementById('file-name')!;
const languageLabel = document.getElementById('file-language')!;
const rename = document.getElementById('rename-file') as HTMLButtonElement;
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

const commonSettings = {
  fontFamily: 'Geist-Mono',
  fontSize: 20,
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

function configureMonaco() {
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

function setupClipboard(outputEditor: monaco.editor.IStandaloneCodeEditor) {
  const copy = document.getElementById('copy-html') as HTMLButtonElement;
  const copyLabel = copy.querySelector('span')!;
  let copyTimer: ReturnType<typeof setTimeout>;

  copy.addEventListener('click', async () => {
    const html = outputEditor.getValue();
    let message: string;
    try {
      await navigator.clipboard.writeText(html);
      message = 'Copied!';
    } catch {
      message = 'Copy failed';
    }
    if (copy.disabled || html !== outputEditor.getValue()) return;
    clearTimeout(copyTimer);
    copyLabel.textContent = message;
    copyTimer = setTimeout(() => (copyLabel.textContent = 'Copy HTML'), 2000);
  });

  return function setCopyEnabled(enabled: boolean) {
    clearTimeout(copyTimer);
    copy.disabled = !enabled;
    copyLabel.textContent = 'Copy HTML';
  };
}

function initialize() {
  configureMonaco();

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

  setupRename(inputEditor);
  const setCopyEnabled = setupClipboard(outputEditor);
  const status = document.getElementById('playground-status')!;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout>;

  function showError(message: string) {
    status.dataset.state = 'error';
    status.textContent = message;
    outputEditor.setValue('');
  }

  function compile() {
    // A fresh worker resets WCC's module cache and custom element registry.
    worker = new Worker(workerUrl, { type: 'module' });
    const model = inputEditor.getModel()!;

    worker.onmessage = ({ data, target }: MessageEvent<Result>) => {
      if (target !== worker) return;
      if ('error' in data) {
        showError(data.error);
      } else {
        outputEditor.setValue(prettify(data.output));
        setCopyEnabled(true);
        status.dataset.state = 'success';
        status.textContent = 'Compiled successfully.';
      }
    };
    worker.onerror = (event) => {
      if (event.target !== worker) return;
      showError('Unable to compile. Check the browser console for details.');
    };
    worker.postMessage({
      source: model.getValue(),
      extension: getExtension(model.uri.path.slice(1))!,
    } satisfies PlaygroundFile);
  }

  function scheduleCompilation(delay = 0) {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    setCopyEnabled(false);
    status.dataset.state = 'pending';
    status.textContent = 'Compiling…';

    if (delay) timer = setTimeout(compile, delay);
    else compile();
  }

  inputEditor.onDidChangeModelContent(() => scheduleCompilation(300));
  inputEditor.onDidChangeModel(() => scheduleCompilation());
  scheduleCompilation();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize, { once: true });
} else {
  initialize();
}
