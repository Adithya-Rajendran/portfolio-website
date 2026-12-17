// Browser checks for the orbital exterior, accessible destinations, directory and project reader.
import type { Locator, Page } from '@playwright/test';
import { expectArrival, expectClearTargets, pressMarker, swipe } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const software = process.env.SOFT === '1';
test.use({ actionTimeout: software ? 120_000 : 45_000 });

const docks = [
  ['lobby', 'Lobby', '/'],
  ['projects', 'Projects', '/portfolio/'],
  ['writing', 'Writing', '/blog/'],
] as const;
const interior = /^\/(?:assets\/|app\/(?:boot|engine|three|model|glb|InspectBar|Router|Agent|Reader)-)/;
const long = { timeout: 180_000 };

test('the site menu closes over a live link without activating it', async ({ page, profile }) => {
  await page.goto('/?view=orbit');
  const menu = page.locator('#pagenav summary');
  const destinations = page.locator('#pagenav details div');
  const enter = page.getByRole('link', { name: 'Enter station', exact: true });
  await expect(enter).toBeInViewport();
  if (profile.phone) await menu.tap(); else await menu.click();
  await expect(destinations).toBeVisible();
  const box = (await enter.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (profile.phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  await expect(destinations).toBeHidden();
  await expect(page).toHaveURL('/?view=orbit');
  await expect(page.locator('[data-departing]')).toHaveCount(0);
  await menu.press('ArrowDown');
  await expect(destinations.locator('a').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(destinations.locator('a').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(destinations).toBeHidden();
});

async function ready(page: Page, room: string) {
  await page.waitForFunction((id) => window.__lobby?.mode().room === id && window.__lobby.ready() >= 1
    && !!document.querySelector('#loader.done'), room, long);
  await expect(page.locator('#hud a[aria-current="page"]')).toHaveAttribute('data-room', room);
  await expect(page.locator('#hud button[data-view="0"]')).toHaveAttribute('aria-pressed', 'true');
}

async function destinations(orbit: Locator) {
  await expect(orbit.locator('.callout')).toHaveCount(docks.length);
  await expectClearTargets(orbit.locator('.callout, .motion:visible, .orbit-exit:visible'));
  for (const [i, [id, label]] of docks.entries()) {
    const pin = orbit.locator(`[data-dock="${id}"]`);
    await expect(pin.locator('.callout')).toBeInViewport({ ratio: .99 });
    await expect(pin).toHaveAccessibleName('A0' + (i + 1) + ' ' + label + ' in 3D');
  }
}

async function freePoint(canvas: Locator) {
  return canvas.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    for (const u of [.64, .5, .77]) for (const v of [.5, .64, .77]) {
      const x = rect.left + u * rect.width, y = rect.top + v * rect.height;
      const offsets = [-24, 0, 24];
      if (offsets.every((dx) => offsets.every((dy) => document.elementFromPoint(x + dx, y + dy) === el))) return { x, y };
    }
    throw new Error('No clear area on the station to start a drag');
  });
}

async function swipeToLimit(orbit: Locator, direction: -1 | 1) {
  const anchor = orbit.locator('[data-dock="projects"]');
  const pose = () => anchor.evaluate((el: HTMLElement) => [el.style.left, el.style.top].join(' '));
  const initial = await pose();
  const { x, y, end } = await orbit.locator('canvas').evaluate((canvas, sign) => {
    const box = canvas.getBoundingClientRect();
    for (const u of [.14, .2, .09, .25]) for (const v of [.2, .28, .14, .34]) {
      const x = box.left + (sign > 0 ? u : 1 - u) * box.width;
      const y = box.top + (sign > 0 ? v : 1 - v) * box.height;
      const end = { x: x + sign * box.width * .7, y: y + sign * box.width * .42 };
      const offsets = [-24, 0, 24];
      if (offsets.every((dx) => offsets.every((dy) => document.elementFromPoint(x + dx, y + dy) === canvas)))
        return { x, y, end };
    }
    throw new Error('No clear area to drag the station to the camera limit');
  }, direction);
  await swipe(orbit.page(), x, y, end, () => expect(orbit).toHaveAttribute('data-drag', ''));
  await expect(orbit).not.toHaveAttribute('data-drag');
  let previous = initial;
  await expect.poll(async () => {
    const current = await pose();
    const settled = current !== initial && current === previous;
    previous = current;
    return settled;
  }, { intervals: [100, 200], timeout: 30_000, message: 'the camera moved and stopped' }).toBe(true);
  await destinations(orbit);
}

test('the exterior shows the author, three destinations and a working 3D view on capable devices', async ({ page, siteData, profile }) => {
  const errors = attachErrorCollector(page);
  const rooms: string[] = [];
  page.on('request', (r) => { if (interior.test(new URL(r.url()).pathname)) rooms.push(r.url()); });
  await page.goto('/?view=orbit');
  await expect(page.locator('html')).toHaveClass('browse');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteData.profile.name);
  await expect(page).toHaveTitle(siteData.profile.name + ' — ' + siteData.profile.headline);
  await expect(page.locator('.home-actions .launch')).toHaveAttribute('href', '/?view=3d');
  const orbit = page.locator('[data-orbit]');
  const picture = orbit.locator('picture img');
  await picture.evaluate((el: HTMLImageElement) => el.decode());
  expect(await picture.evaluate((el: HTMLImageElement) => el.currentSrc)).toContain(profile.phone ? '/zenith-' : '/portal-');
  for (const [id, name, path] of docks) {
    const link = orbit.getByRole('link', { name: name + ' in 3D' });
    await expect(link).toHaveAttribute('href', path + '?view=3d');
    await expect(link).toHaveAttribute('data-dock', id);
  }
  await destinations(orbit);
  if (profile.still) {
    await expect(orbit).not.toHaveAttribute('data-live');
    await expect(orbit.locator('.motion')).toBeHidden();
    await expect(orbit.locator('.orbit-exit')).toBeHidden();
  } else {
    await expect(orbit).toHaveAttribute('data-live', '', { timeout: 60_000 });
    await expect(orbit).toHaveAttribute('data-model', /^(light|full)$/);
    const exit = orbit.getByRole('link', { name: '2D view' });
    await expect(exit).toHaveAttribute('href', '/?view=read');
    await expect(exit).toBeInViewport();
    await expect(orbit.locator('.orbital')).toHaveCSS('opacity', '1');
    const gpu = await orbit.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2');
      return !!gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0;
    });
    expect(gpu).toBe(true);
    const motion = orbit.locator('.motion');
    await motion.evaluate((button) => {
      const clicks: [boolean, boolean, string | null][] = [];
      Reflect.set(window, '__motionClicks', clicks);
      button.addEventListener('click', (e) => clicks.push([e.isTrusted, button.hasAttribute('data-paused'), button.getAttribute('aria-label')]));
    });
    const toggleMotion = () => profile.phone ? motion.tap() : motion.click();
    await toggleMotion();
    await toggleMotion();
    if (!await motion.evaluate((button) => button.hasAttribute('data-paused'))) await toggleMotion();
    const clicks = await page.evaluate(() => Reflect.get(window, '__motionClicks'));
    expect(clicks).toContainEqual([true, true, 'Resume station movement']);
    expect(clicks).toContainEqual([true, false, 'Pause station movement']);
    await expect(motion).toHaveAccessibleName('Resume station movement');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const canvas = orbit.locator('canvas');
    const anchor = orbit.locator('[data-dock="projects"]');
    const start = await anchor.evaluate((el: HTMLElement) => el.style.left);
    const { x, y } = await freePoint(canvas);
    const dragging = () => expect(orbit).toHaveAttribute('data-drag', '');
    if (profile.phone) await swipe(page, x, y, x - 70, dragging);
    else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await dragging();
      await page.mouse.move(x - 90, y, { steps: 5 });
      await page.mouse.up();
    }
    await expect(orbit).not.toHaveAttribute('data-drag');
    await expect.poll(() => anchor.evaluate((el: HTMLElement) => el.style.left)).not.toBe(start);
  }
  await destinations(orbit);
  if (profile.phone) await page.locator('.skip-ahead').tap();
  else await page.locator('.skip-ahead').click();
  await expect(page).toHaveURL('/?view=orbit#projects');
  await expect(page.locator('#projects h2')).toBeInViewport();
  const exhibits = siteData.content.rooms.projects.exhibits as string[];
  for (const project of siteData.projects.filter((p) => p.featured !== null)) {
    const card = page.locator('#projects li').filter({ has: page.locator(`a[href="${project.url}"]`) });
    await expect(card.locator('h3')).toHaveText(project.title);
    const link = card.getByRole('link', { name: 'Inspect in 3D — ' + project.title, exact: true });
    if (!exhibits.includes(project.slug)) {
      await expect(card.locator('.inspect-link')).toHaveCount(0);
      continue;
    }
    await expect(link).toHaveAttribute('href', '/portfolio/?view=3d&model=' + project.slug);
    await link.scrollIntoViewIfNeeded();
    await expectClearTargets(link);
    expect(await link.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
  for (const post of siteData.posts.slice(0, 4))
    await expect(page.locator(`#writing a[href="${post.url}"] h3`)).toHaveText(post.title);
  expect(rooms, 'no interior engine or room assets before entering').toEqual([]);
  expect(errors).toEqual([]);
});

