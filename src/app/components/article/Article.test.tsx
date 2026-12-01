// Component tests of the article components in the browser: each sample view draws the same article as the plain page has for it
import { describe, expect, it } from 'vitest';
import { draw } from '../../reader/article.ts';
import { SAMPLE, SAMPLE_HTML } from './sample.ts';

function parsed(text: string): Element {
  const t = document.createElement('template');
  t.innerHTML = text;
  return t.content.firstElementChild!;
}

describe('the article components in the browser', () => {
  SAMPLE.forEach((view, i) => {
    it(`draws the ${view.kind} as the plain page has it`, () => {
      const el = draw(view), want = parsed(SAMPLE_HTML[i]!);
      expect(el.isEqualNode(want), el.outerHTML + '\n' + want.outerHTML).toBe(true);
    });
  });
});
