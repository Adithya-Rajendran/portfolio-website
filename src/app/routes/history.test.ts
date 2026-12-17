// Unit test that no source file but the adapter of the router calls pushState or replaceState.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';
import { savedReading, savedStop, saveReading, stationHistory } from './history.ts';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(js|ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

test('only src/app/routes/history.ts writes the history of the browser', () => {
  const writers = files(SRC).filter((f) => /\b(pushState|replaceState)\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f).replaceAll('\\', '/'));
  expect(writers).toEqual(['app/routes/history.ts']);
});

test('a saved reader belongs only to its entry and leaves other browser state intact', () => {
  const browser = {
    state: { key: 'initial' },
    replaceState: vi.fn((state) => { browser.state = state; }),
    pushState: vi.fn(),
  };
  vi.stubGlobal('history', browser);
  try {
    const place = { url: '/portfolio/', top: 818, link: 4 };
    saveReading(place);
    expect(savedReading('/portfolio/')).toEqual(place);
    expect(savedReading('/portfolio/homelab/')).toBeNull();
    expect(savedReading('/about/')).toBeNull();
    expect(browser.replaceState).toHaveBeenCalledWith({ key: 'initial', arcadiaReader: place }, '');
    expect(browser.pushState).not.toHaveBeenCalled();
    saveReading(null, { room: 'about', pick: 'FIELD BOOK' });
    expect(savedReading('/portfolio/')).toBeNull();
    expect(savedStop('about')).toBe('FIELD BOOK');
    expect(savedStop('projects')).toBeNull();
    saveReading(place);
    expect(savedStop('about')).toBeNull();
    saveReading(null);
    expect(browser.state).toEqual({ key: 'initial' });
    expect(savedReading('/portfolio/')).toBeNull();
    saveReading(place);
    stationHistory();
    expect(savedReading('/portfolio/')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
