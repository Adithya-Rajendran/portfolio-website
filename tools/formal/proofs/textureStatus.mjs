// Cache membership, release, layer availability and externally reported queue counts.
import assert from 'node:assert/strict';
import { ts, all, one, method } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { effectValue } from '../lib/control.mjs';
import { skyReplay } from '../lib/sky-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);

const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const result=n=>n.body.statements.at(-1).expression;
export function cacheClaims(source){
  const tree=source.tree(textureFile),check=method(tree,'check'),forget=method(tree,'forget');
  const [u,x]=arrows(check);
  const t=new Theory('texture-check','Prediction set differences, development errors and release of unused names');
  const dev=t.bool('dev'),pred=t.bool('predicted'),used=t.bool('used'),miss=t.bool('otherUnused'),extra=t.bool('otherUnexpected');
  const absent=predicate(u.body,{'this.used.has(n)':flag(used)});
  const unknown=predicate(x.body,{'this.predicted.has(n)':flag(pred)});
  const unused=and(pred,absent),unexpected=and(used,unknown);
  const left=or(miss,unused),right=or(extra,unexpected);
  body(source,t,u,'textures.check.unused','One predicted name, with membership in the used set supplied.');
  body(source,t,x,'textures.check.unexpected','One used name, with membership in the predicted set supplied.');
  const g=guarded(t,source,check,'textures.check',{DEV:flag(dev),'unused.length':flag(left),'unpredicted.length':flag(right)},
    'unused unexpected build left right message error return','61dedf9799147c5d9fe731af1678b61de00424134fa058805d98c7bf68827042',
    'The selected name is arbitrary. Other members of the symmetric difference are modeled independently. Calls to the logger return normally.',
    {holes:[u,x],configure(f){f.thrown=(e)=>assert.equal(e.getText(),'new Error(msg)');}});
  const differs=or(miss,extra,ne(pred,used));
  t.prove('Each missing and extra name is selected by exactly the matching set difference',
    and(eq(unused,and(pred,not(used))),eq(unexpected,and(used,not(pred))),eq(or(left,right),differs)));
  t.prove('Only development mode reports and throws on a mismatch. All other paths return the unused names',
    and(eq(g.result.fail,and(dev,differs)),occurred(g,'message error',and(dev,differs)),eq(g.did('return'),not(and(dev,differs)))));
  t.prove('Each diagnostic lists precisely the nonempty side of the difference',
    and(eq(g.did('left'),and(dev,left)),eq(g.did('right'),and(dev,right))));
  const next=t.bool('selectedName'),present=t.bool('cacheHit'),layer=t.bool('hasLayer'),texture=t.bool('texture');
  const h=guarded(t,source,forget,'textures.forget',{e:flag(present),'e.layer':flag(layer)},
    'loop lookup remove dead head stream parts dispose settle','528fd690c011fe3b18a0fb0f69596d5c8531335dfde7138001c17882fa478934',
    'One arbitrary input name, with optional cache entry and texture. The release guarantee is per visit, with normal calls, and does not assume the input list contains distinct names.',
    {step(key,f,n,pc){
      if(key==='loop')return iteration(f,n,pc,next,'name');
      if(key==='dispose'){
        assert.equal(n.expression.getText(),'e?.u.value?.dispose()');
        f.emit('release',and(pc,present,texture));
      }
    }});
  const hit=and(next,present);
  t.prove('For every requested name, only a cache hit can retire a blend, stream and head. Parts require a layered entry',
    and(eq(h.did('lookup'),next),occurred(h,'remove dead head stream',hit),eq(h.did('parts'),and(hit,layer))));
  t.prove('Optional disposal needs an existing texture on that entry and settlement runs after any list including the empty one',
    and(eq(h.did('release'),and(hit,texture)),h.once('release'),occurred(h,'settle')));
  return t;
}
export function statusClaims(source){
  const tree=source.tree(textureFile),state=method(tree,'state'),obj=result(state),quality=effectValue(obj,'quality');
  const [early,levels,at,layered,split,small]=arrows(state);
  const t=new Theory('texture-state','Resident level counts and transfer statistics');
  const atLevel=t.int('at'),query=t.int('requestedLevel'),isSplit=t.bool('split'),full=t.bool('full');
  t.assume(between(atLevel,'(- 2)',2),between(query,0,2));
  const env={'e.stream?.at':num(atLevel),'-1':num('(- 1)'),level:num(query),'e.split':flag(isSplit),'e.full':flag(full)};
  const measure=field=>predicate(field.body,env);
  const c=measure(early),d=measure(at),part=measure(split),partial=measure(small);
  const held=effectValue(quality,'resident');
  const labels=held.expression.expression.elements.map(n=>lower(n,{}).code);
  assert.deepEqual(labels,['0','1','2']);
  const counts=Object.fromEntries(['running','awaitingUpload','later.length','refinements.length','staged.size'].map(key=>{
    const x=t.int(key.replace('.','_'));t.assume(between(x,0,max));return ['this.'+key,num(x)];
  }));
  t.assume(op('<=','awaitingUpload','running'));
  const fields=['queued','running','staged'].map(name=>effectValue(obj,name));
  const [q,r,s]=fields.map(field=>lower(field,counts).code);
  const g=guarded(t,source,state,'textures.state',{},'snapshot report','1eb269854b29b9eb0654442fe4429b602bf1f23e16b0b29b4a90690edca4cc5a',
    'A stable snapshot. Level −2 represents an absent stream, −1 is the early image. A download waiting on queued uploads still belongs to running work. The counts of each Set and array are exact inputs.',
    {holes:[early,levels,layered,split,small,...fields]});
  t.prove('Queued sums both work lists, running excludes only upload waits, and staged is reported independently',
    and(g.result.ret,eq(q,plus('later_length','refinements_length')),eq(plus(r,'awaitingUpload'),'running'),
      eq(s,'staged_size'),between(r,0,'running'),between(q,0,2*max)));
  const residents=labels.map(k=>predicate(at.body,{...env,level:num(k)}));
  const total=op('+',...[c,...residents].map(b=>ite(b,1,0)));
  t.prove('Every actual stream contributes to precisely one of early or the three resident counts, with no contribution from an absent stream',
    and(eq(c,eq(atLevel,'(- 1)')),eq(d,eq(atLevel,query)),eq(total,ite(eq(atLevel,'(- 2)'),0,1))));
  t.prove('A partial image is counted in split and small together and full resolution removes only the small contribution',
    and(eq(part,isSplit),eq(partial,and(isSplit,not(full))),implies(partial,part)));
  for(const [name,n] of [['early',early],['level',at],['split',split],['small',small]])body(source,t,n,'textures.state.'+name,
    'Pointwise contribution to the filter count under the state contract.');
  source.review('Lookup and count a selected resident level',[levels],'7058380f5038da933317b41c4a0b71a298a5a6d44f8781935b2997993aad8f15',[at]);
  body(source,t,levels,'textures.state.resident','Evaluated once for each of the three distinct level constants. The comparison checks the filter for an arbitrary entry.');
  const layer=layered.body.expression;
  assert(ts.isConditionalExpression(layer));
  const isLayer=t.bool('layered');
  const selected=predicate(layer.condition,{'e.layer':flag(isLayer)});
  assert.equal(layer.whenTrue.elements.length,1);assert.equal(layer.whenFalse.elements.length,0);
  const props=layer.whenTrue.elements[0].elements[1],rgba=effectValue(props,'rgba'),parts=effectValue(props,'parts');
  source.review('Layer diagnostics and sorted status snapshots',[layered],'d4635c9804e04a4d64eb1fdeb330381c4d7e07c9a0b8feaf692cfe79400ae352',[layer.condition,rgba,parts]);
  const whole=t.bool('whole'),array=t.bool('retainingParts');
  t.prove('Only layered entries produce a diagnostic row and the two flags reflect whole image and retained parts',
    and(eq(selected,isLayer),eq(predicate(rgba,{'e.layer.whole':flag(whole)}),whole),eq(predicate(parts,{'e.layer.parts':flag(array)}),array)));
  body(source,t,layered,'textures.state.layers','Checks inclusion and Boolean data flags. The ordering of displayed indices is the default JavaScript sort order.');
  return t;
}

