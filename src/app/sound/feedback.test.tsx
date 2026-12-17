// Station event cues, interaction guards, opt-in startup, failure and cancellation.
import { afterEach, expect, it, vi } from 'vitest';
import { fakeStation, focusedOn } from '../test/fake-station.ts';
import type { StationPick } from '../../engine/types.ts';
import { soundSwitch, type SoundMode } from './control.ts';
import { connect, listen } from './feedback.ts';
import { idleSeconds } from './score.ts';
import type { Cue } from './tones.ts';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('plays once for each hatch, room, focus and book, stays quiet while reading and stops on exit', () => {
  const { station, values } = fakeStation();
  const played: Cue[] = [];
  const sources: unknown[] = [];
  const quiet = vi.fn();
  const stop = listen(station, (name, where) => { played.push(name); sources.push(where); }, document, quiet);
  const catalog: StationPick = { id: 'catalog', name: 'Library', verb: 'Choose', kind: 'terminal', canRead: false };
  const focused = focusedOn(catalog, { list: true });
  const picking = { ...focused, current: 1, retrieving: true };
  const delivered = { ...picking, retrieving: false, canRead: true };
  const reading = { ...delivered, reads: true, url: '/blog/' };
  try {
    values.picks.set([{ id: 'door', name: 'Door', verb: 'Enter', kind: 'door', canRead: false }]);
    values.pointed.set('door');
    values.room.set({ id: 'lobby', status: 'loading', progress: 0, label: '' });
    values.room.set({ id: null, status: 'loading', progress: .4, label: '' });
    values.view.set('close');
    values.room.set({ id: 'writing', status: 'ready', progress: 1, label: '' });
    values.room.set({ ...values.room.get(), label: 'Writing' });
    values.focused.set(focused);
    values.focused.set({ ...focused, steady: true });
    values.focused.set(picking);
    values.focused.set(delivered);
    values.focused.set(reading);
    values.focused.set({ ...reading, title: 'A note' });
    values.focused.set(delivered);
    values.focused.set(null);
    expect(played).toEqual(['hatch', 'arrive', 'inspect', 'send', 'book', 'back', 'back']);
    expect(sources).toEqual([{ pick: 'door' }, undefined, { pick: 'catalog' }, { pick: null }, { pick: null }, undefined, { pick: 'catalog' }]);
    expect(quiet).toHaveBeenCalled();
  } finally { stop(); }
  values.view.set('wide');
  values.focused.set(focused);
  values.room.set({ ...values.room.get(), id: 'projects' });
  expect(played).toHaveLength(7);
});

it('uses the door chosen from the directory or a marker even after the pointer leaves', () => {
  const { station, values } = fakeStation();
  const door: StationPick = { id: 'door', name: 'Door', verb: 'Enter', kind: 'door', canRead: false };
  values.picks.set([door]);
  const button = document.createElement('button');
  const play = vi.fn();
  document.body.append(button);
  const stop = listen(station, play, document);
  try {
    for (const key of ['object', 'pick']) {
      button.dataset[key] = 'door';
      button.click();
      delete button.dataset[key];
      values.room.set({ ...values.room.get(), status: 'loading' });
      expect(play).toHaveBeenLastCalledWith('hatch', { pick: 'door' });
      values.room.set({ ...values.room.get(), status: 'ready' });
    }
    values.pointed.set('other');
    values.room.set({ ...values.room.get(), status: 'loading' });
    expect(play).toHaveBeenLastCalledWith('hatch', undefined);
  } finally { stop(); button.remove(); }
});

it('sounds a turn only on a drag or wheel action the scene accepts', () => {
  const { station } = fakeStation();
  const scene = document.createElement('canvas');
  scene.id = 'scene';
  scene.className = 'turns';
  document.body.append(scene);
  const play = vi.fn();
  const stop = listen(station, play, document);
  try {
    scene.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1 }));
    const wheel = () => scene.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true }));
    wheel();
    expect(play).not.toHaveBeenCalled();
    scene.onwheel = e => e.preventDefault();
    wheel();
    wheel();
    expect(play).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledWith('turn', undefined);
  } finally { stop(); scene.remove(); }
});

it('respects disabled actions and responds to clicks on nested controls', () => {
  const { station } = fakeStation();
  const root = document.createElement('div');
  root.innerHTML = '<button class="try-clock"><span>Move</span></button><button aria-disabled="true" class="try-study"></button><button class="room-toggle"></button><button class="label-toggle"></button><div id="angles"><div id="experiment"><header><button>Back</button></header><section><button class="read-study">Read</button></section></div></div>';
  document.body.append(root);
  const played: Cue[] = [];
  const stop = listen(station, name => played.push(name), document);
  try {
    root.querySelector('span')!.click();
    root.querySelector<HTMLButtonElement>('.try-study')!.click();
    root.querySelector<HTMLButtonElement>('.room-toggle')!.click();
    root.querySelector<HTMLButtonElement>('.label-toggle')!.click();
    root.querySelector<HTMLButtonElement>('.read-study')!.click();
    root.querySelector<HTMLButtonElement>('header button')!.click();
    expect(played).toEqual(['camera', 'switch', 'switch', 'back']);
  } finally { stop(); root.remove(); }
});

