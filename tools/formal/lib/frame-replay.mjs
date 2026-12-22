// Agreement between the JavaScript frame loop, its statement trace and the SMT path conditions.
import assert from 'node:assert/strict';
import { ts, fn, all, fragment, parse } from './source.mjs';
import { terms } from './inhabited.mjs';
import { stationFile } from '../proofs/handoff.mjs';

function evaluator(t,record){
  const vars=new Map();
  const slot=name=>{
    if(!vars.has(name))vars.set(name,vars.size);
    return vars.get(name);
  };
  function read(term){
    if(term==='true'||term==='false')return ()=>term==='true';
    if(/^\d+$/.test(term))return ()=>Number(term);
    if(!term.startsWith('(')){
      assert(vars.has(term),'Unknown frame term '+term);
      const i=slot(term);return v=>v[i];
    }
    const [op,...args]=terms(term),parts=args.map(read),[x,y,z]=parts;
    switch(op){
      case '=':return v=>x(v)===y(v);
      case 'distinct':return v=>x(v)!==y(v);
      case 'not':return v=>!x(v);
      case 'ite':return v=>x(v)?y(v):z(v);
      case 'and':return v=>parts.every(f=>f(v));
      case 'or':return v=>parts.some(f=>f(v));
      default:assert.fail('Unknown frame operator '+op);
    }
  }
  const load=[];
  for(const line of t.lines){
    const [command,name,,,value]=terms(line);
    if(command==='declare-const'){
      const i=slot(name);load.push((v,x)=>{v[i]=name.startsWith('in_')?x[name.slice(3)]:x[name];assert(v[i]!==undefined,name);});
    }
    if(command==='define-fun'){const f=read(value),i=slot(name);load.push(v=>{v[i]=f(v);});}
  }
  const paths=record.ledger.map(row=>read(row.pc)),events=record.branches.map(b=>[read(b.yes),read(b.no)]);
  return x=>{
    const v=[];
    for(const f of load)f(v,x);
    return {lines:paths.flatMap((p,i)=>p(v)?[i]:[]),branches:events.map(([a,b])=>a(v)?1:b(v)?0:-1)};
  };
}
function executable(node,record,trace){
  if(trace){
    const statements=all(node.body,n=>ts.isStatement(n)&&!ts.isBlock(n));
    assert.equal(statements.length,record.statements);
    const changes=[];
    const add=(pos,code)=>changes.push([pos-node.getStart(),code]);
    for(const [i,stmt] of statements.entries()){
      const wrap=!ts.isBlock(stmt.parent);
      assert(!wrap||ts.isIfStatement(stmt.parent));
      add(stmt.getStart(),(wrap?'{':'')+'__line('+i+');');
      if(wrap)add(stmt.end,'}');
      if(ts.isIfStatement(stmt)){
        add(stmt.expression.getStart(),'__guard('+i+',(');
        add(stmt.expression.end,'))');
      }
    }
    let text=node.getText();
    for(const [at,insert] of changes.sort((a,b)=>b[0]-a[0]))text=text.slice(0,at)+insert+text.slice(at);
    node=fn(parse('frame.ts',text),'frame');
  }
  return fragment([node],['frame','reset','after'],{},
    'function reset(state) { Object.assign(globalThis, state); } function after() { return [raf,tier,focus.f,repaint,readingChanged,!!pausedStudy,first,series.length]; }');
}

const gates='hidden active browse room busy warming changed quick repaint ready paused reading hold'.split(' ');
const noop=()=>{};
const vector=()=>({x:0,y:0,z:0,set:noop,lerp:noop,lerpVectors:noop,copy:noop,distanceTo:()=>2});
const standard={active:true,room:true,ready:true,settled:true,warmed:true,stable:true,same:true,observerSettled:true,
  instrumentSettled:true,stopped:true,automatic:true,manual:true,station:true,fx:true};
