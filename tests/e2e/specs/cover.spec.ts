// End-to-end spec of the cover, the offer and the failures: the progress, saving data, a scrolled visitor, no WebGL, and the end of each failure.
import type { Page } from '@playwright/test';
import { attachErrorCollector, expect, test, type SiteData } from '../fixtures/site.ts';

const LONG = { timeout: 150_000 };
const chunk = (stem: string) => new RegExp('/app/' + stem + '-[\\w-]{8}\\.js$');
const exhibited = (d: SiteData) => d.projects.find((p) => (d.content.rooms.projects.exhibits as string[]).includes(p.slug))!;
const place = (d: SiteData) => String(d.content.rooms.projects.place);
const words = (d: SiteData) => d.content.reader as Record<string, string>;

const mode = (p: Page) => p.evaluate(() => document.documentElement.className);
const reading = (p: Page) => p.waitForFunction(() => (window as any).__lobby?.reader.state() === 'open', undefined, LONG);
const failed = (p: Page) => p.waitForFunction(() => document.querySelector('#loader')?.getAttribute('data-failed') === 'true', undefined, LONG);

function pageErrors(p: Page): string[] {
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return errors;
}

async function plainNotice(p: Page) {
  return p.evaluate(() => {
    const note = document.getElementById('nogl')!;
    const shown = (el: Element | null) => !!el && (el as HTMLElement).getClientRects().length > 0;
    return {
      mode: document.documentElement.className,
      text: note.innerText.trim(),
      shown: shown(note),
      nav: shown(document.getElementById('pagenav')),
      loader: getComputedStyle(document.getElementById('loader')!).display,
      hud: document.querySelectorAll('#hud').length,
    };
  });
}

function desktopOnly(name: string) {
  test.skip(name !== 'desktop', 'one browser is enough for a failure');
}

test.describe('cover', () => {
  test('shows the progress of the room in the page layer and lifts when the room is ready', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/');
    await page.waitForFunction(() => document.querySelectorAll('#loader').length === 1 && !!document.querySelector('#app #loader'), undefined, LONG);
    const label = String(siteData.content.rooms.lobby.loading);
    await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'lobby' && !!document.querySelector('#loader.done'), undefined, LONG);
    await page.waitForFunction(() => document.querySelector('#loader [role="progressbar"]')?.getAttribute('aria-valuenow') === '100', undefined, LONG);
    expect(await page.evaluate(() => document.querySelector('#loader [role="progressbar"]')!.getAttribute('aria-label'))).toBe(label);
    const s = await page.evaluate(() => ({
      what: document.getElementById('what')!.textContent,
      pct: document.getElementById('pct')!.textContent,
      width: (document.getElementById('progress') as HTMLElement).style.width,
      failed: document.getElementById('loader')!.hasAttribute('data-failed'),
      pulse: getComputedStyle(document.querySelector('#loader .mark')!).animationName,
      hidden: document.getElementById('loader')!.getAttribute('aria-hidden'),
    }));
    expect(s).toEqual({ what: label, pct: '100', width: '100%', failed: false, pulse: profile.still ? 'none' : 'pulse', hidden: 'true' });
    expect(await mode(page)).toBe('station');
    expect(errors).toEqual([]);
  });
});

