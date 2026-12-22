// Experience stop selection, drag and release state, angle wrapping and interpolation contracts.
import assert from 'node:assert/strict';
import { ts, fn, method, all, one, local, call, fragment } from '../lib/source.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { Theory, op, and, or, eq, not, ite, between, implies } from '../lib/logic.mjs';
import { turnReplay } from '../lib/turn-replay.mjs';

export const turnFile='src/engine/turn.js';
const z='0.0',u='1.0',neg='(- 1)';
const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),plus=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b);
const unit=a=>a+'.0';
const branch=(n,i=0)=>all(n,ts.isIfStatement)[i].expression;
const scale=v=>Number.isInteger(v)?unit(v):String(v);
const entries=['rest','held','coast','settle','ease'];
const modes=Object.fromEntries(entries.map((s,i)=>["'"+s+"'",num(i)]));

function stops(source,root,turn){
  const t=new Theory('turn-stops','Nearest stop selection, full turns and bidirectional wraparound','QF_LIRA');
  const near=local(root,'near').initializer,closest=local(root,'closest').initializer,step=method(turn,'step');
  const home=t.real('home'),heading=t.real('heading'),rounded=t.int('nearestWinding'),k=op('to_real',rounded);
  const delta=sub(heading,home);
  t.assume(le(sub(k,'0.5'),delta),lt(delta,plus(k,'0.5')));
  const angle=lower(near.body,{'homes[i]':real(home),ROUND:real(u),'Math.round((a - homes[i]) / ROUND)':real(k)}).code;
  t.prove('Nearest winding is congruent to the home angle and at most half a turn from the current angle',
    and(eq(sub(angle,home),k),between(sub(angle,heading),'(- 0.5)','0.5')));
  const other=t.int('otherWinding'),candidate=plus(home,op('to_real',other));
  t.prove('Any smaller winding is at least half a turn behind. A larger one is more than half a turn ahead',
    and(implies(lt(other,rounded),le(candidate,sub(heading,'0.5'))),implies(lt(rounded,other),lt(plus(heading,'0.5'),candidate))));
  const n=t.int('length'),prior=t.int('priorBest'),i=t.int('nextIndex'),j=t.int('alreadySeen');
  const old=t.real('bestDistance'),d=t.real('nextDistance'),previous=t.real('priorDistance');
  const initial=local(closest,'k').initializer;
  const loop=one(closest,ts.isForStatement,'nearest search');
  assert.equal(loop.initializer.getText(),'let i = 1');assert.equal(loop.incrementor.getText(),'i++');
  assert.equal(loop.statement.thenStatement.getText(),'k = i;');assert.equal(closest.body.statements.at(-1).getText(),'return k;');
  t.assume(between(n,2,4294967295),between(i,1,sub(n,1)),between(prior,0,sub(i,1)),between(j,0,sub(i,1)),
    le(z,old),le(z,d),le(old,previous),implies(lt(j,prior),lt(old,previous)),implies(eq(j,prior),eq(old,previous)));
  const wins=predicate(branch(closest),{'Math.abs(near(a, i) - a)':real(d),'Math.abs(near(a, k) - a)':real(old)});
  const best=ite(wins,i,prior),distance=ite(wins,d,old);
  t.prove('The nearest search starts at slot zero and never considers a past-the-end slot',
    and(eq(lower(initial,{}).code,0),eq(predicate(loop.condition,{i:num(i),N:num(n)}),'true'),
      not(predicate(loop.condition,{i:num(n),N:num(n)}))));
  t.prove('After any prefix the incumbent is an in-range minimizer. Equal distances keep the earlier slot',
    and(between(best,0,i),le(distance,previous),le(distance,d),implies(lt(j,best),lt(distance,previous)),implies(eq(old,d),eq(best,prior))));
  const position=t.int('front'),direction=t.int('direction'),total=t.int('count');
  t.assume(between(total,1,4294967295),between(position,0,sub(total,1)),or(eq(direction,1),eq(direction,neg)));
  const rem=call(step,'land').arguments[0];
  assert.equal(rem.operatorToken.getText(),'%');assert.equal(rem.right.getText(),'N');
  const outer=rem.left.expression,inner=outer.left;
  assert.equal(inner.operatorToken.getText(),'%');assert.equal(inner.right.getText(),'N');
  const sum=lower(inner.left,{'closest(T.a)':num(position),d:num(direction)}).code;
  const remainder=ite(eq(sum,total),0,ite(and(eq(sum,neg),eq(total,1)),0,sum));
  const withCount=lower(outer,{[inner.getText()]:num(remainder),N:num(total)}).code;
  const result=ite(lt(withCount,total),withCount,sub(withCount,total));
  t.prove('The double remainder is an in-range step for a nonempty array, including a singleton',
    and(between(sum,neg,total),between(withCount,0,sub(plus(total,total),1)),between(result,0,sub(total,1))));
  t.prove('One step wraps in each direction and is independent of manual angle winding',
    eq(result,ite(eq(direction,1),ite(eq(position,sub(total,1)),0,plus(position,1)),ite(eq(position,0),sub(total,1),sub(position,1)))));
  source.account(t,near,'nearestWinding','body',{notes:'Angles normalized to full turns. Ideal real arithmetic with JavaScript rounding ties toward positive infinity.'});
  source.account(t,closest,'closestStop','body',{notes:'Induction over nonempty dense points with finite angular distances. The singleton uses the initial incumbent and no iterations.'});
  source.account(t,step,'stepStop','body',{notes:'Integer displacement of +1 or −1. Both remainders are reduced in the proved finite range. The land callback has a separate control contract.'});
  return t;
}

