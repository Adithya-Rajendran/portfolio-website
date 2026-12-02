// End-to-end spec of an article's address: a page at once, then read in the Library as the same article, with the place kept after a scroll
// @ts-nocheck
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '../fixtures/site.ts';
import { ORIGIN } from '../helpers/kit.ts';

const slug = readdirSync(resolve(import.meta.dirname, '../../../data/posts')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort()[0];

test('deeplink: an article is a page at once, and then read in the Library', async ({ browser, profile }) => {
  test.skip(profile.name === 'reduced', 'the address of an article runs on the desktop and the phone');
  test.setTimeout(600_000);
  const W = profile.width, H = profile.height, fails = [];
  const fail = (...m) => { fails.push(m.join(' ')); console.log('FAIL', ...m); };
  async function visit(name, scrollFirst) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, ...(W < 600 ? { hasTouch: true, isMobile: true } : {}) });
    const p = await ctx.newPage(), asked = [];
    p.on('request', (r) => { if (/article\.json$|\/app\/views-/.test(new URL(r.url()).pathname)) asked.push(new URL(r.url()).pathname); });
    p.on('pageerror', (e) => fail(name, 'pageerror', e.message)); p.on('console', (m) => { if (m.type() === 'error') fail(name, 'console', m.text().slice(0, 200)); });
    const t0 = Date.now(); await p.goto(`${ORIGIN}/blog/${slug}/?shot=hero&rollat=20`, { waitUntil: 'domcontentloaded' });
    const first = await p.evaluate(() => ({ mode: document.documentElement.className, h1: document.querySelector('#page h1')?.getBoundingClientRect().top, shown: getComputedStyle(document.querySelector('#page')).display, article: document.querySelector('#page article')?.outerHTML }));
    console.log(name, 'at', Date.now() - t0, 'ms:', JSON.stringify({ ...first, article: first.article?.length })); if (first.mode !== 'reading' || first.shown !== 'block') fail(name, 'the article is not readable at once');
    if (scrollFirst) { await p.mouse.wheel(0, 2600); await p.waitForTimeout(300); }
    if (scrollFirst) {
      await p.waitForSelector('#stepin', { timeout: 120000 });
      if (await p.evaluate(() => document.documentElement.className) !== 'reading') fail(name, 'a reader who had scrolled was taken away from the page');
      await p.click('#stepin');
    }
    await p.waitForFunction(() => window.__lobby?.reader.state() === 'open', null, { timeout: 120000 }); await p.waitForTimeout(700);
    const st = await p.evaluate((html) => ({ mode: document.documentElement.className, slug: window.__lobby.reader.slug(), path: location.pathname, title: document.title, top: document.querySelector('.reader-scroll').scrollTop,
      inPage: !!document.querySelector('#page article.post'), inReader: !!document.querySelector('#reader article.post'), transform: document.querySelector('#reader').style.transform,
      same: (() => {
        const a = document.querySelector('#reader article.post')?.cloneNode(true), t = document.createElement('template');
        a?.querySelectorAll('button.copy').forEach((b) => b.remove());
        a?.querySelectorAll('[data-agent-confirm]').forEach((e) => e.removeAttribute('data-agent-confirm'));
        t.innerHTML = html ?? '';
        const want = t.content.firstElementChild;
        if (!a || !want) return 'no article';
        if (want.isEqualNode(a)) return true;
        const x = [...a.querySelectorAll('*')], y = [...want.querySelectorAll('*')], i = x.findIndex((e, k) => !y[k] || !e.isEqualNode(y[k]));
        return `${x.length} against ${y.length} elements; first difference: ${x[i]?.outerHTML.slice(0, 160)} against ${y[i]?.outerHTML.slice(0, 160)}`;
      })() }), first.article);
    console.log(name, 'open after', Date.now() - t0, 'ms:', JSON.stringify(st));
    if (st.same !== true) fail(name, 'the reader does not draw the same article as the page:', st.same);
    if (asked.length) fail(name, 'the page requested its article again:', asked.join(' '));
    if (st.mode !== 'station' || st.slug !== slug || !st.inReader || st.inPage || !st.transform.startsWith('translate(')) fail(name, 'not reading in the Library');
    if (scrollFirst && st.top < 200) fail(name, 'the place in the text was lost');
    await ctx.close();
  }
  await visit('fresh', false); await visit('scrolled', true);
  expect(fails).toEqual([]);
});
