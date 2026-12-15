// End-to-end spec for the generated pages
import type { BrowserContext, Request, TestInfo } from '@playwright/test';
import { expect, test, type SiteData } from '../fixtures/site.ts';

type PageKind = 'list' | 'post' | 'project' | 'about' | 'experience' | 'contact';

const REQUIRED: Record<PageKind, string[]> = {
  list: ['.post-lede', 'ol > li > a', 'ol > li > p.post-meta'],
  post: ['header .post-meta time', 'header .post-lede', 'div.post-body', 'div.post-body h2[id]', 'div.post-body p'],
  project: ['header .post-meta .post-status', 'header .post-lede'],
  about: ['header .post-meta', 'header .post-lede', 'div.post-body h2[id]', 'div.post-body p', 'ul.post-links a'],
  experience: ['header .post-lede', 'section.entry[id] > h2', 'section.entry[id] > p.post-meta', 'div.post-body h2[id]', 'ul.post-tags li'],
  contact: ['header .post-lede', 'ul.post-links a', 'div.post-body h2[id]'],
};

const OPTIONAL: Record<PageKind, string[]> = {
  list: ['h2[id]', 'li.quiet'],
  post: ['div.post-body pre[data-lang] > code', 'div.post-body figure > img', 'ul.post-tags', 'section.post-takeaways', 'footer .post-changelog', 'footer .post-next'],
  project: [
    'header .post-role',
    'header .post-status-note',
    'ul.post-tags',
    'figure.post-cover > img',
    'div.post-body',
    'div.post-body h2[id]',
    'dl.post-facts',
    'ul.post-links',
    'footer .post-next',
  ],
  about: ['ul.post-curiosities > li', 'p.post-availability', 'p.post-cta a', 'p.post-featured a'],
  experience: ['section.entry img.entry-logo', 'ul.post-credentials > li', 'ul.post-credentials img.post-badge', 'ul.post-talks > li'],
  contact: ['p.post-availability'],
};

function kindOf(path: string): PageKind {
  if (/^\/(blog|portfolio)\/$/.test(path)) return 'list';
  if (/^\/blog\/[^/]+\/$/.test(path)) return 'post';
  if (/^\/portfolio\/[^/]+\/$/.test(path)) return 'project';
  const roomKind = ({ '/about/': 'about', '/experience/': 'experience', '/contact/': 'contact' } as const)[path];
  if (!roomKind) throw new Error(`not a generated page: ${path}`);
  return roomKind;
}

