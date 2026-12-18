// End-to-end spec of Contact: the words of the field, its three links, the targets, the keyboard, the new tabs and the contrast
import { live } from '../suite.mjs';
import { beacon } from '../fixtures/events.ts';
import { viewPath } from '../helpers/browser.ts';
import type { BrowserContext, Page } from '@playwright/test';
import { attachErrorCollector, expect, measured as test } from '../fixtures/site.ts';

const spy = () => {
  const P = CanvasRenderingContext2D.prototype, ft = P.fillText, fr = P.fillRect, cr = P.clearRect;
  const box = (c: HTMLCanvasElement) => c as unknown as { __t?: unknown[] };
  const reset = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => { if (x === 0 && y === 0 && w >= c.canvas.width && h >= c.canvas.height) box(c.canvas as HTMLCanvasElement).__t = []; };
  P.fillText = function (s: string, x: number, y: number, ...r: number[]) {
    (box(this.canvas as HTMLCanvasElement).__t ??= []).push([String(s), x, y, this.font, this.measureText(String(s)).width, this.textAlign, String(this.fillStyle)]);
    return ft.call(this, s, x, y, ...r);
  };
  P.fillRect = function (x: number, y: number, w: number, h: number) { reset(this, x, y, w, h); return fr.call(this, x, y, w, h); };
  P.clearRect = function (x: number, y: number, w: number, h: number) { reset(this, x, y, w, h); return cr.call(this, x, y, w, h); };
};

const check = (ok: unknown, what: string, detail?: unknown) => expect.soft(!!ok, detail === undefined ? what : `${what}: ${JSON.stringify(detail)}`).toBe(true);

