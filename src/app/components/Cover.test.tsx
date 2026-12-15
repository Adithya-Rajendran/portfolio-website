// Component tests of the cover: the progress and words of a room that loads, the plain bar then the UI SDK bar, a failure, the offer to read, and the diagnostics.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, RoomStatus } from '../../engine/types.ts';
import { ContentContext } from '../state/content.ts';
import { PageContext, type PageCalls } from '../state/page.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation } from '../test/fake-station.ts';
import { Cover } from './Cover.tsx';
import type { OfferAsk } from './Offer.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const ENTER = 'READ IT THERE  →';
const CONTENT = {
  brand: 'B',
  credit: '',
  display: { hint: {} },
  reader: { ready: '{place} IS READY', offer: 'THIS CAN BE READ IN {place}', enter: ENTER },
  rooms: { writing: { path: '/blog/', place: 'THE LIBRARY', loading: 'LIGHTING THE LAMPS' } },
} as unknown as Content;

function show(room: RoomStatus) {
  const fake = fakeStation();
  fake.values.room.set(room);
  const [failure, setFailure] = createSignal<string | null>(null);
  const [offer, setOffer] = createSignal<OfferAsk | null>(null);
  const page: PageCalls = { content: CONTENT, enter: vi.fn(), readPost: vi.fn(), urlFor: () => '/', fail: vi.fn() };
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <ContentContext value={CONTENT}>
        <PageContext value={page}>
          <Cover failure={failure()} offer={offer()} />
        </PageContext>
      </ContentContext>
    </StationContext>
  ));
  return { ...fake, view, page, setFailure, setOffer };
}

const loading = (progress: number, label = 'LIGHTING THE LAMPS'): RoomStatus => ({ id: null, status: 'loading', progress, label });
const loader = () => document.getElementById('loader')!;
const now = async () => { await settle(); flush(); };

beforeAll(async () => { await import('../ui/Progress.tsx'); });
afterEach(cleanup);

