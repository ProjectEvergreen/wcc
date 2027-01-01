import type { Configuration } from 'lint-staged';

export default {
  '*.{js,jsx,ts,tsx}': ['pnpm run lint:js --'],
  // Unlike lint:js and lint:ls, the root lint:css runs each workspace's full CSS glob for CI.
  // Use only the filenames from lint-staged so errors in unstaged CSS can't block a commit.
  '*.css': ['pnpm -r run lint:css:staged --'],
  '*.*': ['pnpm run lint:ls --', 'pnpm run format --'],
} satisfies Configuration;
