// The reader region and its lazy frame for the first article in the station.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import type { Focused } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import { useContent } from '../state/content.ts';
import { usePage } from '../state/page.ts';
import { FIRST_PATH } from './port.ts';

export function ReaderRegion(): JSX.Element {
  const { station } = useStation();
  const words = useContent().reader;
  const page = usePage();
  const [frame, setFrame] = createSignal<Component | undefined>(undefined);
  onSettled(() => {
    let asked = false, gone = false;
    const prepare = (url: string | null) => {
      const path = (url ?? '').split('#')[0];
      if (path && path !== FIRST_PATH) import('./views.ts').then((m) => m.viewFor(path)).catch(() => {});
    };
    const ahead = (item: Focused | null) => {
      if (!item?.canRead || item.reads || !item.offeredPath || navigator.connection?.saveData) return;
      prepare(item.offeredPath);
      if (!asked) import('./Reader.tsx').catch(() => {});
    };
    const want = (open: boolean, url: string | null) => {
      if (!open || asked) return;
      asked = true;
      prepare(url);
      import('./Reader.tsx').then((m) => { if (!gone) setFrame(() => m.Reader); },
        (e: unknown) => { if (!gone) page.fail('ERROR: the reader did not load: ' + (e instanceof Error ? e.message : String(e))); });
    };
    const now = station.reader.get();
    want(now.state !== 'closed' || document.documentElement.classList.contains('reading'), now.url);
    const stop = station.reader.subscribe((info) => want(info.state !== 'closed', info.url));
    ahead(station.focused.get());
    const stopAhead = station.focused.subscribe(ahead);
    return () => { gone = true; stop(); stopAhead(); };
  });
  return <>{frame() ? <Dynamic component={frame()} /> : <div id="reader" role="region" aria-label={words.label} hidden />}</>;
}
