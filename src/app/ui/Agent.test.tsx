// Component tests of the agent bridge: the snapshot of the room, the steps that it lets an agent take, the steps that it refuses, and the switch that loads it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { settle } from '@ui-sdk/core/testing';
import type { Content, RoomStatus, StationPick } from '../../engine/types.ts';
import { agentLater } from '../agent/later.ts';
import { Things } from '../components/Things.tsx';
import type { PageCalls } from '../state/page.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation, rectAt } from '../test/fake-station.ts';
import { AGENT_GLOBAL, ROOMS_LABEL, connect } from './Agent.tsx';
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

let drop: (() => void) | null = null;
afterEach(() => { drop?.(); drop = null; cleanup(); });

async function show(ask = vi.fn(() => false)) {
  const fake = fakeStation();
  const closeReader = vi.fn(() => fake.values.reader.set({ state: 'closed', url: null, title: null, phone: false }));
  Object.assign(fake.station, { closeReader });
  fake.read.mockImplementation((id?: string) => { fake.values.reader.set({ state: 'open', url: `/blog/${id}/`, title: null, phone: false }); return true; });
  fake.back.mockImplementation(() => fake.values.focused.set(null));
  fake.values.picks.set(PICKS);
  fake.rects.set('door', rectAt(100, 200, 80, 120));
  fake.rects.set('log', rectAt(600, 220, 60, 40));
  const enter = vi.fn((id: string) => fake.values.room.set({ id, status: 'ready', progress: 1, label: '' } as RoomStatus));
  const page = { content: content(true), enter, readPost: vi.fn(), urlFor: (id: string) => `/${id}/`, fail: vi.fn() } as unknown as PageCalls;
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
  const agent = (window as unknown as Record<string, Bridge>)[AGENT_GLOBAL];
  return { ...fake, closeReader, page, enter, setView, choose, leave, ask, agent };
}

describe('the agent bridge', () => {
  it('reads the rooms and the things of the room through a snapshot', async () => {
    const { agent } = await show();
    expect(agent).toBeTruthy();
    const snap = agent.snapshot();
    const rooms = snap.find((c) => c.component === 'station');
    expect(rooms).toMatchObject({ label: ROOMS_LABEL, value: 'lobby', actions: ['enter', 'close'] });
    expect(rooms?.items).toEqual([{ value: 'lobby', label: 'HOME' }, { value: 'library', label: 'LIBRARY' }]);
    const things = snap.find((c) => c.component === 'scene-picks');
    expect(things).toMatchObject({ label: 'Room things' });
    expect(things?.actions).toEqual(expect.arrayContaining(['inspect', 'read']));
    expect(things?.items).toEqual([{ value: 'door', label: 'ATRIUM: ENTER' }, { value: 'log', label: 'CAPTAIN LOG: READ' }]);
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
    const shut = await agent.act({ steps: [{ ref: ROOMS_LABEL, action: 'close' }] });
    expect(shut.ok, JSON.stringify(shut.error)).toBe(true);
    expect(closeReader).toHaveBeenCalledTimes(1);
    expect((await agent.act({ steps: [{ ref: ROOMS_LABEL, action: 'close' }] })).ok).toBe(true);
    expect(back).toHaveBeenCalledTimes(1);
    const moved = await agent.act({ steps: [{ ref: ROOMS_LABEL, action: 'enter', args: ['LIBRARY'] }] });
    expect(moved.ok, JSON.stringify(moved.error)).toBe(true);
    expect(enter).toHaveBeenCalledWith('library');
    await settle();
    flush();
    expect(agent.snapshot().find((c) => c.component === 'station')?.value).toBe('library');
  });

  it('refuses an action that its rules do not allow, and says so to the agent', async () => {
    const { agent, setView, choose } = await show();
    const result = await agent.act({ steps: [{ ref: 'Camera view', action: 'setValue', args: ['close'] }] });
    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain('refused');
    expect(setView).not.toHaveBeenCalled();
    const cleared = await agent.act({ steps: [{ ref: 'Catalogue volumes', action: 'clear' }] });
    expect(cleared.ok).toBe(false);
    expect(cleared.error?.message).toContain('refused');
    const chosen = await agent.act({ steps: [{ ref: 'Catalogue volumes', action: 'setValue', args: ['SECOND'] }] });
    expect(chosen.ok, JSON.stringify(chosen.error)).toBe(true);
    expect(choose).toHaveBeenCalledWith(1);
  });

  it('asks a person before a control marked for a person, and refuses it when the person says no', async () => {
    const ask = vi.fn(() => false);
    const { agent, leave } = await show(ask);
    const result = await agent.act({ steps: [{ ref: 'ELSEWHERE', action: 'press' }] });
    expect(result.ok).toBe(false);
    expect(ask).toHaveBeenCalledWith('Opens a page on another site');
    expect(result.error?.message).toContain('said no');
    expect(leave).not.toHaveBeenCalled();
    const unknown = await agent.act({ steps: [{ ref: ROOMS_LABEL, action: 'enter', args: ['https://elsewhere.test/'] }] });
    expect(unknown.ok, 'a room that the station does not have is refused').toBe(false);
  });

  it('removes the bridge and its element when it is dropped', async () => {
    await show();
    expect(document.querySelector('[data-agent-station]')).not.toBe(null);
    drop?.();
    drop = null;
    expect((window as unknown as Record<string, unknown>)[AGENT_GLOBAL]).toBeUndefined();
    expect(document.querySelector('[data-agent-station]')).toBe(null);
  });
});

describe('the switch of the agent bridge', () => {
  const page = { content: content(true) } as unknown as PageCalls;

  it('loads nothing when content.json does not turn the bridge on', async () => {
    const fake = fakeStation();
    const load = vi.fn(async () => ({ connect: () => () => {} }));
    const stop = agentLater(fake.station, page, content(false), load);
    await new Promise((yes) => setTimeout(yes, 50));
    const bare = { ...content(true) } as Content;
    delete bare.agent;
    agentLater(fake.station, page, bare, load)();
    stop();
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the bridge once, after the room is ready and the page is idle', async () => {
    const fake = fakeStation();
    fake.values.room.set({ id: 'lobby', status: 'loading', progress: 0, label: '' } as RoomStatus);
    const off = vi.fn();
    const made = vi.fn(() => off);
    const load = vi.fn(async () => ({ connect: made }));
    const stop = agentLater(fake.station, page, content(true), load);
    await new Promise((yes) => setTimeout(yes, 50));
    expect(load).not.toHaveBeenCalled();
    fake.values.room.set({ id: 'lobby', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await vi.waitFor(() => expect(made).toHaveBeenCalledTimes(1), { timeout: 6000 });
    fake.values.room.set({ id: 'library', status: 'loading', progress: 0, label: '' } as RoomStatus);
    fake.values.room.set({ id: 'library', status: 'ready', progress: 1, label: '' } as RoomStatus);
    await new Promise((yes) => setTimeout(yes, 50));
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    expect(off).toHaveBeenCalledTimes(1);
  });
});
