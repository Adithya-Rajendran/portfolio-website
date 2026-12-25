// Independent source-range, outcome-set, contract, and solver-input checks for every function body.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { allowed, contract } from './return-policy.mjs';
import { outcomes } from './exit-sets.mjs';
import { moduleClaims } from './exit-model.mjs';
import { inhabited } from './inhabited.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
export const exitSummary=entry=>({policy:entry.policy,id:entry.id,goal:entry.goal,labels:entry.labels,counts:entry.counts});
export const exitData=records=>JSON.stringify(records)+'\n';

export function populateExits(records,inputs){
  for(const g of records)for(const entry of g.entries){
    const {labels,counts}=outcomes(entry.tree,inputs[g.path]);
    Object.assign(entry,{labels,counts});
  }
}
export function validateExits(records,catalog,inputs,inputDigests,comparison=false){
  const groups=catalog.filter(g=>g.count);
  assert.deepEqual(records.map(g=>g.path),Object.keys(contract));
  assert.deepEqual(records.map(g=>g.path),groups.map(g=>g.path));
  const stats={files:records.length,functions:0,values:0,empty:0,mixed:0,abrupt:0,generators:0,proofs:0,controls:0};
  const callees=new Set();
  function calls(n){
    if(n.op==='never'){
      assert(Number.isSafeInteger(n.callee));callees.add(n.callee);
    }
    for(const child of n.parts??[])calls(child);
  }
  const typed=new Map();
  for(const [i,group] of records.entries()){
    const g=groups[i],text=inputs[g.path],spec=contract[g.path];
    assert.equal(group.index,g.moduleIndex);
    assert.equal(group.entries.length,spec.length);assert.equal(g.count,spec.length);
    const snapshot=exitData(group);
    const t=moduleClaims(group);
    assert.equal(exitData(group),snapshot,'Changing source-to-query links for '+g.path);
    inhabited([t],[]);
    assert.equal(inputDigests.get(t.id),digest(t.script()),'Exit formula differs from statement tree for '+g.path);
    stats.proofs+=t.goals.filter(x=>x.kind==='property').length;
    stats.controls+=t.facts.groups.length;
    const lineStarts=[0];
    for(let j=0;j<text.length;j++)if(text[j]==='\n')lineStarts.push(j+1);
    lineStarts.push(text.length+1);
    let previous=-1;
    for(const [j,entry] of group.entries.entries()){
      const fn=g.functions[j];
      assert.equal(entry.owner,fn.owner);
      assert.equal(entry.policy,spec[j]);
      assert(entry.start>previous&&entry.tree.start>=entry.start&&entry.tree.end===entry.end);
      assert(lineStarts[entry.line-1]<=entry.start&&entry.start<lineStarts[entry.line]);
      assert(typeof entry.generator==='boolean');
      if(entry.generator){assert.equal(entry.returnType,'Generator<Node>');stats.generators++;}
      if(!comparison){
        assert.equal(entry.start,fn.start);assert.equal(entry.end,fn.stop);
        assert.deepEqual(exitSummary(entry),fn.exit);
      }
      previous=entry.start;
      const computed=outcomes(entry.tree,text);
      assert.deepEqual(computed.issues,[],'Cleanup overrides a pending exit at '+g.path+':'+entry.line);
      assert.equal(computed.labels,entry.labels);
      assert.deepEqual(computed.counts,entry.counts);
      assert.equal(entry.labels.replace('r',''),allowed[entry.policy],'Incorrect return policy at '+g.path+':'+entry.line);
      assert.equal(entry.id,t.id);
      const chunk=t.facts.groups.find(row=>row.low<=entry.owner&&entry.owner<=row.high);
      assert.equal(entry.goal,chunk.title);
      assert.equal(typed.has(entry.owner),false);
      if(entry.returnType==='never')assert.equal(computed.category,'X');
      typed.set(entry.owner,entry);
      calls(entry.tree);
      stats.functions++;
      stats[({M:'mixed',D:'empty',V:'values',X:'abrupt'})[computed.category]]++;
      for(const [name,n] of Object.entries(computed.counts))stats[name]=(stats[name]??0)+n;
    }
  }
  for(const id of callees){
    const callee=typed.get(id);
    assert(callee?.name==='error'&&callee.policy==='X'&&callee.returnType==='never'&&callee.labels==='r');
    assert(!JSON.stringify(callee.tree).includes('"op":"never"'),'Recursive ungrounded no-return contract');
  }
  assert.equal(stats.functions,catalog.reduce((sum,g)=>sum+g.count,0));
  return {...stats,sha256:digest(exitData(records))};
}
