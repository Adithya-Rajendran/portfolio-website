// End-to-end spec of the addresses: Back, Forward, the reader, a fragment, a room query, index.html, a late or lost router, and the Library at /blog/.
import type { Page } from '@playwright/test';
import { expect, test, type BlogPostEntry } from '../fixtures/site.ts';

const Q = '?shot=hero&rollat=20';
const LONG = { timeout: 150_000 };

const state = (p: Page) => p.evaluate(() => {
  const l = (window as any).__lobby;
  return { path: location.pathname, search: location.search, state: l.reader.state() as string, slug: l.reader.slug() as string | null, room: l.mode().room as string, title: document.title };
});
const open = (p: Page, slug: string) => p.waitForFunction((s) => (window as any).__lobby?.reader.state() === 'open' && (window as any).__lobby.reader.slug() === s && (document.querySelector('#reader article.post') as HTMLElement | null)?.dataset.slug === s, slug, { timeout: 90_000 });
const room = (p: Page, id: string) => p.waitForFunction((r) => (window as any).__lobby?.mode().room === r && !!document.querySelector('#loader.done'), id, LONG);
function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(`request failed: ${r.url()} ${r.failure()?.errorText ?? ''}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  return errors;
}
const twoPosts = (posts: BlogPostEntry[]) => posts.find((p) => posts.some((q) => q.slug !== p.slug))!;

test.describe('history: the address, Back and the reader', () => {
  test.beforeEach(({ profile }) => { test.skip(profile.name !== 'desktop', 'the addresses are the same in every profile'); });

  test('keys and clicks on the page of an article leave the hidden room alone, and the offer still opens the article', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const A = twoPosts(siteData.posts);
    await page.goto(`/blog/${A.slug}/${Q}`, { waitUntil: 'domcontentloaded' });
    await page.mouse.wheel(0, 1800);
    await page.waitForSelector('#stepin', LONG);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.mouse.click(300, 400);
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => ({ path: location.pathname, mode: document.documentElement.className, bar: !(document.querySelector('#inspectbar') as HTMLElement | null)?.hidden && !!document.querySelector('#inspectbar') }));
    expect(s).toEqual({ path: `/blog/${A.slug}/`, mode: 'reading', bar: false });
    await page.click('#stepin');
    await open(page, A.slug);
    expect(errors).toEqual([]);
  });

  test('a link to another post adds one history entry, Back and Forward reopen each post, and Back into the Library reopens the post in the address', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const A = twoPosts(siteData.posts);
    await page.goto(`/blog/${A.slug}/${Q}`);
    await open(page, A.slug);
    const B = await page.evaluate(() => document.querySelector('#reader .post-next a')?.getAttribute('href')?.split('/')[2] ?? null);
    expect(B, 'the article has a next link').not.toBeNull();
    const n0 = await page.evaluate(() => history.length);
    await page.click('#reader .post-next a');
    await open(page, B!);
    expect(await page.evaluate(() => history.length) - n0).toBe(1);
    await page.goBack();
    await open(page, A.slug);
    expect((await state(page)).path).toBe(`/blog/${A.slug}/`);
    await page.goForward();
    await open(page, B!);
    expect((await state(page)).path).toBe(`/blog/${B}/`);
    await page.click('#hud nav a[data-room="lobby"]');
    await room(page, 'lobby');
    expect((await state(page)).path).toBe('/');
    await page.goBack();
    await room(page, 'writing');
    const want = (await state(page)).path.split('/')[2];
    expect(want).toBe(B);
    await open(page, want);
    expect(errors).toEqual([]);
  });

  test('a called-off request stays called off, and READ in the bar opens the book that lies open', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const slug = siteData.posts[1].slug;
    await page.goto(`/blog/${Q}`);
    await room(page, 'writing');
    await page.waitForTimeout(800);
    await page.evaluate((s) => { (window as any).__lobby.reader.read(s); }, slug);
    await page.waitForTimeout(2500);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(12_000);
    await page.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((q: { options?: unknown }) => q.options)); });
    await page.waitForTimeout(600);
    await page.click('#ways [data-option="1"]');
    await page.waitForFunction((s) => (window as any).__lobby.held() === s, slug, { timeout: 60_000 });
    await page.waitForTimeout(3000);
    const s = await state(page);
    expect([s.state, s.path]).toEqual(['closed', '/blog/']);
    await expect(page.locator('#enter')).toBeVisible();
    await page.click('#enter');
    await open(page, slug);
    expect(errors).toEqual([]);
  });

  test('a room query names nothing: the address opens the Atrium and stays as it is', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const gone = new URLSearchParams([['room', 'about'], ['shot', 'hero'], ['rollat', '20']]);
    await page.goto(`/?${gone}`);
    await room(page, 'lobby');
    expect(new URL(page.url()).search).toBe(`?${gone}`);
    await page.waitForTimeout(1500);
    const s = await state(page);
    expect([s.room, s.path, s.search]).toEqual(['lobby', '/', `?${gone}`]);
    expect(errors).toEqual([]);
  });

  test('a fragment opens the post at that section, and Back leaves the post', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const A = twoPosts(siteData.posts);
    const sec = A.sections.filter((x) => x.level === 2).at(-1)!.id;
    await page.goto(`/about/${Q}`);
    await room(page, 'about');
    await page.goto(`/blog/${A.slug}/${Q}#${sec}`);
    await page.waitForSelector('#stepin', LONG);
    await page.click('#stepin');
    await open(page, A.slug);
    await page.waitForTimeout(500);
    const at = await page.evaluate((id) => {
      const h = document.querySelector(`#reader #${CSS.escape(id)}`), s = document.querySelector('.reader-scroll');
      return h && s ? Math.round(h.getBoundingClientRect().top - s.getBoundingClientRect().top) : null;
    }, sec);
    expect(at).not.toBeNull();
    expect(at!).toBeGreaterThanOrEqual(-5);
    expect(at!).toBeLessThanOrEqual(160);
    await page.goBack();
    await room(page, 'about');
    const s = await state(page);
    expect([s.path, s.state]).toEqual(['/about/', 'closed']);
    expect(errors).toEqual([]);
  });

  for (const way of ['late', 'gone'] as const) {
    test(`Back and Forward keep the room and the address together when the router is ${way}`, async ({ page }) => {
      const errors = attachErrorCollector(page), warned: string[] = [];
      page.on('console', (m) => { if (m.type() === 'warning') warned.push(m.text()); });
      let release = () => {};
      const held = new Promise<void>((yes) => { release = yes; });
      await page.route('**/app/Router-*.js', async (r) => {
        if (way === 'gone') return r.abort();
        await held;
        return r.continue();
      });
      const walk = async () => {
        await page.click('#hud nav a[data-room="writing"]');
        await room(page, 'writing');
        expect((await state(page)).path).toBe('/blog/');
        await page.goBack();
        await room(page, 'about');
        expect((await state(page)).path).toBe('/about/');
        await page.goForward();
        await room(page, 'writing');
        expect((await state(page)).path).toBe('/blog/');
        await page.goBack();
        await room(page, 'about');
      };
      await page.goto(`/about/${Q}`);
      await room(page, 'about');
      await walk();
      release();
      await page.waitForTimeout(1500);
      await walk();
      expect(await page.evaluate(() => [document.documentElement.className, document.querySelector('#loader')?.getAttribute('data-failed') ?? null])).toEqual(['station', null]);
      const lost = (e: string) => e.includes('/app/Router-') || e === 'console: Failed to load resource: net::ERR_FAILED';
      expect(errors.filter((e) => !(way === 'gone' && lost(e)))).toEqual([]);
      expect(warned.some((w) => w.startsWith('The router did not load'))).toBe(way === 'gone');
    });
  }

  test('/about/index.html is the address /about/, with no new entry and no article', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.addInitScript(() => { (window as any).__entries = history.length; });
    await page.goto(`/about/index.html${Q}`);
    await room(page, 'about');
    await page.waitForTimeout(1500);
    const s = await state(page);
    expect([s.path, s.search, s.state, s.slug]).toEqual(['/about/', Q, 'closed', null]);
    expect(await page.evaluate(() => history.length - (window as any).__entries)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('/blog/ is the Library, and the nav, Back and Forward keep the room and the address together', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const where = () => page.evaluate(() => ({ room: (window as any).__lobby.mode().room as string, path: location.pathname + location.search, title: document.title, volumes: (window as any).__lobby.volumes().length as number }));
    await page.goto('/blog/?shot=hero&rollat=20');
    await room(page, 'writing');
    const w = await where();
    expect(w.volumes).toBeGreaterThan(0);
    expect(w.title).toBe('Writing — Library');
    await page.goto('/about/?shot=hero&rollat=20');
    await room(page, 'about');
    await page.click('#hud nav a[data-room="writing"]');
    await room(page, 'writing');
    expect((await where()).path).toBe('/blog/?shot=hero&rollat=20');
    await page.goBack();
    await room(page, 'about');
    expect((await where()).path).toBe('/about/?shot=hero&rollat=20');
    await page.goForward();
    await room(page, 'writing');
    expect((await where()).path).toBe('/blog/?shot=hero&rollat=20');
    expect(errors).toEqual([]);
  });
});
