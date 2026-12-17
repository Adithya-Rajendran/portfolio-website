// Component tests of the region of the room's things: the lock, the cue, the buttons of the first frame, and the Solid diagnostics.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page as view, userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, RoomStatus, StationPick } from '../../engine/types.ts';
import { PageContext, type PageCalls } from '../state/page.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation, rectAt } from '../test/fake-station.ts';
import { Hud } from './Hud.tsx';
import { Picks, quietMarks, type PicksMirror } from './Picks.tsx';
import { covers } from './Things.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const CUE = { pointer: 'CLICK TO BROWSE', touch: 'TAP TO BROWSE' };
const PICKS: StationPick[] = [
  { id: 'door', name: 'ATRIUM', verb: 'ENTER', kind: 'door', canRead: false },
  { id: 'terminal', name: 'CATALOGUE', verb: 'BROWSE', kind: 'terminal', canRead: false, cue: CUE },
];
const NEXT: StationPick[] = [
  { id: 'p4', name: 'THE BOOK ON THE TABLE', verb: 'READ', kind: 'thing', canRead: false },
  { id: 'p5', name: 'ATRIUM', verb: 'ENTER', kind: 'door', canRead: false },
];

function show() {
  const fake = fakeStation();
  fake.values.picks.set(PICKS);
  fake.rects.set('door', rectAt(100, 200, 80, 120));
  fake.rects.set('terminal', rectAt(600, 220, 60, 40));
  const mirror: PicksMirror = { state: quietMarks };
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <Picks mirror={mirror} />
    </StationContext>
  ));
  return { ...fake, mirror, view };
}

async function ready() {
  await settle();
  flush();
}

async function until(test: () => boolean) {
  for (let i = 0; i < 100 && !test(); i++) await ready();
  return test();
}

const proxy = (id: string) => document.querySelector<HTMLElement>(`[data-slot="scene-picks"] [data-pick="${id}"]`);

const LOCK = '<div id="lock" aria-hidden="true" hidden><div class="lock-box"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div><div class="lock-tag"><span class="lock-name"></span><span class="lock-verb"></span></div></div>';

beforeEach(() => { document.documentElement.classList.add('station'); document.body.insertAdjacentHTML('afterbegin', LOCK); });
afterEach(() => { cleanup(); document.getElementById('lock')?.remove(); document.documentElement.classList.remove('station'); });

