// Loading cover, 3D entry, data saving, scroll position, WebGL and reading fallbacks.
import { ENTRY, expectArrival, viewPath } from '../helpers/browser.ts';
import type { Locator, Page } from '@playwright/test';
import { attachErrorCollector, expect, test, type SiteData } from '../fixtures/site.ts';

const LONG = { timeout: 150_000 };
const chunk = (stem: string) => new RegExp('/app/' + stem + '-[\\w-]{8}\\.js$');
const exhibited = (d: SiteData) => d.projects.find((p) => (d.content.rooms.projects.exhibits as string[]).includes(p.slug))!;
const mode = (p: Page) => p.evaluate(() => document.documentElement.className);
const reading = (p: Page) => p.waitForFunction(() => (window as any).__lobby?.reader.state() === 'open', undefined, LONG);
const failed = (p: Page) => p.waitForFunction(() => document.querySelector('#loader')?.getAttribute('data-failed') === 'true', undefined, LONG);

function pageErrors(p: Page): string[] {
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return errors;
}

async function disableWebGL(page: Page) {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (get as any).call(this, type, ...rest);
    } as typeof get;
  });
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

async function delayEntry(page: Page) {
  const gate = Promise.withResolvers<void>();
  await page.route(chunk('index'), async (route) => {
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  return gate.resolve;
}

function desktopOnly(name: string) {
  test.skip(name !== 'desktop', 'one browser is enough for a failure');
}

test.describe('cover', () => {
  test('shows the progress of the room in the page layer and lifts when the room is ready', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    const previews: string[] = [];
    page.on('request', (request) => {
      const file = new URL(request.url()).pathname;
      if (file.startsWith('/arrival/')) previews.push(file);
    });
    await page.addInitScript(() => {
      const watch = new MutationObserver(() => {
        const image = document.querySelector<HTMLImageElement>('#transit picture[data-room="lobby"][data-ready] img');
        if (!image?.naturalWidth) return;
        document.documentElement.dataset.firstPreview = new URL(image.currentSrc).pathname;
        watch.disconnect();
      });
      watch.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-ready'] });
    });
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
    expect(s).toEqual({ what: label, pct: '100', width: '100%', failed: false, pulse: 'none', hidden: 'true' });
    const transit = page.locator('#transit');
    await expect(transit.locator('.destination')).toContainText('Atrium');
    await expect(page.locator('html')).toHaveAttribute('data-first-preview', /^\/arrival\/lobby-/);
    await expect(transit).toBeHidden();
    await expect(transit.locator('picture')).toHaveCount(0);
    if (profile.phone) {
      const before = previews.slice();
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(() => innerWidth === 844 && innerHeight === 390);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(previews, 'rotation must not fetch a new picture for a hidden cover').toEqual(before);
    }
    if (profile.still) await expect(transit).toHaveCSS('transition-duration', '0s');
    expect(await mode(page)).toBe('station');
    expect(errors).toEqual([]);
  });
});

test.describe('entry', () => {
  test('the first picture appears before the entry script and stays in place until the markers arrive', async ({ page, profile }) => {
    const address = profile.phone ? '/portfolio/?view=3d&model=homelab'
      : profile.still ? '/portfolio/?view=3d&model=unavailable' : '/portfolio/?model=homelab';
    if (profile.phone) await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } });
    });
    const errors = attachErrorCollector(page);
    const images: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/arrival/')) images.push(path);
    });
    const release = await delayEntry(page);
    const bar = page.locator('#loader .bar');
    let first: Awaited<ReturnType<typeof bar.boundingBox>>;
    await page.route(chunk('boot'), () => {});
    const picture = page.locator('#transit picture[data-first]');
    try {
      await page.goto(address, { waitUntil: 'commit' });
      await expect(picture).toHaveCSS('opacity', '1');
      await expect(picture).toBeInViewport({ ratio: .99 });
      await picture.locator('img').evaluate((img: HTMLImageElement) => img.decode());
      expect(images).toHaveLength(1);
      expect(images[0]).toMatch(profile.phone ? /^\/arrival\/cloud-view-phone-576\./ : /^\/arrival\/projects-/);
      expect(await page.evaluate(() => !!window.stationStarted)).toBe(false);
      await expect(bar).toBeVisible();
      first = await bar.boundingBox();
    } finally { release(); }
    await expect(picture).toHaveAttribute('data-ready', '');
    await expect(page.locator(profile.phone ? '.arrival-selection' : '.arrival-pins')).toBeVisible();
    expect(await bar.boundingBox(), 'the progress bar stays in place').toEqual(first);
    const source = await picture.locator('img').evaluate((img: HTMLImageElement) => new URL(img.currentSrc).pathname);
    expect(images, 'one request across the HTML and script views').toEqual([source]);
    expect(errors).toEqual([]);
  });

  test('2D view before the entry script arrives opens the correct page without adding a history entry', async ({ page, profile, siteData }) => {
    const project = siteData.projects.find((p) => p.slug === 'robot-scene-memory')!;
    const [address, path, title] = profile.phone ? ['/portfolio/?view=3d&model=' + project.slug, project.url, project.title]
      : profile.still ? ['/portfolio/?view=3d&model=unavailable', '/portfolio/', 'Projects'] : ['/blog/', '/blog/', 'Writing'];
    const errors = pageErrors(page);
    const release = await delayEntry(page);
    try {
      await page.goto(address, { waitUntil: 'commit' });
      const exit = page.getByRole('button', { name: '2D view' });
      await expect(exit).toBeInViewport();
      expect(await exit.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => !!window.stationStarted)).toBe(false);
      const before = await page.evaluate(() => history.length);
      if (profile.phone) await exit.tap(); else await exit.click();
      await expect(page).toHaveURL(path + '?view=read');
      await expect(page.locator('html')).toHaveClass('browse');
      await expect(page.locator('#page h1')).toHaveText(title);
      expect(await page.evaluate(() => history.length)).toBe(before);
      expect(await page.evaluate(() => localStorage.getItem('arcadia:view'))).toBe('read');
      expect(errors).toEqual([]);
    } finally { release(); }
  });

  test('section links in standard view show readable content immediately on every screen', async ({ page, profile, siteData }) => {
    const errors = attachErrorCollector(page);
    const loaded: string[] = [];
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (/^\/(assets\/|app\/(engine|three|model|glb|boot)-)/.test(path)) loaded.push(path);
    });
    for (const [room, section] of Object.entries(siteData.content.rooms)) {
      if (room === 'lobby') continue;
      const path = section.path!;
      await page.goto(viewPath(path, { view: 'read' }));
      await expect(page.locator('html')).toHaveClass('browse');
      await expect(page.locator('#page h1')).toBeInViewport();
      await expect(page.locator('#scene')).toBeHidden();
      await expect(page.locator('#loader')).toBeHidden();
      const shot = page.locator('.arrival picture img');
      await shot.evaluate((img: HTMLImageElement) => img.decode());
      expect(await shot.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('/arrival/' + room + '-');
      await expect(page.getByRole('button', { name: 'Explore in 3D' })).toBeInViewport();
      const site = page.getByRole('navigation', { name: 'Site' });
      const summary = site.locator('summary');
      if (profile.phone) await summary.tap(); else await summary.press('ArrowDown');
      await expect(site.locator('a[aria-current="page"]:visible')).toHaveAttribute('href', path);
      const plans = site.getByRole('link', { name: 'Station plans' });
      await expect(plans).toHaveAttribute('href', '/station/');
      if (!profile.phone) {
        await expect(site.locator('details a').first()).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(plans).toBeFocused();
        await page.keyboard.press('Home');
        await expect(site.getByRole('link', { name: 'Projects' })).toBeFocused();
        await page.keyboard.press('End');
        await expect(plans).toBeFocused();
      }
      await page.keyboard.press('Escape');
      await expect(summary).toBeFocused();
      await expect(site.locator('details')).not.toHaveAttribute('open');
    }
    expect(loaded).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a direct exhibit keeps the view switch hidden until the model is closed', async ({ page, siteData, profile }) => {
    const project = siteData.projects.find((item) => item.slug === 'homelab')!;
    const errors = pageErrors(page);
    await page.goto('/portfolio/?view=3d&model=' + project.slug);
    await expect(page.locator('#loader')).toHaveClass(/done/, LONG);
    await expect(page.locator('#named > span')).toHaveText(project.title);
    await expect(page.locator('#leave')).toBeHidden();
    const back = page.locator('#back');
    if (profile.phone) await back.tap(); else await back.click();
    const view = page.getByRole('button', { name: '2D view' });
    if (profile.phone) await view.tap(); else await view.click();
    await expect(page).toHaveURL('/portfolio/?view=read');
    await expect(page.locator('html')).toHaveClass('browse');
    await expect(page.locator('#page .post-list h1')).toHaveText('Projects');
    expect(errors).toEqual([]);
  });

  test('Back during a direct exhibit download clears the model before 2D view', async ({ page, siteData, profile }) => {
    const project = siteData.projects.find((item) => item.slug === 'personal-website')!;
    const errors = pageErrors(page);
    const activate = (button: Locator) => profile.phone ? button.tap() : button.click();
    await page.route('**/assets/projects/**', () => {});
    await page.goto('/portfolio/?view=3d&model=' + project.slug, { waitUntil: 'domcontentloaded' });
    const preview = page.locator('#transit .arrival-selection');
    await expectArrival(preview, 'wheel', 'Arcadia', project.title);
    const before = await page.evaluate(() => history.length);
    await activate(preview.getByRole('button', { name: /Back/ }));
    await expect(page).toHaveURL('/portfolio/?view=3d');
    expect(await page.evaluate(() => history.length), 'the dismissed exhibit is not added to history').toBe(before);
    await expect(preview).toBeHidden();
    await expect(page.locator('#transit .arrival-pins')).toBeVisible();
    await expect(page.locator('#transit picture[data-ready]:not([data-model])')).toBeVisible();
    await expect(page.locator('#loader')).not.toHaveClass(/done/);
    await activate(page.getByRole('button', { name: '2D view' }));
    await expect(page).toHaveURL('/portfolio/?view=read');
    await expect(page.locator('#page .post-list h1')).toHaveText('Projects');
    expect(errors).toEqual([]);
  });

  test('Save-Data keeps the orbit view still and the standard article waits for entry', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    const rooms: string[] = [];
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (/^\/(assets\/|station\/|app\/(engine|three|model|glb|boot|main)-)/.test(path)) rooms.push(path);
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    await page.goto('/?view=orbit');
    await expect(page.locator('[data-orbit]')).not.toHaveAttribute('data-live');
    await expect(page.locator('.orbit-controls')).toBeHidden();
    const article = exhibited(siteData);
    await page.goto(viewPath(article.url, { view: 'read' }));
    await expect(page.locator('#page h1')).toHaveText(article.title);
    const enter = page.getByRole('button', { name: 'Read in 3D' });
    await expect(enter).toBeVisible();
    expect(await mode(page)).toBe('browse');
    expect(rooms, 'no model or room code before entry').toEqual([]);
    if (profile.phone) await enter.tap(); else await enter.click();
    await reading(page);
    expect(rooms.some((path) => path.startsWith('/assets/projects/'))).toBe(true);
    expect(await mode(page)).toBe('station');
    await expect(page.locator('#stepin')).toHaveCount(0);
    await expect(page.locator('#reader h1')).toHaveText(article.title);
    expect(await page.evaluate(() => (window as any).__lobby.reader.slug())).toBe(article.slug);
    expect(errors).toEqual([]);
  });

  test('scrolling or pressing a key in standard view keeps the article open until entry', async ({ page, siteData }) => {
    const errors = attachErrorCollector(page);
    const article = exhibited(siteData);
    await page.goto(viewPath(article.url, { view: 'read' }), { waitUntil: 'domcontentloaded' });
    const section = await page.evaluate(async () => {
      await document.fonts.ready;
      const headings = [...document.querySelectorAll('#page .post-body h2[id]')];
      const chapter = headings[2];
      scrollBy({ top: chapter.getBoundingClientRect().top - innerHeight * .22, behavior: 'instant' });
      return headings.filter((h) => h.getBoundingClientRect().top <= innerHeight * .4).at(-1)?.id;
    });
    expect(section).toBeTruthy();
    await page.keyboard.press('Shift');
    const offer = page.getByRole('button', { name: 'Read in 3D' });
    await expect(offer).toBeVisible();
    await expect(page.locator('#page article')).toBeVisible();
    expect(await mode(page)).toBe('browse');
    expect(await page.evaluate(() => !!(window as any).__lobby)).toBe(false);
    const box = (await offer.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await offer.evaluate((button: HTMLElement) => button.focus({ preventScroll: true }));
    await page.keyboard.press('Enter');
    await reading(page);
    expect(new URL(page.url()).hash).toBe('#' + section);
    const placement = await page.evaluate((id) => {
      const scroll = document.querySelector('.reader-scroll')!;
      const target = document.getElementById(id)!;
      const rect = scroll.getBoundingClientRect();
      return { top: target.getBoundingClientRect().top - rect.top, height: rect.height, scroll: scroll.scrollTop };
    }, section!);
    expect(placement.scroll).toBeGreaterThan(0);
    expect(placement.top).toBeGreaterThanOrEqual(-2);
    expect(placement.top).toBeLessThan(placement.height * .3);
    expect(await mode(page)).toBe('station');
    await expect(page.locator('#stepin')).toHaveCount(0);
    await expect(page.locator('#reader h1')).toHaveText(article.title);
    expect(errors).toEqual([]);
  });

  for (const view of ['default', '3d'] as const) {
    test('the ' + view + ' article link opens the reader directly without an offer', async ({ page, siteData, profile }) => {
      const errors = attachErrorCollector(page);
      let offered = false;
      await page.exposeFunction('__offered', () => { offered = true; });
      await page.addInitScript(() => new MutationObserver(() => {
        if (document.querySelector('#stepin,[data-enter]:not([hidden])')) (window as any).__offered();
      }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }));
      const article = exhibited(siteData);
      if (view === 'default' && profile.phone) {
        await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
      }
      await page.goto(viewPath(article.url, { view }));
      await reading(page);
      expect(await mode(page)).toBe('station');
      await expect(page.locator('#reader h1')).toHaveText(article.title);
      expect(offered).toBe(false);
      expect(errors).toEqual([]);
    });
  }

  test('a list returns intact when leaving the room after reading that same list in 3D', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    const activate = (button: Locator) => profile.phone ? button.tap() : button.click();
    const pathname = '/portfolio/';
    const destination = viewPath(pathname, { view: 'read' });
    const list = page.locator('#page .post-list');
    const title = 'Projects — ' + siteData.profile.name;
    await page.goto(destination);
    await expect(page).toHaveTitle(title);
    await expect(list.locator('h1')).toHaveText('Projects');
    const links = await list.locator('a').evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')));
    expect(links).toEqual(expect.arrayContaining(siteData.projects.map((p) => p.url)));
    await activate(page.locator('[data-enter]'));
    await page.waitForFunction(() => window.__lobby?.mode().room === 'projects' && !!document.querySelector('#loader.done'), undefined, LONG);
    await activate(page.locator('#hud .hero .cta'));
    await reading(page);
    await expect(page.locator('#reader .post-list h1')).toHaveText('Projects');
    await expect(list).toHaveCount(0);
    await activate(page.locator('.reader-close'));
    await expect(page.locator('#reader')).toBeHidden(LONG);
    await activate(page.getByRole('button', { name: '2D view' }));
    await expect(list.locator('h1')).toBeVisible(LONG);
    await expect(page).toHaveURL(destination);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('#pagenav')).toBeVisible();
    await expect(page.locator('[data-enter]')).toBeVisible();
    expect(await list.locator('a').evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')))).toEqual(links);
    expect(errors).toEqual([]);
  });

  test('an article stays readable even if the library stops listing it', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    const post = siteData.posts[0];
    const scene = '/assets/writing/' + (profile.phone ? 'mobile' : 'room') + '.glb.gz';
    let missing = false;
    const cancelled: string[] = [];
    page.on('requestfailed', (request) => {
      const url = new URL(request.url());
      if (missing && url.origin === new URL(page.url()).origin && url.pathname === scene && request.failure()?.errorText === 'net::ERR_ABORTED') {
        cancelled.push(request.url());
      }
    });
    await page.route('**/blog/index.json', async (route) => {
      const blog = await (await route.fetch()).json();
      missing = true;
      await route.fulfill({ json: { ...blog, posts: blog.posts.filter((p: { slug: string }) => p.slug !== post.slug) } });
    });
    await page.goto(viewPath(post.url, { view: 'read' }));
    const title = page.locator('#page article h1');
    await expect(title).toBeVisible();
    await expect(title).toHaveText(post.title);
    const fetched = page.waitForResponse('**/blog/index.json', LONG);
    const fallback = page.waitForRequest((r) => r.isNavigationRequest() && new URL(r.url()).searchParams.get('failed3d') === 'load', LONG);
    await page.locator('[data-enter]').click();
    expect((await fetched).ok()).toBe(true);
    expect(new URL((await fallback).url()).pathname).toBe(post.url);
    await failed(page);
    const notice = await plainNotice(page);
    expect(notice).toMatchObject({ mode: '', shown: true, nav: true, loader: 'none' });
    expect(notice.text).toContain('did not load');
    await expect(title).toBeVisible(LONG);
    await expect(title).toHaveText(post.title);
    await expect(page).toHaveTitle(post.title + ' — ' + siteData.profile.name);
    expect(new URL(page.url()).pathname).toBe(post.url);
    await expect(page.locator('#stepin')).toHaveCount(0);
    await expect(page.locator('#loader')).toBeHidden();
    expect(cancelled.length).toBeLessThanOrEqual(1);
    expect(errors).toEqual(cancelled.map((url) => 'request failed: ' + url + ' net::ERR_ABORTED'));
    for (const url of cancelled) expect((await page.request.get(url)).status()).toBe(200);
  });
});

