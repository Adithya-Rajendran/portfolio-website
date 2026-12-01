// Unit test that no source file but the adapter of the router calls pushState or replaceState.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(js|ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

test('only src/app/routes/history.ts writes the history of the browser', () => {
  const writers = files(SRC).filter((f) => /\b(pushState|replaceState)\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f));
  expect(writers).toEqual(['app/routes/history.ts']);
});
