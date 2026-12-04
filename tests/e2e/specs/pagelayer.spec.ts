// End-to-end spec of the page layer: the scripts each state of the page may load, the head-up display, the buttons of the things, the reader region and the demo
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import type { Page } from '@playwright/test';

const ENTRY = ['index', 'preload-helper', 'plain', 'dev'];
const EAGER = [...ENTRY, 'boot', 'engine', 'port', 'main', 'content', 'station', 'live', 'web'];
const COVER = ['Progress', 'use-primitive', 'name-check-stub', 'events'];
const THINGS = ['Things', 'use-primitive', 'input-source', 'announce', 'roving-focus', 'elements', 'events', 'collection', 'env'];
const HUD_LATER = ['Button', 'button', 'action', 'form'];
const BRIDGE = ['Agent', 'match', 'platform'];
const ROUTER = ['Router'];
const AT_REST = [...EAGER, ...COVER, ...THINGS, ...HUD_LATER, ...ROUTER, ...BRIDGE];
const INSPECTING = [...AT_REST, 'InspectBar', 'button', 'field-context', 'name-check-stub'];
const READING = [...INSPECTING, 'Reader', 'views', 'pointer', 'tabbable', 'Toast', 'popup', 'attrs', 'keyboard'];
const DEMO = [...AT_REST, 'Demo', 'field-context', 'hologram'];
const ROOM_THINGS = ['hologram', 'drone', 'routemap', 'comms'];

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
const thingsOf = (seen: string[]) => seen.filter((s) => ROOM_THINGS.includes(s));

const DONE = () => {
  performance.setResourceTimingBufferSize(100_000);
  const P = WebGL2RenderingContext.prototype as any, w = window as any;
  for (const name of ['drawElements', 'drawArrays']) {
    const draw = P[name];
    P[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (w.__introAt === undefined && w.__lobby?.ready() > 0) w.__introAt = performance.now();
      return draw.apply(this, args);
    };
  }
  new MutationObserver(() => { if (document.querySelector('#loader.done') && (window as any).__doneAt === undefined) (window as any).__doneAt = performance.now(); }).observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });
};

const startedBeforeIntro = (page: Page) =>
  page.evaluate(() => {
    const at = (window as any).__introAt as number;
    return performance.getEntriesByType('resource').filter((e) => /\/app\/.+\.js$/.test(new URL(e.name).pathname) && e.startTime < at).map((e) => new URL(e.name).pathname);
  });

const startedBeforeDone = (page: Page) =>
  page.evaluate(() => {
    const at = (window as any).__doneAt as number;
    return performance.getEntriesByType('resource').filter((e) => /\/app\/.+\.js$/.test(new URL(e.name).pathname) && e.startTime < at).map((e) => new URL(e.name).pathname);
  });

async function ready(page: Page, room = 'lobby') {
  await page.waitForFunction((id) => (window as any).__lobby?.mode().room === id && !!document.querySelector('#loader.done'), room, { timeout: 120_000 });
}

test.describe('page layer', () => {
  test('loads only the eager scripts and the progress of the cover while the first room loads, and no buttons of the things', async ({ page }) => {
    const seen = scripts(page);
    await page.route('**/assets/**', () => {});
    await page.goto('/');
    await page.waitForFunction(() => !!document.getElementById('cue'), undefined, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as any).__station?.room.get().status ?? 'loading')).not.toBe('ready');
    expect(outside(seen(), [...EAGER, ...COVER])).toEqual([]);
    expect(seen()).toContain('main');
    expect(await page.locator('[data-slot="scene-picks"]').count(), 'the buttons of the things wait for the room').toBe(0);
  });

  for (const [path, room, thing] of [['/', 'lobby', ['hologram']], ['/portfolio/', 'projects', []]] as const) {
    test(`the room at ${path} loads only the scripts of a room at rest, with the buttons of the things, the button of UI SDK of the head-up display after the cover lifts, and the router and the agent bridge after the opening starts`, async ({ page }, info) => {
      const errors = attachErrorCollector(page);
      await page.addInitScript(DONE);
      const seen = scripts(page);
      await page.goto(path);
      await ready(page, room);
      await page.waitForFunction(() => !!document.querySelector('[data-slot="scene-picks"] button') && !!document.querySelector('#hud nav [data-view="1"]'), undefined, { timeout: 30_000 });
      await page.waitForTimeout(1000);
      await page.waitForLoadState('networkidle');
      const before = [...new Set((await startedBeforeDone(page)).map(stem))];
      expect(outside(before, [...EAGER, ...COVER, ...THINGS, ...thing]), 'scripts before the cover lifts').toEqual([]);
      expect(before, 'the page layer').toContain('main');
      expect(before, 'the agent bridge waits until the cover lifts').not.toContain('Agent');
      expect(outside(seen(), [...AT_REST, ...thing]), 'scripts of a room at rest').toEqual([]);
      expect(thingsOf(seen()), 'only the code of the room\'s own thing').toEqual([...thing]);
      expect(seen()).toContain('Things');
      await expect.poll(seen, { message: 'the router after the cover lifts', timeout: 15_000 }).toContain('Router');
      await expect.poll(seen, { message: 'the agent bridge after the cover lifts', timeout: 15_000 }).toContain('Agent');
      if (info.project.name !== 'reduced') {
        const early = [...new Set((await startedBeforeIntro(page)).map(stem))];
        expect(early, 'no router before the opening starts').not.toContain('Router');
        expect(early, 'no agent bridge before the opening starts').not.toContain('Agent');
      }
      expect(before, 'no router before the cover lifts').not.toContain('Router');
      expect(await page.locator('#app #hud').count()).toBe(1);
      expect(await page.locator('#reader').evaluate((el) => `${(el as HTMLElement).hidden}:${el.childElementCount}`)).toBe('true:0');
      expect(errors).toEqual([]);
    });
  }

  test('a page without WebGL 2 stays plain and loads no Solid', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type === 'webgl2' ? null : (get as any).call(this, type, ...rest);
      } as typeof get;
    });
    const seen = scripts(page);
    await page.goto('/about/');
    await page.waitForFunction(() => document.documentElement.className === '', undefined, { timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    expect(outside(seen(), ENTRY), 'scripts of a plain page').toEqual([]);
    expect(await page.locator('#app').evaluate((el) => el.childElementCount)).toBe(0);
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
    expect(seen()).toContain('views');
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
    expect(outside(seen(), [...AT_REST, 'comms', 'Contact'])).toEqual([]);
    expect(thingsOf(seen()), 'only the code of the room\'s own thing').toEqual(['comms']);
    expect(seen()).toContain('Contact');
    expect(errors).toEqual([]);
  });

  test('draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto('/?ui=demo');
    await ready(page);
    const group = page.locator('#app .uidemo').getByRole('radiogroup', { name: 'Camera view' });
    await expect(group).toBeVisible();
    expect(outside(seen(), DEMO), 'scripts of the demo').toEqual([]);
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    await group.getByRole('radio', { name: 'CLOSE' }).click();
    await page.waitForFunction(() => (window as any).__station.view.get() === 'close');
    await expect(group.getByRole('radio', { name: 'CLOSE' })).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__station.setView('wide'));
    await expect(group.getByRole('radio', { name: 'WIDE' })).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
  });
});
