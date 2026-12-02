// Compares the first-frame script of two builds page by page and fails when a page is over its budget
import { readFileSync } from 'node:fs';

const [headFile, baseFile, budgetFile, headName = 'head', baseName = 'base'] = process.argv.slice(2);
const read = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).map((r) => [r.path, r]));
const head = read(headFile), base = read(baseFile);
const above = JSON.parse(readFileSync(budgetFile, 'utf8')).firstFrameScript.aboveBaseBytes;
const kb = (n) => (n / 1000).toFixed(1) + ' KB';
let over = false;
for (const [path, h] of head) {
  const b = base.get(path);
  if (!b) { console.log(`ci: ${path} has no ${baseName} measurement`); over = true; continue; }
  const limit = b.gzip + above, ok = h.gzip <= limit;
  if (!ok) over = true;
  console.log(`ci: first-frame script ${path}: ${headName} ${h.files} files ${kb(h.gzip)}, ${baseName} ${b.files} files ${kb(b.gzip)}, ${h.gzip >= b.gzip ? '+' : ''}${kb(h.gzip - b.gzip)}, limit ${kb(limit)}: ${ok ? 'within' : 'OVER'}`);
  console.log(`ci:   before the intro: ${headName} ${h.introFiles} files ${kb(h.introGzip)}, ${baseName} ${b.introFiles} files ${kb(b.introGzip)}`);
  const span = (m) => (m ? `${m[0]}-${m[1]}` : '-');
  console.log(`ci:   first frame drawn at ${h.drawnMs} ms (${baseName} ${b.drawnMs} ms); start-end in ms of ${Object.keys(h.marks ?? {}).map((k) => `${k} ${span(h.marks[k])} (${span(b.marks?.[k])})`).join(', ')}`);
  const was = new Map(b.first.map(([u, n]) => [u.replace(/-[\w-]{8}\.js$/, ''), n]));
  for (const [u, n] of [...h.first].sort((x, y) => y[1] - x[1])) {
    const stem = u.replace(/-[\w-]{8}\.js$/, ''), old = was.get(stem);
    console.log(`ci:     ${u} ${n} bytes${old === undefined ? ' (new)' : old === n ? '' : ` (${baseName} ${old})`}`);
  }
}
process.exit(over ? 1 : 0);
