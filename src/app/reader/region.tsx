// The reader region: an empty hidden host, and the frame that it loads after the next frame at the first reading or on the page of an article.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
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
    let asked = false, gone = false, drop = (): void => {};
    const want = (open: boolean, url: string | null) => {
      if (!open || asked) return;
      asked = true;
      const path = (url ?? '').split('#')[0];
      if (path && path !== FIRST_PATH) import('./views.ts').then((m) => m.viewFor(path)).catch(() => {});
      drop = station.onFrame(() => {
        drop();
        if (!gone) import('./Reader.tsx').then((m) => setFrame(() => m.Reader), (e: unknown) => page.fail('ERROR: the reader did not load: ' + (e instanceof Error ? e.message : String(e))));
      });
    };
    const now = station.reader.get();
    want(now.state !== 'closed' || document.documentElement.classList.contains('reading'), now.url);
    const stop = station.reader.subscribe((info) => want(info.state !== 'closed', info.url));
    return () => { gone = true; drop(); stop(); };
  });
  return <>{frame() ? <Dynamic component={frame()} /> : <div id="reader" role="region" aria-label={words.label} hidden />}</>;
}
