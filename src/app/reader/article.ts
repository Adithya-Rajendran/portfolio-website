// The article that the reader shows for a path: the page's own article for the first path, else the data of the path drawn by the article components of the plain pages.
import { FIRST_PATH as FIRST } from './port.ts';

const known = new Map<string, Promise<Element>>();

async function render(path: string): Promise<Element> {
  const own = path === FIRST ? document.querySelector('#page article.post, #page section.post-list') : null;
  if (own) return document.adoptNode(own);
  const { draw, viewFor } = await import('./views.ts');
  return draw(await viewFor(path));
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
