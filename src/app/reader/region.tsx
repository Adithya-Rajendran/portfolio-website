// The reader region: an empty hidden host, and the frame that it loads at the first reading, or at once with the view on the page of an article.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { useStation } from '../state/station.ts';
import { useContent } from '../state/content.ts';
import { usePage } from '../state/page.ts';
import { FIRST_PATH } from './port.ts';
import { viewFor } from './view.ts';

export function ReaderRegion(): JSX.Element {
  const { station } = useStation();
  const words = useContent().reader;
  const page = usePage();
  const [frame, setFrame] = createSignal<Component | undefined>(undefined);
  onSettled(() => {
    let asked = false;
    const want = (open: boolean) => {
      if (!open || asked) return;
      asked = true;
      import('./Reader.tsx').then((m) => setFrame(() => m.Reader), (e: unknown) => page.fail('ERROR: the reader did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    const reading = document.documentElement.classList.contains('reading');
    if (reading) viewFor(FIRST_PATH).catch(() => {});
    want(station.reader.get().state !== 'closed' || reading);
    return station.reader.subscribe((info) => want(info.state !== 'closed'));
  });
  return <>{frame() ? <Dynamic component={frame()} /> : <div id="reader" role="region" aria-label={words.label} hidden />}</>;
}
