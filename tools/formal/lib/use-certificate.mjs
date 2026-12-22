// Check every direct invocation against the call ledger and replay its result classification.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { immutableMap } from './receiver-certificate.mjs';
import { useTheory } from './use-model.mjs';
import { inhabited } from './inhabited.mjs';

export const useData=e=>JSON.stringify(e)+'\n';
const hash=x=>createHash('sha256').update(x).digest('hex');
const accepted=['3a12c67d6ef8a12c8c9f792aecad94fad51975ca50b41dc22b7f8779fb04a644'];
const bucket=()=>({linked:0,contract:0,element:0,existing:0,open:0});
const values=mask=>Array.from({length:13},(_,k)=>k).filter(i=>(mask>>i)&1);

function interfaces(targets,entries,inputs){
  const node=targets.get(2676),handler=targets.get(792),host=targets.get(773);
  assert.equal(node.path,'src/flight/guidance.ts');assert.equal(node.name,'node');
  assert.equal(node.line,42);assert.equal(entries.get(2676).empty,false);
  const [returned]=entries.get(2676).returns;
  assert.equal(inputs[node.path].slice(returned.start,returned.end),'el');
  assert.equal(handler.path,'src/app/shell/boot.ts');assert.equal(handler.name,'onLink');
  assert.equal(host.path,handler.path);assert.equal(host.line,88);
  const link=entries.get(792);
  assert.equal(link.tags[1],5);assert.equal(link.empty,true);
  assert.equal(link.returns.length,5);
  for(const [i,r] of link.returns.entries())assert.equal(r.profile,[6,11,6,6,11][i]);
  const val=link.returns.map(r=>r.value);
  assert.equal(val[1],4);assert.equal(val[4],4);
  assert.equal(val[2][0],'if');
  for(const [term,callee] of [[val[0],793],[val[2][2],793],[val[2][3],782],[val[3],704]]){
    assert.equal(term[0],'call');assert.equal(term[1],callee);assert.equal(term[2],false);
    assert.equal(entries.get(callee).tags[1],1);
    assert.equal(entries.get(callee).kind,'ordinary');
  }
}

