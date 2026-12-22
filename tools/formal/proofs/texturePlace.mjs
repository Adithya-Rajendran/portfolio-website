// Initial and staged 2D and array uploads, storage failure, queue ownership and completion callbacks.
import assert from 'node:assert/strict';
import { ts, all, one, method, local, call } from '../lib/source.mjs';
import { Theory, and, or, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';

import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const finish=(t,source,n,label,code,note)=>{
  assert.equal(n.body.getText(),code);source.account(t,n,label,'shape',{notes:note});
};
const rhs=(node,key)=>one(node,n=>ts.isBinaryExpression(n)&&n.left.getText()===key,key).right;
const abi='Ordinary texture fields, new objects and successful cleanup. The renderer can throw at initialization. A resolved direct call assumes put completes normally, checked separately. The queued callbacks have their own contracts.';
function boundedAniso(t,node){
  const requested=t.real('requested'),maximum=t.real('maximum');
  t.assume(op('<=','1.0',requested),op('<=','1.0',maximum));
  const value=lower(node,{'entry.aniso':real(requested),'this.maxAniso':real(maximum)}).code;
  return and(between(value,'1.0',maximum),eq(value,ite(lt(requested,maximum),requested,maximum)));
}
export function putClaims(source){
  const tree=source.tree(textureFile),m=method(tree,'put'),update=arrows(m)[0],aniso=rhs(m,'t.anisotropy');
  const t=new Theory('texture-put','Immediate upload, anisotropy limits and ownership on initialization failure','QF_LIRA');
  const disposed=t.bool('closed'),dead=t.bool('dead'),panorama=t.bool('panorama'),failure=t.bool('initializeThrows');
  const env={'this.disposed':flag(disposed),'entry.dead':flag(dead),'entry.panorama':flag(panorama)};
  const g=guarded(t,source,m,'textures.put',env,'discard repeat limit release init failed install uploads','e2b273ca858087e415142d9740c7bc46ecd05c7b73eddf6642f492400c2a3d00',abi,
    {holes:[update,aniso],step(key,f,n,pc){if(key==='init')return f.mayThrow(n,pc,failure,'initialization');}});
  const stale=or(disposed,dead),active=not(stale),success=and(active,not(failure));
  t.prove('Closed or retired entries immediately release the incoming texture and skip initialization',
    and(eq(g.did('discard'),stale),occurred(g,'limit release init',active)));
  t.prove('Repeat wrapping follows panorama mode and anisotropy cannot exceed renderer capability',
    and(eq(g.did('repeat'),and(active,panorama)),boundedAniso(t,aniso)));
  t.prove('Failure releases exactly once and propagates. Only a successful initialization installs and counts the upload',
    and(eq(g.did('failed'),and(active,failure)),eq(g.result.fail,and(active,failure)),
      occurred(g,'install uploads',success),not(and(g.did('discard'),g.did('failed')))));
  const mip=t.bool('hasNextMip');
  const release=guarded(t,source,update,'textures.put.release',{},'loop drop','b6f321797d4e24b7e9e4dd65f831f3823d0cc249656afd2beff1c4d64c0e5b02',
    'One arbitrary mip of the texture on update. The callback drops the CPU reference to its data.',
    {step(key,f,n,pc){if(key==='loop')return iteration(f,n,pc,mip,'visited level');}});
  t.prove('On texture update each visited mip is dropped once',and(eq(release.did('drop'),mip),release.once('drop')));
  const drop=v(tree,'drop');
  const setter=call(drop,'Reflect.set');
  assert.deepEqual(setter.arguments.map(a=>a.getText()),['m',"'data'",'null']);
  finish(t,source,drop,'textures.drop',"{ Reflect.set(m, 'data', null); }",
    'Uses the data setter on the mip descriptor. A non-writable property could reject the update.');
  return t;
}
export function placeClaims(source){
  const m=method(source.tree(textureFile),'place');
  const [copy,register,rows,canceled,drop,done]=arrows(m);
  const t=new Theory('texture-place','Single-image staging decisions and terminal callbacks','QF_LIRA');
  const paced=t.bool('paced'),format=t.bool('supported'),handle=t.bool('handle'),disposed=t.bool('closed');
  const dead=t.bool('dead'),pan=t.bool('panorama'),failure=t.bool('initError'),mip=t.bool('hasNextMip');
  const env={format:flag(format),null:flag(false),'this.disposed':flag(disposed),'entry.dead':flag(dead),'entry.panorama':flag(pan),
    'this.paced()':flag(paced),tex:flag(handle)};
  const aniso=rhs(m,'t.anisotropy');
  const g=guarded(t,source,m,'textures.place',env,
    'format put direct repeat limit levels mark init failed loop release query discard reject enqueue','b28395a67195434935809a882469b8dff39018a17c244774dd7675fa84d42c69',abi,
    {holes:[aniso,copy,register],step(key,f,n,pc){
      if(key==='init')return f.mayThrow(n,pc,failure,'initialize');
      if(key==='loop')return iteration(f,n,pc,mip,'selected level');
    }});
  const attempt=and(format,not(disposed),not(dead),paced),stored=and(attempt,not(failure));
  const queued=and(stored,handle),missing=and(stored,not(handle));
  t.prove('Paced staging requires an eligible format and live image. Every other case takes the direct path',
    and(occurred(g,'put direct',not(attempt)),occurred(g,'limit levels mark init',attempt),eq(g.did('repeat'),and(attempt,pan)),boundedAniso(t,aniso)));
  t.prove('An initializer error causes release and rethrow before any storage query',
    and(eq(g.result.fail,and(attempt,failure)),eq(g.did('failed'),g.result.fail),eq(g.did('query'),stored)));
  t.prove('Local mip references are cleared after initialization. Missing storage releases and rejects before queuing',
    and(eq(g.did('release'),and(stored,mip)),occurred(g,'discard reject',missing),eq(g.did('enqueue'),queued)));
  t.prove('Direct placement, rethrow, no-storage rejection and enqueuing are disjoint and exhaustive',
    eq(op('+',...[g.did('direct'),g.result.fail,g.did('reject'),g.did('enqueue')].map(p=>ite(p,1,0))),1));
  finish(t,source,copy,'textures.place.copy','({ width, height, data })','Copies each mip descriptor before releasing its original CPU data reference.');
  const h=guarded(t,source,register,'textures.place.register',{},'add','acd2a03a469c85bcb61717b46ae432361015fe979b7f0a82c07e9907b2287de9',
    'A native Promise executor synchronously registers the closures with the upload queue.',{holes:[rows,canceled,drop,done]});
  const mark=call(rows,'this.rows');
  assert.equal(mark,rows.body);assert.equal(mark.arguments.length,5);
  const i=t.int('mipIndex');t.assume(between(i,0,max));
  source.review('Stage 2D rows for an enumerated mip',[rows],'7f074c755b25d47d37d4c6eb677106122698b04f87eac3556669fe3650e96cc0',[mark.arguments[2]]);
  body(source,t,rows,'textures.place.rows','The array map index determines the mip level. Each band is proved separately.');
  t.prove('Every registration submits one queue entry, with the exact mip index passed to the 2D row producer',
    and(occurred(h,'add'),h.once('add'),eq(lower(mark.arguments[2],{i:num(i)}).code,i)));
  const retired=t.bool('retiredByPump'),stale=t.bool('staleByPump');
  const skip=predicate(canceled.body,{'entry.dead':flag(retired),'stale?.()':flag(stale)});
  body(source,t,canceled,'textures.place.canceled','A missing staleness callback has the same truth value as false. The dead predicate is sampled at pump time.');
  t.prove('Retirement or current staleness cancels the queued upload',eq(skip,or(retired,stale)));
  const e=t.bool('truthyError');
  const d=guarded(t,source,drop,'textures.place.drop',{e:flag(e)},'release reject resolve','7ef03beba57f48a521dbe68f4db7333fb84d8ffa018994f2080cac9865ad811f',
    'Queue drop accepts a possible error. A falsy reason resolves the promise after disposal.');
  const c=guarded(t,source,done,'textures.place.done',{},'install count resolve','0a922792d82c69717b3d9439a9f6caf600057f778c62d211a7c71d0a2e716079',
    'On successful completion install returns normally and the queue invokes no other terminal callback for this entry.');
  t.prove('A dropped upload always disposes, then rejects only on a truthy error. Success installs, counts and resolves',
    and(occurred(d,'release'),eq(d.did('reject'),e),eq(d.did('resolve'),not(e)),occurred(c,'install count resolve')));
  return t;
}

export function layerPlacement(source){
  const m=method(source.tree(textureFile),'placeLayer'),[rows,register,cancel,drop,done]=arrows(m);
  const t=new Theory('texture-array-place','Array upload admission and staging key ownership');
  const closed=t.bool('closed'),dead=t.bool('retired'),present=t.bool('present'),busy=t.bool('alreadyStaged');
  const paced=t.bool('paced'),whole=t.bool('rgba'),supported=t.bool('block'),allocated=t.bool('allocated'),handle=t.bool('hasHandle');
  const failure=t.bool('rendererThrows');
  const fmt=v(m,'format'),tex=v(m,'tex');
  const env={'this.disposed':flag(closed),'entry.dead':flag(dead),'layer.have.has(k)':flag(present),
    'this.staging.has(key)':flag(busy),'this.paced()':flag(paced),'layer.whole':flag(whole),
    'this.glFormat(lt)':flag(supported),null:flag(false),'entry.u.value':flag(allocated),
    'this.handle(entry.u.value)':flag(handle),tex:flag(false)};
  env.format=lower(fmt,env);
  const g=guarded(t,source,m,'textures.placeLayer',env,
    'layer closed duplicate format build mark update init handle put direct reserve steps enqueue','28cfa9c031635190b3300898ff67be7e611659bc1391e33ee80cdd631cbfe6d1',
    'The staging key is sampled before the synchronous reservation. layer whole means RGBA, which uses direct upload. layered establishes entry.u.value. An initializer may throw. Queue setup and ordinary field reads complete normally.',
    {holes:[fmt,tex,register,rows],step(key,f,n,pc){
      if(key==='build')f.set('entry.u.value',flag(true),pc);
      if(key==='init')return f.mayThrow(n,pc,failure,'renderer initialization');
      if(key==='handle')f.set('tex',f.read(tex),pc);
    }});
  const inactive=or(closed,dead),live=not(inactive),duplicate=or(present,busy),start=and(live,not(duplicate));
  const eligible=and(start,paced,not(whole),supported),needs=and(eligible,not(allocated));
  const reject=and(needs,failure),stored=and(eligible,not(reject),handle);
  t.prove('Disposed or retired work returns first. Completed and in-flight layers are each skipped before conversion',
    and(eq(g.did('closed'),inactive),eq(g.did('duplicate'),and(live,duplicate)),eq(g.did('format'),start)));
  t.prove('Only the first staged block image allocates texture storage. Failed initialization cannot reserve a key',
    and(occurred(g,'build mark update init',needs),eq(g.result.fail,reject),implies(reject,not(g.did('reserve')))));
  t.prove('Every admitted layer with storage reserves its key and enqueues exactly once. The remainder uses direct upload',
    and(occurred(g,'reserve steps enqueue',stored),g.once('reserve'),g.once('enqueue'),occurred(g,'put direct',and(start,not(reject),not(stored)))));
  const rr=call(rows,'this.rows');
  assert.equal(rr,rows.body);assert.equal(rr.arguments.length,6);
  const k=t.int('layerIndex'),i=t.int('mipLevel'),n=t.int('layers');
  t.assume(between(n,1,max),between(k,0,op('-',n,1)),between(i,0,max));
  source.review('Array row callback preserves the current layer and mip independently',[rows],'74fa0c1b5377b523be298fbbd2548e30c327f8be905a91e784924af259f5ec6b',[rr.arguments[2],rr.arguments[5]]);
  body(source,t,rows,'textures.placeLayer.rows','The enumerated mip and captured array layer use independent integer positions.');
  const positions={i:num(i),k:num(k)};
  const build=guarded(t,source,register,'textures.placeLayer.register',{},'add','2da0555bff7b363304dfa1dba63c98113ecc4b397ccd2ef47794c16ea7efee17',abi,{holes:[cancel,drop,done]});
  t.prove('The registered array step forwards the mip level and the distinct array coordinate',
    and(occurred(build,'add'),eq(lower(rr.arguments[2],positions).code,i),eq(lower(rr.arguments[5],positions).code,k)));
  const retiring=t.bool('deadAtPump'),error=t.bool('truthyError');
  const stale=predicate(cancel.body,{'entry.dead':flag(retiring)});
  body(source,t,cancel,'textures.placeLayer.canceled','Retirement is read again when the queue tries to run the step.');
  const h=guarded(t,source,drop,'textures.placeLayer.drop',{e:flag(error)},'unlock fail ok','ec17858c11d7caf69620c66c84d4830abfdcb660080de20d219908760e9e7af4',
    'Invoked once for a dropped array step. Any truthy error rejects and all other reasons resolve.');
  t.prove('Cancellation follows entry retirement. Each dropped step frees its key and resolves or rejects exclusively',
    and(eq(stale,retiring),occurred(h,'unlock'),eq(h.did('fail'),error),eq(h.did('ok'),not(error))));
  const have=t.int('haveBefore'),failed=t.int('failedBefore');
  t.assume(between(have,0,n),between(failed,0,n),lt(plus(have,failed),n));
  const counts={'layer.have.size':num(plus(have,1)),'layer.failed.size':num(failed),'layer.n':num(n)};
  const d=guarded(t,source,done,'textures.placeLayer.done',counts,'unlock add count clear settle ok','310eeb92d89000d186d4a4744339d69a2fa5031220046e891d3468ca101a3b14',
    'The completed slot is new and absent from the failed set. Counts are measured after insertion. Queue steps enter one terminal callback.');
  t.prove('Completion frees the key, counts and publishes the layer, and clears the partial array exactly on the last outstanding slot',
    and(occurred(d,'unlock add count settle ok'),eq(d.did('clear'),eq(plus(have,failed),op('-',n,1)))));
  return t;
}

export function texturePlace(source){return [putClaims(source),placeClaims(source),layerPlacement(source)];}
