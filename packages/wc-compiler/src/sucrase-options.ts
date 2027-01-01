import type { Options } from 'sucrase';

// Strip types without downleveling user-authored JavaScript.
export const typescriptOptions: Options = {
  transforms: ['typescript'],
  disableESTransforms: true,
};

// Leave JSX intact for WCC's parser.
export const jsxOptions: Options = {
  ...typescriptOptions,
  transforms: [...typescriptOptions.transforms, 'jsx'],
  jsxRuntime: 'preserve',
};
