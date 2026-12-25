// Assign each direct site and each stable local use to a single resolved callee.
import assert from 'node:assert/strict';
import { OBJ,NIL,UNDEF } from './result-tags.mjs';
import { needs,resultMask,wrapped,transferKind } from './use-model.mjs';

export function summarizeUses(groups,values,calls,receivers,node){
  const entries=new Map(values.groups.flatMap(g=>g.entries.map(e=>[e.owner,e])));
  const evidence=new Map(),links=[];
  function add(x,rule){
    const code=JSON.stringify(rule);
    evidence.set(code,rule);links.push([x,code]);
  }
  for(const [i,g] of groups.entries())for(const s of g.sites){
    const call=calls.groups[i].sites[s.index],e=entries.get(s.callee);
    const result=resultMask(e,s,1);
    if(result===UNDEF){
      const parent=entries.get(call.owner)?.tags[1];
      const mode=s.role==='unused'?'unused':[s.role,transferKind(s),parent].join('/');
      add(s,['undefined',e.tags[1],wrapped(e),!!s.optional,mode]);
    }
    function classify(x,receiver){
      if(receiver!==undefined&&receivers.groups[i].sites[receiver].rule!==undefined){x.grade='existing';return;}
      assert(!transferKind(s));
      if(!(result&NIL))x.grade='linked';
      else if(!(resultMask(e,s,2)&NIL))x.grade='contract';
      else if(s.callee===node)x.grade='element';
      else{x.grade='open';return;}
      const bound=x.grade==='element'?OBJ:e.tags[x.grade==='linked'?1:2];
      add(x,['presence',bound,wrapped(e),!!s.optional,x.grade]);
    }
    if(needs.has(s.role))classify(s,s.receiver);
    for(const x of s.references??[])classify(x,x.index);
  }
  const keys=[...evidence.keys()].sort(),index=new Map(keys.map((key,i)=>[key,i]));
  for(const [x,key] of links){
    assert(x.rule===undefined,'A call expecting a usable value returns only undefined');
    x.rule=index.get(key);
  }
  return {groups,rules:keys.map(key=>evidence.get(key))};
}
