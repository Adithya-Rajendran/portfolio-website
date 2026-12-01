// End-to-end spec of the page layer: the scripts that each state of the page may load, and the demo that sets the camera view behind its switch
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import type { Page } from '@playwright/test';

const ENTRY = ['index', 'regions', 'preload-helper'];
const STATION = [...ENTRY, 'shell', 'live', 'main', 'web', 'station'];
const HUD_LATER = ['SegmentedControl', 'Button', 'use-primitive', 'announce'];
const DEMO = ['Demo'];

const stem = (path: string) => /^\/app\/(.+?)(?:-[\w-]{8})?\.js$/.exec(path)?.[1] ?? path;

function record(page: Page) {
  const seen: Array<{ stem: string; path: string }> = [];
  const rec = { seen, all: 0 };
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) rec.all++;
    if (r.resourceType() !== 'script' || !/^https?:/.test(r.url())) return;
    const path = new URL(r.url()).pathname;
    seen.push({ stem: stem(path), path });
  });
  return rec;
}

const DONE = () => {
  performance.setResourceTimingBufferSize(100_000);
  addEventListener('DOMContentLoaded', () => {
    const loader = document.getElementById('loader');
    if (!loader) return;
    new MutationObserver(() => { if (loader.classList.contains('done') && (window as any).__doneAt === undefined) (window as any).__doneAt = performance.now(); }).observe(loader, { attributes: true, attributeFilter: ['class'] });
  });
};

const startedBeforeDone = (page: Page) =>
  page.evaluate(() => {
    const at = (window as any).__doneAt as number;
    return performance.getEntriesByType('resource').filter((e) => /\/app\/.+\.js$/.test(new URL(e.name).pathname) && e.startTime < at).map((e) => new URL(e.name).pathname);
  });

const outside = (seen: Array<{ stem: string }>, allowed: string[]) => seen.filter((s) => !allowed.includes(s.stem)).map((s) => s.stem);

async function ready(page: Page) {
  await page.waitForFunction(() => (window as any).__station?.room.get().status === 'ready' && !!document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
}

test.describe('page layer', () => {
  for (const path of ['/', '/portfolio/']) test(`the room at ${path} loads the scripts of the station and of the head-up display, and the parts of UI SDK only after the cover lifts`, async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.addInitScript(DONE);
    const rec = record(page);
    await page.goto(path);
    await ready(page);
    await page.waitForSelector('#hud nav [data-view="1"]', { state: 'attached', timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    const before = (await startedBeforeDone(page)).map((path) => ({ stem: stem(path) }));
    expect(outside(before, STATION), 'scripts before the cover lifts').toEqual([]);
    expect(STATION.filter((s) => s !== 'preload-helper' && !before.some((b) => b.stem === s)), 'the scripts of the station').toEqual([]);
    expect(outside(rec.seen, [...STATION, ...HUD_LATER]), 'scripts after the cover lifts').toEqual([]);
    expect(await page.evaluate(() => performance.getEntriesByType('resource').length), 'every request has a timing entry').toBeGreaterThanOrEqual(rec.all);
    expect(await page.locator('#app #hud').count()).toBe(1);
    expect(errors).toEqual([]);
  });

  test('a page without WebGL 2 stays plain and loads no Solid', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type === 'webgl2' ? null : (get as any).call(this, type, ...rest);
      } as typeof get;
    });
    const rec = record(page);
    await page.goto('/about/');
    await page.waitForFunction(() => document.documentElement.className === '', undefined, { timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    expect(outside(rec.seen, ENTRY), 'scripts of a plain page').toEqual([]);
    expect(await page.locator('#app').evaluate((el) => el.childElementCount)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const rec = record(page);
    await page.goto('/?ui=demo');
    await ready(page);
    const group = page.locator('#app .uidemo').getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    await group.getByRole('radio', { name: 'CLOSE' }).click();
    await page.waitForFunction(() => (window as any).__station.view.get() === 'close');
    await expect(group.getByRole('radio', { name: 'CLOSE' })).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__station.setView('wide'));
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    expect(outside(rec.seen, [...STATION, ...HUD_LATER, ...DEMO]), 'scripts of the demo').toEqual([]);
    expect(errors).toEqual([]);
  });
});
