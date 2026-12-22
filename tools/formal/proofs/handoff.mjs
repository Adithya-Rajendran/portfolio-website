// Induction over accepted room changes and engine handoffs.
import assert from 'node:assert/strict';
import { all, call, fn, local, parentIf, ts } from '../lib/source.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, op, and, or, not, eq, ne, ite, implies, between } from '../lib/logic.mjs';

export const bootFile = 'src/app/shell/boot.ts';
export const stationFile = 'src/engine/station.ts';

export function controllers(source) {
  const boot = fn(source.tree(bootFile),'boot');
  const station = fn(source.tree(stationFile),'createStation');
  return {
    busy: local(boot,'busy'), shell: fn(boot,'enterRoom'),
    sync: fn(boot,'reconcile'), engine: fn(station,'enter'),
    valid: local(boot,'isRoom'), known: local(station,'isRoom'),
  };
}

function guards(source) {
  const {busy,shell,sync,engine,valid,known} = controllers(source);
  const syncChecks = sync.body.statements.filter(ts.isIfStatement);
  const reject = shell.body.statements.find(ts.isTryStatement).catchClause.block.statements[0];
  const engineChecks = engine.body.statements.filter(ts.isIfStatement);
  const drop = engine.body.statements.find(ts.isTryStatement).catchClause.block.statements.find(ts.isIfStatement);
  const recovery = all(engine,ts.isTryStatement).at(-1).catchClause;
  const tests = {
    busy: busy.initializer.body,
    stop: syncChecks[0].expression,
    owned: syncChecks[1].expression,
    abort: parentIf(call(sync,'inflight.cancel.abort')),
    change: syncChecks[2].expression,
    block: shell.body.statements[0].expression,
    fatal: reject.expression,
    retry: parentIf(call(shell,'enterRoom')),
    blocked: engineChecks[0].expression,
    dropped: drop.expression,
    discard: parentIf(call(engineChecks[2],'next.dispose')),
    release: engineChecks.at(-1).expression,
  };
  assert.equal(all(engine,n => ts.isAwaitExpression(n)).length,4);
  if (recovery) tests.warmDrop = recovery.block.statements.find(ts.isIfStatement).expression;
  const signature = recovery
    ? '47a126f94ffcc47a0e7220a217c794e1064511dfcc81df6cb067c3abda7e6a09'
    : '7106cfaed9327f5fa18468d1ab6c96163dc8a4aa820d991896cf4009353ce6ad';
  source.review('Room handoff effects',[busy,shell,sync,engine,valid,known],signature,Object.values(tests));
  return tests;
}

const [idle,load,warm,ready,discarded,rejected,failed] = [0,1,2,3,4,5,6];
const pending = p => between(p,load,rejected);
const settled = p => between(p,ready,rejected);
const valid = room => between(room,1,6);

function invariant({phase,want,owner,shown,aborted,revision,started}) {
  return and(
    between(phase,idle,failed),valid(want),between(started,0,revision),
    implies(eq(phase,idle),eq(shown,want)),
    implies(and(ne(phase,ready),ne(phase,idle)),eq(shown,0)),
    implies(eq(phase,ready),eq(shown,owner)),
    implies(not(pending(phase)),and(eq(owner,0),not(aborted),eq(started,revision))),
    implies(pending(phase),and(valid(owner),eq(aborted,op('<',started,revision)),
      implies(not(aborted),eq(owner,want)))),
    implies(eq(phase,discarded),aborted),
  );
}

function rank({phase,aborted}) {
  const left = ite(eq(phase,load),3,ite(eq(phase,warm),2,ite(settled(phase),1,0)));
  return op('+',left,ite(aborted,3,0));
}

