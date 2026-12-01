// The page layer: the Solid root over the Station, with the regions that Solid draws and the demo behind its switch.
import { render } from '@solidjs/web';
import type { Component } from 'solid-js';
import type { Content, Station } from '../engine/types.ts';
import { Hud } from './components/Hud.tsx';
import { drawn } from './regions.ts';
import { ContentContext } from './state/content.ts';
import { PageContext, type PageCalls } from './state/page.ts';
import { StationContext, stationState } from './state/station.ts';
import { ReaderRegion } from './reader/region.tsx';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
  content: Content;
}

export function mount(root: HTMLElement, options: MountOptions): () => void {
  const { station, page, demo: Demo } = options;
  return render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={options.content}>
        <PageContext value={page}>
          {drawn('hud') ? <Hud /> : null}
          {drawn('reader') ? <ReaderRegion /> : null}
          {Demo ? <Demo /> : null}
        </PageContext>
      </ContentContext>
    </StationContext>
  ), root);
}
