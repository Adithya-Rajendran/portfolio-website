// Associate expression results with fixed policies and shared symbolic obligations.
import assert from 'node:assert/strict';
import { UNDEF,ANY,valid,pattern,transfer,subset,modes } from './result-tags.mjs';
import { profiles,resultContracts } from './result-policy.mjs';

function policy(groups){
  const expectations=modes.map(()=>new Map());
  for(const g of groups){
    assert.equal(g.entries.length,resultContracts[g.path].length,'Result owner count changed in '+g.path);
    for(const [i,e] of g.entries.entries()){
      const ids=resultContracts[g.path][i];
      assert.equal(ids.length,e.returns.length,'Result count changed in '+g.path+' at function '+e.owner);
      e.tags=expectations.map((values,k)=>{
        let bound=e.empty?UNDEF:0;
        for(const [j,id] of ids.entries()){
          const masks=profiles[id];
          assert(masks?.length===modes.length);
          if(k>0)assert(subset(masks[k],masks[k-1]));
          e.returns[j].profile=id;
          bound|=valid(masks[k]);
        }
        values.set(e.owner,bound);
        return bound;
      });
    }
  }
  return expectations;
}

export function resultEvidence(groups){
  const expectations=policy(groups),catalog=new Map();
  for(const g of groups)for(const entry of g.entries)for(const r of entry.returns){
    r.rules=expectations.map((values,k)=>{
      const expected=profiles[r.profile][k],expr=pattern(r.value,k,values);
      const actual=transfer(expr);
      assert.equal(actual,expected,'Review return in '+g.path+' at line '+r.line+' for '+modes[k]);
      if(expected===ANY)return null;
      if(typeof expr==='number')return -1;
      const rule=[expr,expected],key=JSON.stringify(rule);
      if(!catalog.has(key))catalog.set(key,rule);
      return key;
    });
  }
  const keys=[...catalog.keys()].sort(),ids=new Map(keys.map((k,i)=>[k,i]));
  for(const g of groups)for(const e of g.entries)for(const r of e.returns){
    r.rules=r.rules.map(id=>typeof id==='string'?ids.get(id):id);
  }
  return {groups,rules:keys.map(k=>catalog.get(k))};
}
export function mutatedResult(groups,entry,index,k){
  const expected=policy(groups),r=entry.returns[index];
  return [pattern(r.value,k,expected[k]),profiles[r.profile][k]];
}
