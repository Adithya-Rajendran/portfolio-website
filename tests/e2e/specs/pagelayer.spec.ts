// End-to-end spec of the page layer: the scripts that each state of the page loads, from an allow-list, and the demo that sets the camera view behind its switch
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const EAGER = ['index', 'preload-helper', 'shell', 'main', 'station'];
const AT_REST = [...EAGER, 'Things', 'use-primitive', 'blob'];

async function ready(page: import('@playwright/test').Page, room = 'lobby') {
  await page.waitForFunction((id) => (window as any).__lobby?.mode().room === id && !!document.querySelector('#loader.done') && (window as any).__lobby.ready() >= 1, room, { timeout: 150_000 });
}

function recordScripts(page: import('@playwright/test').Page) {
  const scripts: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url().startsWith('blob:') ? 'blob' : new URL(r.url()).pathname); });
  return scripts;
}

const chunk = (path: string) => /^\/app\/(.+)-[\w-]{8}\.js$/.exec(path)?.[1] ?? path;

function expectScripts(scripts: string[], allow: string[], need: string[]) {
  const names = [...new Set(scripts.map(chunk))];
  expect(names.filter((n) => !allow.includes(n)), `scripts outside the allow-list: ${names.join(', ')}`).toEqual([]);
  for (const n of need) expect(names, `the page loads ${n}`).toContain(n);
}

test.describe('page layer', () => {
  test('loads only the eager scripts while the first room loads', async ({ page }) => {
    const scripts = recordScripts(page);
    await page.route('**/assets/**', () => {});
    await page.goto('/');
    await page.waitForFunction(() => !!document.getElementById('cue'), undefined, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as any).__station?.room.get().status ?? 'loading')).not.toBe('ready');
    expectScripts(scripts, EAGER, ['index', 'shell', 'main']);
    expect(await page.locator('[data-slot="scene-picks"]').count(), 'the buttons of the things wait for the room').toBe(0);
  });

  test('loads the buttons of the things once the room is ready, and nothing of the demo', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const scripts = recordScripts(page);
    await page.goto('/');
    await ready(page);
    await page.waitForFunction(() => !!document.querySelector('[data-slot="scene-picks"] button'), undefined, { timeout: 30_000 });
    expectScripts(scripts, AT_REST, ['main', 'Things']);
    expect(await page.locator('#app .uidemo').count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test('loads the same scripts on a reading page', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const scripts = recordScripts(page);
    await page.goto(siteData.posts[0].url);
    await ready(page, 'writing');
    await page.waitForFunction(() => !!document.querySelector('[data-slot="scene-picks"] button'), undefined, { timeout: 30_000 });
    expectScripts(scripts, AT_REST, ['main', 'Things']);
    expect(errors).toEqual([]);
  });

  test('draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const scripts = recordScripts(page);
    await page.goto('/?ui=demo');
    await ready(page);
    const group = page.locator('#app').getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    await group.getByRole('radio', { name: 'CLOSE' }).click();
    await page.waitForFunction(() => (window as any).__station.view.get() === 'close');
    await expect(group.getByRole('radio', { name: 'CLOSE' })).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__station.setView('wide'));
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    expectScripts(scripts, [...AT_REST, 'Demo'], ['Demo']);
    expect(errors).toEqual([]);
  });
});