async function verifyGeneratedPage(ctx: BrowserContext, path: string, siteData: SiteData, testInfo: TestInfo): Promise<void> {
  const kind = kindOf(path);
  const p = await ctx.newPage();
  const scripts: Request[] = [];
  const blocked: string[] = [];
  const errors: string[] = [];

  p.on('request', (r) => {
    if (r.resourceType() === 'script' || /\.m?js$/.test(new URL(r.url()).pathname)) scripts.push(r);
  });
  p.on('requestfailed', (r) => {
    if (r.failure()?.errorText === 'csp' && r.resourceType() === 'script') blocked.push(r.url());
    else errors.push(`request failed: ${r.url()} ${r.failure()?.errorText ?? ''}`);
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });

  try {
    const res = await p.goto(path, { waitUntil: 'load' });
    expect(res?.status(), `${path} status`).toBe(200);
    expect(errors, `${path} failed requests/http`).toEqual([]);
    const preloads = await p.locator('link[rel="modulepreload"]').evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href));
    for (const url of blocked) expect(preloads, `${path}: only declared module preloads may be blocked by the browser`).toContain(url);
    const requested = () => scripts.filter((r) => r.failure()?.errorText !== 'csp' || !preloads.includes(r.url())).map((r) => r.url());
    expect(requested(), `${path}: no script may leave the browser with JS disabled`).toEqual([]);

    const root =
      kind === 'list'
        ? 'main#page > section.post-list'
        : kind === 'post'
          ? 'main#page > article.post'
          : kind === 'project'
            ? 'main#page > article.post.project[data-slug]'
            : `main#page > article.post.page[data-slug="${kind}"]`;

    const content = p.locator(root);
    expect(await content.count(), `${path}: ${root} count`).toBe(1);
    expect(await p.locator('main#page > *').count(), `${path}: main#page holds only its article`).toBe(1);

    const h1 = (await p.locator(`${root} h1`).first().textContent())?.trim();
    expect(h1, `${path}: non-empty h1`).toBeTruthy();
    expect(await p.locator('main#page h1').count(), `${path}: exactly one h1`).toBe(1);

    for (const part of REQUIRED[kind]) {
      expect(await p.locator(`${root} ${part}`).count(), `${path}: missing ${part}`).toBeGreaterThan(0);
    }
    for (const part of OPTIONAL[kind]) {
      await p.locator(`${root} ${part}`).count();
    }

    expect(await p.locator('script[type="application/ld+json"]').count(), `${path}: JSON-LD count`).toBe(1);
    const ldText = await p.locator('script[type="application/ld+json"]').textContent();
    expect(() => JSON.parse(ldText || ''), `${path}: valid JSON-LD`).not.toThrow();

    const canonical = await p.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical?.endsWith(path), `${path}: canonical link ${canonical}`).toBe(true);
    const metadata = JSON.parse(ldText!);
    const og = (key: string) => p.locator(`meta[property="og:${key}"]`).getAttribute('content');
    expect(metadata.url).toBe(canonical);
    expect(await og('url')).toBe(canonical);
    if (kind === 'post' || kind === 'project') {
      const item = (kind === 'post' ? siteData.posts : siteData.projects).find((entry) => entry.url === path)!;
      expect(h1).toBe(item.title);
      await expect(p).toHaveTitle(item.title + ' — ' + siteData.profile.name);
      expect(await og('title')).toBe(item.title);
      if (kind === 'project') {
        expect(metadata).toMatchObject({ '@type': 'CreativeWork', name: item.title, creator: { name: siteData.profile.name } });
      } else {
        const note = siteData.posts.find((post) => post.url === path)!;
        const card = new URL((await og('image'))!);
        expect(card.origin).toBe(new URL(canonical!).origin);
        expect(card.pathname).toMatch(/^\/blog\/media\/[a-f0-9]{40}-1200x630\.(?:jpg|png)$/);
        expect(metadata).toMatchObject({
          '@type': 'BlogPosting', headline: note.title, description: note.description, author: { name: siteData.profile.name },
          datePublished: note.published, dateModified: note.revised ?? note.published, wordCount: note.words, image: card.href,
        });
        await expect(p.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
        expect(await og('image:alt')).toContain(note.title);
        expect([await og('image:width'), await og('image:height')]).toEqual(['1200', '630']);
        const dimensions = await p.evaluate(async (pathname) => {
          const image = new Image();
          image.src = pathname;
          await image.decode();
          return [image.naturalWidth, image.naturalHeight];
        }, card.pathname);
        expect(dimensions).toEqual([1200, 630]);
      }
    } else {
      await expect(p).toHaveTitle(metadata.name);
      expect(await og('title')).toBe(metadata.name);
    }

    const ids = await p.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
    expect(new Set(ids).size, `${path}: duplicate ids: ${ids.filter((x, i) => ids.indexOf(x) !== i).join(', ')}`).toBe(ids.length);
    expect(await p.locator(`${root} form, ${root} input, ${root} script`).count(), `${path}: no form/input/script in content`).toBe(0);

    const imgs = p.locator(`${root} img`);
    const imgCount = await imgs.count();
    for (let i = 0; i < imgCount; i++) {
      const img = imgs.nth(i);
      await img.scrollIntoViewIfNeeded();
      const handle = await img.elementHandle();
      if (handle) {
        await p.waitForFunction((el) => (el as HTMLImageElement).complete, handle, { timeout: 15_000 }).catch(() => {});
      }
      const { src, declared, original, aspect } = await img.evaluate(async (el: HTMLImageElement) => {
        await el.decode();
        const file = new Image();
        file.src = el.src;
        await file.decode();
        return {
          src: el.getAttribute('src'),
          declared: [Number(el.getAttribute('width')), Number(el.getAttribute('height'))],
          original: [file.naturalWidth, file.naturalHeight],
          aspect: el.naturalWidth / el.naturalHeight,
        };
      });
      expect(original[0], `${path}: image not loaded: ${src}`).toBeGreaterThan(0);
      expect(original, `${path}: width/height attrs match the fallback file for ${src}`).toEqual(declared);
      expect(aspect, `${path}: responsive image aspect ratio for ${src}`).toBeCloseTo(declared[0] / declared[1], 2);
    }

    const hrefs = await p
      .locator(`${root} a[href]`)
      .evaluateAll((as) => as.map((a) => [a.getAttribute('href') || '', a.getAttribute('target'), a.getAttribute('rel')] as const));
    const site = new Set<string>();
    for (const [h, target, rel] of hrefs) {
      if (/^https?:\/\//.test(h)) {
        expect([target, rel], `${path}: external link target/rel for ${h}`).toEqual(['_blank', 'noopener']);
      } else if (h.startsWith('/') && !h.startsWith('//')) {
        site.add(h);
      } else {
        throw new Error(`${path}: link not allowed: ${h}`);
      }
    }

    const pages = new Map<string, string>();
    for (const h of site) {
      const [where, frag] = h.split('#');
      if (!pages.has(where)) {
        const r = await ctx.request.get(where, { maxRedirects: 0 });
        expect(r.status(), `${path}: linked ${h} status`).toBe(200);
        pages.set(where, where.endsWith('/') ? await r.text() : '');
      }
      if (frag) {
        expect(pages.get(where)!.includes(` id="${frag}"`), `${path}: link ${h} targets missing id`).toBe(true);
      }
    }

    await p.evaluate(() => {
      document.documentElement.scrollTop = document.body.scrollTop = 0;
    });
    expect(errors, `${path} failed requests after scrolling`).toEqual([]);
    expect(requested(), `${path}: no lazy script may load with JS disabled`).toEqual([]);
    const slug = path.replace(/\W+/g, '_').replace(/^_+|_+$/g, '') || 'root';
    await p.screenshot({ path: testInfo.outputPath(`page-${slug}.png`) });

    for (const over of ['#loader', '#scene']) {
      await p.locator(over).evaluate((el) => {
        (el as HTMLElement).style.display = 'none';
      });
    }
    const box = await content.boundingBox();
    expect(box, `${path}: content boundingBox`).not.toBeNull();
    await p.setViewportSize({ width: 1000, height: Math.ceil(Math.min(box!.y + box!.height, 16_000)) });
    await content.screenshot({ path: testInfo.outputPath(`page-article-${slug}.png`) });
  } finally {
    await p.close();
  }
}

test.describe('page: generated pages without JavaScript', () => {
  test('all blog posts, room pages, and project pages pass DOM, media, and link checks', async ({ browser, siteData }, testInfo) => {
    const paths = [
      ...siteData.posts.map((p) => `/blog/${p.slug}/`),
      '/blog/',
      '/about/',
      '/portfolio/',
      '/experience/',
      '/contact/',
      ...siteData.projects.map((p) => `/portfolio/${p.slug}/`),
    ];

    const ctx = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1000, height: 900 },
    });
    try {
      for (const path of paths) {
        await test.step(path, async () => {
          await verifyGeneratedPage(ctx, path, siteData, testInfo);
        });
      }
    } finally {
      await ctx.close();
    }
  });
});
