// The article components that the reader loads for a path other than the first: the data of the article of each path, fetched once, and its drawing.
import { createRoot, flush } from 'solid-js';
import { article } from '../components/article/Article.tsx';
import type { View } from '../components/article/types.ts';
import { VIEW_FILE } from '../components/article/types.ts';

const known = new Map<string, Promise<View>>();

export function viewFor(at: string): Promise<View> {
  const path = at.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  let found = known.get(path);
  if (!found) {
    found = fetch(path.slice(1) + VIEW_FILE).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json() as Promise<View>;
    });
    known.set(path, found);
    found.catch(() => { known.delete(path); });
  }
  return found;
}

export function draw(view: View): Element {
  let done = () => {};
  const el = createRoot((dispose) => { done = dispose; return article(view); }) as Element;
  flush();
  done();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_COMMENT), marks: Node[] = [];
  while (walk.nextNode()) marks.push(walk.currentNode);
  for (const m of marks) m.parentNode?.removeChild(m);
  el.normalize();
  return el;
}