describe('Picks', () => {
  it('shows the lock on the thing under the pointer, and drops it for the thing in focus', async () => {
    const { values, frame, focus, mirror } = show();
    await ready();
    values.wideAtRest.set(false);
    values.pointed.set('door');
    frame();
    expect(mirror.state().lock).toEqual({ name: 'ATRIUM', verb: 'ENTER', rect: [100, 200, 80, 120] });
    const lock = document.getElementById('lock')!;
    expect(lock.hidden).toBe(false);
    expect(lock.classList.contains('on')).toBe(true);
    expect(lock.getAttribute('aria-hidden')).toBe('true');
    expect(lock.querySelector('.lock-name')?.textContent).toBe('ATRIUM');
    focus('door');
    frame();
    expect(mirror.state().lock).toBe(null);
    expect(lock.classList.contains('on')).toBe(false);
  });

  it('shows a cue for a target too small for a pin, defers to the lock and retires the cue after inspection', async () => {
    const { values, rects, frame, focus, mirror } = show();
    rects.set('terminal', rectAt(600, 220, 10, 10));
    await ready();
    frame();
    const cue = document.getElementById('cue')!;
    expect(mirror.state().cue?.name).toBe('CATALOGUE');
    expect([CUE.pointer, CUE.touch]).toContain(mirror.state().cue?.words);
    expect(mirror.state().cue?.rect).toEqual([600, 220, 10, 10]);
    expect(cue.classList.contains('first')).toBe(true);
    expect(mirror.state().lock).toBe(null);
    values.pointed.set('door');
    frame();
    expect(mirror.state().lock?.name).toBe('ATRIUM');
    expect(mirror.state().cue).toBe(null);
    values.pointed.set(null);
    frame();
    expect(mirror.state().cue?.name).toBe('CATALOGUE');
    (cue.querySelector('.lock-tag') as HTMLElement).click();
    expect(focus).toHaveBeenLastCalledWith('terminal', { travel: false });
    frame();
    expect(mirror.state().cue).toBe(null);
    focus(null);
    frame();
    expect(mirror.state().cue).toBe(null);
  });

  it('places the room buttons on the first frame without a duplicate cue', async () => {
    const { frame, mirror } = show();
    await ready();
    expect(proxy('door')).not.toBeNull();
    frame();
    expect(proxy('door')!.style.transform).toBe('translate(100px, 200px)');
    expect(proxy('terminal')!.dataset.pin).toBe('name');
    expect(mirror.state().cue).toBeNull();
  });

  it('gives the keyboard a button for each thing, and the lock follows the button in focus', async () => {
    const { frame, focus, mirror } = show();
    expect(await until(() => { frame(); return !!proxy('terminal'); })).toBe(true);
    const group = document.querySelector('[data-slot="scene-picks"]')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Room things');
    expect([...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Lobby · ATRIUM: ENTER', 'All notes · CATALOGUE: BROWSE']);
    frame();
    expect(proxy('door')!.style.transform).toBe('translate(100px, 200px)');
    await userEvent.tab();
    expect(document.activeElement).toBe(proxy('door'));
    frame();
    expect(mirror.state().lock?.name).toBe('ATRIUM');
    expect(mirror.state().cue).toBe(null);
    await userEvent.keyboard('{ArrowRight}');
    await ready();
    expect(document.activeElement).toBe(proxy('terminal'));
    frame();
    expect(mirror.state().lock?.name).toBe('CATALOGUE');
    await userEvent.keyboard('{Enter}');
    await ready();
    expect(focus).toHaveBeenLastCalledWith('terminal');
    expect(proxy('terminal')!.getAttribute('aria-pressed')).toBe('true');
    frame();
    expect(mirror.state().lock).toBe(null);
  });

  it('gives the tab stop to the first thing of the next room, also while no thing of it shows', async () => {
    const { values, rects, frame } = show();
    expect(await until(() => { frame(); return !!proxy('terminal'); })).toBe(true);
    frame();
    await userEvent.tab();
    expect(document.activeElement).toBe(proxy('door'));
    (document.activeElement as HTMLElement).blur();
    values.picks.set(NEXT);
    frame();
    const stops = () => [...document.querySelectorAll<HTMLElement>('[data-slot="scene-picks"] button')].filter((b) => b.getAttribute('tabindex') === '0').map((b) => b.dataset.pick);
    expect(await until(() => !!proxy('p5') && !proxy('door'))).toBe(true);
    frame();
    expect(await until(() => stops().join() === 'p4'), `the stops are ${stops().join()}`).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(proxy('p4'));
    await userEvent.keyboard('{ArrowRight}');
    await ready();
    expect(document.activeElement).toBe(proxy('p5'));
    rects.set('p5', rectAt(300, 200, 80, 60));
    frame();
    await ready();
    expect(document.activeElement).toBe(proxy('p5'));
    expect(stops()).toEqual(['p5']);
  });

  it('puts the mark of a thing in focus that is not on the screen clear of the brand, controls and room actions, on a phone upright and on its side', async () => {
    const words: Content = await (await fetch('/content.json')).json();
    const sheets = ['/src/styles/tokens.css', '/src/styles/base.css'].map((href) => Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    await Promise.all(sheets.map((link) => new Promise((done, fail) => { link.onload = done; link.onerror = fail; document.head.append(link); })));
    expect(getComputedStyle(document.documentElement).getPropertyValue('--edge')).not.toBe('');
    const rooms = Object.keys(words.rooms);
    for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) {
      await view.viewport(w, h);
      for (const room of rooms) {
        const fake = fakeStation();
        fake.values.room.set({ id: room, status: 'ready', progress: 1, label: '' } as RoomStatus);
        fake.values.picks.set(NEXT);
        Object.assign(fake.station, { volumesCount: 12 });
        const page: PageCalls = { content: words, enter: vi.fn(), readPost: vi.fn(), urlFor: () => '/', fail: vi.fn() };
        const shown = render(() => (
          <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
            <PageContext value={page}>
              <Hud />
              <Picks mirror={{ state: quietMarks }} />
            </PageContext>
          </StationContext>
        ));
        await vi.waitFor(() => { fake.frame(); flush(); expect(proxy('p4')).not.toBeNull(); expect(!words.rooms[room as keyof typeof words.rooms].cta || !!document.querySelector('#hud .hero .cta')).toBe(true); });
        proxy('p4')!.focus();
        const mark = proxy('p4')!, at = `${room} at ${w}x${h}`;
        await vi.waitFor(() => {
          fake.frame();
          const r = mark.getBoundingClientRect();
          expect(mark.hasAttribute('data-docked'), at).toBe(true);
          expect(getComputedStyle(mark).opacity, at).toBe('1');
          expect(r.width, at).toBeGreaterThan(90);
          expect(r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h, `${at}: ${JSON.stringify(r)}`).toBe(true);
          const hit = covers().filter((c) => c.left < r.right + 5 && c.right > r.left - 5 && c.top < r.bottom + 5 && c.bottom > r.top - 5);
          expect(hit, `${at}: the mark ${JSON.stringify(r)} covers ${JSON.stringify(hit)}`).toEqual([]);
          for (const el of document.querySelectorAll('#hud > header, #hud .instruments, #hud .hero > *')) {
            const rect = el.getBoundingClientRect();
            if (rect.width && rect.height) expect(covers().some((b) => b.x === rect.x && b.y === rect.y), at).toBe(true);
          }
          expect(covers().length, at).toBeGreaterThanOrEqual(2);
        }, { timeout: 3000 });
        shown.unmount();
      }
    }
    for (const link of sheets) link.remove();
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { frame } = show();
      await until(() => { frame(); return !!proxy('door'); });
      frame();
      await userEvent.tab();
      await userEvent.keyboard('{ArrowRight}');
      await ready();
      frame();
    }, { scenario: 'room things' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
