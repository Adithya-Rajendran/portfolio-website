// Browser checks for model transfers, texture tiers, animation layers, failed requests, room changes and uncompressed uploads.
import { live } from '../suite.mjs';
import type { APIRequestContext, Page } from '@playwright/test';
import type { SceneInfo } from '../../../src/engine/room/info.ts';
import type { TextureQuality } from '../../../src/engine/room/streaming.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { ORIGIN, streamAbort } from '../helpers/kit.ts';
import { openDirectory, viewPath } from '../helpers/browser.ts';

type Layer = { have: number[]; failed: number[]; rgba: boolean; parts: boolean };
type State = {
  sky: [number, number, number]; hold: boolean; layers: Record<string, Layer>;
  split: number; small: number; queued: number; running: number; staged: number;
  quality: { early: number; choice: TextureQuality; target: Exclude<TextureQuality, 'auto'>; resident: number[] };
  cover?: { at: number[]; first: number[]; rechosen: number; ok: boolean };
};

async function manifest(request: APIRequestContext, room: string) {
  const response = await request.get('/assets/' + room + '/scene.json');
  expect(response.ok()).toBe(true);
  const info = await response.json() as SceneInfo;
  const index = info.tex_stream;
  if (!index) throw new Error('Missing texture index for ' + room);
  const file = (name: string) => {
    const span = index[name];
    if (!span) throw new Error('Missing texture part ' + room + '/' + name);
    return '/assets/' + room + '/tex/stream-' + span[0] + '.ktx2';
  };
  const files = (suffix: string) => new Set(Object.keys(index).filter((name) => name.endsWith(suffix)).map(file));
  const geometry = async (page: Page, small: boolean) => {
    const gzip = info.model_gzip && await page.evaluate(() => typeof DecompressionStream === 'function');
    const limited = await page.evaluate(() => ((navigator as Navigator & { deviceMemory?: number }).deviceMemory || Infinity) <= 2);
    const name = info.mobile_model && (small || limited) ? 'mobile' : 'room';
    const base = '/assets/' + room + '/';
    return [base + 'scene.json', base + name + '.glb' + (gzip ? '.gz' : '') + '?v=' + (info.model_v || info.v || 0)];
  };
  return { file, geometry, mid: files('.mid'), tail: files('.tail'), layers: Object.keys(info.tex_layers ?? {}).sort() };
}

function modelRequests(page: Page, room: string) {
  const requests: string[] = [];
  page.on('request', (r) => {
    const { pathname, search } = new URL(r.url());
    if (pathname.startsWith('/assets/' + room + '/') && /\/(?:scene\.json|(?:room|mobile)\.glb(?:\.gz)?)$/.test(pathname)) requests.push(pathname + search);
  });
  return requests;
}

function ready(page: Page, room: string) {
  return page.waitForFunction((name) => window.__lobby?.mode().room === name && window.__lobby.ready() > 0, room, { polling: 100, timeout: 180000 });
}

async function open(page: Page, room: string, path: string, quality: TextureQuality) {
  await page.addInitScript((value) => localStorage.setItem('arcadia.quality', value), quality);
  const url = new URL(path, ORIGIN);
  url.searchParams.set('view', '3d');
  if (quality !== 'auto') {
    url.searchParams.set('scale', '0.5');
    url.searchParams.set('tier', '1');
  }
  if (quality === 'ultra') url.searchParams.set('uploadkb', '4096');
  await page.goto(url.href);
  await ready(page, room);
}

const state = (page: Page): Promise<State> => page.evaluate(() => window.__lobby.scene.userData.stream.state());

async function settled(page: Page) {
  await page.waitForFunction(() => window.__lobby.scene.userData.stream.settled(), null, { polling: 100, timeout: 180000 });
  const result = await state(page);
  expect(result).toMatchObject({ queued: 0, running: 0, staged: 0, hold: false });
  return result;
}

function skyIsPresent(s: State) {
  const [i, j, f] = s.sky;
  const skies = Object.entries(s.layers).filter(([name]) => name.endsWith('_s'));
  expect(skies.length).toBeGreaterThan(0);
  for (const [name, layer] of skies) {
    expect(layer.have, name).toContain(i);
    if (f) expect(layer.have, name).toContain(j);
  }
}

