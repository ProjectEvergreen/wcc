import { registerHooks } from 'node:module';
import { load, resolve } from './jsx/loader.js';

registerHooks({ resolve, load });
