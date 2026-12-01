// The article that the reader shows for a path: the page's own article for the first path, else the article of the page that the reader fetches.
import { FIRST_PATH as FIRST } from './port.ts';
const known = new Map<string, Promise<Element>>();

async function fetchArticle(path: string): Promise<Element> {
  const own = path === FIRST ? document.querySelector('#page article.post, #page section.post-list') : null;
  if (own) return document.adoptNode(own);
  const r = await fetch(path.slice(1));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const el = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('article.post, section.post-list');
  if (!el) throw new Error(`${path} has no article`);
  return document.adoptNode(el);
}

export function articleFor(path: string): Promise<Element> {
  let found = known.get(path);
  if (!found) {
    found = fetchArticle(path);
    known.set(path, found);
    found.catch(() => { known.delete(path); });
  }
  return found;
}
