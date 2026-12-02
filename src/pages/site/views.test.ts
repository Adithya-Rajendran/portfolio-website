// Unit tests of the article views: each view that the generator writes draws the same article as the page beside it
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { View } from '../../app/components/article/types.ts';
import { VIEW_FILE } from '../../app/components/article/types.ts';
import { SAMPLE, SAMPLE_HTML } from '../../app/components/article/sample.ts';
import { articleHtml } from './pages.tsx';
import { ROOT } from './paths.ts';
import { files, generate, tmp } from './testing.ts';

const FIX = join(ROOT, 'tools', 'testdata', 'site');
const base = tmp('views-');
afterAll(() => rmSync(base, { recursive: true, force: true }));

function articleOf(page: string): string {
  const start = page.indexOf('<main id="page">\n') + '<main id="page">\n'.length;
  return page.slice(start, page.indexOf('\n</main>', start));
}

describe('the views of the articles', () => {
  for (const [name, args] of Object.entries({
    real: [],
    site: ['--posts', join(FIX, 'posts'), '--projects', join(FIX, 'projects'), '--profile', join(FIX, 'profile.json')],
  })) {
    test(name + ': every page has a view, and the view draws its article', () => {
      const out = join(base, name);
      generate([...args, '--out', out]);
      const pages = files(out).filter((rel) => rel.endsWith('index.html') && rel !== 'index.html');
      expect(pages.length).toBeGreaterThan(5);
      for (const rel of pages) {
        const viewRel = rel.replace(/index\.html$/, VIEW_FILE);
        const view = JSON.parse(readFileSync(join(out, viewRel), 'utf8')) as View;
        expect(articleHtml(view), viewRel).toBe(articleOf(readFileSync(join(out, rel), 'utf8')));
      }
    }, 300_000);
  }

  test('the sample views draw the sample articles', () => {
    expect(SAMPLE.map(articleHtml)).toEqual(SAMPLE_HTML);
  });
});
