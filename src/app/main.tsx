// The page layer: the Solid root over the Station, with the regions that Solid draws and the demo behind its switch.
import { render } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { Station } from '../engine/types.ts';
import { Hud } from './components/Hud.tsx';
import { drawn } from './regions.ts';
import { PageContext, type PageCalls } from './state/page.ts';
import { StationContext, stationState } from './state/station.ts';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
}

export function mount(root: HTMLElement, options: MountOptions): () => void {
  const { station, page, demo: Demo } = options;
  return render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <PageContext value={page}>
        {drawn('hud') ? <Hud /> : null}
        {Demo ? <Demo /> : null}
      </PageContext>
    </StationContext>
  ), root);
}
