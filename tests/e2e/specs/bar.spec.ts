// End-to-end spec of the inspect bar: the Library list and its keys, the toolbar, the Ring Line's menu, the phone list and no layout reads in frames
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/site.ts';
import { StationPage, sleep } from '../pages/station.ts';

async function openRoom(ctx: import('@playwright/test').BrowserContext, path: string, room: string, errors: string[]) {
  const station = await StationPage.open(ctx, path, room, errors, { pin: true });
  expect(await station.until(() => (window as any).__lobby.ready() >= 1 && !!document.getElementById('inspectbar'), undefined, 90_000), 'the room and the bar are ready').toBe(true);
  return { station, page: station.page };
}

async function terminal(station: StationPage) {
  await station.page.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((p: any) => p.options)); });
  const n = await station.page.evaluate(() => (window as any).__lobby.volumes().length);
  expect(await station.until((k) => document.querySelectorAll('#ways.list [role="listbox"] [data-option]').length === k, n, 30_000), 'the terminal lists its books in a list box').toBe(true);
  return n;
}

const active = (page: Page) => page.evaluate(() => { const el = document.activeElement as HTMLElement | null; return el?.dataset.option !== undefined ? `option ${el.dataset.option}` : el?.id || el?.tagName || null; });

test('the Library list: Up and Down move through the books, Enter calls one, a second Enter reads it, and Escape gives the focus back to it', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the phone folds the list; the phone test covers it');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/', 'writing', errors);
  const n = await terminal(station);
  expect(n).toBeGreaterThan(1);
  await page.locator('#ways [data-option="0"]').focus();
  await page.keyboard.press('ArrowDown');
  expect(await active(page), 'Down moves to the next book').toBe('option 1');
  await page.keyboard.press('ArrowUp');
  expect(await active(page), 'Up moves back').toBe('option 0');
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => (window as any).__lobby.held()), 'moving calls no book').toBe(null);
  const slug = await page.evaluate(() => (window as any).__lobby.volumes()[1].slug);
  await page.keyboard.press('Enter');
  expect(await station.until((s) => (window as any).__lobby.held() === s, slug, 60_000), 'Enter calls the book').toBe(true);
  expect(await active(page), 'the focus stays on the book').toBe('option 1');
  await expect(page.locator('#ways [data-option="1"]')).toHaveAttribute('aria-current', 'true');
  expect(await station.until(() => (window as any).__station.focused.get()?.canRead === true, undefined, 60_000), 'the book can be read').toBe(true);
  expect(await page.evaluate(() => (window as any).__lobby.reader.state()), 'nothing reads yet').toBe('closed');
  await page.keyboard.press('Enter');
  expect(await station.until(() => (window as any).__lobby.reader.state() !== 'closed', undefined, 30_000), 'a second Enter reads the book').toBe(true);
  expect(await station.until(() => (window as any).__lobby.reader.state() === 'open', undefined, 60_000)).toBe(true);
  await page.keyboard.press('Escape');
  expect(await station.until(() => (window as any).__lobby.reader.state() === 'closed', undefined, 20_000), 'Escape closes the reading').toBe(true);
  expect(await station.until(() => document.activeElement === document.querySelector('#ways [aria-current]'), undefined, 5_000), 'the focus comes back to the book it came from').toBe(true);
  expect(errors).toEqual([]);
});

test('Left and Right move in the toolbar, and step the tour from elsewhere', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one keyboard run is enough');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/portfolio/', 'projects', errors);
  await page.evaluate(() => (window as any).__lobby.step(1));
  expect(await station.until(() => !!document.querySelector('#inspectbar [role="toolbar"]') && !document.getElementById('inspectbar')!.hidden, undefined, 30_000), 'the bar shows its toolbar').toBe(true);
  await expect(page.getByRole('toolbar', { name: 'Inspect controls' })).toHaveCount(1);
  const count = () => page.evaluate(() => document.getElementById('count')!.textContent);
  const first = await count();
  await page.locator('#back').focus();
  await page.keyboard.press('ArrowRight');
  expect(await active(page), 'Right moves from BACK to the previous button').toBe('prev');
  await page.keyboard.press('ArrowRight');
  expect(await active(page)).toBe('next');
  await sleep(300);
  expect(await count(), 'the arrows in the toolbar do not step the tour').toBe(first);
  await page.keyboard.press('Enter');
  expect(await station.until((c) => document.getElementById('count')!.textContent !== c, first, 15_000), 'Enter on the next button steps the tour').toBe(true);
  const second = await count();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ArrowRight');
  expect(await station.until((c) => document.getElementById('count')!.textContent !== c, second, 15_000), 'Right from the page steps the tour').toBe(true);
  await page.keyboard.press('Escape');
  expect(await station.until(() => (window as any).__station.focused.get() === null, undefined, 15_000), 'Escape goes back to the room').toBe(true);
  expect(errors).toEqual([]);
});

