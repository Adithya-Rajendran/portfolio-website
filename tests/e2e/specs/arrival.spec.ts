// Early room changes, interrupted downloads and reader continuity across the first live frame.
import { navigation } from '../fixtures/navigation.ts';
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { expectClearTargets, graphicsFallback, pressMarker, viewPath } from '../helpers/browser.ts';

async function pause(page: Page, request: RegExp) {
  const gate = Promise.withResolvers<void>();
  await page.route(request, async (route) => {
    await gate.promise;
    await route.continue().catch(() => {});
  });
  return () => gate.resolve();
}

const model = (room: string) => new RegExp('/assets/' + room + '/(?:room|mobile)\\.glb(?:\\.gz)?(?:\\?|$)');
const ready = { timeout: 150_000 };
const project = '/portfolio/driving-detection-evaluation/';

test('each Lobby door sign works before the station code arrives and the room title takes you home', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  const release = await pause(page, /\/app\/boot-[\w-]+\.js/);
  const deck = page.locator('#transit');
  const signs = deck.locator('.arrival-pins');
  const routes = [['About', 'about'], ['Experience', 'experience'], ['Contact', 'comms'], ['Writing', 'writing'], ['Projects', 'projects']];
  try {
    await page.goto('/', { waitUntil: 'commit' });
    const start = await page.evaluate(() => performance.timeOrigin);
    for (const [label, room] of routes) {
      await expect(signs.locator('.arrival-pin')).toHaveCount(3);
      const entry = signs.getByRole('link', { name: label, exact: true });
      await pressMarker(await entry.evaluate((el) => el.hasAttribute('data-stop')) ? entry : entry.locator('.point-name'), profile.phone);
      await expect(deck).toHaveAttribute('data-room', room);
      const home = deck.getByRole('link', { name: /Back to Lobby/ });
      await expect(home).toBeVisible();
      await expectClearTargets(home.or(page.locator('#leave')));
      if (profile.phone) await home.tap(); else await home.click();
      await expect(page).toHaveURL('/');
      await expect(deck).toHaveAttribute('data-room', 'lobby');
    }
    const focus = signs.getByRole('link', { name: 'Experience' });
    await focus.focus();
    release();
    await expect(page.locator('#loader')).toHaveClass(/done/, ready);
    await expect(page.locator('.picks [data-stop="experience"]')).toBeFocused();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('an early room change retains the picture, defers the new markers and keeps the reader in place', async ({ page, profile, siteData }) => {
  const errors = attachErrorCollector(page);
  const documents: string[] = [];
  page.on('request', (r) => { if (r.isNavigationRequest()) documents.push(r.url()); });
  const transfer = page.waitForRequest(model('lobby'));
  const original = await pause(page, model('lobby'));
  const scene = await pause(page, model('projects'));
  const photo = await pause(page, /\/arrival\/projects-.*\.(?:webp|avif)/);
  const deck = page.locator('#transit');
  const pane = page.locator('#reader.open .reader-scroll');
  const article = siteData.projects.find((p) => p.url === project)!;
  try {
    await page.goto(viewPath('/'), { waitUntil: 'domcontentloaded' });
    const lobby = await transfer;
    await pressMarker(deck.getByRole('link', { name: 'Projects' }).locator('.point-name'), profile.phone);
    await expect(page).toHaveURL(viewPath('/portfolio/'));
    await expect(deck.locator('.destination')).toContainText('Fabrication bay');
    await expect(deck.locator('picture[data-previous][data-ready][data-room=lobby]')).toHaveCSS('opacity', '1');
    const pin = deck.locator('[data-target="' + article.slug + '"] .point-name');
    await expect(pin).toHaveCount(1);
    await expect(pin).toBeHidden();
    photo();
    await expect(pin).toBeVisible();
    const link = deck.getByRole('link', { name: 'Read detector study' });
    if (profile.phone) await link.tap(); else await link.press('Enter');
    await expect(pane.locator('h1')).toHaveText(article.title);
    await expect(page).toHaveURL(viewPath(article.url));
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
    const before = await pane.evaluate((el) => {
      el.scrollTop = 640;
      return { top: el.scrollTop, height: el.clientHeight, width: el.clientWidth };
    });
    expect(before.top).toBeGreaterThan(0);
    scene();
    await expect(page.locator('#loader')).toHaveClass(/done/, ready);
    await expect(page.locator('#reader')).not.toHaveAttribute('data-opening', '');
    await expect.poll(() => pane.evaluate((el) => ({ top: el.scrollTop, height: el.clientHeight, width: el.clientWidth }))).toEqual(before);
    await expect(pane).toBeFocused();
    expect(documents).toHaveLength(1);
    await expect.poll(() => lobby.failure()?.errorText).toBe('net::ERR_ABORTED');
    expect(errors).toEqual(['request failed: ' + lobby.url() + ' net::ERR_ABORTED']);
  } finally { original(); scene(); photo(); }
});

test('Back and Forward before the station code arrives keep the last requested room', async ({ page, profile }) => {
  const trip = navigation(page, 'lobby', /^\/assets\/lobby\/(?:room|mobile)\.glb\.gz$/, 'fetch');
  const release = await pause(page, /\/app\/boot-[\w-]+\.js/);
  const deck = page.locator('#transit');
  try {
    await page.goto('/', { waitUntil: 'commit' });
    trip.leave();
    await pressMarker(deck.getByRole('link', { name: 'Projects' }).locator('.point-name'), profile.phone);
    await expect(deck).toHaveAttribute('data-room', 'projects');
    await page.goBack({ waitUntil: 'commit' });
    await expect(deck).toHaveAttribute('data-room', 'lobby');
    await page.goForward({ waitUntil: 'commit' });
    await expect(deck).toHaveAttribute('data-room', 'projects');
    await expect(page).toHaveURL('/portfolio/');
    release();
    await expect(page.locator('#loader')).toHaveClass(/done/, ready);
    await expect(page.locator('#hud .hero')).toHaveAttribute('data-room', 'projects');
    await trip.verify('projects');
  } finally { release(); }
});

test('a failed transfer shows the new article and its navigation, with the earlier room left behind', async ({ page, profile, siteData }) => {
  const original = await pause(page, model('lobby'));
  const failed = Promise.withResolvers<void>();
  await page.route('**/assets/projects/scene.json', async (r) => {
    await failed.promise;
    await r.fulfill({ status: 503, body: 'Unavailable' });
  });
  try {
    await page.goto('/', { waitUntil: 'commit' });
    await pressMarker(page.locator('#transit a[aria-label="Projects"] .point-name'), profile.phone);
    await page.locator('#transit .study-links a').first().click();
    await expect(page.locator('#reader.open h1')).toBeVisible();
    failed.resolve();
    await expect(page.locator('#page #nogl')).toBeVisible(ready);
    await expect(page.locator('#page article h1')).toHaveText(siteData.projects.find((p) => p.url === project)!.title);
    await expect(page.locator('#pagenav')).toBeVisible();
    await expect(page).toHaveURL(viewPath(project, { view: 'read' }));
  } finally { original(); failed.resolve(); }
});

const bootCheck = 'when-a-machine-sees-dhcp-but-gets-no-address';

test('a field note opens to the suggested passage even before the renderer downloads', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  const blocked = page.waitForRequest(/\/app\/engine-[\w-]+\.js/);
  const resume = await pause(page, /\/app\/engine-[\w-]+\.js/);
  const anchor = '/blog/my-homelab/#' + bootCheck;
  try {
    await page.goto('/blog/', { waitUntil: 'commit' });
    await blocked;
    const shortcut = page.locator('#transit .study-links a').filter({ hasText: 'Why boot failed' });
    await expect(shortcut).toHaveAttribute('href', anchor);
    if (profile.phone) await shortcut.tap(); else await shortcut.press('Enter');
    const early = page.locator('.first-article');
    await expect(early.locator('#' + bootCheck)).toBeInViewport();
    await expect(early.getByRole('button', { name: 'Close article' })).toBeVisible();
    await expect(page.locator('#leave')).toBeHidden();
    await expect(page.locator('#loader')).toHaveCSS('pointer-events', 'none');
    const frame = await early.boundingBox();
    const bar = await page.locator('#loader .bar').boundingBox();
    expect(bar!.y).toBeGreaterThanOrEqual(frame!.y + frame!.height);
    await expect(page).toHaveURL(anchor);
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
    const top = await early.locator('.reader-scroll').evaluate((el) => {
      el.scrollTop += 137;
      return el.scrollTop;
    });
    expect(top).toBeGreaterThan(500);
    resume();
    await expect(page.locator('#loader')).toHaveClass(/done/, ready);
    const pane = page.locator('#reader.open .reader-scroll');
    await expect(pane).toBeFocused();
    await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBeCloseTo(top, 0);
    await expect(early).toHaveCount(0);
    await expect(page).toHaveURL(anchor);
    expect(errors).toEqual([]);
  } finally { resume(); }
});

test('a graphics fallback preserves the passage and the menu stays accessible far down the page', async ({ page, profile }) => {
  const note = '/blog/my-homelab/';
  const paragraph = '#' + bootCheck + ' + p + p';
  await page.goto(note);
  await expect(page.locator('#loader')).toHaveClass(/done/, ready);
  const live = page.locator('#reader.open ' + paragraph);
  const y = await live.evaluate((node) => {
    const parent = node.closest('.reader-scroll')!;
    const rect = node.getBoundingClientRect();
    parent.scrollTop += rect.top + .4 * rect.height - innerHeight * .36;
    return node.getBoundingClientRect().top + .4 * rect.height;
  });
  await graphicsFallback(page);
  await expect(page.locator('html')).toHaveClass('browse');
  await expect.poll(() => page.locator('#page ' + paragraph).evaluate((node) => {
    const box = node.getBoundingClientRect();
    return box.top + box.height * .4;
  })).toBeCloseTo(y, -1);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const menu = page.locator('#pagenav summary');
  if (!profile.phone) await menu.scrollIntoViewIfNeeded();
  await expect(menu).toBeInViewport({ ratio: 1 });
  if (profile.phone) await menu.tap(); else await menu.click();
  const projects = page.locator('#pagenav details a[href="/portfolio/"]');
  if (profile.phone) await projects.tap(); else await projects.click();
  await expect(page.locator('#page h1')).toHaveText('Projects');
  await expect(page.locator('html')).toHaveClass('browse');
  await expect(page.locator('#scene')).toBeHidden();
});

test('Back from an early field note stops the Library transfer and restores the selected model', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  const release = await pause(page, model('writing'));
  const link = page.locator('#named .project-link');
  const note = '/blog/dgx-spark-unified-memory-oom-hardening/';
  try {
    await page.goto('/portfolio/');
    const labels = page.locator('.picks [data-pin="name"] .point-name');
    await pressMarker(labels.filter({ hasText: 'Local AI' }), profile.phone);
    await expect(link).toHaveAttribute('href', note, ready);
    await page.waitForFunction(() => window.__station?.gliding.get() === false, undefined, ready);
    const request = page.waitForRequest(model('writing'));
    if (profile.phone) await link.tap(); else await link.press('Enter');
    const transfer = await request;
    await expect(page.locator('#reader[data-opening].open h1')).toContainText('GX10');
    await expect(page).toHaveURL(note);
    await page.goBack({ waitUntil: 'commit' });
    await expect(page).toHaveURL('/portfolio/');
    await expect.poll(() => transfer.failure()?.errorText).toBe('net::ERR_ABORTED');
    await expect(page.locator('#reader')).toBeHidden(ready);
    await expect(link).toHaveAttribute('href', note, ready);
    await expect(link).toBeFocused(ready);
    expect(errors).toEqual(['request failed: ' + transfer.url() + ' net::ERR_ABORTED']);
  } finally { release(); }
});

