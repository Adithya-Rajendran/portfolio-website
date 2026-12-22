// Room-status induction over all direct publications and the station lifetime methods.
import assert from 'node:assert/strict';
import { fn, local, method, ts, all, call } from '../lib/source.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { effectValue, lineOf } from '../lib/control.mjs';
import { Theory, and, eq, ite, or, not, ne, implies, between } from '../lib/logic.mjs';
import { num, flag, predicate, lower } from '../lib/translate.mjs';
import { controllers, stationFile } from './handoff.mjs';

const invariant=(status,id,progress)=>and(between(status,1,3),between(id,0,6),between(progress,0,100),
  implies(eq(status,2),and(ne(id,0),eq(progress,100))),implies(eq(status,3),eq(id,0)),
  implies(eq(status,1),and(between(progress,0,96),implies(ne(id,0),eq(progress,0)))));

function records(source,station,isolation){
  const t=new Theory('publication','Room-status invariant for every direct publisher');
  const {engine,known}=controllers(source);
  const box=local(station,'roomState').initializer;
  const writes=all(station,n=>ts.isCallExpression(n)&&n.expression.getText()==='roomState.set');
  const locations=writes.map(n=>lineOf(n));
  assert.deepEqual(isolation.facts.writes.filter(w=>w.key==='roomState.set').map(w=>[w.path,w.line]),locations.map(l=>[stationFile,l]));
  const inputs=[box,...writes].map(n=>n.arguments[0]);
  const event=t.int('sourcePosition'),id=t.int('requestedId'),old=t.int('previousRoom'),part=t.int('filePercent');
  const status=t.int('previousStatus'),advertised=t.int('previousId'),percent=t.int('previousPercent'),suppressed=t.bool('unchangedStore');
  t.assume(between(event,0,inputs.length-1),between(id,1,6),between(old,0,6),between(part,0,96),
    invariant(status,advertised,percent));
  const env={"'ready'":num(2),"'loading'":num(1),"'failed'":num(3),'room?.id ?? null':num(old),id:num(id),null:num(0),
    'roomState.get().progress':num(percent),f:num(part),'1':num(100),'0':num(0)};
  const rows=inputs.map((input,i)=>{
    if(i>0)assert.equal(effectValue(input,'label').getText(),'label');
    assert(ts.isObjectLiteralExpression(input)&&input.properties.every(p=>ts.isPropertyAssignment(p)||ts.isShorthandPropertyAssignment(p)));
    return ['status','id','progress'].map(k=>lower(effectValue(input,k),env).code);
  });
  const selected=rows[0].map((_,j)=>rows.slice(1).reduce((r,row,i)=>ite(eq(event,i+1),row[j],r),rows[0][j]));
  const [s,r,p]=selected.map((v,i)=>t.int(['status','id','percentage'][i],v));
  const next=[s,r,p].map((v,i)=>ite(suppressed,[status,advertised,percent][i],v));
  assert.equal(writes.length,5);
  assert.equal(local(engine,'label').initializer.getText(),'content.rooms[id].loading');
  t.prove('The initial store starts empty and loading at zero percent',and(eq(rows[0][0],1),eq(rows[0][1],0),eq(rows[0][2],0)));
  t.prove('Every direct status write has a bounded percentage and a legal room identifier',and(between(p,0,100),between(r,0,6)));
  t.prove('All ready publications carry the requested room and exactly one hundred percent',
    implies(eq(s,2),and(eq(r,id),eq(p,100))));
  t.prove('Every failure clears the advertised room and retains the last reported progress',
    implies(eq(s,3),and(eq(r,0),eq(p,percent))));
  t.prove('A loading record with an outgoing room can have only zero progress',
    implies(and(eq(s,1),ne(r,0)),and(eq(r,old),eq(p,0))));
  t.prove('Any sequence of direct publications preserves the status invariant even when a store update is suppressed',
    invariant(...next));
  t.cover('A late loading publication is compatible with a previously failed record',and(eq(status,3),eq(s,1),ne(p,0),not(suppressed)));
  const flagName=t.bool('stringId'),registered=t.bool('ownRoomKey');
  const active=predicate(known.initializer.body,{"typeof id === 'string'":flag(flagName),'Object.hasOwn(content.rooms, id)':flag(registered)});
  t.prove('An engine entry requires a string naming an own room key',eq(active,and(flagName,registered)));
  source.account(t,known.initializer,'isEngineRoom','body',{notes:'Type and own-key checks. Legal room codes and the six current entries follow the route proof.'});
  const fields=call(engine,'loadRoom').arguments[2],shown=effectValue(fields,'onShown');
  const room=t.bool('held'),busy=t.bool('busy');
  const handler=recordedFlow(t,source,shown,'onShown',{room:flag(room),busy:flag(busy)},[['show','host.onShown?.()']],
    'A possible show notification is gated by the room and lock at delivery. It does not compare a captured room identity.');
  t.prove('A host show notification is requested only with a held room and a free engine',eq(handler.did('show'),and(room,not(busy))));
  for(const [key,body] of [['titleOf','titles.get(path) ?? null'],['view','[W, H]'],['pointer','onScene']]){
    const fn=effectValue(fields,key);assert.equal(fn.body.getText(),body);
    source.account(t,fn,key,'shape',{notes:'Exact lookup or view-state projection supplied to loadRoom.'});
  }
  const [warning]=all(local(engine,'built'),ts.isArrowFunction);
  assert.equal(call(warning,'console.warn').arguments[1].getText(),'e');
  source.account(t,warning,'warnBuildFailure','shape',{notes:'A synchronous warning in the catch continuation for lighting and post-processing builds.'});
  t.facts={writes:locations,percentage:'integer hundredths',inputs:'The initial status, valid requests, previous room and calibrated progress callback. Direct setters only. External mutable aliases are outside scope.'};
  return t;
}