export function handoff(source) {
  const g = guards(source);
  const t = new Theory(g.warmDrop ? 'recovery' : 'handoff',g.warmDrop ?
    'Room transfer with warm-up exceptions' : 'Room transfer safety and conditional progress');
  const phase = t.int('phase'), want = t.int('desiredRoom'), owner = t.int('roomInFlight'), shown = t.int('publishedRoom');
  const revision = t.int('revision'), started = t.int('startedAt'), aborted = t.bool('aborted');
  const before = {phase,want,owner,shown,revision,started,aborted};
  const choice = t.int('routeInput'), event = t.int('event');
  t.assume(valid(choice));
  const move = t.bool('navigate',eq(event,0)), loaded = t.bool('loaded',eq(event,1));
  const error = t.bool('loadError',eq(event,2)), warmed = t.bool('warmed',eq(event,3));
  const ack = t.bool('acknowledge',eq(event,4));
  const fault = t.bool('warmError',g.warmDrop ? eq(event,5) : 'false');
  const has = t.bool('inFlight',pending(phase));
  const stop = flag(eq(phase,failed));
  const signal = { 'signal?.aborted':flag(aborted), 'cancel.signal.aborted':flag(aborted) };
  const env = { failed:stop, inflight:flag(has), 'inflight.id':num(owner), 'r.id':num(choice), 'station.room.get().id':num(shown) };
  const disabled = predicate(g.stop,env);
  const owned = predicate(g.owned,env);
  const cut = predicate(g.abort,env);
  const change = predicate(g.change,env);
  const busy = predicate(g.busy,env);
  const block = (id,current,taken) => predicate(g.block,{
    'busy()':flag(taken), 'isRoom(id)':flag(valid(id)), id:num(id), 'station.room.get().id':num(current),
  });
  const blocked = (id,current,taken) => predicate(g.blocked,{
    busy:flag(taken), 'isRoom(id)':flag(valid(id)), id:num(id), 'room?.id':num(current),
  });
  const retry = predicate(g.retry,signal);
  const fatal = predicate(g.fatal,signal);
  const drop = g.warmDrop ? ite(fault,predicate(g.warmDrop,signal),predicate(g.dropped,signal)) : predicate(g.dropped,signal);
  const reject = t.bool('rejection',or(error,fault));
  const discard = predicate(g.discard,signal);
  const release = predicate(g.release,signal);
  const enabledAt = e => or(and(eq(e,0),ne(phase,failed)),and(or(eq(e,1),eq(e,2)),eq(phase,load)),
    and(or(eq(e,3),g.warmDrop ? eq(e,5) : 'false'),eq(phase,warm)),and(eq(e,4),settled(phase)));
  const enabled = t.bool('enabled',enabledAt(event));
  const inv = t.bool('invariant',invariant(before));
  const guard = t.bool('pre',and(inv,enabled));
  const arriving = t.bool('announceReady',and(warmed,not(release)));
  t.bool('publishError',and(reject,not(drop)));
  t.bool('disposeResult',or(and(loaded,discard),and(warmed,release),fault));
  const fire = t.bool('failTransfer',and(ack,eq(phase,rejected),fatal));
  const again = t.bool('retryRequested',and(ack,not(fire),retry));
  const land = t.bool('callLand',and(ack,not(fire),not(retry)));
  const nextRoom = t.int('nextRoom',ite(move,choice,want));
  const nextRev = t.int('nextRevision',ite(and(move,ne(choice,want)),op('+',revision,1),revision));
  const callShell = t.bool('callEnter',or(and(move,not(disabled),not(owned),change),again));
  const start = t.bool('startLoad',and(callShell,not(block(nextRoom,shown,ite(again,'false',busy)))));
  const cancel = t.bool('abortNow',and(move,not(disabled),owned,cut));
  const nextPhase = t.int('newPhase',
    ite(start,load,ite(move,phase,ite(loaded,ite(discard,discarded,warm),
      ite(reject,ite(drop,discarded,rejected),ite(warmed,ite(release,discarded,ready),ite(fire,failed,idle)))))));
  const next = {
    phase:nextPhase, want:nextRoom, revision:nextRev,
    started:t.int('newStart',ite(or(start,ack),nextRev,started)),
    aborted:t.bool('newAbort',ite(or(start,ack),'false',or(aborted,cancel))),
    owner:t.int('newOwner',ite(start,nextRoom,ite(ack,0,owner))),
    shown:t.int('newPublishedRoom',ite(start,0,ite(arriving,owner,shown))),
  };
  const cold = {phase:load,want:choice,owner:choice,shown:0,revision:0,started:0,aborted:'false'};
  const stable = {phase:idle,want:choice,owner:0,shown:choice,revision:0,started:0,aborted:'false'};
  const step = (label,body) => t.prove(label,implies(guard,body));
  const initialLoad=t.bool('invariantInLoadingPhase',invariant(cold));
  const initialRest=t.bool('invariantInIdlePhase',invariant(stable));
  t.prove('A cold start accepts any valid room',and(not(block(choice,0,'false')),not(blocked(choice,0,'false')),initialLoad));
  t.prove('A settled entry satisfies the invariant',initialRest);
  t.cover('The cold starting phase is possible',and(initialLoad,eq(phase,load),eq(owner,choice),inv,not(aborted)));
  t.cover('The settled starting phase is possible',and(initialRest,eq(phase,idle),eq(shown,choice),inv));
  step('Every event preserves request ownership',invariant(next));
  step('There is no overlapping room entry',and(implies(start,or(not(has),ack)),
    implies(has,block(choice,shown,busy)), implies(start,not(blocked(nextRoom,shown,'false')))));
  step('A different destination cancels the pending request',implies(and(move,has),eq(next.aborted,or(aborted,ne(owner,choice)))));
  step('Cancellation is sticky even after a return to the original room',implies(and(move,aborted),and(next.aborted,eq(next.started,started))));
  step('A cancelled completion cannot install the loaded room',implies(and(loaded,aborted),eq(nextPhase,discarded)));
  step('Cancelled loads do not publish an engine failure',implies(and(reject,aborted),eq(nextPhase,discarded)));
  step('A live error is reported to the shell',implies(and(reject,not(aborted)),eq(nextPhase,rejected)));
  step('Only the latest live request can publish ready or call land',
    implies(or(arriving,land),and(not(aborted),eq(owner,want),eq(started,revision))));
  step('An active rejection calls the failure handler at acknowledgement unless superseded',
    implies(ack,eq(fire,and(eq(phase,rejected),not(aborted)))));
  step('A superseded transfer restarts at the latest route or finds it ready',
    implies(and(ack,aborted),and(not(land),not(fire),ite(eq(shown,want),eq(nextPhase,idle),and(start,eq(next.owner,want))))));
  t.prove('Every live transfer has an enabled non-navigation step',implies(and(inv,has),
    or(...[1,2,3,4,5].map(enabledAt))));
  t.prove('The progress measure is bounded and zero only at rest or failure',
    implies(inv,and(between(rank(before),0,6),eq(eq(rank(before),0),not(has)))));
  step('Each completion strictly decreases the progress measure once routing stops',
    implies(not(move),op('<',rank(next),rank(before))));
  for (const [name,test] of Object.entries({ move,loaded,error,warmed,ack,start,arriving,fire,again,land,cancel })) {
    t.cover('Enabled event or outcome  ' + name,and(guard,test));
  }
  t.cover('A cancelled return to the same room still retries',and(guard,aborted,eq(owner,want),again,start));
  t.cover('A route change after publication can skip a duplicate load',and(guard,aborted,eq(owner,want),again,not(start)));
  if (g.warmDrop) {
    t.cover('A live warm-up exception can fail the transfer',and(guard,fault,not(aborted),eq(nextPhase,rejected)));
    t.cover('A cancelled warm-up exception can be dropped',and(guard,fault,aborted,eq(nextPhase,discarded)));
  }
  return t;
}