test.describe('offer', () => {
  test('a visitor who asked to save data is offered the room before any of the room loads, and again when the room is ready', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const rooms: string[] = [];
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/assets/')) rooms.push(r.url()); });
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    const article = exhibited(siteData);
    await page.goto(article.url);
    expect(await mode(page)).toBe('reading');
    const offer = page.locator('button#stepin');
    await expect(offer).toBeVisible(LONG);
    await expect(offer.locator('small')).toHaveText(words(siteData).offer.replace('{place}', place(siteData)));
    await page.waitForTimeout(1500);
    expect(rooms, 'no file of the room before the visitor accepts').toEqual([]);
    expect(await mode(page)).toBe('reading');
    await expect(page.locator('#page article')).toBeVisible();
    await offer.click();
    await expect(offer.locator('small')).toHaveText(words(siteData).ready.replace('{place}', place(siteData)), LONG);
    expect(rooms.length).toBeGreaterThan(0);
    expect(await mode(page)).toBe('reading');
    await offer.click();
    await reading(page);
    expect(await mode(page)).toBe('station');
    await expect(page.locator('#stepin')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__lobby.reader.slug())).toBe(article.slug);
    expect(errors).toEqual([]);
  });

  test('a visitor who scrolled or pressed a key stays on the page and is offered the room when it is ready', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const article = exhibited(siteData);
    await page.goto(article.url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => scrollTo(0, 400));
    await page.keyboard.press('Shift');
    const offer = page.locator('button#stepin');
    await expect(offer).toBeVisible(LONG);
    await expect(offer.locator('small')).toHaveText(words(siteData).ready.replace('{place}', place(siteData)));
    expect(await mode(page)).toBe('reading');
    const box = (await offer.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await offer.click();
    await reading(page);
    expect(await mode(page)).toBe('station');
    await expect(page.locator('#stepin')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a visitor who did not touch the page goes into the room without an offer', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    let offered = false;
    await page.exposeFunction('__offered', () => { offered = true; });
    await page.addInitScript(() => new MutationObserver(() => { if (document.getElementById('stepin')) (window as any).__offered(); }).observe(document, { childList: true, subtree: true }));
    await page.goto(exhibited(siteData).url);
    await reading(page);
    expect(await mode(page)).toBe('station');
    expect(offered).toBe(false);
    expect(errors).toEqual([]);
  });

  test('a post that the Library does not hold stays a plain page with no offer', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const post = siteData.posts[0];
    await page.route('**/blog/index.json', async (route) => {
      const blog = await (await route.fetch()).json();
      await route.fulfill({ json: { ...blog, posts: blog.posts.filter((p: { slug: string }) => p.slug !== post.slug) } });
    });
    await page.goto(post.url);
    await page.waitForFunction(() => document.documentElement.className === '', undefined, LONG);
    await page.waitForTimeout(1000);
    await expect(page.locator('#stepin')).toHaveCount(0);
    await expect(page.locator('#page article')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('loader')!).display)).toBe('none');
    expect(errors).toEqual([]);
  });
});

