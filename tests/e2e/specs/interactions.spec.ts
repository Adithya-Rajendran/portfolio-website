// Delivered books, article controls and background taps in the station.
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { bookMarkerIssue, pressMarker, setLabels, viewPath } from '../helpers/browser.ts';

async function point(page: Page, touch: boolean, x: number, y: number) {
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function inspect(page: Page, phone: boolean, path: string, name: string) {
  await page.goto(viewPath(path));
  await page.waitForFunction(() => window.__station?.wideAtRest.get() && document.querySelector('#loader.done'), undefined, { timeout: 120_000 });
  await setLabels(page, true);
  const marker = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: name });
  await expect(marker).toBeVisible();
  await pressMarker(marker, phone);
  await page.waitForFunction(() => window.__station?.focused.get() && !window.__station.gliding.get());
}

test('both pages of the delivered book and Read open the selected article', async ({ page, profile, siteData }) => {
  const errors = attachErrorCollector(page);
  const post = siteData.posts[1];
  await inspect(page, profile.phone, '/blog/', 'All notes');
  const option = page.locator('#ways [data-option="1"]');
  if (profile.phone) await option.tap(); else await option.click();
  const read = page.locator('#enter');
  const article = page.locator('#reader.open h1');

  for (const side of [-1, 1, 0]) {
    await expect(page.locator('#ways .delivery')).toHaveText('Note delivered', { timeout: 60_000 });
    await expect(read).toBeVisible();
    await page.waitForFunction((slug) => {
      const station = window.__station;
      return station?.focused.get()?.list && station.debug.held() === slug && station.reader.get().state === 'closed' && !station.gliding.get();
    }, post.slug);
    if (side) {
      const { x, y, id } = await page.evaluate(async (side) => {
        const station = window.__station!;
        await new Promise<void>((resolve) => {
          const stop = station.onFrame(() => { stop(); resolve(); });
        });
        const { room, camera } = station.debug;
        const book = room!.terminal!.enterTarget!()!;
        const p = camera.position.clone().set(side * .12, .026, 0).applyMatrix4(book.matrixWorld).project(camera);
        const x = (1 + p.x) * innerWidth / 2, y = (1 - p.y) * innerHeight / 2;
        return { x, y, id: document.elementFromPoint(x, y)?.id };
      }, side);
      expect(id).toBe('scene');
      if (!profile.phone) {
        await page.mouse.move(x, y);
        await expect(page.locator('#scene')).toHaveCSS('cursor', 'pointer');
      }
      await point(page, profile.phone, x, y);
    } else if (profile.phone) await read.tap();
    else await read.click();
    await expect(article).toHaveText(post.title);
    await expect(page).toHaveURL(viewPath(post.url));
    await article.click();
    await expect(article).toBeVisible();
    if (side) {
      await point(page, profile.phone, 2, profile.height / 2);
      await expect(article).toBeHidden();
      await expect(page).toHaveURL(viewPath('/blog/'));
    }
  }
  expect(errors).toEqual([]);
});

