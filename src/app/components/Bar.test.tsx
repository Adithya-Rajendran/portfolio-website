// Component tests of the inspect bar: the toolbar, the ways of a door, the list of choices, READ, the keys it keeps, the area it covers and the Solid diagnostics.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { page as view, userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { checkPattern, settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, Focused, StationPick } from '../../engine/types.ts';
import { PageContext } from '../state/page.ts';
import { ContentContext } from '../state/content.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation, focusedOn, rectAt } from '../test/fake-station.ts';
import { Bar } from './Bar.tsx';
import { CHOICES_LABEL, TOOLS_LABEL } from './InspectBar.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const CONTENT = { rooms: { lobby: {}, projects: {}, writing: {}, about: {}, experience: {}, comms: {} }, reader: { readThis: 'Read what this shows' } } as unknown as Content;
const TERMINAL: StationPick = { id: 'terminal', name: 'CATALOGUE', verb: 'CHOOSE', kind: 'terminal', canRead: false };
const DOOR: StationPick = { id: 'door', name: 'RING LINE', verb: '3 STOPS', kind: 'door', canRead: false };
const STUDY: StationPick = { id: 'study', name: 'STUDY', verb: 'READ', kind: 'exhibit', canRead: true };
const VOLUMES = [{ label: 'First', sub: 'MAY 1' }, { label: 'Second', sub: 'MAY 2' }, { label: 'Third' }];

const terminal = (more: Partial<Focused> = {}) => focusedOn(TERMINAL, { list: true, options: VOLUMES, readLabel: 'READ', tour: { index: 1, count: 4 }, ...more });

function show() {
  const fake = fakeStation();
  const page = { content: CONTENT, enter: vi.fn(), readPost: vi.fn(), urlFor: (id: string) => '/' + id + '/', fail: vi.fn() };
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <ContentContext value={CONTENT}>
        <PageContext value={page}><Bar /></PageContext>
      </ContentContext>
    </StationContext>
  ));
  return { ...fake, view, page };
}

async function ready() {
  await settle();
  flush();
}

async function until(test: () => boolean) {
  for (let i = 0; i < 200 && !test(); i++) await new Promise((done) => setTimeout(done, 10));
  flush();
  expect(test()).toBe(true);
}

const bar = () => document.getElementById('inspectbar')!;
const option = (i: number) => bar().querySelector<HTMLElement>(`[data-option="${i}"]`)!;

