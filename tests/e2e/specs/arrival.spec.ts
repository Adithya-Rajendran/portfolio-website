// Early room changes, interrupted downloads and reader continuity across the first live frame.
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { pressMarker, viewPath } from '../helpers/browser.ts';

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
  const errors = attachErrorCollector(page);
  const release = await pause(page, /\/app\/boot-[\w-]+\.js/);
  const deck = page.locator('#transit');
  try {
    await page.goto('/', { waitUntil: 'commit' });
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
    expect(errors).toEqual([]);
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

test('leaving 3D preserves the passage and the menu stays accessible far down the page', async ({ page, profile }) => {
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
  await page.locator('#leave').click();
  await expect(page.locator('html')).toHaveClass('browse');
  await expect.poll(() => page.locator('#page ' + paragraph).evaluate((node) => {
    const box = node.getBoundingClientRect();
    return box.top + box.height * .4;
  })).toBeCloseTo(y, -1);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  if (profile.phone) {
    const menu = page.locator('#pagenav summary');
    await expect(menu).toBeInViewport({ ratio: 1 });
    await menu.tap();
    await page.locator('#pagenav details a[href="/portfolio/"]').tap();
    await expect(page.locator('#page h1')).toHaveText('Projects');
  } else await page.goto('/portfolio/');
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