const frames = (p: Page, n = 3) => p.evaluate((k) => new Promise<void>((done) => { let i = 0; const f = () => (++i >= k ? done() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

async function settled(p: Page, tries = 200) {
  const eye = () => p.evaluate(() => { const c = (window as any).__lobby.camera; return [...c.position.toArray(), ...c.quaternion.toArray()] as number[]; });
  let a = await eye();
  for (let i = 0, calm = 0; i < tries && calm < 4; i++) {
    await p.waitForTimeout(350);
    const c = await eye();
    calm = Math.hypot(...a.map((v, k) => v - c[k])) < 2e-3 ? calm + 1 : 0;
    a = c;
  }
}

async function openPage(ctx: BrowserContext, errs: string[], query = '') {
  const p = await ctx.newPage();
  attachErrorCollector(p, errs);
  await p.goto(viewPath(`/contact/?shot=hero${query ? '&' + query : ''}`));
  await p.waitForFunction(() => (window as any).__lobby?.mode().room === 'comms' && !!document.querySelector('#loader.done'), undefined, { timeout: 400_000, polling: 250 });
  await p.waitForFunction(() => getComputedStyle(document.querySelector('#hud')!).opacity === '1', undefined, { timeout: 120_000, polling: 250 });
  await p.waitForFunction(() => !!document.querySelector('section#comms'), undefined, { timeout: 30_000, polling: 100 });
  return p;
}

interface FieldText { text: string; full: string; size: number; px: number; rect: [number, number, number, number] }

const fieldTexts = (p: Page): Promise<FieldText[]> => p.evaluate(() => {
  const THREE = window.__modules?.THREE ?? window.__qaGeometry, l = (window as any).__lobby, hit = l.picks.find((q: any) => q.cta).mesh;
  const panel = hit.parent.children.find((m: any) => m.material?.uniforms?.tMap), cv = panel.material.uniforms.tMap.value.image;
  l.camera.updateMatrixWorld(true); hit.updateWorldMatrix(true, false);
  const g = hit.geometry.parameters;
  const at = (x: number, y: number) => { const v = new THREE.Vector3((x / cv.width - 0.5) * g.width, (0.5 - y / cv.height) * g.height, 0).applyMatrix4(hit.matrixWorld).project(l.camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]; };
  return (cv.__t ?? []).filter((t: any) => t[0].trim()).map(([s, x, y, font, w, align]: any) => {
    const size = parseFloat(font.match(/([\d.]+)px/)[1]), x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const a = at(x0, y - size * 0.74), c = at(x0 + w, y + size * 0.22);
    return { text: s.slice(0, 40), full: s, size, px: +(c[1] - a[1]).toFixed(1), rect: [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])] };
  });
});

const wipeField = (p: Page) => p.evaluate(() => {
  const l = (window as any).__lobby, hit = l.picks.find((q: any) => q.cta).mesh, tex = hit.parent.children.find((m: any) => m.material?.uniforms?.tMap).material.uniforms.tMap.value, cv = tex.image;
  const c = cv.getContext('2d'), keep = cv.__t;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.restore(); cv.__t = keep; tex.needsUpdate = true;
});

const hudWords = (p: Page) => p.evaluate(() => {
  const out: { text: string; rect: number[]; color: number[]; alpha: number }[] = [];
  for (const hud of document.querySelectorAll('#hud, #inspectbar:not([hidden])')) {
    const walk = document.createTreeWalker(hud, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent!.trim()) continue;
      const el = n.parentElement!, cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let alpha = 1;
      for (let e: HTMLElement | null = el; e; e = e.parentElement) alpha *= +getComputedStyle(e).opacity;
      const r = document.createRange(); r.selectNodeContents(n);
      const col = cs.color.match(/[\d.]+/g)!.map(Number);
      if (col.length > 3) alpha *= col[3];
      for (const q of r.getClientRects()) if (q.width > 2 && q.height > 2) out.push({ text: n.textContent!.trim().slice(0, 40), rect: [q.left, q.top, q.width, q.height], color: col.slice(0, 3), alpha });
    }
  }
  return out;
});

const hideWords = (p: Page, on: boolean | 'all') => p.evaluate((how) => {
  let s = document.querySelector('#tmp-hide');
  if (!s) { s = document.createElement('style'); s.id = 'tmp-hide'; document.head.append(s); }
  s.textContent = how === 'all' ? '#hud, #inspectbar, #lock { display: none !important; }'
    : how ? '#hud, #hud *, #inspectbar, #inspectbar * { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }' : '';
}, on);

async function sky(p: Page, deg: number, period = 120) {
  await p.evaluate(({ d, t }) => { (window.__modules?.kit.uTime ?? window.__qaClock()).value = d / 360 * t + t * 5; }, { d: deg, t: period });
  await frames(p, 4);
}

interface Job { kind: 'dom' | 'light'; text: string; rect: number[]; color?: number[]; alpha?: number }
interface Measured extends Job { off?: boolean; worst?: number; core?: number; bg?: number }

async function contrastReader(ctx: BrowserContext) {
  const p = await ctx.newPage();
  await p.goto('about:blank');
  return (a: string | null, b: string, jobs: Job[]): Promise<Measured[]> => p.evaluate(async ({ A64, B64, list }) => {
    const img = async (s: string) => { const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), c = cv.getContext('2d')!; c.drawImage(bmp, 0, 0); return c.getImageData(0, 0, bmp.width, bmp.height); };
    const A = A64 ? await img(A64) : null, B = await img(B64), W = B.width, H = B.height;
    const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (r: number, g: number, bl: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
    const at = (I: ImageData, x: number, y: number) => { const i = (y * W + x) * 4; return [I.data[i], I.data[i + 1], I.data[i + 2]] as [number, number, number]; }, cr = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    const pct = (arr: number[], q: number) => { const s = [...arr].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };
    return list.map((j) => {
      const [x, y, w, h] = j.rect, x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y)), x1 = Math.min(W, Math.ceil(x + w)), y1 = Math.min(H, Math.ceil(y + h));
      if (x1 <= x0 || y1 <= y0) return { ...j, off: true };
      if (j.kind === 'dom') {
        const ratios: number[] = [], k = j.alpha!, col = j.color!;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const [r, g, bl] = at(B, xx, yy); ratios.push(cr(L(k * col[0] + (1 - k) * r, k * col[1] + (1 - k) * g, k * col[2] + (1 - k) * bl), L(r, g, bl))); }
        return { ...j, worst: pct(ratios, 0.01) };
      }
      const d: number[] = [], la: number[] = [], lb: number[] = [];
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const aa = L(...at(A!, xx, yy)), bb = L(...at(B, xx, yy)); la.push(aa); lb.push(bb); d.push(Math.abs(aa - bb)); }
      const top = pct(d, 0.999), core = la.filter((_, i) => d[i] >= top * 0.7);
      return { ...j, worst: cr(pct(core, 0.5), pct(lb, 0.99)), core: pct(core, 0.5), bg: pct(lb, 0.99) };
    });
  }, { A64: a, B64: b, list: jobs });
}

