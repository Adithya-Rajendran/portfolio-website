// Statement-level ownership, retry, focus and reader dispatch in the navigation shell.
import assert from 'node:assert/strict';
import { ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment, effectValue } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, eq, ne, not, implies, between, ite } from '../lib/logic.mjs';
import { controllers } from './handoff.mjs';

const valid = id => between(id,1,6);
const callName = e => {
  assert(ts.isCallExpression(e),'Expected a call instead of '+e.getText());
  return e.expression.getText();
};
function arrival(source) {
  const {shell,busy} = controllers(source);
  const t = new Theory('arrival','Shell entry, exception handling, retry and arrival focus');
  const ask = t.int('id'), shown = t.int('shown'), earlier = t.int('earlierOwner'), route = t.int('routeAfterAwait');
  const failed = t.bool('previousFailure'), aborted = t.bool('aborted'), reject = t.bool('rejected');
  const arrival = t.bool('hasArrival'), chosen = t.bool('chosen'), target = t.bool('target');
  const focus = t.bool('hasKeyboardFocus'), read = t.bool('reader'), plain = t.bool('plain');
  const same = t.bool('historyMatches'), saved = t.bool('savedPick'), pick = t.bool('pickFound');
  const turn = t.bool('turnAvailable'), input = t.bool('inputAvailable');
  t.assume(between(ask,1,7),between(shown,0,6),between(earlier,0,6),valid(route));
  const f = new Flow(t,source,shell,'enterRoom',{
    id:num(ask),inflight:num(earlier),failed:flag(failed),previous:flag(false),key:flag(false),
  });
  f.inputs = () => ({
    'busy()':flag(predicate(busy.initializer.body,f.vars)),
    'isRoom(id)':flag(valid(ask)),'station.room.get().id':num(shown),'cancel.signal.aborted':flag(aborted),
    arrival:flag(arrival),'route().read':flag(read),'route().id':num(route),'plain()':flag(plain),
    'arrival.chosen':flag(chosen),'arrival.target':flag(target),'arrival.focus':flag(focus),
    pick:flag(pick),'history.get() === here':flag(same),'savedStop(id)':flag(saved),
    'station.turn':flag(turn),input:flag(input),null:num(0),
  });
  f.returned = (expr,pc,item) => {
    assert.equal(callName(expr),'enterRoom');
    item.effect='retry';
    f.emit('retry',pc,{id:f.read(expr.arguments[0]).code,slot:f.get('inflight')});
  };
  f.action = (node,pc,item) => {
    const mark = (name,data={}) => {item.effect=name;f.emit(name,pc,data);};
    if (ts.isVariableStatement(node)) {
      const decls=node.declarationList.declarations;
      for (const decl of decls) {
        const name=decl.name.getText(), rhs=decl.initializer;
        if (name==='cancel') { assert.equal(rhs.getText(),'new AbortController()'); mark('allocate'); }
        else if (name==='arrival') {
          assert.equal(callName(rhs),'land');
          mark('land',{id:f.read(rhs.arguments[0]).code,slot:f.get('inflight')});
        } else if (name==='previous'||name==='key') {
          f.set(name,flag(f.test(rhs)),pc);
          mark(name);
        } else {
          assert.equal(name,'pick');
          assert.equal(callName(rhs),'station.picks.get().find');
          mark('lookup');
        }
      }
      return outcome(pc);
    }
    let e=expression(node);
    if (ts.isBinaryExpression(e)) {
      const [left,right]=assignment(e);
      if (left==='inflight') {
        if (ts.isObjectLiteralExpression(right)) {
          assert.equal(effectValue(right,'cancel').getText(),'cancel');
          f.set(left,f.read(effectValue(right,'id')),pc);
          mark('reserve');
        } else {
          f.set(left,f.read(right),pc);
          mark('release');
        }
      } else {
        assert(['unturn','document.title'].includes(left));
        mark(left);
      }
      return outcome(pc);
    }
    if (ts.isAwaitExpression(e)) {
      const call=e.expression;
      assert.equal(callName(call),'station.enter');
      assert.equal(effectValue(call.arguments[1],'signal').getText(),'cancel.signal');
      mark('enter',{id:f.read(call.arguments[0]).code,slot:f.get('inflight')});
      return f.mayThrow(node,pc,reject,'engine rejection');
    }
    const name=callName(e);
    assert(['transit','preview','fail','station.focus','requestAnimationFrame','document.body.classList.toggle','reconcile'].includes(name));
    const data={slot:f.get('inflight')};
    if (name==='transit') data.id=f.read(e.arguments[0]).code;
    if (name==='fail') f.set('failed',flag(true),pc);
    mark(name,data);
    return outcome(pc);
  };
  const {fail} = f.run('control','Includes the successful arrival and keyboard focus branches. The station promise, pick lookup, DOM calls, scheduled focus callback and downstream reconcile or retry are contract boundaries. A failed transfer calls fail. Its local latch assumes a first unreported error.');
  const did = n=>f.did(n);
  const accepted = and(not(failed),eq(earlier,0),valid(ask),ne(ask,shown));
  const terminal = and(accepted,reject,not(aborted)), retry=and(accepted,aborted);
  const ready = and(accepted,not(reject),not(aborted));
  const inspect = and(ready,arrival,not(read),eq(route,ask),not(plain));
  const prev = and(not(chosen),not(target),same,saved);
  const active = f.calls('enter')[0].data, next = f.calls('retry')[0].data;
  t.prove('Only an admissible destination allocates a controller, previews and calls the engine',
    and(...['allocate','reserve','transit','preview','enter'].map(n=>and(eq(did(n),accepted),f.once(n))),
      implies(accepted,and(eq(active.slot,ask),eq(active.id,ask),eq(f.calls('transit')[0].data.id,ask)))));
  t.prove('Every accepted entry releases its slot exactly once before relinquishing control',
    and(eq(did('release'),accepted),f.once('release'),eq(f.get('inflight'),ite(accepted,0,earlier))));
  t.prove('Only an active engine rejection reports a shell failure and it leaves no inflight owner',
    and(not(fail),eq(did('fail'),terminal),eq(f.get('failed'),or(failed,terminal)),
      implies(did('fail'),eq(f.calls('fail')[0].data.slot,0))));
  t.prove('Every cancelled entry retries the latest route with an empty slot, even on rejection',
    and(eq(did('retry'),retry),implies(retry,and(eq(next.id,route),eq(next.slot,0)))));
  t.prove('Only uncancelled successful entries can land, title the page or reconcile',
    and(...['land','document.title','document.body.classList.toggle','reconcile'].map(n=>eq(did(n),ready)),
      implies(ready,and(eq(f.calls('land')[0].data.id,ask),eq(f.calls('land')[0].data.slot,ask),
        eq(f.calls('reconcile')[0].data.slot,0)))));
  t.prove('Focus lookup requires a nonreading current arrival in station mode',eq(did('lookup'),inspect));
  t.prove('A saved stop only takes priority in the absence of an explicit arrival key',
    eq(f.get('previous'),and(inspect,prev)));
  t.prove('Immediate pick focus requires a chosen or restored pick',
    eq(did('station.focus'),and(inspect,pick,or(chosen,prev))));
  t.prove('Keyboard focus is scheduled only for a focus request or a restored pick',
    eq(did('requestAnimationFrame'),and(inspect,or(focus,and(pick,prev)))));
  t.prove('Turning is reconnected only with a successful arrival, station turn and input',
    eq(did('unturn'),and(ready,turn,input)));
  t.cover('A cancelled rejection retries a different route',and(did('retry'),reject,ne(ask,route)));
  t.cover('A successful completion can restore a previous stop',and(did('station.focus'),not(chosen)));
  return t;
}

