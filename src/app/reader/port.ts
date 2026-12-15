// The port between the start of the page and the reader region: the first path, the links and titles of the article for the addresses, and the headings.
import type { ReadingPlace } from '../routes/history.ts';

export type Follow = (href: string | null, link?: HTMLAnchorElement) => boolean | void;

export interface ReaderView {
  jump(anchor: string): void;
  finishJump(): void;
  place(link?: HTMLAnchorElement): ReadingPlace | null;
}

export const FIRST_PATH = globalThis.location?.pathname ?? '/';

let follow: Follow = () => false;
let titled: (path: string, title: string) => void = () => {};
let view: ReaderView | null = null;
let first: string | null = null;

export const readerPort = {
  setFollow(fn: Follow): void { follow = fn; },
  setTitled(fn: (path: string, title: string) => void): void { titled = fn; },
  titled: (path: string, title: string): void => titled(path, title),
  follow: (href: string | null, link?: HTMLAnchorElement): boolean | void => follow(href, link),
  place: (link?: HTMLAnchorElement): ReadingPlace | null => view?.place(link) ?? null,
  jump(anchor: string): void { view?.jump(anchor); },
  finishJump(): void { view?.finishJump(); },
  scrollTo(anchor: string): void { first = anchor; },
  takeFirst(): string | null { const anchor = first; first = null; return anchor; },
  attach(next: ReaderView): () => void {
    view = next;
    return () => { if (view === next) view = null; };
  },
};