test('the home introduction launches the camera experiment and still offers the report without WebGL', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  await page.goto('/?view=orbit');
  const play = page.getByRole('link', { name: 'Try the robot demo — Find the clock' });
  const read = page.locator('.pilot-article');
  await expect(play).toHaveAttribute('href', '/portfolio/?view=3d&model=robot-scene-memory&try=1');
  await expect(read).toBeHidden();
  await expectClearTargets(play);
  expect(await play.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  if (profile.phone) await play.tap(); else await play.press('Enter');
  await expect(page.locator('#clock-test[open]')).toBeVisible(long);
  await expect(page).toHaveURL('/portfolio/?view=3d&model=robot-scene-memory');
  await page.goBack();
  await expect(page).toHaveURL('/?view=orbit');
  await expect(play).toBeInViewport();
  await page.locator('[data-orbit] canvas').dispatchEvent('webglcontextcreationerror');
  await expect(play).toBeHidden();
  await expect(read).toBeVisible();
  await expect(read).toHaveAttribute('href', '/portfolio/robot-scene-memory/');
  await expectClearTargets(read);
  expect(errors).toEqual([]);
});

test('a vertical swipe over the live station scrolls the portfolio on a phone', async ({ page, profile }) => {
  test.skip(!profile.phone, 'phone touch gestures');
  const errors = attachErrorCollector(page);
  await page.goto('/?view=orbit');
  const orbit = page.locator('[data-orbit]');
  await expect(orbit).toHaveAttribute('data-live', '', long);
  const { x, y } = await freePoint(orbit.locator('canvas'));
  await swipe(page, x, y, { x: x + 2, y: y - 135 });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
  await expect(orbit).not.toHaveAttribute('data-drag');
  expect(errors).toEqual([]);
});

