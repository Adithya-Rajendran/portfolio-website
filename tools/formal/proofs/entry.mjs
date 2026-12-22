// Complete synchronous and suspended control flow of the engine room-entry routine.
import assert from 'node:assert/strict';
import { all, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment, effectValue } from '../lib/control.mjs';
import { flag, num } from '../lib/translate.mjs';
import { Theory, and, or, eq, ne, not, implies, between, op, ite } from '../lib/logic.mjs';
import { controllers } from './handoff.mjs';

const external = new Set([
  'crop','renderTime','moving','queue.clear','releaseProbe','ahead?.abort','ahead','setFocus','intro','seen','over','tour',
  'byId.clear','lighting?.setRoom','post.temporal?.reset','known.add','room.scene.userData.warm','room.scene.matrixWorldAutoUpdate',
  'room.scene.matrixAutoUpdate','setFloors','resetMode','post.setExposure','resize','pixelScale','timer.reset','view','t0',
  'focus.f','focus.arc','focus.cur.pos.copy','focus.cur.tgt.copy','gliding.poll','smooth.set','mouse.set','picks.poll',
  'view$.poll','reader.poll','contact.poll','warmAhead',
]);
export function entry(source) {
  const {engine} = controllers(source);
  const repair = !!all(engine,ts.isTryStatement).at(-1).catchClause;
  const t = new Theory(repair ? 'entry-fixed' : 'entry',repair ?
    'Proposed room entry across cancellation and exception paths' : 'Engine entry across every branch and modeled exception');
  const id = t.int('requested'), original = t.int('previous'), busy = t.bool('occupied');
  const still = t.bool('still'), soft = t.bool('software'), change = ne(original,0);
  const abort = t.int('cancelAt'), error = t.int('failureAt'), observe = t.bool('needsRescale');
  t.assume(between(id,1,7),between(original,0,6),between(abort,0,5),between(error,0,3));
  const valid = between(id,1,6), accept = and(not(busy),valid,ne(original,id));
  const by = stage => op('<=',abort,stage);
  const f = new Flow(t,source,engine,'enter',{
    busy:flag(busy),room:num(original),id:num(id),change:flag(false),warming:flag(false),software:flag(soft),still:flag(still),
    next:num(0),cancelled:flag(by(0)),status:num(0),published:num(original),
  });
  f.inputs = () => ({
    null:num(0),'room?.id':f.vars.room,'room?.id ?? null':f.vars.room,
    'isRoom(id)':flag(valid),'signal?.aborted':f.vars.cancelled,'observer.clear(roomFov)':flag(observe),
    "'ready'":num(2),"'loading'":num(1),"'failed'":num(3),
  });
  f.action = (stmt,pc,item) => {
    const log = (kind,data={}) => { item.effect=kind; f.emit(kind,pc,data); };
    if (ts.isVariableStatement(stmt)) {
      const decls = stmt.declarationList.declarations;
      if (decls.length === 2 && decls[1].name.getText()==='change') {
        assert.equal(decls[0].getText(),'label = content.rooms[id].loading');
        f.set('change',f.read(decls[1].initializer),pc);
        log('lookup');
      } else {
        assert.equal(decls.length,1);
        const name = decls[0].name.getText();
        assert(['next','preview','built'].includes(name));
        if (name==='next') assert(!decls[0].initializer);
        log(name);
      }
      return outcome(pc);
    }
    let e = expression(stmt);
    if (ts.isBinaryExpression(e)) {
      const [lhs,rhs] = assignment(e);
      if (lhs==='next') {
        assert(ts.isAwaitExpression(rhs) && ts.isCallExpression(rhs.expression));
        const req = rhs.expression;
        assert.equal(req.expression.getText(),'loadRoom');
        assert.equal(effectValue(req.arguments[2],'signal').getText(),'signal');
        log('load',{busy:f.get('busy'),room:f.get('room'),status:f.get('status'),published:f.get('published')});
        f.set('cancelled',flag(by(2)),pc);
        const res = f.mayThrow(stmt,pc,eq(error,1),'load rejection');
        f.set('next',f.read(req.arguments[0]),res.next);
        return res;
      }
      if (['busy','room','warming'].includes(lhs)) {
        log('write_'+lhs);
        f.set(lhs,f.read(rhs),pc);
        return outcome(pc);
      }
      assert(external.has(lhs),'Unmodeled write '+lhs);
      log('external_'+lhs);
      return outcome(pc);
    }
    if (ts.isVoidExpression(e)) e=e.expression;
    if (ts.isAwaitExpression(e)) {
      const name=e.expression.expression.getText();
      log(name,{held:f.get('room'),busy:f.get('busy'),warming:f.get('warming')});
      if (name==='sleep') { f.set('cancelled',flag(by(1)),pc); return outcome(pc); }
      assert(['bounded','warm'].includes(name));
      f.set('cancelled',flag(by(name==='bounded'?3:4)),pc);
      return f.mayThrow(stmt,pc,eq(error,name==='bounded'?2:3),name+' rejection');
    }
    assert(ts.isCallExpression(e),'Unexpected expression '+e.getText());
    const name=e.expression.getText();
    if (name==='signal?.throwIfAborted') {
      log('preflight');
      return f.mayThrow(stmt,pc,f.get('cancelled'),'preflight cancellation');
    }
    if (name==='roomState.set') {
      const state=e.arguments[0];
      const status=f.read(effectValue(state,'status')),room=f.read(effectValue(state,'id'));
      f.set('published',room,pc);
      f.set('status',status,pc);
      log('publish',{status:status.code,room:room.code,busy:f.get('busy'),held:f.get('room')});
    } else if (name==='room.dispose'||name==='next.dispose') {
      log('dispose',{id:f.get(name.split('.')[0])});
    } else {
      assert(external.has(name),'Unmodeled call '+name);
      log('external_'+name);
    }
    return outcome(pc);
  };
  const {fail} = f.run('control','Tracks every statement of enter. Rendering, UI callbacks and disposal are external. Load, pre-warm and warm exceptions are modeled. The signal is sampled at suspension boundaries.');
  const go = name => f.did(name);
  const eligible = and(accept,not(by(0)),not(and(change,not(still),by(1))));
  const loaded = and(eligible,ne(error,1)), installed = and(loaded,not(by(2)));
  const warm = and(installed,or(change,soft));
  const coldError = and(eligible,eq(error,1),not(by(2)));
  const warmError = and(warm,or(eq(error,2),eq(error,3)));
  const interrupted = or(and(eq(error,2),by(3)),and(eq(error,3),by(4)));
  const safeWarm = or(not(warm),and(eq(error,0),not(by(4))));
  const ready = and(installed,safeWarm);
  const unexpected = repair ? 'false' : warmError;
  const liveError = repair ? or(coldError,and(warmError,not(interrupted))) : coldError;
  const published = s => or(...f.calls('publish').map(e=>and(e.pc,eq(e.data.status,s))));
  const disposed = x => or(...f.calls('dispose').map(e=>and(e.pc,eq(e.data.id,x))));
  t.prove('A busy, invalid or duplicate request is a no-op',
    implies(not(accept),and(not(go('lookup')),not(go('write_busy')),not(go('write_room')),not(go('publish')),
      not(go('dispose')),not(go('load')),not(fail),eq(f.get('room'),original),eq(f.get('busy'),busy))));
  t.prove('Accepted requests set loading state before requesting any room',and(eq(published(1),accept),
    ...f.calls('load').map(e=>implies(e.pc,and(e.data.busy,eq(e.data.room,0),eq(e.data.published,0),eq(e.data.status,1))))));
  t.prove('Only an outgoing room with motion enabled causes the fade wait',eq(go('sleep'),and(accept,change,not(still))));
  t.prove('The outgoing room is released on every accepted change',implies(and(accept,change),disposed(original)));
  t.prove('Preflight cancellation prevents a load even after a fade',and(eq(go('load'),eligible),f.once('load')));
  t.prove('Successful uncancelled loads attach the requested room before any pre-warm wait',
    and(eq(go('bounded'),warm),...f.calls('bounded').map(e=>implies(e.pc,and(eq(e.data.held,id),e.data.busy,e.data.warming)))));
  t.prove('The warm call requires a change or software rendering and completed preparation',
    eq(go('warm'),and(warm,ne(error,2))));
  t.prove('Finally clears the warming flag even when preparation or rendering fails',not(f.get('warming')));
  t.prove('Only a successful latest request reaches ready and schedules prefetch',
    and(eq(published(2),ready),eq(go('external_warmAhead'),ready),implies(ready,and(eq(f.get('published'),id),eq(f.get('room'),id)))));
  t.prove('A failed status is emitted exactly on handled live errors',eq(published(3),liveError));
  t.prove('No effect publishes a terminal status while the engine lock is held',and(...f.calls('publish').map(e=>
    implies(e.pc,or(eq(e.data.status,1),not(e.data.busy))))));
  t.prove('The engine propagates exactly the uncaught or active errors',eq(fail,or(liveError,unexpected)));
  t.prove('Cancellation after loading releases the new room unless an unhandled warm exception escapes',
    implies(and(loaded,not(ready),not(unexpected)),and(disposed(id),eq(f.get('room'),0),not(f.get('busy')))));
  t.prove('Each loaded room is disposed at most once',and(...f.calls('dispose').flatMap((e,i)=>f.calls('dispose').slice(i+1)
    .map(o=>not(and(e.pc,o.pc,eq(e.data.id,o.data.id)))))));
  t.cover('A single transfer can dispose both the outgoing and the newly loaded room',
    and(change,loaded,disposed(original),disposed(id),ne(id,original)));
  t.prove('Every accepted return outside an unhandled warm error releases the engine lock',
    implies(and(accept,not(unexpected)),not(f.get('busy'))));
  if (repair) {
    t.prove('Warm exceptions release and dispose the new room on all paths',implies(warmError,
      and(not(f.get('busy')),eq(f.get('room'),0),disposed(id),eq(fail,not(interrupted)))));
  } else {
    t.prove('An escaping warm exception retains both lock and room',
      implies(warmError,and(f.get('busy'),eq(f.get('room'),id),not(disposed(id)),fail)));
    t.goal('Counterexample to unconditional engine release',and(accept,warmError,interrupted,f.get('busy'),eq(f.get('room'),id)),'sat','defect');
  }
  t.cover('Hardware can publish an initial room without warming',and(ready,not(warm)));
  t.cover('A mid-fade cancellation releases the old room and aborts before loading',and(accept,go('sleep'),eq(abort,1),not(go('load'))));
  const classify=x=>ite(eq(x,0),0,ite(eq(x,original),1,ite(eq(x,id),2,3)));
  t.observation={
    held:classify(f.get('room')),published:classify(f.get('published')),status:f.get('status'),
    busy:f.get('busy'),warming:f.get('warming'),failed:fail,fade:go('sleep'),load:go('load'),
    prepare:go('bounded'),warm:go('warm'),scale:go('external_pixelScale'),prefetch:go('external_warmAhead'),
    disposeOld:and(change,disposed(original)),disposeNew:and(ne(original,id),disposed(id)),
  };
  return t;
}