function everyLayer(s: State, skyCount: number) {
  for (const [name, layer] of Object.entries(s.layers)) {
    expect(layer.failed, name).toEqual([]);
    expect(layer.have, name).toEqual(Array.from({ length: name.endsWith('_s') ? skyCount : 3 }, (_, i) => i));
  }
  skyIsPresent(s);
}

async function stationTurns(page: Page) {
  const angles = () => page.evaluate(() => {
    const model = window.__lobby.scene.getObjectByName('Arcadia');
    if (!model?.visible) throw new Error('Missing the station projection');
    return [model.children[1].rotation.x, model.children[2].rotation.x];
  });
  const before = await angles();
  await expect.poll(async () => {
    const current = await angles();
    const difference = current.map((angle, i) => angle - before[i]);
    return difference[0] * difference[1] < 0 && Math.abs(difference[0] + difference[1]) < .0001;
  }, { timeout: 10_000, message: 'the two projected rings turn in opposite directions after streaming' }).toBe(true);
}

test.describe('layers', () => {
  test.describe.configure({ mode: 'default' });
  test.beforeEach(({ profile }) => {
    test.skip(profile.name !== 'desktop', 'the texture paths are checked once, on the desktop');
  });
  test.afterEach(async ({ page }) => {
    expect(await page.pageErrors()).toEqual([]);
  });

  for (const [room, path] of [['lobby', '/'], ['about', '/about/']]) {
    test(room + ' reaches native detail with the three stabilized sky layers', async ({ page, request }) => {
      const files = await manifest(request, room);
      const models = modelRequests(page, room);
      const paths: string[] = [];
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (url.pathname.startsWith('/assets/' + room + '/tex/')) paths.push(url.pathname);
      });
      await open(page, room, path, 'ultra');
      expect(models).toEqual(await files.geometry(page, false));
      const s = await settled(page);
      expect(Object.keys(s.layers).sort()).toEqual(files.layers);
      everyLayer(s, 3);
      expect(s.quality.target).toBe('ultra');
      expect(s.split).toBeGreaterThan(0);
      expect(s.small).toBe(0);
      expect(s.quality.resident[2]).toBeGreaterThan(0);
      expect(paths.some((p) => files.mid.has(p))).toBe(true);
      expect(paths.some((p) => files.tail.has(p))).toBe(true);
      expect(new Set(paths).size).toBe(paths.length);
      if (room === 'lobby') await stationTurns(page);
    });
  }

  test('graphics settings change in the open room and persist on reload', async ({ page }) => {
    await page.goto(viewPath('/portfolio/'));
    await ready(page, 'projects');
    await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
    const start = await page.evaluate(() => performance.timeOrigin);
    for (const [name, choice] of [['Performance', 'economy'], ['Balanced', 'balanced'], ['Quality', 'ultra']] as const) {
      const menu = await openDirectory(page, 'Settings');
      const row = menu.getByRole('radio', { name: new RegExp('^' + name) });
      await row.check();
      await expect(row).toBeChecked();
      await menu.getByRole('button', { name: 'Close directory' }).click();
      const { quality } = await settled(page);
      expect(quality.choice).toBe(choice);
      expect(quality.target).toBe(choice);
      expect(quality.resident[['economy', 'balanced', 'ultra'].indexOf(choice)]).toBeGreaterThan(0);
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
      expect(await page.evaluate(() => localStorage.getItem('arcadia.quality'))).toBe(choice);
    }
    await page.reload();
    await ready(page, 'projects');
    expect((await settled(page)).quality.choice).toBe('ultra');
  });

  test('balanced requests the middle levels and leaves the largest levels on the server', async ({ page, request }) => {
    const files = await manifest(request, 'projects');
    const paths: string[] = [];
    page.on('request', (r) => paths.push(new URL(r.url()).pathname));
    await open(page, 'projects', '/portfolio/', 'balanced');
    const s = await settled(page);
    expect(s.quality.target).toBe('balanced');
    expect(s.split).toBeGreaterThan(0);
    expect(s.quality.resident).toEqual([0, s.split, 0]);
    expect(paths.some((p) => files.mid.has(p))).toBe(true);
    expect(paths.some((p) => files.tail.has(p))).toBe(false);
  });

  test('refused sky layers get four attempts per file and leave the station projection running', async ({ page, request }) => {
    const { file } = await manifest(request, 'lobby');
    const missing = file('archC_s5');
    const refused = live ? [missing] : [file('foliage_s3'), file('archC_s4'), missing];
    const attempts = new Map(refused.map((path) => [path, 0]));
    let failures = 0, notFound = 0;
    page.on('requestfailed', (r) => {
      if (attempts.has(new URL(r.url()).pathname) && !streamAbort(r)) failures++;
    });
    page.on('response', (r) => {
      if (new URL(r.url()).pathname === missing && r.status() === 404) notFound++;
    });
    await page.route((url) => attempts.has(url.pathname), (route) => {
      const path = new URL(route.request().url()).pathname;
      attempts.set(path, (attempts.get(path) ?? 0) + 1);
      return path === missing ? route.fulfill({ status: 404, body: 'Not found' }) : route.abort();
    });
    await open(page, 'lobby', '/?roll=600', 'economy');
    const s = await settled(page);
    for (const name of ['foliage_s', 'archC_s']) {
      expect(s.layers[name].failed).toEqual(live ? [2] : [3, 4, 5]);
      expect(s.layers[name].have).toEqual(live ? [0, 1] : [0, 1, 2]);
    }
    expect([...attempts.values()]).toEqual(refused.map(() => 4));
    expect(failures).toBe((refused.length - 1) * 4);
    expect(notFound).toBe(4);
    skyIsPresent(s);
    await stationTurns(page);
  });

  test('a refused final part keeps exactly one texture at its previous level', async ({ page, request }) => {
    const { file } = await manifest(request, 'lobby');
    const path = file('props.tail');
    let tries = 0;
    await page.route((url) => url.pathname === path, (route) => {
      tries++;
      return route.fulfill({ status: 404, body: 'Not found' });
    });
    await open(page, 'lobby', '/', 'ultra');
    const s = await settled(page);
    expect(tries).toBe(4);
    expect(s.small).toBe(1);
    expect(s.quality.resident[0]).toBe(0);
    everyLayer(s, 3);
  });

  test('the core scene accepts input before the distant walls finish on slow links', async ({ page, request }) => {
    const { file, mid, tail } = await manifest(request, 'lobby');
    const wall = file('archC'), first = file('archC.start');
    expect(first).not.toBe(wall);
    const gate = Promise.withResolvers<void>();
    const paths: string[] = [];
    let waiting = false;
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g', downlink: 1.6 }, configurable: true }));
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith('/assets/lobby/tex/')) paths.push(path);
    });
    await page.route((url) => url.pathname === wall, async (route) => {
      waiting = true;
      await gate.promise;
      await route.continue();
    });
    try {
      await open(page, 'lobby', '/', 'economy');
      await expect.poll(() => waiting, { timeout: 45000 }).toBe(true);
      await expect(page.locator('#loader.done')).toHaveCount(1);
      expect((await state(page)).quality.early).toBeGreaterThan(0);
      await page.locator('.room-toggle').click();
      await expect(page.locator('#directory')).toBeVisible();
      await page.keyboard.press('Escape');
    } finally { gate.resolve(); }
    const s = await settled(page);
    expect(s.quality.early).toBe(0);
    everyLayer(s, 3);
    expect(paths.filter((path) => path === first)).toHaveLength(1);
    expect(paths.filter((path) => path === wall)).toHaveLength(1);
    expect(paths.some((path) => mid.has(path) || tail.has(path))).toBe(false);
  });

  test('Save-Data keeps every active layer without any detail requests', async ({ page, request }) => {
    const { geometry, mid, tail } = await manifest(request, 'lobby');
    const models = modelRequests(page, 'lobby');
    const detail: string[] = [];
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (mid.has(path) || tail.has(path)) detail.push(path);
    });
    await open(page, 'lobby', '/', 'auto');
    expect(models).toEqual(await geometry(page, true));
    const s = await settled(page);
    expect(detail).toEqual([]);
    expect(s.quality).toMatchObject({ choice: 'auto', target: 'economy', early: 0 });
    expect(s.split).toBeGreaterThan(0);
    expect(s.small).toBe(s.split);
    everyLayer(s, 3);
  });

  test('leaving aborts pending downloads and starts no work for the old room', async ({ page, request }) => {
    const { mid } = await manifest(request, 'lobby');
    const gate = Promise.withResolvers<void>();
    let waiting = 0, aborted = 0, startedAfter = 0, finishedAfter = 0, left = false;
    const lobby = (path: string) => path.startsWith('/assets/lobby/tex/');
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (path === '/assets/about/scene.json') left = true;
      if (left && lobby(path)) startedAfter++;
    });
    page.on('requestfailed', (r) => { if (lobby(new URL(r.url()).pathname) && streamAbort(r)) aborted++; });
    page.on('requestfinished', (r) => { if (left && lobby(new URL(r.url()).pathname)) finishedAfter++; });
    await page.route((url) => mid.has(url.pathname), async (route) => {
      waiting++;
      await gate.promise;
      await route.continue();
    });
    try {
      await open(page, 'lobby', '/', 'ultra');
      await expect.poll(() => waiting, { timeout: 45000 }).toBeGreaterThan(0);
      const before = await state(page);
      expect(before.running).toBeGreaterThan(0);
      await page.evaluate(() => window.__lobby.enter('about'));
      await expect.poll(() => left).toBe(true);
    } finally { gate.resolve(); }
    await ready(page, 'about');
    skyIsPresent(await state(page));
    await page.waitForTimeout(1000);
    expect(aborted).toBeGreaterThan(0);
    expect([finishedAfter, startedAfter]).toEqual([0, 0]);
  });

  test('the cover waits for the sky layers that became visible during the move', async ({ page, request }) => {
    const { file } = await manifest(request, 'about');
    const first = file('archC');
    await open(page, 'lobby', '/?roll=48', 'economy');
    everyLayer(await settled(page), live ? 3 : 6);
    const interval = live ? 60 : 8;
    if (live) await page.waitForFunction(() => window.__qaClock().value % 60 > 55, undefined, { timeout: 125_000 });
    await page.route((url) => url.pathname === first, async (route) => {
      const phase = await page.evaluate((step) => Math.floor((window.__modules?.kit.uTime ?? window.__qaClock()).value / step), interval);
      await page.waitForFunction(({ step, at }) => Math.floor((window.__modules?.kit.uTime ?? window.__qaClock()).value / step) !== at,
        { step: interval, at: phase }, { timeout: (interval + 15) * 1000 });
      await route.continue();
    });
    await page.evaluate(() => window.__lobby.enter('about'));
    await ready(page, 'about');
    const s = await state(page);
    expect(s.cover).toBeTruthy();
    const layer = live ? 1 : 0;
    expect(s.cover?.at[layer]).not.toBe(s.cover?.first[layer]);
    expect(s.cover?.rechosen).toBeGreaterThan(0);
    expect(s.cover?.ok).toBe(true);
    skyIsPresent(s);
  });

  test('uncompressed arrays release their CPU copies after a refused layer', async ({ page, request }) => {
    const path = (await manifest(request, 'comms')).file(live ? 'archC_s5' : 'archC_s4');
    await page.addInitScript(() => {
      const hide = /compressed_texture|texture_compression/i;
      for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
        const get = C.prototype.getExtension, list = C.prototype.getSupportedExtensions;
        Object.defineProperty(C.prototype, 'getExtension', {
          configurable: true, value(name: string) { return hide.test(name) ? null : Reflect.apply(get, this, [name]); },
        });
        C.prototype.getSupportedExtensions = function () { return list.call(this)?.filter((n) => !hide.test(n)) ?? null; };
      }
    });
    await page.route((url) => url.pathname === path, (route) => route.abort());
    await open(page, 'comms', '/contact/?roll=600', 'ultra');
    const s = await settled(page);
    const layers = Object.values(s.layers);
    expect(layers.length).toBeGreaterThan(0);
    expect(s.quality.target).not.toBe('ultra');
    expect(layers.every((l) => l.rgba && !l.parts)).toBe(true);
    expect(layers.every((l) => l.have.length + l.failed.length === (live ? 3 : 6))).toBe(true);
    expect(s.layers.archC_s.failed).toContain(live ? 2 : 4);
    skyIsPresent(s);
  });
});
