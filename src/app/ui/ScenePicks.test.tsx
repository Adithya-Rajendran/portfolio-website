// Component tests of the scene-picks primitive: one tab stop, arrows by position, Enter that inspects and then reads, and the announcements.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@ui-sdk/core/testing';
import type { SpatialRect } from '@ui-sdk/core';
import { freeSpot, scenePicks, type SceneThing } from './ScenePicks.tsx';

(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const THINGS: SceneThing[] = [
  { id: 'a', name: 'ALPHA', verb: 'OPEN' },
  { id: 'b', name: 'BETA', verb: 'READ' },
  { id: 'c', name: 'GAMMA', verb: 'ENTER' },
];
const box = (x: number, y: number): SpatialRect => ({ left: x, top: y, right: x + 40, bottom: y + 30 });
const MARKUP = `<root aria-label="Room things">${THINGS.map((t) => `<item as="button" value="${t.id}" name="${t.name}" verb="${t.verb}"></item>`).join('')}</root>`;

let unmount: (() => void) | null = null;
afterEach(() => { unmount?.(); unmount = null; });

function setup(readable = new Set(['b']), voiced = false) {
  const rects = new Map<string, SpatialRect | null>([['a', null], ['b', box(100, 100)], ['c', box(300, 100)]]);
  let tick: (() => void) | null = null;
  const onValueChange = vi.fn();
  const onRead = vi.fn((id: string) => readable.has(id));
  const view = mount(scenePicks, {
    things: THINGS,
    onValueChange,
    rectOf: (id: string) => rects.get(id) ?? null,
    onFrame: (fn: () => void) => { tick = fn; return () => { tick = null; }; },
    canRead: (id: string) => readable.has(id),
    onRead,
    voiced: () => voiced,
  }, MARKUP);
  unmount = view.unmount;
  const item = (id: string) => view.part('item', id)!;
  const press = (id: string, key: string) => {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    item(id).dispatchEvent(ev);
    return ev;
  };
  return { view, rects, item, press, onValueChange, onRead, frame: () => tick?.() };
}

describe('scene-picks', () => {
  it('names each thing by its name and verb, and marks the thing in focus', async () => {
    const { view, item } = setup();
    expect(view.root.getAttribute('role')).toBe('group');
    expect(view.root.getAttribute('aria-label')).toBe('Room things');
    expect(THINGS.map((t) => item(t.id).getAttribute('aria-label'))).toEqual(['ALPHA: OPEN', 'BETA: READ', 'GAMMA: ENTER']);
    view.api.inspect('c');
    await view.settle();
    expect(view.announced).toContain('GAMMA: ENTER');
    expect(item('c').getAttribute('aria-pressed')).toBe('true');
    expect(item('b').getAttribute('aria-pressed')).toBe('false');
  });

  it('gives the one tab stop to the first thing that shows, and moves by position with the arrows', async () => {
    const { view, item, press } = setup();
    await view.keys('Tab');
    expect(document.activeElement).toBe(item('b'));
    expect(item('a').getAttribute('tabindex')).toBe('-1');
    const right = press('b', 'ArrowRight');
    await view.settle();
    expect(right.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(item('c'));
    expect(view.announced, 'the move of focus reads the name; no live region says it again').toEqual([]);
    const edge = press('c', 'ArrowRight');
    expect(edge.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(item('c'));
    const up = press('c', 'ArrowUp');
    expect(up.defaultPrevented).toBe(true);
    const view_ = press('c', 'v');
    expect(view_.defaultPrevented, 'V goes on to the page, which switches the view').toBe(false);
    expect(document.activeElement).toBe(item('c'));
  });

  it('inspects on the first Enter and reads on the second', async () => {
    const { view, item, onValueChange, onRead } = setup();
    await view.keys('Tab');
    await view.keys('Enter');
    expect(onValueChange).toHaveBeenLastCalledWith('b', expect.objectContaining({ reason: 'item-press' }));
    expect(onRead).not.toHaveBeenCalled();
    expect(view.announced).toContain('BETA: READ');
    await view.settle();
    expect(view.state.value).toBe('b');
    expect(item('b').getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(item('b'));
    await view.keys('Enter');
    expect(onRead).toHaveBeenCalledWith('b');
    expect(view.announced).toContain('Reading BETA');
  });

  it('does nothing on a second Enter on a thing with nothing to read', async () => {
    const { view, item, press, onValueChange, onRead } = setup();
    await view.keys('Tab');
    press('b', 'ArrowRight');
    expect(document.activeElement).toBe(item('c'));
    await view.keys('Enter');
    await view.settle();
    const said = view.announced.length;
    await view.keys('Enter');
    await view.settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onRead).not.toHaveBeenCalled();
    expect(view.announced.length).toBe(said);
  });

  it('says nothing on inspect while the page speaks the name itself', async () => {
    const { view } = setup(new Set(['b']), true);
    view.api.inspect('c');
    await view.settle();
    expect(view.announced).toEqual([]);
    expect(view.state.value).toBe('c');
  });

  it('refuses to read a thing with nothing to read, and changes nothing', () => {
    const { view, onValueChange, onRead } = setup();
    expect(() => view.api.read('c')).toThrow('"GAMMA" has nothing to read.');
    expect(onValueChange).not.toHaveBeenCalled();
    expect(onRead).not.toHaveBeenCalled();
    expect(view.state.items).toEqual(['a', 'b', 'c']);
    expect(view.api.items()).toEqual([
      { value: 'a', label: 'ALPHA: OPEN' },
      { value: 'b', label: 'BETA: READ' },
      { value: 'c', label: 'GAMMA: ENTER' },
    ]);
  });

  it('places each button over its thing in a frame, parks the ones that do not show, and moves focus off a thing that goes', async () => {
    const { view, rects, item, frame } = setup();
    frame();
    expect(item('b').style.transform).toBe('translate(100px, 100px)');
    expect(item('b').style.width).toBe('40px');
    expect(item('a').style.transform).toBe('translate(-9999px, -9999px)');
    await view.keys('Tab');
    expect(document.activeElement).toBe(item('b'));
    rects.set('b', null);
    frame();
    await view.settle();
    expect(item('b').style.transform).toBe('translate(-9999px, -9999px)');
    expect(document.activeElement).toBe(item('c'));
    rects.set('c', null);
    frame();
    await view.settle();
    expect(document.activeElement, 'with no thing on the screen, focus stays in the group').toBe(item('c'));
    expect(item('c').tabIndex).toBe(0);
    rects.set('b', box(100, 100));
    frame();
    await view.settle();
    expect(document.activeElement, 'and goes to a thing that shows again').toBe(item('b'));
  });

  it('finds the lowest free strip of the screen where the whole mark fits, else the lowest strip of 96 px, clear of the given boxes', () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
    expect(freeSpot(200, 30, [], 800, 600)).toEqual([16, 554, 200]);
    expect(freeSpot(200, 30, [box(0, 500, 800, 600)], 800, 600)).toEqual([16, 462, 200]);
    expect(freeSpot(200, 30, [box(0, 500, 300, 600)], 800, 600)).toEqual([308, 554, 200]);
    expect(freeSpot(200, 30, [box(0, 0, 600, 600)], 800, 600)).toEqual([608, 554, 176]);
    expect(freeSpot(200, 30, [box(0, 400, 600, 600)], 800, 600), 'a higher strip where the whole name fits comes before a narrow strip').toEqual([16, 362, 200]);
    expect(freeSpot(200, 30, [box(0, 0, 700, 600)], 800, 600)).toBe(null);
  });

  it('starts at the first thing when the camera hides the group after Escape', async () => {
    const { view, rects, item, frame } = setup();
    await view.keys('Tab');
    await view.keys('End');
    await view.keys('Escape');
    await view.settle();
    expect(item('c').tabIndex).toBe(0);
    const outside = document.activeElement;
    expect(view.root.contains(outside)).toBe(false);
    rects.clear();
    frame();
    await view.settle();
    expect(document.activeElement).toBe(outside);
    expect(THINGS.map((t) => item(t.id).tabIndex)).toEqual([0, -1, -1]);
    await view.keys('Tab');
    expect(document.activeElement).toBe(item('a'));
  });

  it('keeps the tab stop on an inspected thing when the keyboard leaves the group', async () => {
    const { view, rects, item, frame } = setup();
    await view.keys('Tab');
    await view.keys('Enter');
    await view.settle();
    item('b').blur();
    rects.clear();
    frame();
    await view.settle();
    expect(view.state.value).toBe('b');
    expect(view.root.contains(document.activeElement)).toBe(false);
    expect(THINGS.map((t) => item(t.id).tabIndex)).toEqual([-1, 0, -1]);
  });

  it('gives the tab stop to the first thing while no thing shows, and moves in the order of the things', async () => {
    const { view, rects, item, press, frame } = setup();
    rects.set('b', null);
    rects.set('c', null);
    frame();
    await view.settle();
    expect(THINGS.map((t) => item(t.id).getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    await view.keys('Tab');
    expect(document.activeElement).toBe(item('a'));
    await view.settle();
    expect(item('a').hasAttribute('data-docked'), 'the thing in focus shows where it can be seen').toBe(true);
    expect(item('a').style.transform).toMatch(/^translate\(16px, [\d.]+px\)$/);
    press('a', 'ArrowRight');
    await view.settle();
    expect(document.activeElement).toBe(item('b'));
    expect(item('b').hasAttribute('data-docked')).toBe(true);
    expect(item('a').hasAttribute('data-docked'), 'a thing that loses focus is parked again').toBe(false);
    expect(item('a').style.transform).toBe('translate(-9999px, -9999px)');
    press('b', 'End');
    await view.settle();
    expect(document.activeElement).toBe(item('c'));
    press('c', 'ArrowUp');
    await view.settle();
    expect(document.activeElement).toBe(item('b'));
  });

  it('lets Escape leave the group when nothing is inspected, and clears what was said', async () => {
    const { view, item } = setup();
    await view.keys('Tab');
    expect(document.activeElement).toBe(item('b'));
    const status = Object.assign(document.createElement('div'), { role: 'status', textContent: 'BETA: READ' });
    const alert = Object.assign(document.createElement('div'), { role: 'alert' });
    for (const [el, kind] of [[status, ''], [alert, 'assertive']] as const) { el.setAttribute('role', el.role!); el.dataset.uiSdkAnnouncer = kind; document.body.append(el); }
    await view.keys('Escape');
    expect(document.activeElement).not.toBe(item('b'));
    expect(status.textContent, 'Escape clears the status region').toBe('');
    expect(alert.isConnected, 'no empty alert is left').toBe(false);
    status.remove();
  });
});
