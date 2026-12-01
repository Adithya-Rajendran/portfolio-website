// The page layer: the Solid root over the Station, with the regions that Solid draws and the demo behind its switch.
import { render } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { Content, Station } from '../engine/types.ts';
import { Bar } from './components/Bar.tsx';
import { Hud } from './components/Hud.tsx';
import { Picks, quietMarks, type PicksMirror } from './components/Picks.tsx';
import type { MarksState } from './components/marks.ts';
import { drawn } from './regions.ts';
import { ContentContext } from './state/content.ts';
import { PageContext, type PageCalls } from './state/page.ts';
import { StationContext, stationState } from './state/station.ts';
import { ReaderRegion } from './reader/region.tsx';
import { ContactRegion } from './contact/region.tsx';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
  content: Content;
}

export interface Mounted {
  dispose(): void;
  display(): MarksState;
}

export function mount(root: HTMLElement, options: MountOptions): Mounted {
  const { station, page, demo: Demo } = options;
  const marks: PicksMirror = { state: quietMarks };
  const dispose = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={options.content}>
        <PageContext value={page}>
          {drawn('hud') ? <Hud /> : null}
          {drawn('reader') ? <ReaderRegion /> : null}
          {drawn('picks') ? <Picks mirror={marks} /> : null}
          {drawn('contact') ? <ContactRegion /> : null}
          {drawn('bar') ? <Bar /> : null}
          {Demo ? <Demo /> : null}
        </PageContext>
      </ContentContext>
    </StationContext>
  ), root);
  return { dispose, display: () => marks.state() };
}
