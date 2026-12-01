// Component tests of the inspect bar: the toolbar, the ways of a door, the list of choices, READ, the keys it keeps, the area it covers and the Solid diagnostics.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page as view, userEvent } from 'vitest/browser';
import { render, cleanup } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { checkPattern, settle } from '@ui-sdk/core/testing';
import { captureArtifact, expectNoDiagnostics, expectNoSilentHolds } from '@solidjs/diagnostics';
import type { Content, Focused, StationPick } from '../../engine/types.ts';
import { ContentContext } from '../state/content.ts';
import { StationContext, stationState } from '../state/station.ts';
import { fakeStation, focusedOn } from '../test/fake-station.ts';
import { Bar } from './Bar.tsx';
import { CHOICES_LABEL, TOOLS_LABEL } from './InspectBar.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const CONTENT = { reader: { readThis: 'Read what this shows' } } as unknown as Content;
const TERMINAL: StationPick = { id: 'terminal', name: 'CATALOGUE', verb: 'CHOOSE', kind: 'terminal', canRead: false };
const DOOR: StationPick = { id: 'door', name: 'RING LINE', verb: '3 STOPS', kind: 'door', canRead: false };
const STUDY: StationPick = { id: 'study', name: 'STUDY', verb: 'READ', kind: 'exhibit', canRead: true };
const VOLUMES = [{ label: 'First', sub: 'MAY 1' }, { label: 'Second', sub: 'MAY 2' }, { label: 'Third' }];

const terminal = (more: Partial<Focused> = {}) => focusedOn(TERMINAL, { list: true, options: VOLUMES, readLabel: 'READ', tour: { index: 1, count: 4 }, ...more });

function show() {
  const fake = fakeStation();
  const view = render(() => (
    <StationContext value={{ station: fake.station, state: stationState(fake.station) }}>
      <ContentContext value={CONTENT}>
        <Bar />
      </ContentContext>
    </StationContext>
  ));
  return { ...fake, view };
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

beforeEach(async () => { await view.viewport(1280, 720); });
afterEach(cleanup);

describe('Bar', () => {
  it('stays hidden with no thing in focus, and shows the name, the toolbar and the count of the tour', async () => {
    const { values } = show();
    await ready();
    expect(bar().hidden).toBe(true);
    expect(document.getElementById('named')?.getAttribute('aria-live')).toBe('polite');
    values.focused.set(terminal());
    await until(() => !!bar().querySelector('[role="toolbar"]'));
    expect(bar().hidden).toBe(false);
    expect(document.getElementById('named')!.textContent).toBe('CATALOGUE');
    expect(document.getElementById('count')!.textContent).toBe('2 / 4');
    const tools = bar().querySelector('[role="toolbar"]')!;
    expect(tools.getAttribute('aria-label')).toBe(TOOLS_LABEL);
    expect([...tools.querySelectorAll('button')].map((b) => b.id)).toEqual(['back', 'prev', 'next']);
    expect(document.getElementById('prev')!.getAttribute('aria-label')).toBe('Previous');
    expect(document.getElementById('next')!.getAttribute('aria-label')).toBe('Next');
    values.focused.set(null);
    await until(() => bar().hidden === true);
  });

  it('passes the toolbar pattern check, steps the tour with its buttons and keeps its arrows from the page', async () => {
    const { values, step, back } = show();
    values.focused.set(terminal());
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
    await userEvent.click(document.getElementById('enter')!);
    expect(read).toHaveBeenCalledTimes(2);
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
