// Heap snapshots over rounds of the six rooms: what each constructor holds at one round against a later round
import { roomURL } from './roompath.mjs';
import { chromium } from 'playwright';
const base = ((process.argv[2] !== '-' && process.argv[2]) || process.env.ORIGIN || 'http://127.0.0.1:8080').replace(/\/?$/, '/');
const ROUNDS = +(process.argv[3] || 6), MARK = +(process.argv[4] || 4);
const ROOMS = ['about', 'projects', 'experience', 'writing', 'comms', 'lobby'];
const b = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('pageerror', (e) => { process.exitCode = 1; console.error('[pageerror]', e.message); });
const cdp = await p.context().newCDPSession(p);
await cdp.send('Performance.enable');
const settled = (id) => p.waitForFunction((r) => { const l = window.__lobby; return l?.mode().room === r && !!document.querySelector('#loader.done') && l.scene?.userData.stream?.settled?.() !== false; }, id, { timeout: 150000, polling: 250 });
async function quiet() { await p.waitForTimeout(1500); for (let i = 0; i < 4; i++) { await cdp.send('HeapProfiler.collectGarbage'); await p.waitForTimeout(150); } }
async function snapshot() {
  const chunks = []; const on = (e) => chunks.push(e.chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', on);
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', on);
  const s = JSON.parse(chunks.join('')), f = s.snapshot.meta.node_fields, types = s.snapshot.meta.node_types[0], n = f.length;
  const it = f.indexOf('type'), iname = f.indexOf('name'), iid = f.indexOf('id'), isz = f.indexOf('self_size');
  const nodes = new Map();
  for (let i = 0; i < s.nodes.length; i += n) {
    const type = types[s.nodes[i + it]];
    let name = s.strings[s.nodes[i + iname]];
    if (type === 'string' || type === 'concatenated string' || type === 'sliced string') name = '';
    nodes.set(s.nodes[i + iid], [type + ':' + String(name).slice(0, 60), s.nodes[i + isz]]);
  }
  return nodes;
}
const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])).JSHeapUsedSize;
await p.goto(roomURL(base + '?shot=hero&rollat=20'));
await settled('lobby');
let marked = null;
for (let round = 1; round <= ROUNDS; round++) {
  for (const id of ROOMS) { await p.click('#hud nav a[data-room="' + id + '"]'); await settled(id); }
  await quiet();
  console.log('heapdiff: round', round, (await metric() / 1048576).toFixed(3), 'MB');
  if (round === MARK) marked = await snapshot();
}
const last = await snapshot(), grown = new Map();
const add = (nodes, sign) => { for (const [, [key, size]] of nodes) { if (key.startsWith('native:')) continue; const g = grown.get(key) || [0, 0]; g[0] += sign; g[1] += sign * size; grown.set(key, g); } };
add(last, 1); add(marked, -1);
const rows = [...grown].filter(([, g]) => g[0] || g[1]);
console.log('heapdiff: round', ROUNDS, 'against round', MARK + ', JavaScript heap only:', (rows.reduce((a, [, g]) => a + g[1], 0) / 1024).toFixed(1), 'KB');
for (const [key, [c, sz]] of rows.sort((a, b2) => Math.abs(b2[1][1]) - Math.abs(a[1][1])).slice(0, 40)) console.log('heapdiff:', (sz / 1024).toFixed(1).padStart(8), 'KB', String(c).padStart(6), key);
await b.close();