it('does not start on mount and can cancel a pending audio request without a late cue', async () => {
  const { station } = fakeStation();
  const pending = Promise.withResolvers<void>();
  const start = vi.fn(() => pending.promise);
  const close = vi.fn(async () => {});
  vi.stubGlobal('AudioContext', class { resume = start; close = close; });
  const changes: SoundMode[] = [];
  const button = soundSwitch(station, mode => changes.push(mode));
  expect(start).not.toHaveBeenCalled();
  const opening = button.toggle();
  expect(start).toHaveBeenCalledOnce();
  await button.toggle();
  pending.resolve();
  await opening;
  button.dispose();
  expect(changes).toEqual(['starting', 'off']);
  expect(close).toHaveBeenCalledOnce();
});

it('reports blocked audio, closes the context and allows retry', async () => {
  const { station } = fakeStation();
  const close = vi.fn(async () => {});
  vi.stubGlobal('AudioContext', class { async resume() { throw new Error('Blocked'); } close = close; });
  const changes: SoundMode[] = [];
  const button = soundSwitch(station, mode => changes.push(mode));
  await button.toggle();
  await button.toggle();
  expect(changes).toEqual(['starting', 'unavailable', 'starting', 'unavailable']);
  expect(close).toHaveBeenCalledTimes(2);
  button.dispose();
});

it('times out a pending request even when the browser never settles it', async () => {
  vi.useFakeTimers();
  const { station } = fakeStation();
  const pending = Promise.withResolvers<void>();
  const close = vi.fn(async () => {});
  vi.stubGlobal('AudioContext', class { resume = () => pending.promise; close = close; });
  const changes: SoundMode[] = [];
  const button = soundSwitch(station, mode => changes.push(mode));
  const opening = button.toggle();
  vi.advanceTimersByTime(8001);
  pending.reject(new Error('Late failure'));
  await opening;
  expect(changes).toEqual(['starting', 'unavailable']);
  expect(close).toHaveBeenCalledOnce();
  button.dispose();
});

it('suspends on idle, blur, plain pages and reading, and wakes only for room actions', async () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const { values, station } = fakeStation();
  const context = new OfflineAudioContext(2, 24000, 24000);
  const failed = vi.fn(), resume = vi.fn(async () => {}), suspend = vi.fn(async () => {});
  Object.defineProperties(context, { state: { value: 'running' }, resume: { value: resume }, suspend: { value: suspend } });
  const html = document.documentElement, initial = html.className;
  html.className = 'station';
  const stop = connect(context as unknown as AudioContext, station, failed);
  try {
    vi.advanceTimersByTime(1000 * idleSeconds);
    expect(suspend).toHaveBeenCalledOnce();
    values.view.set('close');
    expect(resume).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event('blur'));
    expect(suspend).toHaveBeenCalledTimes(2);
    values.view.set('wide');
    window.dispatchEvent(new Event('focus'));
    expect(resume).toHaveBeenCalledOnce();
    values.view.set('close');
    expect(resume).toHaveBeenCalledTimes(2);
    html.className = 'browse station';
    await Promise.resolve();
    expect(suspend).toHaveBeenCalledTimes(3);
    values.view.set('wide');
    html.className = 'station';
    await Promise.resolve();
    expect(resume).toHaveBeenCalledTimes(2);
    values.view.set('close');
    values.reader.set({ ...values.reader.get(), state: 'scanning' });
    values.view.set('wide');
    values.reader.set({ ...values.reader.get(), state: 'open' });
    values.view.set('close');
    expect(suspend).toHaveBeenCalledTimes(4);
    expect(resume).toHaveBeenCalledTimes(3);
    expect(failed).not.toHaveBeenCalled();
  } finally { stop(); html.className = initial; }
  values.reader.set({ ...values.reader.get(), state: 'closed' });
  values.view.set('wide');
  vi.advanceTimersByTime(15000);
  expect(suspend).toHaveBeenCalledTimes(4);
  expect(resume).toHaveBeenCalledTimes(3);
});

it('stays silent if the window loses focus before the sound module finishes loading', () => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(false);
  const { station, values } = fakeStation();
  const html = document.documentElement, initial = html.className;
  const suspend = vi.fn(async () => {}), resume = vi.fn(async () => {});
  html.className = 'station';
  const stop = connect({ suspend, resume } as unknown as AudioContext, station, vi.fn());
  try {
    values.view.set('close');
    window.dispatchEvent(new Event('focus'));
    expect(suspend).toHaveBeenCalledOnce();
    expect(resume).not.toHaveBeenCalled();
    expect(station.onFrame).not.toHaveBeenCalled();
  } finally { stop(); html.className = initial; }
});
