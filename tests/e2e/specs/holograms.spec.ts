// Lectern hit targets, projected anchors, scrolling, room navigation and dismissal.
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { labelContrast, openDirectory, pressMarker, setLabels, viewPath } from '../helpers/browser.ts';

async function anchored(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const station = window.__station!;
    const source = station.rectOf(station.focused.get()!.pick)!;
    const ring = document.querySelector('.catalogue .holo-origin')!.getBoundingClientRect();
    const panel = document.querySelector('.catalogue')!.getBoundingClientRect();
    return panel.top >= 0 && panel.left >= 0 && panel.right <= innerWidth &&
      Math.abs(ring.left + ring.width / 2 - source.left - source.width / 2) < 3 &&
      Math.abs(ring.top + ring.height / 2 - source.top - source.height * .34) < 3;
  })).toBe(true);
}

async function lift(page: Page) {
  const list = (await page.locator('#ways .choices').boundingBox())!;
  const client = await page.context().newCDPSession(page);
  try {
    const x = list.x + list.width / 2, y = list.y + list.height * .85;
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', top: number) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: top }] });
    await send('touchStart', y);
    for (let i = 1; i <= 6; i++) await send('touchMove', y - list.height * .1 * i);
    await send('touchEnd', 0);
  } finally { await client.detach(); }
}

