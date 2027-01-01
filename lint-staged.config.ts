import type { Configuration } from 'lint-staged';

export default {
  '*.{js,jsx,ts,tsx}': ['pnpm run lint:js --'],
  // Unlike lint:js and lint:ls, the root lint:css runs workspace scripts that add their own globs.
  // Those globs include unstaged CSS files, so errors in them could block the commit.
  // Call each workspace's stylelint script directly to check only staged files.
  // So we use root lint:css for CI to check all files regardless
  '*.css': ['pnpm -r run stylelint --'],
  '*.*': ['pnpm run lint:ls --', 'pnpm run format --'],
} satisfies Configuration;