function lifetime(source,station){
  const api=local(station,'station'),start=method(api,'start'),dispose=method(api,'dispose');
  const t=new Theory('station-life','Starting and releasing the station and deferred renderer cleanup');
  const room=t.bool('roomPresent'),started=t.bool('alreadyStarted'),focus=t.bool('initialFocus'),leaving=t.bool('leavingTimer'),build=t.bool('hasBuild');
  const s=recordedFlow(t,source,start,'startStation',{room:flag(room),started:flag(started),"Q.has('focus')":flag(focus)},[
    ['start','started = true'],['focus',"setTimeout(() => setFocus(room?.picks[num('focus', 0)] ?? null), 300)"],['frame','frame()']],
  'One invocation under a stable synchronous snapshot. A delayed focus reads the then-current room.');
  const eligible=and(room,not(started));
  t.prove('Only an existing and unstarted room starts the frame loop, once per invocation',
    and(eq(s.did('start'),eligible),eq(s.did('frame'),eligible),s.once('frame'),eq(s.did('focus'),and(eligible,focus))));
  const cb=call(start,'setTimeout').arguments[0];
  source.account(t,cb,'initialFocus','shape',{notes:'The delayed callback reads the current room picks and falls back to null.'});
  const finish=local(dispose,'finish');
  const d=recordedFlow(t,source,dispose,'disposeStation',{leaving:flag(leaving),bloomBuild:flag(build)},[
    ['stop','started = false'],['queue','queue.clear()'],['probe','releaseProbe()'],['abort','ahead?.abort()'],
    ['frame','cancelAnimationFrame(raf)'],['timeout','clearTimeout(leaving)'],['room','room?.dispose()'],['clear','room = null'],
    ['define',finish.parent.parent],['schedule','void bloomBuild.then(finish)'],['now','finish()']],
  'One call to dispose. Optional handles are released when present. Deferred renderer cleanup occurs only on bloom build fulfillment. No claim of cleanup after a rejected or stalled build.');
  const destroy=['lighting?.dispose();','post.dispose();','mirror.rt.dispose();','programsOf(renderer).dispose();','renderer.dispose();'];
  assert.deepEqual(finish.initializer.body.statements.map(n=>n.getText()),destroy);
  source.account(t,finish.initializer,'finishRendererDisposal','shape',{notes:'Ordered call sites for lighting, post-processing, mirror target, programs and renderer disposal.'});
  t.prove('Station disposal clears room ownership and only cancels the exit timer when present',
    and(...['stop','queue','probe','abort','frame','room','clear'].map(n=>d.did(n)),eq(d.did('timeout'),leaving)));
  t.prove('Renderer cleanup is either requested now or attached once to the pending build',
    and(eq(d.did('schedule'),build),eq(d.did('now'),not(build)),d.once('schedule'),d.once('now')));
  const fulfilled=t.bool('buildFulfilled'),cleanup=or(d.did('now'),and(d.did('schedule'),fulfilled));
  t.prove('A fulfilled build cannot leave renderer cleanup unscheduled',implies(fulfilled,cleanup));
  t.cover('Renderer cleanup waits while a build has not fulfilled',and(build,not(fulfilled),not(cleanup)));
  return t;
}

export function publication(source,isolation) {
  const station=fn(source.tree(stationFile),'createStation');
  return [records(source,station,isolation),lifetime(source,station)];
}
