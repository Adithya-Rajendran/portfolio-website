// Measurement of room arrivals: the longest frame after the cover lifts with its WebGL calls and browser tasks, the program links, and a wait in the lobby
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const base = ((process.argv[2] !== '-' && process.argv[2]) || process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/?$/, '/');
const RUNS = +(process.argv[3] || 3), TRACE = process.argv[4] === 'trace', ONLY = (process.argv[5] || '').split(',').filter((x) => x && x !== '-'), IDLE = +(process.argv[6] || 0), ANGLE = (process.argv[7] !== '-' && process.argv[7]) || 'gl-egl', HIDE = +(process.argv[8] || 0), MID = +(process.argv[9] || 0);
const clones = {};
let phase = 'load';
const STEADY_AT = 3000, STEADY_FOR = 2000, QUERY = '?shot=hero&scale=1&tier=0&shadercheck=0';
const ROOMS = ['about', 'projects', 'experience', 'writing', 'comms'];
const args = ['--use-angle=' + ANGLE, '--enable-gpu', '--ignore-gpu-blocklist'];
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
function hooks() {
  const W = window, P = WebGL2RenderingContext.prototype;
  W.__frames = []; W.__calls = []; W.__gl = 0; W.__raf = 0;
  const big = new Set(['texImage2D', 'texImage3D', 'texSubImage2D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexImage3D', 'compressedTexSubImage2D', 'compressedTexSubImage3D', 'texStorage2D', 'texStorage3D', 'renderbufferStorage', 'renderbufferStorageMultisample', 'linkProgram', 'compileShader', 'generateMipmap', 'bufferData', 'readPixels', 'getProgramParameter', 'getShaderParameter', 'blitFramebuffer']);
  const bytes = (name, a) => {
    const last = a[a.length - 1];
    if (ArrayBuffer.isView(last)) return last.byteLength;
    if (name === 'bufferData' && ArrayBuffer.isView(a[1])) return a[1].byteLength;
    if (last && typeof last === 'object' && 'width' in last) return last.width * last.height * 4;
    if (name === 'texStorage2D') return a[3] * a[4] * 4;
    if (name === 'texStorage3D') return a[3] * a[4] * a[5] * 4;
    if (name === 'renderbufferStorage') return a[2] * a[3] * 4;
    if (name === 'renderbufferStorageMultisample') return a[1] * a[3] * a[4] * 4;
    return 0;
  };
  for (const name of Object.getOwnPropertyNames(P)) {
    const d = Object.getOwnPropertyDescriptor(P, name);
    if (!d || typeof d.value !== 'function' || name === 'constructor') continue;
    const f = d.value;
    P[name] = function (...a) {
      const t = performance.now(), r = f.apply(this, a), dt = performance.now() - t;
      W.__gl += dt;
      if (dt > 0.25 || big.has(name)) { W.__calls.push([t, name, dt, bytes(name, a), a[0] === this.TEXTURE_2D_ARRAY || a[0] === this.TEXTURE_3D ? 3 : 2]); if (W.__calls.length > 200000) W.__calls.splice(0, 100000); }
      return r;
    };
  }
  const raf = W.requestAnimationFrame.bind(W);
  W.requestAnimationFrame = (cb) => raf((ts) => { const t = performance.now(); try { cb(ts); } finally { W.__raf += performance.now() - t; } });
  const tick = () => {
    const L = W.__lobby;
    W.__frames.push([performance.now(), L?.mode?.().room ?? null, L?.renderer?.info.render.frame ?? 0, W.__gl, W.__raf, !!document.querySelector('#loader.done')]);
    if (W.__frames.length > 20000) W.__frames.splice(0, 10000);
    raf(tick);
  };
  raf(tick);
}
async function traced(p, cdp, fn) {
  if (!cdp) return [await fn(), null];
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel,gpu,disabled-by-default-gpu.service,v8.execute', transferMode: 'ReturnAsStream' });
  const r = await fn();
  const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
  await cdp.send('Tracing.end');
  const { stream } = await done;
  let text = '';
  for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 1 << 22 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
  await cdp.send('IO.close', { handle: stream });
  const j = JSON.parse(text);
  return [r, Array.isArray(j) ? j : j.traceEvents];
}
const GENERIC = /^(RunTask|ThreadControllerImpl::RunTask|Scheduler::RunTask|ThreadPool_RunTask|RunMicrotasks|HandlePostMessage|GPUTask|GpuChannel::ExecuteDeferredRequest|TaskGraphRunner::RunTask|SequenceManager.*|ThreadController.*)$/;
function inTrace(events, mark, a, b) {
  const stamp = events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === mark.label);
  if (!stamp) return null;
  const off = stamp.ts / 1000 - mark.at, threads = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(e.pid + ':' + e.tid, e.args.name);
  const by = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    const s = e.ts / 1000 - off, t = s + e.dur / 1000;
    if (t < a || s > b) continue;
    const th = threads.get(e.pid + ':' + e.tid) || '?';
    if (!/CrRendererMain|CrGpuMain|VizCompositor|DedicatedWorker/.test(th) || GENERIC.test(e.name)) continue;
    const name = e.name === 'FunctionCall' ? 'FunctionCall ' + (e.args?.data?.functionName || '') + ' ' + String(e.args?.data?.url || '').split('/').pop() + ':' + (e.args?.data?.lineNumber ?? '') : e.name;
    const k = th.replace(/\d+$/, '') + ' | ' + name, ms = Math.min(t, b) - Math.max(s, a);
    by.set(k, (by.get(k) || 0) + ms);
  }
  return [...by].sort((x, y) => y[1] - x[1]).slice(0, 18).map(([k, ms]) => k + ' ' + ms.toFixed(1));
}
async function visit(p, cdp, id, kind) {
  const label = 'arrival:' + id + ':' + kind;
  const [r, events] = await traced(p, cdp, async () => {
    const t0 = await p.evaluate(([r, label]) => { const t = performance.now(); window.__had = new Set(window.__lobby.renderer.info.programs); console.timeStamp(label); window.__mark = t; window.__lobby.enter(r); return t; }, [id, label]);
    await p.waitForFunction((r) => window.__lobby?.mode().room === r && window.__lobby.ready() >= 0 && document.querySelector('#loader.done'), id, { timeout: 150000, polling: 100 });
    await p.waitForTimeout(STEADY_AT + STEADY_FOR + 300);
    return p.evaluate((t) => {
      const R = window.__lobby.renderer, gl = R.getContext(), tail = (s) => [...new Set((s || '').match(/#define [A-Z_0-9]+/g) || [])].map((d) => d.slice(8)).filter((d) => !/^(SHADER_|HIGH_|GAMMA|PI|RECIPROCAL|EPSILON|LOG2|saturate|whiteComplement|STANDARD|PHYSICAL)/.test(d)).join(',');
      const fresh = R.info.programs.filter((x) => !window.__had.has(x)).map((x) => x.name + ' ' + tail(gl.getShaderSource(x.fragmentShader)) + ' ' + (gl.getShaderSource(x.fragmentShader) || '').replace(/\s+/g, ' ').slice(-60));
      return { t0: t, f: window.__frames.filter((x) => x[0] >= t - 50), c: window.__calls.filter((x) => x[0] >= t - 50), fresh };
    }, t0);
  });
  const { t0, f, c, fresh } = r;
  let first = -1;
  for (let i = 1; i < f.length; i++) if (f[i][1] === id && f[i][5] && f[i][2] > f[i - 1][2]) { first = i; break; }
  const tf = f[first][0], ivals = [];
  for (let i = first + 1; i < f.length; i++) if (f[i - 1][0] < tf + 1000) ivals.push([f[i - 1][0], f[i][0], f[i][3] - f[i - 1][3], f[i][4] - f[i - 1][4], i - first]);
  const steady = [];
  for (let i = 1; i < f.length; i++) if (f[i - 1][0] >= tf + STEADY_AT && f[i][0] <= tf + STEADY_AT + STEADY_FOR) steady.push(f[i][0] - f[i - 1][0]);
  const worst = ivals.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m), ivals[0]);
  const [a, b] = worst, sum = new Map();
  for (const x of c) if (x[0] >= a && x[0] < b) { const k = x[1] + (x[4] === 3 ? '3' : ''); const s = sum.get(k) || [0, 0, 0]; s[0] += x[2]; s[1]++; s[2] += x[3]; sum.set(k, s); }
  const gl = [...sum].sort((x, y) => y[1][0] - x[1][0]).slice(0, 8).map(([k, s]) => k + ' ' + s[0].toFixed(1) + 'ms x' + s[1] + ' ' + Math.round(s[2] / 1024) + 'KB');
  const uploads = c.filter((x) => x[0] >= tf && x[0] <= tf + 1000 && /^(compressedT|texI|texSubI|texS)/.test(x[1]));
  const links = c.filter((x) => x[1] === 'linkProgram').length;
  const out = { id, kind, toFirst: +(tf - t0).toFixed(1), longest1s: +(b - a).toFixed(1), at: worst[4], steady: +median(steady).toFixed(1), glMs: +worst[2].toFixed(1), rafMs: +worst[3].toFixed(1), gl,
    links, fresh, uploads1s: uploads.length, uploadKB1s: Math.round(uploads.reduce((s, x) => s + x[3], 0) / 1024), uploadMs1s: +uploads.reduce((s, x) => s + x[2], 0).toFixed(1),
    top: ivals.map((x) => [x[4], +(x[1] - x[0]).toFixed(1)]).sort((x, y) => y[1] - x[1]).slice(0, 4) };
  out.ratio = +(out.longest1s / out.steady).toFixed(2);
  if (events) out.trace = inTrace(events, { label, at: t0 }, a, b);
  console.log(JSON.stringify(out));
  return out;
}
async function page(b, path) {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { process.exitCode = 1; console.error('[pageerror]', e.message); });
  p.on('console', (m) => { if (m.text().includes('cloneUniforms')) clones[phase] = (clones[phase] || 0) + 1; });
  await p.addInitScript(hooks);
  await p.goto(roomURL(base + path + QUERY));
  await p.waitForFunction(() => window.__lobby?.ready?.() >= 1 && document.querySelector('#loader.done'), null, { timeout: 150000 });
  await p.waitForTimeout(2000);
  return { ctx, p, cdp: TRACE ? await ctx.newCDPSession(p) : null };
}
const want = (id) => !ONLY.length || ONLY.includes(id);
async function lobby(p) {
  if (await p.evaluate(() => window.__lobby.mode().room) !== 'lobby') {
    await p.evaluate(() => window.__lobby.enter('lobby'));
    await p.waitForFunction(() => window.__lobby?.mode().room === 'lobby' && window.__lobby.ready() >= 0 && document.querySelector('#loader.done'), null, { timeout: 150000, polling: 100 });
  }
}
async function hide(p, ctx, id) {
  await lobby(p);
  const t0 = await p.evaluate(() => performance.now()), s = await ctx.newCDPSession(p), { windowId } = await s.send('Browser.getWindowForTarget');
  const look = (state) => s.send('Browser.setWindowBounds', { windowId, bounds: { windowState: state } }).catch(() => null);
  await look('minimized'); await p.waitForTimeout(300);
  let state = await p.evaluate(() => document.visibilityState);
  const fake = state === 'visible';
  const show = (on) => p.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => !on }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'visible' : 'hidden') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  phase = 'hidden';
  if (fake) { await show(false); state = 'emulated ' + (await p.evaluate(() => document.visibilityState)); }
  let mid = null;
  if (MID > 0 && MID < HIDE) {
    await p.waitForTimeout(MID * 1000);
    if (fake) await show(true); else await look('normal');
    const t1 = await p.evaluate(() => performance.now());
    await p.waitForTimeout(3000);
    mid = await p.evaluate((t1) => {
      const f = window.__frames.filter((x) => x[0] >= t1).map((x) => x[0]), d = [];
      for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]);
      const s = [...d].sort((a, b) => a - b), steady = s[s.length >> 1] || 0, warm = window.__lobby.scene?.userData.warm?.();
      return { links: window.__calls.filter((x) => x[0] >= t1 && x[1] === 'linkProgram').map((x) => +(x[0] - t1).toFixed(1)), longest: +(s[s.length - 1] || 0).toFixed(1), steady: +steady.toFixed(1), over: d.filter((x) => x > 1.5 * steady).length, waiting: warm?.waiting, programs: warm?.programs };
    }, t1);
    if (fake) await show(false); else await look('minimized');
    await p.waitForTimeout((HIDE - MID) * 1000);
  } else await p.waitForTimeout(HIDE * 1000);
  if (fake) await show(true); else await look('normal');
  await p.waitForTimeout(300);
  const shown = await p.evaluate(() => document.visibilityState);
  await s.detach();
  await p.waitForTimeout(1000);
  const r = await p.evaluate((t0) => ({ links: window.__calls.filter((x) => x[0] >= t0 && x[1] === 'linkProgram').length, warm: window.__lobby.scene?.userData.warm?.() ?? null }), t0);
  phase = 'visits';
  const out = { id, kind: 'hidden', state, shown, mid, links: r.links, warm: r.warm && { ...r.warm, each: r.warm.each.map(({ marks: _m, ...w }) => w) } };
  console.log(JSON.stringify(out));
  return out;
}
async function idle(p, id) {
  await lobby(p);
  const t0 = await p.evaluate(() => performance.now());
  await p.waitForTimeout(IDLE * 1000);
  const r = await p.evaluate((t0) => {
    const f = window.__frames.filter((x) => x[0] >= t0).map((x) => x[0]), d = [], slow = [];
    for (let i = 1; i < f.length; i++) { d.push(f[i] - f[i - 1]); if (f[i] - f[i - 1] > 25) slow.push([f[i - 1], f[i]]); }
    const res = performance.getEntriesByType('resource').filter((e) => e.startTime >= t0);
    const links = window.__calls.filter((x) => x[0] >= t0 && x[1] === 'linkProgram').length;
    const warm = window.__lobby.scene?.userData.warm?.() ?? null;
    const gl = window.__lobby.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    const blocked = slow.map(([a, b]) => window.__calls.filter((x) => x[0] >= a && x[0] <= b && x[2] > 1).map((x) => x[1] + ' ' + x[2].toFixed(1)).join(','));
    return { gpu, blocked, d, bytes: res.reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0), files: res.map((e) => e.name.split('/').slice(-2).join('/')), links, warm, slow };
  }, t0);
  const sorted = [...r.d].sort((a, b) => a - b), steady = median(r.d), longest = sorted[sorted.length - 1] ?? 0;
  const marks = (r.warm?.each ?? []).flatMap((w) => w.marks.map(([label, a, b]) => [w.id + ' ' + label, a, b]));
  const slow = r.slow.map((x, i) => [...x, r.blocked[i]]).filter((x) => x[1] - x[0] > 1.5 * steady).map(([a, b, gl]) => (b - a).toFixed(1) + 'ms ' + marks.filter((m) => m[2] >= a - 2 && m[1] <= b).map((m) => m[0]).join('+') + (gl ? ' gl ' + gl : ''));
  const out = { id, kind: 'idle', gpu: r.gpu, steady: +steady.toFixed(1), longest: +longest.toFixed(1), ratio: +(longest / steady).toFixed(2), over: r.d.filter((x) => x > 1.5 * steady).length, frames: r.d.length,
    links: r.links, bytes: r.bytes, files: r.files, slow, warm: r.warm && { ...r.warm, each: r.warm.each.map(({ marks: _m, ...w }) => w) } };
  console.log(JSON.stringify(out));
  return out;
}
const all = [];
for (let run = 1; (IDLE > 0 || HIDE > 0) && run <= RUNS; run++) {
  const b = await chromium.launch({ args });
  const { ctx, p, cdp } = await page(b, '');
  for (const id of ROOMS) {
    if (!want(id)) continue;
    if (HIDE > 0) all.push({ run, ...(await hide(p, ctx, id)) });
    if (IDLE > 0) all.push({ run, ...(await idle(p, id)) });
    all.push({ run, ...(await visit(p, cdp, id, 'first')) });
  }
  await ctx.close(); await b.close();
}
for (let run = 1; IDLE <= 0 && HIDE <= 0 && run <= RUNS; run++) {
  const b = await chromium.launch({ args });
  if (want('lobby')) {
    const { ctx, p, cdp } = await page(b, 'about/');
    all.push({ run, ...(await visit(p, cdp, 'lobby', 'first')) });
    await ctx.close();
  }
  const { ctx, p, cdp } = await page(b, '');
  for (const id of ROOMS) all.push({ run, ...(await visit(p, want(id) ? cdp : null, id, 'first')) });
  all.push({ run, ...(await visit(p, want('lobby') ? cdp : null, 'lobby', 'revisit')) });
  for (const id of ROOMS) all.push({ run, ...(await visit(p, want(id) ? cdp : null, id, 'revisit')) });
  await ctx.close(); await b.close();
}
console.log('arrival: cloneUniforms warnings by phase ' + JSON.stringify(clones));
console.log('arrival: room kind toFirst longest1s steady ratio links uploads1s uploadKB1s runs(longest@frame/steady)');
const rows = [];
for (const id of ['lobby', ...ROOMS]) for (const kind of ['hidden', 'idle', 'first', 'revisit']) {
  const xs = all.filter((x) => x.id === id && x.kind === kind);
  if (!xs.length) continue;
  if (kind === 'hidden') {
    console.log('arrival:', id, 'hidden', xs.map((x) => x.state + '/' + x.shown + (x.mid ? ' show at ' + MID + 's: links ' + x.mid.links.length + ' at ' + x.mid.links.join(',') + 'ms longest ' + x.mid.longest + '/' + x.mid.steady + ' over1.5x ' + x.mid.over + ' then ' + x.mid.programs + ' programs ' + x.mid.waiting + ';' : '') + ' links ' + x.links + ' rooms ' + (x.warm?.rooms.length ?? 0) + ' programs ' + (x.warm?.programs ?? 0) + ' bytes ' + (x.warm?.bytes ?? 0) + ' ms ' + (x.warm?.ms ?? 0) + ' ' + (x.warm?.waiting ?? '')).join(' | '));
    continue;
  }
  const m = (k) => median(xs.map((x) => x[k]));
  if (kind === 'idle') {
    const row = { id, kind, steady: m('steady'), longest: m('longest'), ratio: m('ratio'), over: m('over'), links: m('links'), bytes: m('bytes'), runs: xs.map((x) => x.longest + '/' + x.steady + ' ' + x.bytes + 'B').join(' ') };
    rows.push(row);
    console.log('arrival:', id, 'idle', row.steady, row.longest, row.ratio, 'over1.5x', row.over, 'links', row.links, 'bytes', row.bytes, row.runs);
    continue;
  }
  const row = { id, kind, toFirst: m('toFirst'), longest1s: m('longest1s'), steady: m('steady'), ratio: +(m('longest1s') / m('steady')).toFixed(2), links: m('links'), uploads1s: m('uploads1s'), uploadKB1s: m('uploadKB1s'), runs: xs.map((x) => x.longest1s + '@' + x.at + '/' + x.steady).join(' ') };
  rows.push(row);
  console.log('arrival:', id, kind, row.toFirst, row.longest1s, row.steady, row.ratio, row.links, row.uploads1s, row.uploadKB1s, row.runs + ' toFirst ' + xs.map((x) => x.toFirst).join(' '));
}
const fit = rows.filter((r) => r.kind !== 'idle' && r.ratio <= 1.5).length;
console.log('arrival: ' + fit + ' of ' + rows.filter((r) => r.kind !== 'idle').length + ' arrivals have the longest frame at most 1.5 times the steady frame');
writeFileSync('/out/arrival.json', JSON.stringify({ all, rows }, null, 1) + '\n');
