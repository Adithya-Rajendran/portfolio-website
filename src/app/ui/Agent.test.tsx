// Component tests of the agent bridge: the snapshot, the allowed and refused steps, the marks on links that leave the site, and the switch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import type { Content, RoomStatus, StationPick } from '../../engine/types.ts';
import { agentLater } from '../agent/later.ts';
import { unmarked } from '../agent/policy.ts';
import { Things } from '../components/Things.tsx';
import type { PageCalls } from '../state/page.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation, rectAt } from '../test/fake-station.ts';
import { AGENT_GLOBAL, STATION_REF, connect, start } from './Agent.tsx';
import { SegmentedControl } from './SegmentedControl.tsx';
import { Button } from './Button.tsx';
import { Listbox } from './Listbox.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

interface Bridge {
  snapshot(): Array<Record<string, unknown>>;
  act(input: { steps: Array<{ ref: string; action: string; args?: unknown[] }> }): Promise<{ ok: boolean; error?: { step: number; message: string } }>;
}

const PICKS: StationPick[] = [
  { id: 'door', name: 'ATRIUM', verb: 'ENTER', kind: 'door', canRead: false },
  { id: 'log', name: 'CAPTAIN LOG', verb: 'READ', kind: 'terminal', canRead: true },
];

const content = (enabled: boolean): Content => ({
  brand: 'TEST', credit: '', reader: {}, display: { hint: {} }, agent: { enabled },
  rooms: { lobby: { nav: 'HOME' }, library: { nav: 'LIBRARY' } } as unknown as Content['rooms'],
});

const bridge = () => (window as unknown as Record<string, Bridge | undefined>)[AGENT_GLOBAL];
const tick = () => new Promise((yes) => setTimeout(yes, 20));

let drop: (() => void) | null = null;
afterEach(() => { drop?.(); drop = null; cleanup(); document.querySelectorAll('[data-test-link]').forEach((el) => el.remove()); });

function fakePage(fake: ReturnType<typeof fakeStation>) {
  const enter = vi.fn((id: string) => fake.values.room.set({ id, status: 'ready', progress: 1, label: '' } as RoomStatus));
  const page = { content: content(true), enter, readPost: vi.fn(), urlFor: (id: string) => `/${id}/`, fail: vi.fn() } as unknown as PageCalls;
  return { page, enter };
}

async function show(ask: (words: string) => boolean = vi.fn(() => false)) {
  const fake = fakeStation();
  const closeReader = vi.fn(() => fake.values.reader.set({ state: 'closed', url: null, title: null, phone: false }));
  Object.assign(fake.station, { closeReader });
  fake.read.mockImplementation((id?: string) => { fake.values.reader.set({ state: 'open', url: `/blog/${id}/`, title: null, phone: false }); return true; });
  fake.back.mockImplementation(() => fake.values.focused.set(null));
  fake.values.picks.set(PICKS);
  fake.rects.set('door', rectAt(100, 200, 80, 120));
  fake.rects.set('log', rectAt(600, 220, 60, 40));
  const { page, enter } = fakePage(fake);
  const setView = vi.fn();
  const choose = vi.fn();
  const leave = vi.fn();
  render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <Things />
      <Listbox label="Catalogue volumes" choices={[{ label: 'FIRST' }, { label: 'SECOND' }]} current={0} onChoose={choose} />
      <div data-agent-confirm="Opens a page on another site"><Button onClick={leave}>ELSEWHERE</Button></div>
      <SegmentedControl label="Camera view" value="wide" choices={[{ value: 'wide', label: 'WIDE' }, { value: 'close', label: 'CLOSE' }]} onChange={setView} />
    </StationContext>
  ));
  drop = connect(fake.station, page, ask);
  await settle();
  flush();
  return { ...fake, closeReader, page, enter, setView, choose, leave, ask, agent: bridge()! };
}

