// End-to-end spec of the room paths, the moves between rooms and the reading of the projects in Fabrication
// @ts-nocheck
import { test } from '../fixtures/site.ts';
import { expectReadAction, setLabels } from '../helpers/browser.ts';
import { checklist, focus, frameChecks, inRoom, load, open, poke, profileOf, readNow, sleep, snap, sources, spy, tapAt, until } from '../helpers/kit.ts';

test('rooms.read: the room paths, the exhibits of Fabrication, the list of projects and the keys', async ({ context, profile }) => {
  test.setTimeout(1_200_000);
  const S = checklist(profile.name), { chk, note } = S, name = profile.name;
  const D = await load(), { projects, content } = D, byUrl = new Map(projects.map((p) => [p.url, p]));
  const ROOMS = Object.entries(content.rooms).map(([id, r]) => ({ id, path: r.path, title: r.title, alias: id }));
  const P = profileOf(profile), phone = P.phone, W = P.viewport.width, H = P.viewport.height, errs = [];
  console.log(`\n=== ${name} ${W}x${H}${P.reducedMotion ? ' reduced-motion' : ''}`);
  const ctx = context; await ctx.addInitScript(spy);
  const shot = async (_p, _n) => {};
  const poke_ = (p, sel) => poke(p, sel, phone), snap_ = snap;

  if (!P.reducedMotion) {
    for (const r of ROOMS) for (const [how, path] of [['path', r.path]]) {
      const e0 = errs.length, p = await open(ctx, path, r.id, errs, { pin: false });
      await p.waitForTimeout(1500);
      const s = await snap_(p), nav = await p.evaluate(() => [...document.querySelectorAll('#hud nav a[data-room]')].map((a) => [a.dataset.room, new URL(a.href).pathname, a.classList.contains('here')]));
      chk(1, s.room === r.id, `${path} opens ${r.id}`, s.room);
      chk(1, s.title === r.title, `${path}: the tab title is "${r.title}"`, s.title);
      if (how === 'path') chk(1, s.path === r.path, `${path} stays at its own address`, s.path + s.search);
      else note(`${path}: the address after loading is ${s.path}${s.search}`);
      chk(1, nav.length === ROOMS.length && ROOMS.every((q, i) => nav[i][0] === q.id && nav[i][1] === q.path), `${path}: the nav's links carry the rooms' paths`, nav.map((n) => n.slice(0, 2).join(' ')));
      chk(1, nav.filter((n) => n[2]).map((n) => n[0]).join() === r.id, `${path}: only the open room is marked "here"`, nav.filter((n) => n[2]).map((n) => n[0]));
      chk(1, errs.length === e0, `${path}: no pageerror, console error, failed request or 4xx`, errs.slice(e0, e0 + 4));
      await p.close();
    }
    {
      const e0 = errs.length, p = await open(ctx, '/about/', 'about', errs, { pin: false }), seq = ['projects', 'experience', 'writing', 'comms', 'lobby'], trail = ['about'];
      for (const id of seq) {
        if (phone) await p.evaluate((id) => window.__lobby.enter(id), id); else await p.click(`#hud nav a[data-room="${id}"]`);
        const ok = await inRoom(p, id); const s = await snap_(p); trail.push(id);
        chk(1, ok && s.path === content.rooms[id].path, `${phone ? 'entering' : 'clicking'} ${id.toUpperCase()} ${phone ? '' : 'in the nav '}opens it at ${content.rooms[id].path}`, ok ? s.path : `room is ${s.room}`);
      }
      for (let k = trail.length - 2; k >= 0; k--) {
        await p.goBack(); const ok = await inRoom(p, trail[k]); await p.waitForTimeout(400); const s = await snap_(p);
        chk(1, ok && s.path === content.rooms[trail[k]].path && s.title === content.rooms[trail[k]].title, `Back: ${trail[k]}, with its address and title`, ok ? `${s.path} "${s.title}"` : `room is ${s.room}, at ${s.path}`);
      }
      for (let k = 1; k < trail.length; k++) {
        await p.goForward(); const ok = await inRoom(p, trail[k]); await p.waitForTimeout(400); const s = await snap_(p);
        chk(1, ok && s.path === content.rooms[trail[k]].path && s.title === content.rooms[trail[k]].title, `Forward: ${trail[k]}, with its address and title`, ok ? `${s.path} "${s.title}"` : `room is ${s.room}, at ${s.path}`);
      }
      chk(1, errs.length === e0, 'no error while moving between the rooms', errs.slice(e0, e0 + 4));
      await p.close();
      const q = await open(ctx, '/portfolio/', 'projects', errs, { pin: false });
      if (phone) await q.evaluate(() => window.__lobby.enter('experience')); else await q.click('#hud nav a[data-room="experience"]'); await inRoom(q, 'experience'); await q.goBack(); const back = await inRoom(q, 'projects');
      chk(1, back, 'Back from another room leads to the room whose path was opened', back ? '' : (await snap_(q)).room);
      await q.close();
    }
  }

  const p = await open(ctx, '/portfolio/', 'projects', errs), src = await sources(p);
  const placards = src.filter((q) => q.kind === 'screen'), exhibits = src.filter((q) => q.kind === 'sphere');
  const named = content.rooms.projects.exhibits.map((slug) => projects.find((q) => q.slug === slug) ?? null);
  chk(2, placards.length === 0 && exhibits.length === named.length, `Fabrication's wall cards are not sources (0 of them offer anything to read); its ${named.length} exhibits do`, { placards: placards.length, exhibits: exhibits.length });
  chk(2, await p.evaluate(() => window.__lobby.picks.every((q) => q.mesh.userData?.screen === undefined)), 'no wall screen of Fabrication is a pick at all (not clickable, not on the tour)');
  chk(2, exhibits.every((q, i) => q.url === named[i]?.url), "each exhibit offers the project content.json's exhibits names for it", { exhibits: exhibits.map((q) => q.url), want: named.map((q) => q?.url) });
  const places = exhibits.map((q, i) => ({ ...q, what: `exhibit ${i + 1}`, project: named[i] }));
  for (const [n, pl] of places.entries()) {
    const pr = pl.project; if (!pr) continue;
    await focus(p, pl.i);
    await expectReadAction(p, phone);
    const s0 = await snap_(p);
    chk(2, s0.enter && s0.bar, `${pl.what} (${pr.slug}): focusing it shows Read project in the bar`, { enter: s0.enter, bar: s0.bar });
    if (n === 4) await shot(p, 'exhibit');
    const read = await readNow(p, phone, 'button');
    chk(2, read.ok && read.pressed === true, `${pl.what}: the Read project button opens the article`, read.pressed);
    if (!read.ok) { await shot(p, `fail-${n}`); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); continue; }
    await p.waitForTimeout(700); const s = await snap_(p);
    if (n === 0 && read.t) console.log(`  READ to open: ${Date.now() - read.t} ms`);
    chk(2, s.url === pr.url && s.path === pr.url && s.title === pr.title && s.h1 === pr.title && s.shown === pr.slug, `${pl.what}: reader.url(), address, tab title, h1 and article all say ${pr.slug}`, { url: s.url, path: s.path + s.hash, title: s.title, h1: s.h1, shown: s.shown });
    for (const [ok, what, detail] of await frameChecks(p, W, H)) chk(2, ok, `${pl.what}: ${what}`, detail);
    if (n === 0 || n === 4) await shot(p, `open-${n}`);
    if (phone) await p.locator('.reader-close').tap(); else await p.keyboard.press('Escape');
    const closed = await until(p, () => window.__lobby.reader.state() === 'closed', null, 8000); await p.waitForTimeout(1800); const a = await snap_(p);
    await expectReadAction(p, phone);
    chk(2, closed && a.path === '/portfolio/' && a.title === content.rooms.projects.title, `${pl.what}: closing the reader restores /portfolio/ and the room title`, { closed, path: a.path + a.hash, title: a.title });
    chk(2, a.count === s0.count && a.enter, `${pl.what}: closing the reader returns to the same project in the tour`, { before: s0.count, after: a.count });
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  }

  {
    await p.evaluate(() => window.__lobby.setFocus(null)); await p.waitForTimeout(800);
    const cta = await p.evaluate(() => document.querySelector('.hero .cta')?.textContent ?? null);
    chk(3, cta === content.rooms.projects.cta.replace('{count}', projects.length), "the hero's button counts the projects", cta);
    chk(3, (await poke_(p, '.hero .cta')) === true && await until(p, () => window.__lobby.reader.state() === 'open', null, 60000), "the hero's button reads the list");
    await p.waitForTimeout(800); const s = await snap_(p);
    chk(3, s.url === '/portfolio/' && s.path === '/portfolio/' && s.shown === 'list' && s.h1 === 'Projects', 'the list is /portfolio/: reader.url(), address and h1 ("Projects")', { url: s.url, path: s.path, shown: s.shown, h1: s.h1 });
    await shot(p, 'list');
    for (const [ok, what, detail] of await frameChecks(p, W, H)) chk(3, ok, `list: ${what}`, detail);
    const links = await p.evaluate(() => [...document.querySelectorAll('#reader .post-list li > a')].map((a) => [a.getAttribute('href'), a.textContent.trim()]));
    chk(3, links.length === projects.length && projects.every((q) => links.some((l) => l[0] === q.url && l[1] === q.title)), 'every project of portfolio/index.json is listed, by its title', { listed: links.length, missing: projects.filter((q) => !links.some((l) => l[0] === q.url)).map((q) => q.slug) });
    chk(3, new Set(links.map((l) => l[0])).size === links.length, 'and each only once');
    await p.keyboard.press('Escape'); await until(p, () => window.__lobby.reader.state() === 'closed', null, 8000); await p.waitForTimeout(800);
    const s1 = await snap_(p);
    chk(3, s1.state === 'closed' && s1.path === '/portfolio/' && !s1.readerShown && !s1.enter && !s1.bar, 'Escape closes the list: the room alone, no bar, address /portfolio/', { state: s1.state, path: s1.path, bar: s1.bar, enter: s1.enter });

    const exhibited = new Set(named.filter(Boolean).map((q) => q.slug));
    for (const pr of projects) {
      await p.evaluate(() => { const l = window.__lobby; if (l.reader.state() !== 'closed') l.reader.close(); l.setFocus(null); }); await p.waitForTimeout(900);
      await poke_(p, '.hero .cta'); await until(p, () => window.__lobby.reader.state() === 'open' && window.__lobby.reader.url() === '/portfolio/', null, 30000); await p.waitForTimeout(900);
      const sel = `#reader .post-list li > a[href="${pr.url}"]`;
      await p.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center' }), sel); await p.waitForTimeout(500);
      const res = await poke_(p, sel); const ok = res === true && await until(p, (u) => window.__lobby.reader.state() === 'open' && window.__lobby.reader.url() === u, pr.url, 30000);
      await p.waitForTimeout(900); const t = await snap_(p);
      chk(3, ok && t.path === pr.url && t.title === pr.title && t.h1 === pr.title && t.shown === pr.slug, `the list's link opens ${pr.slug} (${exhibited.has(pr.slug) ? 'exhibited' : 'no exhibit'})`, ok ? { path: t.path, title: t.title, h1: t.h1, shown: t.shown } : res === true ? { state: t.state, url: t.url } : res);
      if (pr.slug === 'homelab' || !exhibited.has(pr.slug)) for (const [fok, what, detail] of await frameChecks(p, W, H)) chk(3, fok, `${pr.slug}: ${what}`, detail);
    }
    await p.evaluate(() => { const l = window.__lobby; if (l.reader.state() !== 'closed') l.reader.close(); l.setFocus(null); }); await p.waitForTimeout(900);
    const exh = projects.find((q) => q.slug === 'homelab'), free = projects.find((q) => !exhibited.has(q.slug));
    chk(3, exhibited.has(exh.slug), 'Homelab has a physical exhibit as well as a link in the list');
    for (const pr of [exh, free]) {
      await poke_(p, '.hero .cta'); await until(p, () => window.__lobby.reader.state() === 'open' && window.__lobby.reader.url() === '/portfolio/', null, 30000); await p.waitForTimeout(900);
      const sel = `#reader .post-list li > a[href="${pr.url}"]`;
      const before = await p.evaluate((s) => {
        const pane = document.querySelector('.reader-scroll');
        document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' });
        return { top: pane.scrollTop, length: history.length };
      }, sel);
      chk(3, before.top > 0, `the list scrolls to ${pr.slug} before it opens`, before);
      await poke_(p, sel);
      const opened = await until(p, (u) => window.__lobby.reader.url() === u && window.__lobby.reader.state() === 'open', pr.url, 30000);
      chk(3, opened, `the link opens ${pr.slug} before Back`);
      const length = await p.evaluate(() => history.length);
      if (pr === exh) chk(3, length === before.length + 1, 'opening Homelab adds exactly one history entry', { before: before.length, length });
      for (const [what, go] of [['Back', () => p.goBack()], ['Forward', () => p.goForward()], ['Back again', () => p.goBack()]]) {
        const forward = what === 'Forward';
        const coherent = (s) => s.state === 'open' && s.readerShown && s.url === s.path && (forward
          ? s.path === pr.url && s.title === byUrl.get(pr.url).title && s.shown === pr.slug && s.h1 === pr.title
          : s.path === '/portfolio/' && s.shown === 'list' && s.h1 === 'Projects');
        await go(); let s; const t0 = Date.now(); let stable = 0;
        for (; Date.now() - t0 < 20000 && stable < 4; await sleep(300)) { s = await snap_(p); stable = coherent(s) ? stable + 1 : 0; }
        chk(3, stable === 4, `${what} returns to the open ${forward ? pr.slug : 'project list'}`, s);
        chk(3, await p.evaluate(() => history.length) === length, `${what} adds no history entries`);
        if (!forward) {
          chk(3, Math.abs(s.scrollTop - before.top) <= 2, `${what} restores the list scroll position`, { before: before.top, after: s.scrollTop });
          chk(3, await p.evaluate((q) => document.activeElement?.matches(q), sel), `${what} restores focus to the ${pr.slug} link`);
        }
        await shot(p, `back-${pr.slug}-${what.replace(/ /g, '-')}`);
      }
      if (phone) await p.locator('.reader-close').tap(); else await p.keyboard.press('Escape');
      chk(3, await until(p, () => window.__lobby.reader.state() === 'closed' && !document.querySelector('#reader.open') &&
        location.pathname === '/portfolio/' && document.activeElement?.matches('.hero .cta'), null, 8000), 'closing the restored list returns focus to the room button');
    }
  }
  chk(2, errs.length === 0, 'no pageerror, console error or failed request through the whole run', [...new Set(errs)].slice(0, 6));
  await p.close();

  {
    const kerrs = [], k = await open(ctx, '/portfolio/', 'projects', kerrs);
    if (P.reducedMotion) chk(10, await k.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), 'prefers-reduced-motion: reduce is in effect');
    await k.evaluate(() => document.activeElement?.blur());
    let reached = -1, seen = [];
    for (let n = 0; n < 30 && reached < 0; n++) {
      await k.keyboard.press('ArrowRight'); await k.waitForTimeout(P.reducedMotion ? 250 : 500); seen.push((await snap(k)).count);
      if (await k.evaluate(() => window.__station.focused.get()?.canRead)) reached = n;
    }
    chk(10, reached >= 0, 'the arrow keys reach a project with a Read button', reached >= 0 ? `after ${reached + 1} presses` : seen);
    const before = await snap(k), t0 = Date.now();
    chk(10, before.enter, 'the bar offers READ (#enter) there', before.enter);
    await k.keyboard.press('Enter');
    const opened = await until(k, () => window.__lobby.reader.state() === 'open', null, 60000);
    const s = await snap(k), want = byUrl.get(s.url);
    chk(10, opened && !!want, 'Enter reads what that pick offers: a project of the portfolio', { state: s.state, url: s.url });
    if (P.reducedMotion) chk(10, opened && Date.now() - t0 <= 2500, 'reduced motion: READ opens the article within about two seconds (no show)', `${Date.now() - t0} ms`);
    if (opened && want) {
      await k.waitForTimeout(900);
      chk(10, s.path === want.url && s.title === want.title && s.h1 === want.title, 'the address, tab title and h1 follow', { path: s.path, title: s.title, h1: s.h1 });
      const act = await k.evaluate(() => document.activeElement?.className || document.activeElement?.tagName);
      await k.keyboard.press('PageDown'); await k.waitForTimeout(600);
      const top = await k.evaluate(() => document.querySelector('.reader-scroll').scrollTop);
      chk(10, top > 50, 'PageDown scrolls the article (focus starts in it)', { focus: act, scrollTop: Math.round(top) });
      const rail = await k.evaluate(() => document.querySelectorAll('.reader-rail a').length);
      if (P.reducedMotion && rail > 2 && !phone) {
        await poke(k, `.reader-rail li:nth-child(${rail >> 1}) a`, false); await k.waitForTimeout(150);
        const a = await k.evaluate(() => document.querySelector('.reader-scroll').scrollTop); await k.waitForTimeout(1200);
        const z = await k.evaluate(() => document.querySelector('.reader-scroll').scrollTop);
        chk(10, a > 0 && Math.abs(a - z) < 2, 'a contents link jumps without smooth scrolling', `${Math.round(a)} at 150 ms, ${Math.round(z)} later`);
      }
      let n = 0, hit = false; for (; n < 250; n++) { await k.keyboard.press('Tab'); if (await k.evaluate(() => document.activeElement?.classList.contains('reader-close'))) { hit = true; break; } }
      chk(10, hit, 'Tab reaches the CLOSE button', hit ? `after ${n + 1} presses` : 'not within 250 presses');
      await k.keyboard.press('Escape'); const cl = await until(k, () => window.__lobby.reader.state() === 'closed', null, 8000); await k.waitForTimeout(1000);
      const a = await snap(k);
      chk(10, cl && a.path === '/portfolio/' && a.enter && a.count === before.count, 'Escape closes: the address /portfolio/, and the same pick offers READ again', { count: a.count, before: before.count, enter: a.enter });
      await k.evaluate(() => document.activeElement?.blur()); let m = 0, onEnter = false;
      for (; m < 60; m++) { await k.keyboard.press('Tab'); if (await k.evaluate(() => document.activeElement?.id === 'enter')) { onEnter = true; break; } }
      chk(10, onEnter, 'Tab reaches the READ button of the bar', onEnter ? `after ${m + 1} presses` : 'not within 60');
      if (onEnter) { await k.keyboard.press('Enter'); const again = await until(k, (u) => window.__lobby.reader.state() === 'open' && window.__lobby.reader.url() === u, s.url, 60000);
        chk(10, again, 'Enter on the focused READ button reads it again', await k.evaluate(() => [window.__lobby.reader.state(), window.__lobby.reader.url()])); }
      await shot(k, 'keys');
    }
    chk(10, kerrs.length === 0, 'no pageerror, console error or failed request', [...new Set(kerrs)].slice(0, 6));
    await k.close();
  }
  S.finish();
});

