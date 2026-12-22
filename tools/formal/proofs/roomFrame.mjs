// Per-frame state changes, camera passes, exception cleanup and lighting policies.
import assert from 'node:assert/strict';
import { ts, fn, method, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { passReplay, skyReplay, updateReplay } from '../lib/room-frame-replay.mjs';
import { roomNames } from './routes.mjs';
import { roomPlan } from '../lib/packed.mjs';
import { outcome } from '../lib/control.mjs';
import { z, u, lt, le, add, sub, mul, abs, min, neg, formula } from '../lib/scalars.mjs';

export const frameFile='src/engine/room/frame.ts';
const v=(m,key)=>local(m,key).initializer;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const arrows=m=>all(m,ts.isArrowFunction);
const body=(s,t,n,key,notes)=>s.account(t,n,key,'body',{notes});
const integerMax=4294967295;
const step=(x,n=1)=>op('+',x,n);
const renderNotes='Synchronous renderer. Setup, material assignment and cleanup calls return normally unless a call is specifically selected to throw. No concurrent draw or target changes.';

export function shadowPass(source){
  const m=method(source.tree(frameFile),'prepass');
  const t=new Theory('room-prepass','Shadow setup, temporary state and renderer failure');
  const active=t.bool('shadow'),stop=faults(t,'bind render');
  const g=guarded(t,source,m,'RoomFrame.prepass',{shadow:flag(active)},
    'context camera low high projection position up aim world matrix layer override disable bind render enable reset',
    'bde0945cc763e6696674436fbd113be8ecae69785dc7f060ec1a32b2aaba2266',renderNotes+' Entry has a clear color pass and no scene material override. On success the next pass owns target selection.',
    {step:stop.step});
  const rendered=and(active,not(stop.failed.bind)),complete=and(active,stop.clear);
  t.prove('Rooms without shadows skip camera, layer, override, target and render work',
    occurred(g,'camera low high projection position up aim world matrix layer override disable bind',active));
  t.prove('Binding must succeed before rendering. Only a completed shadow draw restores both scene settings',
    and(eq(g.did('render'),rendered),occurred(g,'enable reset',complete),eq(g.result.fail,and(active,not(stop.clear)))));
  const override=and(g.did('override'),not(g.did('reset'))),disabled=and(g.did('disable'),not(g.did('enable')));
  t.prove('Both temporary settings are cleared on every normal exit',implies(g.result.done,and(not(override),not(disabled))));
  t.goal('A shadow render exception leaves the override material in place and automatic color clearing disabled',
    and(stop.failed.render,g.did('render'),g.result.fail,disabled,override),'sat','defect');
  return t;
}

export function lightPass(source){
  const m=method(source.tree(frameFile),'lightDrone');
  const t=new Theory('room-light','Writing drone cube capture, environment handoff and retirement');
  const deliver=t.bool('deliver'),stop=faults(t,'capture convert install dispose retire');
  const g=guarded(t,source,m,'RoomFrame.lightDrone',{deliver:flag(deliver)},
    'context cube position hide capture reveal environment dispose retire','f77b0a391f117abd552ca9f38295c965550fe3ced034ddb296ff89ceac1c1a47',
    renderNotes+' An unlit drone fixture starts visible. Shipped probes preclude this path after successful setup. Failure points include cube capture, PMREM conversion, environment setup and both retirement calls.',
    {step(k,f,n,pc){
      if(k==='environment'){
        const made=f.mayThrow(n,pc,stop.failed.convert,'cube conversion failure');
        f.emit('lit',made.next);
        const attached=f.mayThrow(n,made.next,stop.failed.install,'environment assignment failure');
        return outcome(attached.next,'false',or(made.fail,attached.fail));
      }
      return stop.step(k,f,n,pc);
    }});
  const captured=and(deliver,not(stop.failed.capture));
  const lit=and(captured,not(stop.failed.convert)),dispose=and(lit,not(stop.failed.install));
  t.prove('Capture requires a delivery point. A successful capture reveals the drone before environment conversion',
    and(occurred(g,'cube position hide capture',deliver),occurred(g,'reveal environment',captured),eq(g.did('lit'),lit)));
  t.prove('Both temporary resources have retirement calls on a successful setup and all modeled exceptions escape',
    and(eq(g.did('dispose'),dispose),eq(g.did('retire'),and(dispose,not(stop.failed.dispose))),
      eq(g.result.fail,and(deliver,not(stop.clear))),
      implies(and(deliver,g.result.done),occurred(g,'reveal lit dispose retire'))));
  t.prove('A failed conversion leaves the drone visible but without the new light',
    implies(and(deliver,stop.failed.convert),and(g.did('reveal'),not(g.did('lit')),not(g.did('dispose')),not(g.did('retire')))));
  t.goal('Cube capture can throw after hiding the drone, before restoring visibility or retiring either temporary resource',
    and(stop.failed.capture,g.result.fail,g.did('hide'),not(g.did('reveal')),not(g.did('dispose')),not(g.did('retire'))),'sat','boundary');
  return t;
}
export function reflectionCapture(source){
  const m=method(source.tree(frameFile),'capture');
  const t=new Theory('room-capture','Complete reflection guard and restoration across synchronous drawing failures');
  const cam=t.bool('camera'),uniform=t.bool('uniform'),target=t.bool('target'),blank=t.bool('blank');
  const active=and(cam,uniform,target,blank),stop=faults(t,'clear bind render');
  const g=guarded(t,source,m,'RoomFrame.capture',{liveCam:flag(cam),liveU:flag(uniform),liveRT:flag(target),liveBlank:flag(blank)},
    'context initial targets background clear hide bind render restoreBg restoreAlpha restoreImage restoreTarget',
    'e52a43493c320360d2f8f363540c0466834d98ba4137a45adc798fb6f8d3a863',renderNotes+' Entry texture is liveRT.texture. The caller can supply any previous background, target, cube face, mip and clear alpha. Cleanup setters must succeed.',
    {step:stop.step});
  t.prove('All four live reflection dependencies must be present to change the render state',
    occurred(g,'initial targets background clear',active));
  t.prove('The live texture is hidden before binding. A failed setup prevents rendering',
    and(occurred(g,'hide bind',and(active,not(stop.failed.clear))),
      eq(g.did('render'),and(active,or(stop.clear,stop.failed.render)))));
  t.prove('Every entered path restores background, clear alpha, live texture and target, even on a draw exception',
    and(occurred(g,'restoreBg restoreAlpha restoreImage restoreTarget',active),eq(g.result.fail,and(active,not(stop.clear)))));
  return t;
}
export function roomUpdate(source){
  const tree=source.tree(frameFile),m=method(tree,'update');
  const t=new Theory('room-frame','Frame ordering, optional effects and the drone light threshold','QF_NIRA');
  const sky=t.bool('sky'),matrix=t.bool('frame'),n=t.int('phaseCount'),angles=t.int('angleCount');
  const active=t.bool('pivot'),time=t.real('time'),before=t.real('last'),frames=t.int('unlitFrames'),lit=t.bool('lit');
  t.assume(between(n,0,integerMax),between(angles,0,integerMax),between(frames,0,9007199254740990),le(z,before),le(before,time));
  const optional=Object.fromEntries(['holo','route','drone','reader','advance','comms'].map(k=>[k,t.bool('with_'+k)]));
  const order=['tick','holo','route','drone','reader','advance','arrive','comms','screens','light'];
  const stop=faults(t,order.join(' '));
  const vars={skyU:flag(sky),frame:flag(matrix),NSKY:num(n),'PHASES.length':num(angles),
    drone:flag(optional.drone),'drone.lit':flag(lit),'++this.frames':num(step(frames))};
  const delta=call(m,'comms?.update').arguments[1],pivot=one(m,ts.isForOfStatement,'rotating object').statement.expression.right;
  const notes='Nondecreasing frame time in seconds and a safe frame counter. Each present component call can throw. Source rotation and time arithmetic are exact real. Three.js transforms, phase lookup, picking data and absent optional accesses are synchronous.';
  const g=guarded(t,source,m,'RoomFrame.update',vars,
    'parts tick angle rotate sun skyMatrix sky phi pivots turn chand holo route drone reader advance arrive comms last screens light',
    'ef813883ca44ed9448d99687af58ca246d09d307a5ee4b907e24c7de4c9f1e89',notes,{holes:[delta,pivot],step(k,f,node,pc){
      if(k==='pivots')return iteration(f,node,pc,active,'pivot');
      if(!order.includes(k))return;
      const test=optional[k]??'true';
      f.emit('called_'+k,and(pc,test));
      return f.mayThrow(node,pc,and(test,stop.failed[k]),k+' fails');
    }});
  const ready=not(stop.failed.tick);
  t.prove('A failed texture tick stops all later work. Rotation uses the sky frame only with its uniform and transform',
    and(occurred(g,'angle rotate sun phi pivots',ready),eq(g.did('skyMatrix'),and(ready,sky,matrix)),
      eq(g.did('sky'),and(ready,lt(0,n))),eq(g.did('chand'),and(ready,eq(angles,3))),eq(g.did('turn'),and(ready,active))));
  const phi=t.real('phi'),speed=t.real('rotationFactor');
  t.prove('Each rotating group applies exactly its own multiplier to the chandelier angle',
    eq(formula(pivot,{'phi':real(phi),turn:real(speed)}),mul(speed,phi)));
  const elapsed=formula(delta,{t:real(time),'this.last':real(before)});
  t.prove('The communications delta on a monotone clock is the elapsed time capped at one tenth of a second',
    and(eq(elapsed,min('0.1',sub(time,before))),between(elapsed,z,'0.1')));
  let alive='true';const orderClaims=[];
  for(const key of order.slice(0,-1)){
    const invoke=and(alive,optional[key]??'true');
    orderClaims.push(eq(g.did('called_'+key),invoke));
    alive=and(alive,not(and(optional[key]??'true',stop.failed[key])));
    if(key==='comms')orderClaims.push(eq(g.did('last'),alive));
  }
  t.prove('Active components run in source order until the first failure. The clock commits after communications and before screens',
    and(...orderClaims));
  const unlit=and(alive,optional.drone,not(lit));
  const light=and(unlit,le(3,frames));
  t.prove('The fourth unlit frame is the first eligible cube capture, and a lit drone always skips it',
    and(eq(g.did('light'),light),eq(g.result.fail,or(not(alive),and(light,stop.failed.light)))));
  const ctor=one(tree,ts.isConstructorDeclaration,'RoomFrame constructor');
  assert.equal(ctor.getText(),'constructor(readonly p: FrameParts) {}');
  source.account(t,ctor,'RoomFrame.constructor','shape',{notes:'Stores the frame collaborators as a parameter property.'});
  const state=all(tree,ts.isPropertyDeclaration).map(x=>x.getText());
  assert.deepEqual(state,['frames = 0;','last = 0;']);
  const now=ite(unlit,step(frames),frames);
  t.prove('The unlit counter advances once per eligible frame and remains an exact integer',
    and(between(now,frames,9007199254740991),eq(op('-',now,frames),ite(unlit,1,0))));
  return t;
}
export function bakedLight(source){
  const m=method(source.tree(frameFile),'update'),tree=source.tree('src/engine/room/index.ts');
  const init=fn(tree,'loadRoom'),make=fn(source.tree('src/engine/room/materials.ts'),'createLook');
  const t=new Theory('room-illumination','The six packed rooms exclude the unlit-drone fallback on normal entry');
  const prep=one(init,n=>ts.isIfStatement(n)&&n.thenStatement.getText().startsWith('drone.setEnv('),'environment setup');
  const available=one(make,n=>ts.isIfStatement(n)&&n.thenStatement.getText().includes('probeU = {'),'probe uniforms');
  assert(prep.end<local(init,'frame').getStart());
  assert.equal(prep.thenStatement.getText(),'drone.setEnv((drone.lit = probeEnvironment(renderer, probeU, probe)).texture);');
  assert.equal(v(make,'probe').getText(),'info.probe');
  assert.equal(available.expression.getText(),'probe');
  assert(v(make,'look').properties.some(p=>p.getText()==='probeU'));
  assert(v(make,'look').properties.some(p=>p.getText()==='probe'));
  const drone=t.bool('droneCreated'),n=t.int('frames');
  t.assume(between(n,0,9007199254740990));
  const light=m.body.statements.at(-1).expression;
  const plans=roomNames.map(name=>{
    const {info}=roomPlan(source,name);
    const has=!!info.probe,configured=!!info.drone;
    const exists=and(drone,String(configured));
    const lit=predicate(prep.expression,{probe:flag(has),probeU:flag(has),drone:flag(exists)});
    const capture=predicate(light,{drone:flag(exists),'drone.lit':flag(lit),'++this.frames':num(step(n))});
    return {name,exists,has,configured,lit,capture};
  });
  t.prove('All packed inputs provide a probe. Successful assignment precedes any frame eligible to use a drone',
    and(...plans.map(p=>and(String(p.has),eq(p.lit,p.exists),not(p.capture)))));
  t.cover('The Writing manifest allows a successfully lit drone',plans.find(p=>p.name==='writing').lit);
  t.facts={rooms:plans.map(({name,has,configured})=>({name,probe:has,drone:configured}))};
  return t;
}
const modulo=(node,name)=>{
  assert.equal(node.operatorToken.getText(),'%');assert.equal(node.right.getText(),name);return node.left;
};
export function cyclicDistance(source){
  const m=method(source.tree(frameFile),'skyLayer');
  const t=new Theory('room-distance','Sky fallback distance with signed remainder and circular wrap','QF_LRA');
  const n=t.real('period'),i=t.real('base'),candidate=t.real('candidate'),f=t.real('weight');
  t.assume(le(u,n),between(i,z,sub(n,u)),between(candidate,z,sub(n,u)),le(z,f),lt(f,u));
  const expr=v(m,'dm'),rem=all(expr,x=>ts.isBinaryExpression(x)&&x.operatorToken.getText()==='%');
  assert.equal(rem.length,2);
  const [outer,inner]=rem,inputs=vars({NSKY:n,i,m:candidate,f});
  const raw=formula(modulo(inner,'NSKY'),inputs);
  const shifted=formula(modulo(outer,'NSKY'),{...inputs,[inner.getText()]:real(raw)});
  const twice=add(n,n);
  t.prove('The first remainder equals its dividend and the shifted one is positive and below three revolutions',
    and(lt(neg(n),raw),lt(raw,n),lt(z,shifted),lt(shifted,add(twice,n))));
  const x=ite(lt(shifted,n),shifted,ite(lt(shifted,twice),sub(shifted,n),sub(shifted,twice)));
  const distance=formula(expr,{...inputs,[outer.getText()]:real(x)});
  const straight=abs(sub(candidate,add(i,f)));
  t.prove('The computed distance is the shorter of the two circular paths and never exceeds half a revolution',
    and(eq(distance,min(straight,sub(n,straight))),between(distance,z,mul(n,'0.5'))));
  t.prove('For a stabilized three-slot fallback, the base slot wins over either neighbor below five percent',
    implies(and(eq(n,'3.0'),eq(i,z),le(f,'0.05'),or(eq(candidate,z),eq(candidate,u),eq(candidate,'2.0'))),
      and(eq(eq(distance,f),eq(candidate,z)),le(f,distance))));
  return t;
}
export function chooseSky(source){
  const m=method(source.tree(frameFile),'skyLayer');
  const loop=one(m,ts.isForStatement,'sky scan');
  const t=new Theory('room-sky','Ready sky pair or earliest nearest resident fallback across the full scan','QF_LIRA');
  const n=t.int('sources'),index=t.int('index'),best=t.int('previous'),d=t.real('bestDistance'),dm=t.real('distance');
  const i=t.int('primary'),j=t.int('secondary'),a=t.bool('primaryReady'),b=t.bool('secondaryReady'),ready=t.bool('candidateReady'),blend=t.real('fraction');
  t.assume(between(n,1,integerMax),between(index,0,n),between(best,'(- 1)',op('-',index,1)),between(i,0,op('-',n,1)),between(j,0,op('-',n,1)),
    between(d,z,mul(op('to_real',n),'0.5')),between(dm,z,mul(op('to_real',n),'0.5')),le(z,blend),lt(blend,u));
  const existing=le(0,best),prior=ite(existing,d,op('to_real',n));
  const env={'tex.skyIn(i)':flag(a),'tex.skyIn(j)':flag(b),'tex.skyIn(m)':flag(ready),f:real(blend),k:num(best),dm:real(dm),d:real(prior)};
  const trial=predicate(loop.condition,{m:num(index),NSKY:num(n)});
  const set=loop.statement.statements.at(-1).thenStatement.statements;
  const winner=set[0].expression.right,nextDistance=set[1].expression.right;
  const g=guarded(t,source,m,'RoomFrame.skyLayer',env,'context pair show start loop measure update distance fallback','772e8d2ae1e837161bf97c4de36e8961b6fbb870b364f07902f388bd0836e1d7',
    'Phase lookup supplies valid indices and 0 ≤ f < 1. Each step starts with the earliest best available slot in the scanned prefix, or −1. Infinity is represented by a value strictly larger than all distances. Availability does not change inside the scan. Real distance is proved separately.',
    {holes:[loop.condition,v(m,'dm'),winner,nextDistance],step(k,f,node,pc){
      if(k==='loop')return iteration(f,node,pc,trial,'sky slot');
      if(k==='update')f.set('k',lower(winner,{m:num(index),i:num(i)}),pc);
      if(k==='distance')f.set('d',lower(nextDistance,{dm:real(dm),d:real(prior)}),pc);
    }});
  const show=and(a,or(eq(blend,z),b)),scan=not(show),visit=and(scan,lt(index,n));
  const change=and(visit,ready,or(not(existing),lt(dm,d)));
  t.prove('Both endpoints must be ready for a nonzero blend, and only the first endpoint is required at zero',
    and(eq(g.did('show'),show),occurred(g,'start loop',scan),eq(g.did('measure'),visit)));
  t.prove('The scan starts with no candidate. A nearer available slot wins, with the earlier index winning ties',
    and(implies(eq(index,0),not(existing)),occurred(g,'update distance',change),
      eq(g.get('k'),ite(change,index,best)),eq(g.get('d'),ite(change,dm,prior))));
  t.prove('With a candidate in the prefix the next minimum never increases and stays inside the scanned range',
    implies(and(visit,existing),and(le(g.get('d'),d),between(g.get('k'),0,index),
      eq(g.get('d'),ite(ready,min(d,dm),d)))));
  t.prove('At the end of the finite scan the fallback writes an in-range single slot iff a resident candidate exists',
    implies(and(scan,eq(index,n)),and(eq(g.did('fallback'),existing),implies(existing,between(g.get('k'),0,op('-',n,1))))));
  t.prove('Every fallback iteration shortens the remaining scan and never selects a future slot',
    implies(visit,and(lt(op('-',n,step(index)),op('-',n,index)),le(g.get('k'),index))));
  return t;
}
export function chandelier(source){
  const m=method(source.tree(frameFile),'chand'),[wave,accumulate,choose,normalize]=arrows(m);
  const t=new Theory('room-chandelier','Three available phases, normalized subsets and first-maximum fallback','QF_NIRA');
  const ids=[0,1,2],live=ids.map(k=>t.bool('ready'+k)),cos=ids.map(k=>t.real('cos'+k));
  const allReady=and(...live),any=or(...live);
  const notes='Exactly three angles, a dense boolean availability array and real arithmetic with each cosine in [−1,1]. The unit-sum result for all layers is conditional on the three cosines summing to zero. The formulas permit negative individual weights.';
  t.assume(...cos.map(x=>between(x,neg(u),u)));
  const near=v(m,'near');
  const g=guarded(t,source,m,'RoomFrame.chand',{'chIn.every(Boolean)':flag(allReady)},
    'context weights full partial normalize output','5acc0f1a8fe86ac681a352074497c49d2250f16701d8e90d8507f7c67d0256de',notes,
    {holes:[...arrows(m).map(a=>a.body),near.condition]});
  for(const [node,key] of [[wave,'coefficient'],[accumulate,'sum'],[choose,'nearest'],[normalize,'weight']])
    body(source,t,node,'RoomFrame.chand.'+key,notes);
  const w=cos.map((x,k)=>t.real('weight'+k,formula(wave.body,{'Math.cos(phi - p)':real(x)})));
  const total=xs=>op('+',...xs);
  const value=(xs,i)=>ite(eq(i,0),xs[0],ite(eq(i,1),xs[1],xs[2]));
  const target=normalize.body.expression;
  assert.equal(target.whenFalse.operator,ts.SyntaxKind.PlusToken);
  let sum=z,best='(- 1)';
  for(const k of ids){
    const vars={'chIn[k]':flag(live[k]),k:num(k),x:real(w[k])};
    sum=t.real('sum'+k,formula(accumulate.body,{...vars,a:real(sum)}));
    best=t.int('best'+k,lower(choose.body,{...vars,b:num(best),'w[b]':real(value(w,best))}).code);
  }
  const found=ite(live[0],0,ite(live[1],1,ite(live[2],2,'(- 1)')));
  const empty=predicate(near.condition,{'chIn.indexOf(true)':num(found)});
  const nearest=t.int('nearest',ite(empty,'(- 1)',best));
  const output=ids.map(k=>{
    const args={'chIn[k]':flag(live[k]),k:num(k),x:real(w[k]),near:num(nearest),s:real(sum)};
    const fallback=ite(predicate(target.whenFalse.operand.expression,args),u,z);
    return t.real('out'+k,ite(allReady,w[k],ite(predicate(target.condition,args),formula(target.whenTrue,args),fallback)));
  });
  t.prove('Available layers determine the branch, with all three coefficients between minus one third and one',
    and(eq(g.did('full'),allReady),occurred(g,'partial normalize output',not(allReady)),...w.map(x=>between(mul('3.0',x),neg(u),'3.0'))));
  t.prove('The complete triple has unit sum for zero-sum cosines',implies(and(allReady,eq(total(cos),z)),eq(total(output),u)));
  const visible=w.map((x,k)=>ite(live[k],x,z));
  t.prove('The partial sum excludes all unavailable phases and an empty selection has no winner',
    and(eq(sum,total(visible)),eq(eq(nearest,'(- 1)'),not(any))));
  const peak=value(w,nearest);
  t.prove('With any available phase the first index with maximal available weight wins ties',
    implies(any,and(between(nearest,0,2),value(live,nearest),...ids.map(k=>implies(live[k],
      and(le(w[k],peak),implies(eq(w[k],peak),le(nearest,k))))))));
  t.prove('No coefficient assigned to an unavailable phase is nonzero',
    and(...ids.map(k=>implies(not(live[k]),eq(output[k],z)))));
  const normalizeNow=and(not(allReady),lt('0.05',sum)),low=and(not(allReady),le(sum,'0.05'));
  t.prove('Above the threshold each normalized coefficient times the available weight recovers its contribution',
    implies(normalizeNow,and(...ids.map(k=>eq(mul(output[k],sum),visible[k])))));
  t.prove('The partial normalization has total weight one',
    implies(normalizeNow,eq(total(output),u)));
  t.prove('An empty chandelier at the first angle contributes no light in any channel',
    implies(and(not(any),eq(cos[0],u),eq(cos[1],neg('0.5')),eq(cos[2],neg('0.5'))),
      and(...output.map(x=>eq(x,z)))));
  t.prove('With small or negative sum only the winning phase contributes. With none available all weights vanish',
    implies(low,and(eq(total(output),ite(any,u,z)),...ids.map(k=>eq(output[k],ite(eq(k,nearest),u,z))))));
  return t;
}
export function roomFrame(source){
  const f=roomUpdate(source),sky=chooseSky(source),shadow=shadowPass(source);
  f.facts=updateReplay(source);sky.facts=skyReplay(source);shadow.facts=passReplay(source,roomNames);
  return [f,sky,cyclicDistance(source),chandelier(source),bakedLight(source),lightPass(source),shadow,reflectionCapture(source)];
}
