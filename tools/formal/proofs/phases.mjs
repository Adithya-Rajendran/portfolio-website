// The shipped phase calendars, moving sky range and settlement of phase-dependent textures.
import assert from 'node:assert/strict';
import { ts, all, one, method, local } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, real, num, predicate, lower } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, lt, le, neg, abs, formula } from '../lib/scalars.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { phaseReplay } from '../lib/phase-replay.mjs';
import { roomNames } from './routes.mjs';

export const phaseFile='src/engine/room/phases.ts';
const arrows=n=>all(n,ts.isArrowFunction);
const result=n=>n.body.statements.at(-1).expression;
const v=(m,k)=>local(m,k).initializer;
const env=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const angle='Angles in units of π radians, positive periods in the default clock path. Exact real arithmetic, sin in [−1,1]. The circular branch uses Euclidean wrapping of the standard JavaScript signed remainder.';
const statement=(block,i)=>block.body.statements[i].expression.right;
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const callbackNote='An arbitrary input among the items of the indicated array under normal built-in map and reduce semantics.';
const shape=(source,t,n,name,expression)=>{
  assert.equal(n.body.getText(),expression);
  source.account(t,n,name,'shape',{notes:callbackNote});
};
const init=tree=>one(tree,ts.isConstructorDeclaration,'Phases constructor');

const drift=tree=>formula(v(tree,'DRIFT'),env({'Math.PI':u}));

export function phaseSetup(source){
  const tree=source.tree(phaseFile),ctor=init(tree);
  const t=new Theory('phase-init','Source slots of the default and manual sky and initial chandelier phase','QF_LIRA');
  const n=t.int('rawPhases'),override=t.bool('override'),moving=t.bool('hasPeriod'),still=t.bool('still'),manual=t.bool('fixedRoll');
  const count=t.int('chandCount'),fixed=t.bool('fixedChandelier'),has=t.bool('usesLayers');
  t.assume(between(n,0,4294967295),between(count,0,4294967295));
  const select=statement(ctor,2),list=statement(ctor,3),[ind,radians,off,choose,available]=arrows(ctor);
  const any=one(ctor,q=>ts.isCallExpression(q)&&q.expression.getText().endsWith('?.some'),'layer test');
  const vars={"Q.has('roll')":flag(override),'Number.isNaN(ROLL_AT)':flag(not(manual)),'this.nsky':num(n),DRIFT:real(drift(tree)),
    'Math.PI':real(u),'CH_FIXED == null':flag(not(fixed)),'CH_AT.length':num(count),[any.getText()]:flag(has)};
  const stable=predicate(select,vars);
  const g=guarded(t,source,ctor,'Phases.constructor',vars,'period phases stable sources angles choose hold','e9a6ebb8d448ecb4f6364d48d19f6d8a700043d90ab82f7ac44096ede5275ee7',angle,
    {holes:[select,list,radians.body,off.body,choose.body]});
  const condition=predicate(list.condition,{'this.stabilized':flag(stable)});
  const branch=list.whenTrue.expression;
  const animate=predicate(branch.condition,{still:flag(still),'this.period':flag(moving)});
  const triplet=branch.whenTrue.elements.map(q=>lower(q,vars).code);
  assert.equal(triplet.length,3);assert.equal(branch.whenFalse.getText(),'[0]');
  assert.equal(list.whenFalse.expression.getText(),'Array.from');assert.equal(list.whenFalse.arguments[0].getText(),'{ length: this.nsky }');
  assert.equal(list.whenFalse.arguments[1],ind);assert.equal(ind.parameters[1].name.getText(),'i');
  assert.equal(ind.parameters.length,2);
  const index=t.int('rawIndex'),original=lower(ind.body,{i:num(index)}).code;
  body(source,t,ind,'Phases.originalIndex',callbackNote);
  t.prove('The stabilized path is selected only for automatic roll and three through 119 phases',
    eq(condition,and(not(override),not(manual),between(n,3,119))));
  t.prove('Stabilized motion uses exactly the first two and last source, in bounds and pairwise different',
    implies(and(condition,animate),and(not(still),moving,eq(triplet[0],0),eq(triplet[1],1),eq(triplet[2],op('-',n,1)),
      ...triplet.map(x=>between(x,0,op('-',n,1))),op('distinct',...triplet))));
  t.prove('The one-slot branch occurs exactly for a stabilized sky with still motion or no period',
    eq(and(condition,not(animate)),and(stable,or(still,not(moving)))));
  t.prove('For a full source list the enumerated index is the raw texture index',
    implies(and(not(condition),between(index,0,op('-',n,1))),eq(original,index)));
  const degrees=t.real('degrees'),rad=formula(radians.body,env({d:degrees,'Math.PI':u}));
  body(source,t,radians,'Phases.radians',angle);
  t.prove('Angles supplied in degrees are converted to the corresponding multiples of π',eq(mul(rad,'180.0'),degrees));
  shape(source,t,off,'Phases.offset','Math.abs(Math.atan2(Math.sin(uTime.value * CH_SPEED - p), Math.cos(uTime.value * CH_SPEED - p)))');
  const best=t.int('best'),candidate=t.int('candidate'),old=t.real('bestError'),next=t.real('newError');
  const incumbent=lower(choose.body,{best:num(best),k:num(candidate),'off(p)':real(next),'off(CH_AT[best])':real(old)}).code;
  body(source,t,choose,'Phases.nearest',callbackNote+' Offsets are comparable finite numbers.');
  t.prove('With an in-range incumbent each reduction retains the first minimum error including ties',
    implies(and(between(candidate,0,op('-',count,1)),between(best,0,candidate)),
      and(between(incumbent,0,candidate),eq(incumbent,ite(lt(next,old),candidate,best)))));
  shape(source,t,available,'Phases.hasLayers',"info.tex_layers?.[`${g}_c`]");
  t.prove('Only a three-phase chandelier using layers and without a fixed angle enters the hold state',
    eq(g.did('hold'),and(not(fixed),eq(count,3),has)));
  const configurations=roomNames.map(name=>{
    const data=JSON.parse(source.read('assets-src/'+name+'/scene.json'));
    const raw=data.spin?.phases??0,period=data.spin?.period??0;
    assert(Number.isInteger(raw)&&Number.isFinite(period));
    assert([0,6].includes(raw)&&(!raw||period>0));
    return {name,raw,period};
  });
  const size=ite(condition,ite(animate,3,1),n);
  for(const {name,raw,period} of configurations){
    const parameters=and(not(override),not(manual),eq(n,raw),eq(moving,String(period!==0)));
    t.prove(name+' default clock uses at most three slots for every motion preference',
      implies(parameters,and(between(size,0,3),eq(size,raw?ite(still,1,3):0))));
  }
  t.facts={configurations};
  return t;
}