export function settleClaims(source){
  const tree=source.tree(textureFile);
  const t=new Theory('texture-availability','Per-entry participation in phase settlement and sky availability');
  const m=method(tree,'settle'),[filter,project]=arrows(m),sky=method(tree,'skyIn'),[test]=arrows(sky);
  const dead=t.bool('dead'),have=t.bool('hasIndex'),prefix=t.bool('allPrior'),layer=t.int('layer'),requested=t.int('requested');
  const env={'e.dead':flag(dead),'e.layer.have.has(k)':flag(have),'e.layer':num(layer),k:num(requested)};
  const g=guarded(t,source,m,'textures.settle',{},'notify','59e208ddeff4fd9d03908c84bc421290542a1b6518ca4bbebe925bb355ddaa61',
    'Evaluate the filter and layer projection for one arbitrary chandelier. Array.filter and map visit each existing element in order.',
    {holes:[filter,project]});
  const h=guarded(t,source,sky,'textures.skyIn',{},'all','e3b796733e4ed62913d16842c9008cef3178d2045d3ac4b685ac691bacdbb8b4',
    'Pointwise universal test. Ordinary Array.every skips the rest after a false result. An empty collection reports true.',
    {holes:[test]});
  for(const [n,name] of [[filter,'filter'],[project,'map'],[test,'sky']])body(source,t,n,'textures.settle.'+name,'An arbitrary entry, with membership sampled at callback execution.');
  const active=predicate(filter.body,env),value=lower(project.body,env);
  const ok=predicate(test.body,env);
  t.prove('Settlement selects only live entries and forwards their exact layer object',
    and(occurred(g,'notify'),eq(active,not(dead)),eq(value.code,layer)));
  t.prove('An arbitrary prefix remains covered if every live sky entry contains the requested index',
    and(h.result.ret,eq(and(prefix,ok),not(or(not(prefix),and(not(dead),not(have)))))));
  return t;
}

