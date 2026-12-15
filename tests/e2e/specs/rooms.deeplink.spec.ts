// End-to-end spec of the deep links: a project read as a page and then in Fabrication, an entry of Navigation, and the rooms' own addresses
// @ts-nocheck
import { viewPath } from '../helpers/browser.ts';
import { test } from '../fixtures/site.ts';
import { ORIGIN, checklist, frameChecks, inRoom, leaveAndSnap, load, profileOf, snap, spy, streamAbort, until } from '../helpers/kit.ts';

test('rooms.deeplink: deep links to projects, entries and rooms', async ({ context, profile: prof }) => {
  test.skip(prof.name === 'reduced', 'the deep links run on the desktop and the phone');
  test.setTimeout(1_200_000);
  const S = checklist(prof.name), { chk, note } = S, name = prof.name;
  const D = await load(), { projects, profile, content } = D;
  const exhibited = new Set(content.rooms.projects.exhibits), withExhibit = projects.find((q) => exhibited.has(q.slug) && q.slug === 'homelab') ?? projects.find((q) => exhibited.has(q.slug)), without = projects.find((q) => !exhibited.has(q.slug) && q.slug !== 'personal-website') ?? projects.find((q) => !exhibited.has(q.slug));
  const P = profileOf(prof), phone = P.phone, W = P.viewport.width, H = P.viewport.height, errs = [];
  console.log(`\n=== ${name} ${W}x${H}`);
  const ctx = context; await ctx.addInitScript(spy); await ctx.addInitScript(() => {
    const r = window.__placed = { frames: 0, big: 0, shownBig: 0, worst: null }, raf = window.requestAnimationFrame.bind(window);
    const look = () => { const h = document.querySelector('#reader'), m = h && !h.hidden && /^matrix3d\((.*)\)$/.exec(h.style.transform);
      if (m) { const e = m[1].split(',').map(Number), w = parseFloat(h.style.width), ht = parseFloat(h.style.height); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, flat = false;
        for (const [x, y] of [[0, 0], [w, 0], [0, ht], [w, ht]]) { const q = e[3] * x + e[7] * y + e[15], sx = (e[0] * x + e[4] * y + e[12]) / q, sy = (e[1] * x + e[5] * y + e[13]) / q; if (!(q > 0)) flat = true; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
        const area = flat ? Infinity : (x1 - x0) * (y1 - y0); r.frames++;
        if (area > 4 * innerWidth * innerHeight) { r.big++; if (getComputedStyle(h).visibility !== 'hidden') { r.shownBig++; r.worst = flat ? 'w <= 0' : Math.round(area); } } }
      raf(look); };
    raf(look); });
  const shot = async (_p, _n) => {};
  const page = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 300)}`); });
    p.on('requestfailed', (r) => streamAbort(r) || errs.push(`request failed: ${r.url()}`)); p.on('response', (r) => { if (r.status() >= 400) errs.push(`http ${r.status()} ${r.url()}`); }); return p; };

  for (const [pr, how] of [[withExhibit, 'exhibited'], [without, 'no exhibit']]) for (const scrolled of [false, true]) {
    const tag = `${pr.slug} (${how}, ${scrolled ? 'scrolled first' : 'left alone'})`, p = await page(), t0 = Date.now();
    await p.goto(viewPath(pr.url, { pin: true, view: 'read' }), { waitUntil: 'domcontentloaded' });
    const first = await p.evaluate(() => { const h = document.querySelector('#page h1'), r = h?.getBoundingClientRect(); return { cls: document.documentElement.className, shown: getComputedStyle(document.querySelector('#page')).display, h1: h?.textContent, top: r && Math.round(r.top), left: r && Math.round(r.left), right: r && Math.round(r.right), title: document.title, kind: document.querySelector('#page article')?.className }; });
    chk(8, first.cls === 'browse' && first.shown === 'block', `${tag}: the project is a readable page at once (html.browse, #page shown)`, first);
    chk(8, first.h1 === pr.title && first.kind === 'post project' && first.top >= 0 && first.top < H && first.left >= 0 && first.right <= W, `${tag}: its h1 is the title and lies inside the window`, first);
    chk(8, first.title === `${pr.title} — ${profile.name}`, `${tag}: the tab title is "<title> — <name>" while it is a page`, first.title);
    await shot(p, `${pr.slug}-1-page`);
    let target = null;
    if (scrolled) {
      const ids = await p.evaluate(() => [...document.querySelectorAll('#page .post-body h2[id]')].map((h) => h.id));
      target = ids[Math.min(2, ids.length - 1)];
      await p.mouse.move(W / 2, H / 2); await p.mouse.wheel(0, 100); await p.waitForTimeout(100);
      await p.evaluate(({ id, H }) => { const h = document.getElementById(id); scrollTo(0, scrollY + h.getBoundingClientRect().top - H * 0.22); }, { id: target, H }); await p.waitForTimeout(500);
      const visible = await p.evaluate(() => [...document.querySelectorAll('#page .post-body h2[id]')]
        .filter((h) => h.getBoundingClientRect().top < innerHeight * .4).at(-1)?.id ?? null);
      chk(8, !!visible, `${tag}: the scroll reaches a section`);
      if (visible !== target) note(`${tag}: the last visible section is ${visible}`);
      target = visible;
      const offered = await p.waitForSelector('[data-enter]', { timeout: 120000 }).then(() => true, () => false);
      chk(8, offered, `${tag}: a reader who has scrolled is offered the room ([data-enter]), not taken`);
      chk(8, (await p.evaluate(() => document.documentElement.className)) === 'browse', `${tag}: and stays on the page until they say so`);
      await shot(p, `${pr.slug}-2-offer`);
    }
    const enter = p.getByRole('button', { name: exhibited.has(pr.slug) ? 'Read in 3D' : 'Explore in 3D' });
    if (scrolled) {
      await enter.evaluate((button) => button.focus({ preventScroll: true }));
      await p.keyboard.press('Enter');
    } else if (phone) await enter.tap();
    else await enter.click();
    const ok = await until(p, () => window.__lobby?.reader.state() === 'open', null, 150000); await p.waitForTimeout(1500);
    const s = await snap(p), st = await p.evaluate(() => ({ cls: document.documentElement.className, inPage: !!document.querySelector('#page article'), inReader: !!document.querySelector('#reader article.post.project'), tf: document.querySelector('#reader').style.transform,
      pageShown: getComputedStyle(document.querySelector('#page')).display !== 'none', top: Math.round(document.querySelector('.reader-scroll').scrollTop) }));
    const hash = target ? '#' + target : '';
    chk(8, ok && s.room === 'projects' && s.url === pr.url + hash && s.hash === hash && s.path === pr.url && s.shown === pr.slug && s.title === pr.title, `${tag}: the room (Fabrication) takes over and reads it (${Date.now() - t0} ms)`, { room: s.room, state: s.state, url: s.url, path: s.path, title: s.title });
    chk(8, st.cls === 'station' && !st.inPage && st.inReader && st.tf.startsWith('translate(') && !st.pageShown, `${tag}: html.station, the article moved from the page into the hologram, at rest`, st);
    for (const [fok, what, detail] of await frameChecks(p, W, H)) chk(8, fok, `${tag}: ${what}`, detail);
    if (scrolled) {
      const pos = await p.evaluate((id) => { const h = document.querySelector(`#reader [id="${id}"]`), sc = document.querySelector('.reader-scroll').getBoundingClientRect(); return h && [Math.round(h.getBoundingClientRect().top - sc.top), Math.round(sc.height)]; }, target);
      chk(8, !!pos && pos[0] >= -2 && pos[0] <= pos[1] * 0.3, `${tag}: the place in the text is kept (#${target} is at ${pos?.[0]} px from the top of the frame, which is ${pos?.[1]} px)`, { pos, scrollTop: st.top });
    } else chk(8, st.top < 5, `${tag}: it opens at its top`, st.top);
    await shot(p, `${pr.slug}-3-open${scrolled ? '-scrolled' : ''}`);
    const back = await leaveAndSnap(p, phone);
    chk(8, back.ok && back.s.path === '/portfolio/' && back.s.title === content.rooms.projects.title, `${tag}: Escape closes it; the address is /portfolio/ and the title the room's`, { path: back.s.path, title: back.s.title });
    chk(8, back.s.enter === exhibited.has(pr.slug) && back.s.bar === exhibited.has(pr.slug), `${tag}: ${exhibited.has(pr.slug) ? 'back at the placard or exhibit that offers it (READ offered)' : 'nothing offers it, so the visitor is left in the room (no bar)'}`, { enter: back.s.enter, bar: back.s.bar });
    await p.close();
  }

  for (const e of profile.timeline) {
    const p = await page(), t0 = Date.now(); await p.goto(viewPath(e.url, { pin: true }));
    const ok = await until(p, () => window.__lobby?.mode().room === 'experience' && window.__lobby.reader.state() === 'open', null, 150000); await p.waitForTimeout(1500);
    const s = await snap(p), g = await p.evaluate((id) => { const sc = document.querySelector('.reader-scroll'), r = sc.getBoundingClientRect(), h = document.querySelector(`#reader section.entry[id="${id}"] h2`);
      return { h2: h?.textContent, top: h && Math.round(h.getBoundingClientRect().top - r.top), scrollTop: Math.round(sc.scrollTop), max: Math.round(sc.scrollHeight - sc.clientHeight), cls: document.documentElement.className }; }, e.id);
    chk(8, ok && s.url === e.url && s.path === '/experience/' && s.hash === `#${e.id}`, `/experience/#${e.id} opens Navigation with the entry read (${Date.now() - t0} ms)`, { room: s.room, state: s.state, url: s.url, at: s.path + s.hash });
    chk(8, g.cls === 'station', `/experience/#${e.id}: it was the station from the first paint (not a page first)`, g.cls);
    const placed = await p.evaluate(() => ({ ...window.__placed, rest: getComputedStyle(document.querySelector('#reader')).visibility }));
    chk(8, placed.shownBig === 0 && placed.rest === 'visible', `/experience/#${e.id}: while the frame flies in, #reader is hidden on every frame whose projected box has a corner behind the eye or covers more than 4 viewports (${placed.big} of ${placed.frames} placed frames), and it is visible at rest`, placed);
    chk(8, g.h2 === e.title && g.scrollTop > 0 && (g.top >= -2 && g.top <= 120 || g.scrollTop >= g.max - 2), `/experience/#${e.id}: that entry's heading ("${e.title}") is at the top of the frame, not the page's top`, g);
    if (e === profile.timeline[0]) { await shot(p, 'experience-1'); for (const [fok, what, detail] of await frameChecks(p, W, H)) chk(8, fok, `/experience/#${e.id}: ${what}`, detail); }
    const back = await leaveAndSnap(p, phone);
    chk(8, back.ok && back.s.path === '/experience/' && back.s.hash === '', `/experience/#${e.id}: Escape closes it and the address is /experience/ (the #fragment goes)`, { path: back.s.path + back.s.hash });
    await p.close();
  }
  for (const [path, room, reads] of [['/about/', 'about', false], ['/portfolio/', 'projects', false], ['/contact/', 'comms', false], ['/contact/#availability', 'comms', '/contact/#availability']]) {
    const p = await page(); await p.goto(viewPath(path, { pin: true, view: 'default' }));
    const ok = await inRoom(p, room, 150000); if (reads) await until(p, () => window.__lobby.reader.state() === 'open', null, 60000); await p.waitForTimeout(1500); const s = await snap(p);
    chk(8, ok && s.cls === 'station' && (reads ? s.state === 'open' && s.url === reads : s.state === 'closed'), `${path} opens ${room}${reads ? ' with the page read' : ' as the room itself'}, with no page first`, { room: s.room, cls: s.cls, state: s.state, url: s.url });
    if (reads) { const t = await p.evaluate(() => { const e = document.querySelector('#reader [id="availability"]'), sc = document.querySelector('.reader-scroll'); return e && [Math.round(e.getBoundingClientRect().top - sc.getBoundingClientRect().top), Math.round(sc.scrollTop), Math.round(sc.scrollHeight - sc.clientHeight)]; });
      chk(8, !!t && (t[0] >= -2 && t[0] <= 120 || t[1] >= t[2] - 2), `${path}: scrolled to #availability`, t); }
    await p.close();
  }
  {
    const p = await ctx.newPage(), r = await p.goto(`${ORIGIN}/portfolio/no-such-project/`); chk(8, r.status() === 404, '/portfolio/no-such-project/ answers 404', r.status()); await p.close();
  }
  chk(8, errs.length === 0, 'no pageerror, console error or failed request through the whole run', [...new Set(errs)].slice(0, 8));
  S.finish();
});
