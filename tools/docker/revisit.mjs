// Measurement of room changes, first visit against revisit: time to the first frame, longest frame, steady frame, programs linked
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const base = ((process.argv[2] !== '-' && process.argv[2]) || process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/?$/, '/');
const RUNS = +(process.argv[3] || 3), NAMES = process.argv[4] === 'names', STEADY_AT = 3000, STEADY_FOR = 2000;
const QUERY = '?shot=hero&scale=1&tier=0';
const ROOMS = ['about', 'projects', 'experience', 'writing', 'comms'];
const args = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'];
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
function hooks(names) {
  const W = window; W.__links = 0; W.__frames = [];
  const link = WebGL2RenderingContext.prototype.linkProgram;
  W.__linked = [];
  WebGL2RenderingContext.prototype.linkProgram = function (p) {
    W.__links++;
    if (!names) return link.call(this, p);
    const fs = this.getAttachedShaders(p)?.find((s) => this.getShaderParameter(s, this.SHADER_TYPE) === this.FRAGMENT_SHADER);
    W.__linked.push([performance.now(), (fs ? this.getShaderSource(fs) ?? '' : '').replace(/\s+/g, ' ').slice(-140)]);
    if (W.__linked.length > 2000) W.__linked.splice(0, 1000);
    return link.call(this, p);
  };
  const tick = () => {
    const L = W.__lobby;
    W.__frames.push([performance.now(), L?.mode?.().room ?? null, L?.renderer?.info.render.frame ?? 0, W.__links, L?.renderer?.info.programs?.length ?? 0]);
    if (W.__frames.length > 20000) W.__frames.splice(0, 10000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
async function visit(p, id, kind) {
  const t0 = await p.evaluate((r) => { const t = performance.now(); window.__lobby.enter(r); return t; }, id);
  await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 0 && document.querySelector('#loader.done'), id, { timeout: 150000, polling: 100 });
  const tEnd = await p.evaluate(() => performance.now());
  await p.waitForTimeout(Math.max(0, STEADY_AT + STEADY_FOR + 300));
  const f = await p.evaluate((t) => window.__frames.filter((x) => x[0] >= t - 50), t0);
  const before = f.find((x) => x[0] >= t0) ?? f[0];
  let first = -1;
  for (let i = 1; i < f.length; i++) if (f[i][1] === id && f[i][2] > f[i - 1][2] && f[i - 1][1] === id) { first = i - 1; break; }
  if (first < 0) for (let i = 1; i < f.length; i++) if (f[i][1] === id && f[i][2] > f[i - 1][2]) { first = i; break; }
  const tf = f[first][0], gaps = (a, b) => { const g = []; for (let i = 1; i < f.length; i++) if (f[i - 1][0] >= a && f[i][0] <= b) g.push(f[i][0] - f[i - 1][0]); return g; };
  const one = gaps(tf, tf + 1000), at = one.indexOf(Math.max(...one)), steady = gaps(tf + STEADY_AT, tf + STEADY_AT + STEADY_FOR);
  const after1s = f.filter((x) => x[0] <= tf + 1000).pop(), last = f[f.length - 1];
  const r = { id, kind, toFirst: +(tf - t0).toFixed(1), longest1s: +Math.max(...one).toFixed(1), longestFrame: at + 1, steady: +median(steady).toFixed(1),
    linksToFirst: f[first][3] - before[3], links1s: after1s[3] - before[3], linksAll: last[3] - before[3],
    programsBefore: before[4], programsAfter: last[4], loaded: +(tEnd - t0).toFixed(0), mode: await p.evaluate(() => window.__lobby.mode()) };
  r.ratio = +(r.longest1s / r.steady).toFixed(2);
  if (NAMES && kind !== 'first') r.linked = await p.evaluate((t) => window.__linked.filter((x) => x[0] >= t).map((x) => x[1]), t0);
  console.log(JSON.stringify(r));
  return r;
}
async function page(b, path) {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { process.exitCode = 1; console.error('[pageerror]', e.message); });
  await p.addInitScript(hooks, NAMES);
  await p.goto(roomURL(base + path + QUERY));
  await p.waitForFunction(() => window.__lobby?.ready?.() >= 1 && document.querySelector('#loader.done'), null, { timeout: 150000 });
  await p.waitForTimeout(2000);
  return { ctx, p };
}
const all = [];
for (let run = 1; run <= RUNS; run++) {
  const b = await chromium.launch({ args });
  {
    const { ctx, p } = await page(b, 'about/');
    all.push({ run, ...(await visit(p, 'lobby', 'first')) });
    await ctx.close();
  }
  const { ctx, p } = await page(b, '');
  for (const id of ROOMS) all.push({ run, ...(await visit(p, id, 'first')) });
  for (let round = 1; round <= 2; round++) {
    all.push({ run, ...(await visit(p, 'lobby', 'revisit' + round)) });
    for (const id of ROOMS) all.push({ run, ...(await visit(p, id, 'revisit' + round)) });
  }
  all.push({ run, programsEnd: await p.evaluate(() => window.__lobby.renderer.info.programs.length) });
  await ctx.close(); await b.close();
}
const rows = [];
for (const id of ['lobby', ...ROOMS]) for (const kind of ['first', 'revisit1', 'revisit2']) {
  const xs = all.filter((x) => x.id === id && x.kind === kind);
  const m = (k) => median(xs.map((x) => x[k]));
  rows.push({ id, kind, toFirst: m('toFirst'), longest1s: m('longest1s'), steady: m('steady'), ratio: +(m('longest1s') / m('steady')).toFixed(2), links1s: m('links1s'), linksAll: m('linksAll'), programsBefore: m('programsBefore'), programsAfter: m('programsAfter'), runs: xs.map((x) => [x.toFirst, x.longest1s, x.steady, x.linksAll].join('/')).join(' ') });
}
console.log('revisit: room kind toFirst longest1s steady ratio links1s linksAll programs runs(toFirst/longest/steady/links)');
for (const r of rows) console.log('revisit:', r.id, r.kind, r.toFirst, r.longest1s, r.steady, r.ratio, r.links1s, r.linksAll, r.programsBefore + '->' + r.programsAfter, r.runs);
console.log('revisit: programs at the end of each run', all.filter((x) => x.programsEnd != null).map((x) => x.programsEnd).join(' '));
writeFileSync('/out/revisit.json', JSON.stringify({ all, rows }, null, 1) + '\n');
