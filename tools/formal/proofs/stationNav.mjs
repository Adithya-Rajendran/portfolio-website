// Door lookup, scheduled travel, cyclic tour order and the station reading API.
import assert from 'node:assert/strict';
import { ts, fn, method, call, local, one } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, not, implies, ite, op, between } from '../lib/logic.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { num, flag, lower, predicate } from '../lib/translate.mjs';
import { stationFile } from './handoff.mjs';
import { stationApi } from './stationTap.mjs';

const plus=(a,b)=>op('+',a,b),minus=(a,b)=>op('-',a,b),lt=(a,b)=>op('<',a,b),neg='(- 1)';
function visit(source,root,api){
  const t=new Theory('station-visit','Door selection, focus and deferred travel');
  const busy=t.bool('busy'),go=t.bool('travelRequested'),leaving=t.bool('leaving'),host=t.bool('hostTravel');
  const focus=method(api,'focus'),visit=fn(root,'visit'),travel=fn(root,'travel');
  assert.equal(focus.parameters[1].getText(),'{ travel: go = true, destination, now } = {}');
  const f=recordedFlow(t,source,focus,'requestFocus',{busy:flag(busy),go:flag(go)},[
    ['find','const p = pickOf(id);'],['visit','visit(p, destination, now)'],['focus','setFocus(p, now)'],
  ],'The caller may disable travel. Arguments pass through unchanged. Lookups and callbacks return normally.');
  t.prove('A busy station ignores focus. Otherwise it looks up the pick once and either visits or focuses it',
    and(eq(f.did('find'),not(busy)),eq(f.did('visit'),and(not(busy),go)),eq(f.did('focus'),and(not(busy),not(go)))));
  const stops=t.bool('group'),single=t.int('singleDestination'),key=t.int('requested'),at=t.int('currentStop'),seen=t.bool('seen');
  t.assume(between(single,0,6),between(key,0,7),between(at,1,6),implies(seen,between(key,1,6)));
  const decl=local(visit,'to'),init=decl.initializer;
  assert.equal(init.whenTrue.getText(),'door.stops.find(([, id]) => id === destination)?.[1]');
  assert.equal(init.whenFalse.getText(),'door?.to');
  const find=one(visit,ts.isArrowFunction,'door selection');
  assert.equal(find.parameters[0].name.getText(),'[, id]');
  const match=predicate(find.body,{id:num(at),destination:num(key)});
  const prior=ite(seen,key,0),next=ite(seen,prior,ite(match,at,0));
  source.account(t,find,'matchesDoorStop','body',{notes:'An array search compares the requested destination with slot 1 on each step. IDs are tokenized, with 0 missing and 7 invalid.'});
  t.prove('An empty stop prefix has no match. Each new first match has exactly the requested destination',
    and(eq(next,ite(or(seen,eq(at,key)),key,0)),implies(seen,eq(next,prior)),implies(eq(key,0),eq(next,0))));
  const v=recordedFlow(t,source,visit,'visitPick',{'door?.stops':flag(stops),to:num(0)},[
    ['door','const door = pick?.door;'],['to',decl.parent.parent,(flow,n,pc)=>{
      assert.equal(n.declarationList.declarations.length,1);
      flow.set('to',num(ite(flow.test(init.condition),prior,single)),pc);
    }],['travel','travel(to)'],['focus','setFocus(pick, now)'],
  ],'A grouped door searches the stops in order using the prefix invariant. A single door has one optional target. The six possible room IDs are truthy.');
  const requested=ite(stops,ite(seen,key,0),single),has=ne(requested,0);
  t.prove('An unmatched grouped door focuses without falling back to the single-door address',
    and(eq(v.get('to'),requested),eq(v.did('travel'),has),eq(v.did('focus'),not(has))));
  const timer=one(travel,ts.isArrowFunction,'travel timer'),defer=call(travel,'setTimeout');
  assert.equal(defer.arguments.length,2);assert.equal(defer.arguments[0],timer);assert.equal(defer.arguments[1].getText(),'0');
  const write=defer.parent;
  assert.equal(write.left.getText(),'leaving');assert.equal(write.operatorToken.getText(),'=');
  const delay=recordedFlow(t,source,travel,'scheduleTravel',{id:num(requested),leaving:flag(leaving)},[['defer',write.parent]],
    'The timer handle is truthy and its callback runs later unless canceled. This is a scheduling guarantee.');
  t.prove('A pending departure prevents a second travel timer',eq(delay.did('defer'),and(has,not(leaving))));
  const run=recordedFlow(t,source,timer,'runTravelTimer',{'host.travel':flag(host)},[
    ['clear','leaving = null'],['host','host.travel(id)'],['enter','void enter(id)'],
  ],'Conditional on the timer firing once. Enter may return a promise whose settlement is separate.');
  t.prove('The timer clears the pending flag and uses exactly the available travel adapter',
    and(run.did('clear'),eq(run.did('host'),host),eq(run.did('enter'),not(host))));
  const back=fn(root,'back');
  assert.equal(back.body.getText(),'{ setFocus(focus.pick?.back?.() ?? null); }');
  source.account(t,back,'back','shape',{notes:'Passes the previous pick or null to setFocus.'});
  const forward=one(api,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='travel','station travel property').initializer;
  assert.equal(forward.getText(),'(to) => travel(to)');
  source.account(t,forward,'travel adapter','shape',{notes:'Direct forwarding of the destination.'});
  return t;
}

