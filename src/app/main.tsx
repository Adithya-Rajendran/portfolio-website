// The page layer: the Solid root over the Station under the router of the addresses, its regions, the failure and the offer of the shell, and the demo.
import { render } from '@solidjs/web';
import { createSignal, type Component } from 'solid-js';
import type { Content, RoomId, Station } from '../engine/types.ts';
import { Bar } from './components/Bar.tsx';
import { Cover } from './components/Cover.tsx';
import type { OfferAsk } from './components/Offer.tsx';
import { Hud } from './components/Hud.tsx';
import { Picks, quietMarks, type PicksMirror } from './components/Picks.tsx';
import type { MarksState } from './components/marks.ts';
import { ContentContext } from './state/content.ts';
import { PageContext, type PageCalls } from './state/page.ts';
import { StationContext, stationState } from './state/station.ts';
import { ReaderRegion } from './reader/region.tsx';
import { ContactRegion } from './contact/region.tsx';
import { stationHistory } from './routes/history.ts';
import { addressRouter, type AddressSink } from './routes/Router.tsx';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
  content: Content;
  addresses: AddressSink;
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
  const before = document.getElementById('loader');
  const Addresses = addressRouter(stationHistory(), options.addresses);
  const dispose = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={options.content}>
        <PageContext value={page}>
          <Addresses>
            <Hud />
            <ReaderRegion />
            <Picks mirror={marks} />
            <ContactRegion />
            <Cover failure={failure()} offer={asked()} />
            <Bar />
            {Demo ? <Demo /> : null}
          </Addresses>
        </PageContext>
      </ContentContext>
    </StationContext>
  ), root);
  before?.remove();
  return {
    dispose,
    display: () => marks.state(),
    fail: (message) => setFailure((now) => now ?? message),
    offer: (room) => new Promise<void>((yes) => setAsked({ room, accept: () => { setAsked(null); yes(); } })),
  };
}
