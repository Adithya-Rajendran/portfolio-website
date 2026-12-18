// End-to-end spec of the room's things: the keyboard walk, reading by Enter, the names a screen reader hears, the lock, projected labels and reduced motion
import { pressMarker, setLabels } from '../helpers/browser.ts';
import { expect, measured as test, ROOM_OF } from '../fixtures/site.ts';
import { StationPage, sleep } from '../pages/station.ts';

const GROUP = '[data-slot="scene-picks"]';

async function openRoom(ctx: import('@playwright/test').BrowserContext, path: string, errors: string[], pin = true) {
  const station = await StationPage.open(ctx, path, ROOM_OF[path.split('?')[0]], errors, { pin });
  const page = station.page;
  expect(await station.until(() => (window as any).__lobby.ready() >= 1 && (window as any).__station.picks.get().length > 0, undefined, 90_000), 'the room is ready and has things').toBe(true);
  expect(await station.until((sel) => document.querySelectorAll(`${sel} button`).length === (window as any).__station.picks.get().length, GROUP, 30_000), 'a button stands for each thing of the room').toBe(true);
  return { station, page };
}

const activePick = (page: import('@playwright/test').Page) => page.evaluate((sel) => (document.activeElement?.closest(sel) ? (document.activeElement as HTMLElement).dataset.pick ?? null : null), GROUP);

for (const path of Object.keys(ROOM_OF)) {
  test(`keyboard walk: Tab, the arrows, Enter and Escape in the room at ${path}`, async ({ context }) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    const { station, page } = await openRoom(context, path, errors);

    const picks = await page.evaluate(() => (window as any).__station.picks.get().map((p: any) => ({ id: p.id, name: p.name, verb: p.verb, kind: p.kind })));
    const group = page.getByRole('group', { name: 'Room things' });
    await expect(group).toHaveCount(1);
    const labels = await group.getByRole('button').evaluateAll((els) => els.map((el) => ({
      id: (el as HTMLElement).dataset.pick, name: el.getAttribute('aria-label') ?? '', sign: el.querySelector('.point-name span')?.textContent ?? '',
      result: el.querySelector('.point-name small')?.textContent ?? '', text: el.querySelector('.point-name')?.textContent?.trim(),
    })));
    const doors: Record<string, string> = { 'HUB LIFT': 'About', 'LAB ROUTE': 'Projects' };
    expect(labels.map((b) => b.id)).toEqual(picks.map((p: any) => p.id));
    labels.forEach(({ name, sign, result, text }, i) => {
      const p = picks[i];
      expect(sign.length).toBeGreaterThan(0);
      expect(name.toLowerCase()).toContain(sign.toLowerCase());
      if (result) {
        expect(text).toBe(sign + ' ' + result);
        expect(name).toContain(text);
      }
      if (doors[p.name]) expect(name).toBe(doors[p.name] + ': Enter');
      else if (result && sign.toLowerCase() === p.name.toLowerCase()) expect(name).toBe(`${sign} ${result}: ${p.verb}`);
      else expect(name.endsWith(`${p.name}: ${p.verb}`)).toBe(true);
    });
    for (const p of picks) expect(p.name.length * p.verb.length, `${p.id} has a name and a verb`).toBeGreaterThan(0);

    let at: string | null = null;
    for (let i = 0; i < 40 && !at; i++) { await page.keyboard.press('Tab'); at = await activePick(page); }
    expect(at, 'Tab reaches the things of the room').not.toBe(null);
    expect(await page.evaluate((id) => (window as any).__station.rectOf(id) !== null, at), 'Tab lands on a thing that shows').toBe(true);
    const nameOf = (id: string | null) => picks.find((p: any) => p.id === id)?.name;
    expect(await station.until((n) => (window as any).__lobby.display.state().lock?.name === n, nameOf(at), 15_000), 'the lock stands on the thing in focus').toBe(true);

    const seen = new Set([at]);
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'End', 'Home']) {
      await page.keyboard.press(key);
      const now = await activePick(page);
      expect(now, `${key} keeps focus on the things`).not.toBe(null);
      seen.add(now);
      expect(await page.evaluate(() => (window as any).__station.focused.get()), `${key} does not step the tour while a thing has focus`).toBe(null);
    }
    const shown = await page.evaluate(() => (window as any).__station.picks.get().filter((p: any) => (window as any).__station.rectOf(p.id)).length);
    if (shown > 1) expect(seen.size, 'the arrows move among the things that show').toBeGreaterThan(1);

    let target = await activePick(page);
    for (let i = 0; i < 8 && picks.find((p: any) => p.id === target)?.kind === 'door'; i++) {
      await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
      target = await activePick(page);
    }
    expect(await station.until((n) => (window as any).__lobby.display.state().lock?.name === n, nameOf(target), 15_000), 'the lock follows the focus').toBe(true);
    await page.keyboard.press('Enter');
    expect(await station.until((id) => (window as any).__station.focused.get()?.pick === id, target, 15_000), 'Enter inspects the thing in focus, as a click does').toBe(true);
    await expect(page.locator(`${GROUP} [data-pick="${target}"]`)).toHaveAttribute('aria-pressed', 'true');
    expect(await station.until(() => (window as any).__lobby.display.state().lock === null, undefined, 15_000), 'the lock drops for the thing in focus').toBe(true);
    await page.keyboard.press('Escape');
    expect(await station.until(() => (window as any).__station.focused.get() === null, undefined, 15_000), 'Escape goes back to the room').toBe(true);
    expect(await page.evaluate(() => (window as any).__lobby.mode().room)).toBe(ROOM_OF[path]);
    await page.keyboard.press('Escape');
    expect(await station.until((sel) => !document.activeElement?.closest(sel), GROUP, 15_000), 'Escape in the wide view leaves the button').toBe(true);
    expect(await station.until(() => (window as any).__lobby.display.state().lock === null, undefined, 15_000), 'and the lock goes').toBe(true);
    await sleep(500);
    expect(errors).toEqual([]);
  });
}