describe('the agent bridge', () => {
  it('reads the rooms and the things of the room through a snapshot', async () => {
    const { agent } = await show();
    expect(agent).toBeTruthy();
    const snap = agent.snapshot();
    const rooms = snap.find((c) => c.component === 'station');
    expect(rooms).toMatchObject({ value: 'lobby', actions: ['enter', 'close'] });
    expect(rooms?.items).toEqual([{ value: 'lobby', label: 'HOME' }, { value: 'library', label: 'LIBRARY' }]);
    const things = snap.find((c) => c.component === 'scene-picks');
    expect(things).toMatchObject({ label: 'Room things' });
    expect(things?.actions).toEqual(expect.arrayContaining(['inspect', 'read']));
    expect(things?.items).toEqual([{ value: 'door', label: 'Lobby · ATRIUM: ENTER' }, { value: 'log', label: 'All notes · CAPTAIN LOG: READ' }]);
  });

  it('gives the element of the station no role and no name, so a screen reader does not meet it', async () => {
    await show();
    const el = document.querySelector('[data-agent-station]')!;
    expect(el).not.toBe(null);
    for (const attr of ['role', 'aria-label', 'aria-labelledby', 'tabindex']) expect(el.getAttribute(attr), attr).toBe(null);
    expect(el.childElementCount).toBe(0);
  });

  it('inspects a thing, opens a reading, closes it and moves to another room', async () => {
    const { agent, focus, read, closeReader, back, enter, values } = await show();
    const seen = await agent.act({ steps: [{ ref: 'Room things', action: 'inspect', args: ['CAPTAIN LOG: READ'] }] });
    expect(seen.ok, JSON.stringify(seen.error)).toBe(true);
    expect(focus).toHaveBeenCalledWith('log');
    const opened = await agent.act({ steps: [{ ref: 'Room things', action: 'read', args: ['log'] }] });
    expect(opened.ok, JSON.stringify(opened.error)).toBe(true);
    expect(read).toHaveBeenCalledWith('log');
    expect(values.reader.get().state).toBe('open');
    const shut = await agent.act({ steps: [{ ref: STATION_REF, action: 'close' }] });
    expect(shut.ok, JSON.stringify(shut.error)).toBe(true);
    expect(closeReader).toHaveBeenCalledTimes(1);
    expect((await agent.act({ steps: [{ ref: STATION_REF, action: 'close' }] })).ok).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    expect((await agent.act({ steps: [{ ref: STATION_REF, action: 'close' }] })).ok, 'nothing is open to close').toBe(false);
    const moved = await agent.act({ steps: [{ ref: STATION_REF, action: 'enter', args: ['LIBRARY'] }] });
    expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
    expect(enter).toHaveBeenCalledWith('library');
    await settle();
    flush();
    expect(agent.snapshot().find((c) => c.component === 'station')?.value).toBe('library');
  });

  it('says that close failed when the reading stays open', async () => {
    const { agent, closeReader, values } = await show();
    closeReader.mockImplementation(() => {});
    values.reader.set({ state: 'open', url: '/blog/log/', title: null, phone: false });
    const shut = await agent.act({ steps: [{ ref: STATION_REF, action: 'close' }] });
    expect(shut.ok).toBe(false);
    expect(shut.error?.message).toContain('did not close');
  });

  it('refuses an action that its rules do not allow without a dialog, and says so to the agent', async () => {
    const ask = vi.fn(() => true);
    const { agent, setView, choose } = await show(ask);
    const result = await agent.act({ steps: [{ ref: 'Camera view', action: 'setValue', args: ['close'] }] });
    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain('refused');
    expect(setView).not.toHaveBeenCalled();
    const cleared = await agent.act({ steps: [{ ref: 'Catalogue volumes', action: 'clear' }] });
    expect(cleared.ok).toBe(false);
    expect(cleared.error?.message).toContain('refused');
    expect(ask).not.toHaveBeenCalled();
    const chosen = await agent.act({ steps: [{ ref: 'Catalogue volumes', action: 'setValue', args: ['SECOND'] }] });
    expect(chosen.ok, JSON.stringify(chosen.error)).toBe(true);
    expect(choose).toHaveBeenCalledWith(1);
  });

  it('asks a person before a control marked for a person, and refuses it when the person says no', async () => {
    const ask = vi.fn(() => false);
    const { agent, leave } = await show(ask);
    const result = await agent.act({ steps: [{ ref: 'ELSEWHERE', action: 'press' }] });
    expect(result.ok).toBe(false);
    expect(ask).toHaveBeenCalledWith('Allow an agent to do this: Opens a page on another site?');
    expect(result.error?.message).toContain('said no');
    expect(leave).not.toHaveBeenCalled();
    ask.mockImplementation(() => true);
    expect((await agent.act({ steps: [{ ref: 'ELSEWHERE', action: 'press' }] })).ok).toBe(true);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('marks each control that leaves the site for a person, and no link of the site', async () => {
    await show();
    const away = Object.assign(document.createElement('a'), { href: 'https://elsewhere.test/x', textContent: 'AWAY' });
    const home = Object.assign(document.createElement('a'), { href: '/blog/', textContent: 'HOME' });
    const mail = Object.assign(document.createElement('a'), { href: 'mailto:someone', textContent: 'MAIL' });
    for (const a of [away, home, mail]) { a.setAttribute('data-test-link', ''); document.body.append(a); }
    await tick();
    expect(away.getAttribute('data-agent-confirm')).toBe('Opens elsewhere.test');
    expect(mail.getAttribute('data-agent-confirm')).toBe('Opens a mailto: link');
    expect(home.hasAttribute('data-agent-confirm')).toBe(false);
    home.setAttribute('href', 'https://elsewhere.test/');
    await tick();
    expect(home.getAttribute('data-agent-confirm')).toBe('Opens elsewhere.test');
    expect(unmarked(document, location.href)).toEqual([]);
  });

  it('removes the bridge and its element when it is dropped', async () => {
    await show();
    expect(document.querySelector('[data-agent-station]')).not.toBe(null);
    drop?.();
    drop = null;
    expect(bridge()).toBeUndefined();
    expect(document.querySelector('[data-agent-station]')).toBe(null);
  });

  const answers = { 'gives no promise': () => undefined, throws: () => { throw new DOMException('refused', 'InvalidStateError'); } };
  for (const [answer, reply] of Object.entries(answers)) {
    it('stays on the page when the tool interface of the browser ' + answer, async () => {
      const registerTool = vi.fn(reply), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool } });
      try {
        const { agent, enter } = await show();
        expect(registerTool).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith('The agent tools of the browser are unavailable.', expect.anything());
        const moved = await agent.act({ steps: [{ ref: STATION_REF, action: 'enter', args: ['LIBRARY'] }] });
        expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
        expect(enter).toHaveBeenCalledWith('library');
        drop?.();
        drop = null;
        expect(bridge()).toBeUndefined();
        expect(document.querySelector('[data-agent-station]')).toBe(null);
      } finally {
        Reflect.deleteProperty(document, 'modelContext');
        warn.mockRestore();
      }
    });
  }
});

