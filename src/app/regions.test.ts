// Unit tests of the list of regions that Solid draws.
import { describe, expect, it } from 'vitest';
import { REGIONS, SOLID, anyDrawn, drawn, wantsPage } from './regions.ts';

describe('regions', () => {
  it('names the regions of the page-layer plan', () => {
    expect([...REGIONS]).toEqual(['hud', 'bar', 'picks', 'reader', 'contact', 'cover', 'addresses']);
  });

  it('draws only the regions in SOLID', () => {
    for (const region of REGIONS) expect(drawn(region)).toBe(SOLID.has(region));
    for (const region of SOLID) expect(REGIONS).toContain(region);
    expect(anyDrawn()).toBe(SOLID.size > 0);
  });

  it('loads the page layer for a drawn region or for the demo switch', () => {
    expect(wantsPage('demo')).toBe(true);
    expect(wantsPage(null)).toBe(anyDrawn());
    expect(wantsPage('other')).toBe(anyDrawn());
  });
});
