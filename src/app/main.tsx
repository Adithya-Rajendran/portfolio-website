// The page layer: the Solid root over the Station, with the regions that Solid draws and the demo behind its switch.
import { render } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { Station } from '../engine/types.ts';
import { Picks, quietMarks, type PicksMirror } from './components/Picks.tsx';
import type { MarksState } from './components/marks.ts';
import { drawn } from './regions.ts';
import { StationContext, stationState } from './state/station.ts';

export interface MountOptions {
  station: Station;
  demo: Component | null;
}

export interface Mounted {
  dispose(): void;
  display(): MarksState;
}

export function mount(root: HTMLElement, options: MountOptions): Mounted {
  const { station, demo: Demo } = options;
  const marks: PicksMirror = { state: quietMarks };
  const dispose = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      {drawn('picks') ? <Picks mirror={marks} /> : null}
      {Demo ? <Demo /> : null}
    </StationContext>
  ), root);
  return { dispose, display: () => marks.state() };
}