function controls(source,root,turn,constants){
  const t=new Theory('turn-input','Manual and automatic Experience stop changes','QF_LIRA');
  const mode=t.int('mode'),n=t.int('stops'),to=t.real('targetIndex'),now=t.bool('now'),still=t.bool('still'),same=t.bool('sameHeading');
  const hand=t.bool('byHand'),speed=t.real('requestedSpeed'),near=t.real('frontDistance');
  t.assume(between(mode,0,4),between(n,1,4294967295),le(z,near));
  const env={...modes,'T.mode':num(mode),still:flag(still),now:flag(now),i:real(to),N:num(n),'turn.heading() === i':flag(same)};
  const notes='Normal non-reentrant callbacks with stable stop positions. The nearest-stop and land operations have separate contracts. A valid stop index is integral.';
  const land=recordedFlow(t,source,local(root,'land').initializer,'landOnStop',env,[
    ['angle','T.a = near(T.a, i)'],['zero','T.v = 0'],['goal','T.goal = i'],['rest',"T.mode = 'rest'"],
  ],notes);
  const grab=recordedFlow(t,source,method(turn,'grab'),'grab',env,[
    ['mode',"T.mode = 'held'"],['halt','T.v = 0'],['manual','T.hand = true'],['angle','T.a'],
  ],notes);
  const drag=recordedFlow(t,source,method(turn,'drag'),'drag',env,[['grab','turn.grab()'],['angle','T.a = a']],notes);
  const release=recordedFlow(t,source,method(turn,'release'),'release',env,[
    ['manual','T.hand = true'],['immediate','land(closest(T.a + lean))'],['speed','T.v = THREE.MathUtils.clamp(v, -TURN.FAST, TURN.FAST)'],
    ['lean','T.lean = lean'],['coast',"T.mode = 'coast'"],
  ],notes);
  const target=method(turn,'to');
  const visit=recordedFlow(t,source,target,'turnTo',env,[
    ['cancel','T.hand = false'],['jump','land(i)'],['ease',"Object.assign(T, { mode: 'ease', goal: i, from: T.a, v0: T.v, to: near(T.a, i), f: 0 })"],
  ],notes);
  const poke=recordedFlow(t,source,method(turn,'nudge'),'nudge',env,[['grab','turn.drag(turn.grab() + r)'],['release','turn.release(0)']],notes);
  t.prove('Landing stops velocity, records the goal and restores rest. Grabbing stops motion and takes manual control',
    and(...['angle','zero','goal','rest'].map(k=>land.did(k)),...['mode','halt','manual','angle'].map(k=>grab.did(k))));
  const holding=eq(mode,1),live=and(holding,not(still));
  t.prove('Dragging acquires control only when necessary. Nudging always grabs and releases',
    and(eq(drag.did('grab'),not(holding)),drag.did('angle'),poke.did('grab'),poke.did('release')));
  const max=scale(constants.FAST),min=op('-',max),velocity=ite(lt(speed,min),min,ite(lt(max,speed),max,speed));
  t.prove('Only a held turn can be released. Reduced motion lands immediately and coasting speed is capped at nine',
    and(eq(release.did('manual'),holding),eq(release.did('immediate'),and(still,holding)),
      ...['speed','lean','coast'].map(k=>eq(release.did(k),live)),between(velocity,'(- 9.0)','9.0')));
  const valid=and(le(z,to),lt(to,op('to_real',n))),immediate=or(now,still);
  t.prove('Out-of-range targets do nothing. Immediate moves land, and equal headings suppress a new animation',
    and(eq(visit.did('cancel'),valid),eq(visit.did('jump'),and(valid,immediate)),eq(visit.did('ease'),and(valid,not(immediate),not(same)))));
  t.goal('A fractional stop index passes the range test and reaches the angle lookup',
    and(eq(n,4),eq(to,'1.5'),visit.did('jump')),'sat','boundary');
  const fields=Object.fromEntries(turn.initializer.properties.filter(ts.isPropertyAssignment).map(p=>[p.name.getText(),p.initializer]));
  const moving=predicate(fields.moving.body,env),rest=predicate(fields.settled.body,env);
  const goal=t.int('goal'),front=t.int('front');
  t.assume(between(goal,0,sub(n,1)),between(front,0,sub(n,1)));
  const heading=lower(fields.heading.body,{...env,'T.goal':num(goal),'closest(T.a)':num(front),'Math.abs(near(T.a, closest(T.a)) - T.a)':real(near),
    '1e-6':real('0.000001'),null:num(neg)}).code;
  t.prove('Moving means coast or settle. Rest and ease are separate states',
    and(eq(moving,or(eq(mode,2),eq(mode,3))),eq(rest,eq(mode,0)),not(and(moving,rest)),eq(predicate(fields.byHand.body,{'T.hand':flag(hand)}),hand)));
  t.prove('Only a settling or easing turn reports the goal. At rest a near-aligned point reports the front stop',
    eq(heading,ite(or(eq(mode,3),eq(mode,4)),goal,ite(and(eq(mode,0),lt(near,'0.000001')),front,neg))));
  for(const [name,e] of Object.entries(fields))source.account(t,e,'turn.'+name,['angle','front'].includes(name)?'shape':'body',
    {notes:'Current mode and finite angular error. The front and goal are in range. The sentinel −1 represents a null heading.'});
  return t;
}

