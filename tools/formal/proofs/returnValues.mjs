// Return classes for every explicit expression, including dependencies on other results.
import assert from 'node:assert/strict';
import { resultInventory } from '../lib/result-expressions.mjs';
import { resultEvidence, mutatedResult } from '../lib/result-catalog.mjs';
import { resultTheories } from '../lib/result-model.mjs';

export function returnValues(source){
  source.resultEvidence=resultEvidence(resultInventory(source));
  return resultTheories(source.resultEvidence.rules);
}

export const preserveReturn=(owner,position,mode,number)=>source=>{
  const groups=resultInventory(source);
  const entry=groups.flatMap(g=>g.entries).find(e=>e.owner===owner);
  assert(entry);
  return resultTheories([mutatedResult(groups,entry,position,mode)],[number]);
};