test('the destinations stay usable as a phone rotates and switches between camera crops', async ({ page, profile }) => {
  test.skip(!profile.phone, 'phone layout and touch targets');
  const errors = attachErrorCollector(page);
  await page.goto('/?view=orbit');
  const orbit = page.locator('[data-orbit]');
  await expect(orbit).toHaveAttribute('data-live', '', long);
  const motion = orbit.locator('.motion');
  await motion.tap();
  if (await motion.getAttribute('data-paused') === null) await motion.tap();
  await expect(motion).toHaveAccessibleName('Resume station movement');
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [430, 932], [667, 375], [844, 390], [390, 844]]) {
    await test.step(`${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForFunction((ratio) => {
        const root = document.querySelector('[data-orbit][data-live]');
        const canvas = root?.querySelector('canvas');
        return !!canvas && Math.abs(canvas.width / canvas.height - ratio) < .01;
      }, width < 820 ? 4 / 3 : 16 / 9, long);
      await orbit.locator('picture img').evaluate((img: HTMLImageElement) => img.decode());
      await destinations(orbit);
      if (width < height) {
        await swipeToLimit(orbit, -1);
        await swipeToLimit(orbit, 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
  expect(errors).toEqual([]);
});

test('Inspect in 3D opens the selected project from the home page with the article still one press away', async ({ page, profile, siteData }) => {
  test.setTimeout(360_000);
  const [slug, subject, image] = profile.phone ? ['robot-scene-memory', 'Object memory', 'clock']
    : profile.still ? ['driving-detection-evaluation', 'Detection', 'rover']
    : ['local-coding-agent-benchmarks', 'Local AI', 'compute'];
  const project = siteData.projects.find((entry) => entry.slug === slug)!;
  const address = '/portfolio/?view=3d&model=' + slug;
  const errors = attachErrorCollector(page);
  const pictures: string[] = [];
  let entering = false;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.isNavigationRequest()) entering = url.pathname + url.search === address;
    else if (entering && url.pathname.startsWith('/arrival/')) pictures.push(url.pathname);
  });
  const activate = (target: Locator) => profile.phone ? target.tap() : target.click();
  let release!: () => void;
  const gate = new Promise<void>((go) => { release = go; });
  await page.route('**/assets/projects/**', async (route) => { await gate; await route.continue(); });
  try {
    await page.goto('/?view=read#projects');
    await activate(page.getByRole('link', { name: 'Inspect in 3D — ' + project.title, exact: true }));
    await expect(page).toHaveURL(address);
    const selection = page.locator('#transit .arrival-selection');
    const source = await expectArrival(selection, image, subject, project.title);
    expect(pictures, 'only the selected exhibit image loads before the room is ready').toEqual([source]);
    await expect(selection.getByRole('link', { name: /Read project/ })).toHaveAttribute('href', project.url + '?view=read');
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
  } finally {
    release();
  }
  await page.waitForFunction(() => !!document.querySelector('#loader.done') && window.__lobby?.mode().room === 'projects', undefined, long);
  await expect(page.locator('#named > span')).toHaveText(project.title);
  await expect(page.locator('#angles')).toBeVisible();
  await expect(page.locator('#reader')).toBeHidden();
  await expect(page).toHaveURL(address);
  await activate(page.getByRole('button', { name: 'Read project', exact: true }));
  await expect(page.locator('#reader article h1')).toHaveText(project.title, long);
  await expect(page).toHaveURL(project.url + '?view=3d');
  await activate(page.locator('.reader-close'));
  await expect(page.locator('#named > span')).toHaveText(project.title);
  await activate(page.locator('#back'));
  await expect(page.locator('#inspectbar')).toBeHidden();
  await expect(page).toHaveURL('/portfolio/?view=3d');
  expect(errors).toEqual([]);
});

test('the Projects marker leads through the directory and a named model to its full article', async ({ page, profile, siteData }) => {
  test.setTimeout(480_000);
  const errors = attachErrorCollector(page);
  const project = siteData.projects.find((p) => p.slug === 'driving-detection-evaluation')!;
  const memory = siteData.projects.find((p) => p.slug === 'robot-scene-memory')!;
  const destination = '/portfolio/?view=3d';
  const activate = (button: Locator) => profile.phone ? button.tap() : button.click();
  await page.goto('/?view=orbit');
  if (!profile.still) await expect(page.locator('[data-orbit]')).toHaveAttribute('data-live', '', { timeout: 60_000 });
  const dock = page.locator('.orbit-links [data-dock="projects"] .callout');
  const [arrived] = await Promise.all([
    page.waitForRequest((r) => r.isNavigationRequest() && new URL(r.url()).pathname === '/portfolio/', long),
    pressMarker(dock, profile.phone),
  ]);
  const entry = new URL(arrived.url());
  expect(entry.pathname + entry.search).toBe(destination);
  await expect(page).toHaveURL(destination);
  await expect(page.locator('#transit')).toHaveAttribute('data-room', 'projects');
  await ready(page, 'projects');
  await expect(page).toHaveTitle(String(siteData.content.rooms.projects.title));
  const labels = page.locator('.picks [data-pin="name"] .point-name');
  const model = labels.filter({ hasText: 'Detection' });
  await expect(model).toBeVisible(long);
  await expectClearTargets(labels);
  await activate(page.locator('.room-toggle'));
  const menu = page.locator('#directory');
  await activate(menu.getByRole('tab', { name: 'Settings' }));
  const toggle = menu.getByRole('button', { name: 'Object labels' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await activate(toggle);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(labels).toHaveCount(0);
  await activate(menu.getByRole('button', { name: 'Close directory' }));
  await activate(page.locator('.room-toggle'));
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAccessibleName('Fabrication bay');
  await expect(menu.getByRole('tab', { name: 'All rooms' })).toHaveAttribute('aria-selected', 'true');
  const routes = await menu.locator('.cabins a').evaluateAll((links) => links.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
  const rooms = Object.values(siteData.content.rooms).map((r) => r.path).sort();
  expect(routes.sort()).toEqual(rooms);
  await expect(menu.locator('.cabins [aria-current="page"]')).toHaveAttribute('href', destination);
  await expect(menu.getByRole('link', { name: 'Station plans' })).toHaveAttribute('href', '/station/');
  await expect(menu.getByRole('link', { name: 'Back to orbit' })).toHaveAttribute('href', '/?view=orbit');
  await activate(menu.getByRole('tab', { name: 'Settings' }));
  const labelsSetting = menu.getByRole('button', { name: /Object labels/ });
  await expect(labelsSetting).toHaveAttribute('aria-pressed', 'false');
  await activate(labelsSetting);
  await activate(menu.getByRole('tab', { name: 'This room' }));
  const objects = menu.locator('[data-object]');
  const ids = await page.evaluate(() => window.__station!.picks.get().filter((p) => p.kind !== 'door').map((p) => p.id).sort());
  expect(await objects.evaluateAll((nodes) => nodes.map((e) => e.getAttribute('data-object')).sort())).toEqual(ids);
  await activate(objects.filter({ hasText: 'Object memory' }).first());
  await expect(menu).toBeHidden();
  await expect(page.locator('#named > span')).toHaveText(memory.title);
  await expect(page.locator('#named small')).toContainText(/Simulated arm.*fixed camera.*clock 10 times.*missed all 10/);
  await expect(page.locator('#count')).toHaveText('2 / 5');
  await expect(page.locator('#angles')).toBeVisible();
  if (profile.still) {
    const start = await page.evaluate(() => new Promise<number[]>((resolve) => {
      const stop = window.__station!.onFrame(() => {
        stop();
        resolve(window.__lobby.camera.position.toArray());
      });
    }));
    const displacement = () => page.evaluate(([x, y, z]) => {
      const p = window.__lobby.camera.position;
      return Math.hypot(p.x - x, p.y - y, p.z - z);
    }, start);
    await page.getByRole('button', { name: 'Rotate view left' }).click();
    await expect.poll(displacement).toBeGreaterThan(.1);
    await page.getByRole('button', { name: 'Rotate view right' }).click();
    await expect.poll(displacement).toBeLessThan(.01);
    await expect(page.locator('#named > span')).toHaveText(memory.title);
  }
  await activate(page.locator('#back'));
  await expect(model).toBeVisible(long);
  await pressMarker(model, profile.phone);
  await expect(page.locator('#named > span')).toHaveText(project.title);
  await expect(page.locator('#named small')).toContainText('KITTI');
  await expect(page.locator('#angles')).toBeVisible();
  await expect(page.locator('#count')).toHaveText('1 / 5');
  const read = page.getByRole('button', { name: 'Read project', exact: true });
  await expect(read).toBeVisible(long);
  await activate(read);
  await expect(page.locator('#reader article h1')).toHaveText(project.title, long);
  await expect(page.locator('#reader article .post-body')).toContainText('KITTI');
  await expect(page).toHaveURL(project.url + new URL(destination, page.url()).search);
  await expect(page).toHaveTitle(project.title);
  await activate(page.locator('.reader-close'));
  await expect(page.locator('#reader')).toBeHidden(long);
  await expect(page).toHaveURL(destination);
  await expect(page.locator('#named small')).toContainText('KITTI');
  await expect(page.locator('#leave')).toBeHidden();
  await activate(page.locator('#back'));
  await activate(page.getByRole('button', { name: '2D view' }));
  await expect(page).toHaveURL('/portfolio/?view=read');
  await expect(page.locator('#page .post-list h1')).toHaveText('Projects');
  await expect(page.locator('#page a[href="' + project.url + '"]')).toBeVisible();
  await expect(page.locator('[data-enter]')).toBeVisible();
  expect(errors).toEqual([]);
});
