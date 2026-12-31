import { register } from 'node:module';
import 'wc-compiler/register';

register('./test-loader.ts', import.meta.url);