function fixture(x,trace){
  const external=[],log=name=>()=>{external.push(name);};
  const attempt=(name,failure)=>()=>{external.push(name);if(failure)throw name;};
  const poll={poll:log('poll')},store={set:log('set')};
  const position=vector(),pick={steady:x.steady,station:x.station?1:null,reads:!x.same,surface:'model',
    calm:()=>x.calmRequest,inspection:x.inspection?{place:log('inspect'),settled:()=>x.stopped}:undefined};
  const observer={place:()=>x.observer,settled:()=>x.observerSettled};
  const instrument={place:()=>x.instrument,settled:()=>x.instrumentSettled};
  const focus={pick,arc:x.arc,f:x.focusMoving?(x.near?.995:.25):1,dest:vector(),cur:{pos:vector(),tgt:vector()},
    from:{pos:vector(),tgt:vector()},to:x.target?{pos:vector(),tgt:vector()}:null};
  const stream={uploads:()=>3,settled:()=>true,frame:log('stream')};
  const room={id:x.projects?'projects':x.about?'about':'lobby',scene:{userData:{stream}},CLOSE:vector(),CLOSE_TGT:vector(),
    CAM:vector(),TGT:vector(),arc:1,picks:[{station:2}],reader:{offeredBy:()=>({station:x.station?1:null})},
    turn:x.turn?{front:()=>x.rotated?2:1,to:log('turn'),byHand:()=>x.manual,moving:()=>x.turning}:null,
    update:attempt('update',x.updateFailure),eyepiece:{iris:{value:x.iris?1:0}}};
  const gov={scalePinned:x.pin,tier:x.tier,scale:x.low?.5:1,fx:x.fx,rest:log('rest'),warm:x.warmed?0:1,
    settledMs:x.stable?2000:1999,update(){if(x.governor)this.tier=x.governorTier;return x.governor;}};
  const state={
    hidden:x.hidden,active:x.active,busy:x.busy,warming:x.warming,room:x.room?room:null,document:{documentElement:{classList:{contains:()=>x.browse}}},
    raf:99,requestAnimationFrame:()=>{external.push('schedule');return 7;},quality:0,getTextureQuality:()=>Number(x.changed),
    quickRead:x.quick,repaint:x.repaint,pausedStudy:x.paused?{}:null,readingChanged:x.reading,
    queue:{discard:log('discard'),ready:()=>x.ready,finish:log('finish')},clock:{getDelta:()=>.02},holdStudy:()=>x.hold,
    performance:{now:()=>100},presentedAt:0,uTime:{value:1},t0:0,pointed:store,wideAtRest:store,callFrames:log('notify'),
    probe:x.probe?{black:()=>x.measured?x.black:undefined}:null,releaseProbe:log('release'),tier:x.tier,gov,
    applyScale:log('scale'),timer:{reset:noop,drain:noop,begin:log('begin'),end:attempt('end',x.timerEndFailure)},
    reader:poll,focus,wasCalm:x.oldCalm,Q:new Set([...(x.requestedCalm?['calm']:[]),...(x.debug?['debug']:[])]),
    still:x.still,mobile:x.mobile,delayed:()=>x.delayed,drawn:x.recent?1:0,CALM:.1,automatic:x.automatic,slowFrames:2,
    THREE:{MathUtils:{clamp:(v,a,b)=>Math.min(Math.max(v,a),b)}},software:x.software,requestedPreview:x.requested,view:0,
    viewTarget:Number(x.different),steeringFrame:x.steering,steeringUntil:x.steeringTime?200:0,renderTime:.01,moving:x.oldMotion,
    preview:x.oldPreview,uploadsSeen:2,uploadLast:false,TIER_PINNED:x.locked,saveMode:log('save'),savedRoom:x.unsaved?null:room.id,
    seen:x.newPick?null:pick,setFocus(){focus.f=x.travellingAfterTurn?.3:1;external.push('focus');},
    fromCrane:()=>false,TRAVEL:1,intro:0,smooth:vector(),mouse:vector(),_hero:vector(),_close:vector(),_look:vector(),_p:vector(),flyby:log('fly'),
    camera:{position,lookAt:noop,updateMatrixWorld:noop},W:960,H:720,smooth01:y=>y,observer,instrument,roomFov:50,
    pixelScale:log('pixels'),renderStart:0,draw:attempt('draw',x.drawFailure),LIFT:.5,first:x.first,firstFrame:log('probe'),gl:{},
    over:null,setCursor:log('cursor'),pointer:x.pointer?{x:10,y:10}:null,aim:x.aim,aimed:x.due?0:1,hitAt:()=>null,
    hintTurnDone:store,picks:poll,focused:poll,gliding:poll,view$:poll,contact:poll,idOf:()=>null,
    canPrepareFallback:x.fallback,prepareFallback:log('fallback'),series:Array(x.large?400:1),brightness:()=>.4,
    __line:i=>trace.lines.push(i),__guard:(i,v)=>{trace.decisions.set(i,Number(!!v));return v;},
  };
  return {state,external};
}

