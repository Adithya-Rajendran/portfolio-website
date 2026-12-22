// Symbolic prefix steps and rejection edges for loops with independent finite iteration prefixes.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { and, not } from './logic.mjs';
import { outcome, union } from './control.mjs';

export function iteration(f,node,pc,enter,label){
  assert(ts.isForOfStatement(node)||ts.isWhileStatement(node)||ts.isForStatement(node)||ts.isForInStatement(node));
  const [go]=f.condition(pc,enter,node,label);
  const body=f.walk(node.statement,go);
  const leaves=union(body.ret,body.fail);
  return outcome(leaves==='false'?pc:and(pc,not(leaves)),body.ret,body.fail);
}
export function faults(t,actions,name='failureStage'){
  const ids=actions.split(' ');assert.equal(new Set(ids).size,ids.length);
  const at=t.int(name);
  t.assume('(<= 0 '+at+')','(<= '+at+' '+ids.length+')');
  const map=Object.fromEntries(ids.map((key,i)=>[key,'(= '+at+' '+(i+1)+')']));
  return {at,failed:map,clear:'(= '+at+' 0)',step(key,f,node,pc){
    if(Object.hasOwn(map,key))return f.mayThrow(node,pc,map[key],key+' rejection');
  }};
}
