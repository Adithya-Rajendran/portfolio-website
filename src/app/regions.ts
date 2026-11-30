// The regions of the page, and the regions that Solid draws instead of the legacy shell.
export const REGIONS = ['hud', 'bar', 'picks', 'reader', 'contact', 'cover', 'addresses'] as const;

export type Region = (typeof REGIONS)[number];

export const SOLID: ReadonlySet<Region> = new Set<Region>([]);

export const drawn = (region: Region): boolean => SOLID.has(region);

export const anyDrawn = (): boolean => SOLID.size > 0;

export const wantsPage = (ui: string | null): boolean => anyDrawn() || ui === 'demo';
