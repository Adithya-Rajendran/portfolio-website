// Station arrivals, the saved reading view and the visitor's controls for switching views.
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/site.ts';
import { graphicsFallback, expectClearTargets } from '../helpers/browser.ts';

const long = { timeout: 150_000 };
const choice = (page: Page) => page.evaluate(() => localStorage.getItem('arcadia:view'));

async function standard(page: Page) {
  await expect(page.locator('html')).toHaveClass('browse');
  await expect(page.locator('#page')).toBeVisible();
  await expect(page.locator(':is(#leave, #loader, #scene):visible')).toHaveCount(0);
  await expect(page.locator('[data-orbit][data-live]')).toHaveCount(0);
  await expect(page.locator('#transit picture')).toHaveCount(0);
}

async function holdEntry(page: Page) {
  const gate = Promise.withResolvers<void>();
  await page.route(/\/app\/index-[\w-]+\.js$/, async (route) => {
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  return gate.resolve;
}

test('Exit and re-entry work before the station code arrives, even with data saving on', async ({ page, context, profile }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
  const release = await holdEntry(page);
  try {
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveClass('station');
    await expect(page.locator('#transit picture[data-room="lobby"]')).toHaveCount(1);
    const card = page.locator('.arrival-bio');
    await expect(card.locator('strong')).toHaveText('Adithya Rajendran');
    await expect(card.locator('span')).toHaveText(['Multidisciplinary engineer', 'Cloud infrastructure and intelligent robotics']);
    await expect(card).not.toContainText(/\{\w+\}/);
    await page.locator('#leave').click();
    await expect(page).toHaveURL('/?view=read');
  } finally { release(); }
  await standard(page);
  expect(await choice(page)).toBe('read');
  await page.reload();
  await standard(page);
  await page.locator('.skip-ahead').click();
  await expect(page).toHaveURL('/?view=read#projects');
  await page.locator('.shelf-title a[href="/portfolio/"]').click();
  await standard(page);
  await page.goto('/?view=3d');
  await standard(page);
  const tab = await context.newPage();
  try {
    await tab.goto('/?view=orbit');
    await standard(tab);
    if (!profile.still) await expect(tab.locator('.orbit-preview')).toBeVisible();
    const start = await holdEntry(tab);
    try {
      await tab.goto('/?view=read', { waitUntil: 'commit' });
      await tab.locator('.home-actions .launch').click();
    } finally { start(); }
    await expect(tab.locator('html')).toHaveClass('station');
    expect(await choice(tab)).toBeNull();
  } finally { await tab.close(); }
});

for (const restricted of ['full', 'blocked']) {
  test('standard links keep the reading view when browser storage is ' + restricted, async ({ page }) => {
    await page.addInitScript((condition) => {
      if (condition === 'blocked') {
        for (const key of ['localStorage', 'sessionStorage']) {
          Object.defineProperty(window, key, { get() { throw new DOMException('Blocked', 'SecurityError'); } });
        }
      } else {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (this === localStorage) throw new DOMException('Full', 'QuotaExceededError');
          write.call(this, key, value);
        };
      }
    }, restricted);
    await page.goto('/');
    await page.locator('#leave').click();
    await standard(page);
    await page.locator('.shelf-title a[href="/portfolio/"]').click();
    await standard(page);
    await page.locator('[data-enter]').click();
    await expect(page.locator('html')).toHaveClass('station');
    if (restricted === 'full') expect(await page.evaluate(() => sessionStorage.getItem('arcadia:view'))).toBeNull();
  });
}

test('Back from a 3D example keeps the standard list and the next article in reading view', async ({ page, profile }) => {
  await page.goto('/');
  await page.locator('#leave').click();
  await standard(page);
  await page.locator('.shelf-title a[href="/portfolio/"]').click();
  await standard(page);
  await expect(page).toHaveURL('/portfolio/');
  const list = page.locator('#page .post-list');
  const launch = list.getByRole('link', { name: 'Compare runs in 3D' });
  await launch.evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
  const before = await launch.evaluate((el) => el.getBoundingClientRect().top);
  if (profile.phone) await launch.tap(); else await launch.press('Enter');
  await expect(page.locator('#experiment[open]')).toBeVisible(long);
  await page.goBack();
  await standard(page);
  await expect(page).toHaveURL('/portfolio/?view=read');
  await expect(launch).toBeInViewport({ ratio: 1 });
  const next = list.locator('#more + ol > li > a').first();
  if (!profile.phone) {
    await expect(launch).toBeFocused();
    await expect.poll(() => launch.evaluate((el) => el.getBoundingClientRect().top)).toBeCloseTo(before, 0);
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
  const destination = await next.getAttribute('href');
  if (profile.phone) await next.tap(); else await page.keyboard.press('Enter');
  await expect(page).toHaveURL(destination + '?view=read');
  await standard(page);
  expect(await choice(page)).toBeNull();
});

test('Back returns the keyboard focus to a link that a new tab opened before', async ({ page, context, profile, siteData }) => {
  test.skip(profile.phone, 'a phone has no keyboard');
  const { url } = siteData.posts.at(-1)!;
  const link = page.locator('#page .post-list a[href*="' + url + '"]');
  await page.goto('/blog/?view=read');
  await standard(page);
  const opened = context.waitForEvent('page');
  await link.click({ modifiers: ['ControlOrMeta'] });
  await (await opened).close();
  await link.press('Enter');
  await expect(page).toHaveURL(url + '?view=read');
  await standard(page);
  await page.goBack();
  await expect(page).toHaveURL('/blog/?view=read');
  await standard(page);
  await expect(link).toBeFocused();
});

test('the reader only closes its own panel and the room offers 2D view', async ({ page, siteData }) => {
  const article = siteData.projects.find((project) => project.slug === 'robot-scene-memory')!;
  await page.goto('/?view=3d');
  await expect(page.locator('html')).toHaveClass('station');
  await page.goto(article.url);
  await expect(page.locator('#reader.open')).toBeVisible(long);
  await expect(page.locator('#reader h1')).toHaveText(article.title);
  await expect(page.locator('#leave')).toBeHidden();
  const close = page.getByRole('button', { name: 'Close project' });
  await expectClearTargets(close);
  const panel = await page.locator('#reader').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const back = document.querySelector('#back')?.getBoundingClientRect();
    return {
      width: r.width / innerWidth, height: r.height / innerHeight,
      topGap: r.top - (document.querySelector('#hud .instruments')?.getBoundingClientRect().bottom ?? 0),
      bottomGap: (back?.height ? back.top : innerHeight) - r.bottom,
    };
  });
  expect(panel.topGap).toBeGreaterThanOrEqual(0);
  expect(panel.bottomGap).toBeGreaterThanOrEqual(0);
  expect(panel.width).toBeGreaterThanOrEqual(.85);
  expect(panel.height).toBeGreaterThanOrEqual(.85);
  if (page.viewportSize()!.width > 720) {
    expect(panel.width).toBeLessThanOrEqual(.90);
    expect(panel.height).toBeLessThanOrEqual(.90);
  }
  await close.click();
  await expect(page.locator('#reader')).toBeHidden(long);
  await expect(page.locator('html')).toHaveClass('station');
  await expect(page.locator('#loader')).toHaveClass(/done/, long);
  if (await page.locator('#back').isVisible()) await page.locator('#back').click();
  await page.getByRole('button', { name: '2D view' }).click();
  await standard(page);
  await expect(page.locator('#page .post-list h1')).toHaveText('Projects');
  await page.goBack();
  await standard(page);
  await page.goto('/portfolio/?view=3d&model=' + article.slug + '&try=1');
  await expect(page).toHaveURL(article.url + '?view=read');
  await standard(page);
  await page.locator('.story-entry .inspect-link').click();
  await expect(page.locator('html')).toHaveClass('station');
  expect(await choice(page)).toBeNull();
});