test.describe('Contact', () => {
  test('the field says who it is for and offers three links that open in new tabs, by pointer, finger and keyboard', async ({ context, siteData, profile }) => {
    test.setTimeout(600_000);
    const { profile: owner, content } = siteData, C = (content.rooms as any).comms.comms, phone = profile.phone, W = profile.width, H = profile.height;
    const errs: string[] = [], external: string[] = [], requests: string[] = [], popups: Page[] = [];
    await context.addInitScript(spy);
    const origin = new URL(test.info().project.use.baseURL!).origin;
    await context.route((u) => u.origin !== origin && !beacon(u), (r) => { external.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>elsewhere</title>' }); });
    context.on('request', (q) => requests.push(q.url()));
    context.on('page', (q) => popups.push(q));
    const p = await openPage(context, errs);
    popups.length = 0;
    const navs: string[] = [];
    p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs.push(f.url()); });
    const press = (sel: string) => (phone ? p.tap(sel, { timeout: 20_000 }) : p.click(sel, { timeout: 20_000 }));
    const drawn = async () => (await fieldTexts(p)).map((t) => t.full);
    const has = (list: string[], w: string) => list.some((t) => t.toUpperCase().includes(w.toUpperCase()));
    const active = () => p.evaluate(() => { const e = document.activeElement as HTMLAnchorElement | null; return e ? `${e.tagName.toLowerCase()}${e.getAttribute('href') && e.target ? `:${e.textContent}` : ''}${e.className ? '.' + e.className : ''}` : null; });
    const fieldLive = () => p.waitForFunction(() => { const c = document.querySelector<HTMLElement>('#comms'); return !!c && !c.inert && c.style.pointerEvents !== 'none'; }, undefined, { timeout: 60_000, polling: 150 }).then(() => true, () => false);
    const links0 = (owner.contact as any).links ?? owner.links;
    const want: [string, string][] = [...links0.map((l: any) => [l.label, l.url]), ...(owner.resume ? [[C.resume, new URL(owner.resume, origin).href]] : [])];

    const pick = await p.evaluate(() => { const q = (window as any).__lobby.picks.find((x: any) => x.cta); return [q.name, q.verb, q.steady]; });
    check(pick[0] === 'CONTACT' && pick[1] === content.display.open && pick[2] === true, 'the display calls the field CONTACT, its verb is OPEN, and it holds the view still', pick);
    const cta = await p.evaluate(() => document.querySelector('.hero .cta')?.textContent);
    check(cta === (content.rooms as any).comms.cta, 'the button under the headline says the words of the room', cta);
    const marker = p.locator('.picks .pick[data-pin="name"] .signal[data-kind="contact"]');
    await expect(marker.locator('.point-name')).toBeVisible({ timeout: 20_000 });
    expect(await fieldTexts(p)).toEqual([]);
    const parts = await marker.locator('.leader, .reticle, .point-name').evaluateAll(nodes => nodes.map(node => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      return { name: node.className, left, right, top, bottom };
    }));
    expect(parts).toHaveLength(3);
    check(await p.evaluate(() => document.querySelector<HTMLElement>('#comms')!.inert), 'nothing of the field takes the keyboard while it is in standby');
    check(await p.evaluate(() => document.querySelector<HTMLElement>('#comms')!.dataset.mode === 'links'), 'section#comms has data-mode="links"');
    check(await p.evaluate(() => document.querySelector('#comms')!.getAttribute('aria-label')) === C.title, 'section#comms has the title of the field as its name');

    const contactButton = '.picks [data-pick]:has([data-kind=contact])';
    await expect(p.locator('.hero .cta')).toBeHidden();
    if (!phone) { await p.focus(contactButton); await p.keyboard.press('Enter'); } else await press(contactButton + ' .point-name');
    await p.waitForTimeout(1500); await settled(p);
    check(await fieldLive(), 'the field opens and its links go live');
    await p.waitForTimeout(1200); await frames(p, 4);
    const first = await active(), firstVisible = await p.evaluate(() => !!document.activeElement?.matches(':focus-visible')), texts = await drawn(), all = texts.join(' | ');
    check(!/REPLY TO|OUTBOUND|SIGNAL|Mind|shoulder|CLICK|TAP /i.test(all), 'no "reply to", no commentary, no instructions on the field', all.slice(0, 400));
    check(!has(texts, 'Credly') && !has(texts, 'SEND') && (await p.locator('#comms textarea, #comms input, #comms button').count()) === 0, 'links only: no Credly, no message box, no SEND, nothing to type in');
    check(want.length === 3 && want[0][0] === 'LinkedIn' && want[1][0] === 'GitHub' && want[2][0] === C.resume, 'Contact offers three links in order: LinkedIn, GitHub, the résumé', want.map((w) => w[0]));
    check(want.every(([label]) => texts.includes(label)), 'each link is a button with its whole name on it', { want: want.map((w) => w[0]), drawn: texts });
    check(C.writeNote && has(texts, C.writeNote), 'LinkedIn is marked as the way to write to the owner', texts);
    check(has(texts, owner.contact.intro.slice(0, 20)) && owner.availability!.seeking.every((s) => has(texts, s)), "it says who this is for in the owner's words", texts);
    const T = await fieldTexts(p), hitsT: string[][] = [];
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const [a, c] = [T[i].rect, T[j].rect]; if (a[0] < c[0] + c[2] - 1 && c[0] < a[0] + a[2] - 1 && a[1] < c[1] + c[3] - 1 && c[1] < a[1] + a[3] - 1) hitsT.push([T[i].text, T[j].text]); }
    check(hitsT.length === 0, 'no two pieces of writing on the field overlap', hitsT);
    const E = await p.evaluate(() => [...document.querySelectorAll('#comms a, #comms button, #comms textarea, #comms input')].map((e) => {
      const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { what: `${e.tagName.toLowerCase()}:${e.textContent || e.getAttribute('aria-label')}`, x: r.x, y: r.y, w: r.width, h: r.height, onTop: top === e, under: top ? `${top.tagName}#${top.id}` : null };
    }));
    const hitsE: string[][] = [];
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], c = E[j]; if (a.x < c.x + c.w - 1 && c.x < a.x + a.w - 1 && a.y < c.y + c.h - 1 && c.y < a.y + a.h - 1) hitsE.push([a.what, c.what]); }
    check(E.length === 3, 'the field has three links', E.map((e) => e.what));
    check(hitsE.length === 0, 'no two of its links overlap', hitsE);
    check(E.every((e) => e.x >= 0 && e.y >= 0 && e.x + e.w <= W && e.y + e.h <= H), 'every link lies inside the window', E.map((e) => [e.what, Math.round(e.x), Math.round(e.y)]));
    check(E.every((e) => e.onTop), 'each link is what a press at its middle reaches', E.filter((e) => !e.onTop).map((e) => [e.what, e.under]));
    const bar = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#inspectbar button, #named')].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    check(!E.some((e) => bar.some((c) => e.x < c.x + c.w && c.x < e.x + e.w && e.y < c.y + c.h && c.y < e.y + e.h)), "the bar's controls do not lie over a link");
    if (phone) check(E.every((e) => e.w >= 44 && e.h >= 44), 'on the phone every target is at least 44 by 44 CSS px', E.map((e) => [e.what.slice(0, 20), Math.round(e.w), Math.round(e.h)]));

    const links = await p.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('#comms a[target]')].map((a) => [a.textContent, a.href, a.target, a.rel, a.getAttribute('aria-label'), a.getAttribute('aria-description')]));
    check(links.length === want.length && links.every((l, i) => l[0] === want[i][0] && l[1] === new URL(want[i][1], origin).href && l[2] === '_blank' && l[3]!.includes('noopener') && l[4] === `${want[i][0]}, opens in a new tab`),
      'one real link per way, in order, target _blank, rel noopener, named "<name>, opens in a new tab"', links);
    check(links[0]?.[5] === C.writeNote && links.slice(1).every((l) => l[5] === null), 'only LinkedIn has the description that says to write there', links.map((l) => l[5]));
    for (const [i, [label, href]] of links.entries()) {
      const n0 = popups.length, r0 = requests.length;
      await press(`#comms a[target] >> nth=${i}`);
      for (let k = 0; k < 40 && popups.length === n0; k++) await p.waitForTimeout(100);
      const q = popups[n0];
      if (q) await q.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
      const asked = requests.slice(r0).some((u) => u === href), at = q ? q.url() : null;
      check(!!q && (at === href || asked), `a ${phone ? 'tap' : 'click'} on ${label} opens ${href} in a new tab`, { popup: at, asked });
      if (q) await q.close().catch(() => {});
    }
    check(navs.length === 0 && (await p.evaluate(() => location.pathname)) === '/contact/', 'the station itself went nowhere', navs);

    if (!phone) {
      check(first === `a:${want[0][0]}`, 'opened by keyboard, the first link has the keyboard', first);
      check(firstVisible, 'and it shows (:focus-visible)');
      await p.focus('#comms a[target] >> nth=0');
      const order = [await active()];
      for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); const a = await active(); if (!(await p.evaluate(() => document.querySelector('#comms')!.contains(document.activeElement)))) break; order.push(a); }
      const expected = want.map((w) => `a:${w[0]}`);
      check(JSON.stringify(order) === JSON.stringify(expected), 'Tab goes through the three links, in the order they are read', { order, expected });
      await p.focus('#comms a[target] >> nth=1');
      const n0 = popups.length;
      await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
      const vis = await p.evaluate(() => document.activeElement!.matches(':focus-visible'));
      await p.keyboard.press('Enter');
      for (let k = 0; k < 40 && popups.length === n0; k++) await p.waitForTimeout(100);
      check(vis && (popups[n0]?.url() === links[1][1] || requests.includes(links[1][1]!)), `Enter on the focused link (${links[1][0]}) opens it in a new tab`, { vis, popup: popups[n0]?.url() });
      await popups[n0]?.close().catch(() => {});
    }

    await expect(p.locator('#inspectbar')).toBeHidden();
    const close = p.getByRole('button', { name: 'Close contact' });
    await expect(close).toBeVisible();
    if (phone) await close.tap(); else await p.keyboard.press('Escape');
    await p.waitForTimeout(1500);
    check(await p.evaluate(() => document.querySelector<HTMLElement>('#comms')!.inert), 'leaving puts the links out of reach again');
    if (!phone) check(await p.locator(contactButton).evaluate((el) => el === document.activeElement), 'the keyboard returns to the contact marker', await active());
    check(errs.length === 0, 'no page error, console error or failed request', [...new Set(errs)].slice(0, 6));
    check(external.every((u) => want.some(([, h]) => u.startsWith(h))), 'the only requests to other sites were the links pressed', [...new Set(external)]);
  });
});