export function rollClaims(source){
  const tree=source.tree(phaseFile),m=method(tree,'rollAt');
  const t=new Theory('phase-angle','Fixed, paused, circular and stabilized animation angles','QF_NIRA');
  const fixed=t.bool('fixedAngle'),stopped=t.bool('stopped'),paused=t.bool('reduced'),stable=t.bool('stabilized');
  const now=t.real('t'),duration=t.real('period'),sine=t.real('sine'),degrees=t.real('degrees');
  t.assume(between(sine,neg(u),u),lt(z,duration));
  const first=m.body.statements[0].thenStatement.expression,rest=m.body.statements[1].thenStatement.expression;
  const rotating=v(m,'angle'),last=result(m);
  const g=guarded(t,source,m,'Phases.rollAt',{'Number.isNaN(ROLL_AT)':flag(not(fixed)),'this.period':flag(not(stopped)),still:flag(paused)},
    'fixed still rotate output','736e3fe8144961610eaaa654148c34da1d6542ec14219dd664905f16093380da',angle,{holes:[first,rest,rotating,last]});
  const pi={'Math.PI':real(u)},move=and(not(fixed),not(stopped),not(paused));
  const position=formula(first,{...pi,ROLL_AT:real(degrees)});
  t.prove('A fixed angle has priority over still motion, which otherwise yields zero',
    and(occurred(g,'fixed',fixed),occurred(g,'still',and(not(fixed),or(stopped,paused))),
      occurred(g,'rotate output',move),eq(mul(position,'180.0'),degrees),eq(formula(rest,{}),z)));
  assert.equal(rotating.operatorToken.getText(),'/');assert.equal(rotating.right.getText(),'this.period');
  const numerator=formula(rotating.left,{...pi,t:real(now)});
  const args={'this.stabilized':flag(stable),DRIFT:real(drift(tree)),'Math.sin(angle)':real(sine),angle:real(div(numerator,duration))};
  const value=formula(last,args);
  t.prove('In continuous mode time in periods converts to whole revolutions',
    implies(not(stable),eq(value,div(mul('2.0',now),duration))));
  t.prove('Stabilized roll never exceeds three degrees in either direction',
    implies(stable,and(between(mul(value,'60.0'),neg(u),u),eq(mul(value,'60.0'),sine))));
  return t;
}

