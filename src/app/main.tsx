// The page layer: the Solid root over the Station, the regions that Solid draws, the failure and the offer of the shell, and the demo.
import { render } from '@solidjs/web';
import { createSignal, type Component } from 'solid-js';
import type { Content, RoomId, Station } from '../engine/types.ts';
import { Bar } from './components/Bar.tsx';
import { Cover } from './components/Cover.tsx';
import type { OfferAsk } from './components/Offer.tsx';
import { Hud } from './components/Hud.tsx';
import { Picks, quietMarks, type PicksMirror } from './components/Picks.tsx';
import type { MarksState } from './components/marks.ts';
import { drawn } from './regions.ts';
import { ContentContext } from './state/content.ts';
import { PageContext, type PageCalls } from './state/page.ts';
import { StationContext, stationState } from './state/station.ts';
import { ReaderRegion } from './reader/region.tsx';
import { ContactRegion } from './contact/region.tsx';
import { agentLater } from './agent/later.ts';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
  content: Content;
}

export interface Mounted {
  dispose(): void;
  display(): MarksState;
  fail(message: string): void;
  offer(room: RoomId): Promise<void>;
}

export function mount(root: HTMLElement, options: MountOptions): Mounted {
  const { station, page, demo: Demo } = options;
  const marks: PicksMirror = { state: quietMarks };
  const [failure, setFailure] = createSignal<string | null>(null);
  const [asked, setAsked] = createSignal<OfferAsk | null>(null);
  const before = drawn('cover') ? document.getElementById('loader') : null;
  const dispose = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={options.content}>
        <PageContext value={page}>
          {drawn('hud') ? <Hud /> : null}
          {drawn('reader') ? <ReaderRegion /> : null}
          {drawn('picks') ? <Picks mirror={marks} /> : null}
          {drawn('contact') ? <ContactRegion /> : null}
          {drawn('cover') ? <Cover failure={failure()} offer={asked()} /> : null}
          {drawn('bar') ? <Bar /> : null}
          {Demo ? <Demo /> : null}
        </PageContext>
      </ContentContext>
    </StationContext>
  ), root);
  before?.remove();
  const unagent = agentLater(station, page, options.content);
  return {
    dispose: () => { unagent(); dispose(); },
    display: () => marks.state(),
    fail: (message) => setFailure((now) => now ?? message),
    offer: (room) => new Promise<void>((yes) => setAsked({ room, accept: () => { setAsked(null); yes(); } })),
  };
}
