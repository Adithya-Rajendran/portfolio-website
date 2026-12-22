// End-to-end spec of the inspect bar: the Library list and its keys, the toolbar, the Hub lift's menu, the phone list and no layout reads in frames
import type { Page } from '@playwright/test';
import { expect, measured as test } from '../fixtures/site.ts';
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
  await expect(station.page.locator('#named > span')).toHaveText('Catalogue');
  await expect(station.page.locator('#ways').getByRole('status')).toHaveText('Choose a note for the drone to bring.');
  return n;
}

async function watchDelivery(page: Page) {
  return page.locator('#ways.list').evaluateHandle((list) => {
    const phases: { message: string; button: string | null; tops: number[] }[] = [];
    const observer = new MutationObserver(record);
    function record() {
      const message = list.querySelector('[role="status"]')?.textContent;
      if (!message || phases.at(-1)?.message === message) return;
      const button = list.querySelector('#enter:not([hidden])')?.getAttribute('aria-label') ?? null;
      const tops = [...list.querySelectorAll<HTMLElement>('[data-option]')].map((row) => row.offsetHeight ? row.offsetTop : -1);
      phases.push({ message, button, tops });
      if (message === 'Note delivered') observer.disconnect();
    }
    record();
    observer.observe(list, { childList: true, characterData: true, subtree: true });
    return phases;
  });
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
  const delivery = await watchDelivery(page);
  await page.keyboard.press('Enter');
  expect(await station.until((s) => (window as any).__lobby.held() === s, slug, 60_000), 'Enter calls the book').toBe(true);
  expect(await active(page), 'the focus stays on the book').toBe('option 1');
  await expect(page.locator('#ways [data-option="1"]')).toHaveAttribute('aria-current', 'true');
  expect(await station.until(() => (window as any).__station.focused.get()?.canRead === true, undefined, 60_000), 'the book can be read').toBe(true);
  await expect(page.locator('#ways').getByRole('status')).toHaveText('Note delivered');
  await expect(page.getByRole('button', { name: 'Read note', exact: true })).toBeVisible();
  const phases = await delivery.jsonValue();
  await delivery.dispose();
  expect(phases.map(({ message, button }) => [message, button])).toEqual([
    ['Choose a note for the drone to bring.', null],
    ...(testInfo.project.name === 'reduced' ? [] : [['Drone en route', 'Read now']]),
    ['Note delivered', 'Read note'],
  ]);
  expect(phases[0].tops).toHaveLength(n);
  expect(phases[0].tops.every((y) => y >= 0)).toBe(true);
  for (const phase of phases.slice(1)) {
    expect(phase.tops.flatMap((y, i) => y >= 0 ? [i] : []), 'only the requested book remains in the folded projection').toEqual([1]);
    expect(phase.tops, 'the chosen title stays put while the drone delivers it').toEqual(phases[1].tops);
  }
  expect(await page.evaluate(() => (window as any).__lobby.reader.state()), 'nothing reads yet').toBe('closed');
  await page.keyboard.press('Enter');
  expect(await station.until(() => (window as any).__lobby.reader.state() !== 'closed', undefined, 30_000), 'a second Enter reads the book').toBe(true);
  expect(await station.until(() => (window as any).__lobby.reader.state() === 'open', undefined, 60_000)).toBe(true);
  await expect(page.locator('#back')).toBeHidden();
  await expect(page.locator('#reader.open .reader-close')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await station.until(() => (window as any).__lobby.reader.state() === 'closed', undefined, 20_000), 'Escape closes the reading').toBe(true);
  await expect(page.locator('#named > span')).toHaveText('Catalogue');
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

test("the Hub lift's stops are a menu, and a stop takes the visitor to its room", async ({ context }, testInfo) => {
  test.skip(testInfo.project.name === 'reduced', 'the desktop and phone runs cover it');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/', 'lobby', errors);
  const scripts: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()); });
  await page.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((p: any) => p.door?.label === 'HUB LIFT')); });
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
  await expect(page.locator('#ways').getByRole('status')).toHaveText('Note delivered');
  await page.getByRole('button', { name: 'Read note', exact: true }).tap();
  await expect(page.locator('#reader.open article h1')).toBeVisible();
  await expect(page.locator('#back')).toBeHidden();
  await page.locator('.reader-close').tap();
  await expect(page.locator('#named > span')).toHaveText('Catalogue');
  await expect(page.locator('#ways.chosen [data-option][aria-current]')).toBeVisible();
  expect(await shown(), 'closing the reader restores the same book').toEqual(['0']);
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
  const frames = await page.evaluate(() => new Promise<number>((done) => { let k = 0; const t0 = performance.now(); const f = () => { k++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else done(k); }; requestAnimationFrame(f); }));
  expect(frames, 'the frames run').toBeGreaterThan(5);
  expect(calls, `no getBoundingClientRect call in 3 s of the inspect state (${stacks.join(' // ')})`).toBe(0);
  expect(named, 'no getBoundingClientRect in the profile of the inspect state').toBe(0);
  expect(errors).toEqual([]);
});