export function skyClaims(source){
  const tree=source.tree(phaseFile),m=method(tree,'skyAt');
  const t=new Theory('phase-sky','Valid texture indices and blend fraction for every sky orientation','QF_NIRA');
  const length=t.int('slotCount'),stabilized=t.bool('stabilized'),n=t.real('phaseCount'),roll=t.real('roll');
  const min='2.0';
  t.assume(between(length,0,4294967295),between(n,z,'4294967295.0'),
    implies(stabilized,and(between(n,'3.0','119.0'),between(mul('60.0',roll),neg(u),u),or(eq(length,3),eq(length,1)))),
    implies(not(stabilized),eq(n,op('to_real',length))));
  const small=m.body.statements[0].thenStatement.expression,driftBlock=m.body.statements[1].thenStatement;
  const p=v(m,'phase'),triple=driftBlock.statements[1].expression,scaled=v(m,'x'),base=v(m,'i'),out=result(m);
  const g=guarded(t,source,m,'Phases.skyAt',{'this.skySources.length':num(length),'this.stabilized':flag(stabilized)},
    'single phase pair cycle wrapped','1c845a4739a5f070ddce30d2296f59e5e5c555fd7dc34e03e4e34dfc6c9d2962',angle+' The caller uses the constructor contract, including the short list for still motion. The length-zero result is a sentinel and does not permit indexing a missing array.',
    {holes:[small,p,triple,scaled,base,out]});
  const stable=and(stabilized,eq(length,3)),full=and(not(stabilized),op('>=',length,2));
  const mode=and(occurred(g,'single',lt(length,2)),occurred(g,'phase pair',stable),occurred(g,'cycle wrapped',full));
  assert.equal(small.elements.length,3);
  t.prove('Zero and one source slots return the static triple. Otherwise only the matching phase branch runs',
    and(mode,...small.elements.map(x=>eq(lower(x,{}).code,0))));
  assert.equal(v(m,'n').getText(),'this.nsky');
  const phase=formula(p,env({'this.rollAt(t)':roll,'this.nsky':n,'Math.PI':u}));
  assert.equal(triple.elements.length,3);
  const [a,b,c]=triple.elements.map(x=>formula(x,{phase:real(phase)}));
  t.prove('Stabilized blending always starts at zero and uses index one or two selected by the sign',
    implies(stable,and(eq(a,z),eq(b,ite(lt(roll,z),'2.0',u)),le(z,b),lt(b,'3.0'))));
  t.prove('Stabilized blend weight is nonnegative and less than one even for the largest permitted phase count',
    implies(stable,and(eq(c,abs(phase)),le(z,c),lt(c,u))));
  t.prove('For every current six-phase sky the stabilized blend weight never exceeds five percent',
    implies(and(stable,eq(n,'6.0')),le(c,'0.05')));
  const raw=t.real('fractionalTurn');
  t.assume(lt(neg(u),raw),lt(raw,u));
  const mod=scaled.left;
  assert.equal(mod.operatorToken.getText(),'%');assert.equal(mod.right.getText(),'1');
  const inside=one(mod.left,q=>ts.isBinaryExpression(q)&&q.operatorToken.getText()==='%','first signed remainder');
  assert.equal(inside.getText(),'(this.rollAt(t) / (2 * Math.PI)) % 1');
  const positive=formula(mod.left,{[inside.getText()]:real(raw)});
  const wrapped=ite(lt(positive,u),positive,sub(positive,u));
  const x=formula(scaled,{[mod.getText()]:real(wrapped),n:real(n)});
  t.prove('The normalized signed remainder lies inside one revolution and scaling stays below the phase count',
    implies(full,and(lt(z,positive),lt(positive,min),le(z,wrapped),lt(wrapped,u),le(z,x),lt(x,n))));
  const at=t.int('integerPart'),value=t.real('unwrapped');
  const range=and(le(z,value),lt(value,n),le(op('to_real',at),value),lt(value,op('to_real',op('+',at,1))));
  assert.equal(base.getText(),'Math.floor(x) % n');assert.equal(out.elements.length,3);
  const next=out.elements[1];
  assert.equal(next.operatorToken.getText(),'%');assert.equal(next.right.getText(),'n');
  const id=lower(out.elements[0],{i:num(at)}).code;
  const offset=lower(next.left,{i:num(at)}).code;
  const nextIndex=ite(lt(offset,length),offset,op('-',offset,length));
  const weight=formula(out.elements[2],env({x:value,'Math.floor(x)':op('to_real',at)}));
  t.prove('Every floor in a full-list turn is already in range, and its successor wraps once at the final index',
    implies(and(full,range),and(eq(id,at),between(id,0,op('-',length,1)),between(nextIndex,0,op('-',length,1)),
      eq(nextIndex,ite(eq(at,op('-',length,1)),0,op('+',at,1))))));
  t.prove('The circular weight is the nonnegative fractional part, strictly below one',
    implies(and(full,range),and(le(z,weight),lt(weight,u),eq(add(op('to_real',at),weight),value))));
  return t;
}

