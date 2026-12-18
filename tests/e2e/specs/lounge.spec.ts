// The telescope and the field book in Observation, with a direct route to the projects room.
import { navigation } from '../fixtures/navigation.ts';
import type { Locator } from '@playwright/test';
import { expectReadAction, pressMarker, viewPath } from '../helpers/browser.ts';
import { expect, test } from '../fixtures/site.ts';

const long = { timeout: 120_000 };
test.use({ actionTimeout: process.env.SOFT === '1' ? 120_000 : 45_000 });

test('the telescope shows Earth and the field book links into Fabrication', async ({ page, profile, siteData }, info) => {
  test.setTimeout(450_000);
  const trip = navigation(page, 'projects', /^\/machines\/caliper-far\.glb$/, 'fetch');
  const room = viewPath('/about/');
  const activate = (button: Locator) => profile.phone ? button.tap() : button.click();
  await page.goto(room);
  await page.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, long);
  await pressMarker(page.locator('.pick[data-pin=name] .point-name').filter({ hasText: 'View Earth' }), profile.phone);
  const magnification = page.getByRole('group', { name: 'Telescope magnification' });
  await expect(magnification).toBeVisible(long);
  await page.waitForFunction(() => window.__station?.gliding.get() === false, undefined, long);
  for (const name of ['2×', '4×', '1×']) {
    const zoom = magnification.getByRole('button', { name });
    await activate(zoom);
    await expect(zoom).toHaveAttribute('aria-pressed', 'true');
  }
  await info.attach('Earth through the telescope', { body: await page.screenshot(), contentType: 'image/png' });
  await activate(page.locator('#back'));
  await pressMarker(page.locator('.pick[data-pin=name] .point-name').filter({ hasText: 'My story' }), profile.phone);
  await expect(page.locator('#named > span')).toHaveText('My field book', long);
  await expect(page.locator('#angles')).toHaveCount(0);
  await page.waitForFunction(() => window.__station?.gliding.get() === false, undefined, long);
  const book = page.locator('.pick[aria-pressed="true"]');
  await expect.poll(() => book.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - innerHeight / 2) < innerHeight / 10 && r.width > Math.min(innerWidth, innerHeight) / 2;
  }), long).toBe(true);
  await expect(book).toBeInViewport();
  const projects = page.getByRole('link', { name: 'Visit Projects' });
  await expect(projects).toHaveAttribute('href', '/portfolio/?view=3d');
  await activate(projects);
  await page.waitForFunction(() => window.__lobby?.mode().room === 'projects', undefined, long);
  trip.leave();
  await page.goBack();
  await expect(page.locator('#named > span')).toHaveText('My field book', long);
  await expect(book).toBeInViewport();
  await expect(page.locator('.pick[data-docked]')).toHaveCount(0);
  await expectReadAction(page, profile.phone);
  await expect(page.locator('#enter')).toHaveAccessibleName('Read bio');
  const [x, y, edge] = await book.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, r.top];
  });
  const press = (at: number) => profile.phone ? page.touchscreen.tap(x, at) : page.mouse.click(x, at);
  await press(edge - 18);
  expect(await page.evaluate(() => window.__station?.focused.get()?.name)).toBe('FIELD BOOK');
  await press(y);
  await expect(page.locator('#reader article h1')).toHaveText(siteData.profile.name, long);
  await trip.verify('about');
});