export function finishClaims(source){
  const m=method(source.tree(textureFile),'finish'),[match,ready]=arrows(m);
  const loop=one(m,ts.isForStatement,'sky pass'),[entries,indices]=all(loop,ts.isForOfStatement);
  const t=new Theory('texture-finish','Four-pass acquisition, duplicate suppression and readiness on exit');
  const round=t.int('round'),q=t.int('index'),count=t.int('queueSize'),sky=t.bool('hasSkyLayers');
  const error=t.bool('observedError'),failed=t.bool('errorAfterWait'),have=t.bool('resident'),extra=t.bool('otherWork');
  const choose=t.bool('selectedEntry'),selected=t.bool('selectedIndex');
  const same=t.bool('sameEntry'),kind=t.bool('indexedJob'),key=t.bool('sameIndex');
  const fraction=t.bool('blend'),first=t.bool('firstPresent'),second=t.bool('secondPresent');
  t.assume(between(round,0,4),between(count,0,max),between(q,'(- 1)',op('-',count,1)));
  const env={round:num(round),'skyLayers.length':flag(sky),'this.error':flag(error),'e.layer.have.has(k)':flag(have),
    q:num(q),'more.length':flag(extra)};
  const gate=predicate(loop.condition,env);
  const asyncFailure=faults(t,'pending wait');
  const g=guarded(t,source,m,'textures.finish',env,
    'pending refs rounds sample entries indices search splice request increment wait final summary','3874336666596a1522aa0b2559e2cc99dd60377981f2a4fb2f144edf24773344',
    'A selected round and an arbitrary element of each inner traversal, with all other pending requests summarized by a flag. The last observed error after waiting includes possible later rounds. Synchronous helpers complete normally. Either wait can reject.',
    {holes:[loop.condition,match,ready],configure(f){f.thrown=(e,pc)=>{assert.equal(e.getText(),'this.error');f.emit('throw',pc);};},
      step(action,f,n,pc){
        if(action==='rounds')return iteration(f,n,pc,gate,'round');
        if(action==='entries')return iteration(f,n,pc,choose,'observe layer');
        if(action==='indices')return iteration(f,n,pc,selected,'observe slot');
        if(action==='request')f.set('more.length',flag(true),pc);
        if(action==='wait')f.set('this.error',flag(failed),pc);
        return asyncFailure.step(action,f,n,pc);
      }});
  const pending=not(asyncFailure.failed.pending),pass=and(pending,lt(round,4),sky,not(error));
  const need=and(pass,choose,selected,not(have)),more=and(pass,or(extra,need)),exit=and(pending,not(and(more,asyncFailure.failed.wait)));
  const atExit=ite(more,failed,error);
  t.prove('The pass runs only after the initial wait with a sky, no error and an index below four',
    and(eq(g.did('sample'),pass),implies(pass,and(lt(round,plus(round,1)),op('<=',plus(round,1),4)))));
  t.prove('Resident slots are skipped. Each missing slot requests a load and removes only a matching queued job',
    and(occurred(g,'search request increment',need),eq(g.did('splice'),and(need,op('>=',q,0))),
      implies(g.did('splice'),between(q,0,op('-',count,1)))));
  t.prove('Another wait requires new work. With an empty pass the method reaches the coverage check without another wait',
    and(eq(g.did('wait'),more),occurred(g,'final summary',and(exit,sky))));
  t.prove('The method propagates rejected waits and throws the observed load error after computing coverage',
    and(eq(g.did('throw'),and(exit,atExit)),eq(g.result.fail,or(not(exit),atExit))));
  const identifies=predicate(match.body,{'job.entry === e':flag(same),"'k' in job":flag(kind),'job.k === k':flag(key)});
  const covered=predicate(ready.body,{'e.layer.have.has(i)':flag(first),f:flag(fraction),'e.layer.have.has(j)':flag(second)});
  body(source,t,match,'textures.finish.deferred','First match uses object identity, the indexed-job variant and index equality.');
  body(source,t,ready,'textures.finish.coverage','Array.every of the current coverage predicate. The current phase is sampled again after the waits.');
  t.prove('Deferred matching requires the same object, indexed variant and exact slot',
    eq(identifies,and(same,kind,key)));
  t.prove('Final coverage requires the first layer and a second one exactly when blending',
    eq(covered,and(first,or(not(fraction),second))));
  t.cover('For general phase sources, successfully reaching the four-pass cap alone does not imply readiness',
    and(eq(round,4),g.did('summary'),not(covered),not(g.result.fail)));
  assert.equal(entries.expression.getText(),'skyLayers');
  assert.equal(indices.expression.getText(),'f ? [i, j] : [i]');
  return t;
}

