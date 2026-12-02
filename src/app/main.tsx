// The page layer: the Solid root over the Station, its regions, the router of the addresses and the agent bridge once the opening is under way, the failure and the offer, and the demo.
import { Dynamic, render, type JSX } from '@solidjs/web';
import type { RouterHistory } from '@solidjs/router';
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
import { agentLater } from './agent/later.ts';
import type { AddressSink } from './routes/Router.tsx';

export interface MountOptions {
  station: Station;
  page: PageCalls;
  demo: Component | null;
  content: Content;
  addresses: AddressSink;
  history: RouterHistory;
}

export interface Mounted {
  dispose(): void;
  display(): MarksState;
  fail(message: string): void;
  offer(room: RoomId): Promise<void>;
  later(): void;
}

export function mount(root: HTMLElement, options: MountOptions): Mounted {
  const { station, page, demo: Demo } = options;
  const marks: PicksMirror = { state: quietMarks };
  const [failure, setFailure] = createSignal<string | null>(null);
  const [asked, setAsked] = createSignal<OfferAsk | null>(null);
  const [addresses, setAddresses] = createSignal<(() => JSX.Element) | undefined>(undefined);
  const before = document.getElementById('loader');
  const dispose = render(() => (
    <StationContext value={{ station, state: stationState(station) }}>
      <ContentContext value={options.content}>
        <PageContext value={page}>
          <Hud />
          <ReaderRegion />
          <Picks mirror={marks} />
          <ContactRegion />
          <Cover failure={failure()} offer={asked()} />
          <Bar />
          {Demo ? <Demo /> : null}
          {addresses() ? <Dynamic component={addresses()} /> : null}
        </PageContext>
      </ContentContext>
    </StationContext>
  ), root);
  before?.remove();
  let unagent = (): void => {}, waited = false;
  return {
    dispose: () => { unagent(); dispose(); },
    display: () => marks.state(),
    fail: (message) => setFailure((now) => now ?? message),
    offer: (room) => new Promise<void>((yes) => setAsked({ room, accept: () => { setAsked(null); yes(); } })),
    later: () => {
      if (waited) return;
      waited = true;
      unagent = agentLater(station, page, options.content);
      import('./routes/Router.tsx').then(
        (m) => { const router = m.addressRouter(options.history, options.addresses); setAddresses(() => router); },
        (e: unknown) => console.warn('The router did not load, so the page keeps the addresses without it: ' + (e instanceof Error ? e.message : String(e))),
      );
    },
  };
}
