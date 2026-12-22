// Source replay of the shell and engine with explicit promise scheduling.
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { fragment, fn } from './source.mjs';
import { controllers, stationFile } from '../proofs/handoff.mjs';
import { and, eq, implies, ne, or } from './logic.mjs';

const phases = ['idle','load','warm','ready','discarded','rejected','failed'];
const events = ['navigate','loaded','loadError','warmed','acknowledge','warmError'];
const code = state => JSON.stringify([state.phase,state.want,state.owner,state.shown,state.aborted]);

export function factory(source, rooms, direct = false) {
  const {busy,shell,sync,engine,valid,known} = controllers(source);
  const realWarm = fn(source.tree(stationFile),'warm');
  const harness = [
    'function create() {',
    'const content = {rooms}, noop = () => {}, poll = {poll:noop};',
    'const effects = [], trace = [], unexpected = [];',
    'let shown = null, here = "", failed = false, inflight = null, out = null, pending = null, work = null;',
    'let revision = 0, started = 0, serial = 0, phase = "idle", limit = 20;',
    'function effect(kind,id) { effects.push(kind); trace.push([kind,id,serial]); }',
    'const roomState = {get: () => ({id: shown, progress: 0}), set(s) {',
    '  shown = s.id; if (s.status === "ready") effect("publish",s.id);',
    '  if (s.status === "failed") effect("reject",null);',
    '}};',
    'function suspend(kind) { phase = kind; work = Promise.withResolvers(); return work.promise; }',
    'function runEngine() {',
    '  let busy = false, room = null, warming = false, ahead = null, lighting = null;',
    '  let crop,pausedStudy,renderTime,renderStart,steeringUntil,moving,steeringFrame,preview,requestedPreview,',
    '      intro,seen,over,tour,renderer,camera,mirror,maxAniso,clearance,bloomBuild,roomFov,view,viewTarget,t0;',
    '  const still=true, software=true, SHOT=0, queue={clear:noop}, releaseProbe=noop, setFocus=noop;',
    '  const byId=new Map(), known=new Set(), post={precompile:noop,setExposure:noop},setFloors=noop,',
    '      resetMode=noop, warmState=noop, resize=noop, bounded=() => direct ? suspend("warm") : Promise.resolve(), observer={clear:noop},',
    '      timer={reset:noop}, uTime={value:0}, fromCrane=()=>false, focus={cur:{pos:{copy:noop},tgt:{copy:noop}}},',
    '      gliding=poll,smooth={set:noop},mouse={set:noop},picks=poll,view$=poll,reader=poll,contact=poll,warmAhead=noop;',
    '  const loadRoom = (id) => {if(direct) effect("load",id);return suspend("load");};',
    '  const _look={copy:noop},gl={isContextLost:()=>false},drained=noop,basePass=noop,reflectionPass=noop,mainPass=noop,present=noop,SKIP=new Set();',
    '  camera={position:{copy:noop},lookAt:noop,updateMatrixWorld:noop};post.renderOffscreen=noop;',
    direct ? realWarm.getText() : 'const warm = () => suspend("warm");',
    '  const ' + known.getText() + ';',
    engine.getText(),
    '  return {enter, busy:()=>busy, room:()=>room?.id ?? null};',
    '}',
    'const motor=runEngine();',
    'const station = {',
    '  room:roomState, focused:{get:()=>null}, reader:{get:()=>({})},',
    '  enter(id, options) {',
    '    if (--limit < 0) throw Error("Repeated attempt without a load");',
    '    if (pending) unexpected.push(Error("Concurrent engine entry"));',
    '    started=revision; serial++; effect("start",id);',
    '    if (direct) return serial > 3 ? new Promise(noop) : motor.enter(id,options);',
    '    const gate=Promise.withResolvers(); pending=gate;',
    '    motor.enter(id,options).then(() => {',
    '      phase=shown === null ? "discarded" : "ready";',
    '    }, error => {phase="rejected"; out=error;});',
    '    return gate.promise;',
    '  }',
    '};',
    'const document={body:{classList:{toggle:noop}}}, route=()=>({id:here,read:null}),',
    '   split=noop, transit=noop, preview=noop, selectedModel=noop, plain=()=>false,',
    '   land=id=>{effect("land",id);return null;},message=String,fail=()=>{effect("fail",null);failed=true;};',
    'const ' + busy.getText() + ';',
    'const ' + valid.getText() + ';',
    sync.getText(),
    shell.getText(),
    'return {trace, unexpected,',
    '  first(id){here=id;enterRoom(id).catch(e=>unexpected.push(e));},',
    '  move(id){if(id!==here)revision++;here=id;reconcile();},',
    '  resolve(){const id=inflight.id;work.resolve({id,scene:{userData:{}},dispose:()=>effect("dispose",id),',
    '    update(){if (serial === 1) {effect("throw",id);throw Error("Injected failure in room.update");}}});},',
    '  reject(){work.reject(Error("Injected failure"));},',
    '  acknowledge(){const p=pending;pending=null;const fault=out;out=null;fault?p.reject(fault):p.resolve();},',
    '  snapshot(){',
    '    return {phase:failed?"failed":!inflight?"idle":phase,want:here,owner:inflight?.id??null,shown,',
    '      aborted:!!inflight?.cancel.signal.aborted,stale:!!inflight && revision!==started,',
    '      busy:motor.busy(),room:motor.room(),effects:effects.splice(0)};',
    '  }',
    '};',
    '}',
  ].join('\n');
  return fragment([],['create'],{rooms,AbortController,direct,performance},harness).create;
}

