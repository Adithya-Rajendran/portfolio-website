// Wait races, GPU fence polling and the study and scene resolution decisions.
import assert from 'node:assert/strict';
import { fn, call, ts, local } from '../lib/source.mjs';
import { Flow, outcome, expression } from '../lib/control.mjs';
import { flag, num, real, decisions, lower } from '../lib/translate.mjs';
import { Theory, and, or, eq, ne, op, not, implies, ite, between } from '../lib/logic.mjs';

export const paceFile='src/engine/frame-pacing.ts';
export const waitFile='src/engine/kit/bounded.ts';

function bound(source){
  const root=fn(source.tree(waitFile),'bounded');
  const [ret]=root.body.statements;
  assert.equal(root.body.statements.length,1);
  assert(ts.isReturnStatement(ret)&&ts.isNewExpression(ret.expression)&&ret.expression.expression.getText()==='Promise');
  const init=ret.expression.arguments[0];
  assert.equal(init.parameters.length,1);assert.equal(init.parameters[0].name.getText(),'done');
  const timer=call(init,'setTimeout'),settle=call(init,'Promise.resolve(p).then');
  assert.equal(timer.arguments[1].getText(),'ms');assert.equal(init.body.statements.length,2);
  assert.equal(local(init,'timer').initializer,timer);assert.equal(init.body.statements[1].expression,settle);
  const t=new Theory('bounded','Timeout, fulfillment and rejection race in bounded');
  const state=t.int('settlement'),event=t.int('event'),active=t.bool('timerActive'),seen=t.bool('sourceAlreadySettled');
  t.assume(between(state,0,2),between(event,0,2),eq(active,eq(state,0)),implies(seen,ne(state,0)),
    implies(eq(state,1),seen),implies(eq(event,0),active),implies(ne(event,0),not(seen)));
  const labels=['timerExpired','promiseResolved','promiseRejected'];
  const choices=[timer.arguments[0],...settle.arguments].map((cb,i)=>{
    const methods=cb.body.statements.map(stmt=>expression(stmt).expression.getText());
    assert.deepEqual(methods,[['console.warn','done'],['clearTimeout','done'],['clearTimeout','console.warn','done']][i]);
    if(i>0)assert.equal(call(cb,'clearTimeout').arguments[0].getText(),'timer');
    source.account(t,cb,labels[i],'body',{notes:'The returned Boolean comes from the callback body. Logging, timer cancellation and Promise resolution follow their ordinary nonthrowing contracts.'});
    return lower(call(cb,'done').arguments[0],{}).code;
  });
  const value=t.bool('delivered',ite(eq(event,0),choices[0],ite(eq(event,1),choices[1],choices[2])));
  const after=t.int('after',ite(eq(state,0),ite(value,1,2),state));
  const timerNext=t.bool('nextActive',and(active,ne(event,0),not(or(eq(event,1),eq(event,2)))));
  const seenNext=t.bool('nextSeen',or(seen,ne(event,0)));
  t.prove('Whichever callback runs first always settles with a Boolean outcome',
    implies(eq(state,0),between(after,1,2)));
  t.prove('Only fulfillment before the timeout can produce true',
    eq(eq(after,1),or(eq(state,1),and(eq(state,0),eq(event,1)))));
  t.prove('A late fulfillment or rejection cannot change the result after timeout',
    implies(ne(state,0),eq(after,state)));
  t.prove('The one-shot timer and resolution flags remain consistent after the callback',
    and(eq(timerNext,eq(after,0)),implies(seenNext,ne(after,0)),implies(eq(after,1),seenNext)));
  t.cover('An unresolved source may time out',and(eq(event,0),eq(after,2)));
  t.cover('A fulfillment arriving after timeout leaves false',and(eq(event,1),ne(state,0),eq(after,2)));
  t.cover('A source rejection can settle without a timer event',and(eq(event,2),eq(state,0),eq(after,2)));
  for(const [node,name] of [[root,'bounded'],[init,'setDeadline']])
    source.account(t,node,name,'control',{notes:'One-shot Promise and timer model. A first callback eventually runs if the event loop services timers. Observed timer delivery can be later than the requested milliseconds.'});
  return t;
}

