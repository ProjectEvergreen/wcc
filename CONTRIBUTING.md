# Contributing

## Welcome!

We're excited for your interest in WCC, and maybe even your contribution!

## Setup

To develop for the project, you'll want to follow these steps:

1. Clone the repository
1. Have the Node.js version in [.nvmrc](./.nvmrc) installed, or use `nvm` (see below)
1. Install the pinned pnpm version with `npm install --global pnpm@12.23.0`
1. Run `pnpm ci`
1. Run `pnpm run build`
1. Run `pnpm --filter docs exec playwright install`

### NVM

If you have **NVM (Node Version Manager)** installed, get the recommend node version:

- Windows: [NVM for Windows](https://github.com/coreybutler/nvm-windows/releases)
- Linux/MacOS: [Node Version Manager](https://github.com/nvm-sh/nvm)

And then running `nvm use`

```sh
$ nvm use
```

## Workspace Layout

- The private root owns shared tooling and convenience scripts
- `packages/wc-compiler/` contains the published `wc-compiler` package
- `docs/` is a the website documentation for WCC

> _The docs depend on the local `wc-compiler` source through `workspace:*` references in *package.json*. Make sure to build WCC before consuming its public exports; `pnpm run docs:dev` and `pnpm run docs:build` do this automatically._

## Local Development

The local development workflows for WCC are:

- `pnpm run build` - Build the library into `packages/wc-compiler/dist/`
- `pnpm run build:watch` - Rebuild the library as source files change
- `pnpm run benchmark` - Measure the WCC bundle and its generated JavaScript and HTML
- `pnpm test` - Run the standard compiler integration tests
- `pnpm run test:jsx` - Run the full integration suite, including JSX and TSX, with coverage
- `pnpm run test:tdd` - Run the standard tests in watch mode
- `pnpm run test:tdd:jsx` - Run the full integration suite in watch mode
- `pnpm run lint` - Run Oxlint for JavaScript and TypeScript, ls-lint for filenames, and Stylelint for CSS
- `pnpm run check:types` - Validate TypeScript types across the project, including docs, test fixtures, and configuration files, plus strict checking of the compiler source
- `pnpm run format` - Auto-format all files with Oxfmt
- `pnpm run format:check` - Check formatting without writing files

> _While developing, keep `pnpm run build:watch` running alongside test watchers to keep the compiled output current._

For VS Code users, install the [Oxc extension](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode) for lint diagnostics and select it as the default formatter. Lint rules and formatting options live in _.oxlintrc.json_ and _.oxfmtrc.json_, respectively.

## Testing

We write tests in TypeScript and use [Node's test runner](https://nodejs.org/api/test.html).

- Add `<case>/<case>.spec.ts` under [test/cases/](./packages/wc-compiler/test/cases/) so the [test globs](./packages/wc-compiler/package.json) pick it up. Put inputs in `src/` and expected output in `fixtures/` where applicable. Keep inputs in the format you're testing.
- Choose the directory name based on the inputs. JSX and TSX cases need custom Node loaders, so prefix their directories with `jsx-` or `tsx-` (e.g. `jsx-fragments` or `tsx-shadow-dom`). Use a plain name like `attributes` for a standard case.
- `pnpm test` and `pnpm run test:tdd` skip `jsx*`, `tsx*` and `custom-extension` directories. Use `pnpm run test:jsx` to run every spec with the [JSX, TSX and CSS loaders](./packages/wc-compiler/test-register.ts).

## Compiler Stats

Compiler Stats tracks the size of WCC itself and the output it generates for JS, TS, JSX, and TSX components.

**Compiler bundle** measures `renderToString`, `renderFromHTML`, and `renderFromSource` independently. Each [consumer](./packages/wc-compiler/benchmarks/consumers/) re-exports one API from `wc-compiler` so Rolldown can remove unused exports. Both revisions use the same version of Rolldown to produce minified ESM for Node 24 with code splitting. **Initial** counts the entry and all statically imported chunks once. **Total** also includes lazy-loaded chunks. The rows share dependencies, so their sizes overlap.

**Generated output** shows raw JavaScript, initial HTML, and gzipped JavaScript in bytes for each fixture. Only registered component modules in WCC's metadata count toward JavaScript size. Each module counts once per fixture and is gzipped separately at level 9. HTML includes the entry element and whitespace returned by the renderer.

### Reading the PR report

**Compiler Stats** compares the target commit with the proposed merge and saves the files as workflow artifacts. **Compiler Stats Comment** updates one comment with the byte and percentage changes.

Both compilers render the same fixtures from the PR, including new ones. Adding a fixture can increase both totals without changing the difference between them.

If the baseline compiler can't render a fixture, the report shows `N/A` alongside its current sizes and excludes it from both totals and the change count. Check the workflow log for the render error. If the baseline doesn't export an API, its bundle also shows `N/A`. A failed compiler build or a fixture that fails on the current compiler still fails the run.

⚪ means unchanged and 🟢 marks a decrease. Size increases are informational.

- **Compiler bundle** uses the percentage change from each metric's baseline. 🟡 marks an increase under 1% and 🔴 marks an increase of 1% or more.
- **Generated output** uses the byte change for each fixture and the totals. 🟡 marks an increase of 1–99 B and 🔴 marks an increase of 100 B or more.

Check whether the extra bytes are proportional to the change. New parsing logic can increase the compiler bundle even when generated output shrinks. If **Initial** grows sharply while **Total** barely changes, a previously lazy dependency may now load eagerly.

### Running benchmarks locally

Run `pnpm run benchmark` from the workspace root or `packages/wc-compiler/` to measure the current build. Add `--base=master` to compare against a local branch, tag, or commit, or use `--base=HEAD` to measure uncommitted changes. The command builds the baseline in a temporary directory using its own lockfile.

Each run replaces `packages/wc-compiler/benchmarks/results/` with a Markdown report, JSON measurements, and the generated files. After a comparison, run `git diff --no-index base current` from that directory to inspect the output.

For signal optimizations, compare the small JSX and TSX counters with the `signals-*` fixtures. These exercise repeated bindings across fragment roots, private signals in Shadow DOM, and attribute updates between components. The benchmark measures generated code and initial HTML. It doesn't time browser updates.

### Adding a new compiler feature

When adding a compiler, JSX, or reactivity feature, add or extend a [benchmark fixture](./packages/wc-compiler/benchmarks/fixtures/) in the same PR. Exercise the feature directly so reviewers can see its effect on generated JavaScript and HTML. Keep a simpler example alongside it when that helps isolate the cost of the feature.

To add a benchmark, put a deterministic component at the top level of the fixtures directory. Use a lowercase kebab-case filename with a `.js`, `.ts`, `.jsx`, or `.tsx` extension. Put imported components in `fixtures/shared/` so they count toward their parent fixture without adding a separate row. Each fixture runs in its own Node process, so equivalent examples can reuse element names.

By default, fixtures run through `renderToString`. Prefix a filename with `source-` to pass its contents to `renderFromSource` with the fixture's extension and file URL as `baseURL`.

Give each fixture a unique name before the extension. TypeScript can skip a file when two fixtures differ only by extension.

Explain expected size increases in the PR and check whether fixtures that don't use the feature also grew.

When adding or changing compiler dependencies, ensure they are only loaded when needed. Update the [on-demand loading tests](./packages/wc-compiler/test/dependencies/) to cover any new dependencies and prevent unnecessary loading across input formats.

## JSX Attribute Definitions

WCC maintains a custom definition file for mapping HTML attributes to JSX by combining a few packages together to extract their various sources of information and generating a TypeScript definition file from them.

- [**html-element-attributes**](https://github.com/wooorm/html-element-attributes) and [**svg-element-attributes**](https://github.com/wooorm/svg-element-attributes) supply attribute names for HTML and SVG tags, respectively.
- [**property-information**](https://github.com/wooorm/property-information) supplies name mappings and value categories such as boolean and numeric.
- [**html-validate**](https://html-validate.org/usage/elements.html) and [**@vscode/web-custom-data**](https://github.com/microsoft/vscode-custom-data) supply value rules and fixed keyword lists. Validator rules take precedence over completion suggestions.

During the build, `generate-jsx-attributes.ts` combines all these sources into the definition file to be published with WCC.

When updating the generator or its metadata:

- Run `pnpm run jsx-types:generate` and commit the generated file so changes can be reviewed.
- Run `pnpm run jsx-types:check` to check freshness without writing files. CI runs this before the build, since regeneration would otherwise hide stale committed output.

Notes:

- Use HTML spellings such as `for`, `readonly`, and `tabindex`, and preserve SVG casing such as `viewBox`. Fixed values are checked per tag: `loading="lzy"` is an error, and input and button `type` have different allowed values.
- URLs, custom names, MIME types, token lists, and most SVG values retain broad types for the time being. These declarations do not validate every grammar, attribute relationship, or unknown hyphenated name.
- Typing changes do not change serialization or signal updates. Accepting null does not imply attribute omission; declaring namespace-qualified names does not add compiler support for that syntax. There will be plans to support this in the future.
- The generator contains a few manual fixes for incomplete upstream metadata. Each fix links to the relevant standard explaining the allowed values.

## Website

The website is built with [**Greenwood**](https://www.greenwoodjs.dev). To run the website locally, use one of the following commands:

- `pnpm run docs:dev` - Start the dev server
- `pnpm run docs:build` - Generate a production build
- `pnpm run docs:serve` - Serve a production build

To run tests for the website, first run `pnpm run build` followed by `pnpm run docs:build`, then:

- `pnpm run test:docs` - Run a single suite of tests with Vitest
- `pnpm run test:docs:tdd` - Run the test suite with Vitest in watch mode

### Sandbox

To assist in local development of WCC, there is a "sandbox" app built into the website, that can be used to validate a number of examples in the browser. (think of it as a storybook for WCC).

After starting the dev server, visit the `/sandbox/` route in your browser. All code for the examples are in _./docs/src/components/sandbox/_.

### Playground

The website also hosts a Playground (REPL) for seeing WCC output in the browser in real time. Run `pnpm run docs:dev` and visit `/playground/`. It uses the local workspace compiler, so rebuild WCC after compiler changes (or run `pnpm run build:watch` alongside the docs server).

## Pull Requests

Generally, it's best to open an issue first before submitting a Pull Request. This is a good opportunity to validate the work first, and ask any questions.

This project uses conventional commits when submitting pull requests in combination with Husky pre-commit hooks that runs linting and formatting scripts. When ready to commit code to submit a PR, run `pnpm run commit` and follow the prompts.

### Documentation

For unreleased feature documentation related changes, open a companion PR against `docs/release-0.x.y` and link it from the feature PR. Routine docs fixes that can go live anytime can be included in the original PR.

## Publishing

Run the commands below from the repository root; the root and docs manifests are private. Refresh the lockfile with `pnpm install --lockfile-only` after changing the compiler version. The package README and license live in `packages/wc-compiler/` and are included when packing.

> _If you have local changes that you are aware of, you can add `--no-git-checks` to the pnpm commands below._

### Local Testing

For local testing and generating an initial tarball.

For example, to prepare the next minor version's first release candidate without creating a Git commit or tag:

```sh
$ pnpm --dir packages/wc-compiler version preminor --preid rc --no-git-tag-version
v0.23.0-rc.0

$ pnpm --filter wc-compiler pack --pack-destination ../..
```

> _`pnpm --filter wc-compiler pack` runs the `prepack` build automatically and creates `wc-compiler-<version>.tgz`. You can check that the archive contains the correct files. You can also install the tarball in a separate project with `npm install /absolute/path/wc-compiler-<version>.tgz`._

### Release Candidate

After local testing and wanting to publish to npm. This create an **rc** tag.

For the `0.23.0-rc.0` example above:

```sh
$ npm publish ./wc-compiler-0.23.0-rc.0.tgz --tag rc
```

To publish another candidate, increment the existing RC version and pack again:

```sh
$ pnpm --dir packages/wc-compiler version prerelease --preid rc --no-git-tag-version
v0.23.0-rc.1

$ pnpm --filter wc-compiler pack --pack-destination ../..
```

---

Make sure to bump and tag the version for all RC releases:

```sh
$ git commit packages/wc-compiler/package.json pnpm-lock.yaml -m "chore(workspace): bump to next release version 0.23.0-rc.0"
$ git tag -a 0.23.0-rc.0 -m "chore: tagging 0.23.0-rc.0 release"
$ git push origin <branch> --tags
```

### Stable Release

To publish to **latest** on npm.

Using the minor release above, this drops the `-rc.N`:

```sh
$ pnpm --dir packages/wc-compiler version minor --no-git-tag-version
v0.23.0

$ pnpm --filter wc-compiler pack --pack-destination ../..
$ npm publish ./wc-compiler-0.23.0.tgz --tag latest
```

After publishing a stable release, make sure to bump and tag the version:

```sh
$ git commit packages/wc-compiler/package.json pnpm-lock.yaml -m "chore(workspace): bump to next release version 0.23.0"
$ git tag -a 0.23.0 -m "chore(workspace): tagging 0.23.0 release"
$ git push origin master --tags
```
