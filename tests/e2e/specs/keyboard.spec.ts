// End-to-end spec of the keyboard-only walk: every room in one go in Chromium, four rooms from their own links in WebKit, two in Firefox
import { navigation } from '../fixtures/navigation.ts';
import { GPU_ARGS, viewPath } from '../helpers/browser.ts';
import { beacon } from '../fixtures/events.ts';
import type { BrowserContext, Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const GROUP = '[data-slot="scene-picks"]';
const ROOMS = ['lobby', 'projects', 'writing', 'about', 'experience', 'comms'];
const SHORT = ['lobby', 'about', 'writing', 'comms'];
const LITE = '?tier=1&scale=0.5';
const FIREFOX = ['about', 'comms'];

test.use({ viewport: { width: 1280, height: 720 } });

function until(page: Page, fn: (arg: any) => unknown, arg?: unknown, timeout = 30_000): Promise<boolean> {
  return page.waitForFunction(fn, arg, { timeout, polling: 150 }).then(() => true, () => false);
}

const room = (page: Page): Promise<string | undefined> => page.evaluate(() => (window as any).__lobby?.mode()?.room);
const inspected = (page: Page): Promise<string | null> => page.evaluate(() => (window as any).__station.focused.get()?.pick ?? null);
async function rest(page: Page, what: string): Promise<void> {
  expect(await until(page, () => {
    const s = (window as any).__station;
    return !s.gliding.get() && (s.focused.get() !== null || s.view.get() === 'close' || s.wideAtRest.get());
  }, undefined, 90_000), `${what}: the camera comes to rest`).toBe(true);
}

const ready = (page: Page, id: string) =>
  until(page, (want) => (window as any).__lobby?.mode()?.room === want && (window as any).__lobby.ready() >= 1 && !document.querySelector('#hud')?.classList.contains('hidden') && !(window as any).__station.gliding.get(), id, 240_000);

const active = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body) return 'body';
    const tag = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.dataset.room ? '[' + e.dataset.room + ']' : '') + (e.dataset.pick ? '[pick ' + e.dataset.pick + ']' : '') + (e.dataset.option !== undefined ? '[option ' + e.dataset.option + ']' : '');
    return tag + ':' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24);
  });

const onThing = (page: Page): Promise<boolean> => page.evaluate((sel) => !!document.activeElement?.matches(sel), GROUP + ' button[data-pick]');

async function tabTo(page: Page, test: () => boolean, max = 60): Promise<number> {
  let key = 'Tab';
  for (let i = 0; i < max; i++) {
    if (await page.evaluate(test)) return i;
    await page.evaluate(() => { (window as any).__was = document.activeElement; });
    await page.keyboard.press(key);
    if (await page.evaluate(() => (window as any).__was === document.activeElement && document.activeElement !== document.body)) key = 'Shift+Tab';
  }
  return (await page.evaluate(test)) ? max : -1;
}

const oneStop = (page: Page) =>
  until(page, (sel) => {
    const s = (window as any).__station;
    const ids: string[] = s.picks.get().map((p: { id: string }) => p.id);
    const shown = ids.filter((id) => s.rectOf(id) !== null);
    const buttons = [...document.querySelectorAll<HTMLElement>(`${sel} button`)];
    if (buttons.length !== ids.length || buttons.some((b) => !ids.includes(b.dataset.pick ?? ''))) return false;
    const stops = buttons.filter((b) => b.getAttribute('tabindex') === '0');
    return stops.length === 1 && (shown.length === 0 ? stops[0].dataset.pick === ids[0] : shown.includes(stops[0].dataset.pick ?? ''));
  }, GROUP, 20_000);

const stops = (page: Page) =>
  page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(`${sel} button`)].map((b) => [b.dataset.pick, b.getAttribute('tabindex'), (window as any).__station.rectOf(b.dataset.pick) !== null]), GROUP);

async function travel(page: Page, id: string): Promise<void> {
  const n = await tabTo(page, () => !!document.activeElement?.matches('#hud .room-toggle'));
  expect(n, 'Tab reaches Rooms').toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'All rooms' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#hud nav a[data-room]').first()).toBeFocused();
  for (let k = 0; k < 8 && (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.room)) !== id; k++) await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.room), `Down moves through the nav to ${id}`).toBe(id);
  await page.keyboard.press('Enter');
  expect(await ready(page, id), `Enter on the nav link travels to ${id}`).toBe(true);
  expect(await until(page, () => (window as any).__station.picks.get().some((p: { id: string }) => (window as any).__station.rectOf(p.id) !== null), undefined, 90_000), `${id}: after the arrival a thing of the room is on the screen`).toBe(true);
  expect(await until(page, () => (window as any).__station.view.get() === 'wide' && (window as any).__station.wideAtRest.get(), undefined, 90_000), `${id}: the arrival ends wide and at rest`).toBe(true);
}