type GlyphFrame = { above: number; below: number; gap: number; spine: number };

async function watchGlyph(page: Page) {
  await page.evaluate(() => {
    const w = window as any, s = w.__station, THREE = w.__modules?.THREE ?? w.__qaGeometry;
    w.__cov = null;
    w.__glyph = [];
    const real = s.setCovered.bind(s);
    s.setCovered = (region: 'bar', rect: any) => { w.__cov = rect ? { ...rect } : null; real(region, rect); };
    const tick = () => {
      const l = w.__lobby, q = l.picks.find((x: any) => x.reads), m = q?.mesh, c = w.__cov;
      if (m && m.parent.visible && c) {
        const glyph = m.parent;
        l.camera.updateMatrixWorld(true);
        glyph.updateWorldMatrix(true, false);
        const g = glyph.geometry.parameters;
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const v = new THREE.Vector3((x * g.width) / 2, (y * g.height) / 2, 0).applyMatrix4(glyph.matrixWorld).project(l.camera);
          const px = (v.x * 0.5 + 0.5) * innerWidth, py = (-v.y * 0.5 + 0.5) * innerHeight;
          top = Math.min(top, py); bottom = Math.max(bottom, py); left = Math.min(left, px); right = Math.max(right, px);
        }
        if (right > c.left && left < c.right) {
          const panel = document.getElementById('inspectbar')!.getBoundingClientRect();
          const book = s.debug.room.terminal.enterTarget();
          const mid = (top + bottom) / 2;
          const spine = book && new THREE.Vector3(0, .026, 0).applyMatrix4(book.matrixWorld).project(l.camera);
          const offset = spine ? Math.max(Math.abs((spine.x + 1) * innerWidth - left - right) / 12,
            Math.abs((1 - spine.y) * innerHeight - 2 * mid) / (.14 * innerHeight)) : Infinity;
          const gap = (bar: DOMRect) => Math.max(bar.top - Math.max(bottom, mid + 22), Math.min(top, mid - 22) - bar.bottom);
          w.__glyph.push({ above: panel.top - bottom, below: top - panel.bottom, gap: Math.min(gap(c), gap(panel)), spine: offset });
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const frames = (page: Page) => page.evaluate(() => (window as any).__glyph.splice(0) as GlyphFrame[]);

function clearOfPanel(list: GlyphFrame[], what: string) {
  expect(list.length, what + ' has visible frames').toBeGreaterThan(0);
  expect(list.filter((frame) => frame.gap < -.5), what + ' keeps the marker and touch area clear of both panel bounds').toEqual([]);
  return list.at(-1)!;
}

test('the delivered book marker clears the controls and stays on the spine as the catalogue opens and folds', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name === 'reduced', 'the desktop and phone runs cover it');
  test.setTimeout(300_000);
  const phone = testInfo.project.name === 'phone';
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/', 'writing', errors);
  await terminal(station);
  await watchGlyph(page);
  const slug = await page.evaluate(() => (window as any).__lobby.volumes()[0].slug);
  if (phone) await page.locator('#ways [data-option="0"]').tap();
  else await page.locator('#ways [data-option="0"]').click();
  expect(await station.until((s) => (window as any).__lobby.held() === s, slug, 60_000), 'the book comes').toBe(true);
  expect(await station.until(() => { const q = (window as any).__lobby.picks.find((x: any) => x.reads); return !!q?.live() && q.mesh.parent.visible; }, undefined, 60_000), 'the READ glyph shows').toBe(true);
  expect(await station.camStill(), 'the camera settles').toBe(true);
  await sleep(800);
  const initial = clearOfPanel(await frames(page), 'delivery');
  expect(initial.above, 'the marker clears the folded list by at least 34 px').toBeGreaterThanOrEqual(33.5);
  const current = page.locator('#ways [data-option][aria-current]');
  for (const state of ['open', 'folded', 'open', 'folded']) {
    if (phone) await current.tap(); else await current.click();
    await expect(page.locator('#ways.chosen')).toHaveCount(state === 'folded' ? 1 : 0);
    await sleep(660);
    const samples = await frames(page);
    const end = clearOfPanel(samples, state);
    expect(samples.filter((frame) => frame.spine > 1), 'the marker stays within 6 px of the spine and 7% of screen height of the book center').toEqual([]);
    expect(state === 'folded' ? end.above : end.below, state + ' leaves at least 34 px between the panel and marker').toBeGreaterThanOrEqual(33.5);
  }
  expect(errors).toEqual([]);
});

test("the keys of an open menu: Escape closes it and a second Escape goes back, Tab moves on, Left and Right keep the focus on its button", async ({ context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the keys run once');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/', 'lobby', errors);
  await page.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((p: any) => p.door?.label === 'HUB LIFT')); });
  const trigger = page.locator('#ways .stops');
  await expect(trigger).toHaveCount(1, { timeout: 30_000 });
  const door = await page.evaluate(() => (window as any).__station.focused.get()?.pick);
  const menu = page.locator('#ways [role="menu"]');
  const openMenu = async () => {
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')), 'the focus is in the menu').toBe(true);
  };
  const onTrigger = () => page.evaluate(() => !!document.activeElement?.classList.contains('stops'));
  const focusedPick = () => page.evaluate(() => (window as any).__station.focused.get()?.pick ?? null);
  const place = () => page.evaluate(() => { const at = document.activeElement as HTMLElement; return { tag: at.tagName, id: at.id, cls: at.className, text: at.textContent }; });

  await openMenu();
  await page.keyboard.press('ArrowRight');
  await expect(menu).toBeHidden();
  expect(await onTrigger(), 'Right closes the menu and keeps the focus on its button').toBe(true);
  expect(await focusedPick(), 'Right in the menu does not step the tour').toBe(door);
  await openMenu();
  await page.keyboard.press('ArrowLeft');
  await expect(menu).toBeHidden();
  expect(await onTrigger(), 'Left closes the menu and keeps the focus on its button').toBe(true);
  expect(await focusedPick(), 'Left in the menu does not step the tour').toBe(door);

  const next = await page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>(':is(button:not([disabled]):not([hidden]), a[href], [tabindex]):not([tabindex="-1"])')].filter((el) => el.getClientRects().length > 0 && !el.closest('[role="menu"]'));
    const i = all.findIndex((el) => el.classList.contains('stops'));
    const at = all[i + 1] ?? all[i];
    return { tag: at.tagName, id: at.id, cls: at.className, text: at.textContent };
  });
  await openMenu();
  await page.keyboard.press('Tab');
  await expect(menu).toBeHidden();
  expect(await place(), 'Tab closes the menu and moves the focus to the next control after its button').toEqual(next);
  expect(await focusedPick(), 'Tab does not leave the door').toBe(door);

  await trigger.focus();
  await page.keyboard.press('Shift+Tab');
  const previous = await place();
  await openMenu();
  await page.keyboard.press('Shift+Tab');
  await expect(menu).toBeHidden();
  expect(await place(), 'Shift and Tab move the focus to the same control from the open menu as from its button').toEqual(previous);
  expect(await focusedPick(), 'Shift and Tab do not leave the door').toBe(door);

  await openMenu();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expect(await onTrigger(), 'Escape closes the menu and gives the focus back to its button').toBe(true);
  await sleep(300);
  expect(await focusedPick(), 'the first Escape does not leave the door').toBe(door);
  await page.keyboard.press('Escape');
  expect(await station.until(() => !(window as any).__station.focused.get(), undefined, 10_000), 'a second Escape goes back').toBe(true);
  expect(errors).toEqual([]);
});