const sheets = ['/src/styles/tokens.css', '/src/styles/base.css'].map((href) => Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
beforeAll(async () => {
  await Promise.all(sheets.map((link) => new Promise((done, fail) => { link.onload = done; link.onerror = fail; document.head.append(link); })));
});
afterAll(() => { for (const link of sheets) link.remove(); });
beforeEach(async () => { await view.viewport(1280, 720); });
afterEach(cleanup);

describe('Bar', () => {
  it('stays hidden with no thing in focus, and shows the name, the toolbar and the count of the tour', async () => {
    const { values } = show();
    await ready();
    expect(bar().hidden).toBe(true);
    expect(document.getElementById('named')?.getAttribute('aria-live')).toBe('polite');
    values.focused.set(focusedOn(STUDY, { tour: { index: 1, count: 4 } }));
    await until(() => !!bar().querySelector('[role="toolbar"]'));
    expect(bar().hidden).toBe(false);
    expect(document.getElementById('named')!.textContent).toBe('STUDY');
    expect(document.getElementById('count')!.textContent).toBe('2 / 4');
    expect(bar().querySelector('.room-stop')!.textContent).toBe('Stop 2 / 4');
    const tools = bar().querySelector('[role="toolbar"]')!;
    expect(tools.getAttribute('aria-label')).toBe(TOOLS_LABEL);
    expect([...tools.querySelectorAll('button')].map((b) => b.id)).toEqual(['back', 'prev', 'next']);
    expect(document.getElementById('prev')!.getAttribute('aria-label')).toBe('Previous room stop');
    expect(document.getElementById('next')!.getAttribute('aria-label')).toBe('Next room stop');
    values.focused.set(null);
    await until(() => bar().hidden === true);
  });

  it('passes the toolbar pattern check, steps the tour with its buttons and keeps its arrows from the page', async () => {
    const { values, step, back } = show();
    values.focused.set(focusedOn(STUDY));
    await until(() => !!document.getElementById('next'));
    await checkPattern(bar().querySelector<HTMLElement>('[role="toolbar"]')!, 'toolbar');
    const page = vi.fn();
    addEventListener('keydown', page);
    document.getElementById('back')!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await ready();
    expect(document.activeElement?.id).toBe('prev');
    expect(page).not.toHaveBeenCalled();
    removeEventListener('keydown', page);
    await userEvent.click(document.getElementById('next')!);
    await userEvent.click(document.getElementById('prev')!);
    await userEvent.click(document.getElementById('back')!);
    expect(step.mock.calls).toEqual([[1], [-1]]);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('lists the choices as a list box that moves with Up and Down, chooses with Enter and reads with a second Enter', async () => {
    const { values, choose, read } = show();
    choose.mockImplementation((i: number) => values.focused.set(terminal({ current: i })));
    values.focused.set(terminal());
    await until(() => !!option(2));
    const list = bar().querySelector<HTMLElement>('[role="listbox"]')!;
    expect(list.getAttribute('aria-label')).toBe(CHOICES_LABEL);
    expect(list.parentElement?.id).toBe('ways');
    expect(document.getElementById('ways')!.classList.contains('list')).toBe(true);
    expect(document.getElementById('enter')!.hidden).toBe(true);
    expect(option(0).textContent).toBe('FirstMAY 1');
    await checkPattern(list, 'listbox');
    values.focused.set(terminal());
    await until(() => !option(0).hasAttribute('aria-current') && !option(2).hasAttribute('aria-current'));
    choose.mockClear();
    const page = vi.fn();
    addEventListener('keydown', page);
    option(0).focus();
    await userEvent.keyboard('{ArrowDown}');
    await ready();
    expect(document.activeElement).toBe(option(1));
    expect(choose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    await ready();
    expect(choose).toHaveBeenLastCalledWith(1);
    expect(read).not.toHaveBeenCalled();
    values.focused.set(terminal({ current: 1, canRead: true }));
    await until(() => option(1).getAttribute('aria-current') === 'true');
    expect(document.activeElement).toBe(option(1));
    expect(document.getElementById('enter')!.hidden).toBe(false);
    await userEvent.keyboard('{Enter}');
    await ready();
    expect(read).toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledTimes(1);
    expect(page.mock.calls.filter(([e]) => (e as KeyboardEvent).key === 'Enter')).toEqual([]);
    removeEventListener('keydown', page);
    document.getElementById('enter')!.click();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('lets the visitor read the selected note during the retrieval flight', async () => {
    const { values, read } = show();
    values.picks.set([TERMINAL]);
    values.focused.set(terminal());
    await until(() => !!option(0));
    const titles = () => VOLUMES.filter((_, i) => option(i).offsetHeight > 0);
    expect(titles()).toEqual(VOLUMES);
    expect(bar().querySelector('[role="toolbar"]')).toBeNull();
    expect(bar().querySelector('.holo-light')?.getAttribute('data-edge')).toBe('base');
    expect(document.getElementById('named')!.textContent).toBe('Catalogue');
    values.focused.set(terminal({ current: 0, retrieving: true, canRead: true }));
    await until(() => !!bar().querySelector('.retrieving'));
    const enter = () => document.getElementById('enter')!;
    expect(enter().hidden).toBe(false);
    expect(enter().getAttribute('aria-label')).toBe('Read now');
    expect(titles()).toEqual([VOLUMES[0]]);
    const position = option(0).offsetTop;
    enter().click();
    expect(read).toHaveBeenCalledOnce();
    values.focused.set(terminal({ current: 0, retrieving: false, canRead: true }));
    await ready();
    expect(bar().querySelector('.retrieving')).toBeNull();
    expect(enter().getAttribute('aria-label')).toBe('Read note');
    expect(titles()).toEqual([VOLUMES[0]]);
    expect(option(0).offsetTop).toEqual(position);
  });

  it.each([[390, 844], [844, 390], [320, 480]])('opens folded notes by touch and keyboard at %i × %i', async (width, height) => {
    await view.viewport(width, height);
    const { values, choose, read } = show();
    const options = ['First', 'Second', 'Third', 'Fourth'].map((n) => ({ label: n + ' field note about a long memory pressure experiment', sub: 'MAY 1 · 6 MIN READ' }));
    values.focused.set(terminal({ current: 1, options, canRead: true }));
    await until(() => !!option(3));
    bar().style.setProperty('--edge', '16px');
    const list = bar().querySelector<HTMLElement>('[role="listbox"]')!;
    expect(option(0).offsetHeight).toBe(0);
    await userEvent.click(option(1));
    await until(() => option(0).offsetHeight > 0);
    for (let i = 0; i < options.length; i++) expect(option(i).scrollHeight).toBeLessThanOrEqual(option(i).clientHeight + 1);
    await userEvent.click(option(1));
    await until(() => option(0).offsetHeight === 0);
    option(1).focus();
    await userEvent.keyboard('{ArrowDown}');
    await ready();
    expect(document.activeElement).toBe(option(2));
    expect(option(2).offsetHeight).toBeGreaterThanOrEqual(44);
    await userEvent.keyboard('{PageDown}');
    await ready();
    expect(document.activeElement).toBe(option(3));
    expect(option(3).getBoundingClientRect().bottom).toBeLessThanOrEqual(list.getBoundingClientRect().bottom + 1);
    await userEvent.keyboard('{Home}');
    await ready();
    expect(document.activeElement).toBe(option(0));
    expect(choose).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(choose).toHaveBeenLastCalledWith(0);
  });

  it('offers one way as a button and several stops as a menu', async () => {
    const { values, travel } = show();
    values.focused.set(focusedOn(DOOR, { verb: 'LOUNGE', ways: [{ label: 'LOUNGE', to: 'about' }] }));
    await until(() => !!bar().querySelector('[data-to="about"]'));
    await userEvent.click(bar().querySelector<HTMLElement>('[data-to="about"]')!);
    expect(travel).toHaveBeenLastCalledWith('about');
    values.focused.set(focusedOn(DOOR, { pick: 'ring', ways: [{ label: 'NAVIGATION', to: 'experience' }, { label: 'DOCKS', to: '' }, { label: 'LIBRARY', to: 'writing' }] }));
    await until(() => !!bar().querySelector('.stops'));
    const trigger = bar().querySelector<HTMLElement>('.stops')!;
    expect(trigger.textContent).toContain('3 STOPS');
    await userEvent.click(trigger);
    await until(() => !!bar().querySelector('[role="menu"]'));
    const menu = bar().querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.closest('#ways')).not.toBe(null);
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((m) => m.getAttribute('data-to'))).toEqual(['experience', '', 'writing']);
    await checkPattern(menu, 'menu');
    if (!bar().querySelector('[role="menu"]')) await userEvent.click(trigger);
    await until(() => !!bar().querySelector('[role="menuitem"][data-to="writing"]'));
    await userEvent.click(bar().querySelector<HTMLElement>('[role="menuitem"][data-to="writing"]')!);
    await ready();
    expect(travel).toHaveBeenLastCalledWith('writing');
  });

  it('leaves an open menu with Shift and Tab to the same toolbar button as a closed one', async () => {
    const { values } = show();
    values.focused.set(focusedOn(DOOR, { pick: 'ring', ways: [{ label: 'NAVIGATION', to: 'experience' }, { label: 'LIBRARY', to: 'writing' }] }));
    await until(() => !!bar().querySelector('.stops') && !!document.getElementById('back'));
    const trigger = bar().querySelector<HTMLElement>('.stops')!;
    const leave = async (open: boolean) => {
      trigger.focus();
      if (open) {
        await userEvent.keyboard('{Enter}');
        await until(() => !!document.activeElement?.closest('[role="menu"]'));
      }
      await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
      await until(() => !bar().querySelector('[role="menu"]'));
      return document.activeElement?.id;
    };
    for (const stop of ['back', 'prev']) {
      expect(await leave(false)).toBe(stop);
      expect(await leave(true)).toBe(stop);
      await userEvent.keyboard('{ArrowRight}');
      await ready();
    }
  });

  it('tells the Station the area it covers when it shows and changes, and nothing when it hides', async () => {
    const { values, setCovered } = show();
    values.focused.set(terminal());
    await until(() => setCovered.mock.calls.some(([, r]) => r !== null));
    const rect = setCovered.mock.calls.findLast(([, r]) => r !== null)![1]!;
    const list = option(0).getBoundingClientRect(), back = document.getElementById('back')!.getBoundingClientRect();
    expect(rect.top).toBeLessThanOrEqual(list.top);
    expect(rect.bottom).toBeGreaterThanOrEqual(back.bottom);
    expect(rect.width).toBe(rect.right - rect.left);
    values.focused.set(null);
    await until(() => setCovered.mock.calls.at(-1)![1] === null);
  });

  it('gives the focus back to the bar when a reading closes', async () => {
    const { values } = show();
    values.focused.set(focusedOn(STUDY, { readLabel: 'READ' }));
    await until(() => !!document.getElementById('enter'));
    values.focused.set(focusedOn(STUDY, { pick: 'reads', reads: true, aside: true }));
    await until(() => bar().classList.contains('aside'));
    values.focused.set(focusedOn(STUDY, { readLabel: 'READ' }));
    await until(() => document.activeElement?.id === 'enter');
  });

  it.each([280, 320, 356, 360, 375, 390, 430, 441])('keeps both tour arrows in place when Plans appears at %i px', async (width) => {
    await view.viewport(width, 780);
    const { values } = show();
    const first = { ...STUDY, path: '/portfolio/homelab/' };
    const last = { ...STUDY, id: 'station', path: '/portfolio/personal-website/' };
    values.picks.set([first, last]);
    const select = (item: StationPick) => values.focused.set(focusedOn(item, {
      canRead: true, readLabel: 'READ', backLabel: '←  BACK', tour: { index: item === first ? 3 : 4, count: 5 },
    }));
    select(first);
    await until(() => !!bar().querySelector('#enter:not([hidden])'));
    await document.fonts.ready;
    const bounds = (selector: string) => bar().querySelector(selector)!.getBoundingClientRect();
    const positions = () => ['#prev', '#next'].map((selector) => [bounds(selector).x, bounds(selector).y]);
    const start = positions();
    select(last);
    await until(() => !!bar().querySelector('a.plans'));
    expect(positions()).toEqual(start);
    const row = bounds('#next');
    for (const selector of ['#back', '#prev', '#next', '#enter', 'a.plans']) {
      const target = bounds(selector);
      expect(target.left).toBeGreaterThanOrEqual(0);
      expect(target.right).toBeLessThanOrEqual(innerWidth);
      if (selector === '#back') {
        const label = bounds('#named > span');
        expect(target.left).toBeGreaterThanOrEqual(label.right);
        expect(target.bottom).toBeLessThanOrEqual(row.top);
        expect(Math.abs(target.right - bar().getBoundingClientRect().right)).toBeLessThan(20);
      } else expect(target.top).toBeCloseTo(row.top, 0);
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    }
    select(first);
    await until(() => !bar().querySelector('a.plans'));
    expect(positions()).toEqual(start);
  });

  it('keeps project trials in Fabrication and offers optical controls at the telescope', async () => {
    const { station, values } = show();
    const book = { ...STUDY, id: 'folio', name: 'FIELD BOOK', path: '/about/' };
    const telescope = { ...STUDY, id: 'lens', name: 'TELESCOPE', path: undefined };
    values.room.set({ id: 'about', status: 'ready', label: '', progress: 1 });
    values.picks.set([book, telescope]);
    values.focused.set(focusedOn(book, { canRead: true, readLabel: 'READ' }));
    await until(() => bar().querySelector('#enter')?.getAttribute('aria-label') === 'Read bio');
    expect(bar().querySelector('.field-study')?.getAttribute('href')).toBe('/portfolio/?view=3d');
    const choose = station.choose = vi.fn();
    values.focused.set(focusedOn(telescope, { current: 0 }));
    await until(() => !!bar().querySelector('.magnification'));
    expect(bar().querySelector('.field-study')).toBeNull();
    await userEvent.click(bar().querySelectorAll<HTMLButtonElement>('.magnification button')[2]);
    expect(choose).toHaveBeenCalledWith(2);
    values.focused.set(null);
    await until(() => !bar().querySelector('.magnification'));
  });

  it('opens a clock test with a tracking frame, lets the reader move the camera and returns to the project', async () => {
    const { station, values, frame, read } = show();
    const watch = station.observeClock = vi.fn();
    let at = 0;
    station.clockView = () => ({ at, percent: at * 100, rect: rectAt(75, 185, 150, 110) });
    const item = { ...STUDY, path: '/portfolio/robot-scene-memory/' };
    values.picks.set([item]);
    values.focused.set(focusedOn(item, { rotatable: true, readLabel: 'READ' }));
    await until(() => !!document.querySelector('.try-clock'));
    const launch = document.querySelector<HTMLButtonElement>('.try-clock')!;
    const panel = document.querySelector<HTMLDialogElement>('#clock-test')!;
    const slide = panel.querySelector('input')!;
    await userEvent.click(launch);
    expect(panel.open).toBe(true);
    expect(watch).toHaveBeenLastCalledWith(0);
    expect(slide.getAttribute('aria-valuetext')).toContain('about 0%');
    expect(panel.querySelector<HTMLElement>('.tracked')!.hidden).toBe(false);
    frame(); await ready();
    expect(panel.querySelector('.tracked')!.textContent).toContain('Last seen');
    expect(panel.querySelector('.read-clock')!.textContent).toBe('Read project');
    expect(panel.querySelector('.camera-controls')!.hasAttribute('data-revealed')).toBe(false);
    await userEvent.click(panel.querySelector<HTMLButtonElement>('.move-clock')!);
    expect(watch).toHaveBeenLastCalledWith(1, true);
    at = 1;
    frame(); await ready();
    expect(slide.value).toBe('100');
    expect(panel.querySelector('.tracked')!.textContent).toContain('100% visible');
    expect(panel.querySelector('.read-clock')!.textContent).toBe('Read the pilot');
    expect(panel.querySelector('.camera-controls')!.hasAttribute('data-revealed')).toBe(true);
    slide.value = '42';
    slide.dispatchEvent(new Event('input', { bubbles: true }));
    expect(watch).toHaveBeenLastCalledWith(.42);
    await userEvent.keyboard('{Escape}');
    await until(() => !panel.open);
    expect(watch).toHaveBeenLastCalledWith(null);
    expect(document.activeElement).toBe(launch);
    await userEvent.click(launch);
    panel.dispatchEvent(new Event('close'));
    expect(panel.open, 'a late close from the previous view cannot close the reopened demo').toBe(true);
    expect(watch).toHaveBeenLastCalledWith(0);
    await userEvent.click(panel.querySelector<HTMLButtonElement>('.read-clock')!);
    expect(read).toHaveBeenCalledOnce();
    expect(panel.open).toBe(false);
    await userEvent.click(launch);
    values.focused.set(null);
    await ready();
    expect(watch).toHaveBeenLastCalledWith(null);
    expect(document.querySelector('#clock-test')).toBeNull();
  });

  it('puts the design figures and the module links beside the model, clear of the controls', async () => {
    const { page, values, setCovered } = show();
    const model: StationPick = { ...STUDY, surface: 'projection', path: '/portfolio/personal-website/' };
    values.picks.set([model]);
    values.focused.set(focusedOn(model, { readLabel: 'READ' }));
    await until(() => !!document.getElementById('enter'));
    const stops = document.querySelector<HTMLElement>('.station-stops')!;
    expect(stops.querySelectorAll('a')).toHaveLength(5);
    expect(stops.querySelector('[aria-current]')!.textContent).toContain('Lobby');
    expect(bar().querySelector('.station-data')!.textContent).toContain('224 m');
    const offered = stops.querySelector<HTMLAnchorElement>('a')!;
    expect(offered.getAttribute('href')).toBe('/projects/');
    const open = new MouseEvent('click', { ctrlKey: true, cancelable: true, bubbles: true });
    const stop = (e: Event) => { expect(e.defaultPrevented).toBe(false); e.preventDefault(); };
    window.addEventListener('click', stop, { once: true });
    offered.dispatchEvent(open);
    expect(page.enter).not.toHaveBeenCalled();
    await userEvent.click(offered);
    expect(page.enter).toHaveBeenCalledWith('projects');
    const panel = setCovered.mock.calls.at(-1)![1]!;
    expect(panel.right).toBeLessThan(innerWidth / 2);
    expect(stops.getBoundingClientRect().left).toBeGreaterThan(innerWidth / 2);
    expect(document.getElementById('enter')!.closest('.station-panel')).toBe(bar());
    expect(bar().querySelector('.plans')).toBeTruthy();
    values.focused.set(focusedOn(model, { reads: true }));
    await ready();
    expect(document.querySelector('.station-data, .station-stops')).toBeNull();
  });

  for (const [slug, name] of [
    ['driving-detection-evaluation', 'rover'], ['local-coding-agent-benchmarks', 'compute'],
    ['homelab', 'cloud'], ['personal-website', 'wheel'],
  ]) it('starts, closes, reopens and releases the ' + name + ' experiment', async () => {
    const { station, values, frame, read } = show();
    const showCamera = station.demonstrate = vi.fn();
    const marks = station.annotations = vi.fn(() => [{ x: 130, y: 55 }, { x: 220, y: 110 }]);
    const item = { ...STUDY, path: '/portfolio/' + slug + '/' };
    values.picks.set([item]);
    values.focused.set(focusedOn(item, { rotatable: true, readLabel: 'READ' }));
    await until(() => !!document.querySelector('.try-study'));
    const launch = document.querySelector<HTMLButtonElement>('.try-study')!;
    const panel = document.querySelector<HTMLDialogElement>('#experiment')!;
    expect(panel.dataset.model).toBe(name);
    expect(panel.open).toBe(false);
    await userEvent.click(launch);
    await ready();
    expect(panel.open).toBe(true);
    expect(document.activeElement).toBe(panel.querySelector('[data-first]'));
    expect(showCamera).toHaveBeenCalledWith(expect.objectContaining({ key: name }), expect.any(DOMRect));
    frame();
    await ready();
    expect(marks).toHaveBeenCalledOnce();
    const status = () => panel.querySelector('[role="status"]')!.textContent;
    if (name === 'rover') {
      expect(status()).toContain('26.20');
      expect(panel.querySelector<HTMLElement>('.rover-target')!.style.width).toBe('90px');
      await userEvent.keyboard('{Enter}');
      expect(status()).toContain('27.80');
    } else if (name === 'compute') {
      expect(status()).toContain('4.3 min');
      await userEvent.keyboard('{Enter}');
      expect(status()).toContain('8.7 min');
      expect(panel.querySelectorAll('[data-lit=true]')).toHaveLength(13);
      expect(panel.querySelector('.gpu-label')!.textContent).toContain('40 GiB');
    } else if (name === 'cloud') {
      const buttons = panel.querySelectorAll<HTMLButtonElement>('.chain button');
      await userEvent.click(buttons[2]);
      expect(status()).toContain('MAAS');
      for (const button of buttons) await userEvent.click(button);
      const online = () => panel.querySelector('.rack strong[aria-live="polite"]')!.textContent;
      expect(online()).toContain('7 / 7 online');
      expect(status()).toContain('OpenStack and Ceph');
      expect(document.activeElement).toBe(panel.querySelector('.rebuild'));
      await userEvent.keyboard('{Enter}');
      expect(online()).toContain('6 / 7 online');
      expect(document.activeElement).toBe(panel.querySelector('.fault button'));
      await userEvent.keyboard('{Tab}{Enter}');
      expect(online()).toContain('7 / 7 online');
      expect(status()).toContain('access mode');
      expect(document.activeElement).toBe(panel.querySelector('.rebuild'));
    } else {
      await userEvent.keyboard('{Home}');
      expect(status()).toContain('0.000 g');
      expect(panel.querySelector('#spin-feedback')?.textContent).toContain('At rest');
      await userEvent.click(panel.querySelector<HTMLButtonElement>('.study-switch button')!);
      expect(status()).toContain('1.002 g');
      expect(panel.querySelector('#spin-feedback[data-goal]')?.textContent).toContain('Closest to 1 g');
    }
    await userEvent.keyboard('{Escape}');
    await until(() => !panel.open);
    expect(showCamera).toHaveBeenLastCalledWith(null);
    frame();
    expect(marks).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(launch);
    await userEvent.click(launch);
    await userEvent.click(panel.querySelector<HTMLButtonElement>('.read-study')!);
    expect(read).toHaveBeenCalledOnce();
    expect(panel.open).toBe(false);
    await userEvent.click(launch);
    values.focused.set(null);
    await ready();
    expect(showCamera).toHaveBeenLastCalledWith(null);
    expect(document.getElementById('experiment')).toBeNull();
  });

  it('makes no Solid diagnostics and no silent holds', async () => {
    const { artifact } = await captureArtifact(async () => {
      const { values } = show();
      values.focused.set(terminal());
      await until(() => !!option(0));
      option(2).focus();
      await userEvent.keyboard('{Enter}');
      values.focused.set(terminal({ current: 2, canRead: true }));
      await ready();
      values.focused.set(null);
      await ready();
    }, { scenario: 'inspect bar' });
    expectNoDiagnostics(artifact, { allow: [] });
    expectNoSilentHolds(artifact);
  });
});