test('the Projects label stays legible and under the pointer while the camera settles', async ({ page, profile }) => {
  await page.goto(viewPath('/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  const projects = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: 'Projects' });
  await expect(projects).toBeVisible();
  if (profile.phone) await pressMarker(projects, true);
  else {
    await page.mouse.move(profile.width * .88, profile.height * .34);
    await page.waitForTimeout(260);
    const box = (await projects.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const held = await projects.evaluate(async (el) => {
      const initial = el.getBoundingClientRect();
      const colors = new Set<string>();
      let drift = 0, covered = false;
      for (let i = 0; i < 24; i++) {
        await new Promise(requestAnimationFrame);
        const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
        colors.add([style.color, style.backgroundColor, style.borderColor].join('/'));
        drift = Math.max(drift, Math.hypot(rect.x - initial.x, rect.y - initial.y));
        for (const x of [initial.left + 3, initial.right - 3]) {
          const y = initial.top + initial.height / 2;
          if (!el.contains(document.elementFromPoint(x, y))) covered = true;
        }
      }
      return { drift, covered, colors: colors.size };
    });
    expect(held.covered).toBe(false);
    expect(held.drift).toBeLessThan(1);
    expect(held.colors).toBe(1);
    expect(await projects.evaluate(labelContrast)).toBeGreaterThan(4.5);
    const other = page.locator('.picks .door-links [data-stop="writing"]');
    await other.focus();
    await expect(other).toBeFocused();
    await pressMarker(projects);
  }
  await page.waitForFunction(() => window.__station?.room.get().id === 'projects' && window.__station.wideAtRest.get(), undefined, { timeout: 120_000 });
});

test('the bare lectern projects the catalogue and a background press returns to the room', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/blog/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, true);
  await expect(page.locator('.picks [data-pin="name"] .signal[data-kind="terminal"] .point-name')).toBeVisible();
  await expect(page.locator('.hero .cta')).toBeHidden();
  const studies = page.locator('#hud .study-links a');
  await expect(studies.first()).toBeHidden();
  const menu = await openDirectory(page, 'This room', profile.phone);
  await expect(studies.first()).toBeVisible();
  await menu.getByRole('button', { name: 'Close directory' }).click();
  await setLabels(page, false);
  await expect(page.locator('.hero .cta')).toBeVisible();
  const { x, y, id } = await page.evaluate(() => {
    const station = window.__station!;
    const lectern = station.picks.get().find((item) => item.kind === 'terminal')!;
    const rect = station.rectOf(lectern.id)!;
    const x = rect.left + rect.width / 2, y = rect.top + rect.height * .5;
    return { x, y, id: document.elementFromPoint(x, y)?.id };
  });
  expect(id).toBe('scene');
  if (profile.phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  const projection = page.locator('#inspectbar.catalogue.hologram');
  await expect(projection).toBeVisible();
  await expect(page.locator('#leave')).toBeHidden();
  await page.waitForFunction(() => !window.__station!.gliding.get());
  await anchored(page);
  await page.setViewportSize({ width: profile.width - 40, height: profile.height - 40 });
  await anchored(page);
  if (profile.still) await expect(projection).toHaveCSS('animation-name', 'none');
  if (profile.phone) await page.touchscreen.tap(4, 225); else await page.mouse.click(4, 225);
  await expect(projection).toBeHidden();
  await expect(page.getByRole('button', { name: '2D view' })).toBeVisible();
  await expect(page.locator('.hero .cta')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the lectern hands keyboard focus to the catalogue and takes it back on Escape', async ({ page }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/blog/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, true);
  const trigger = page.getByRole('button', { name: /All notes/ });
  await trigger.press('Enter');
  const options = page.getByRole('listbox', { name: 'Catalogue volumes' }).getByRole('option');
  await expect(options.first()).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(options.last()).toBeFocused();
  await expect(options.last()).toBeInViewport({ ratio: .98 });
  await page.keyboard.press('Home');
  await expect(options.first()).toBeFocused();
  expect(await page.evaluate(() => window.__station!.debug.held())).toBeNull();
  await page.keyboard.press('Escape');
  await expect(page.locator('#inspectbar')).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.waitForFunction(() => window.__station?.wideAtRest.get());
  await page.keyboard.press('Enter');
  const close = page.getByRole('button', { name: 'Back to library' });
  await expect(close).toBeVisible();
  await close.press('Space');
  await expect(page.locator('#inspectbar')).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(errors).toEqual([]);
});

test('field notes scroll without requesting a book until the visitor chooses one', async ({ page, profile, siteData }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/blog/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, false);
  await page.locator('.hero .cta').click();
  const list = page.getByRole('listbox', { name: 'Catalogue volumes' });
  const up = page.getByRole('button', { name: 'Scroll up' });
  const down = page.getByRole('button', { name: 'Scroll down' });
  await expect(list).toBeVisible();
  await page.waitForFunction(() => !window.__station!.gliding.get());
  await anchored(page);
  if (await list.evaluate(el => el.scrollHeight === el.clientHeight)) {
    await expect(up).toBeHidden();
    await expect(down).toBeHidden();
    await page.setViewportSize({ width: profile.width, height: 540 });
    await expect.poll(() => list.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(10);
    await anchored(page);
  }
  await expect(up).toBeDisabled();
  await expect(down).toBeEnabled();
  const scroll = () => list.evaluate((el) => el.scrollTop);
  if (profile.phone) await lift(page);
  else {
    await list.hover();
    const halfPage = await list.evaluate((el) => Math.floor(el.clientHeight / 2));
    await page.mouse.wheel(0, halfPage);
  }
  await expect.poll(scroll).toBeGreaterThan(10);
  await expect(up).toBeEnabled();
  await up.click();
  await expect.poll(scroll).toBe(0);
  await expect(up).toBeDisabled();
  const positions = await list.evaluate(async (el) => {
    const after: number[] = [];
    const move = () => after.push(el.scrollTop);
    el.addEventListener('scroll', move);
    try {
      document.querySelector<HTMLButtonElement>('#inspectbar .holo-scroll button:last-child')!.click();
      for (let i = 0; i < 20 && after.length < 3; i++) await new Promise(requestAnimationFrame);
      return after;
    } finally { el.removeEventListener('scroll', move); }
  });
  if (profile.still) expect(positions).toHaveLength(1);
  else expect(positions.length).toBeGreaterThan(1);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  const entries = list.locator('[data-option]');
  const titleSize = await entries.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(titleSize).toBeGreaterThanOrEqual(profile.phone ? 16 : 20);
  if (!profile.phone) expect((await list.boundingBox())!.width).toBeGreaterThan(600);
  await entries.first().focus();
  await page.keyboard.press('End');
  await expect(entries.last()).toBeFocused();
  await expect(entries.last()).toBeInViewport({ ratio: .98 });
  await expect(down).toBeDisabled();
  await expect(page.locator('#ways [aria-current]')).toHaveCount(0);
  await expect(page.locator('#enter')).toBeHidden();
  expect(await page.evaluate(() => window.__station!.debug.held())).toBeNull();
  await page.keyboard.press('Home');
  await expect(entries.first()).toBeFocused();
  await expect(up).toBeDisabled();
  await page.keyboard.press('ArrowDown');
  await expect(entries.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ways.chosen [aria-current]')).toContainText(siteData.posts[1].title);
  await expect(page.locator('#inspectbar .holo-scroll')).toBeHidden();
  await expect(page.locator('#enter')).toBeEnabled();
  if (profile.phone) {
    await expect(page.locator('.delivery')).toHaveText('Note delivered', { timeout: 60_000 });
    await page.setViewportSize({ width: 568, height: 320 });
    const close = page.getByRole('button', { name: 'Back to library' });
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect.poll(() => close.evaluate((button) => {
      const r = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    })).toBe(true);
    await close.tap();
    await expect(page.locator('#inspectbar')).toBeHidden();
    await page.waitForFunction(() => window.__station?.wideAtRest.get());
  }
  expect(errors).toEqual([]);
});

test('the station projection reaches Writing by keyboard and by touch on small screens', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, true);
  const marker = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: 'Station design' });
  await pressMarker(marker, profile.phone);
  const panel = page.locator('#inspectbar.station-panel');
  await expect(panel).toBeVisible();
  await expect(page.locator('#leave')).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Back to Atrium' })).toHaveCSS('width', '44px');
  const modules = page.getByRole('navigation', { name: 'Visit a module' });
  if (profile.phone) {
    await expect(modules).toBeHidden();
    await page.getByRole('button', { name: 'Rooms', exact: true }).tap();
    await page.locator('#directory').getByRole('link', { name: /Writing/ }).tap();
  } else {
    const links = modules.getByRole('link');
    await page.keyboard.press('ArrowDown');
    await expect(links.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(links.last()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(links.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(links.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(links.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(modules.getByRole('link', { name: /Writing/ })).toBeFocused();
    await expect(page).toHaveURL(viewPath('/'));
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => window.__station?.room.get().id === 'writing' && window.__station.wideAtRest.get(), undefined, { timeout: 120_000 });
  await expect(page.locator('#directory')).toBeHidden();
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test('the directory keeps key navigation and scrolling within the projection', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await page.setViewportSize({ width: 780, height: 414 });
  const opener = page.getByRole('button', { name: 'Rooms', exact: true });
  if (profile.phone) await opener.tap(); else await opener.click();
  const panel = page.locator('#directory.hologram');
  await expect(panel).toBeVisible();
  await expect(page.locator('#leave')).toBeHidden();
  await expect(page.locator('.hero')).toBeHidden();
  const rooms = panel.getByRole('tab', { name: 'All rooms' });
  const settings = panel.getByRole('tab', { name: 'Settings' });
  await expect(rooms).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(panel.getByRole('tab', { name: 'This room' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute('aria-selected', 'true');
  const down = panel.getByRole('button', { name: 'Scroll down' });
  await expect(down).toBeEnabled();
  if (profile.phone) await down.tap(); else await down.click();
  const distance = () => panel.locator('.directory-body').evaluate((el) => el.scrollTop);
  await expect.poll(distance).toBeGreaterThan(55);
  await settings.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(panel.getByRole('tab', { name: 'This room' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(rooms).toBeFocused();
  await expect.poll(distance).toBe(0);
  const links = panel.locator('.selection a');
  await page.keyboard.press('ArrowDown');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(links.last()).toBeFocused();
  await expect(links.last()).toBeInViewport({ ratio: .98 });
  await page.keyboard.press('Home');
  await expect(links.first()).toBeFocused();
  await expect(page).toHaveURL(viewPath('/'));
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
  for (const name of ['This room', 'Settings'] as const) {
    await openDirectory(page, name, profile.phone);
    await expect(panel).toBeVisible();
    await expect(page.locator('#leave')).toBeHidden();
    await panel.getByRole('button', { name: 'Close directory' }).click();
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
  }
  expect(errors).toEqual([]);
});
