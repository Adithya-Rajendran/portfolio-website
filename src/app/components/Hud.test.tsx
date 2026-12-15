// Component tests of the head-up display: the nav, the view toggle, the hero, the facts and the hint, with the UI SDK pattern check and the Solid diagnostics.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page as view, userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, Focused, RoomStatus, StationPick } from '../../engine/types.ts';
import { PageContext, type PageCalls } from '../state/page.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation } from '../test/fake-station.ts';
import { Hud } from './Hud.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const MARKUP = '<img src=x onerror="window.__xss=1"><b>bold</b>';

function words(): Content {
  return {
    brand: 'ARCADIA STATION',
    credit: 'Earth imagery: test',
    reader: {},
    display: { hint: { pointer: 'POINT AT A THING', touch: 'TAP A THING' } },
    rooms: {
      lobby: { path: '/', title: 'Atrium', nav: 'LOBBY', kicker: 'WELCOME ABOARD', headline: ['ARCADIA', 'STATION'], sub: ['EARTH TIME {utc}'], facts: [['DECK', 'ONE'], ['SHELF', '{count} VOLUMES']], close: 'THE OCULUS', loading: 'LOADING', cta: 'LOOK AROUND', credit: true },
      experience: { path: '/experience/', title: 'Navigation', nav: 'EXPERIENCE' + MARKUP, kicker: 'ROUTE' + MARKUP, headline: ['THE MAP' + MARKUP], sub: [], facts: [['STOPS', 'SIX' + MARKUP]], close: 'THE MAP', loading: 'LOADING', cta: 'READ IT', ctaReads: '/experience/', hint: { until: 'turn', pointer: 'DRAG THE MAP', touch: 'SWIPE THE MAP' } },
    },
  } as unknown as Content;
}

function show(room: string | null = 'lobby', volumes = 1) {
  const fake = fakeStation();
  const focus = vi.fn();
  fake.values.room.set({ id: room, status: room ? 'ready' : 'loading', progress: room ? 1 : 0, label: '' } as RoomStatus);
  fake.values.picks.set([{ id: 'p1', name: 'CONSOLE', verb: 'OPEN', kind: 'thing', cta: true } as unknown as StationPick]);
  Object.assign(fake.station, { focus, volumesCount: volumes });
  const page: PageCalls = { content: words(), enter: vi.fn(), readPost: vi.fn(), urlFor: (id) => words().rooms[id].path + '?x=1', fail: vi.fn() };
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <PageContext value={page}>
        <Hud />
      </PageContext>
    </StationContext>
  ));
  return { ...fake, focus, page, view };
}

const hud = () => document.getElementById('hud')!;
const ready = async () => { await settle(); flush(); await vi.waitFor(() => expect(document.querySelector('#hud nav [data-view="1"]')).not.toBeNull()); flush(); };

beforeEach(async () => { await view.viewport(1280, 720); });
afterEach(cleanup);

