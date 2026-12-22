// Exhaustive evaluation of enter with instrumented dependencies and symbolic agreement on all outcomes.
import assert from 'node:assert/strict';
import { fragment, hash } from './source.mjs';
import { controllers } from '../proofs/handoff.mjs';
import { and, eq, ite, op } from './logic.mjs';

function harness(source,rooms) {
  const {engine,known}=controllers(source);
  const prefix=[
    'async function exercise(requested,previous,occupied,still,software,cancelAt,failureAt,needsRescale) {',
    'const content={rooms}, noop=()=>{},poll={poll:noop}, expectedError=new Error("forced");',
    'const counts=new Map(), hit=k=>{counts.set(k,1+(counts.get(k)||0));};',
    'const make=(id,key)=>({id,scene:{userData:{}},dispose(){hit(key);}});',
    'let room=previous?make(previous,"disposeOld"):null, busy=occupied, warming=false;',
    'let exposed=previous,status=0,stage=0,failed=false;',
    'const signal={get aborted(){return cancelAt<=stage;},throwIfAborted(){if(this.aborted)throw expectedError;}};',
    'const roomState={get:()=>({id:exposed,progress:0}),set(s){',
    '  if(s.label!==rooms[requested].loading)throw Error("Incorrect loading label");',
    '  if(s.status==="ready"&&s.progress!==1)throw Error("Invalid completion percentage");',
    '  exposed=s.id;status=({loading:1,ready:2,failed:3})[s.status];',
    '}};',
    'const sleep=async ms=>{hit("fade");stage=1;if(ms!==245)throw Error("Unexpected fade interval");};',
    'const loadRoom=async (id,data,opts)=>{stage=2;hit("load");',
    '  if(id!==requested||opts.signal!==signal||data!==rooms[id])throw Error("Mismatched request");',
    '  if(failureAt===1)throw expectedError;return make(id,"disposeNew");};',
    'const bounded=async ()=>{hit("prepare");stage=3;if(failureAt===2)throw expectedError;};',
    'const warm=async r=>{hit("warm");stage=4;if(!r||r!==room)throw Error("Wrong warm room");if(failureAt===3)throw expectedError;};',
    'let ahead=null,lighting=null,crop,pausedStudy,renderTime,renderStart,steeringUntil,moving,steeringFrame,preview,requestedPreview,',
    '    intro,seen,over,tour,renderer,camera,mirror,maxAniso,clearance,bloomBuild,roomFov,view,viewTarget,t0;',
    'const SHOT=0,queue={clear:noop},releaseProbe=noop,setFocus=noop,byId=new Map(),known=new Set(),',
    '    post={precompile:noop,setExposure:noop},setFloors=noop,resetMode=noop,warmState=noop,resize=noop,',
    '    observer={clear:()=>needsRescale},pixelScale=()=>hit("scale"),timer={reset:noop},uTime={value:0},',
    '    fromCrane=()=>false,focus={cur:{pos:{copy:noop},tgt:{copy:noop}}},gliding=poll,smooth={set:noop},mouse={set:noop},',
    '    picks=poll,view$=poll,reader=poll,contact=poll,warmAhead=()=>hit("prefetch");',
    'const '+known.getText()+';',
    engine.getText(),
    'try{await enter(requested,{signal});}catch(e){if(e!==expectedError)throw e;failed=true;}',
    'const classify=id=>id==null?0:id===previous?1:id===requested?2:3;',
    'for(const [key,count] of counts)if(count!==1)throw Error("Repeated "+key);',
    'return {held:classify(room?.id),published:classify(exposed),status,busy,warming,failed,',
    '  ...Object.fromEntries(["fade","load","prepare","warm","scale","prefetch","disposeOld","disposeNew"].map(k=>[k,counts.has(k)]))};',
    '}',
  ].join('\n');
  return fragment([],['exercise'],{rooms},prefix).exercise;
}

const bools=[false,true],range=n=>Array.from({length:n},(_,i)=>i);
const axes=[
  ['roomClass',range(5)],['occupied',bools],['still',bools],['software',bools],['cancelAt',range(6)],['failureAt',range(4)],['needsRescale',bools],
];
function compile(t,table,key){
  const interned=new Map();
  function reduce(rows,level){
    const values=new Set(rows.map(r=>r.output[key]));
    if(values.size===1)return String([...values][0]);
    assert(level<axes.length,'Non-deterministic results in entry replay');
    const [name,domain]=axes[level];
    const entries=domain.map(value=>reduce(rows.filter(r=>r.input[level]===value),level+1));
    let expr=entries.at(-1);
    for(let i=entries.length-2;i>=0;i--)if(entries[i]!==expr)expr=ite(eq(name,domain[i]),entries[i],expr);
    if(interned.has(expr))return interned.get(expr);
    const sort=typeof rows[0].output[key]==='boolean'?'Bool':'Int';
    const id=t.declare('replay_'+key+'_'+interned.size,sort,expr);
    interned.set(expr,id);return id;
  }
  return reduce(table,0);
}

export async function entryReplay(source,t,rooms) {
  assert(['entry','entry-fixed'].includes(t.id));
  const run=harness(source,rooms),ids=Object.keys(rooms);
  assert.equal(ids.length,6);assert(!ids.includes('unknown-room'));
  const cases=new Map(),effects=new Set();
  let executions=0;
  for(const previous of [null,...ids])for(const requested of [...ids,'unknown-room']){
    const roomClass=requested==='unknown-room'?(previous?4:3):!previous?0:previous===requested?1:2;
    for(const occupied of bools)for(const still of bools)for(const software of bools)
    for(const cancelAt of axes[4][1])for(const failureAt of axes[5][1])for(const rescale of bools){
      const input=[roomClass,occupied,still,software,cancelAt,failureAt,rescale],id=input.join('/');
      const output=await run(requested,previous,...input.slice(1));
      const text=JSON.stringify(output);
      if(cases.has(id))assert.equal(JSON.stringify(cases.get(id).output),text,'Room renaming changed the engine result for '+id);
      else {
        assert.deepEqual(Object.keys(output),Object.keys(t.observation));
        assert(Object.values(output).every(v=>typeof v==='boolean'||Number.isInteger(v)));
        cases.set(id,{input,output});
      }
      effects.add(text);
      executions++;
    }
  }
  assert.equal(executions,49*2**4*6*4);
  assert.equal(cases.size,axes.reduce((n,[,values])=>n*values.length,1));
  const table=[...cases.values()];
  t.int('roomClass',ite(op('<=','requested',6),ite(eq('previous',0),0,ite(eq('requested','previous'),1,2)),ite(eq('previous',0),3,4)));
  const checks=Object.fromEntries(Object.entries(t.observation).map(([k,val])=>[k,eq(val,compile(t,table,k))]));
  for(const [label,keys] of [
    ['retained and published room identities, plus terminal status',['held','published','status']],
    ['lock, warming and exception state',['busy','warming','failed']],
    ['fade, load, preparation and rendering requests',['fade','load','prepare','warm']],
    ['rescaling, prefetch and both disposal events',['scale','prefetch','disposeOld','disposeNew']],
  ]) t.prove('Source replay agrees for '+label,and(...keys.map(k=>checks[k])));
  t.facts={executions,classes:cases.size,distinctOutputs:effects.size,fields:Object.keys(checks),tableSha256:hash(JSON.stringify(table))};
  return t;
}
