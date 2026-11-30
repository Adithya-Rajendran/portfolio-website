// The link between the legacy shell and the reader region: the links that the reader gives to the addresses, and the headings that the addresses give to the reader.
export type Follow = (href: string | null) => boolean | void;

export interface ReaderView {
  jump(anchor: string): void;
}

let follow: Follow = () => false;
let view: ReaderView | null = null;
let first: string | null = null;

export const readerPort = {
  setFollow(fn: Follow): void { follow = fn; },
  follow: (href: string | null): boolean | void => follow(href),
  jump(anchor: string): void { view?.jump(anchor); },
  scrollTo(anchor: string): void { first = anchor; },
  takeFirst(): string | null { const anchor = first; first = null; return anchor; },
  attach(next: ReaderView): () => void {
    view = next;
    return () => { if (view === next) view = null; };
  },
};