function drain(source,tree){
  const root=fn(tree,'drained'),t=new Theory('drain','Fence allocation, polling, deadline and deletion');
  const limit=t.int('limit'),lost=t.bool('contextLost'),allocated=t.bool('fenceAvailable');
  const f=new Flow(t,source,root,'drained',{limit:num(limit),'gl.isContextLost()':flag(lost),sync:flag(allocated)});
  f.action=(n,pc,row)=>{
    assert(['const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);','const end = performance.now() + limit;','gl.flush();'].includes(n.getText()));
    row.effect=n.getText();f.emit(row.effect,pc);return outcome(pc);
  };
  let executor;
  f.returned=(e,pc,row)=>{
    if(ts.isNewExpression(e)){
      assert.equal(e.expression.getText(),'Promise');
      executor=e.arguments[0];row.effect='poll';f.emit('poll',pc);
    }else{
      assert.equal(e.getText(),'Promise.resolve()');row.effect='immediate';f.emit('immediate',pc);
    }
  };
  f.run('control','External fence availability and context observations are inputs. Time comparisons use the observed ordering relative to the deadline.');
  const request=and(op('>',limit,0),not(lost)),start=and(request,allocated);
  t.prove('A lost context or nonpositive deadline never allocates a fence',
    eq(f.did('const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);'),request));
  t.prove('Exactly a successful fence allocation can flush and start polling',
    and(eq(f.did('gl.flush();'),start),eq(f.did('poll'),start),eq(f.did('immediate'),not(start)),f.once('immediate')));
  const poll=local(executor,'poll').initializer;
  assert.equal(executor.body.statements.length,2);assert.equal(executor.body.statements[1].getText(),'poll();');
  source.account(t,executor,'startPolling','shape',{notes:'Defines the poll callback and immediately invokes it once.'});
  const gone=t.bool('lostAtPoll'),before=t.bool('beforeDeadline'),timeout=t.bool('timeoutExpired');
  const p=new Flow(t,source,poll,'pollFence',{'gl.isContextLost()':flag(gone),'performance.now() < end':flag(before),
    'gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED':flag(timeout)});
  p.action=(n,pc,row)=>{
    const e=expression(n);assert(['setTimeout(poll, 4)','gl.deleteSync(sync)','done()'].includes(e.getText()));
    row.effect=e.getText();p.emit(row.effect,pc);return outcome(pc);
  };
  p.run('control','Per poll invocation. Timers, GL calls and Promise completion must succeed. Eventual termination assumes repeated polls eventually reach the deadline or observe a terminal GL state.');
  const again=and(not(gone),before,timeout);
  t.prove('Only a still-live timed-out fence before its deadline may schedule another poll',
    and(eq(p.did('setTimeout(poll, 4)'),again),p.once('setTimeout(poll, 4)')));
  t.prove('The first terminal poll deletes its fence, resolves once and leaves no further poll',
    and(eq(p.did('gl.deleteSync(sync)'),not(again)),eq(p.did('done()'),not(again)),p.once('done()'),p.once('gl.deleteSync(sync)')));
  t.cover('A context can disappear after a successful fence allocation',and(start,gone,p.did('done()')));
  return t;
}

function display(source,tree){
  const scale=fn(tree,'sceneScale'),hold=fn(tree,'holdStudy');
  const t=new Theory('study','Software resolution and study-frame presentation','QF_LIRA');
  const factor=t.real('scale'),soft=t.bool('software'),moving=t.bool('moving'),preview=t.bool('preview');
  const chosen=decisions(t,scale.body,{scale:real(factor),software:flag(soft),moving:flag(moving),preview:flag(preview)},'selectedScale');
  t.prove('Hardware paths retain their supplied scale and software previews take priority over motion',
    eq(chosen,ite(soft,ite(preview,'0.6',ite(moving,'0.75','1.0')),factor)));
  source.account(t,scale,'sceneScale','body',{notes:'Finite numeric input. The exact real constants stand for the corresponding JavaScript literals.'});
  const settled=t.bool('settled'),complete=t.bool('lastComplete'),pumped=t.bool('pumpReturnedTrue');
  const elapsed=t.real('elapsed'),old=t.int('oldUploads'),now=t.int('currentUploads');
  const f=new Flow(t,source,hold,'holdStudy',{'stream.settled()':flag(settled),'last.complete':flag(complete),
    'stream.pump()':flag(pumped),'stream.uploads()':num(now),'last.uploads':num(old),elapsed:real(elapsed),result:flag(false)});
  f.guard=(e,pc)=>{if(e.getText().includes('pump()'))f.emit('pump',pc);return f.test(e);};
  f.returned=(e,pc)=>f.set('result',f.read(e),pc);
  f.run('body','Pump results and post-pump upload counters are inputs. Arithmetic uses the observed finite elapsed time.');
  t.prove('Settled studies skip pumping and are held only for a previously complete, unchanged frame',
    and(eq(f.did('pump'),not(settled)),implies(settled,eq(f.get('result'),and(complete,eq(old,now))))));
  t.prove('Unsettled studies cannot be held after a negative pump result',
    implies(and(not(settled),not(pumped)),not(f.get('result'))));
  t.prove('After a positive pump, changes are held only within the initial 650 ms',
    implies(and(not(settled),pumped),eq(f.get('result'),or(eq(old,now),op('<',elapsed,'650.0')))));
  t.cover('A changed study can cross its presentation threshold',and(not(settled),pumped,ne(old,now),eq(elapsed,'650.0'),not(f.get('result'))));
  return t;
}

export function waits(source){
  const tree=source.tree(paceFile);
  return [bound(source),drain(source,tree),display(source,tree)];
}
