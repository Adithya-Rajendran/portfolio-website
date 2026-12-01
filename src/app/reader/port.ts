// The port between the start of the page and the reader region: the first path, the links, titles and headings, and the article data of each path, fetched once.
import type { View } from '../components/article/types.ts';
import { VIEW_FILE } from '../components/article/types.ts';

export type Follow = (href: string | null) => boolean | void;

export interface ReaderView {
  jump(anchor: string): void;
}

export const FIRST_PATH = location.pathname;

let follow: Follow = () => false;
let titled: (path: string, title: string) => void = () => {};
let view: ReaderView | null = null;
let first: string | null = null;

export const readerPort = {
  setFollow(fn: Follow): void { follow = fn; },
  setTitled(fn: (path: string, title: string) => void): void { titled = fn; },
  titled: (path: string, title: string): void => titled(path, title),
  follow: (href: string | null): boolean | void => follow(href),
  jump(anchor: string): void { view?.jump(anchor); },
  scrollTo(anchor: string): void { first = anchor; },
  takeFirst(): string | null { const anchor = first; first = null; return anchor; },
  attach(next: ReaderView): () => void {
    view = next;
    return () => { if (view === next) view = null; };
  },
};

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
