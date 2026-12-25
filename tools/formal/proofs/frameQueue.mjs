// Induction on GPU queue occupancy, fence ownership and deferred presentation.
import assert from 'node:assert/strict';
import { fn, local, method, ts, fragment } from '../lib/source.mjs';
import { Flow, outcome, assignment, expression } from '../lib/control.mjs';
import { Theory, and, eq, not, implies, ite, op, between } from '../lib/logic.mjs';
import { num, flag, lower, predicate } from '../lib/translate.mjs';
import { paceFile } from './waits.mjs';

const dec=n=>op('-',n,1),add=(a,b)=>op('+',a,b),positive=n=>op('>',n,0);
function replay(root){
  let now=0;
  const {frameQueue}=fragment([root],['frameQueue'],{performance:{now:()=>now}});
  let runs=0;
  for(const withPresent of [false,true])for(const depth of [0,1,2,3,4,7]){
    for(const wait of [0,1199,1200,9499,9500])for(const timeout of [true,false])for(const allocate of [true,false]){
      const live=new Set();let count=0;
      const gl={TIMEOUT_EXPIRED:1,SYNC_GPU_COMMANDS_COMPLETE:2,
        fenceSync(){if(!allocate)return null;const handle={};live.add(handle);return handle;},
        deleteSync(h){assert(live.delete(h),'Stale or double-deleted fence');},
        clientWaitSync(h){assert(live.has(h));return timeout?1:0;},flush(){}};
      const q=frameQueue(gl,withPresent?()=>count++:undefined,depth);
      const capacity=withPresent?1:Math.max(1,depth);
      now=0;
      for(let i=0;i<depth+4;i++){
        q.finish();assert(live.size<=capacity);
      }
      now=wait;
      const blocked=timeout&&allocate&&wait<(withPresent?9500:1200);
      assert.equal(q.ready(),!blocked&&!withPresent);
      assert.equal(count,withPresent&&!blocked?1:0);
      assert(live.size<=capacity);q.discard();q.clear();assert.equal(live.size,0);
      q.finish();q.lost();live.clear();assert(q.ready());q.clear();
      runs++;
    }
  }
  return {traces:runs};
}

