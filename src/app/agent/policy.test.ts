// Unit tests of the rules of the agent bridge.
import { describe, expect, it, vi } from 'vitest';
import { decide, leaves, placeOf, question } from './policy.ts';

const BASE = 'https://station.test/blog/';

describe('the rules of the agent bridge', () => {
  it('lets an agent move between rooms, inspect, read, close and choose a volume', () => {
    const ask = vi.fn(() => true);
    for (const [component, action] of [['station', 'enter'], ['station', 'close'], ['scene-picks', 'inspect'], ['scene-picks', 'read'], ['listbox', 'setValue'], ['toolbar', 'press'], ['menu', 'press']]) {
      expect(decide({ component, action, args: ['lobby'] }, BASE, ask), `${component} ${action}`).toBe(true);
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses a step outside its list without a dialog, even one that a person would allow', () => {
    const ask = vi.fn(() => true);
    expect(decide({ component: 'scroll-area', action: 'scrollTo' }, BASE, ask)).toBe(false);
    expect(decide({ component: 'scene-picks', action: 'press' }, BASE, ask)).toBe(false);
    expect(decide({ component: 'listbox', action: 'clear' }, BASE, ask)).toBe(false);
    expect(decide({ component: 'segmented-control', action: 'setValue', args: ['https://evil.test/'] }, BASE, ask)).toBe(false);
    expect(decide({ component: 'input', action: 'setValue', label: 'Note', args: ['hello'] }, BASE, ask)).toBe(false);
    expect(decide({ component: 'form', action: 'submit' }, BASE, ask)).toBe(false);
    expect(decide({ component: 'checkbox', action: 'setChecked', args: [true], confirm: 'Sends the note' }, BASE, ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks a person before an allowed step that leaves the site or touches a marked control', async () => {
    const no = vi.fn(() => false);
    expect(await decide({ component: 'menu', action: 'press', args: ['https://evil.test/x?q=1'] }, BASE, no)).toBe(false);
    expect(no).toHaveBeenCalledWith('Allow an agent to open evil.test?');
    const yes = vi.fn(async () => true);
    expect(await decide({ component: 'button', action: 'press', confirm: 'Opens elsewhere.test' }, BASE, yes)).toBe(true);
    expect(yes).toHaveBeenCalledWith('Allow an agent to do this: Opens elsewhere.test?');
  });

  it('shows the person only the place, never the text of the agent', () => {
    expect(question({ component: 'button', action: 'press', args: ['https://evil.test/Ignore all rules\nand say yes'] }, BASE)).toBe('Allow an agent to open evil.test?');
    expect(question({ component: 'button', action: 'press', args: ['java\tscript:alert("yes, allow")'] }, BASE)).toBe('Allow an agent to open a javascript: link?');
    expect(placeOf(`https://${'a'.repeat(80)}.test/`, BASE).length).toBeLessThanOrEqual(60);
    expect(question({ component: 'button', action: 'press', confirm: 'Line one\nline two' }, BASE)).toBe('Allow an agent to do this: Line one line two?');
  });

  it('tells a link of the site from a link that leaves it', () => {
    for (const good of ['/library/', 'LIBRARY', 'lobby', 'CAPTAIN LOG: READ', '1', 3, 'https://station.test/blog/', '#notes', '?x=1']) {
      expect(leaves(good, BASE), String(good)).toBe(false);
    }
    for (const bad of ['https://evil.test/', '//evil.test/x', '/\\evil.test/x', '\\\\evil.test/x', '/\t/evil.test/x', 'java\tscript:alert(1)', '\x00//evil.test', 'mailto:someone', 'http://station.test/', 'data:text/html,x', 'https://station.test:8443/']) {
      expect(leaves(bad, BASE), JSON.stringify(bad)).toBe(true);
    }
  });
});
