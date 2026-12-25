// Cubic and quintic camera easing, clamping and the focus time step in the frame loop.
import assert from 'node:assert/strict';
import { ts, fn, local, fragment, one } from '../lib/source.mjs';
import { Theory, and, eq, not, op, ite, between, implies } from '../lib/logic.mjs';
import { real, flag, num, lower } from '../lib/translate.mjs';
import { stationFile } from './handoff.mjs';

export const motionFile='src/engine/kit/motion.ts';
const z='0.0',u='1.0',le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b);
const sub=(a,b)=>op('-',a,b),mul=(...a)=>op('*',...a),plus=(...a)=>op('+',...a);
const min=(a,b)=>ite(le(a,b),a,b),max=(a,b)=>ite(le(a,b),b,a);
const clamp=(v,a,b)=>max(a,min(b,v));

function positiveDifference(n,p,q,r){
  const k=(n+1)/2;
  const fact=a=>a<2?1:a*fact(a-1);
  const terms=[];
  for(let i=0;i<k;i++)for(let j=k-i;j<=n-i;j++){
    const l=n-i-j,coefficient=fact(n)/(fact(i)*fact(j)*fact(l));
    terms.push(mul(coefficient+'.0',...Array(i).fill(p),...Array(j).fill(q),...Array(l).fill(r)));
  }
  return plus(...terms);
}

export function curveClaims(source){
  const tree=source.tree(motionFile),step=local(tree,'smoothstep').initializer,root=local(tree,'smooth01').initializer;
  const frame=fn(source.tree(stationFile),'frame'),ease=local(frame,'e').initializer;
  assert.equal(root.parameters[0].name.text,'x');
  assert.equal(step.body.getText(),'smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1))');
  const t=new Theory('easing','Monotone camera easing and bounded parallax','QF_NIRA');
  const x=t.real('earlier'),y=t.real('later'),ratio=t.real('observedRatio');
  t.assume(between(x,z,u),between(y,x,u));
  const p=t.real('leftSpan'),q=t.real('positiveGap'),r=t.real('rightSpan');
  t.assume(le(z,p),lt(z,q),le(z,r));
  t.prove('Distinct progress values supply a nonnegative left and right span with a positive gap',
    implies(lt(x,y),and(le(z,x),lt(z,sub(y,x)),le(z,sub(u,y)))));
  const cubic=v=>lower(root.body,{x:real(v)}).code;
  const quintic=v=>lower(ease,{view:real(v)}).code;
  for(const [n,read,title] of [[3,cubic,'Cubic focus'],[5,quintic,'Quintic view']]){
    t.prove(title+' easing fixes zero and one',and(eq(read(z),z),eq(read(u),u)));
    const expression=positiveDifference(n,x,sub(y,x),sub(u,y));
    t.prove(title+' change is the exact sum of nonnegative multinomial terms',eq(sub(read(y),read(x)),expression));
    t.prove(title+' change is strictly positive on all such spans',lt(z,positiveDifference(n,p,q,r)));
  }
  const scaled=t.real('boundedInput',clamp(ratio,z,u));
  t.prove('The normalized step clips both tails and leaves interior ratios unchanged',
    and(between(scaled,z,u),implies(le(ratio,z),eq(scaled,z)),implies(le(u,ratio),eq(scaled,u)),
      implies(between(ratio,z,u),eq(scaled,ratio))));
  const par=lower(local(frame,'par').initializer,{e:real(x)}).code;
  t.prove('Every in-range eased view keeps parallax between one quarter and one',between(par,'0.25',u));
  source.account(t,root,'smooth01','body',{notes:'Exact real arithmetic on the closed unit interval. Endpoint and difference identities imply monotonicity and range preservation.'});
  source.account(t,step,'smoothstep','body',{notes:'For a finite observed (t − a) / (b − a) with distinct endpoints. The library clamp implements the minimum and maximum contract. The cubic result follows the same easing proof.'});
  source.record('View easing and parallax',[ease,local(frame,'par').initializer],undefined,'symbolic');
  return t;
}

