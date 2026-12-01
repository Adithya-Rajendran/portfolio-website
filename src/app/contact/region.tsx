// The Contact region: nothing until a room with Contact's links is ready, then the links of the field, which load at that time.
import type { Component } from 'solid-js';
import { createSignal, onSettled } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { useStation } from '../state/station.ts';

export function ContactRegion(): JSX.Element {
  const { station } = useStation();
  const [links, setLinks] = createSignal<Component | undefined>(undefined);
  onSettled(() => {
    let asked = false;
    const want = () => {
      if (asked || station.room.get().status !== 'ready' || station.contact.get().links.length === 0) return;
      asked = true;
      import('./Contact.tsx').then((m) => setLinks(() => m.Contact), (e: unknown) => console.error('The links of Contact did not load: ' + (e instanceof Error ? e.message : String(e))));
    };
    want();
    return station.room.subscribe(want);
  });
  return <>{links() ? <Dynamic component={links()} /> : null}</>;
}