function tour(source,root){
  const t=new Theory('tour-step','Forward and backward wraparound for every nonempty tour');
  const step=fn(root,'step'),set=call(step,'setFocus'),index=set.arguments[0];
  assert.equal(set.arguments.length,1);assert(ts.isElementAccessExpression(index));assert.equal(index.expression.getText(),'t');
  const rem=index.argumentExpression;assert.equal(rem.operatorToken.getText(),'%');assert.equal(rem.right.getText(),'t.length');
  const n=t.int('length'),i=t.int('index'),d=t.int('direction'),busy=t.bool('busy');
  t.assume(between(n,1,4294967295),between(i,neg,minus(n,1)),or(eq(d,1),eq(d,neg)));
  const f=recordedFlow(t,source,step,'stepTour',{busy:flag(busy)},[
    ['tour','const t = tourOrder(), i = t.indexOf(focus.pick!);'],['focus',set.parent],
  ],'The tour is nonempty, the current pick may be absent and d is +1 or −1. Array order is a snapshot. Empty tours are separately exercised in JavaScript.');
  const a=t.int('dividend',lower(rem.left,{i:num(i),d:num(d),'t.length':num(n),'-1':num(neg)}).code);
  const twice=plus(n,n),subtract=ite(lt(a,n),0,ite(lt(a,twice),n,twice)),result=minus(a,subtract);
  t.prove('A step is ignored while the engine is busy',and(eq(f.did('tour'),not(busy)),eq(f.did('focus'),not(busy))));
  t.prove('The dividend is a safe integer between zero and twice the tour length. Its remainder is an in-range index',
    and(between(a,0,twice),op('<=',a,Number.MAX_SAFE_INTEGER),between(result,0,minus(n,1)),
      or(eq(a,result),eq(a,plus(result,n)),eq(a,plus(result,twice)))));
  t.prove('A pick outside the tour begins at the first or last entry according to direction',
    implies(eq(i,neg),eq(result,ite(eq(d,1),0,minus(n,1)))));
  t.prove('Forward movement wraps after the last entry. Backward movement wraps before the first',
    implies(not(eq(i,neg)),eq(result,ite(eq(d,1),ite(eq(i,minus(n,1)),0,plus(i,1)),ite(eq(i,0),minus(n,1),minus(i,1))))));
  return t;
}

