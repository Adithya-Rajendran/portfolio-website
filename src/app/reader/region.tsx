// The reader region: it loads the reader's frame when the first reading starts, or at once on the page of an article.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { useStation } from '../state/station.ts';

export function ReaderRegion(): JSX.Element {
  const { station } = useStation();
  const [frame, setFrame] = createSignal<Component | undefined>(undefined);
  onSettled(() => {
    let asked = false;
    const want = (open: boolean) => {
      if (!open || asked) return;
      asked = true;
      import('./Reader.tsx').then((m) => setFrame(() => m.Reader), (e) => console.error('The reader did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    want(station.reader.get().state !== 'closed' || document.documentElement.classList.contains('reading'));
    return station.reader.subscribe((info) => want(info.state !== 'closed'));
  });
  return <Dynamic component={frame()} />;
}