test('each experience marker links to its own entry before the live room arrives', async ({ page }) => {
  const release = await pause(page, model('experience'));
  try {
    await page.goto(viewPath('/experience/'), { waitUntil: 'domcontentloaded' });
    const deck = page.locator('#transit');
    const detail = deck.locator('.arrival-selection');
    for (const [org, id] of [['SJSU', 'sjsu-2026'], ['UCSC', 'ucsc-2019'], ['TCR', 'tcr-2023'], ['Canonical', 'canonical-2024']]) {
      const marker = deck.getByRole('button', { name: new RegExp(org) });
      await marker.press('Enter');
      const entry = detail.getByRole('link', { name: /Read entry/ });
      await expect(entry).toHaveAttribute('href', new RegExp('/experience/\\?view=read#' + id + '$'));
      await expect(detail.locator('.arrival-finding')).not.toBeEmpty();
      if (org === 'Canonical') {
        await entry.press('Enter');
        await expect(page).toHaveURL(/\/experience\/\?view=read#canonical-2024$/);
        await expect(page.locator('#canonical-2024')).toBeInViewport();
      } else {
        await page.keyboard.press('Escape');
        await expect(marker).toBeFocused();
      }
    }
  } finally { release(); }
});

test('the reader reserves space for a project figure while the image downloads', async ({ page, profile }) => {
  const release = await pause(page, /\/media\//);
  try {
    await page.goto(viewPath(project), { waitUntil: 'domcontentloaded' });
    const image = page.locator('#reader.open figure > img').first();
    await expect(image).toBeVisible(ready);
    await image.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.evaluate(() => document.fonts.ready);
    const measure = () => image.evaluate((el: HTMLImageElement) => ({
      width: el.offsetWidth, height: el.offsetHeight, loaded: el.naturalWidth > 0,
    }));
    const before = await measure();
    expect(before.loaded).toBe(false);
    await expect(image).toHaveAttribute('data-loading', '');
    expect(before.height).toBeGreaterThan(60);
    await expect(image).toHaveCSS('animation-name', profile.still ? 'none' : 'image-scan');
    release();
    await image.evaluate((el: HTMLImageElement) => el.decode());
    const after = await measure();
    expect(after.loaded).toBe(true);
    await expect(image).not.toHaveAttribute('data-loading');
    expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
  } finally { release(); }
});

test('a failed image stops animating and keeps its alternative text', async ({ page }) => {
  const gate = Promise.withResolvers<void>();
  await page.route(/\/media\//, async (route) => {
    await gate.promise;
    await route.abort('failed').catch(() => {});
  });
  try {
    await page.goto(viewPath(project, { view: 'read' }), { waitUntil: 'domcontentloaded' });
    const image = page.locator('#page .post figure > img').first();
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveAttribute('data-loading', '');
    const alt = await image.getAttribute('alt');
    expect(alt).toBeTruthy();
    gate.resolve();
    await expect(image).not.toHaveAttribute('data-loading');
    await expect(image).toHaveAttribute('alt', alt!);
    expect(await image.evaluate((el: HTMLImageElement) => el.complete && !el.naturalWidth)).toBe(true);
    await expect(image).toHaveCSS('animation-name', 'none');
  } finally { gate.resolve(); }
});

test('the room title returns to the Lobby while the marker stylesheet is still loading', async ({ page, profile }) => {
  const boot = await pause(page, /\/app\/boot-[\w-]+\.js/);
  const markers = await pause(page, /\/app\/guidance-[\w-]+\.css/);
  const deck = page.locator('#transit');
  try {
    await page.goto(viewPath('/contact/'), { waitUntil: 'commit' });
    const home = deck.getByRole('link', { name: /Back to Lobby/ });
    await expect(home).toBeVisible();
    await expectClearTargets(home);
    if (profile.phone) await home.tap(); else await home.click();
    await expect(deck).toHaveAttribute('data-room', 'lobby');
    await expect(page).toHaveURL(/\/(?:\?view=3d)?$/);
  } finally { markers(); boot(); }
});
