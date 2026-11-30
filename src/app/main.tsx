// The page layer: the Solid root over the Station, with the regions that Solid draws and the demo behind its switch.
import { render } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { Station } from '../engine/types.ts';
import { StationContext, stationState } from './state/station.ts';

export interface MountOptions {
  station: Station;
  demo: Component | null;
}

export function mount(root: HTMLElement, options: MountOptions): () => void {
  const { station, demo: Demo } = options;
  return render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      {Demo ? <Demo /> : null}
    </StationContext>
  ), root);
}
