import type * as inquirer from 'inquirer';

// NOTE: need to keep types and scope consistent with commitlint.config.ts
// https://commitizen.github.io/cz-cli/
const types = [
  { value: 'feature', name: 'feature:         ✨  A new feature' },
  {
    value: 'enhancement',
    name: 'enhancement:     💪  A code change that neither fixes a bug nor adds a feature',
  },
  { value: 'fix', name: 'fix:             🐛  A bug fix' },
  { value: 'chore', name: "chore:           🛠   Other changes that don't modify src files" },
  { value: 'revert', name: 'revert:          🗑   Reverts a previous commit' },
];

const scopes = [
  {
    value: 'compiler',
    name: 'compiler:     ⚙️   Changes to the core compiler',
  },
  {
    value: 'jsx',
    name: 'jsx:          ⚛️   Changes to the JSX transform, including types or reactivity',
  },
  {
    value: 'playground',
    name: 'playground:   🛝  Changes to the playground / REPL',
  },
  {
    value: 'deps',
    name: 'deps:         📦  Updating dependencies (for renovate)',
  },
  {
    value: 'workspace',
    name: 'workspace:    🏗️   Changes to the repo or CI',
  },
  {
    value: 'docs',
    name: 'docs:         📚  Documentation only changes',
  },
];

export default {
  // Commitizen passes Inquirer to adapters but provides no types for the commit callback.
  // Inquirer 8 needs explicit answer and validator types for our prompts.
  // https://github.com/commitizen/cz-cli#adapters
  prompter: async (cz: typeof inquirer, commit: (message: string) => void) => {
    const { type } = await cz.prompt<{ type: string }>([
      {
        type: 'list',
        name: 'type',
        message: 'Select the type of the change',
        choices: types,
      },
    ]);

    const { scope } = await cz.prompt<{ scope: string }>([
      {
        type: 'list',
        name: 'scope',
        message: 'Select the scope of the change',
        choices: scopes,
      },
    ]);

    const { subject } = await cz.prompt<{ subject: string }>([
      {
        type: 'input',
        name: 'subject',
        message: 'Write a short, imperative description of the change',
        validate: (input: string) => {
          if (input.length === 0) {
            return 'Subject is required';
          }

          return true;
        },
      },
    ]);

    const { breaking } = await cz.prompt<{ breaking: 'No' | 'Yes' }>([
      {
        type: 'list',
        name: 'breaking',
        message: 'Is this a breaking change?',
        choices: ['No', 'Yes'],
      },
    ]);

    const { issue } = await cz.prompt<{ issue: string }>([
      {
        type: 'input',
        name: 'issue',
        message: 'Enter the issue associated with this change (e.g. 123)',
        validate: (input: string) => {
          if (input.startsWith('#')) {
            return 'Please do not include the #';
          }

          return true;
        },
      },
    ]);

    const issueFormat = issue === '' ? '' : `#${issue} `;
    const breakingFormat = breaking === 'Yes' ? '!' : '';
    const message = `${type}(${scope})${breakingFormat}: ${issueFormat}${subject}`;

    commit(message);
  },
};