export function frameReplay(source,t){
  const record=source.coverage.find(c=>c.id===t.id&&c.name==='stationFrame');
  const compute=evaluator(t,record),node=fn(source.tree(stationFile),'frame');
  const plain=executable(node,record,false),traced=executable(node,record,true);
  const names=t.lines.filter(l=>l.startsWith('(declare-const in_')).map(line=>line.split(' ')[1].slice(3));
  let runs=0,failures=0,count=0;
  const visited=new Set(),sides=new Set();
  function run(options){
    const x={...Object.fromEntries(names.map(n=>[n,false])),...standard,tier:0,governorTier:1,updateFailure:false,drawFailure:false,
      timerEndFailure:false,travellingAfterTurn:false,pickStation:1,frontStation:2,...options};
    x.black=x.measured&&x.black;x.focusMoving=!x.settled;x.turning=x.turn&&x.turning;x.byHand=x.turn&&x.manual;
    x.stopped=x.inspection&&x.stopped;x.lounge=x.still&&!!x.about&&!x.projects;
    const trace={lines:[],decisions:new Map()};
    function call(api){
      const {state,external}=fixture(x,trace);
      state.changeQuality=()=>api.reset({repaint:true,readingChanged:true});
      state.setTier=tier=>api.reset({tier});
      api.reset(state);
      let error=null;
      try{api.frame();}catch(e){if(!['update','draw','end'].includes(e))throw e;error=e;}
      return {external,error,after:Array.from(api.after())};
    }
    const actual=call(plain),observed=call(traced);
    assert.deepEqual(observed,actual);
    x.stillTravelling=actual.after[2]<1;
    const expected=compute(x);
    assert.deepEqual(trace.lines,expected.lines,'Statement disagreement in frame case '+runs);
    const branches=record.ledger.flatMap((r,i)=>r.kind==='IfStatement'?[trace.decisions.get(i)??-1]:[]);
    let pos=0;
    for(const [i,b] of record.branches.entries()){
      const side=expected.branches[i];
      if(b.kind==='if')assert.equal(branches[pos++],side,'Frame branch L'+b.line+' at '+runs);
      else{
        const method=b.kind.split(' ')[0],key=method==='room'?'update':method==='timer'?'end':'draw';
        const outcome=actual.external.includes(key)?Number(key==='update'?x.updateFailure:key==='draw'?x.drawFailure:x.timerEndFailure):-1;
        assert.equal(outcome,side);
      }
      if(side!==-1)sides.add(i+':'+side);
    }
    for(const n of trace.lines)visited.add(n);
    if(actual.error)failures++;
    count+=trace.lines.length;runs++;
  }
  for(let mask=0;mask<2**gates.length;mask++)run(Object.fromEntries(gates.map((key,i)=>[key,!!(mask&(1<<i))])));
  let seed=91;
  const bit=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>=2147483648;};
  for(let n=0;n<3072;n++){
    const input=Object.fromEntries(names.filter(k=>!gates.includes(k)).map(k=>[k,bit()]));
    run({...input,tier:Number(bit()),governorTier:Number(bit()),about:bit(),near:bit(),travellingAfterTurn:bit(),
      updateFailure:n%47===1,drawFailure:n%39===1,timerEndFailure:n%37===1});
  }
  run({software:true,inspection:true,stopped:true});
  run({updateFailure:true});run({drawFailure:true});run({timerEndFailure:true});run({timerEndFailure:true,drawFailure:true});
  const missed=record.ledger.filter((_,i)=>!visited.has(i)).map(r=>r.line);
  assert.deepEqual(missed,[],'Unexecuted frame lines '+missed);
  const missing=record.branches.filter((_,i)=>!sides.has(i+':0')||!sides.has(i+':1')).map(r=>r.line);
  assert.deepEqual(missing,[],'Missing branch outcomes on lines '+missing);
  return {runs,failures,statements:visited.size,events:count,sides:sides.size,entryCases:2**gates.length};
}