test('rooms.read: a click on each exhibit of Fabrication focuses it and offers READ', async ({ context, profile }) => {
  test.setTimeout(600_000);
  const S = checklist(profile.name), { chk, note } = S;
  const { projects, content } = await load();
  const P = profileOf(profile), phone = P.phone, errs = [];
  await context.addInitScript(spy);
  const p = await open(context, '/portfolio/', 'projects', errs), exhibits = (await sources(p)).filter((q) => q.kind === 'sphere');
  const named = content.rooms.projects.exhibits.map((slug) => projects.find((q) => q.slug === slug) ?? null);
  const places = exhibits.map((q, i) => ({ ...q, what: `exhibit ${i + 1}`, project: named[i] })).filter((pl) => pl.project), countOf = {};
  const EXPECT = { desktop: 5, reduced: 5, phone: 5 };
  chk(2, places.length === EXPECT[profile.name], `Fabrication has ${EXPECT[profile.name]} exhibits with a project`, places.length);
  for (const pl of places) {
    await focus(p, pl.i);
    await expectReadAction(p, phone);
    countOf[pl.i] = (await snap(p)).count;
    chk(2, !!countOf[pl.i], `focusing ${pl.what} sets the count next to the Read button`, countOf[pl.i]);
  }
  const target = (i) => p.evaluate(([i, margin]) => {
    const THREE = window.__modules.THREE, l = window.__lobby, m = l.picks[i].mesh, cam = l.camera, W = innerWidth, H = innerHeight;
    cam.updateMatrixWorld(true); m.updateWorldMatrix(true, false); m.geometry.computeBoundingSphere();
    const b = m.geometry.boundingSphere, c = b.center.clone().applyMatrix4(m.matrixWorld), v = c.clone().project(cam);
    const side = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(b.radius * m.matrixWorld.getMaxScaleOnAxis());
    const x0 = (v.x * 0.5 + 0.5) * W, y0 = (-v.y * 0.5 + 0.5) * H, r = Math.abs(c.clone().add(side).project(cam).x - v.x) * 0.5 * W;
    const ray = new THREE.Raycaster(), live = l.picks.filter((q) => !q.live || q.live()).map((q) => q.mesh), top = (x, y) => document.elementFromPoint(x, y);
    const mine = (x, y) => { ray.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), cam); return ray.intersectObjects(live, false)[0]?.object === m; };
    const clear = (x, y) => [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4) * margin, Math.sin(k * Math.PI / 4) * margin])].every(([ox, oy]) => x + ox < 0 || y + oy < 0 || x + ox >= W || y + oy >= H || top(x + ox, y + oy)?.matches('canvas#scene'));
    let best = null, n = 0, sx = 0, sy = 0;
    for (let dy = -r; dy <= r; dy += 3) for (let dx = -r; dx <= r; dx += 3) {
      const x = x0 + dx, y = y0 + dy, d = Math.hypot(dx, dy);
      if (d > r || x < 1 || y < 1 || x > W - 1 || y > H - 1 || !mine(x, y)) continue;
      n++; sx += x; sy += y;
      if ((!best || d < best.d) && clear(x, y)) best = { x, y, d };
    }
    const over = top(x0, y0), name = (el) => el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') : null;
    return { x: x0, y: y0, best: best && { x: best.x, y: best.y }, drawn: n ? { x: sx / n, y: sy / n, n } : null, over: name(over) };
  }, [i, phone ? 24 : 0]);
  const wide = async () => { await p.evaluate(() => window.__lobby.setFocus(null)); return until(p, () => { const s = window.__station; return s.wideAtRest.get() && !s.gliding.get() && !s.focused.get(); }, null, 60000); };
  const aim = async (i) => {
    let t = await target(i), settled = phone;
    for (let n = 0; !settled && t.best && n < 10; n++) {
      await p.mouse.move(t.best.x, t.best.y); await p.waitForTimeout(500);
      const was = t.best; t = await target(i); settled = !!t.best && Math.hypot(t.best.x - was.x, t.best.y - was.y) <= 2;
    }
    return { ...t, settled };
  };
  const tap = async (pl, x, y, how) => {
    await tapAt(p, x, y, phone);
    await until(p, (want) => document.querySelector('#count')?.textContent === want && !window.__station.gliding.get(), countOf[pl.i], 20000); const s = await snap(p);
    const over = await p.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') : null; }, [x, y]);
    chk(2, s.count === countOf[pl.i] && s.enter, `a ${phone ? 'tap' : 'click'} on ${how} of ${pl.what} at ${Math.round(x)},${Math.round(y)} focuses it and offers READ`, { count: s.count, want: countOf[pl.i], enter: s.enter, state: s.state, over });
    chk(2, await wide(), `after ${pl.what} the camera comes back to rest in the wide view`);
  };
  const views = phone ? [[P.viewport.width, P.viewport.height], [P.viewport.height, P.viewport.width]] : [[P.viewport.width, P.viewport.height]];
  for (const [W, H] of views) {
    if (W !== P.viewport.width) { await p.setViewportSize({ width: W, height: H }); await p.reload(); chk(2, await inRoom(p, 'projects'), `at ${W}x${H} the room loads again`); }
    chk(2, await wide(), `at ${W}x${H} with no focus the camera comes to rest in the wide view`);
    await setLabels(p, false);
    let clicked = 0;
    for (const pl of places) {
      if (!countOf[pl.i]) continue;
      const t = await aim(pl.i);
      chk(2, t.settled, `at ${W}x${H} the steering of the camera settles with the pointer on ${pl.what}`);
      if (!t.best) { note(`at ${W}x${H} no point of ${pl.what} is clear for a ${phone ? 'tap' : 'click'} (its centre ${Math.round(t.x)},${Math.round(t.y)} is under ${t.over})`); continue; }
      clicked++;
      await tap(pl, t.best.x, t.best.y, 'the clear point nearest the centre');
      if (phone && t.drawn) await tap(pl, t.drawn.x, t.drawn.y, 'the centre of what is drawn');
    }
    chk(2, clicked === EXPECT[profile.name], `at ${W}x${H} ${EXPECT[profile.name]} exhibits are clicked, none skipped`, clicked);
  }
  chk(2, errs.length === 0, 'no pageerror, console error or failed request', [...new Set(errs)].slice(0, 6));
  await p.close();
  S.finish();
});