async function docked(page: Page, id: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('v');
  expect(await until(page, () => (window as any).__station.view.get() === 'close' && !(window as any).__station.picks.get().some((p: { id: string }) => (window as any).__station.rectOf(p.id) !== null), undefined, 90_000), `${id}: the close view shows no thing of the room`).toBe(true);
  expect(await oneStop(page), `${id}: with no thing on the screen the first thing holds the Tab stop ${JSON.stringify(await stops(page))}`).toBe(true);
  const t = await tabTo(page, () => !!document.activeElement?.matches('[data-slot="scene-picks"] button[data-pick]'), 60);
  expect(t, `${id}: Tab reaches a thing that is not on the screen`).toBeGreaterThanOrEqual(0);
  expect(await until(page, () => {
    const el = document.activeElement as HTMLElement, r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return el.hasAttribute('data-docked') && r.width > 20 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && s.opacity === '1' && s.outlineStyle !== 'none';
  }, undefined, 5_000), `${id}: the thing in focus shows its name and a focus ring on the screen (${await active(page)})`).toBe(true);
  await page.keyboard.press('Escape');
  expect(await onThing(page), `${id}: Escape leaves the thing`).toBe(false);
  expect(await page.evaluate(() => document.querySelectorAll('[data-slot="scene-picks"] [data-docked]').length), `${id}: no thing stays shown once focus leaves`).toBe(0);
  await page.keyboard.press('v');
  expect(await until(page, () => (window as any).__station.picks.get().some((p: { id: string }) => (window as any).__station.rectOf(p.id) !== null), undefined, 90_000), `${id}: V back to the wide view shows the things`).toBe(true);
  await rest(page, `${id}: V back to the wide view`);
}

async function viewBothWays(page: Page, id: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const v0 = await page.evaluate(() => (window as any).__station.view.get());
  await page.keyboard.press('v');
  expect(await until(page, (v) => (window as any).__station.view.get() !== v, v0, 10_000), `${id}: V switches the view from ${v0}`).toBe(true);
  await rest(page, `${id}: V from ${v0}`);
  await page.keyboard.press('V');
  expect(await until(page, (v) => (window as any).__station.view.get() === v, v0, 10_000), `${id}: V switches the view back`).toBe(true);
  await rest(page, `${id}: V back to ${v0}`);
}

async function tour(page: Page, id: string): Promise<void> {
  await page.keyboard.press('ArrowRight');
  expect(await until(page, () => (window as any).__station.focused.get() !== null, undefined, 20_000), `${id}: Right steps the tour to a thing`).toBe(true);
  const f1 = await inspected(page);
  await rest(page, `${id}: the first stop of the tour`);
  await page.keyboard.press('ArrowRight');
  expect(await until(page, (f) => { const now = (window as any).__station.focused.get()?.pick; return !!now && now !== f; }, f1, 15_000), `${id}: a second Right steps the tour on from ${f1}`).toBe(true);
  const f2 = await inspected(page);
  await rest(page, `${id}: the second stop of the tour`);
  await page.keyboard.press('ArrowLeft');
  expect(await until(page, (f) => (window as any).__station.focused.get()?.pick === f, f1, 15_000), `${id}: Left steps back from ${f2} to ${f1} (now ${await inspected(page)})`).toBe(true);
  await rest(page, `${id}: the tour back at ${f1}`);
  await page.keyboard.press('Escape');
  expect(await until(page, () => (window as any).__station.focused.get() === null, undefined, 20_000), `${id}: Escape leaves the tour`).toBe(true);
  await rest(page, `${id}: the end of the tour`);
}

