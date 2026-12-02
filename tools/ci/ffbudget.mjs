// Compares the first-frame script of two builds page by page and fails when a page is over its budget
import { readFileSync, writeFileSync } from 'node:fs';

const [headFile, baseFile, budgetFile, headName = 'head', baseName = 'base', outFile = ''] = process.argv.slice(2);
const lines = [], pages = [];
const say = (line) => { lines.push(line); console.log(line); };
const read = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).map((r) => [r.path, r]));
const head = read(headFile), base = read(baseFile);
const above = JSON.parse(readFileSync(budgetFile, 'utf8')).firstFrameScript.aboveBaseBytes;
const kb = (n) => (n / 1000).toFixed(1) + ' KB';
let over = false;
for (const [path, h] of head) {
  const b = base.get(path);
  if (!b) { say(`ci: ${path} has no ${baseName} measurement`); over = true; continue; }
  const limit = b.gzip + above, ok = h.gzip <= limit;
  if (!ok) over = true;
  pages.push({ path, head: h.gzip, base: b.gzip, limit, within: ok, headFiles: h.files, baseFiles: b.files, beforeIntro: h.introGzip, drawnMs: h.drawnMs });
  say(`ci: first-frame script ${path}: ${headName} ${h.files} files ${kb(h.gzip)}, ${baseName} ${b.files} files ${kb(b.gzip)}, ${h.gzip >= b.gzip ? '+' : ''}${kb(h.gzip - b.gzip)}, limit ${kb(limit)}: ${ok ? 'within' : 'OVER'}`);
  say(`ci:   before the intro: ${headName} ${h.introFiles} files ${kb(h.introGzip)}, ${baseName} ${b.introFiles} files ${kb(b.introGzip)}`);
  const span = (m) => (m ? `${m[0]}-${m[1]}` : '-');
  say(`ci:   first frame drawn at ${h.drawnMs} ms (${baseName} ${b.drawnMs} ms); start-end in ms of ${Object.keys(h.marks ?? {}).map((k) => `${k} ${span(h.marks[k])} (${span(b.marks?.[k])})`).join(', ')}`);
  const stemOf = (u) => u.replace(/-[\w-]{8}\.js$/, '');
  const exact = new Map(b.first), heads = new Set(h.first.map(([u]) => u)), stems = new Map();
  for (const [u, n] of b.first) if (!heads.has(u)) stems.set(stemOf(u), stems.has(stemOf(u)) ? null : n);
  for (const [u, n] of [...h.first].sort((x, y) => y[1] - x[1])) {
    const old = exact.has(u) ? exact.get(u) : stems.get(stemOf(u));
    say(`ci:     ${u} ${n} bytes${old === undefined ? ' (new)' : old === null ? ` (${baseName} has more files of this name)` : old === n ? '' : ` (${baseName} ${old})`}`);
  }
}
if (outFile) {
  writeFileSync(outFile, lines.join('\n') + '\n');
  writeFileSync(outFile.replace(/\.txt$/, '') + '.json', JSON.stringify({ head: headName, base: baseName, aboveBaseBytes: above, status: over ? 'over' : 'within', pages }, null, 2) + '\n');
}
process.exit(over ? 1 : 0);
