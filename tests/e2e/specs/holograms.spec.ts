// Lectern hit targets, projected anchors, scrolling, keyboard selection and dismissal.
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { setLabels, viewPath } from '../helpers/browser.ts';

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

test('the bare lectern projects the catalogue and a background press returns to the room', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  await page.goto(viewPath('/blog/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, true);
  await expect(page.locator('.picks [data-pin="name"] .signal[data-kind="terminal"] .point-name')).toBeVisible();
  await expect(page.locator('.hero .cta')).toBeHidden();
  await expect(page.locator('#hud .study-links a').first()).toBeVisible();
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
  await page.waitForFunction(() => !window.__station!.gliding.get());
  await anchored(page);
  await page.setViewportSize({ width: profile.width - 40, height: profile.height - 40 });
  await anchored(page);
  if (profile.still) await expect(projection).toHaveCSS('animation-name', 'none');
  if (profile.phone) await page.touchscreen.tap(4, 225); else await page.mouse.click(4, 225);
  await expect(projection).toBeHidden();
  await expect(page.locator('.hero .cta')).toBeVisible();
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
  await expect(up).toBeDisabled();
  await expect(down).toBeEnabled();
  const scroll = () => list.evaluate((el) => el.scrollTop);
  if (profile.phone) await lift(page);
  else { await list.hover(); await page.mouse.wheel(0, 145); }
  await expect.poll(scroll).toBeGreaterThan(10);
  await expect(up).toBeEnabled();
  await up.click();
  await expect.poll(scroll).toBe(0);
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
  await expect(page.locator('.hero')).toBeHidden();
  const rooms = panel.getByRole('button', { name: 'All rooms' });
  const settings = panel.getByRole('button', { name: 'Settings' });
  await rooms.focus();
  await page.keyboard.press('ArrowRight');
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute('aria-pressed', 'true');
  const down = panel.getByRole('button', { name: 'Scroll down' });
  await expect(down).toBeEnabled();
  if (profile.phone) await down.tap(); else await down.click();
  const distance = () => panel.locator('.directory-body').evaluate((el) => el.scrollTop);
  await expect.poll(distance).toBeGreaterThan(55);
  await settings.focus();
  await page.keyboard.press('ArrowLeft');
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
  expect(errors).toEqual([]);
});