test.describe('failures', () => {
  test('skipping a page transition handles its cancellation without a fallback', async ({ page, siteData }, info) => {
    desktopOnly(info.project.name);
    const errors = attachErrorCollector(page);
    await page.goto(viewPath(exhibited(siteData).url, { view: 'read' }));
    const result = await page.evaluate(async () => {
      const { promise, reject } = Promise.withResolvers<void>();
      let skipped = false, escaped = false;
      const transition = { ready: promise, skipTransition() {
        skipped = true;
        reject(new DOMException('Navigation skipped this transition', 'AbortError'));
      } };
      addEventListener('unhandledrejection', (event) => { if (event.promise === promise) escaped = true; });
      dispatchEvent(Object.assign(new Event('pageswap'), { viewTransition: transition }));
      await new Promise((resolve) => setTimeout(resolve, 60));
      return { skipped, escaped };
    });
    expect(result).toEqual({ skipped: true, escaped: false });
    await expect(page.locator('#nogl')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a failed orbit context removes 3D shortcuts but leaves the project links available', async ({ page, siteData, profile }) => {
    const errors = attachErrorCollector(page);
    const project = siteData.projects.find((item) => item.slug === 'driving-detection-evaluation')!;
    await page.goto('/?view=read#projects');
    const links = page.locator('#projects .inspect-link:visible');
    await expect(links.first()).toBeVisible();
    await page.locator('[data-orbit] canvas').dispatchEvent('webglcontextcreationerror');
    await expect(links).toHaveCount(0);
    const title = page.locator(`#projects a[href="${project.url}"] h3`);
    await expect(title).toHaveText(project.title);
    await disableWebGL(page);
    if (profile.phone) await title.tap(); else await title.click();
    await expect(page).toHaveURL(project.url + '?view=read');
    await expect(page.locator('html')).toHaveClass('browse', LONG);
    await expect(page.locator('#nogl')).toBeHidden();
    await expect(page.locator('#page article h1')).toBeVisible();
    await expect(page.locator('#page article h1')).toHaveText(project.title);
    expect(errors).toEqual([]);
  });

  for (const fault of ['WebGL 2', 'the station script']) {
    test('a direct exhibit still opens the article without ' + fault, async ({ page, siteData, profile }, info) => {
      if (fault !== 'WebGL 2') desktopOnly(info.project.name);
      const project = siteData.projects.find((item) => item.slug === 'robot-scene-memory')!;
      const errors = pageErrors(page);
      if (fault === 'WebGL 2') await disableWebGL(page);
      else await page.route(chunk('boot'), (route) => route.abort(), { times: 1 });
      await page.goto('/portfolio/?view=3d&model=' + project.slug + (profile.phone ? '&try=1' : ''), { waitUntil: 'commit' });
      await expect(page).toHaveURL(project.url + '?view=read');
      await failed(page);
      const notice = await plainNotice(page);
      expect(notice.shown && notice.nav).toBe(true);
      expect(notice.text).toContain(fault === 'WebGL 2' ? 'WebGL2' : 'did not load');
      await expect(page.locator('.story-entry')).toBeHidden();
      await expect(page.locator('#page article h1')).toHaveText(project.title);
      await expect(page.locator('#loader')).toBeHidden();
      if (fault !== 'WebGL 2') {
        await page.reload();
        await expect(page.locator('#nogl')).toBeHidden();
        await expect(page.locator('.story-entry .inspect-link')).toBeVisible();
      }
      expect(errors).toEqual([]);
    });
  }

  test('without WebGL 2 an article stays a plain page with the notice and no offer', async ({ page, siteData }, info) => {
    desktopOnly(info.project.name);
    const errors = attachErrorCollector(page);
    await disableWebGL(page);
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    await page.goto(viewPath(exhibited(siteData).url, { view: 'read' }));
    await page.getByRole('button', { name: 'Read in 3D' }).click();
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
        await page.goto(viewPath(path));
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
    await page.goto(viewPath(exhibited(siteData).url));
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
    await page.goto(viewPath('/portfolio/'));
    await page.waitForFunction(() => (window as any).__lobby?.mode().room === 'projects' && !!document.querySelector('#loader.done'), undefined, LONG);
    await page.route(chunk('Reader'), (r) => r.abort());
    const project = exhibited(siteData);
    await page.evaluate((u) => (window as any).__lobby.reader.read(u), project.url);
    await expect(page).toHaveURL(viewPath(project.url, { view: 'read' }));
    await failed(page);
    expect(await mode(page)).toBe('');
    await expect(page.locator('#page')).toBeVisible();
    await expect(page.locator('#page article h1')).toHaveText(project.title);
    await expect(page.locator('#nogl [data-why="load"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const stem of ENTRY) {
    test('a direct exhibit still gives the full project when the entry file ' + stem + ' fails', async ({ page, siteData }, info) => {
      desktopOnly(info.project.name);
      const project = siteData.projects.find((p) => p.slug === 'robot-scene-memory')!;
      const errors = pageErrors(page);
      await page.route(chunk(stem), (route) => route.abort());
      await page.goto('/portfolio/?view=3d&model=' + project.slug, { waitUntil: 'commit' });
      await expect(page).toHaveURL(project.url + '?view=read');
      await expect(page.locator('#page article h1')).toHaveText(project.title);
      await expect(page.locator('#pagenav')).toBeVisible();
      await expect(page.locator('#nogl')).toBeVisible();
      await expect(page.locator('#loader')).toBeHidden();
      await expect(page.locator('#leave')).toBeHidden();
      expect(errors).toEqual([]);
    });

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

  test('a missing Atrium restores the exterior, its notice and its working navigation', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    const logged: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') logged.push(m.text()); });
    await page.route('**/assets/lobby/scene.json', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await page.goto(viewPath('/'));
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
    expect(s).toMatchObject({ mode: '', done: false, role: 'status', bar: 'none', pct: 'none', pulse: 'none' });
    expect(s).toMatchObject({ nav: false, loader: false, note: false });
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#scene')).toBeHidden();
    await expect(page.locator('#loader')).toBeHidden();
    await expect(page.locator('#pagenav')).toBeVisible();
    await expect(page.locator('#projects h2')).toBeVisible();
    expect(s.what).toBe('The 3D station did not load.');
    await expect(page.getByRole('region', { name: 'Station notice' })).toContainText('did not load');
    const links = page.locator('#nogl a');
    await expect(links).toHaveCount(5);
    await expect(links.first()).toBeVisible();
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    expect(logged.some((t) => t.startsWith('ERROR: '))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('a late page layer cannot hide the fallback after a failed room load', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route(chunk('main'), async (r) => { await new Promise((done) => setTimeout(done, 3000)); await r.continue(); });
    await page.route('**/assets/lobby/scene.json', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await page.goto(viewPath('/'));
    await failed(page);
    expect(await page.evaluate(() => !!document.querySelector('#hud')), 'the room failed before the page layer mounted').toBe(false);
    await page.waitForFunction(() => !!document.querySelector('#app #loader') && !!document.querySelector('#hud'), undefined, LONG);
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => {
      const inert = (sel: string) => !!document.querySelector(sel)?.closest('[inert]');
      return { nav: inert('#pagenav'), note: inert('#nogl'), work: inert('#projects'), failed: document.getElementById('loader')!.dataset.failed };
    });
    expect(s).toEqual({ nav: false, note: false, work: false, failed: 'true' });
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#loader')).toBeHidden();
    await expect(page.locator('#projects')).toBeVisible();
    await expect(page.locator('#what')).toHaveText('The 3D station did not load.');
    await expect(page.getByRole('region', { name: 'Station notice' })).toContainText('did not load');
    expect(errors).toEqual([]);
  });

  test('when the code of the hologram does not load, the lobby opens without it and the next room change works', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.route(chunk('hologram'), (r) => r.abort());
    await page.goto(viewPath('/'));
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
    await page.goto(viewPath('/about/'));
    await failed(page);
    expect(await mode(page)).toBe('');
    await expect(page.locator('#page')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('loader')!).display)).toBe('none');
    expect(errors).toEqual([]);
  });

  test('a graphics context lost while the room loads keeps the notice on an address with a section', async ({ page }, info) => {
    desktopOnly(info.project.name);
    const errors = pageErrors(page);
    await page.goto('/experience/#skills', { waitUntil: 'commit' });
    await page.waitForFunction(() => Number(document.getElementById('pct')?.textContent) > 0, undefined, { ...LONG, polling: 5 });
    const loading = await page.locator('#scene').evaluate((canvas: HTMLCanvasElement) => {
      const loader = document.querySelector('#loader:not(.done)');
      canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
      return !!loader;
    });
    expect(loading, 'the room still loads').toBe(true);
    await failed(page);
    const opened = await page.waitForFunction(() => document.documentElement.classList.contains('station'), undefined, { timeout: 8000 }).then(() => true, () => false);
    expect(opened, 'the station opens over the notice').toBe(false);
    const s = await plainNotice(page);
    expect(s).toMatchObject({ mode: '', shown: true, nav: true, loader: 'none' });
    expect(s.text).toContain('did not load');
    await expect(page.locator('#page #skills')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