test('the delivered book marker stays on the spine after rotating a small phone', async ({ page, profile, siteData }) => {
  test.skip(!profile.phone, 'phone rotation');
  const errors = attachErrorCollector(page);
  await inspect(page, true, '/blog/', 'All notes');
  await page.locator('#ways [data-option="0"]').tap();
  await expect(page.locator('#ways .delivery')).toHaveText('Note delivered', { timeout: 60_000 });
  for (const expanded of [false, true]) {
    if (expanded) {
      await page.locator('#ways [data-option][aria-current]').tap();
      await expect(page.locator('#ways.chosen')).toHaveCount(0);
    }
    for (const [width, height] of [[320, 480], [480, 320], [320, 568], [568, 320], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const message = `${width}x${height} ${expanded ? 'expanded' : 'folded'}: marker reachable on the spine`;
      await expect.poll(() => page.evaluate(bookMarkerIssue, { width, height }), { message }).toBeNull();
    }
  }
  const [x, y] = await page.evaluate(() => {
    const { room, camera } = window.__station!.debug;
    const book = room!.terminal!.enterTarget!()!;
    const page = camera.position.clone().set(.12, .026, 0).applyMatrix4(book.matrixWorld).project(camera);
    return [(1 + page.x) * innerWidth / 2, (1 - page.y) * innerHeight / 2];
  });
  await page.touchscreen.tap(x, y);
  await expect(page.locator('#reader.open h1')).toHaveText(siteData.posts[0].title);
  expect(errors).toEqual([]);
});

test('station design keeps its card open and dismisses on a background tap', async ({ page, profile }) => {
  await inspect(page, profile.phone, '/', 'Station design');
  const plans = page.locator('#ways .plans');
  await expect(plans).toBeVisible();
  await page.locator('.station-data').click({ position: { x: 8, y: 8 } });
  await expect(plans).toBeVisible();
  await point(page, profile.phone, 5, profile.height / 3);
  await expect(plans).toBeHidden();
  await page.waitForFunction(() => window.__station?.wideAtRest.get());
  await expect(page).toHaveURL(viewPath('/'));
});

test('a paper tap zooms and a margin tap closes the drawing without changing sheets', async ({ page, profile }) => {
  await page.goto('/station/#ar-202');
  await page.locator('#preview').click();
  const viewer = page.getByRole('dialog', { name: 'Drawing viewer' });
  const frame = viewer.locator('.paper');
  const paper = viewer.locator('#paper');
  await expect(paper).toBeVisible();
  if (profile.phone) await paper.tap(); else await paper.click();
  await expect(frame).toHaveAttribute('data-large', '');
  await viewer.locator('#fit').click();
  await expect(frame).not.toHaveAttribute('data-large', '');
  const gap = await frame.evaluate((el) => {
    const { left, top } = el.getBoundingClientRect();
    const x = left + 6, y = top + 6;
    return { x, y, clear: document.elementFromPoint(x, y) === el };
  });
  expect(gap.clear).toBe(true);
  await point(page, profile.phone, gap.x, gap.y);
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL('/station/#ar-202');
  await expect(page.locator('#draft')).toHaveAttribute('src', /ar-202\.svg$/);
  await expect(page.locator('#preview')).toBeFocused();
  const enlarge = page.getByRole('link', { name: 'Enlarge drawing', exact: true });
  await enlarge.locator('.enlarge').click();
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(enlarge).toBeFocused();
});

test('dragging empty space rotates the exterior and a tap there closes it', async ({ page, profile }) => {
  await page.goto('/station/');
  const opener = page.getByRole('button', { name: 'Inspect in 3D' });
  await opener.click();
  const modal = page.locator('#inspector');
  await expect(modal).toHaveAttribute('data-ready', '', { timeout: 90_000 });
  const { x, y } = await page.locator('#model').evaluate((el) => {
    const { left, top } = el.getBoundingClientRect();
    return { x: left + 10, y: top + 15 };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await expect(modal).toBeVisible();
  await point(page, profile.phone, x, y);
  await expect(modal).toBeHidden();
  await expect(opener).toBeFocused();
});

test('the plans margin returns to the room that opened the guide', async ({ page, profile }) => {
  await inspect(page, profile.phone, '/', 'Station design');
  await page.locator('#ways .plans').click();
  await expect(page).toHaveURL('/station/');
  await page.getByRole('heading', { level: 1 }).click();
  await expect(page).toHaveURL('/station/');
  await point(page, profile.phone, 10, profile.height / 3);
  await expect(page).toHaveURL(viewPath('/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get());
});

test('the room preview dismisses from the background while the scene loads', async ({ page, profile }) => {
  const model = Promise.withResolvers<void>();
  await page.route('**/assets/writing/**', async (route) => {
    await model.promise;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(viewPath('/blog/'), { waitUntil: 'domcontentloaded' });
    const guide = page.locator('#transit');
    const marker = guide.getByRole('button', { name: 'All notes' });
    const selection = guide.locator('.arrival-selection');
    await marker.press('Enter');
    await selection.locator('.arrival-subject').click();
    await expect(selection).toBeVisible();
    await point(page, profile.phone, 8, profile.height / 3);
    await expect(selection).toBeHidden();
    await expect(marker).toBeFocused();
  } finally { model.resolve(); }
});

test('the directory backdrop returns focus and leaves the underlying room alone', async ({ page, profile }) => {
  await page.goto(viewPath('/'));
  await page.waitForFunction(() => window.__station?.wideAtRest.get());
  const opener = page.locator('.room-toggle');
  const menu = page.locator('#directory');
  if (profile.phone) await page.setViewportSize({ width: 844, height: 390 });
  await opener.click();
  await menu.locator('#directory-title').click();
  await expect(menu).toBeVisible();
  await page.mouse.click(36, 160, { button: 'right' });
  await expect(menu).toBeVisible();
  await point(page, profile.phone, 36, 160);
  await expect(menu).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(page).toHaveURL(viewPath('/'));
  expect(await page.evaluate(() => window.__station?.focused.get())).toBeNull();
});