test("the Ring Line's stops are a menu, and a stop takes the visitor to its room", async ({ context }, testInfo) => {
  test.skip(testInfo.project.name === 'reduced', 'the desktop and phone runs cover it');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/', 'lobby', errors);
  const scripts: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()); });
  await page.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((p: any) => p.door?.stops)); });
  const trigger = page.locator('#ways .stops');
  await expect(trigger).toHaveCount(1, { timeout: 30_000 });
  await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
  await trigger.click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((el) => !!el.closest('#ways'))).toBe(true);
  const stops = await menu.getByRole('menuitem').evaluateAll((els) => els.map((el) => [el.getAttribute('data-to'), el.getAttribute('aria-disabled')]));
  expect(stops.length, 'the menu lists the stops').toBeGreaterThan(1);
  await menu.locator('[role="menuitem"][data-to="experience"]').click();
  const after = await page.evaluate(() => ({ menu: !!document.querySelector('#ways [role="menu"]'), presentation: document.querySelector('#ways [data-presentation]')?.getAttribute('data-presentation') ?? null, room: (window as any).__station.room.get(), focused: (window as any).__station.focused.get()?.name ?? null }));
  expect(await station.inRoom('experience'), `the stop takes the visitor to Navigation (${JSON.stringify(after)})`).toBe(true);
  expect(scripts.some((u) => u.includes('/Stops-')), 'the menu loads with the door').toBe(true);
  expect(scripts.filter((u) => u.includes('sheet-presentation')), 'the menu is a popover and loads no sheet code').toEqual([]);
  expect(errors).toEqual([]);
});

test('on a phone the Library list folds to the chosen book and opens again as a sheet', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/', 'writing', errors);
  const n = await terminal(station);
  await sleep(600);
  await page.screenshot({ path: testInfo.outputPath('phone-list.png') });
  const heights = await page.evaluate(() => [...document.querySelectorAll('#ways [data-option], #inspectbar button:not([hidden])')].map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(heights.every((h) => h >= 44), `each row and button is at least 44 px tall (${heights})`).toBe(true);
  const slug = await page.evaluate(() => (window as any).__lobby.volumes()[0].slug);
  await page.locator('#ways [data-option="0"]').tap();
  expect(await station.until((s) => (window as any).__lobby.held() === s, slug, 60_000), 'a tap calls the book').toBe(true);
  const folds = await station.until(() => document.getElementById('ways')!.classList.contains('chosen'), undefined, 10_000);
  const why = await page.evaluate(() => ({ ways: document.getElementById('ways')!.className, current: (window as any).__station.focused.get()?.current, pick: (window as any).__station.focused.get()?.pick, phone: matchMedia('(max-width: 720px)').matches }));
  expect(folds, `the list folds (${JSON.stringify(why)})`).toBe(true);
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#ways [data-option]')].filter((el) => el.getClientRects().length > 0).map((el) => (el as HTMLElement).dataset.option));
  expect(await shown(), 'only the chosen book shows').toEqual(['0']);
  await page.screenshot({ path: testInfo.outputPath('phone-folded.png') });
  await page.locator('#ways [data-option][aria-current]').tap();
  expect(await station.until((k) => [...document.querySelectorAll('#ways [data-option]')].filter((el) => el.getClientRects().length > 0).length === k, n, 10_000), 'a tap on it opens the list again').toBe(true);
  await sleep(600);
  await page.screenshot({ path: testInfo.outputPath('phone-open.png') });
  expect(errors).toEqual([]);
});

test('in the inspect state the page reads no layout in its frames', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the profile runs once');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/', 'writing', errors);
  await terminal(station);
  await page.locator('#ways [data-option="0"]').click();
  expect(await station.until(() => { const q = (window as any).__lobby.picks.find((x: any) => x.reads); return !!q?.live() && q.mesh.parent.visible; }, undefined, 60_000), 'the READ glyph shows over the book').toBe(true);
  expect(await station.camStill(), 'the camera settles').toBe(true);
  await sleep(1000);
  await page.evaluate(() => {
    const w = window as any, real = Element.prototype.getBoundingClientRect;
    w.__rects = 0;
    w.__stacks = [];
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const stack = String(new Error().stack).split('\n').slice(2).join(' | ');
      if (/https?:\/\//.test(stack)) { w.__rects++; if (w.__stacks.length < 4) w.__stacks.push(stack); }
      return real.call(this);
    };
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  await sleep(3000);
  const { profile } = await cdp.send('Profiler.stop');
  const calls = await page.evaluate(() => (window as any).__rects);
  const stacks = await page.evaluate(() => (window as any).__stacks as string[]);
  const parent = new Map<number, any>();
  for (const node of profile.nodes as any[]) for (const child of node.children ?? []) parent.set(child, node);
  const named = (profile.nodes as any[]).filter((node) => node.callFrame.functionName === 'getBoundingClientRect' && /^https?:/.test(parent.get(node.id)?.callFrame.url ?? '')).length;
  const frames = await page.evaluate(() => new Promise<number>((done) => { let k = 0; const t0 = performance.now(); const f = () => { k++; if (performance.now() - t0 < 500) requestAnimationFrame(f); else done(k); }; requestAnimationFrame(f); }));
  expect(frames, 'the frames run').toBeGreaterThan(5);
  expect(calls, `no getBoundingClientRect call in 3 s of the inspect state (${stacks.join(' // ')})`).toBe(0);
  expect(named, 'no getBoundingClientRect in the profile of the inspect state').toBe(0);
  expect(errors).toEqual([]);
});
