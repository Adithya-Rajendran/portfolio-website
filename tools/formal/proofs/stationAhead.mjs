// Background shader scheduling under movement, visibility, cancellation and reentry.
import assert from 'node:assert/strict';
import { ts, all, one, local, fn, fragment } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, ite, implies, between } from '../lib/logic.mjs';
import { num, flag, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { outcome, union } from '../lib/control.mjs';
import { stationFile } from './handoff.mjs';
import { roomNames, contentFile } from './routes.mjs';
import { warmReplay } from '../lib/warm-replay.mjs';

const body=(tree,k)=>local(tree,k).initializer;
const arrows=node=>all(node,ts.isArrowFunction);
const choices=(id,values)=>values.reduceRight((v,x,i)=>ite(eq(id,i),x,v),values[0]);
const ready='One arbitrary pass through the loop. An unsettled wait has no liveness guarantee. Timer delivery, normal map and set operations, and ordinary synchronous hooks are assumed.';
export function warmGate(source){
  const t=new Theory('hidden-work','Background work eligibility, yielding and cancellation','QF_LIRA');
  const tree=source.tree(stationFile),power=body(tree,'lowPower'),can=body(tree,'canWarm');
  const room=t.bool('loaded'),active=t.bool('active'),hidden=t.bool('hidden'),busy=t.bool('busy'),save=t.bool('saveData');
  const min=t.real('minimum'),scale=t.real('scale'),tier=t.int('tier');
  t.assume(between(tier,0,1));
  const low=t.bool('power',predicate(power.body,{'gov.tier':num(tier),'gov.scale':real(scale),'gov.min':real(min)}));
  const allowed=t.bool('canWarm',predicate(can.body,{room:flag(room),active:flag(active),hidden:flag(hidden),busy:flag(busy),
    'lowPower()':flag(low),'saveData()':flag(save)}));
  const scarce=and(eq(tier,1),op('<=',scale,op('+',min,'0.001')));
  t.prove('Background work needs a hidden active tab, an idle loaded room, adequate power and no data-saving request',
    and(eq(low,scarce),eq(allowed,and(room,not(busy),active,hidden,not(scarce),not(save)))));
  for(const [n,key] of [[power,'lowPower'],[can,'canWarm']])source.account(t,n,key,'body',{notes:'Finite real scales and a binary tier. Connection policy is observed at the time of the call.'});
  const before=t.bool('alreadyAborted'),after=t.bool('abortedAfterTask'),again=t.bool('stillAllowed'),rejected=t.bool('taskFailure');
  t.assume(implies(before,after));
  const step=fn(tree,'warmStep'),loop=one(step,ts.isForStatement,'yield loop');
  assert(!loop.initializer&&!loop.condition&&!loop.incrementor);
  const f=guarded(t,source,step,'warmStep',{'signal.aborted':flag(before),'canWarm()':flag(allowed)},
    'loop clear task explain timer','dfadb19c1eaa4c7e903374247fe0ff4b4a701e6ef4583213e07f031d0bb7f59e',ready+' Each iteration may observe a new eligibility value after the await. A rejection of the code import or task is explicit.',
    {configure(f){f.thrown=e=>assert.equal(e.getText(),'signal.reason');},step(k,f,n,pc){
      if(k==='loop'){
        const b=f.walk(n.statement,pc);assert.equal(b.stop,'false');
        return outcome(union(b.next,b.skip),b.ret,b.fail);
      }
      if(k==='task'){
        f.set('canWarm()',flag(again),pc);f.set('signal.aborted',flag(after),pc);
        return f.mayThrow(n,pc,rejected,'task rejection');
      }
    }});
  const attempt=and(not(before),allowed);
  t.prove('An aborted pass fails immediately. An ineligible pass records and waits. An eligible pass yields once',
    and(occurred(f,'clear task',attempt),occurred(f,'timer explain',and(not(before),not(allowed))),f.once('task')));
  t.prove('A permit returns only after the task succeeds, eligibility is rechecked and the signal is still live',
    and(eq(f.result.ret,and(attempt,not(rejected),again,not(after))),eq(f.result.fail,or(before,and(attempt,rejected)))));
  const handler=one(step,ts.isArrowFunction,'wake fallback');
  assert.equal(handler.body.getText(),'{ wake = done; setTimeout(done, 1000); }');
  source.account(t,handler,'warmWake','shape',{notes:'The same resolver handles explicit wake and a one-second fallback. Repeated Promise resolution follows standard JavaScript semantics.'});
  return t;
}

export function aheadPolicy(source){
  const t=new Theory('warm-ahead','Background room selection, retries and ownership of cancellation');
  const tree=source.tree(stationFile),node=fn(tree,'warmAhead'),loop=one(node,ts.isForStatement,'warm-ahead loop');
  const enabled=t.bool('queryEnabled'),mobile=t.bool('mobile'),existing=t.bool('alreadyRunning'),skip=t.bool('skipped');
  const id=t.bool('hasNext'),cancel=t.bool('abortedBeforeStep'),permit=t.bool('stepResolved'),changed=t.bool('nextChanged');
  const code=t.bool('moduleAvailable'),fail=t.bool('warmRejected'),abort=t.bool('abortedAtCatch'),owner=t.bool('ownsSlot');
  const enter=predicate(loop.condition,{id:flag(id),'signal.aborted':flag(cancel)});
  t.assume(implies(cancel,abort));
  const env={"Q.has('warm')":flag(enabled),mobile:flag(mobile),ahead:flag(existing),"SKIP.has('warm')":flag(skip),
    'await warmStep(signal).then(() => true, () => false)':flag(permit),'id !== (room && nextRooms(room)[0])':flag(changed),
    w:flag(code),'signal.aborted':flag(abort),'ahead === run':flag(owner)};
  const f=guarded(t,source,node,'warmAhead',env,'controller publish iterate module start error warn known release',
    'ab839a66f469ee25d484e7361ba718c181ab2e1d9f3a943a16f8b1a51b14bf88',ready+' The current room may change across an await. Aborting after a permit is possible. A fetch receives the signal and may reject. The final slot comparison is independent.',
    {holes:[loop.condition],step(k,f,n,pc){
      if(k==='iterate'){
        const [yes]=f.condition(pc,enter,n,'room pending');
        const b=f.walk(n.statement,yes);
        assert.equal(b.fail,'false');assert.equal(b.ret,'false');
        return outcome(pc);
      }
      if(k==='start')return f.mayThrow(n,pc,fail,'warmRoom rejection');
    }});
  const launch=and(enabled,not(skip),not(existing),not(mobile)),go=and(launch,id,not(cancel),permit,not(changed));
  const build=and(go,code),error=and(build,fail,not(abort));
  t.prove('Automatic warming launches only when requested, permitted, nonmobile and without another run',
    and(occurred(f,'controller publish iterate',launch),f.once('controller')));
  t.prove('Each attempted room is still next after a successful permit, with a loaded module and a live signal at loop entry',
    and(eq(f.did('module'),go),eq(f.did('start'),build)));
  t.prove('A failed nonaborted build is recorded once and marked known. An aborted rejection does neither',
    and(occurred(f,'error warn',error),eq(f.did('known'),and(build,or(not(fail),not(abort)))),f.once('known')));
  t.prove('No stale finalizer can release a newer run. A terminating owner always clears its own slot',
    eq(f.did('release'),and(launch,owner)));
  const children=arrows(node);
  assert.deepEqual(children.map(n=>n.body.getText()),['true','false','null','[W, H]','warmStep(signal)']);
  for(const [i,child] of children.entries())source.account(t,child,['permitSucceeded','permitFailed','moduleFailed','backgroundSize','backgroundStep'][i],
    'shape',{notes:'Checks the callback result and captured variables. Its event is represented in the enclosing scheduler.'});
  const [warmer,rejection]=arrows(body(tree,'warmer'));
  assert.equal(warmer.body.expression.operatorToken.getText(),'??=');
  assert.equal(warmer.body.expression.left.getText(),'warmCode');
  assert.equal(warmer.body.expression.right.expression.getText(),"import('./room/warm.ts').catch");
  source.account(t,warmer,'warmer','shape',{notes:'A nullish cache entry triggers the dynamically imported room warmer. Module availability is an environment outcome.'});
  const prior=t.int('priorFailures');t.assume(between(prior,0,1));
  const rejected=guarded(t,source,rejection,'warmImportFailure',{'++warmMisses':num(op('+',prior,1))},
    'clear note','b71e16e62ad73a0eaa6876a06c5cc025a1e69ef28757dab724f9a19e84917a48','The cache is null before the initial import. Each rejection reaches the catch handler once.');
  t.prove('Only the first failed import clears the cache. Both failures are recorded and rethrown',
    and(eq(rejected.did('clear'),eq(prior,0)),rejected.did('note'),rejected.result.fail));
  return t;
}

export function nextPolicy(source){
  const t=new Theory('next-room','Door-first ordering and progress on the six-room warm list');
  const tree=source.tree(stationFile),next=fn(tree,'nextRooms'),known=new Set();
  const content=JSON.parse(source.read(contentFile));
  const {nextRooms}=fragment([local(tree,'isRoom').parent.parent,next],['nextRooms'],{known,content});
  let runs=0;
  const full=[];
  for(const id of roomNames){
    const info=JSON.parse(source.read('assets-src/'+id+'/scene.json'));
    const priority=[];
    const add=k=>{if(k&&k!==id&&roomNames.includes(k)&&!priority.includes(k))priority.push(k);};
    for(const door of info.doors){if(door.stops)for(const pair of door.stops)add(pair[1]);else add(door.to);}
    for(const name of Object.keys(content.rooms))add(name);
    assert.equal(priority.length,5);
    full.push(priority);
    for(let mask=0;mask<64;mask++){
      known.clear();for(const [i,name] of roomNames.entries())if(mask&(1<<i))known.add(name);
      const actual=Array.from(nextRooms({id,info}));
      assert.deepEqual(actual,priority.filter(k=>!known.has(k)));
      runs++;
    }
  }
  const [door,stop,filter]=arrows(next);
  assert.equal(arrows(next).length,3);
  const from=t.int('from'),dest=t.int('destination'),prior=t.bool('known'),empty=t.bool('emptyName');
  t.assume(between(from,1,6),between(dest,0,6),implies(empty,eq(dest,0)));
  const valid=op('>',dest,0),id=ite(empty,0,ite(valid,dest,7));
  const included=predicate(filter.body,{id:num(id),'isRoom(id)':flag(valid),'r.id':num(from),'known.has(id)':flag(prior)});
  t.prove('An accepted candidate is a valid, different room outside the known set and every such candidate qualifies',
    eq(included,and(valid,ne(from,dest),not(prior))));
  const mask=roomNames.map((_,i)=>t.bool('seen'+i));
  const left=op('+',...mask.map((v,i)=>ite(or(eq(from,i+1),v),0,1)));
  const pick=choices(op('-',from,1),full.map(order=>order.reduceRight((r,name)=>{
    const index=roomNames.indexOf(name);
    return ite(mask[index],r,index+1);
  },0)));
  const selected=t.int('candidate',pick),found=ne(selected,0);
  const seen=choices(op('-',selected,1),mask);
  t.prove('A room has at most five other candidates. A first candidate exists exactly while one is unseen',
    and(between(left,0,5),eq(found,op('>',left,0)),implies(found,and(between(selected,1,6),ne(selected,from),not(seen)))));
  const remaining=op('+',...mask.map((v,i)=>ite(or(eq(from,i+1),v,eq(selected,i+1)),0,1)));
  t.prove('Adding the selected room decreases the unseen count by one. At fixed origin at most five marked attempts are possible',
    eq(remaining,ite(found,op('-',left,1),left)));
  source.account(t,filter,'eligibleRoom','body',{notes:'The tag for an invalid room distinguishes an empty string from a nonempty name. Membership uses the supplied room dictionary.'});
  for(const [n,name] of [[next,'nextRooms'],[door,'doorOptions'],[stop,'stopName']])
    source.account(t,n,name,'finite',{notes:'Executes every one of six room manifests with every subset of known rooms. Compares the complete order to a separate door-priority construction.'});
  t.facts={runs,full};
  return t;
}

export function warmSummary(source){
  const t=new Theory('warm-summary','Background progress summaries and lighting variants');
  const tree=source.tree(stationFile),summary=body(tree,'warmState'),[root,ids,bytes,programs,ms,copies]=arrows(summary);
  assert.equal(arrows(summary).length,6);
  assert.equal(ids.body.getText(),'w.id');assert.equal(copies.body.getText(),'({ ...w })');
  const start=t.int('prefix'),value=t.int('contribution');
  const reducers=[];
  for(const [node,key] of [[bytes,'bytes'],[programs,'programs'],[ms,'ms']]){
    assert.equal(node.parent.arguments[1].getText(),'0');
    const out=lower(node.body,{n:num(start),['w.'+key]:num(value)}).code;
    reducers.push(eq(out,'(+ contribution prefix)'));
    source.account(t,node,'warmTotal '+key,'body',{notes:'One arbitrary reduction step with safe integer operands and sum.'});
  }
  t.prove('Each byte, program and time total begins at zero and adds exactly one contribution per completed warm-up',
    and(...reducers,implies(eq(start,0),eq(op('+',value,start),value))));
  source.review('Progress summary and shallow copies',[root],'42df62f173a141ba2f247d408eec54d880c3f1a8b3b4b1a0fe5113a95b4b2b9a',[bytes.body,programs.body,ms.body]);
  for(const [node,name] of [[root,'warmState'],[ids,'warmRoomId'],[copies,'warmLogCopy']])
    source.account(t,node,name,'finite',{notes:'Reads real traces for successes, rejections and cancellations. Verifies summary totals and top-level snapshot copies. Nested marks are shared.'});
  const [post,work,copy,yieldMore]=arrows(body(tree,'warmPost'));
  const lit=t.bool('lighting'),pending=t.bool('hasVariant');
  assert(ts.isConditionalExpression(post.body.expression));assert.equal(post.body.expression.whenFalse.getText(),'undefined');
  const enabled=predicate(post.body.expression.condition,{lighting:flag(lit)});
  assert.equal(post.body.expression.whenTrue,work);
  t.prove('A post-processing warm callback exists exactly when lighting is present',eq(enabled,lit));
  source.account(t,post,'warmPost','body',{notes:'Presence of the returned asynchronous callback.'});
  const errors=['initial','quads','step','compile'];
  const rejected=Object.fromEntries(errors.map(k=>[k,t.bool('failed_'+k)]));
  const f=guarded(t,source,work,'warmVariants',{},'initial set quads loop step compile','12727a275353b82de3b3e347be76fb34d71bd74359528d2a63b89750632aaf7d',
    'Ordered prefix before any variant and one arbitrary iteration. Rejection of every awaited operation is modeled. The synchronous constructor returns normally.',
    {step(k,f,n,pc){
      if(k==='loop'){
        const [go]=f.condition(pc,pending,n,'another variant');
        const b=f.walk(n.statement,go);
        return outcome(and(pc,not(b.fail)),'false',b.fail);
      }
      if(errors.includes(k))return f.mayThrow(n,pc,rejected[k],k+' rejection');
    }});
  t.prove('Variant compilation requires both setup calls and a fresh successful step for this variant',
    and(eq(f.did('quads'),not(rejected.initial)),eq(f.did('compile'),and(pending,not(rejected.initial),not(rejected.quads),not(rejected.step)))));
  t.prove('A failed lighting task propagates at its first rejecting operation',
    eq(f.result.fail,or(rejected.initial,rejected.quads,and(pending,or(rejected.step,rejected.compile)))));
  for(const [n,name] of [[copy,'warmShaderCopy'],[yieldMore,'warmShaderStep']])source.account(t,n,name,'shape',{notes:'Checks the shader-copy arguments or pass-through step signal in the enclosing action.'});
  return t;
}

export async function stationAhead(source){
  const list=nextPolicy(source),scheduler=aheadPolicy(source);
  scheduler.facts=await warmReplay(source);
  return [list,scheduler,warmGate(source),warmSummary(source)];
}