test('graphics fallback follows the active heading from Canonical to Skills and back to a timeline entry', async ({ page }) => {
  await page.goto('/experience/#canonical-2024');
  const active = page.locator('#reader.open .reader-rail [aria-current="location"]');
  await expect(active).toHaveAttribute('href', '#canonical-2024-title', long);
  const jump = async (id: string) => {
    const select = page.locator('#reader .reader-jump select');
    if (await select.isVisible()) await select.selectOption(id);
    else await page.locator(`#reader .reader-rail a[href="#${id}"]`).click();
    await expect(active).toHaveAttribute('href', '#' + id);
  };
  await jump('skills');
  await graphicsFallback(page);
  await standard(page);
  await expect(page).toHaveURL('/experience/?view=read#skills');
  await expect(page.locator('#page #skills')).toBeInViewport();
  await page.reload();
  await standard(page);
  await expect(page.locator('#page #skills')).toBeInViewport();
  await page.locator('[data-enter]').evaluate((el: HTMLButtonElement) => el.click());
  await expect(active).toHaveAttribute('href', '#skills', long);
  await jump('tcr-2023-title');
  await graphicsFallback(page);
  await standard(page);
  await expect(page).toHaveURL('/experience/?view=read#tcr-2023');
  await expect(page.locator('#page #tcr-2023 h2')).toBeInViewport();
});

