// Atomic publication, prefix induction and asynchronous error paths in the refinement workers.
import assert from 'node:assert/strict';
import { ts, all, one, method, call } from '../lib/source.mjs';
import { Theory, and, or, eq, op, not, between, implies } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { refinementReplay } from '../lib/refinement-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

export function refineClaims(source){
  const tree=source.tree(textureFile),node=method(tree,'refine');
  const t=new Theory('texture-refine','Layered and single-texture replacements, early exits and release of temporary arrays');
  const layered=t.bool('layered'),built=t.bool('allocated'),stale=t.bool('stale'),closed=t.bool('closedAtCatch');
  const ready=t.bool('decoded'),failed=t.bool('failedEarlier'),late=t.bool('failedAfterDrain'),stage=t.bool('canStage');
  const match=t.bool('installedSameTexture'),n=t.int('layers'),k=t.int('k'),have=t.int('have'),detail=t.int('detail'),highest=t.int('max');
  t.assume(between(n,1,max),between(k,0,n),between(have,0,n),between(highest,0,2),between(detail,0,highest),
    implies(eq(k,0),not(failed)));
  const rejected=faults(t,'readLayer placeLayer batch drain install readSingle upload');
  const env={'entry.layer':flag(layered),failed:flag(failed),t:flag(ready),n:num(n),k:num(k),'this.canStage()':flag(stage),
    'stale()':flag(stale),'replacement.layer.have.size':num(have),'replacement.u.value':flag(built),'entry.u.value':flag(match),
    'this.disposed':flag(closed),'stream.sources[0].max':num(highest),detail:num(detail)};
  const loop=one(node,ts.isForStatement,'layer induction');
  const condition=predicate(loop.condition,env),last=plus(k,1);
  const full=one(node,n=>ts.isBinaryExpression(n)&&n.left.getText()==='entry.full','full resolution').right;
  const value=predicate(full,env);
  const actions='stale layer temp list error loop readLayer placeLayer batch clear drain install format transfer dead wait dispose readSingle upload set full fail warn';
  const g=guarded(t,source,node,'textures.refine',env,actions,'9830676e11f1cdba42958d47e884df814af8e8c1e36b709c198b919380c85705',
    'One arbitrary layer after a normal prefix, with later completions summarized by the post-wait failure, have-set size and staleness observations. Single-image identity is sampled after upload. Reads, queueing, waits and install can reject. Synchronous cleanup, caught upload promises and ordinary field writes complete normally.',
    {holes:[loop.condition,full],configure(f){f.thrown=(e,pc)=>{assert.equal(e.getText(),'failed');f.emit('throw',pc);};},
      step(key,f,n,pc){
        if(key==='loop')return iteration(f,n,pc,condition,'selected layer');
        if(key==='drain')f.set('failed',flag(late),pc);
        if(key==='transfer')f.set('replacement.u.value',flag(false),pc);
        return rejected.step(key,f,n,pc);
      }});
  const err=rejected.failed,slot=lt(k,n),go=and(layered,slot);
  const read=and(go,not(failed)),place=and(read,not(err.readLayer),ready);
  const batch=and(place,not(err.placeLayer),lt(last,n),not(stage));
  const drain=and(layered,or(not(slot),and(place,not(err.placeLayer),not(and(batch,err.batch)))));
  const install=and(drain,not(err.drain),not(late),not(stale),eq(have,n),built);
  const transfer=and(install,not(err.install));
  const single=and(not(layered),not(err.readSingle),ready);
  const published=or(transfer,and(single,not(err.upload),match));
  const failedStep=or(and(go,failed),and(read,err.readLayer),and(place,err.placeLayer),and(batch,err.batch),
    and(drain,or(err.drain,late)),and(install,err.install),and(not(layered),err.readSingle),and(single,err.upload));
  t.prove('At each selected prefix the worker stops on earlier failure or missing decode, and drains a full batch only before another layer',
    and(eq(g.did('readLayer'),read),eq(g.did('placeLayer'),place),eq(g.did('batch'),batch),eq(g.did('clear'),and(batch,not(err.batch)))));
  t.prove('A successful iteration advances by one and the exhausted prefix cannot start another layer',
    and(eq(condition,slot),implies(condition,and(between(last,1,n),lt(k,last),lt(op('-',n,last),op('-',n,k))))));
  t.prove('The layered path waits for the suffix before a complete, current, allocated set can be installed',
    and(eq(g.did('drain'),drain),eq(g.did('install'),install),occurred(g,'format transfer',transfer)));
  const dispose=and(layered,built,not(transfer));
  t.prove('Every temporary entry is marked dead. Remaining ownership forces a wait and exactly one disposal even on early exit',
    and(eq(g.did('dead'),layered),occurred(g,'wait dispose',dispose),g.once('dispose'),not(and(g.did('dispose'),g.did('transfer')))));
  t.prove('Single uploads require a decoded image and confirm the exact texture identity before advancing detail',
    and(eq(g.did('readSingle'),not(layered)),eq(g.did('upload'),single),eq(g.did('set'),published)));
  t.prove('Published detail and the full flag are updated together. Only the maximum level is full',
    and(eq(g.did('full'),published),implies(published,eq(value,eq(detail,highest)))));
  t.prove('Every modeled failure is caught, a live room records the failed level, and a closed room suppresses the warning',
    and(g.result.done,occurred(g,'fail warn',and(failedStep,not(closed))),not(and(g.did('fail'),published))));
  const cb=arrows(node).find(c=>c.parameters[0]?.name.getText()==='error');
  const caught=guarded(t,source,cb,'textures.refine.uploadFailure',{},'failure','e18c24b24c085cfb28570ee0f1aa43bdc97a5bcb93ba615536284c4df5df735b',
    'The rejection callback records the reason on normal entry. The tests in the caller use its truthiness.');
  t.prove('A layer upload rejection writes the pending failure before returning',occurred(caught,'failure'));
  t.cover('An obsolete but complete replacement is released without publishing a new level',
    and(drain,stale,eq(have,n),not(late),g.did('dispose'),not(g.did('set')),rejected.clear));
  return t;
}
export function workerClaims(source){
  const node=method(source.tree(textureFile),'work');
  const t=new Theory('texture-work','Deferred tail jobs, missing layers and completion after shutdown');
  const layer=t.bool('hasLayerIndex'),closed=t.bool('closedAtCompletion'),matches=t.bool('installedIdentity');
  const index=t.int('index'),n=t.int('totalLayers'),failed=t.int('failedBefore'),have=t.int('presentBefore');
  t.assume(between(n,1,max),between(index,0,op('-',n,1)),between(failed,0,n),between(have,0,n),lt(plus(failed,have),n));
  const [put,missing,arrived,cancel]=arrows(node);
  const g=guarded(t,source,node,'textures.work',{"'k' in job":flag(layer)},'entry tail select layer','57c4e07174a6f71e3b473378024d860b2724ea61affee407d0bfc5b4e50807f2',
    'Promise chaining is native. The presence of the k property selects a layer even when its value is zero.',
    {holes:[put,missing,arrived,cancel]});
  t.prove('Deferred execution submits exactly one chain by job variant including layer zero',
    and(g.result.ret,eq(g.did('tail'),not(layer)),occurred(g,'select layer',layer)));
  const rejected=t.bool('placementRejected');
  const full=put.body.statements[1].expression.right;
  const p=guarded(t,source,put,'textures.work.tail',{},'await full','c3c8575c2792fb4d7b7a906dc9c60cbd1a7a0e7ea58c8d0665d4771cdaa5e072',
    'The finished flag compares texture identity only after the placement promise resolves.',
    {holes:[full],step(key,f,n,pc){if(key==='await')return f.mayThrow(n,pc,rejected,'upload rejection');}});
  const assigned=predicate(full,{'entry.u.value':flag(matches),t:flag(true)});
  t.prove('A rejected tail placement blocks the full flag, and a fulfilled one reports actual ownership',
    and(eq(p.result.fail,rejected),eq(p.did('full'),not(rejected)),eq(assigned,matches)));
  const h=guarded(t,source,missing,'textures.work.tailError',{'this.disposed':flag(closed)},'release warn','5fba69a00b0631bbe463c41c13ec3584fdba4a6d0b1873ef381a38e3bff44fe2',
    'On rejection of either load or placement, the handler frees the head only if the room is still live.');
  t.prove('Tail failure clears the partial head and reports only while the room remains live',
    occurred(h,'release warn',not(closed)));
  assert.equal(arrived.body.expression.getText(),'this.afterDownload');
  const invoke=call(arrived,'this.placeLayer');
  assert.equal(invoke,arrived.body.arguments[0]);
  assert.equal(invoke.arguments.length,3);
  const layerIndex=lower(invoke.arguments[1],{k:num(index)});
  source.review('Place the requested layer under the upload tracker',[arrived],'572183df7e236b917563e45e835af98f5dcca98197ed5d2eb012bd02f93f4709',[invoke.arguments[1]]);
  body(source,t,arrived,'textures.work.placeLayer','The callback forwards the layer index unchanged to placement and returns the tracker promise.');
  t.prove('The actual success handler forwards the same in-range layer to placement',
    and(eq(layerIndex.code,index),between(layerIndex.code,0,op('-',n,1))));
  const counter=plus(failed,1);
  const c=guarded(t,source,cancel,'textures.work.layerError',{'this.disposed':flag(closed),'layer.have.size':num(have),
    'layer.failed.size':num(counter),'layer.n':num(n)},'warn mark clear settle','3bd2b1de5952619af9db8450adae4dc8c9cb202934f2b5ddbe6ad5906d50a60b',
    'The failed layer is outstanding, belongs to neither set, and the existing sets are disjoint. Counts are sampled after insertion.');
  t.prove('A closed room ignores layer failure. A live one records it and resettles its phases',
    occurred(c,'warn mark settle',not(closed)));
  t.prove('Failure releases the partial array only for the final outstanding layer',
    and(op('<=',plus(counter,have),n),eq(c.did('clear'),and(not(closed),eq(plus(failed,have),op('-',n,1))))));
  t.cover('An unsuccessful first layer can also be the last outstanding layer',and(eq(index,0),c.did('clear')));
  return t;
}

export async function textureRefine(source){
  const t=refineClaims(source);
  t.facts=await refinementReplay(source);
  return [t,workerClaims(source)];
}
