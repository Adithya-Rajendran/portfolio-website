// End-to-end spec of the rooms when the published data is hostile or thin: no markup of the data runs, and every room loads
import { expect, test } from '../fixtures/site.ts';

const BAD = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>{tminus}';
const taint = (v: unknown): unknown =>
  typeof v === 'string'
    ? /^(\/|https?:)/.test(v) || /^\d{4}$/.test(v) ? v : v + BAD
    : Array.isArray(v)
      ? v.map(taint)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'id' || k === 'slug' || k === 'v' || k === 'kind' ? x : taint(x)]))
        : v;

const ROOMS = ['/about/', '/portfolio/', '/experience/', '/contact/', '/blog/', '/'];

const CASES: Array<[string, (path: string, j: any) => unknown, string[]]> = [
  ['markup in every string', (_path, j) => taint(j), ROOMS],
  ['nothing published', () => 404, ROOMS],
  ['wrong shape', () => ({}), ROOMS],
  ['no projects, one stop', (path, j) => (path.includes('portfolio') ? { ...j, projects: [] } : path.includes('profile') ? { ...j, timeline: j.timeline.slice(0, 1), links: [...j.links, ...j.links] } : j), ['/portfolio/', '/experience/', '/contact/']],
];

test.describe('hostile: the rooms with hostile or thin data', () => {
  for (const [name, mutate, paths] of CASES) {
    test(name, async ({ browser, profile }) => {
      test.setTimeout(240_000 * paths.length);
      for (const path of paths) {
        const ctx = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, hasTouch: profile.phone, isMobile: profile.phone, reducedMotion: profile.still ? 'reduce' : 'no-preference', baseURL: test.info().project.use.baseURL });
        const p = await ctx.newPage();
        const errs: string[] = [];
        p.on('pageerror', (e) => errs.push(e.message));
        p.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errs.push(m.text().slice(0, 160)); });
        await p.route(/\/(profile|portfolio\/index|blog\/index)\.json/, async (r) => {
          const res = await r.fetch();
          const out = mutate(new URL(r.request().url()).pathname, await res.json());
          if (out === 404) return r.fulfill({ status: 404, body: 'no' });
          return r.fulfill({ response: res, json: out });
        });
        await p.goto(path + '?shot=hero');
        const ok = await p.waitForFunction(() => (window as any).__lobby?.ready() >= 1 && !!document.querySelector('#loader.done'), undefined, { timeout: 150_000 }).then(() => true, () => false);
        await p.waitForTimeout(1200);
        const r = await p.evaluate(() => ({
          xss: (window as any).__xss ?? 0,
          imgs: document.querySelectorAll('#hud img, #hud script, #inspectbar img').length,
          sub: document.querySelector('.sub')?.textContent?.slice(0, 90),
          cta: document.querySelector('.hero .cta')?.textContent ?? null,
        }));
        expect(ok, `${name} ${path}: the room loads`).toBe(true);
        expect([r.xss, r.imgs], `${name} ${path}: no markup of the data runs ${JSON.stringify(r)}`).toEqual([0, 0]);
        expect(errs, `${name} ${path}`).toEqual([]);
        await ctx.close();
      }
    });
  }
});
