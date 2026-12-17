// End-to-end spec of the rooms when the published data is hostile or thin: no markup of the data runs, and every room loads
import { viewPath } from '../helpers/browser.ts';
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

const tag = (v: unknown): unknown => (typeof v === 'string' ? v + BAD : Array.isArray(v) ? v.map(tag) : v);
const taintContent = (j: any) => ({
  ...j,
  brand: tag(j.brand),
  credit: tag(j.credit),
  display: { ...j.display, hint: { ...j.display.hint, pointer: tag(j.display.hint.pointer), touch: tag(j.display.hint.touch) } },
  rooms: Object.fromEntries(Object.entries(j.rooms).map(([id, r]: [string, any]) => [id, {
    ...r,
    ...Object.fromEntries(['nav', 'kicker', 'headline', 'close', 'cta'].filter((k) => r[k] !== undefined).map((k) => [k, tag(r[k])])),
    facts: r.facts?.map((f: string[]) => f.map(tag)),
    hint: r.hint && { ...r.hint, pointer: tag(r.hint.pointer), touch: tag(r.hint.touch) },
  }])),
});

const ROOMS = ['/about/', '/portfolio/', '/experience/', '/contact/', '/blog/', '/'];

const CASES: Array<[string, (path: string, j: any) => unknown, string[], ((j: any) => unknown)?]> = [
  ['markup in every string', (_path, j) => taint(j), ROOMS, taintContent],
  ['nothing published', () => 404, ROOMS],
  ['wrong shape', () => ({}), ROOMS],
  ['no projects, one stop', (path, j) => (path.includes('portfolio') ? { ...j, projects: [] } : path.includes('profile') ? { ...j, timeline: j.timeline.slice(0, 1), links: [...j.links, ...j.links] } : j), ['/portfolio/', '/experience/', '/contact/']],
];

test.describe('hostile: the rooms with hostile or thin data', () => {
  for (const [name, mutate, paths, content] of CASES) {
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
        await p.addInitScript(() => {
          const sinks: string[] = ((window as any).__sinks = []);
          const note = (v: unknown) => { if (String(v).includes('onerror')) sinks.push(String(new Error().stack).split('\n').slice(2, 5).join(' | ')); };
          const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!;
          Object.defineProperty(Element.prototype, 'innerHTML', { ...d, set(v: string) { note(v); d.set!.call(this, v); } });
          const adj = Element.prototype.insertAdjacentHTML;
          Element.prototype.insertAdjacentHTML = function (this: Element, w: InsertPosition, v: string) { note(v); return adj.call(this, w, v); };
        });
        if (content) await p.route(/\/content\.json/, async (r) => { const res = await r.fetch(); return r.fulfill({ response: res, json: content(await res.json()) }); });
        await p.goto(viewPath(path + '?shot=hero'));
        const ok = await p.waitForFunction(() => (window as any).__lobby?.ready() >= 1 && !!document.querySelector('#loader.done'), undefined, { timeout: 150_000 }).then(() => true, () => false);
        await p.waitForTimeout(1200);
        const r = await p.evaluate(() => ({
          xss: (window as any).__xss ?? 0,
          sinks: (window as any).__sinks,
          media: Array.from(document.querySelectorAll('#hud :is(img, script), #inspectbar :is(img, script)'), (el) => ({
            logo: el.matches('#hud .brand > img[alt=""]'), src: el.getAttribute('src'), handler: el.hasAttribute('onerror'),
          })),
          sub: document.querySelector('.sub')?.textContent?.slice(0, 90),
          cta: document.querySelector('.hero .cta')?.textContent ?? null,
        }));
        expect(ok, `${name} ${path}: the room loads`).toBe(true);
        expect([r.xss, r.sinks], `${name} ${path}: data stays out of markup`).toEqual([0, []]);
        expect(r.media, `${name} ${path}: only the static station logo`).toEqual([{ logo: true, src: '/arcadia.svg', handler: false }]);
        expect(errs, `${name} ${path}`).toEqual([]);
        if (content) {
          await p.waitForSelector('#directory [data-view="1"]', { state: 'attached', timeout: 60_000 });
          const words = await p.evaluate(() => ({
            brand: document.querySelector('#hud .brand')?.getAttribute('aria-label') ?? '',
            nav: document.querySelector('#hud nav a')?.textContent ?? '',
            close: document.querySelector('#directory [data-view="1"]')?.textContent ?? '',
            hint: document.querySelector('#hud .hint .how')?.textContent ?? '',
            credit: document.querySelector('#hud .hint small')?.textContent ?? null,
            cta: document.querySelector('#hud .hero .cta')?.textContent ?? null,
          }));
          for (const [k, v] of Object.entries(words)) if (v !== null) expect(v, `${name} ${path}: the ${k} shows the data as text`).toContain('<img src=x');
          expect(await p.evaluate(() => (window as any).__xss ?? 0), `${name} ${path}: no markup of the words runs`).toBe(0);
        }
        await ctx.close();
      }
    });
  }
});