export function skyLimit(source){
  const tree=source.tree(textureFile),methodNode=method(tree,'finish');
  const loop=one(methodNode,ts.isForStatement,'rounds');
  const [entries,slots]=all(loop,ts.isForOfStatement);
  assert.equal(loop.initializer.getText(),'let round = 0');assert.equal(loop.incrementor.getText(),'round++');
  assert.equal(entries.expression.getText(),'skyLayers');
  const t=new Theory('texture-sky-limit','Successful acquisition for a moving sky with at most three source slots');
  const n=t.int('sourceSlots'),i=t.int('first'),j=t.int('second'),f=t.bool('blending');
  t.assume(between(n,1,3),between(i,0,op('-',n,1)),between(j,0,op('-',n,1)));
  const covered=Array.from({length:3},(_,k)=>t.bool('allResident'+k));
  for(const [k,x] of covered.entries())t.assume(implies(op('>=',k,n),x));
  const syntax=slots.expression;
  assert(ts.isConditionalExpression(syntax));
  const env={f:flag(f),i:num(i),j:num(j)};
  const choose=predicate(syntax.condition,env);
  const member=(list,k)=>{
    assert(ts.isArrayLiteralExpression(list));
    return or(...list.elements.map(element=>eq(lower(element,env).code,k)));
  };
  const request=covered.map((_,k)=>ite(choose,member(syntax.whenTrue,k),member(syntax.whenFalse,k)));
  const missing=or(...covered.map((ok,k)=>and(not(ok),request[k])));
  const after=covered.map((ok,k)=>or(ok,request[k]));
  const count=a=>op('+',...a.map(x=>ite(x,1,0)));
  const loaded=(a,index)=>or(...a.map((x,k)=>and(eq(index,k),x)));
  t.prove('The actual requested slot list contains the first index and exactly the needed secondary index',
    and(...request.map((r,k)=>eq(r,or(eq(k,i),and(f,eq(k,j)))))));
  t.prove('Every successful nonempty pass strictly increases the number of slots resident on all sky entries',
    and(implies(missing,lt(count(covered),count(after))),op('<=',count(after),3),
      ...covered.map((x,k)=>implies(x,after[k]))));
  t.prove('An empty pass already has the sampled primary and any required secondary layer',
    implies(not(missing),and(loaded(covered,i),implies(f,loaded(covered,j)))));
  const round=t.int('round');
  t.assume(between(round,0,4));
  const tested=predicate(loop.condition,{round:num(round),'skyLayers.length':flag(true),'this.error':flag(false)});
  t.prove('The loop still performs a readiness check after three successful nonempty passes',
    implies(eq(round,3),tested));
  t.prove('The resident count dominates the round number initially and after every successful nonempty round',
    and(implies(eq(round,0),op('<=',round,count(covered))),
      implies(and(tested,op('<=',round,count(covered)),missing),op('<=',plus(round,1),count(after)))));
  t.prove('The fourth pass must be empty when the success invariant holds, even if time changed between the waits',
    implies(and(eq(round,3),op('<=',round,count(covered))),not(missing)));
  t.cover('A change of desired index can force one more pass',and(eq(round,2),eq(n,3),eq(count(covered),2),missing));
  return t;
}
export async function textureStatus(source){
  const t=skyLimit(source);t.facts=await skyReplay(source);
  return [cacheClaims(source),statusClaims(source),settleClaims(source),finishClaims(source),t];
}