export function settling(source){
  const tree=source.tree(phaseFile),m=method(tree,'settle'),phi=method(tree,'phi');
  const t=new Theory('phase-hold','Availability across layers, hold release and continuous resumption','QF_NIRA');
  const [layer,present,finished]=arrows(m),[assign,guard]=m.body.statements;
  const [set,reset]=guard.thenStatement.statements;
  const have=t.int('have'),bad=t.int('failed'),count=t.int('count'),contains=t.bool('present');
  const allOK=t.bool('priorPresent'),done=t.bool('priorSettled'),hold=t.bool('held');
  t.assume(between(have,0,count),between(bad,0,count),le(op('+',have,bad),count),le(count,4294967295));
  assert.equal(finished.parameters.length,1);assert.equal(finished.parameters[0].getText(),'e');
  const includes=predicate(present.body,{'e.have.has(k)':flag(contains)});
  const ready=predicate(finished.body,{'e.have.size':num(have),'e.failed.size':num(bad),'e.n':num(count)});
  const canUse=and(allOK,includes),complete=and(done,ready);
  const notes='Finite live array. For each layer, have and failed are disjoint subsets of the n valid slots. Every starts at true and conjoins each result. Finite clocks and angular speed use exact real arithmetic.';
  assert.equal(layer.body.expression.getText(),'live.every');assert.equal(layer.body.arguments[0],present);
  assert.equal(assign.expression.right.arguments[0],layer);
  assert.equal(guard.expression.right.expression.getText(),'live.every');assert.equal(guard.expression.right.arguments[0],finished);
  for(const [node,name] of [[layer,'slotReady'],[present,'hasSlot'],[finished,'isSettled']])body(source,t,node,'Phases.'+name,notes);
  const offset=set.expression.right;
  const g=guarded(t,source,m,'Phases.settle',{'this.chHold != null':flag(hold),[guard.expression.right.getText()]:flag(complete)},
    'availability shift release','f43fc65d14220637aebb76c9781d1485ee523369ac34c58983ea79b85962e957',notes,{holes:[present.body,offset]});
  assert.equal(reset.expression.right.getText(),'null');
  t.prove('Each slot starts available in an empty prefix and remains available exactly while every layer has it',
    and(g.did('availability'),eq(canUse,and(allOK,contains))));
  t.prove('A layer settles only when its remaining valid slot complement is empty, including failed slots',
    eq(complete,and(done,eq(op('-',op('-',count,have),bad),0))));
  t.prove('Offset and hold change together exactly on a held angle with all layers settled',
    occurred(g,'shift release',and(hold,done,eq(op('+',have,bad),count))));
  t.cover('Failed slots can complete a layer even when the slot is unavailable',and(g.did('release'),not(canUse),lt(0,bad),eq(have,0),not(contains)));
  const fixed=t.bool('fixed'),isStill=t.bool('still'),fixedAngle=t.real('fixedAngle'),held=t.real('heldAngle'),speed=t.real('speed');
  const time=t.real('time'),delay=t.real('delay'),old=t.real('initialOffset');
  const shifted=formula(offset,env({'this.chHold':held,'uTime.value':time,CH_SPEED:speed}));
  const off=ite(g.did('shift'),shifted,old),remaining=and(hold,not(g.did('release')));
  const first=result(phi),second=first.right.expression,free=second.whenFalse;
  for(const [test,key] of [[first,'CH_FIXED'],[free,'this.chHold']]){
    assert.equal(test.operatorToken.getText(),'??');assert.equal(test.left.getText(),key);
  }
  assert.equal(phi.body.statements.length,1);
  const read=(when,h,o)=>ite(fixed,fixedAngle,formula(second,{still:flag(isStill),
    [free.getText()]:real(ite(h,held,formula(free.right,env({t:when,CH_SPEED:speed,'this.chOff':o}))))}));
  body(source,t,phi,'Phases.phi',notes);
  const before=read(time,hold,old),after=read(time,remaining,off),future=read(add(time,delay),remaining,off);
  t.prove('Releasing the hold preserves the displayed angle at the exact time of transition',eq(before,after));
  t.prove('A fixed angle including zero wins over every motion state, followed by the still setting',
    and(implies(fixed,eq(future,fixedAngle)),implies(and(not(fixed),isStill),eq(future,z))));
  const motion=and(not(fixed),not(isStill));
  t.prove('The held angle is independent of the clock until every layer finishes',
    implies(and(motion,hold,not(complete)),eq(future,held)));
  t.prove('Once released the only additional displacement is elapsed time times angular speed',
    implies(and(motion,g.did('release')),eq(future,add(held,mul(delay,speed)))));
  t.prove('Repeated settling with no hold leaves accumulated time and offset intact',
    implies(and(motion,not(hold)),eq(future,add(mul(add(time,delay),speed),old))));
  return t;
}
export function phases(source){
  const setup=phaseSetup(source),hold=settling(source);
  hold.facts=phaseReplay(source,phaseFile,setup.facts.configurations);
  return [setup,rollClaims(source),skyClaims(source),hold];
}
