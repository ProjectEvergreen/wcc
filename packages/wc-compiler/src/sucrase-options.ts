import type { Options } from 'sucrase';

// Preserve user-authored JavaScript in both compilation paths.
const sharedOptions = {
  disableESTransforms: true,
};

export const typescriptOptions: Options = {
  ...sharedOptions,
  transforms: ['typescript'],
};

// Leave JSX intact for WCC's parser.
export const jsxOptions: Options = {
  ...sharedOptions,
  transforms: ['typescript', 'jsx'],
  jsxRuntime: 'preserve',
};
