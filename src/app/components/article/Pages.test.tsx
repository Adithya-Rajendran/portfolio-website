// Component tests of the article components in the browser: the data of each page that the generator writes draws the same article as the page has
import { describe, expect, inject, it } from 'vitest';
import type { View } from './types.ts';
import { draw } from '../../reader/views.ts';
import type { PageArticle } from './pages.setup.ts';

const PAGES: PageArticle[] = inject('pages');

function parsed(text: string): Element {
  const t = document.createElement('template');
  t.innerHTML = text;
  expect(t.content.childNodes.length).toBe(1);
  return t.content.firstElementChild!;
}

describe('the article of each generated page in the browser', () => {
  it('has the data of every page of an article', () => {
    expect(PAGES.length).toBeGreaterThan(5);
    expect(PAGES.length).toBe(inject('pageCount'));
  });

  for (const page of PAGES) {
    it(`draws ${page.path} as the plain page has it`, () => {
      const el = draw(JSON.parse(page.view) as View), want = parsed(page.article);
      expect(el.isEqualNode(want), page.path).toBe(true);
    });
  }
});
