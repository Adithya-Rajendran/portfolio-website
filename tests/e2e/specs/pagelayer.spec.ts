// End-to-end spec of the page layer: the scripts each state of the page may load, the head-up display, the buttons of the things, the reader region and the demo
import { graphicsFallback, ENTRY, expectArrival, expectClearTargets, expectReadAction, pressMarker, viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import type { Page } from '@playwright/test';
import { live } from '../suite.mjs';
import { beacon } from '../fixtures/events.ts';

const SHELL = [...ENTRY, 'later', 'guidance', 'signals', 'streaming', 'frame-pacing', 'studies', 'design', 'figures', 'boot', 'engine', 'three', 'model', 'glb', 'main', 'content', 'station', 'page', 'live', 'web'];
const CONTROLS = [
  'Progress', 'use-primitive', 'name-check-stub', 'events', 'layoutPins', 'input-source', 'announce', 'roving-focus',
  'elements', 'collection', 'env', 'Button', 'button', 'action', 'form', 'InspectBar', 'field-context', 'attrs', 'match',
];
const LOADING = [...SHELL, ...CONTROLS];
const AT_REST = [...LOADING, 'Router', 'Agent', 'platform'];
const READING = [...AT_REST, 'reader', 'machines', 'Reader', 'views', 'pointer', 'tabbable', 'Toast', 'popup', 'keyboard'];
const DEMO = [...AT_REST, 'Demo', 'hologram', 'machines'];
const ROOM_THINGS = ['hologram', 'drone', 'routemap', 'comms', 'machines'];

const stem = (path: string) => path.split('/').pop()!.replace(/-[\w-]{8}\.js$/, '').replace(/\.(js|ts|tsx)$/, '');

function scripts(page: Page) {
  const seen = new Set<string>();
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!beacon(url) && r.resourceType() === 'script' && /^https?:$/.test(url.protocol)) seen.add(stem(url.pathname));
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
      if (w.__introAt === undefined && w.__lobby && w.__station) {
        w.__introAt = performance.now();
        w.__initialView = { view: w.__station.view.get(), ready: w.__lobby.ready(), mode: w.__lobby.mode() };
      }
      return draw.apply(this, args);
    };
  }
  const commit = new MutationObserver(() => {
    if (!document.querySelector('#loader.done')) return;
    commit.disconnect();
    w.__doneAt = performance.now();
    requestAnimationFrame(() => {
      w.__buttons = {
        picks: Array.from(document.querySelectorAll('#app .picks button[data-pick]'), (el) => el.getAttribute('data-pick')),
        cta: document.querySelector('#hud .hero button.cta')?.textContent ?? null,
      };
    });
  });
  commit.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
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
  test('the progress, object controls and inspector prepare before the first room, while the reader stays deferred', async ({ page }) => {
    const seen = scripts(page);
    await page.route('**/assets/**', () => {});
    await page.goto(viewPath('/'));
    await page.waitForFunction(() => !!document.getElementById('cue'), undefined, { timeout: 60_000 });
    await expect.poll(seen, { timeout: 30_000 }).toContain('InspectBar');
    expect(await page.evaluate(() => window.__station?.room.get().status ?? 'loading')).not.toBe('ready');
    expect(outside(seen(), LOADING), 'only controls and room-independent scripts while assets are blocked').toEqual([]);
    expect(seen()).toEqual(expect.arrayContaining(['main', 'engine', 'three']));
    await expect(page.locator('#app [data-slot="scene-picks"]')).toHaveCount(1);
    await expect(page.locator('#app .picks button[data-pick]')).toHaveCount(0);
    await expect(page.locator('#inspectbar')).toBeHidden();
    await expect(page.locator('#reader')).toBeEmpty();
    expect(seen()).not.toContain('Reader');
    expect(seen()).not.toContain('views');
  });

  test('a visitor can read a project from its arrival picture while the room is still downloading', async ({ page, profile, siteData }, info) => {
    const project = siteData.projects.find((item) => item.slug === 'driving-detection-evaluation')!;
    await page.route('**/assets/projects/**', () => {});
    await page.goto(viewPath('/portfolio/'), { waitUntil: 'domcontentloaded' });
    const guide = page.locator('#transit');
    const marker = guide.getByRole('button', { name: 'Detection' });
    await expect(guide.locator('picture[data-ready]')).toHaveCSS('opacity', '1');
    await expect(guide).toHaveRole('region');
    await expect(guide).toHaveAccessibleName('Fabrication bay preview');
    await expect(marker).toHaveAccessibleName('Detection +1.60 KITTI AP');
    await expect(marker.locator('.point-name')).toHaveText(/Detection \+1\.60 KITTI AP/);
    await pressMarker(marker.locator('.point-name'), profile.phone);
    await expectArrival(guide, 'rover', 'Detection', project.title);
    await expect(guide.locator('.arrival-finding')).toContainText('KITTI');
    const read = guide.getByRole('link', { name: /Read project/ });
    await expect(read).toHaveAttribute('href', viewPath(project.url, { view: 'read' }));
    await info.attach('Read before entering', { body: await page.screenshot(), contentType: 'image/png' });
    if (profile.phone) await read.tap(); else await read.click();
    await expect(page).toHaveURL(viewPath(project.url));
    await expect(page.locator('html')).toHaveClass('station');
    await expect(page.locator('#reader.open h1')).toHaveText(project.title);
    await expect(page.locator('#reader.open .post-body')).toContainText('KITTI');
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
    await graphicsFallback(page);
    await expect(page).toHaveURL(viewPath(project.url, { view: 'read' }));
    await expect(page.locator('html')).toHaveClass('browse');
    await expect(page.locator('#page h1')).toHaveText(project.title);
    await expect(page.locator('#page .post-body')).toContainText('KITTI');
  });

  test('a loading-screen marker hands the chosen project to 3D and prepares its article only on standard connections', async ({ page, profile, siteData }, info) => {
    test.setTimeout(360_000);
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    const requested: string[] = [];
    const project = siteData.projects.find((item) => item.slug === 'robot-scene-memory')!;
    const destination = viewPath('/portfolio/');
    const save = profile.still;
    if (save) await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/article.json')) requested.push(path);
    });
    let release!: () => void;
    const held = new Promise<void>((go) => { release = go; });
    await page.route('**/assets/projects/**', async (route) => { await held; await route.continue(); });
    const guide = page.locator('#transit');
    const pins = guide.getByRole('navigation', { name: 'Explore this room' });
    const point = pins.getByRole('button', { name: 'Object memory' });
    const detail = guide.locator('.arrival-selection');
    try {
      await page.goto(destination, { waitUntil: 'domcontentloaded' });
      await expect(pins).toBeVisible();
      const slugs = await pins.locator('[data-target]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-target')).sort());
      expect(slugs).toEqual([...(siteData.content.rooms.projects.exhibits as string[])].sort());
      await expect(pins.locator('.arrival-tip')).toBeVisible();
      await expect(pins.locator('.arrival-tip')).toHaveText(profile.phone ? 'Tap Object memory to find the clock' : 'Choose Object memory to find the clock');
      await expect(guide.locator('picture[data-ready]')).toHaveCSS('opacity', '1');
      await expect(point).toHaveAccessibleName('Object memory 12-photo pilot');
      await expectClearTargets(pins.locator('.point-name'));
      await info.attach('Explore while loading', { body: await page.screenshot(), contentType: 'image/png' });
      await pressMarker(point.locator('.point-name'), profile.phone);
      await expectArrival(detail, 'clock', 'Object memory', project.title);
      await expect(detail.locator('.arrival-finding')).toContainText('Simulated arm · My fixed camera caught the clock 10 times. The detector missed all 10.');
      await expect(detail.getByRole('link', { name: /Read project/ })).toHaveAttribute('href', viewPath(project.url, { view: 'read' }));
      await info.attach('Project available before its 3D model', { body: await page.screenshot(), contentType: 'image/png' });
      if (profile.phone) await detail.getByRole('button', { name: /Back/ }).tap();
      else await page.keyboard.press('Escape');
      await expect(point).toBeFocused();
      await point.press('Enter');
      await expectArrival(detail, 'clock', 'Object memory', project.title);
      await expect(page.locator('#loader')).not.toHaveClass(/done/);
      expect(requested).toEqual([]);
      expect(seen()).not.toContain('Reader');
    } finally {
      release();
    }
    await ready(page, 'projects');
    await expect(guide).toBeHidden();
    await expect(page.locator('#named > span')).toHaveText(project.title);
    await expect(page.locator('#back')).toBeFocused();
    await expectReadAction(page, profile.phone);
    await expect(page.getByRole('button', { name: 'Find the clock' })).toBeVisible();
    expect(seen()).toContain('ClockTest');
    await expect(page).toHaveURL(destination);
    await expect(page.locator('#reader')).toBeHidden();
    if (save) {
      await page.waitForLoadState('networkidle');
      expect(requested).toEqual([]);
      expect(seen()).not.toContain('Reader');
      expect(seen()).not.toContain('views');
    } else {
      await expect.poll(seen).toContain('Reader');
      await expect.poll(seen).toContain('views');
      await expect.poll(() => requested).toEqual([project.url + 'article.json']);
    }
    const read = page.locator('#enter');
    if (profile.phone) await read.tap(); else await read.click();
    await expect(page.locator('#reader article h1')).toHaveText(project.title, { timeout: 120_000 });
    await expect(page).toHaveURL(viewPath(project.url));
    await expect(page.locator('.reader-close')).toBeVisible();
    if (profile.phone) {
      await expect(page.locator('#back')).toBeHidden();
      await page.locator('.reader-close').tap();
    } else await page.keyboard.press('Escape');
    await expect(page.locator('#reader')).toBeHidden();
    await expect(page.locator('#back')).toBeVisible();
    await expect(page.locator('#named > span')).toHaveText(project.title);
    expect(seen(), 'the clock has its own controls').not.toContain('Trials');
    expect(requested, 'opening the project reuses the prepared article').toEqual([project.url + 'article.json']);
    expect(errors).toEqual([]);
  });

  for (const [path, room, thing] of [['/', 'lobby', ['hologram', 'machines']], ['/portfolio/', 'projects', ['machines']]] as const) {
    test(`the room at ${path} starts wide with all its controls and defers its router, bridge and reader`, async ({ page, siteData }, info) => {
      const errors = attachErrorCollector(page);
      await page.addInitScript(DONE);
      const seen = scripts(page);
      await page.goto(path);
      await ready(page, room);
      await expect(page).toHaveURL(path);
      await expect(page.locator('html')).toHaveClass('station');
      await expect(page.locator('#hud a[aria-current="page"]')).toHaveAttribute('href', path);
      await page.waitForFunction(() => !!document.querySelector('[data-slot="scene-picks"] button') && !!document.querySelector('#directory [data-view="1"]'), undefined, { timeout: 30_000 });
      await page.waitForTimeout(1000);
      await page.waitForLoadState('networkidle');
      const before = [...new Set((await startedBeforeDone(page)).map(stem))];
      expect(outside(before, [...LOADING, ...thing]), 'scripts before the cover lifts').toEqual([]);
      expect(seen().filter((part) => ['StudyButton', 'ClockTest', 'Trials'].includes(part)), 'experiments wait for a selected model').toEqual([]);
      expect(before, 'the page layer and both rendering bundles').toEqual(expect.arrayContaining(['main', 'engine', 'three']));
      expect(before, 'the agent bridge waits until the cover lifts').not.toContain('Agent');
      expect(outside(seen(), [...AT_REST, ...thing]), 'scripts of a room at rest').toEqual([]);
      expect(thingsOf(seen()), 'only the code of the room\'s own thing').toEqual([...thing]);
      expect(seen()).toContain('InspectBar');
      expect(seen()).not.toContain('Reader');
      expect(seen()).not.toContain('views');
      await expect.poll(seen, { message: 'the router after the cover lifts', timeout: 15_000 }).toContain('Router');
      await expect.poll(seen, { message: 'the agent bridge after the cover lifts', timeout: 15_000 }).toContain('Agent');
      await page.waitForFunction(() => Number.isFinite((window as any).__introAt));
      const opening = await page.evaluate(() => {
        const w = window as any;
        return { ...w.__initialView, buttons: w.__buttons, liveMs: w.__introAt, coverMs: w.__doneAt };
      });
      await info.attach('first room frame', { body: JSON.stringify(opening), contentType: 'application/json' });
      expect(opening, 'the first live room frame is already wide').toMatchObject({ view: 'wide', ready: 1, mode: { room } });
      const picks = await page.evaluate(() => window.__station!.picks.get().map((pick) => pick.id));
      expect(picks.length, 'the room has interactive objects').toBeGreaterThan(0);
      expect(opening.buttons.picks, 'each object has its button on the first frame after the cover lifts').toEqual(picks);
      const label = siteData.content.rooms[room].cta;
      const cta = label ? String(label).replace('{count}', String(siteData.projects.length)) : null;
      expect(opening.buttons.cta, 'the room action needs no additional frame to appear').toBe(cta);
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
    await page.goto(viewPath('/about/'));
    await page.waitForFunction(() => document.documentElement.className === '', undefined, { timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    expect(seen(), 'the two entry scripts are sufficient without WebGL 2').toEqual(ENTRY);
    expect(await page.locator('#app').evaluate((el) => el.childElementCount)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('loads the reader region when a reading opens, puts the focus in the text and takes it out on Escape', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    await page.goto(viewPath('/portfolio/'));
    await ready(page, 'projects');
    expect(outside(seen(), [...AT_REST, 'machines'])).toEqual([]);
    const url = await page.evaluate(async () => ((await (await fetch('/portfolio/index.json')).json()).projects[0].url as string));
    await page.evaluate((u) => (window as any).__lobby.reader.read(u), url);
    await page.waitForFunction(() => (window as any).__lobby.reader.state() === 'open', undefined, { timeout: 60_000 });
    expect(outside(seen(), READING)).toEqual([]);
    expect(seen()).not.toContain('Toast');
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
    await page.goto(viewPath('/contact/'));
    await ready(page, 'comms');
    await page.waitForFunction(() => document.querySelectorAll('section#comms a').length === 3, undefined, { timeout: 30_000 });
    expect(outside(seen(), [...AT_REST, 'comms', 'Contact'])).toEqual([]);
    expect(thingsOf(seen()), 'only the code of the room\'s own thing').toEqual(['comms']);
    expect(seen()).toContain('Contact');
    expect(errors).toEqual([]);
  });

  test(live ? 'public pages disable the camera demo and tuning switches' : 'draws the demo behind ?ui=demo and sets the view that the visitor picks', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const seen = scripts(page);
    if (live) {
      await page.goto('/?view=3d&ui=demo&lightcheck=1&shot=hero&rollat=20&bloom=0&tier=1&scale=1');
      await ready(page);
      await expect(page.locator('.uidemo')).toHaveCount(0);
      expect(seen()).not.toContain('Demo');
      expect(await page.evaluate(() => ({
        room: window.__lobby.mode().room,
        modules: typeof window.__modules,
        lightFrame: typeof window.__lobby.lightFrame,
        pinned: !!(window.__lobby.gov.tierPinned || window.__lobby.gov.scalePinned),
      }))).toEqual({ room: 'lobby', modules: 'undefined', lightFrame: 'undefined', pinned: false });
      expect(errors).toEqual([]);
      return;
    }
    await page.goto(viewPath('/?ui=demo'));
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