const MODES: { name: string; query: string; tier: number; scale: number; fx: 'full' | 'cheap' | 'off' }[] = [
  { name: 'tier 0, scale 1, fx full', query: 'tier=0&scale=1&fx=all', tier: 0, scale: 1, fx: 'full' },
  { name: 'tier 0, scale 0.85, fx full', query: 'tier=0&scale=0.85&fx=all', tier: 0, scale: 0.85, fx: 'full' },
  { name: 'tier 0, scale 0.5, fx full', query: 'tier=0&scale=0.5&fx=all', tier: 0, scale: 0.5, fx: 'full' },
  ...[1, 0.75, 0.6, 0.5].flatMap((s) => [
    { name: `tier 1, scale ${s}, fx cheap`, query: `tier=1&scale=${s}&fx=all`, tier: 1, scale: s, fx: 'cheap' as const },
    { name: `tier 1, scale ${s}, fx off`, query: `tier=1&scale=${s}`, tier: 1, scale: s, fx: 'off' as const },
  ]),
];

async function openAt(ctx: BrowserContext, errs: string[], m: (typeof MODES)[number]) {
  let p = await openPage(ctx, errs, m.query);
  if (live) {
    await p.evaluate(({ tier, scale, fx }) => {
      const gov = window.__lobby.gov;
      const update = gov.update;
      gov.update = () => {
        Object.assign(gov, { tier, scale, fx: fx !== 'off', scalePinned: true, tierPinned: true, fxPinned: true, update });
        return true;
      };
    }, m);
    await p.waitForFunction(({ tier, scale, fx }) => {
      const mode = window.__lobby.mode();
      return window.__lobby.gov.allPinned && mode.tier === tier && mode.scale === scale && mode.fx === fx;
    }, m);
    await frames(p, 6);
    return p;
  }
  if (m.fx === 'off') {
    await p.evaluate((s) => {
      const now = Date.now(), bake = (window as any).__lobby.scene?.userData.stream?.bake?.();
      localStorage.setItem('arcadia:gov:v1:comms', JSON.stringify({ v: 1, tier: 1, scale: s, held: true, at: now, ...(bake !== undefined && { bake }), fx: false, fxAt: now, fxHeld: true }));
    }, m.scale);
    await p.close();
    p = await openPage(ctx, errs, m.query);
  }
  return p;
}