test('graphics loss during a contents jump opens the selected entry above the fold', async ({ page }) => {
  await page.goto('/experience/#skills');
  await expect(page.locator('#reader.open .reader-rail [aria-current="location"]')).toHaveAttribute('href', '#skills', long);
  await page.locator('#reader.open').evaluate((reader) => {
    const menu = reader.querySelector<HTMLSelectElement>('.reader-jump select')!;
    if (menu.offsetWidth) {
      menu.value = 'tcr-2023-title';
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    } else reader.querySelector<HTMLAnchorElement>('.reader-rail a[href="#tcr-2023-title"]')!.click();
    document.querySelector('#scene')!.dispatchEvent(new Event('webglcontextlost'));
  });
  await standard(page);
  await expect(page).toHaveURL('/experience/?view=read#tcr-2023');
  await expect(page.locator('#page #tcr-2023 h2')).toBeInViewport({ ratio: 1 });
  expect(await choice(page)).toBeNull();
});

test('the same page can enter, exit and re-enter without losing its mode on reload', async ({ page }) => {
  await page.goto('/about/?view=read');
  const enter = page.locator('[data-enter]');
  await enter.click();
  await expect(page.locator('#loader.done')).toHaveCount(1, long);
  await page.locator('#leave').click();
  await expect(page.locator('html')).toHaveClass('browse');
  await expect(enter).toBeFocused();
  expect(await choice(page)).toBe('read');
  await enter.click();
  await expect(page.locator('html')).toHaveClass('station');
  expect(await choice(page)).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveClass('station');
});

test('the exterior only draws on request and can be left in the standard view', async ({ page, profile }) => {
  test.skip(profile.still, 'reduced motion keeps the exterior still');
  const flight: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/flight/approach.arc') flight.push(request.url());
  });
  await page.goto('/?view=read');
  await standard(page);
  await expectClearTargets(page.locator('.orbit-preview, .callout'));
  expect(flight).toHaveLength(0);
  await page.locator('.orbit-preview').click();
  await expect(page).toHaveURL('/?view=orbit');
  await expect(page.locator('[data-orbit]')).toHaveAttribute('data-live', '', long);
  await page.locator('.orbit-exit').click();
  await standard(page);
  expect(await choice(page)).toBe('read');
  const trips = flight.length;
  await page.goto('/');
  await standard(page);
  expect(flight).toHaveLength(trips);
});