export function progressClaims(source){
  const t=new Theory('frame-progress','View and focus progress without overshooting a target','QF_LIRA');
  const station=fn(source.tree(stationFile),'createStation'),frame=fn(station,'frame');
  const travel=t.real('requestedTravel'),raw=t.real('frameInterval'),distance=t.real('focusDistance'),current=t.real('currentFocus');
  const delay=t.bool('delayed'),arc=t.bool('arc'),read=t.bool('read'),target=t.bool('target');
  const W=t.int('w'),H=t.int('h');
  t.assume(le(z,raw),le(z,distance),between(current,z,u),le(0,W),le(0,H));
  const env={interval:real(raw),'delayed()':flag(delay),'focus.arc':flag(arc),'focus.from.pos.distanceTo(focus.to?.pos ?? camera.position)':real(distance),
    'focus.pick?.reads':flag(read),'focus.to':flag(target),W:num(W),H:num(H)};
  const duration=lower(local(station,'TRAVEL').initializer,{"num('travel', 1.6)":real(travel)}).code;
  const movement=lower(local(frame,'movement').initializer,env).code;
  const trip=lower(local(frame,'trip').initializer,env).code;
  const fallback=local(frame,'travelTime').initializer;
  assert.equal(fallback.operatorToken.getText(),'||');assert.equal(fallback.left.getText(),'trip');
  const travelTime=ite(not(eq(trip,z)),trip,lower(fallback.right,env).code);
  const update=one(frame,n=>ts.isBinaryExpression(n)&&n.left.getText()==='focus.f'&&n.operatorToken.getText()==='=','focus fraction');
  const division=one(update,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='/','focus duration');
  assert.equal(division.left.getText(),'movement');
  const denominator=lower(division.right,{...env,trip:real(trip),travelTime:real(travelTime)}).code;
  t.prove('The view duration is positive. A delayed and ordinary frame cap movement at their respective limits',
    and(le('0.1',duration),between(movement,z,ite(delay,'0.56','0.18')),le(movement,raw)));
  t.prove('Arc travel lasts between 0.88 and 1.45 seconds, with zero reserved for direct movement',
    and(implies(arc,between(trip,'0.88','1.45')),implies(not(arc),eq(trip,z))));
  t.prove('The focus update denominator is positive and bounded for all routes and viewport sizes',
    and(between(denominator,'0.46','1.45'),implies(delay,eq(denominator,ite(arc,'0.6','0.46')))));
  const delta=t.real('focusDelta');
  t.assume(le(z,delta),eq(eq(delta,z),eq(movement,z)));
  const next=lower(update.right,{'focus.f':real(current),[division.getText()]:real(delta)}).code;
  t.prove('Positive movement strictly advances an unfinished focus and saturation preserves the endpoint',
    and(between(next,current,u),implies(and(lt(current,u),lt(z,movement)),lt(current,next)),implies(eq(movement,z),eq(next,current))));
  const change=one(frame,n=>ts.isBinaryExpression(n)&&n.left.getText()==='view'&&n.operatorToken.getText()==='+=','view change');
  assert.equal(change.right.getText(),'THREE.MathUtils.clamp(viewTarget - view, -movement / TRAVEL, movement / TRAVEL)');
  const view=t.real('view'),goal=t.real('goal'),step=t.real('viewDelta');
  t.assume(between(view,z,u),between(goal,z,u),le(z,step),eq(eq(step,z),eq(movement,z)));
  const remaining=lower(change.right.arguments[0],{viewTarget:real(goal),view:real(view)}).code;
  const v=plus(view,clamp(remaining,op('-',step),step));
  t.prove('The view step remains between its current position and target and moves at most one frame allowance',
    and(between(v,min(view,goal),max(view,goal)),between(sub(v,view),op('-',step),step)));
  t.prove('If the target is within one frame the view reaches it exactly',
    implies(between(remaining,op('-',step),step),eq(v,goal)));
  source.record('Frame travel, focus and view clamps',[update,change,local(frame,'trip'),local(frame,'movement'),local(station,'TRAVEL')],undefined,'symbolic');
  return t;
}

export function motion(source){
  const t=curveClaims(source),tree=source.tree(motionFile),reduced=local(tree,'reducedMotion');
  assert.equal(reduced.initializer.body.getText(),"matchMedia('(prefers-reduced-motion: reduce)').matches");
  const bindings=['reducedMotion','smooth01','smoothstep'];
  let enabled=false;
  const api=fragment(bindings.map(k=>local(tree,k).parent.parent),bindings,{
    THREE:{MathUtils:{clamp:(x,a,b)=>Math.min(b,Math.max(a,x))}},
    matchMedia:q=>{assert.equal(q,'(prefers-reduced-motion: reduce)');return {matches:enabled};},
  });
  const x=t.bool('motionPreference');
  const results=[false,true].map(value=>{enabled=value;return api.reducedMotion();});
  t.prove('Both preference values reach the motion flag unchanged',eq(x,ite(x,results[1],results[0])));
  source.account(t,reduced.initializer,'reducedMotion','finite',{notes:'The browser media query is fixed. Both possible Boolean results are executed.'});
  let last=-1;
  for(let i=0;i<=4096;i++){
    const position=i/4096,y=api.smooth01(position);
    assert(y>last&&y>=0&&y<=1);
    assert.equal(y,api.smoothstep(-1,1,position*2-1));
    last=y;
  }
  t.facts={samples:4097,preference:results};
  return [t,progressClaims(source)];
}