describe('Cover', () => {
  it('retires each responsive preview as a whole and disables its sources on rotation', async () => {
    const cover = document.createElement('div');
    cover.id = 'transit';
    cover.style.visibility = 'hidden';
    cover.innerHTML = '<picture data-room="writing"><source media="not all" srcset="unused.avif"><img alt=""></picture>'
      + '<section class="first-article"><picture><source media="not all" srcset="figure.avif"><img alt=""></picture></section>';
    const picture = cover.querySelector('picture[data-room]')!;
    const figure = cover.querySelector('.first-article picture')!;
    const image = picture.querySelector('img')!;
    document.body.append(cover);
    try {
      const { values } = show(loading(.2));
      await now();
      expect(picture.isConnected).toBe(true);
      values.room.set({ id: 'writing', status: 'ready', progress: 1, label: '' });
      await now();
      await vi.waitFor(() => expect(picture.isConnected).toBe(false));
      expect(image.parentNode).toBe(picture);
      expect(picture.querySelector('[srcset], [src]')).toBeNull();
      expect(figure.isConnected).toBe(true);
      expect(figure.querySelector('source')?.getAttribute('srcset')).toBe('figure.avif');
    } finally { cover.remove(); }
  });

  it('shows the words and the progress of the room that loads, and lifts when the room is ready', async () => {
    const { values, view, frame } = show(loading(0.4));
    await now();
    expect(loader().classList.contains('done')).toBe(false);
    expect(document.getElementById('what')!.textContent).toBe('LIGHTING THE LAMPS');
    expect(document.getElementById('pct')!.textContent).toBe('40');
    expect(document.getElementById('progress')!.style.width).toBe('40%');
    const early = view.getByRole('progressbar', { name: 'LIGHTING THE LAMPS' });
    expect(early.hasAttribute('data-progressing'), 'the plain bar before the first frame').toBe(false);
    expect([early.getAttribute('aria-valuemin'), early.getAttribute('aria-valuemax'), early.getAttribute('aria-valuenow')]).toEqual(['0', '100', '40']);
    values.room.set(loading(0.5));
    await now();
    expect(early.getAttribute('aria-valuenow')).toBe('50');
    values.room.set(loading(0.4));
    frame();
    await vi.waitFor(() => expect(view.getByRole('progressbar', { name: 'LIGHTING THE LAMPS' }).hasAttribute('data-progressing')).toBe(true));
    const bar = view.getByRole('progressbar', { name: 'LIGHTING THE LAMPS' });
    expect(document.getElementById('progress')!.style.width).toBe('40%');
    expect(bar.classList.contains('bar')).toBe(true);
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect(document.getElementById('what')!.getAttribute('role')).toBe('status');
    expect(loader().querySelector('.percentage')!.getAttribute('aria-hidden')).toBe('true');
    expect(loader().hasAttribute('aria-hidden')).toBe(false);
    expect(loader().querySelector('.mark')!.getAttribute('aria-hidden')).toBe('true');
    values.room.set({ id: 'writing', status: 'ready', progress: 1, label: 'LIGHTING THE LAMPS' });
    await now();
    expect(loader().classList.contains('done')).toBe(true);
    expect(loader().getAttribute('aria-hidden')).toBe('true');
    expect(loader().hasAttribute('data-failed')).toBe(false);
    values.room.set(loading(0, 'DOCKING'));
    await now();
    expect(loader().classList.contains('done')).toBe(false);
    expect(document.getElementById('what')!.textContent).toBe('DOCKING');
  });

  it('draws an empty bar and no progress bar before a room starts to load', async () => {
    const { frame } = show(loading(0, ''));
    frame();
    await now();
    expect(loader().querySelector('.bar')).not.toBeNull();
    expect(document.querySelector('[role="progressbar"]')).toBeNull();
    expect(document.getElementById('pct')!.textContent).toBe('0');
  });

  it('shows the message of a failure in the same status region, keeps the cover down and hides the offer', async () => {
    const { setFailure, setOffer, values } = show(loading(0.5));
    setOffer({ room: 'writing', accept: vi.fn() });
    await vi.waitFor(() => expect(document.getElementById('stepin')).not.toBeNull());
    const region = document.getElementById('what');
    setFailure('The 3D station did not load.');
    values.room.set({ id: null, status: 'failed', progress: 0.5, label: 'LIGHTING THE LAMPS', error: 'x' });
    await now();
    expect(loader().dataset.failed).toBe('true');
    expect(loader().classList.contains('done')).toBe(false);
    expect(loader().hasAttribute('aria-hidden')).toBe(false);
    expect(document.getElementById('what')).toBe(region);
    expect(region!.textContent).toBe('The 3D station did not load.');
    expect(region!.getAttribute('role')).toBe('status');
    expect(document.getElementById('stepin')).toBeNull();
  });

  it('offers the room of the article with its place, says when the room is ready and accepts on a click', async () => {
    const { setOffer, values, view } = show(loading(0, ''));
    const accept = vi.fn();
    setOffer({ room: 'writing', accept });
    await vi.waitFor(() => expect(document.getElementById('stepin')).not.toBeNull());
    const button = view.getByRole('button', { name: /READ IT THERE/ });
    expect(button.id).toBe('stepin');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.querySelector('small')!.textContent).toBe('THIS CAN BE READ IN THE LIBRARY');
    expect(button.textContent).toBe('THIS CAN BE READ IN THE LIBRARY' + ENTER);
    values.room.set({ id: 'writing', status: 'ready', progress: 1, label: 'LIGHTING THE LAMPS' });
    await now();
    expect(button.querySelector('small')!.textContent).toBe('THE LIBRARY IS READY');
    await userEvent.click(button);
    expect(accept).toHaveBeenCalledTimes(1);
    setOffer(null);
    await now();
    expect(document.getElementById('stepin')).toBeNull();
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { values, setOffer, setFailure, frame } = show(loading(0.1));
      frame();
      await vi.waitFor(() => expect(document.querySelector('[role="progressbar"][data-progressing]')).not.toBeNull());
      values.room.set(loading(0.7));
      setOffer({ room: 'writing', accept: () => {} });
      await vi.waitFor(() => expect(document.getElementById('stepin')).not.toBeNull());
      values.room.set({ id: 'writing', status: 'ready', progress: 1, label: 'LIGHTING THE LAMPS' });
      await now();
      setFailure('ERROR: x');
      await now();
    }, { scenario: 'cover' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