export function validateUses(evidence,catalog,inputs,valuesLedger,exits,calls,receivers,tsv,formula){
  const {groups,rules}=evidence,{rows,writes}=immutableMap(tsv,catalog);
  assert.deepEqual(groups.map(g=>g.path),catalog.map(g=>g.path));
  const entries=new Map(valuesLedger.groups.flatMap(g=>g.entries.map(e=>[e.owner,e])));
  const targets=new Map(exits.flatMap(g=>g.entries.map(e=>[e.owner,{...e,path:g.path}])));
  interfaces(targets,entries,inputs);
  const t=useTheory(rules);inhabited([t],[]);
  assert.equal(hash(t.script()),formula,'Use formulas differ from the ledger');
  const keys=rules.map(a=>JSON.stringify(a));
  assert.deepEqual(keys,[...new Set(keys)].sort());
  const touched=new Set(),matched=new Set(),used=new Set(),functions=new Set(),sinks=new Set();
  const stats={sites:0,skippable:0,abrupt:0,empty:0,ignored:0,forwarded:0,direct:bucket(),variables:bucket(),receivers:bucket(),
    bindings:0,references:0,required:0,rules:rules.length,tagCalls:0,host:0,roles:{}};
  for(const [i,g] of groups.entries()){
    const {path}=g,text=inputs[path],all=calls.groups[i].sites,access=receivers.groups[i].sites;
    assert.equal(calls.groups[i].path,path);assert.equal(receivers.groups[i].path,path);
    const expected=all.flatMap((r,k)=>r.kind==='call'&&calls.declarations[r.target]?.kind==='body'?[k]:[]);
    assert.deepEqual(g.sites.map(s=>s.index),expected,'Missing or duplicated linked result in '+path);
    for(const s of g.sites){
      const {callee,use,role}=s,site=all[s.index],d=calls.declarations[site.target],body=targets.get(callee);
      const entry=entries.get(callee),wrapper=['async','generator'].includes(entry.kind);
      assert.equal(d.path,body.path);assert.equal(d.start,body.start);assert.equal(d.end,body.end);
      assert(0<=use[0]&&use[1]<=text.length);
      let prev=[site.start,site.end];const passes=[];
      for(const [kind,start,end] of s.through??[]){
        assert(0<=start&&start<=prev[0]&&prev[1]<=end&&end<=text.length);
        const gap=text.slice(start,prev[0]).trimEnd();
        if(kind!=='wrap'){
          assert(['yes','no','&&','||','??',','].includes(kind));
          assert(gap.endsWith(({yes:'?',no:':'})[kind]??kind),'Missing conditional transmission');
          passes.push(kind);
        }
        prev=[start,end];
      }
      assert(use[0]<=prev[0]&&prev[1]<=use[1]);
      if(s.optional)assert(text.slice(site.start,site.end).includes('?.'));
      if(callee===2676){
        const kind=text.slice(site.start,site.end).match(/^node\('([a-z]+)'/);
        assert(kind&&['a','b','button','div','nav','small','span','strong'].includes(kind[1]));
        stats.tagCalls++;
      }
      if(callee===792){
        assert.equal(site.owner,773);
        assert.equal(text.slice(...use),'onLink(href) === false');stats.host++;
      }
      const produce=k=>{
        const out=wrapper?[11]:values(entry.tags[k]);
        return s.optional?[...out,0]:out;
      };
      const tags=produce(1);
      stats.sites++;stats.roles[role]=(stats.roles[role]??0)+1;
      if(s.optional)stats.skippable++;
      if(!tags.length)stats.abrupt++;
      function verify(x,expected){
        assert(Number.isInteger(x.rule));
        assert.deepEqual(rules[x.rule],expected,'Invalid result use at '+path+' L'+site.line);
        matched.add(x.rule);
      }
      if(tags.length&&tags.every(v=>v===0)){
        assert(['unused','forward'].includes(role),'Call depends on an undefined result at '+path+' L'+site.line);
        stats.empty++;sinks.add(callee);
        if(role==='unused'){
          stats.ignored++;
          assert(text.slice(...use).startsWith(text.slice(...prev))||text.slice(...use).startsWith('void '));
          verify(s,['undefined',entry.tags[1],wrapper,!!s.optional,'unused']);
        }else{
          stats.forwarded++;
          const owner=entries.get(site.owner),mask=owner.tags[1];
          assert(mask&1);
          assert(owner.returns.some(r=>r.start===prev[0]&&r.end===prev[1]),'Missing owner return');
          verify(s,['undefined',entry.tags[1],wrapper,!!s.optional,['forward',passes.join(' '),mask].join('/')]);
        }
      }else if(!s.grade)assert.equal(s.rule,undefined);

      function check(x,index,table){
        let receiver;
        if(index!==undefined){
          const k=path+'@'+index;
          assert(!touched.has(k),'A receiver is counted twice');
          touched.add(k);receiver=access[index];
          if(x===s){
            assert.equal(receiver.start,prev[0]);assert.equal(receiver.base,prev[1]);
            assert.equal(receiver.end,use[1]);
          }else{
            const decl=s.binding;
            assert(!writes.has(path+'@'+decl));assert.equal(rows.get(path+'@'+x.ref),decl);
            assert(receiver.start<=x.ref&&x.ref<receiver.base);
          }
        }
        const present=values=>values.length&&values.every(tag=>tag!==0&&tag!==1);
        const grade=receiver?.rule!==undefined?'existing':present(tags)?'linked':present(produce(2))?'contract':
          callee===2676?'element':'open';
        assert.equal(x.grade,grade);
        table[grade]++;
        if(receiver)stats.receivers[grade]++;
        if(grade==='existing'||grade==='open'){assert.equal(x.rule,undefined);return;}
        const mask=grade==='element'?2048:entry.tags[grade==='linked'?1:2];
        verify(x,['presence',mask,wrapper,!!s.optional,grade]);
        if(receiver){
          used.add(path+'@'+index);functions.add(receiver.owner);
        }
      }

      if(['receiver','object','array','iterate','spread'].includes(role)){
        assert(!passes.length);stats.required++;
        assert.equal(s.receiver!==undefined,role==='receiver');
        if(role==='array'||role==='object')assert(text.slice(...use).startsWith(role==='array'?'[':'{'));
        check(s,s.receiver,stats.direct);
      }else assert.equal(s.grade,undefined);
      if(s.references){
        assert(role==='assigned'&&!passes.length&&s.binding===use[0]&&s.references.length);
        stats.bindings++;
        for(const x of s.references){check(x,x.index,stats.variables);stats.references++;}
      }
    }
  }
  assert.equal(stats.tagCalls,38);assert.equal(stats.host,1);
  assert.equal(stats.empty,stats.ignored+stats.forwarded);
  assert.equal(matched.size,rules.length);
  const sha256=hash(useData(evidence));
  assert(accepted.includes(sha256),'Review use ledger '+sha256);
  return {...stats,emptyCallees:sinks.size,additional:used.size,owners:functions.size,sha256};
}
