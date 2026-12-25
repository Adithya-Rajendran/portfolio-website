// Offline lookup for result classes, dependencies and exact proof queries.
import assert from 'node:assert/strict';
import { accessView } from './access-view.mjs';
import { seenByOwner } from './trace-certificate.mjs';
import { profiles } from './result-policy.mjs';
import { display } from './result-tags.mjs';
import { resultGoal,blockId } from './result-model.mjs';

export function resultView(evidence,cov,inputs,report,observations){
  const seen=seenByOwner(observations);
  const groups=cov.groups.filter(g=>g.count);
  const url=(id,name)=>{
    const t=report.theories.find(t=>t.id===id);
    const k=t.results.findIndex(r=>r.name===name);
    assert(k>=0&&t.results[k].status==='unsat','No proof for '+name);
    return 'index.html#q-'+id+'-'+(k+1);
  };
  const titles={};
  function remember(mask){titles[mask]=display(mask);}
  profiles.flat().forEach(remember);
  function inputsOf(term){
    if(!Array.isArray(term))return;
    if(term[0]==='read')remember(term[1]);
    else term.slice(1).forEach(inputsOf);
  }
  const data=evidence.groups.map((g,i)=>({
    path:g.path,entries:g.entries.map((e,j)=>{
      const f=groups[i].functions[j];
      assert.equal(f.owner,e.owner);
      e.tags.forEach(remember);
      e.returns.forEach(r=>inputsOf(r.value));
      const measured=seen.get(e.owner);
      for(const slot of measured?.slots??[])if(slot.tags)remember(slot.tags);
      return {...e,measured,line:f.line,start:f.start,end:f.stop,exit:url(f.exit.id,f.exit.goal)};
    }),
  }));
  const ruleLink=([,mask],i)=>url(blockId(i),resultGoal(i,mask));
  return accessView({groups:data,rules:evidence.rules,profiles,titles},cov,inputs,report,{
    id:blockId(0),file:'returns',title:'Return values',unit:'function',category:'Function kind',ruleLink,
    intro:'Which values can leave a function on normal completion? Compare what the body establishes with what depends on dispatch, inputs or libraries. The bounds can include values that never occur.',
    example:'Try permitted or backTarget',setup,row,
  });
}

