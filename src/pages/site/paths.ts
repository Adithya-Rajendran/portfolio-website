// Folders of the repository and the public address of the site, for the page generator
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PYTHON = process.platform === 'win32' ? 'python' : 'python3';
export const ROOT = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const DATA = resolve(ROOT, 'data');
export const IMAGES = resolve(DATA, 'assets', 'images');
export const FILES = resolve(DATA, 'assets', 'files');
export const SHELL = resolve(ROOT, 'index.html');
export const SITE = 'https://adithya-rajendran.com';