export function frameClaims(source){
  const root=fn(source.tree(paceFile),'frameQueue');
  const t=new Theory('pacing','GPU frame queue bounds and deferred presentation');
  const present=t.bool('presentCallback'),depth=t.int('floorDepth'),off=t.bool('offscreen'),count=t.int('pending');
  const sync=t.bool('fenceCreated'),timeout=t.bool('timeout'),age=t.int('elapsedFloor');
  const initial={present:flag(present),'Math.floor(depth)':num(depth)};
  const capacity=t.int('queueCapacity',lower(local(root,'capacity').initializer,initial).code);
  const limit=t.int('limit',lower(local(root,'limit').initializer,initial).code);
  t.assume(between(count,0,capacity),implies(off,present));
  assert.equal(local(root,'offscreen').initializer.getText(),'false');
  assert.equal(local(root,'pending').initializer.getText(),'[]');
  assert.equal(root.body.statements.length,7);
  t.prove('Every queue has room for a fence, and deferred presentation always uses one slot',
    and(positive(capacity),implies(present,eq(capacity,1)),implies(not(present),eq(capacity,ite(positive(depth),depth,1)))));
  t.prove('Only deferred presentation uses the longer fence deadline',eq(limit,ite(present,9500,1200)));
  source.account(t,root,'frameQueue','body',{notes:'The pending list starts empty with no image to present. Integer depth is the observed floor of a finite input. Each nested method is checked separately.'});
  const release=fn(root,'release'),submit=fn(root,'submit');
  assert.equal(release.body.statements.length,2);
  assert.equal(local(release,'head').initializer.getText(),'pending.shift()');
  const remove=release.body.statements[1];
  assert.equal(remove.thenStatement.getText(),'gl.deleteSync(head.sync);');
  const deleted=n=>predicate(remove.expression,{head:flag(positive(n))});
  const popped=n=>ite(positive(n),dec(n),n);
  assert.equal(submit.body.statements.length,3);
  const [,push,flush]=submit.body.statements;
  assert.equal(local(submit,'sync').initializer.getText(),'gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)');
  assert.equal(push.thenStatement.getText(),'pending.push({ sync, placed: performance.now() });');
  assert.equal(flush.thenStatement.getText(),'gl.flush();');
  const addFence=predicate(push.expression,{sync:flag(sync)}),flushNow=predicate(flush.expression,{present:flag(present)});
  t.prove('Release deletes exactly the one removed fence, with no underflow when the queue is empty',
    and(eq(deleted(count),positive(count)),eq(add(popped(count),ite(deleted(count),1,0)),count),between(popped(count),0,count)));
  t.prove('Submission counts only a successful fence and flushes exactly with a presentation callback',
    and(eq(addFence,sync),eq(flushNow,present)));
  for(const node of [release,submit])source.account(t,node,node.name.getText(),'body',{notes:'The pending queue contains only live truthy fence handles. GL operations and array methods complete normally.'});
  const full=eq(count,capacity),blocked=and(full,timeout,op('<',age,ite(present,9500,1200)));
  const show=and(not(blocked),off,present);
  const methods={};
  for(const name of ['ready','finish','discard','lost','clear']){
    const m=method(root,name);
    const f=new Flow(t,source,m,'queue_'+name,{
      'pending.length':num(count),capacity:num(capacity),present:flag(present),offscreen:flag(off),
      'state === gl.TIMEOUT_EXPIRED':flag(timeout),'performance.now() - head.placed':num(age),limit:num(limit),out:flag(false),
    });
    f.returned=(e,pc)=>f.set('out',f.read(e),pc);
    f.action=(n,pc,row)=>{
      const pending=f.get('pending.length');
      const mark=key=>{row.effect=key;f.emit(key,pc,{count:pending,off:f.get('offscreen')});};
      if(ts.isWhileStatement(n)){
        assert.equal(name,'clear');
        const [go,done]=f.condition(pc,f.test(n.expression),n,'one arbitrary clear iteration');
        const step=f.walk(n.statement,go);assert.deepEqual(step,outcome(go));mark('drain pending');
        const after=f.get('pending.length');
        t.prove('Every clear iteration removes one live handle and strictly decreases the remaining count',
          implies(go,and(deleted(pending),eq(after,dec(pending)),between(after,0,dec(count)))));
        t.prove('The clear loop terminates precisely at an empty queue',eq(done,eq(pending,0)));
        f.set('pending.length',num(0),pc);
        return outcome(pc);
      }
      if(ts.isVariableStatement(n)){
        assert(['const head = pending[0];','const state = gl.clientWaitSync(head.sync, 0, 0);'].includes(n.getText()));
        mark(n.declarationList.declarations[0].name.getText());return outcome(pc);
      }
      const e=expression(n);
      if(ts.isBinaryExpression(e)){
        const [key,rhs]=assignment(e);assert(['pending.length','offscreen'].includes(key));
        mark(key);f.set(key,f.read(rhs),pc);
      }else{
        assert(ts.isCallExpression(e)&&!e.arguments.length);
        const action=e.expression.getText();assert(['release','submit','present'].includes(action));mark(action);
        if(action==='release')f.set('pending.length',num(popped(pending)),pc);
        if(action==='submit')f.set('pending.length',num(add(pending,ite(addFence,1,0))),pc);
      }
      return outcome(pc);
    };
    f.run('control','Induction over arbitrary operation sequences, with one arbitrary clear iteration. Assumes monotonic time samples, successful GL calls (which may return no fence) and a nonthrowing, nonreentrant presentation callback.');
    methods[name]=f;
    const remaining=name==='finish'?present:name==='ready'?and(off,blocked):'false';
    t.prove(name+' preserves capacity and leaves exactly the expected offscreen state',
      and(between(f.get('pending.length'),0,capacity),eq(f.get('offscreen'),remaining)));
    if(['ready','finish'].includes(name)){
      const request=f.calls('submit')[0];
      t.prove(name+' never submits into a full queue or releases an empty one',
        and(implies(request.pc,op('<',request.data.count,capacity)),
          implies(f.did('release'),positive(f.calls('release')[0].data.count))));
    }
  }
  const {ready,finish,clear,lost,discard}=methods;
  t.prove('Readiness probes only the head of a full queue and releases it on completion or timeout expiry',
    and(eq(ready.did('head'),full),eq(ready.did('state'),full),eq(ready.did('release'),and(full,not(blocked)))));
  t.prove('An unexpired GPU timeout leaves all queue state unchanged and does not present',
    implies(blocked,and(not(ready.get('out')),not(ready.did('present')),eq(ready.get('pending.length'),count),eq(ready.get('offscreen'),off))));
  t.prove('An eligible deferred frame is presented once after its flag clears and resubmits a fence',
    and(eq(ready.did('present'),show),ready.once('present'),eq(ready.did('submit'),show),
      implies(show,not(ready.calls('present')[0].data.off)),eq(ready.get('out'),and(not(blocked),not(show)))));
  t.prove('Finish evicts only at capacity, then schedules presentation if available and submits once',
    and(eq(finish.did('release'),full),eq(finish.get('offscreen'),present),finish.did('submit'),finish.once('submit'),
      eq(finish.get('pending.length'),add(ite(full,dec(count),count),ite(sync,1,0)))));
  t.prove('Discard preserves the fences while context loss and clear both empty the queue',
    and(eq(discard.get('pending.length'),count),not(discard.get('offscreen')),eq(clear.get('pending.length'),0),
      eq(lost.get('pending.length'),0),not(clear.get('offscreen')),not(lost.get('offscreen'))));
  t.cover('A deferred image can present exactly at the longer deadline',and(timeout,full,show,eq(age,9500)));
  t.cover('The nondeferred path can keep several pending fences',and(not(present),op('>',count,2)));
  return t;
}

export function frameQueue(source){
  const t=frameClaims(source);
  t.facts=replay(fn(source.tree(paceFile),'frameQueue'));
  return t;
}