function read(source,api){
  const t=new Theory('station-read','Reader selection, terminal fallback and preview identity');
  const busy=t.bool('busy'),id=t.bool('specifiedId'),known=t.bool('knownPick'),same=t.bool('alreadyFocused');
  const accepted=t.bool('canEnter'),article=t.bool('focusedEntry'),terminal=t.bool('terminal'),room=t.bool('room'),volume=t.bool('volume');
  t.assume(implies(same,known),implies(terminal,room));
  const node=method(api,'read'),book=local(node,'book'),query=book.initializer;
  assert.equal(query.whenTrue.getText(),'room.volumes[focus.pick?.current?.() ?? -1]');assert.equal(query.whenFalse.getText(),'null');
  const r=recordedFlow(t,source,node,'requestRead',{
    busy:flag(busy),'id != null':flag(id),p:flag(known),'p !== focus.pick':flag(not(same)),'p.enter?.()':flag(accepted),r:flag(article),
    room:flag(room),'focus.pick === room.terminal':flag(terminal),book:flag(false),
  },[
    ['false','false'],['lookup','const p = pickOf(id);'],['false','false'],['false','false'],['select','setFocus(p)'],
    ['enter','const r = focus.pick?.enter?.();'],['book',book.parent.parent,(f,n,pc)=>{
      assert.equal(n.declarationList.declarations.length,1);
      f.set('book',flag(and(f.test(query.condition),volume)),pc);
    }],['false','false'],['load','void readAt(book.url)'],['true','true'],['reader','setFocus(r)'],['true','true'],
  ],'Focused entry, terminal identity and its optional book are sampled after any selection. Success means dispatch. readAt can still reject or decline the request later.');
  const select=and(not(busy),id,known,not(same),accepted),valid=and(not(busy),or(not(id),and(known,or(same,accepted))));
  const enter=and(valid,article),load=and(valid,not(article),terminal,volume);
  t.prove('A busy, missing or unenterable selection fails before entering the focused pick',
    and(eq(r.did('lookup'),and(not(busy),id)),eq(r.did('select'),select),eq(r.did('enter'),valid)));
  t.prove('An immediate reader takes precedence over the terminal. A fallback requires an existing book',
    and(eq(r.did('reader'),enter),eq(r.did('book'),and(valid,not(article))),eq(r.did('load'),load),not(and(r.did('load'),r.did('reader')))));
  t.prove('Read returns a Boolean on every path and reports success exactly for one dispatched operation',
    and(r.result.ret,r.once('true'),r.once('false'),eq(r.did('true'),or(enter,load)),eq(r.did('false'),not(or(enter,load)))));
  t.cover('A valid terminal book can start a deferred read without an immediate reader',load);
  const prior=t.int('priorURL'),next=t.int('nextURL'),from=t.int('priorRoom'),to=t.int('nextRoom');
  t.assume(op('>=',prior,0),op('>=',next,neg),between(from,1,6),between(to,1,6));
  const filled=op('>',next,0),existing=eq(prior,next);
  const q=recordedFlow(t,source,method(api,'previewRead'),'previewReading',{
    'url === (pendingRead?.url ?? null)':flag(existing),url:flag(filled),room:num(to),'pendingRead?.room':num(from),
  },[['assign','pendingRead = url ? { room, url } : null'],['poll','reader.poll()']],
  'A missing URL is 0, the empty string is −1 and nonempty strings are positive identity tokens. Only a nonempty URL is stored.');
  const changed=or(ne(next,prior),and(filled,ne(to,from)));
  t.prove('A repeated nonempty preview needs the same room and URL to suppress a poll. Identical null previews are quiet',
    and(eq(q.did('assign'),changed),eq(q.did('poll'),changed)));
  t.cover('Changing only the room refreshes the preview',and(filled,existing,ne(to,from),q.did('poll')));
  const reading=t.bool('currentReader');
  const close=recordedFlow(t,source,method(api,'closeReader'),'closeReader',{'focus.pick?.reads':flag(reading)},[['back','back()']],
    'The current focused pick determines whether the back action is invoked.');
  t.prove('Closing the reader backs out precisely when reading is active',eq(close.did('back'),reading));
  return t;
}

export function stationNav(source){
  const root=fn(source.tree(stationFile),'createStation'),api=stationApi(source);
  return [visit(source,root,api),tour(source,root),read(source,api)];
}