for (const m of MODES) {
  test(`the page's words and the field's words keep their contrast over the bright room at ${m.name}`, async ({ context, profile }) => {
    const phone = profile.phone && m.tier === 1 && m.scale === 0.5 && m.fx === 'cheap';
    test.skip(profile.name !== 'desktop' && !phone, 'the full matrix runs on desktop and the half-resolution case also runs on a phone');
    test.setTimeout(600_000);
    const errs: string[] = [];
    await context.addInitScript(spy);
    const p = await openAt(context, errs, m), measure = await contrastReader(context), ANG = [0, 120, 240], MIN = 4.5;
    const mode = await p.evaluate(() => (window as any).__lobby.mode());
    check(mode.tier === m.tier && Math.abs(mode.scale - m.scale) < 1e-3 && (mode.fx === m.fx || (!mode.hdr && m.fx !== 'off')), `the station runs at ${m.name}`, mode);
    const b64 = (buf: Buffer) => buf.toString('base64');
    const screenshot = () => p.screenshot({ scale: 'css' });
    const worst = (rows: Measured[]) => rows.filter((r) => !r.off && Number.isFinite(r.worst)).sort((x, y) => x.worst! - y.worst!)[0];
    const say = (what: string, rows: [number, Measured | undefined][]) => console.log(`contrast | ${m.name} | ${what} | ${rows.map(([a, w]) => `${a}: ${w?.worst?.toFixed(2)} ${w?.core === undefined ? '' : `(${w.core.toFixed(3)} on ${w.bg!.toFixed(3)}) `}${w?.text}`).join(' | ')}`);
    const low: [number, Measured | undefined][] = [];
    for (const a of ANG) {
      await sky(p, a); await hideWords(p, false);
      const words = await hudWords(p);
      await hideWords(p, true); await sky(p, a);
      const B = await screenshot();
      await hideWords(p, false);
      low.push([a, worst(await measure(null, b64(B), words.map((w) => ({ kind: 'dom' as const, ...w }))))]);
    }
    say('page', low);
    check(low.every(([, w]) => w && w.worst! >= MIN), `the page's words over the bright room: worst contrast at sky angles ${ANG} is at least ${MIN}:1`, low.map(([a, w]) => [a, w?.text, w?.worst?.toFixed(2)]));
    const fieldAt = async (state: 'standby' | 'open') => {
      const rows: [number, Measured | undefined][] = [];
      for (const a of ANG) {
        await hideWords(p, 'all'); await sky(p, a);
        await p.waitForFunction(() => (window as any).__lobby.scene?.userData.stream?.settled?.() !== false, null, { timeout: 120_000, polling: 100 });
        const texts = await fieldTexts(p), A = await screenshot();
        await wipeField(p); await sky(p, a);
        const B = await screenshot();
        await p.evaluate((st) => { const pk = (window as any).__lobby.picks.find((q: any) => q.cta); pk.onFocus(!st); pk.onFocus(st); }, state === 'open');
        if (state === 'open') await p.waitForTimeout(1100);
        await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
        await frames(p, 3);
        rows.push([a, worst(await measure(b64(A), b64(B), texts.map((t) => ({ kind: 'light' as const, text: t.text, rect: t.rect }))))]);
      }
      await hideWords(p, false);
      say(state, rows);
      return rows;
    };
    expect(await fieldTexts(p)).toEqual([]);
    await p.evaluate(() => { const l = (window as any).__lobby; l.setFocus(l.picks.find((q: any) => q.cta)); });
    await p.waitForTimeout(2500); await settled(p);
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    const rows = await fieldAt('open');
    check(rows.every(([, w]) => w && w.worst! >= MIN), `the field's words, open: worst contrast at least ${MIN}:1`, rows.map(([a, w]) => [a, w?.text, w?.worst?.toFixed(2)]));
    const after = await p.evaluate(() => (window as any).__lobby.mode());
    check(after.tier === mode.tier && after.scale === mode.scale && after.fx === mode.fx, 'the mode held while it was measured', { mode, after });
    check(errs.length === 0, 'no error', errs.slice(0, 3));
  });
}