async function things(page: Page, id: string): Promise<void> {
  expect(await oneStop(page), `${id}: one thing of the room holds the Tab stop ${JSON.stringify(await stops(page))}`).toBe(true);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const t = await tabTo(page, () => !!document.activeElement?.matches('[data-slot="scene-picks"] button[data-pick]'), 60);
  expect(t, `${id}: Tab reaches a thing of the room (${await active(page)}, ${JSON.stringify(await stops(page))})`).toBeGreaterThanOrEqual(0);
  const thing = await active(page);
  await page.keyboard.press('Tab');
  const next = await active(page);
  expect(next === thing || !(await onThing(page)), `${id}: Tab from a thing goes on to the next stop of the page, never to another thing (${thing} -> ${next})`).toBe(true);
  expect(await page.evaluate(() => (window as any).__tabPrevented), `${id}: nothing on the page stops Tab`).toBe(false);
  await page.keyboard.press('Shift+Tab');
  if (next.startsWith('button#leave:') && await active(page) === 'body') await page.keyboard.press('Shift+Tab');
  if (next !== thing) expect(await active(page), `${id}: Shift+Tab comes back to the thing`).toBe(thing);
  else {
    expect(await onThing(page), `${id}: Shift+Tab leaves the things`).toBe(false);
    await page.keyboard.press('Tab');
    expect(await active(page), `${id}: Tab comes back to the thing`).toBe(thing);
  }
  await page.keyboard.press('Enter');
  expect(await until(page, () => (window as any).__station.focused.get() !== null, undefined, 20_000), `${id}: Enter on ${thing} inspects it`).toBe(true);
  await page.keyboard.press('Escape');
  expect(await until(page, () => (window as any).__station.focused.get() === null, undefined, 20_000), `${id}: Escape ends the inspect`).toBe(true);
  await rest(page, `${id}: the end of the inspect`);
}

async function library(page: Page): Promise<void> {
  let listed = false;
  for (let k = 0; k < 14 && !listed; k++) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const was = await inspected(page);
    await page.keyboard.press('ArrowRight');
    expect(await until(page, (f) => { const now = (window as any).__station.focused.get()?.pick; return !!now && now !== f; }, was, 15_000), `Library: Right steps the tour on from ${was}`).toBe(true);
    await rest(page, 'Library: a stop of the tour');
    listed = await page.evaluate(() => document.querySelectorAll('#ways.list [role="listbox"] [data-option]').length > 1);
  }
  expect(listed, 'Library: the tour reaches the terminal and its book list').toBe(true);
  const n = await tabTo(page, () => (document.activeElement as HTMLElement | null)?.dataset.option !== undefined, 30);
  expect(n, `Library: Tab reaches the list (${await active(page)})`).toBeGreaterThanOrEqual(0);
  const o0 = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.option);
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.option), 'Library: Down moves to another book').not.toBe(o0);
  await page.keyboard.press('Enter');
  expect(await until(page, () => (window as any).__lobby.held() !== null && (window as any).__station.focused.get()?.canRead === true, undefined, 180_000), 'Library: Enter calls the book').toBe(true);
  await page.keyboard.press('Enter');
  expect(await until(page, () => (window as any).__lobby.reader.state() === 'open', undefined, 180_000), 'Library: a second Enter opens the reader').toBe(true);
  expect(await page.evaluate(() => !!document.querySelector('#reader')?.contains(document.activeElement)), `reader: the keyboard is in the reader (${await active(page)})`).toBe(true);
  await page.keyboard.press('Escape');
  expect(await until(page, () => (window as any).__lobby.reader.state() === 'closed', undefined, 20_000), 'reader: Escape closes it').toBe(true);
  expect(await until(page, () => document.activeElement === document.querySelector('#ways [aria-current]'), undefined, 5_000), `reader: focus returns to the book (${await active(page)})`).toBe(true);
  await page.keyboard.press('Escape');
  expect(await until(page, () => (window as any).__station.focused.get() === null, undefined, 20_000), `Library: Escape leaves the book (${await active(page)})`).toBe(true);
  await page.keyboard.press('Escape');
  await rest(page, 'Library: the end of the tour');
}

