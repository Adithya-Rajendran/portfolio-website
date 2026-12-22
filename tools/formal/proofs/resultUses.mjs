// Link the actual return and receiver ledgers at every resolved website call.
import assert from 'node:assert/strict';
import { useInventory } from '../lib/use-expressions.mjs';
import { summarizeUses } from '../lib/use-catalog.mjs';
import { useTheory } from '../lib/use-model.mjs';
import { guidanceFile } from './domNode.mjs';
import { resultInventory } from '../lib/result-expressions.mjs';
import { mutatedResult } from '../lib/result-catalog.mjs';
import { transfer } from '../lib/result-tags.mjs';
import { fn } from '../lib/source.mjs';

export function resultUses(source){
  const groups=useInventory(source);
  const elements=fn(source.tree(guidanceFile),'node');
  const values=source.resultEvidence;
  const entries=values.groups.find(g=>g.path===guidanceFile).entries;
  const target=entries.find(e=>e.returns.some(r=>r.site===elements.body.statements.at(-1).getStart()));
  assert.equal(target.owner,2676);
  const evidence=summarizeUses(groups,values,source.callEvidence,source.receiverEvidence,target.owner);
  source.useEvidence=evidence;
  return useTheory(evidence.rules);
}
export function lostRotation(source){
  const path='src/station/figures.ts';
  const groups=resultInventory(source,path),entry=groups[0].entries.find(r=>r.owner===3421);
  const [expr,bound]=mutatedResult(groups,entry,0,1);
  assert.equal(bound,2048);
  return useTheory([['presence',transfer(expr),false,false,'linked']],[4]);
}