test('the lock on the button in focus moves only with its thing, the display is still once settled, and nothing loops', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the phone profile has this walk in the keyboard spec');
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/', errors);
  await setLabels(page, false);
  await expect(page.locator('.picks [data-pin]')).toHaveCount(0);
  let at: string | null = null;
  for (let i = 0; i < 40 && !at; i++) { await page.keyboard.press('Tab'); at = await activePick(page); }
  expect(at).not.toBe(null);
  expect(await station.until(() => !!(window as any).__lobby.display.state().lock, undefined, 15_000)).toBe(true);
  const drift = await page.evaluate(async (id) => {
    let most = 0;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const lock = (window as any).__lobby.display.state().lock, r = (window as any).__station.rectOf(id);
      if (!lock || !r) return Infinity;
      most = Math.max(most, ...[r.x, r.y, r.width, r.height].map((v: number, k: number) => Math.abs(v - lock.rect[k])));
    }
    return most;
  }, at);
  expect(drift, 'the lock stands on the rectangle of its thing in each frame').toBeLessThan(0.2);
  const hit = await page.evaluate(() => { const r = (window as any).__lobby.display.state().lock.rect; return document.elementFromPoint(r[0] + r[2] / 2, r[1] + r[3] / 2)?.id ?? null; });
  expect(hit, 'the pointer goes through the lock and the button to the canvas').toBe('scene');

  const kinds = await page.evaluate(() => Object.fromEntries((window as any).__station.picks.get().map((p: any) => [p.id, p.kind])));
  for (let i = 0; i < 8 && kinds[at!] === 'door'; i++) { await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight'); at = await activePick(page); }
  await page.keyboard.press('Enter');
  expect(await station.until((id) => (window as any).__station.focused.get()?.pick === id, at, 15_000)).toBe(true);
  let last = '', calm = 0;
  for (let i = 0; i < 180 && calm < 3; i++) {
    const eye = await page.evaluate(() => (window as any).__lobby.camera.position.toArray().map((x: number) => x.toFixed(4)).join() + (window as any).__lobby.display.state().gliding);
    calm = eye === last ? calm + 1 : 0;
    last = eye;
    await sleep(500);
  }
  expect(calm, 'the camera comes to rest on the thing').toBe(3);
  const a = await station.dstate();
  await sleep(1500);
  const b = await station.dstate();
  expect(b, 'display.state() is the same over 1.5 s once settled').toEqual(a);
  expect(Object.keys(a)).toEqual(['lock', 'named', 'hint', 'gliding', 'cue']);
  const loops = await page.evaluate(() => document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations === Infinity && (x.effect as KeyframeEffect).target?.closest?.('#hud, #inspectbar, #lock, #cue, [data-slot="scene-picks"]')).length);
  expect(loops, 'no animation of the display loops for ever').toBe(0);
  expect(errors).toEqual([]);
});

