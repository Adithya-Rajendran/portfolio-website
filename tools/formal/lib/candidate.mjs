// In-memory check of the optional single-hunk exception handler.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hash } from './source.mjs';
import { stationFile } from '../proofs/handoff.mjs';

export const patch = readFileSync(new URL('../candidate/release-on-warm-error.patch',import.meta.url),'utf8').replace(/\r\n/g,'\n');
export const patchHash = hash(patch);

export function proposed(source) {
  const original = source.read(stationFile);
  const [diff,a,b,header,...lines] = patch.trimEnd().split('\n');
  assert.equal(diff,'diff --git a/' + stationFile + ' b/' + stationFile);
  assert.equal(a,'--- a/' + stationFile);
  assert.equal(b,'+++ b/' + stationFile);
  assert.equal(header,'@@ -421,6 +421,14 @@');
  assert(lines.every(s => [' ','+'].includes(s[0])));
  const context = lines.filter(l => l.startsWith(' ')).map(l => l.slice(1)).join('\n');
  const replacement = lines.map(l => l.slice(1)).join('\n');
  assert.equal(original.split(context).length,2,'The proposed change requires one matching warm-up block');
  return source.fork({[stationFile]:original.replace(context,() => replacement)});
}
