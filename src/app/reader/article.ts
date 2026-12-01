// The article that the reader shows for a path: the generator's view of the page, drawn by the article components of the plain pages.
import { createRoot, flush } from 'solid-js';
import { article } from '../components/article/Article.tsx';
import type { View } from '../components/article/types.ts';
import { FIRST_PATH as FIRST } from './port.ts';
import { viewFor } from './view.ts';

const known = new Map<string, Promise<Element>>();

export function draw(view: View): Element {
  const el = createRoot(() => article(view)) as Element;
  flush();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_COMMENT), marks: Node[] = [];
  while (walk.nextNode()) marks.push(walk.currentNode);
  for (const m of marks) m.parentNode?.removeChild(m);
  el.normalize();
  return el;
}

async function render(path: string): Promise<Element> {
  const el = draw(await viewFor(path));
  if (path === FIRST) document.querySelector('#page article.post, #page section.post-list')?.remove();
  return el;
}

export function articleFor(path: string): Promise<Element> {
  let found = known.get(path);
  if (!found) {
    found = render(path);
    known.set(path, found);
    found.catch(() => { known.delete(path); });
  }
  return found;
}