test('the All notes marker opens the catalogue, clears during inspection and returns on Escape', async ({ context, profile, siteData }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/blog/?rollat=20', errors, false);
  const pin = page.locator('.picks [data-pin="name"] [data-kind="terminal"]');
  const label = pin.locator('.point-name');
  await expect(label).toBeVisible({ timeout: 60_000 });
  await expect(label).toHaveText('All notes');
  await expect(pin).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#cue')).toBeHidden();
  expect((await station.dstate()).lock).toBeNull();
  if (profile.still) {
    const animations = await pin.evaluate((el) => [getComputedStyle(el).animationName, getComputedStyle(el.querySelector('.reticle')!, '::after').animationName]);
    expect(animations, 'reduced motion disables both marker animations').toEqual(['none', 'none']);
  }
  await pressMarker(label, profile.phone);
  await expect(page.locator('#ways.list [data-option]')).toHaveCount(siteData.posts.length, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__station?.focused.get()?.name), 'the focus stays on the catalogue terminal').toBe(siteData.content.display.catalogue);
  expect((await station.dstate()).named).toBe('Catalogue');
  await expect(label).toBeHidden();
  await expect(page.locator('#cue')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(label).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#inspectbar')).toBeHidden();
  expect((await station.dstate()).cue).toBeNull();
  expect(errors).toEqual([]);
});

test('Projects: the arrows move among the things that show, a second Enter reads, and Escape from the reader gives focus back', async ({ context }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/portfolio/', errors);
  const shown = await page.evaluate(() => (window as any).__station.picks.get().filter((p: any) => (window as any).__station.rectOf(p.id)).length);
  expect(shown, 'more than one thing of Projects shows').toBeGreaterThan(1);
  let at: string | null = null;
  for (let i = 0; i < 40 && !at; i++) { await page.keyboard.press('Tab'); at = await activePick(page); }
  expect(at, 'Tab reaches the things of Projects').not.toBe(null);
  const seen = new Set([at]);
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'End', 'Home']) {
    await page.keyboard.press(key);
    seen.add(await activePick(page));
  }
  expect(seen.has(null), 'the arrows keep focus on the things').toBe(false);
  expect(seen.size, 'the arrows move focus from one thing to another').toBeGreaterThan(1);

  const study = page.getByRole('button', { name: 'DRIVING DETECTION STUDY: READ' });
  await expect(study).toHaveCount(1);
  const id = await study.getAttribute('data-pick');
  expect(await station.until((i) => (window as any).__station.rectOf(i) !== null, id, 30_000), 'the study shows').toBe(true);
  await study.focus();
  expect(await activePick(page)).toBe(id);
  await page.keyboard.press('Enter');
  expect(await station.until((i) => { const f = (window as any).__station.focused.get(); return f?.pick === i && f.canRead; }, id, 60_000), 'the first Enter inspects the study').toBe(true);
  expect(await page.evaluate(() => (window as any).__station.reader.get().state), 'the first Enter does not read').toBe('closed');
  expect(await activePick(page), 'focus stays on the study').toBe(id);
  await page.keyboard.press('Enter');
  expect(await station.until(() => (window as any).__station.reader.get().state === 'open', undefined, 90_000), 'the second Enter reads the study').toBe(true);
  await page.keyboard.press('Escape');
  expect(await station.until(() => (window as any).__station.reader.get().state === 'closed', undefined, 20_000), 'Escape closes the reader').toBe(true);
  const back = await page.evaluate(() => {
    const want = document.querySelector('#ways [aria-current], #enter:not([hidden]), #ways [data-option]') ?? document.querySelector('.hero .cta') ?? document.querySelector('#back');
    return { ok: !!want && document.activeElement === want, want: want?.id || want?.className || null, now: document.activeElement?.id || document.activeElement?.tagName || null };
  });
  expect(back.ok, `Escape from the reader gives focus to the bar (${JSON.stringify(back)})`).toBe(true);
  expect(errors).toEqual([]);
});