test.describe('failures', () => {
  test('without WebGL 2 an article stays a plain page with the notice and no offer', async ({ page, siteData }, info) => {
    desktopOnly(info.project.name);
    const errors = attachErrorCollector(page);
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type === 'webgl2' ? null : (get as any).call(this, type, ...rest);
      } as typeof get;
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    await page.goto(exhibited(siteData).url);
    await failed(page);
    const s = await plainNotice(page);
    expect(s.mode).toBe('');
    expect(s.shown && s.nav).toBe(true);
    expect(s.text).toContain('WebGL2');
    expect(s.text).not.toContain('did not load');
    expect(s.loader).toBe('none');
    await expect(page.locator('#stepin')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const [what, stem] of [['station code', 'boot'], ['page layer', 'main']] as const) {
    for (const path of ['/', '/about/']) {
      test('when the ' + what + ' does not load, ' + path + ' is a plain page with a notice', async ({ page }, info) => {
        desktopOnly(info.project.name);
        const errors = pageErrors(page);
        await page.route(chunk(stem), (r) => r.abort());
        await page.goto(path);
        await failed(page);
        await page.waitForTimeout(500);
        const s = await plainNotice(page);
        expect(s.mode).toBe('');
        expect(s.shown && s.nav).toBe(true);
        expect(s.text).toContain('did not load');
        expect(s.text).not.toContain('WebGL2');
        expect(s.loader).toBe('none');
        expect(s.hud).toBe(0);
        expect(await page.evaluate(() => (window as any).__lobby === undefined)).toBe(true);
        expect(errors).toEqual([]);
      });
    }
  }

  test('when the reader does not load on the page of an article, the page stays plain and offers nothing', async ({ page, siteData }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route(chunk('Reader'), (r) => r.abort());
    await page.goto(exhibited(siteData).url);
    await failed(page);
    await page.waitForTimeout(4000);
    expect(await mode(page)).toBe('');
    await expect(page.locator('#page article')).toBeVisible();
    await expect(page.locator('#stepin')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('when the reader does not load in a room, the page of the room becomes plain', async ({ page, siteData }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.goto('/portfolio/');
    await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'projects' && !!document.querySelector('#loader.done'), undefined, LONG);
    await page.route(chunk('Reader'), (r) => r.abort());
    await page.evaluate((u) => (window as any).__lobby.reader.read(u), exhibited(siteData).url);
    await failed(page);
    expect(await mode(page)).toBe('');
    await expect(page.locator('#page')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const stem of ['index', 'preload-helper', 'plain']) {
    test('when the entry file ' + stem + ' does not load, / is a plain page with a notice', async ({ page }, info) => {
      desktopOnly(info.project.name);
      const errors = pageErrors(page);
      await page.route(chunk(stem), (r) => r.abort());
      await page.goto('/');
      await failed(page);
      const s = await plainNotice(page);
      expect(s.mode).toBe('');
      expect(s.shown && s.nav).toBe(true);
      expect(s.text).toContain('did not load');
      expect(s.text).not.toContain('WebGL2');
      expect(s.loader).toBe('none');
      expect(errors).toEqual([]);
    });
  }

  test('when the room does not load at /, the cover shows a plain message, the links, and the rest of the page is inert', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    const logged: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); });
    await page.route('**/assets/lobby/scene.json', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await page.goto('/');
    await failed(page);
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => {
      const loader = document.getElementById('loader')!;
      const css = (sel: string) => getComputedStyle(loader.querySelector(sel)!);
      const inert = (sel: string) => !!document.querySelector(sel)?.closest('[inert]');
      return {
        mode: document.documentElement.className,
        opacity: getComputedStyle(loader).opacity,
        done: loader.classList.contains('done'),
        what: document.getElementById('what')!.textContent,
        role: document.getElementById('what')!.getAttribute('role'),
        bar: css('.bar').display,
        pct: css('.percentage').display,
        pulse: css('.mark').animationName,
        hud: inert('#hud'), scene: inert('#scene'), nav: inert('#pagenav'), loader: inert('#loader'), note: inert('#nogl'),
      };
    });
    expect(s).toMatchObject({ mode: 'station', opacity: '1', done: false, role: 'status', bar: 'none', pct: 'none', pulse: 'none' });
    expect(s).toMatchObject({ hud: true, scene: true, nav: true, loader: false, note: false });
    expect(s.what).toBe('The 3D station did not load.');
    await expect(page.getByRole('status')).toContainText('did not load');
    const links = page.locator('#nogl a');
    await expect(links).toHaveCount(5);
    await expect(links.first()).toBeVisible();
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    expect(logged.some((t) => t.startsWith('ERROR: '))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('when the room fails before the page layer mounts, the new cover is not inert and says the failure', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route(chunk('main'), async (r) => { await new Promise((done) => setTimeout(done, 3000)); await r.continue(); });
    await page.route('**/assets/lobby/scene.json', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await page.goto('/');
    await failed(page);
    expect(await page.evaluate(() => !!document.querySelector('#hud')), 'the room failed before the page layer mounted').toBe(false);
    await page.waitForFunction(() => !!document.querySelector('#app #loader') && !!document.querySelector('#hud'), undefined, LONG);
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => {
      const inert = (sel: string) => !!document.querySelector(sel)?.closest('[inert]');
      return { loader: inert('#loader'), note: inert('#nogl'), hud: inert('#hud'), scene: inert('#scene'), failed: document.getElementById('loader')!.dataset.failed };
    });
    expect(s).toEqual({ loader: false, note: false, hud: true, scene: true, failed: 'true' });
    await expect(page.locator('#what')).toHaveText('The 3D station did not load.');
    await expect(page.getByRole('status')).toContainText('did not load');
    expect(errors).toEqual([]);
  });

  test('when the code of the hologram does not load, the lobby opens without it and the next room change works', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route(chunk('hologram'), (r) => r.abort());
    await page.goto('/');
    await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'lobby' && !!document.querySelector('#loader.done'), undefined, LONG);
    expect(await page.evaluate(() => (window as any).__station.room.get().status)).toBe('ready');
    expect(await page.evaluate(() => document.getElementById('loader')!.hasAttribute('data-failed'))).toBe(false);
    await page.evaluate(() => (window as any).__lobby.enter('about'));
    await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'about' && (window as any).__station.room.get().status === 'ready', undefined, LONG);
    expect(await page.evaluate(() => document.getElementById('loader')!.hasAttribute('data-failed'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('when the room does not load at /about/, the page becomes plain', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route('**/assets/about/scene.json', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await page.goto('/about/');
    await failed(page);
    expect(await mode(page)).toBe('');
    await expect(page.locator('#page')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('loader')!).display)).toBe('none');
    expect(errors).toEqual([]);
  });
});
