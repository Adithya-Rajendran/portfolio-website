// Length, stride and lookup obligations drawn from the production bracket sites.
import assert from 'node:assert/strict';
import { lexicalProgram } from './isolation.mjs';
import { indexInventory, requiredBound } from '../lib/indices.mjs';
import { boundTheory } from '../lib/index-model.mjs';

const locked=[
  ['src/app/shell/input.ts',51,'tr',60,{mode:'guard'}],
  ['src/engine/room/visibility.ts',24,'boxes',62,{mode:'loop'}],
  ['src/engine/routemap.ts',56,'words',63,{mode:'loop'}],
  ['src/engine/library.ts',17,'tile.data',5,{mode:'block'}],
  ['src/engine/dev.js',11,'m',27,{mode:'capture',key:'2'}],
];
function read(source,entry){
  const {files,checker}=lexicalProgram(source);
  const [path,line,base,,form]=entry;
  return requiredBound(files.get(path),checker,line,base,form);
}
export const preserveBound=index=>source=>boundTheory([read(source,locked[index])],[locked[index][3]]);

export function indices(source){
  const evidence=indexInventory(source);
  source.indexEvidence=evidence;
  for(const entry of locked){
    const [path,line,,id]=entry;
    assert.deepEqual(read(source,entry),evidence.rules[id],'Changed bound at '+path+' L'+line);
    assert(evidence.groups.find(g=>g.path===path).sites.some(r=>r.line===line&&r.rule===id));
  }
  return boundTheory(evidence.rules);
}
