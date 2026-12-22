// Relate executed functions and original return expression counts to the three checked classifier bounds.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { profiles } from './result-policy.mjs';

export const traceData=record=>JSON.stringify(record)+'\n';
export function seenByOwner(observations){
  const map=new Map();
  for(const [name,rows] of Object.entries(observations)){
    for(const {id,calls,slots} of rows){
      if(!map.has(id))map.set(id,{entries:0,slots:slots.map(()=>({calls:0,tags:0}))});
      const item=map.get(id);
      item.entries+=calls;item[name]=calls;
      for(const [i,x] of slots.entries()){
        item.slots[i].calls+=x.calls;
        item.slots[i].tags|=x.tags;
      }
    }
  }
  return map;
}
export function validateTrace(observed,ledger){
  assert.deepEqual(Object.keys(observed),['render','replay']);
  const groups=new Map(ledger.groups.map(g=>[g.path,g.entries]));
  const counts={};
  for(const [key,rows] of Object.entries(observed)){
    let prior=0,expressions=0,entered=0,evaluated=0,constrained=0;
    for(const r of rows){
      const fn=groups.get(r.path)?.[r.ordinal];
      assert(fn&&r.id>prior&&r.id===fn.owner,'Out of order or incorrect body identifier');
      prior=r.id;
      assert(Number.isSafeInteger(r.calls)&&r.calls>0);
      entered+=r.calls;
      assert.equal(r.slots.length,fn.returns.length,'Mismatched return positions');
      for(const [ordinal,slot] of r.slots.entries()){
        const result=fn.returns[ordinal],tags=slot.tags;
        assert(Number.isSafeInteger(slot.calls)&&slot.calls>=0);
        assert(Number.isSafeInteger(tags)&&tags>=0&&tags<=8191&&!!tags===!!slot.calls);
        if(!tags)continue;
        const profile=profiles[result.profile];
        for(const bound of profile)assert.equal(tags&bound,tags,'Observed return outside class at '+r.path+' L'+result.line);
        expressions++;evaluated+=slot.calls;
        if(profile[2]!==8191)constrained+=slot.calls;
      }
    }
    counts[key]={bodies:rows.length,expressions,entered,evaluated,constrained};
  }
  const all=seenByOwner(observed);
  let expressions=0,entire=0;
  for(const v of all.values()){
    expressions+=v.slots.filter(s=>s.calls).length;
    if(v.slots.length&&v.slots.every(s=>s.calls))entire++;
  }
  return {...counts,functions:all.size,expressions,entire,sha256:createHash('sha256').update(traceData(observed)).digest('hex')};
}