describe('Hud', () => {
  it('stays hidden until a room is ready and then shows the words of that room', async () => {
    const { values } = show(null);
    await settle();
    flush();
    expect(hud().classList.contains('hidden')).toBe(true);
    expect(document.querySelector('#hud nav [data-view]')).toBeNull();
    values.room.set({ id: 'lobby', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await ready();
    expect(hud().classList.contains('hidden')).toBe(false);
    expect(document.getElementById('brand')!.textContent).toBe('ARCADIA STATION');
    expect(document.querySelector('.kicker')!.textContent).toBe('WELCOME ABOARD');
    const head = document.querySelector('.headline')!;
    expect(head.getAttribute('role')).toBe('heading');
    expect(head.getAttribute('aria-level')).toBe('1');
    expect(head.innerHTML).toBe('ARCADIA<br>STATION');
    values.room.set({ id: null, status: 'loading', progress: 0, label: '' } as RoomStatus);
    await settle();
    flush();
    expect(hud().classList.contains('hidden')).toBe(true);
    expect(document.querySelector('.kicker')!.textContent).toBe('WELCOME ABOARD');
  });

  it('links each room, marks the current one and enters a room on a plain click only', async () => {
    const { page } = show();
    await ready();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('#hud nav a[data-room]')];
    expect(links.map((a) => [a.dataset.room, a.getAttribute('href')])).toEqual([['lobby', '/?x=1'], ['experience', '/experience/?x=1']]);
    expect(links[0].classList.contains('here')).toBe(true);
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[1].classList.contains('here')).toBe(false);
    expect(links[1].hasAttribute('aria-current')).toBe(false);
    expect(links[1].querySelector('img')).toBeNull();
    links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(page.enter).not.toHaveBeenCalled();
    await userEvent.click(links[1]);
    expect(page.enter).toHaveBeenCalledWith('experience');
  });

  it('links the brand to the Lobby and restores the wide view when already there', async () => {
    const { page, values, focus, setView } = show('experience');
    await ready();
    const logo = hud().querySelector<HTMLAnchorElement>('a.brand')!;
    expect(logo.getAttribute('href')).toBe('/?x=1');
    expect(logo.getAttribute('aria-label')).toContain('Lobby');
    expect(hud().querySelector('[data-room="lobby"]')!.textContent).toBe('Lobby');
    await userEvent.click(logo);
    expect(page.enter).toHaveBeenCalledWith('lobby');
    values.room.set({ id: 'lobby', status: 'ready', progress: 1, label: '' });
    await ready();
    await userEvent.click(logo);
    expect(focus).toHaveBeenCalledWith(null, { travel: false });
    expect(setView).toHaveBeenCalledWith('wide');
    expect(page.enter).toHaveBeenCalledTimes(1);
  });

  it('sets the camera view from its buttons and follows the view of the Station', async () => {
    const { setView, values } = show();
    await ready();
    const group = document.querySelector<HTMLElement>('#hud nav [role="group"]')!;
    expect(group.getAttribute('aria-label')).toBe('Camera view');
    const wide = document.querySelector<HTMLElement>('#hud nav [data-view="0"]')!;
    const close = document.querySelector<HTMLElement>('#hud nav [data-view="1"]')!;
    expect([wide.textContent, close.textContent]).toEqual(['WIDE', 'THE OCULUS']);
    expect([wide.tagName, wide.getAttribute('aria-keyshortcuts'), wide.title]).toEqual(['BUTTON', 'V', 'V']);
    expect([wide.getAttribute('aria-pressed'), close.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    await userEvent.click(close);
    flush();
    await settle();
    expect(setView).toHaveBeenCalledTimes(1);
    expect(setView).toHaveBeenLastCalledWith('close');
    expect([wide.getAttribute('aria-pressed'), close.getAttribute('aria-pressed')]).toEqual(['false', 'true']);
    values.view.set('wide');
    flush();
    await settle();
    expect(wide.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(wide);
    expect(setView).toHaveBeenCalledTimes(2);
    expect(setView).toHaveBeenLastCalledWith('wide');
  });

  it('moves through the rooms of the nav with Up and Down, and leaves Left and Right to the tour', async () => {
    const { setView } = show();
    await ready();
    const links = [...document.querySelectorAll<HTMLElement>('#hud nav a[data-room]')];
    const seen: Array<[string, boolean]> = [];
    const spy = (e: KeyboardEvent) => seen.push([e.key, e.defaultPrevented]);
    addEventListener('keydown', spy);
    try {
      links[0].focus();
      await userEvent.keyboard('{ArrowDown}');
      expect(document.activeElement).toBe(links[1]);
      await userEvent.keyboard('{ArrowDown}');
      expect(document.activeElement).toBe(links[0]);
      await userEvent.keyboard('{ArrowUp}');
      expect(document.activeElement).toBe(links[1]);
      document.querySelector<HTMLElement>('#hud nav [data-view="0"]')!.focus();
      await userEvent.keyboard('{ArrowRight}');
      flush();
      await settle();
    } finally {
      removeEventListener('keydown', spy);
    }
    expect(seen).toEqual([['ArrowDown', true], ['ArrowDown', true], ['ArrowUp', true], ['ArrowRight', false]]);
    expect(setView).not.toHaveBeenCalled();
  });

  it('writes the data as text, never as markup', async () => {
    show('experience');
    await ready();
    expect([...document.querySelectorAll('#hud img')].map((el) => el.getAttribute('src'))).toEqual(['/arcadia.svg']);
    expect(document.querySelectorAll('#hud b:not(footer b, .selection button > b, .selection a > b)').length).toBe(0);
    expect(document.querySelector('#hud [onerror]')).toBeNull();
    expect(document.querySelector('.kicker')!.textContent).toBe('ROUTE' + MARKUP);
    expect(document.querySelector('.headline')!.textContent).toBe('THE MAP' + MARKUP);
    expect(document.querySelector('#hud nav a[data-room="experience"]')!.textContent).toBe('EXPERIENCE' + MARKUP);
    expect(document.querySelector('#hud > footer div')!.textContent).toBe('STOPS SIX' + MARKUP);
    expect((window as { __xss?: number }).__xss).toBeUndefined();
  });

  it('shows the lines with live values, and hides the line when the room has none', async () => {
    const { values } = show();
    await ready();
    const sub = document.querySelector<HTMLElement>('.sub')!;
    expect(sub.hidden).toBe(false);
    const live = sub.querySelector<HTMLElement>('span[data-live="utc"]')!;
    expect(sub.textContent!.startsWith('EARTH TIME ')).toBe(true);
    expect(live.textContent).toMatch(/^\d\d:\d\d:\d\d$/);
    values.room.set({ id: 'experience', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await ready();
    expect(sub.hidden).toBe(true);
    expect(sub.textContent).toBe('');
  });

  it('counts the volumes in the facts', async () => {
    show('lobby', 1);
    await ready();
    expect([...document.querySelectorAll('#hud > footer > div:not(.hint)')].map((d) => d.textContent)).toEqual(['DECK ONE', 'SHELF 1 VOLUME']);
    cleanup();
    show('lobby', 4);
    await ready();
    expect(document.querySelectorAll('#hud > footer > div')[1].textContent).toBe('SHELF 4 VOLUMES');
  });

  it("focuses the room's pick from its button, or reads the address of the room", async () => {
    const first = show('lobby');
    await ready();
    const cta = await vi.waitFor(() => { const b = document.querySelector<HTMLButtonElement>('.hero > button.cta'); expect(b).not.toBeNull(); return b!; });
    expect(cta.textContent).toBe('LOOK AROUND');
    await userEvent.click(cta);
    expect(first.focus).toHaveBeenCalledWith('p1', { travel: false });
    cleanup();
    const second = show('experience');
    await ready();
    await userEvent.click(await vi.waitFor(() => document.querySelector<HTMLButtonElement>('.hero .cta')!));
    expect(second.page.readPost).toHaveBeenCalledWith('/experience/');
    expect(second.focus).not.toHaveBeenCalled();
  });

  it('gives the general hint until the first inspection, and the hint of the room until its map is turned', async () => {
    const { values } = show();
    await ready();
    const how = () => document.querySelector('#hud .hint .how')!.textContent;
    const hint = () => document.querySelector('#hud .hint')!;
    expect(how()).toBe(matchMedia('(hover: none)').matches ? 'TAP A THING' : 'POINT AT A THING');
    expect(hint().querySelector('small')!.textContent).toBe('Earth imagery: test');
    dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
    flush();
    expect(how()).toBe('TAP A THING');
    dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }));
    flush();
    expect(how()).toBe('POINT AT A THING');
    values.room.set({ id: 'experience', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await ready();
    expect(how()).toBe('DRAG THE MAP');
    expect(hint().querySelector('small')).toBeNull();
    values.focused.set({ pick: 'p1' } as unknown as Focused);
    flush();
    await settle();
    expect(how()).toBe('DRAG THE MAP');
    expect(hud().classList.contains('inspecting')).toBe(true);
    values.hintTurnDone.set(true);
    flush();
    await settle();
    expect(how()).toBe('');
    expect(hint().classList.contains('gone')).toBe(true);
    values.hintTurnDone.set(false);
    values.focused.set(null);
    values.room.set({ id: 'lobby', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await ready();
    expect(how()).toBe('');
    expect(hud().classList.contains('inspecting')).toBe(false);
  });

  it('keeps a room-specific hint until the linked object is selected in that room', async () => {
    const { values, page } = show();
    const path = '/portfolio/robot-scene-memory/';
    const how = () => document.querySelector('#hud .hint .how')!.textContent;
    await ready();
    page.content.rooms.experience.hint = { until: path, pointer: 'FIND THE CLOCK', touch: 'FIND THE CLOCK' };
    values.picks.set([{ ...values.picks.get()[0], path }]);
    values.focused.set({ pick: 'p1' } as unknown as Focused);
    flush();
    values.focused.set(null);
    values.room.set({ id: 'experience', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await ready();
    expect(how()).toBe('FIND THE CLOCK');
    values.focused.set({ pick: 'p1' } as unknown as Focused);
    flush();
    values.focused.set(null);
    flush();
    expect(how()).toBe('');
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { values } = show();
      await ready();
      await userEvent.click(document.querySelector<HTMLElement>('#hud nav [data-view="1"]')!);
      flush();
      values.room.set({ id: 'experience', status: 'ready', progress: 1, label: '' } as RoomStatus);
      await ready();
      await settle();
    }, { scenario: 'hud' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
