// The reader region: an empty hidden host, and the reader's frame that it loads after the next frame once the first reading starts or on the page of an article.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { useStation } from '../state/station.ts';
import { useContent } from '../state/content.ts';
import { usePage } from '../state/page.ts';

export function ReaderRegion(): JSX.Element {
  const { station } = useStation();
  const words = useContent().reader;
  const page = usePage();
  const [frame, setFrame] = createSignal<Component | undefined>(undefined);
  onSettled(() => {
    let asked = false, gone = false, drop = (): void => {};
    const want = (open: boolean) => {
      if (!open || asked) return;
      asked = true;
      drop = station.onFrame(() => {
        drop();
        if (!gone) import('./Reader.tsx').then((m) => setFrame(() => m.Reader), (e: unknown) => page.fail('ERROR: the reader did not load: ' + (e instanceof Error ? e.message : String(e))));
      });
    };
    want(station.reader.get().state !== 'closed' || document.documentElement.classList.contains('reading'));
    const stop = station.reader.subscribe((info) => want(info.state !== 'closed'));
    return () => { gone = true; drop(); stop(); };
  });
  return <>{frame() ? <Dynamic component={frame()} /> : <div id="reader" role="region" aria-label={words.label} hidden />}</>;
}
