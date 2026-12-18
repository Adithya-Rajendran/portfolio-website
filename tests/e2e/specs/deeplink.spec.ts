// The transition from an article in standard view to the same place in the Library.
// @ts-nocheck
import { consoleFailure } from '../fixtures/events.ts';
import { viewPath } from '../helpers/browser.ts';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '../fixtures/site.ts';
import { ORIGIN } from '../helpers/kit.ts';

const slug = readdirSync(resolve(import.meta.dirname, '../../../data/posts')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort()[0];

test('an article in standard view keeps the reading position when entering the Library', async ({ browser, profile }) => {
  test.skip(profile.name === 'reduced', 'the address of an article runs on the desktop and the phone');
  test.setTimeout(600_000);
  const W = profile.width, H = profile.height, fails = [];
  const fail = (...m) => { fails.push(m.join(' ')); console.log('FAIL', ...m); };
  async function visit(name, scrollFirst) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, ...(W < 600 ? { hasTouch: true, isMobile: true } : {}) });
    const p = await ctx.newPage(), asked = [];
    p.on('request', (r) => { if (/article\.json$|\/app\/views-/.test(new URL(r.url()).pathname)) asked.push(new URL(r.url()).pathname); });
    p.on('pageerror', (e) => fail(name, 'pageerror', e.message)); p.on('console', (m) => { if (consoleFailure(m)) fail(name, 'console', m.text().slice(0, 200)); });
    const t0 = Date.now(); await p.goto(viewPath(`${ORIGIN}/blog/${slug}/`, { pin: true, view: 'read' }), { waitUntil: 'domcontentloaded' });
    const first = await p.evaluate(() => ({ mode: document.documentElement.className, h1: document.querySelector('#page h1')?.getBoundingClientRect().top, shown: getComputedStyle(document.querySelector('#page')).display, article: document.querySelector('#page article')?.outerHTML }));
    console.log(name, 'at', Date.now() - t0, 'ms:', JSON.stringify({ ...first, article: first.article?.length })); if (first.mode !== 'browse' || first.shown !== 'block') fail(name, 'the article is not readable at once');
    if (scrollFirst) { await p.mouse.wheel(0, 2600); await p.waitForTimeout(300); }
    if (scrollFirst) {
      await p.waitForSelector('[data-enter]', { timeout: 120000 });
      if (await p.evaluate(() => document.documentElement.className) !== 'browse') fail(name, 'a reader who had scrolled was taken away from the page');
    }
    const enter = p.getByRole('button', { name: 'Explore in 3D' });
    if (scrollFirst) {
      await enter.evaluate((button) => button.focus({ preventScroll: true }));
      await p.keyboard.press('Enter');
    } else if (profile.phone) await enter.tap();
    else await enter.click();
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
