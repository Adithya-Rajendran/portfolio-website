// End-to-end spec of the page layer: the scripts each state of the page may load, the buttons of the things, the reader region and the demo
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import type { Page } from '@playwright/test';

const EAGER = ['index', 'preload-helper', 'regions', 'shell', 'port', 'main', 'content', 'station'];
const AT_REST = [...EAGER, 'Things', 'use-primitive', 'announce', 'roving-focus'];
const READING = [...AT_REST, 'Reader'];
const DEMO = [...AT_REST, 'Demo', 'use-primitive', 'announce'];

const stem = (path: string) => path.split('/').pop()!.replace(/-[\w-]{8}\.js$/, '').replace(/\.(js|ts|tsx)$/, '');

function scripts(page: Page) {
  const seen = new Set<string>();
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.resourceType() === 'script' && /^https?:$/.test(url.protocol)) seen.add(stem(url.pathname));
  });
  return () => [...seen].sort();
}

const outside = (seen: string[], allowed: string[]) => seen.filter((s) => !allowed.includes(s));

async function ready(page: Page, room = 'lobby') {
  await page.waitForFunction((id) => (window as any).__lobby?.mode().room === id && !!document.querySelector('#loader.done'), room, { timeout: 120_000 });
}

test.describe('page layer', () => {
  test('loads only the eager scripts while the first room loads, and no buttons of the things', async ({ page }) => {
    const seen = scripts(page);
    await page.route('**/assets/**', () => {});
    await page.goto('/');
    await page.waitForFunction(() => !!document.getElementById('cue'), undefined, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as any).__station?.room.get().status ?? 'loading')).not.toBe('ready');
    expect(outside(seen(), EAGER)).toEqual([]);
    expect(seen()).toContain('main');
    expect(await page.locator('[data-slot="scene-picks"]').count(), 'the buttons of the things wait for the room').toBe(0);
  });

  test('loads only the scripts of a room at rest, with the buttons of the things', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(1000);
    expect(outside(seen(), AT_REST)).toEqual([]);
    expect(seen()).toContain('main');
    await page.waitForFunction(() => !!document.querySelector('[data-slot="scene-picks"] button'), undefined, { timeout: 30_000 });
    expect(outside(seen(), AT_REST)).toEqual([]);
    expect(seen()).toContain('Things');
    expect(await page.locator('#reader').evaluate((el) => `${(el as HTMLElement).hidden}:${el.childElementCount}`)).toBe('true:0');
    expect(errors).toEqual([]);
  });

  test('loads the reader region when a reading opens, puts the focus in the text and takes it out on Escape', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/portfolio/');
    await ready(page, 'projects');
    expect(outside(seen(), AT_REST)).toEqual([]);
    const url = await page.evaluate(async () => ((await (await fetch('/portfolio/index.json')).json()).projects[0].url as string));
    await page.evaluate((u) => (window as any).__lobby.reader.read(u), url);
    await page.waitForFunction(() => (window as any).__lobby.reader.state() === 'open', undefined, { timeout: 60_000 });
    expect(outside(seen(), READING)).toEqual([]);
    expect(seen()).toContain('Reader');
    const reader = page.locator('#reader');
    await expect(reader).toHaveAttribute('role', 'region');
    await expect(reader.locator('article.post')).toHaveCount(1);
    await expect(reader).toHaveClass(/open/);
    expect(await page.evaluate(() => document.activeElement?.classList.contains('reader-scroll'))).toBe(true);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as any).__lobby.reader.state() === 'closed');
    await expect(reader).toBeHidden();
    expect(await page.evaluate(() => !!document.activeElement && document.querySelector('#reader')!.contains(document.activeElement))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('loads the links of Contact only in the room that has them', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/contact/');
    await ready(page, 'comms');
    await page.waitForFunction(() => document.querySelectorAll('section#comms a').length === 3, undefined, { timeout: 30_000 });
    expect(outside(seen(), [...AT_REST, 'Contact'])).toEqual([]);
    expect(seen()).toContain('Contact');
    expect(errors).toEqual([]);
  });

  test('draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/?ui=demo');
    await ready(page);
    const group = page.locator('#app').getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    expect(outside(seen(), DEMO)).toEqual([]);
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    await group.getByRole('radio', { name: 'CLOSE' }).click();
    await page.waitForFunction(() => (window as any).__station.view.get() === 'close');
    await expect(group.getByRole('radio', { name: 'CLOSE' })).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__station.setView('wide'));
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
  });
});