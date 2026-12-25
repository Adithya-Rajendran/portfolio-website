// Station focus changes, reader activation, timer cancellation and stream focus selection.
import assert from 'node:assert/strict';
import { fn, local, ts, call } from '../lib/source.mjs';
import { Flow, expression, assignment, outcome } from '../lib/control.mjs';
import { Theory, and, or, eq, ne, not, op, implies, ite, between } from '../lib/logic.mjs';
import { num, flag } from '../lib/translate.mjs';
import { stationFile } from './handoff.mjs';

export function stationFocus(source){
  const root=fn(fn(source.tree(stationFile),'createStation'),'setFocus');
  const t=new Theory('station-focus','Focus transfer, reading shortcuts and delayed travel cancellation');
  const b=name=>t.bool(name);
  const old=t.int('oldId'),next=t.int('nextId'),same=eq(old,next),changed=not(same),present=ne(next,0);
  const software=b('software'),busy=b('busy'),reading=b('reading'),wasReading=b('wasReading'),model=b('model'),wasModel=b('wasModel');
  const clearClock=b('clockWasCleared'),clearInstrument=b('instrumentWasCleared'),clock=b('clockSelected'),atZero=b('clockAtOrigin');
  const about=b('about'),projects=b('projects'),fieldBook=b('fieldBook'),pending=b('pending'),delayed=b('delayed');
  const still=b('still'),now=b('instant'),depart=b('timer'),quickBefore=b('quickBefore'),arcBefore=b('arcBefore');
  const pointer=b('pointer'),request=b('requested'),changedBefore=b('readingChanged'),oldPose=b('oldPose'),pose=b('newPose');
  const progress=t.int('oldEndpoint'),target=t.int('target'),round=t.int('roundedView');
  t.assume(op('>=',old,0),op('>=',next,0),implies(or(reading,model,clock,fieldBook,pose),present),
    implies(or(wasReading,wasModel),ne(old,0)),implies(same,and(eq(model,wasModel),eq(reading,wasReading))),
    not(and(about,projects)),between(progress,0,2),between(target,0,1),between(round,0,1));
  const f=new Flow(t,source,root,'setFocus',{
    pick:num(next),'focus.pick':num(old),software:flag(software),busy:flag(busy),'pick?.reads':flag(reading),
    'focus.pick?.reads':flag(wasReading),"pick?.surface === 'model'":flag(model),"focus.pick?.surface === 'model'":flag(wasModel),
    'observer.clear(roomFov)':flag(clearClock),'instrument.clear(roomFov)':flag(clearInstrument),
    "room?.id === 'about'":flag(about),"room?.id === 'projects'":flag(projects),"pick.name === 'FIELD BOOK'":flag(fieldBook),
    "pick?.inspection?.key === 'clock'":flag(clock),'displayedClock?.at === 0':flag(atZero),
    now:flag(now),still:flag(still),'delayed()':flag(delayed),pendingRead:flag(pending),quickRead:flag(quickBefore),
    requestedPreview:flag(request),readingChanged:flag(changedBefore),'focus.arc':flag(arcBefore),'focus.f':num(progress),
    'focus.to':flag(oldPose),'pick?.pose() ?? null':flag(pose),folio:flag(false),leaving:flag(depart),pointer:flag(pointer),
    'Math.round(view)':num(round),viewTarget:num(target),null:flag(false),displayedClock:flag(b('displayedClock')),
  });
  const calls=new Map([
    ['queue.discard()','discard'],['pixelScale()','scale'],['focus.pick?.onFocus?.(false, pick)','release old'],
    ['pick?.onFocus?.(true)','activate new'],['pick?.inspection?.reset()','reset inspection'],
    ['room?.reader?.revealNow()','reveal'],['observer.prime()','prime'],['focus.from.pos.copy(focus.cur.pos)','copy position'],
    ['focus.from.tgt.copy(focus.cur.tgt)','copy target'],['clearTimeout(leaving)','clear timer'],['gliding.poll()','gliding'],
    ['view$.poll()','view'],['focused.poll()','focused'],['reader.poll()','reader'],
  ]);
  const stream=call(root,'room?.scene.userData.stream?.focus');
  f.guard=(e,pc)=>{
    if(ts.isCallExpression(e))f.emit(e.expression.getText(),pc);
    return f.test(e);
  };
  f.action=(n,pc,row)=>{
    const mark=k=>{row.effect=k;f.emit(k,pc);};
    if(ts.isVariableStatement(n)){
      const v=local(n,'folio');assert.equal(n.declarationList.declarations.length,1);
      f.set('folio',flag(f.test(v.initializer)),pc);mark('classify');return outcome(pc);
    }
    const e=expression(n);
    if(e===stream){
      const [arg]=e.arguments;assert.equal(e.arguments.length,1);
      assert.equal(arg.whenTrue.getText(),"'folio'");assert.equal(arg.whenFalse.getText(),'pick?.inspection?.key');
      mark('stream focus');f.emit('folio key',and(pc,f.test(arg.condition)));return outcome(pc);
    }
    if(ts.isCallExpression(e)){
      const key=calls.get(e.getText());assert(key,'Unknown focus effect '+e.getText());mark(key);
      return outcome(pc);
    }
    const [k,v]=assignment(e);
    assert(['requestedPreview','quickRead','pendingRead','readingChanged','focus.arc','focus.pick','focus.to','focus.f',
      'displayedClock','pointer','leaving','viewTarget'].includes(k));
    f.set(k,f.read(v),pc);mark(k);return outcome(pc);
  };
  const result=f.run('control','Pick identity is exact. Optional calls are tracked as attempted operations. Focus callbacks, polling, cancellation, camera operations and getters complete normally without re-entry. The previous interpolation fraction is an abstract endpoint token. The pose and rounded view are observed results.');
  const g=k=>f.get(k),did=k=>f.did(k);
  assert.deepEqual(f.effects.map(e=>e.name),['discard','requestedPreview','observer.clear','scale','instrument.clear','scale','release old','activate new',
    'reset inspection','classify','stream focus','folio key','quickRead','pendingRead','reveal','readingChanged','focus.arc','focus.pick','focus.to','focus.f',
    'prime','displayedClock','pointer','copy position','copy target','clear timer','leaving','viewTarget','gliding','view','focused','reader']);
  const quick=and(reading,or(delayed,pending)),arc=and(projects,not(wasReading),not(reading));
  const fresh=and(changed,software,not(busy),not(reading),or(model,wasModel)),prime=and(changed,clock,now,atZero);
  t.prove('An identical pick returns without triggering any focus side effect',
    and(eq(result.ret,same),implies(same,not(or(...f.effects.map(e=>e.pc))))));
  t.prove('A live software model transition requests a fresh preview and discards the pending one',
    and(eq(did('discard'),fresh),eq(did('requestedPreview'),fresh),eq(g('requestedPreview'),or(request,fresh))));
  t.prove('Scale refreshes track the independent clock and instrument clear results',
    and(eq(f.calls('scale')[0].pc,and(changed,clearClock)),eq(f.calls('scale')[1].pc,and(changed,clearInstrument))));
  t.prove('Every changed pick runs both focus notifications, resets inspection and offers its stream focus key',
    and(...['release old','activate new','reset inspection','stream focus'].map(k=>eq(did(k),changed)),
      eq(did('folio key'),and(changed,about,model,fieldBook))));
  t.prove('Reading consumes the pending preview after using it to decide whether to reveal immediately',
    and(eq(g('pendingRead'),and(pending,not(and(changed,reading)))),eq(g('quickRead'),ite(changed,quick,quickBefore)),
      eq(did('reveal'),and(changed,quick)),eq(g('readingChanged'),or(changed,changedBefore))));
  t.prove('The projects arc is taken only between two non-reading picks',
    eq(g('focus.arc'),ite(changed,arc,arcBefore)));
  t.prove('Focus adopts the requested identity, pose and correct initial interpolation endpoint',
    and(eq(g('focus.pick'),next),eq(g('focus.to'),ite(changed,pose,oldPose)),
      eq(g('focus.f'),ite(changed,ite(or(still,now,quick),1,0),progress))));
  t.prove('Only an immediate origin-clock transition primes the observer. Other changes clear the clock display',
    and(eq(did('prime'),prime),eq(did('displayedClock'),and(changed,not(prime))),implies(did('displayedClock'),not(g('displayedClock')))));
  t.prove('A changed focus cancels an outstanding travel timer, clears the pointer and captures the current camera',
    and(eq(did('clear timer'),and(changed,depart)),eq(g('leaving'),and(same,depart)),eq(g('pointer'),and(same,pointer)),
      eq(did('copy position'),changed),eq(did('copy target'),changed)));
  t.prove('Only a changed non-null pick rounds the view, and every changed focus polls each observer once',
    and(eq(g('viewTarget'),ite(and(changed,present),round,target)),...['gliding','view','focused','reader'].map(k=>and(eq(did(k),changed),f.once(k)))));
  t.cover('A pending URL can reveal a reader even without delayed mode',and(pending,not(delayed),did('reveal')));
  t.cover('Clearing focus while a timer is pending cancels the departure',and(not(present),did('clear timer')));
  return t;
}
