import { registerHooks } from 'node:module';
import 'wc-compiler/register';
import { load } from './test-loader.ts';

registerHooks({ load });
