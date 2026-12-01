// Unit tests of the rules of the agent bridge.
import { describe, expect, it, vi } from 'vitest';
import { decide, leaves, question } from './policy.ts';

const ORIGIN = 'https://station.test';

describe('the rules of the agent bridge', () => {
  it('lets an agent move between rooms, inspect, read, close and choose a volume', () => {
    const ask = vi.fn(() => true);
    for (const [component, action] of [['station', 'enter'], ['station', 'close'], ['scene-picks', 'inspect'], ['scene-picks', 'read'], ['listbox', 'setValue'], ['toolbar', 'press'], ['menu', 'press']]) {
      expect(decide({ component, action, args: ['lobby'] }, ORIGIN, ask), `${component} ${action}`).toBe(true);
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses the actions that it does not know', () => {
    const ask = vi.fn(() => true);
    expect(decide({ component: 'scroll-area', action: 'scrollTo' }, ORIGIN, ask)).toBe(false);
    expect(decide({ component: 'scene-picks', action: 'press' }, ORIGIN, ask)).toBe(false);
    expect(decide({ component: 'segmented-control', action: 'setValue', args: ['wide'] }, ORIGIN, ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks a person before a link that leaves the site', async () => {
    const no = vi.fn(() => false);
    expect(await decide({ component: 'menu', action: 'press', args: ['https://elsewhere.test/'] }, ORIGIN, no)).toBe(false);
    expect(no).toHaveBeenCalledWith(expect.stringContaining('https://elsewhere.test/'));
    const yes = vi.fn(async () => true);
    expect(await decide({ component: 'button', action: 'press', args: ['mailto:someone'] }, ORIGIN, yes)).toBe(true);
    expect(yes).toHaveBeenCalledTimes(1);
  });

  it('asks a person before a step on a marked control or one that sends data', () => {
    expect(question({ component: 'button', action: 'press', confirm: 'Sends the note' }, ORIGIN)).toBe('Sends the note');
    expect(question({ component: 'form', action: 'submit' }, ORIGIN)).toContain('send data');
    expect(question({ component: 'input', action: 'setValue', label: 'Note', args: ['hello'] }, ORIGIN)).toContain('"Note"');
    expect(decide({ component: 'form', action: 'submit' }, ORIGIN, () => false)).toBe(false);
  });

  it('tells a link of the site from a link that leaves it', () => {
    expect(leaves('/library/', ORIGIN)).toBe(false);
    expect(leaves('LIBRARY', ORIGIN)).toBe(false);
    expect(leaves(`${ORIGIN}/blog/`, ORIGIN)).toBe(false);
    expect(leaves('https://elsewhere.test/', ORIGIN)).toBe(true);
    expect(leaves('//elsewhere.test/x', ORIGIN)).toBe(true);
    expect(leaves('mailto:someone', ORIGIN)).toBe(true);
    expect(leaves(3, ORIGIN)).toBe(false);
  });
});
