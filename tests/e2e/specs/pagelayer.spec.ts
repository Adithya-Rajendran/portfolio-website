// End-to-end spec of the page layer: the scripts that each state of the page may load, the reader region, and the demo behind its switch
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import type { Page } from '@playwright/test';

const AT_REST = ['index', 'preload-helper', 'regions', 'shell', 'port', 'main', 'content', 'station'];
const READING = [...AT_REST, 'Reader', 'use-primitive', 'announce'];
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
  test('loads only the scripts of a room at rest, with no part of UI SDK', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(1000);
    expect(outside(seen(), AT_REST)).toEqual([]);
    expect(seen()).toContain('main');
    expect(await page.locator('#app').evaluate((el) => [...el.children].map((c) => `${c.id}:${(c as HTMLElement).hidden}:${c.childElementCount}`))).toEqual(['reader:true:0']);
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