const setup=String.raw`
const labels={all:'All functions',explicit:'Has an expression',local:'Bounded by the body',linked:'Bounded with dispatch',
  conditional:'Bounded with contracts',symbolic:'Includes a symbolic rule',unresolved:'Still unrestricted',empty:'Only empty exits',abrupt:'No normal exit',
  safe:'Body excludes null and undefined',linkSafe:'Dispatch excludes null and undefined',typeSafe:'Contracts exclude null and undefined',
  observed:'Entered in a replay',allObserved:'Every result expression seen',unseen:'No entry recorded',
  forwards:'Only undefined with dispatch',depends:'Uses another body',guard:'Uses a stable binding test'};
const kinds={all:'All forms',ordinary:'Ordinary',async:'Async',generator:'Generator',constructor:'Constructor'};
const defaultNote='Return expressions are measured before any async adoption, iterator wrapping or constructor substitution. An empty exit contributes undefined. The normal-result bounds allow exceptions and nontermination.';
const notes={
  observed:'Original function bodies entered in the page generator or a controlled source replay. These observations test the model. The proof is independent of execution counts.',
  allObserved:'Every return expression has at least one measured evaluation. That can happen without visiting every branch, or every value allowed by the contract.',
  unseen:'No body entry was recorded by these probes. Other tests and the symbolic checks can still cover this function.',
  explicit:'Each explicit return expression has a result rule or an open classification. The function summary combines all of them with any empty exits.',
  local:'Uses ordinary expression semantics, stable bindings and the exit proof. Calls, unknown fields and inputs can return any value.',
  linked:'Includes the body analysis and assumes calls dispatch to the recorded definitions. The linked proof follows finite, normally completed invocations.',
  conditional:'Adds per-expression type contracts for selected inputs, fields, awaits and external calls. A non-null assertion or a type cast alone supplies no proof.',
  unresolved:'Even the additional contracts leave every result class possible in this abstraction. The exit proof still applies.',
  symbolic:'At least one expression is linked to a solver-checked operator pattern. Direct class membership is checked separately with finite rules.',
  empty:'The body has no explicit result. An async caller gets a promise, and a new expression receives an object.',
  abrupt:'The body cannot complete normally under the exit model.',
  forwards:'One or more return expressions occur. On normal completion every result under the dispatch assumptions is undefined.',
  guard:'A conditional check narrows an unreassigned local. Each displayed guard has a link to the source.',
  depends:'A call used to derive a result has a known implementation. Other calls remain external or unresolved.',
};
notes.safe=notes.local;notes.linkSafe=notes.linked;notes.typeSafe=notes.conditional;
const levels=['Body','With dispatch','With contracts'];
const {titles,profiles}=evidence;
const ledger=evidence.groups.flatMap(g=>g.entries.map(e=>({...e,path:g.path})));
const byId=new Map(ledger.map(e=>[e.owner,e]));
function collect(term,all=[]){
  if(!Array.isArray(term))return all;
  const [op,a]=term;
  if(['call','read','binding','where'].includes(op))all.push(term);
  if(op==='where'||op==='binding')collect(a,all);
  else if(op!=='read'&&op!=='call')term.slice(1).forEach(t=>collect(t,all));
  return all;
}
const rows=ledger.map(r=>{
  const leaves=r.returns.flatMap(e=>collect(e.value));
  const search=r.returns.map(e=>files[r.path].slice(e.start,e.end)).join(' ');
  return {...r,search,depends:leaves.some(t=>t[0]==='call'),guard:leaves.some(t=>t[0]==='where')};
});
function match(r,k){
  const [a,b,c]=r.tags,active=!!r.returns.length;
  return {all:true,explicit:active,local:active&&a!==8191,linked:active&&b!==8191,conditional:active&&c!==8191,
    symbolic:r.returns.some(e=>e.rules.some(id=>id!==null&&id>=0)),unresolved:c===8191,empty:!active&&a===1,
    abrupt:!a,safe:active&&!(a&3),linkSafe:active&&!(b&3),typeSafe:active&&!(c&3),forwards:active&&b===1,
    observed:!!r.measured,unseen:!r.measured,allObserved:active&&r.measured?.slots.every(x=>x.calls),
    depends:r.depends,guard:r.guard}[k];
}
function levelGroups(tags,rules){
  const groups=[];
  for(let i=0;i<3;i++){
    const last=groups.at(-1),mask=tags[i],id=rules?.[i];
    if(last&&last.mask===mask&&last.id===id)last.through=i;
    else groups.push({mask,id,from:i,through:i});
  }
  return groups;
}
function printLevels(target,tags,rules){
  for(const {mask,id,from,through} of levelGroups(tags,rules)){
    const level=from===through?levels[from]:from===0?through===2?'All three levels':'Body and dispatch':'Dispatch and contracts';
    target.append(node('b',level),node('span',titles[mask]));
    if(id===-1)target.append(node('span','Finite class check','small'));
    if(id===null)target.append(node('span','Unrestricted','small'));
    if(id!=null&&id>=0)target.append(link(goals[id],'Proof for rule '+(id+1)));
  }
}
function derivation(term,path,target){
  const prim=files[path],at=i=>lineAt(path,i);
  for(const [op,a,b,p,q,detail] of collect(term)){
    if(op==='call'){
      const e=byId.get(a);
      target.append(link('#owner='+a,'Call to '+owners[a]+' · f'+a),node('span',e.path+' · L'+e.line+(b?' · wrapped result':''),'small'));
    }
    if(op==='read'){
      target.append(source(path,at(p),b+' · L'+at(p)),node('code',clip(prim.slice(p,q),92)),
        node('span',a===8191?'Unrestricted at every level':'Required contract · '+titles[a],'small'),
        node('span',detail,'small'));
    }
    if(op==='where')for(const [,test,i,j] of b){
      target.append(source(path,at(i),'Stable guard · L'+at(i)),node('code',clip(prim.slice(i,j),92)));
    }
    if(op==='binding')target.append(source(path,at(p),'Local '+b+' · L'+at(p)));
  }
}
`;
const row=String.raw`
    location.append(link(row.exit,'Exit proof'),node('span',kinds[row.kind]+' · '+row.returns.length+' result expression'+(row.returns.length===1?'':'s'),'small'));
    location.append(link('uses.html#callee='+row.owner,'Find callers'));
    if(row.empty)location.append(node('span','Includes an empty exit.','small'));
    printLevels(what,row.tags);
    if(row.measured){
      const p=row.measured;
      location.append(node('span','Recorded body entries · '+fmt(p.render??0)+' in page builds · '+fmt(p.replay??0)+' in other replays','small'));
    }
    for(const [ordinal,r] of row.returns.entries()){
      const part=node('details');part.open=!!owner&&row.returns.length<=3;
      part.append(node('summary','Expression at L'+r.line),source(path,r.line,'Open source'),
        node('code',clip(content.slice(r.start,r.end),700)));
      printLevels(part,profiles[r.profile],r.rules);
      const seen=row.measured?.slots[ordinal];
      part.append(node('span',seen?.calls?'Observed in '+fmt(seen.calls)+' evaluations · '+titles[seen.tags]:'No evaluation recorded by the return probes','small'));
      derivation(r.value,path,part);
      proof.append(part);
    }
    if(!row.returns.length)proof.append(node('span',row.empty?'Bare return or end of body.':'The exit proof rules out a normal result.'));
`;