function reconcile(source) {
  const {sync} = controllers(source);
  const t = new Theory('reconcile','Complete route reconciliation and reading dispatch');
  const failed=t.bool('failed'), owner=t.int('owner'), id=t.int('requested'), shown=t.int('shown');
  const plain=t.bool('plain'), read=t.bool('read'), same=t.bool('sameArticle'), reading=t.bool('reading');
  t.assume(between(owner,0,6),valid(id),between(shown,0,6));
  const f = new Flow(t,source,sync,'reconcile',{
    failed:flag(failed),inflight:num(owner),'inflight.id':num(owner),'r.id':num(id),'station.room.get().id':num(shown),
    'plain()':flag(plain),'r.read':flag(read),"f?.url?.split('#')[0] === r.read.split('#')[0]":flag(same),
    'f?.reads':flag(reading),"'projects'":num(2),
  });
  f.returned = (e,pc,item) => {
    assert.equal(callName(e),'back');
    item.effect='back';
    f.emit('back',pc);
  };
  f.action = (node,pc,item) => {
    if (ts.isVariableStatement(node)) {
      const names=node.declarationList.declarations.map(d=>d.name.getText()).join(' ');
      assert(['r','f','now model','previous','target'].includes(names));
      item.effect='read '+names;
      f.emit(names,pc);
      return outcome(pc);
    }
    const e=expression(node),call=ts.isVoidExpression(e)?e.expression:e;
    const name=callName(call);
    assert(['transit','inflight.cancel.abort','preview','enterRoom','readerPort.jump','readPost','station.focus'].includes(name));
    if (['transit','enterRoom'].includes(name)) assert.equal(call.arguments[0].getText(),'r.id');
    if (name==='readPost') assert.deepEqual(call.arguments.map(a=>a.getText()),['r.read','false']);
    item.effect=name;
    f.emit(name,pc);
    return outcome(pc);
  };
  f.run('control','All dispatch paths are symbolic. The route object, current focus, article identity, pick lookup and invoked UI operations are external values or effects.');
  const did = n=>f.did(n);
  const pending=and(not(failed),ne(owner,0)),free=and(not(failed),eq(owner,0));
  const ready=and(free,eq(id,shown),not(plain));
  const close=and(ready,not(read),reading);
  t.prove('A failed shell dispatches no effects',implies(failed,not(or(...f.effects.map(e=>e.pc)))));
  t.prove('While busy, preview always updates and transit only runs in station mode',
    and(eq(did('preview'),pending),eq(did('transit'),and(pending,not(plain)))));
  t.prove('Only a different destination cancels the existing owner',eq(did('inflight.cancel.abort'),and(pending,ne(owner,id))));
  t.prove('A new entry requires a free shell and a changed destination',eq(did('enterRoom'),and(free,ne(id,shown))));
  t.prove('Only a settled station may dispatch reader operations',eq(did('f'),ready));
  t.prove('An already focused article jumps while a different one opens',
    and(eq(did('readerPort.jump'),and(ready,read,same)),eq(did('readPost'),and(ready,read,not(same)))));
  t.prove('Leaving a reader calls Back outside Projects and restores focus inside Projects',
    and(eq(did('back'),and(close,ne(id,2))),eq(did('station.focus'),and(close,eq(id,2)))));
  return t;
}

export function shell(source) { return [arrival(source),reconcile(source)]; }
