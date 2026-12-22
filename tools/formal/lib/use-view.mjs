// Searchable sources and assumptions for linked invocations and stable reads of their results.
import assert from 'node:assert/strict';
import { accessView } from './access-view.mjs';
import { display } from './result-tags.mjs';
import { resultMask } from './use-model.mjs';

export function useView(evidence,cov,inputs,report,calls,receivers){
  const targets=new Map(cov.groups.flatMap(g=>g.functions.map(f=>[f.owner,f.result])));
  const labels={};
  const groups=evidence.groups.map(({path,sites},i)=>{
    const receive=receivers.groups[i].sites;
    const list=[];
    for(const s of sites){
      const result=targets.get(s.callee),call=calls.groups[i].sites[s.index];
      const {start,end,owner,line}=call;
      const masks=[1,2].map(k=>resultMask(result,s,k));
      for(const mask of masks)labels[mask]=display(mask);
      const common={callee:s.callee,masks,trace:line,first:start,last:end};
      list.push({...common,owner,start,end,line,kind:s.role,rule:s.rule,grade:s.grade,receiver:s.receiver,
        optional:s.optional,use:s.use,through:s.through,binding:s.references?.length});
      for(const ref of s.references??[]){
        const r=receive[ref.index];
        list.push({...common,start:r.start,end:r.end,line:r.line,owner:r.owner,kind:'reference',rule:ref.rule,
          grade:ref.grade,receiver:ref.index,id:s.binding});
      }
    }
    return {path,sites:list};
  });
  const theory=report.theories.find(t=>t.id==='result-use');
  const ruleLink=(_,i)=>{
    const index=theory.results.findIndex(r=>r.name.startsWith('Call use '+(i+1)+' ')&&r.status==='unsat');
    assert(index>=0);
    return 'index.html#q-result-use-'+(index+1);
  };
  return accessView({groups,rules:evidence.rules,titles:labels},cov,inputs,report,{
    id:'result-use',file:'uses',ruleLink,unit:'record',category:'Context',
    title:'How callers use results',
    intro:'Trace calls to website functions, their immediate consumers and later uses of stable local results. The presence proof excludes null and undefined. Iterability, callability and property contents need separate checks.',
    example:'Try onLink or flight/guidance.ts',setup,row,
  });
}
const setup=String.raw`
const labels={all:'Calls and stable reads',calls:'Linked calls',undefined:'Only undefined',ignored:'Undefined discarded',
  forwarded:'Undefined forwarded',required:'Immediate presence needed',reference:'Reads of stable results',
  linked:'Presence from linked bodies',contract:'Requires type contracts',element:'Requires DOM creation',existing:'Prior receiver proof',
  open:'Presence unproved',other:'Context only',throws:'No normal result'};
const kinds={all:'All contexts',unused:'Discarded',forward:'Returned',assigned:'Local initializer',reference:'Later receiver use',
  receiver:'Immediate receiver',object:'Object destructuring',array:'Array destructuring',iterate:'For-of',spread:'Spread or delegation',
  unary:'Unary operator',binary:'Binary operator',key:'Property key',argument:'Argument',default:'Default value',property:'Member or list value',
  test:'Test',await:'Awaited',yield:'Yielded',template:'Template',jsx:'JSX'};
const notes={
  linked:'The callee result excludes null and undefined under dispatch to the recorded website body. A normal async or generator invocation supplies an object before its wrapped result is observed.',
  element:'The flight helper returns its fresh element after the class and optional text writes. This assumes a working document.createElement implementation.',
  contract:'Presence needs the displayed contracts on reads or external calls. Open the callee to inspect them.',
  existing:'The receiver proof already covers this operation. It is excluded from the count of additional uses.',
  open:'A missing result remains possible in this abstraction. This is a requirement for review and does not imply an actual failure.',
  reference:'The call initializes the local by itself. The lexical ledger identifies this read with the same declaration and shows no subsequent writes.',
  ignored:'A result that can only be undefined flows to a discarded position.',
  forwarded:'A result that can only be undefined flows unchanged to a return expression. The enclosing function permits that result.',
  other:'This row documents the use of a linked result. No separate presence proof is assigned to this context.',
  throws:'Under the linked contract the callee has no normal result. These cases contribute no presence claim.',
};
const defaultNote='The analysis assumes dispatch to the linked implementations. Parentheses and type assertions transmit a value unchanged. Returned values can cross another callback boundary. This table makes no promise about unknown callers.';
const rows=evidence.groups.flatMap(g=>g.sites.map(s=>({...s,path:g.path})));
function match(r,b){
  const call=r.kind!=='reference',raw=r.masks[0];
  return b==='all'||b===r.grade||({
    calls:call,reference:!call,undefined:call&&raw===1,ignored:raw===1&&r.kind==='unused',
    forwarded:raw===1&&r.kind==='forward',required:call&&!!r.grade,throws:call&&!raw,
    other:call&&!r.grade&&raw!==0&&raw!==1,
  })[b];
}
`;
const row=String.raw`
    const [linked,conditional]=row.masks;
    const gate=row.grade??(!linked?'throws':linked!==1?'other':row.kind==='unused'?'ignored':'forwarded');
    const green=['linked','existing','ignored','forwarded'].includes(gate);
    const actual=row.kind!=='reference';
    location.append(link('returns.html#owner='+row.callee,'From '+owners[row.callee]+' · f'+row.callee));
    if(row.binding)location.append(node('span',row.binding+' later receiver '+(row.binding===1?'use':'uses'),'small'));
    what.append(node('b',kinds[row.kind]),node('span'),node('code',clip(text(row))));
    if(!actual)what.append(source(path,row.trace,'Initializer'),node('code',clip(content.slice(row.first,row.last))));
    if(row.optional)what.append(node('span','Optional call or chain','small'));
    proof.append(node('span',labels[gate],'tag '+(green?'good':gate==='open'?'risk':'')));
    if(rule!==undefined)proof.append(link(goals[rule],'Use proof '+(rule+1)));
    if(gate==='element')proof.append(link('index.html#p-control-element','Element creation'));
    if(gate==='forwarded')proof.append(link('returns.html#owner='+row.owner,'Enclosing result'));
    if(row.receiver!==undefined)proof.append(link('receivers.html#owner='+row.owner,'Receiver ledger for f'+row.owner));
    const details=node('details');details.append(node('summary','Assumptions and result'));
    details.append(node('p',notes[gate]),node('b','With dispatch'),node('span',evidence.titles[linked]));
    if(conditional!==linked)details.append(node('b','With contracts'),node('span',evidence.titles[conditional]));
    if(row.use)details.append(node('b','Enclosing expression or statement'),node('code',clip(content.slice(...row.use),280)));
    if(!actual)details.append(node('p',notes.reference));
    proof.append(details);
`;