export async function replay(create, path, fault = false) {
  const session = create();
  session.first(path[0]);
  const snapshots = [];
  for (const action of path) {
    if (snapshots.length) {
      if (action === 'acknowledge') session.acknowledge();
      else if (action === 'loaded' || action === 'warmed') session.resolve();
      else if (action === 'loadError' || action === 'warmError') session.reject();
      else session.move(action);
    }
    await setImmediate();
    assert.equal(session.unexpected.length,0,String(session.unexpected[0]));
    const s = session.snapshot();
    if (!fault) {
      const label = path.join(' -> ');
      assert.equal(s.aborted,s.stale,label + '  cancellation does not match destination history');
      assert.equal(s.busy,['load','warm'].includes(s.phase),label + '  engine busy state');
      assert.equal(s.room,s.phase === 'warm' ? s.owner : s.shown,label + '  engine room');
      assert.equal(s.effects.length,new Set(s.effects).size,label + '  duplicate effect');
      if (s.phase === 'idle') assert.equal(s.shown,s.want,label + '  settled at the wrong room');
      if (s.phase === 'ready') assert.equal(s.shown,s.owner,label + '  published the wrong room');
    }
    snapshots.push(s);
  }
  return {snapshots, trace: session.trace};
}

function compare(before,action,after) {
  const event = events.includes(action) ? action : 'navigate';
  const input = [eq('phase',phases.indexOf(before.phase)),eq('event',events.indexOf(event)),
    eq('aborted',before.aborted),eq(eq('roomInFlight','desiredRoom'),before.owner === before.want)];
  if (event === 'navigate') {
    input.push(eq(eq('routeInput','desiredRoom'),action === before.want),eq(eq('routeInput','roomInFlight'),action === before.owner));
  }
  const encode = id => {
    if (id === null) return 0;
    if (id === before.want) return 'desiredRoom';
    if (id === before.owner) return 'roomInFlight';
    if (event === 'navigate' && id === action) return 'routeInput';
    throw Error('Unexpected room in the next state  ' + id);
  };
  const has = name => after.effects.includes(name);
  const output = [
    eq('newPhase',phases.indexOf(after.phase)),eq('newAbort',after.aborted),
    eq('newOwner',encode(after.owner)),eq('newPublishedRoom',encode(after.shown)),eq('nextRoom',encode(after.want)),
    eq('startLoad',has('start')),eq('callLand',has('land')),eq('failTransfer',has('fail')),
    eq('announceReady',has('publish')),eq('publishError',has('reject')),eq('disposeResult',has('dispose') && !has('start')),
    eq(ne('newStart','nextRevision'),after.stale),
  ];
  return [and(...input),and(...output)];
}

export async function explore(source,t,rooms) {
  const create = factory(source,rooms);
  const ids = Object.keys(rooms);
  assert.equal(ids.length,6);
  const seen = new Map(), queue = [], outcomes = new Map();
  let edges = 0, depth = 0;
  function visit(s,path) {
    if (seen.has(code(s))) return;
    seen.set(code(s),s);
    queue.push({s,path});
    depth = Math.max(depth,path.length - 1);
  }
  for (const id of ids) {
    const {snapshots:[s]} = await replay(create,[id]);
    assert.equal(code(s),JSON.stringify(['load',id,id,null,false]));
    visit(s,[id]);
  }
  for (const {s,path} of queue) {
    if (s.phase === 'failed') continue;
    const actions = [...ids];
    if (s.phase === 'load') actions.push('loaded','loadError');
    else if (s.phase === 'warm') actions.push('warmed');
    else if (s.phase !== 'idle') actions.push('acknowledge');
    if (s.phase === 'warm' && t.id === 'recovery') actions.push('warmError');
    for (const action of actions) {
      const next = [...path,action];
      const {snapshots} = await replay(create,next);
      assert.equal(code(snapshots.at(-2)),code(s),'Unstable replay');
      const after = snapshots.at(-1);
      const [input,output] = compare(s,action,after);
      if (outcomes.has(input)) assert.equal(outcomes.get(input),output,'Inconsistent room renaming at ' + next.join(' -> '));
      outcomes.set(input,output);
      edges++;
      visit(after,next);
    }
  }
  assert.deepEqual(new Set([...seen.values()].map(s => s.phase)),new Set(phases));
  t.prove('The replay table covers every enabled abstract event',implies('pre',or(...outcomes.keys())));
  t.prove('Every recorded successor and effect agrees with the symbolic transition',
    implies('pre',and(...[...outcomes].map(([input,output]) => implies(input,output)))));
  const example = ['projects','loaded','comms','projects','warmed','acknowledge','loaded','warmed','acknowledge'];
  const aba = await replay(create,example);
  assert.equal(aba.snapshots.at(-1).phase,'idle');
  assert.deepEqual(Array.from(aba.trace,step => Array.from(step)),[
    ['start','projects',1],['dispose','projects',1],['start','projects',2],['publish','projects',2],['land','projects',2],
  ]);
  return { states:seen.size, edges, patterns:outcomes.size, depth, example, effects:aba.trace };
}
