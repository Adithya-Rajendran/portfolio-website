// The regions of the page, the regions that Solid draws, and the switch that loads the page layer.
export const REGIONS = ['hud', 'bar', 'picks', 'reader', 'contact', 'cover', 'addresses'] as const;

export type Region = (typeof REGIONS)[number];

export const SOLID: ReadonlySet<Region> = new Set<Region>(['hud', 'reader', 'picks', 'contact', 'cover', 'bar']);

export const drawn = (region: Region): boolean => SOLID.has(region);

export const anyDrawn = (): boolean => SOLID.size > 0;

export const wantsPage = (ui: string | null): boolean => anyDrawn() || ui === 'demo';