function animation(source,root,c){
  const t=new Theory('turn-animation','Coasting, spring settlement and ease endpoints','QF_LIRA');
  const mode=t.int('mode'),elapsed=t.real('dt'),fraction=t.real('fraction'),velocity=t.real('speed'),gap=t.real('gap');
  const env={...modes,'T.mode':num(mode),'Math.abs(T.v)':real(velocity),'TURN.SLOW':real(scale(c.SLOW)),
    'Math.abs(T.a - T.to)':real(gap),'1e-4':real('0.0001'),'1e-3':real('0.001')};
  t.assume(between(mode,0,4),between(elapsed,z,'0.18'),between(fraction,z,u),le(z,velocity),le(z,gap));
  const advance=fn(root,'advance'),expressions=all(advance,n=>ts.isVariableStatement(n)||ts.isExpressionStatement(n));
  const progress=local(advance,'f').initializer;
  assert.equal(progress.left.getText(),'T.f');assert.equal(progress.operatorToken.getText(),'=');
  const next=lower(progress.right,{'T.f':real(fraction),dt:real(elapsed),D:real(scale(c.GLIDE))}).code;
  env.f=real(next);
  const names='drag move rest goal align settle coefficients position velocity stopEase fraction ease speed land'.split(' ');
  assert.equal(names.length,expressions.length);
  const flow=recordedFlow(t,source,advance,'advanceTurn',env,names.map((name,i)=>[name,expressions[i]]),
    'The integration formulas are bound to the source. Magnitudes are observations just after integration. Uses nonnegative time deltas up to 0.18 s, as supplied by the route map. No unconditional eventual-settlement claim.');
  const coast=eq(mode,2),spring=eq(mode,3),ease=eq(mode,4);
  const same=(p,...keys)=>and(...keys.map(k=>eq(flow.did(k),p)));
  t.prove('Only coasting integrates drag and speed below 0.6 starts spring settlement',
    and(same(coast,'drag','move'),same(and(coast,lt(velocity,'0.6')),'rest','goal','align','settle')));
  t.prove('Spring landing requires both position and speed tolerances',
    and(same(spring,'coefficients','position','velocity'),eq(flow.did('stopEase'),and(spring,lt(gap,'0.0001'),lt(velocity,'0.001')))));
  t.prove('Easing advances monotonically. A final step lands exactly at completion',
    and(same(ease,'fraction','ease','speed'),between(next,fraction,u),eq(flow.did('land'),and(ease,eq(next,u))),
      implies(and(lt(z,elapsed),lt(fraction,u)),lt(fraction,next))));
  const from=t.real('startAngle'),to=t.real('targetAngle'),v0=t.real('initialVelocity');
  function evaluate(at){
    const bindings={f:real(at),f2:real(at),f3:real(at),D:real(scale(c.GLIDE)),'T.from':real(from),'T.to':real(to),'T.v0':real(v0)};
    return [11,12].map(i=>lower(expressions[i].expression.right,bindings).code);
  }
  const [start,initial]=evaluate(z),[end,last]=evaluate(u);
  t.prove('The Hermite curve begins at the incoming angle and velocity, and ends at the target with no velocity',
    and(eq(start,from),eq(initial,v0),eq(end,to),eq(last,z)));
  return t;
}

export function turnClaims(source){
  const tree=source.tree(turnFile),root=fn(tree,'createTurn'),turn=local(root,'turn');
  const config=local(tree,'TURN').parent.parent;
  const {TURN}=fragment([config],['TURN']);
  const tests=all(root,ts.isIfStatement).map(n=>n.expression);
  source.review('Turn state writes and arithmetic',[config,local(tree,'ROUND').parent.parent,root],'6a9dbd8f5d016f08c4a721dfd96beab93b03cb9c45e1bb9b7111677cfef39ad6',tests);
  return [stops(source,root,turn),controls(source,root,turn,TURN),animation(source,root,TURN)];
}
export function turn(source){
  const theories=turnClaims(source);
  theories[0].facts=turnReplay(source,theories[0]);
  return theories;
}