describe('the switch of the agent bridge', () => {
  it('loads nothing when content.json does not turn the bridge on', async () => {
    const fake = fakeStation();
    const { page } = fakePage(fake);
    const load = vi.fn(async () => ({ start: () => () => {} }));
    const stop = agentLater(fake.station, page, content(false), load);
    const bare = { ...content(true) } as Content;
    delete bare.agent;
    agentLater(fake.station, page, bare, load)();
    await tick();
    stop();
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the bridge once, after the room is ready and the browser is idle', async () => {
    const fake = fakeStation();
    const { page } = fakePage(fake);
    fake.values.room.set({ id: 'lobby', status: 'loading', progress: 0, label: '' } as RoomStatus);
    const off = vi.fn();
    const made = vi.fn(() => off);
    const load = vi.fn(async () => ({ start: made }));
    const stop = agentLater(fake.station, page, content(true), load);
    await tick();
    expect(load).not.toHaveBeenCalled();
    fake.values.room.set({ id: 'lobby', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await vi.waitFor(() => expect(made).toHaveBeenCalledTimes(1), { timeout: 6000 });
    fake.values.room.set({ id: 'library', status: 'loading', progress: 0, label: '' } as RoomStatus);
    fake.values.room.set({ id: 'library', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    expect(off).toHaveBeenCalledTimes(1);
  });

  it('starts the bridge from its own file, and stops it', async () => {
    const fake = fakeStation();
    const { page } = fakePage(fake);
    const stop = start(fake.station, page);
    expect(bridge()).toBeTruthy();
    stop();
    expect(bridge()).toBeUndefined();
  });

  it('reports a start that fails, and leaves no rejection for the page', async () => {
    const fake = fakeStation();
    const { page } = fakePage(fake);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled = vi.fn((event: PromiseRejectionEvent) => event.preventDefault());
    addEventListener('unhandledrejection', unhandled);
    try {
      const stop = agentLater(fake.station, page, content(true), async () => ({ start: () => { throw new Error('refused'); } }));
      await vi.waitFor(() => expect(error).toHaveBeenCalledWith('The agent bridge did not start: Error: refused'), { timeout: 6000 });
      await tick();
      expect(unhandled).not.toHaveBeenCalled();
      stop();
    } finally {
      removeEventListener('unhandledrejection', unhandled);
      error.mockRestore();
    }
  });

  it('loads nothing when it is stopped before the browser is idle', async () => {
    const fake = fakeStation();
    const { page } = fakePage(fake);
    const load = vi.fn(async () => ({ start: () => () => {} }));
    agentLater(fake.station, page, content(true), load)();
    await new Promise((yes) => setTimeout(yes, 300));
    expect(load).not.toHaveBeenCalled();
  });
});