test('the pointer on a thing brings the lock, off it the lock goes, a press takes it away, and a tap brings none', async ({ context }, testInfo) => {
  test.setTimeout(300_000);
  const phone = testInfo.project.name === 'phone';
  const errors: string[] = [];
  const { station, page } = await openRoom(context, '/portfolio/', errors);
  await setLabels(page, false);
  const n = await page.evaluate(() => (window as any).__lobby.picks.length);
  let c: { x: number; y: number } | null = null;
  for (let i = 0; i < n && !c; i++) { const q = await station.pickPoint(i); if (q.inside && q.reaches && q.top === 'scene') c = q; }
  expect(c, 'a thing of Projects can be pointed at').not.toBe(null);
  const lockNow = () => page.evaluate(() => (window as any).__lobby.display.state().lock);
  if (phone) {
    await page.evaluate(() => { const w = window as any; w.__lockEver = false; setInterval(() => { if (w.__lobby.display.state().lock) w.__lockEver = true; }, 8); });
    await page.touchscreen.tap(c!.x, c!.y);
    expect(await station.until(() => (window as any).__station.focused.get() !== null, undefined, 25_000), 'the tap inspects the thing').toBe(true);
    await sleep(1200);
    expect(await page.evaluate(() => (window as any).__lockEver), 'a tap brings no lock at any moment').toBe(false);
    expect(errors).toEqual([]);
    return;
  }
  await page.mouse.move(c!.x - 30, c!.y - 30);
  await page.mouse.move(c!.x, c!.y, { steps: 6 });
  expect(await station.until(() => !!(window as any).__lobby.display.state().lock, undefined, 20_000), 'the pointer on the thing brings the lock').toBe(true);
  const [l, t, w, h] = (await lockNow()).rect;
  expect(c!.x >= l - 0.5 && c!.x <= l + w + 0.5 && c!.y >= t - 0.5 && c!.y <= t + h + 0.5, 'the lock holds the pointer').toBe(true);
  const dom = await page.evaluate(() => {
    const e = document.getElementById('lock')!;
    return { hidden: e.hidden, aria: e.getAttribute('aria-hidden'), takes: [e, ...e.querySelectorAll('*')].filter((x) => getComputedStyle(x).pointerEvents !== 'none').length };
  });
  expect(dom, '#lock shows, a screen reader does not hear it, and it takes no pointer').toEqual({ hidden: false, aria: 'true', takes: 0 });
  const vp = page.viewportSize()!;
  let off = false;
  for (const [fx, fy] of [[0.02, 0.5], [0.98, 0.5], [0.5, 0.04], [0.02, 0.96], [0.98, 0.96], [0.02, 0.04], [0.98, 0.04]]) {
    await page.mouse.move(fx * vp.width, fy * vp.height, { steps: 4 });
    await sleep(400);
    if (await page.evaluate(() => (window as any).__station.pointed.get() === null)) { off = true; break; }
  }
  expect(off, 'the test found a point off the things').toBe(true);
  expect(await station.until(() => (window as any).__lobby.display.state().lock === null, undefined, 20_000), 'off the thing the lock goes').toBe(true);
  await page.mouse.move(c!.x, c!.y, { steps: 6 });
  expect(await station.until(() => !!(window as any).__lobby.display.state().lock, undefined, 20_000)).toBe(true);
  await page.mouse.down();
  expect(await station.until(() => (window as any).__lobby.display.state().lock === null, undefined, 8_000), 'a press on the thing takes the lock away').toBe(true);
  await page.mouse.up();
  expect(await station.until(() => (window as any).__station.focused.get() !== null, undefined, 30_000), 'the click inspects the thing').toBe(true);
  expect(errors).toEqual([]);
});