async function contact(page: Page, context: BrowserContext): Promise<void> {
  const origin = new URL(page.url()).origin;
  await context.route((url) => url.origin !== origin && !beacon(url), (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Contact</title>' }));
  const popups: Page[] = [];
  const opened = (p: Page) => popups.push(p);
  context.on('page', opened);
  const n = await tabTo(page, () => !!document.activeElement?.matches('.picks [data-pick]'), 40);
  expect(n, 'Tab reaches the contact room objects').toBeGreaterThanOrEqual(0);
  const marker = page.locator('.picks [data-pick]:has([data-kind=contact])');
  if (!await marker.evaluate((el) => el === document.activeElement)) await page.keyboard.press('ArrowRight');
  await expect(marker).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await until(page, () => !(document.querySelector('#comms') as HTMLElement | null)?.inert && !!document.activeElement?.closest('#comms'), undefined, 20_000), `Contact: Enter opens the field and the first link has the keyboard (${await active(page)})`).toBe(true);
  const order = [await active(page)];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement?.closest('#comms')))) break;
    order.push(await active(page));
  }
  expect(order, 'Contact: Tab goes through three links').toHaveLength(3);
  await page.keyboard.press('Shift+Tab');
  const target = page.locator('#comms a:focus');
  await expect(target).toHaveAttribute('target', '_blank');
  const href = await target.evaluate((link: HTMLAnchorElement) => link.href);
  await Promise.all([
    context.waitForEvent('request', { predicate: (r) => r.url() === href && r.isNavigationRequest(), timeout: 10_000 }),
    page.keyboard.press('Enter'),
  ]);
  await expect.poll(() => popups.length, { message: 'Contact: Enter on a link opens a new tab', timeout: 10_000 }).toBeGreaterThan(0);
  context.off('page', opened);
  for (const p of popups) await p.close().catch(() => {});
  await page.bringToFront();
  await page.keyboard.press('Escape');
  expect(await until(page, () => (document.querySelector('#comms') as HTMLElement | null)?.inert === true, undefined, 20_000), 'Contact: Escape closes the field').toBe(true);
  expect(await until(page, () => !!document.activeElement?.matches('.picks [data-pick]:has([data-kind=contact])'), undefined, 5_000), `Contact: focus returns to the room button (${await active(page)})`).toBe(true);
}

const paths = async (page: Page): Promise<Record<string, string>> =>
  Object.fromEntries(Object.entries(((await (await page.request.get('/content.json')).json()) as { rooms: Record<string, { path: string }> }).rooms).map(([id, room]) => [id, room.path]));

async function open(page: Page, path: string, lite: string, id: string): Promise<void> {
  await page.goto(viewPath(path + lite));
  expect(await ready(page, id), `${id}: the room loads from ${path} and the HUD shows`).toBe(true);
  await rest(page, `${id}: the arrival`);
  await page.evaluate(() => addEventListener('keydown', (e) => { if (e.key === 'Tab') (window as any).__tabPrevented = e.defaultPrevented; }));
}

async function walk(page: Page, context: BrowserContext, id: string, short = false): Promise<void> {
  if (!short) {
    await viewBothWays(page, id);
    await tour(page, id);
  }
  await things(page, id);
  if (id === 'about') await docked(page, id);
  if (id === 'writing') await library(page);
  if (id === 'comms') await contact(page, context);
}

async function keyboardWalk(page: Page, context: BrowserContext) {
  test.setTimeout(900_000);
  const trip = navigation(page, 'comms', /^\/arrival\/comms-[\w-]+\.(?:avif|webp)$/, 'image');
  await open(page, '/', '', 'lobby');
  const rooms = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#hud nav a[data-room]')].map((a) => a.dataset.room));
  expect(rooms, 'the nav lists the six rooms').toEqual(ROOMS);
  trip.leave();
  for (const id of ROOMS) {
    await test.step(id, async () => {
      if (id !== (await room(page))) await travel(page, id);
      await walk(page, context, id);
    });
  }
  await trip.verify('comms');
}

const paced = test.extend({ launchOptions: { args: GPU_ARGS, slowMo: 28 } });

for (const [name, run] of [['rapid', test], ['paced', paced]] as const) {
  run(`keyboard: the ${name} walk through every room by the keyboard alone`, async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the continuous walk runs on desktop Chromium');
    await keyboardWalk(page, context);
  });
}

for (const id of SHORT) {
  test(`keyboard: ${id} by the keyboard alone from its own link @engines`, async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'smoke-webkit', 'desktop Chromium walks every room in one go, and Firefox walks the short walk in one go');
    test.setTimeout(900_000);
    const errors = attachErrorCollector(page);
    await open(page, (await paths(page))[id], LITE, id);
    await walk(page, context, id);
    expect(errors).toEqual([]);
  });
}

test('keyboard: the short walk from the links of About and Contact @engines', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'smoke-firefox', 'WebKit walks these rooms, the Atrium and the Library as one test each');
  test.setTimeout(1_200_000);
  const errors = attachErrorCollector(page);
  const to = await paths(page);
  for (const id of FIREFOX) {
    await test.step(id, async () => {
      await open(page, to[id], LITE, id);
      await walk(page, context, id, true);
    });
  }
  expect(errors).toEqual([]);
});
