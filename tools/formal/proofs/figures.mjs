// Symbolic input limits, rotation, storage, thermal balance and assessment for the station calculator.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { validateFigures } from '../lib/figure-oracle.mjs';
import { ts,all,fn,local,fragment,call,one } from '../lib/source.mjs';
import { Theory,and,or,eq,not,implies,ite,between,op } from '../lib/logic.mjs';
import { flag,num,real,lower,predicate } from '../lib/translate.mjs';
import { z,u,decimal,formula,le,lt,add,sub,mul,div,neg } from '../lib/scalars.mjs';
import { effectValue as field } from '../lib/control.mjs';
import { guarded } from '../lib/guarded.mjs';

export const figuresFile='src/station/figures.ts';
export const stationPage='src/pages/site/station.tsx';
const v=(m,key)=>local(m,key).initializer;
const result=m=>m.body.statements.at(-1).expression;
const designFile='public/station/model.json';
const last=(s,t,n,name,notes)=>s.account(t,n,name,'body',{notes});
const pi='3.141592653589793';
const square=x=>mul(x,x);
const fourth=x=>square(square(x));
const data=values=>Object.fromEntries(Object.entries(values).map(([k,d])=>['data.'+k,real(decimal(d))]));
const material='Real arithmetic with the actual station design and the input range from the site. The separate finite check compares JavaScript values with independent rational results.';

export function parameters(source){
  const study=JSON.parse(source.read(designFile)),file=source.tree(figuresFile);
  const page=source.tree(stationPage);
  const spec=local(page,'design').parent.parent;
  const prior=page.statements[page.statements.indexOf(spec)-1];
  assert.equal(prior.getText(),'const { geometry, inputs, orbit, nominalPower, nominalThermal, studyLimits } = study;');
  const {design}=fragment([prior,spec],['design'],{study});
  const {controls}=fragment([local(file,'controls').parent.parent],['controls']);
  assert.deepEqual(JSON.parse(JSON.stringify(controls)),{rpm:{min:0,max:3,step:.05},extraKW:{min:0,max:750,step:5},sinkK:{min:210,max:290,step:1}});
  assert.deepEqual(JSON.parse(JSON.stringify(design)),{radius:224,g0:9.80665,stance:1.8,walkSpeed:1.4,
    sunMin:63.78326741,eclipseMin:35.1962412,supply:1907.476278,storage:855.4,recovery:.9,load:760,
    extraHeat:171.24,rejection:1976.802482,panelK:300,sinkK:250});
  return {design,controls,file,page,study};
}

export function spinFormula(source){
  const {design,file}=parameters(source),m=fn(file,'rotation'),out=result(m);
  const t=new Theory('station-spin','Exact rotation law, floor and head order, zero and upper speed','QF_NRA');
  const rpm=t.real('rpm'),env={...data(design),'Math.PI':real(pi),rpm:real(rpm)};
  t.assume(between(rpm,z,'3.0'));
  const omega=formula(v(m,'omega'),env);
  const power=one(v(m,'factor'),n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='**','centripetal power');
  assert.equal(power.right.getText(),'2');
  const raw=formula(power.left,{...env,omega:real(omega)});
  const factor=formula(v(m,'factor'),{...env,[power.getText()]:real(square(raw))});
  const keys=['floor','head','speed','coriolis'];
  const props=keys.map(key=>field(out,key));
  const [floor,head,speed,coriolis]=props.map(n=>formula(n,{...env,factor:real(factor),omega:real(omega)}));
  source.review('Rotation outputs',[m],'ba4c62bde215a63449010edabf2aca0b002b23b437680428fe24ff197933ce24',[v(m,'omega'),v(m,'factor'),...props]);
  last(source,t,m,'rotation',material+' Uses the rational value 3.141592653589793 for Math.PI.');
  t.prove('Angular speed is proportional to the command. Rim speed and the Coriolis term use the same angular speed',
    and(eq(mul(omega,'30.0'),mul(pi,rpm)),eq(speed,mul('224.0',omega)),eq(coriolis,mul('2.8',omega))));
  t.prove('Floor acceleration and the difference at head height use the same square and the correct two radii',
    and(eq(mul('9.80665',floor),mul(square(omega),'224.0')),
      eq(mul('9.80665',sub(floor,head)),mul(square(omega),'1.8'))));
  t.prove('All outputs vanish together at rest and every positive speed gives a strictly larger floor reading',
    and(eq(eq(rpm,z),and(...[floor,head,speed,coriolis].map(x=>eq(x,z)))),implies(lt(z,rpm),lt(head,floor))));
  t.prove('Every setting keeps both gravity readings between zero and 2.26 and the wheel speed below 71',
    implies(le(square(rpm),'9.0'),and(le(z,head),le(head,floor),lt(floor,'2.26'),between(speed,z,'71.0'),between(coriolis,z,'0.88'))));
  const step=t.real('increase');
  const next=add(rpm,step);
  t.assume(le(z,step));
  t.prove('Each increase in angular speed changes its square by a nonnegative amount',
    and(eq(sub(square(next),square(rpm)),mul(step,add(rpm,next))),le(square(rpm),square(next))));
  t.prove('The upper end of the slider supplies a nonnegative difference for the monotonicity lemma',
    and(le(z,sub('3.0',rpm)),eq(add(rpm,sub('3.0',rpm)),'3.0'),eq(square('3.0'),'9.0')));
  t.prove('Applying the square comparison to the gap up to three gives nine as an upper bound',
    implies(and(eq(step,sub('3.0',rpm)),le(square(rpm),square(next))),le(square(rpm),'9.0')));
  return t;
}

function thermalFactor(m,env,t4){
  const expression=v(m,'thermal');
  const powers=all(expression,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='**');
  assert.deepEqual(powers.map(p=>p.left.getText()),['data.panelK','sink','data.panelK','data.sinkK']);
  const quartic=p=>{
    assert.equal(p.right.getText(),'4');
    return real(p.left.getText()==='sink'?t4:fourth(formula(p.left,env)));
  };
  return formula(expression,{...env,...Object.fromEntries(powers.map(p=>[p.getText(),quartic(p)]))});
}

export function thermalLaw(source){
  const {design,file}=parameters(source),m=fn(file,'balances');
  const t=new Theory('station-thermal','Sink input and positive cooling denominators','QF_NRA');
  const x=t.real('temperature'),d=t.real('increment'),y=add(x,d);
  const factor=s=>thermalFactor(m,data(design),fourth(s));
  const width=sub(fourth('300.0'),fourth('250.0'));
  t.assume(le(z,x),le(z,d));
  t.prove('The panel and nominal sink give a positive denominator. The nominal multiplier is one',
    and(lt(z,width),eq(factor('250.0'),u)));
  t.prove('A higher sink temperature can never increase the available radiator fraction',
    and(eq(mul(sub(factor(x),factor(y)),width),sub(fourth(y),fourth(x))),le(factor(y),factor(x))));
  t.prove('All allowed temperatures are reachable by a nonnegative increment from the lower endpoint and can reach the upper one',
    implies(between(x,'210.0','290.0'),and(le(z,sub(x,'210.0')),le(z,sub('290.0',x)),
      eq(add('210.0',sub(x,'210.0')),x),eq(add(x,sub('290.0',x)),'290.0'))));
  t.prove('The fourth power is ordered for all nonnegative arguments and increments',le(fourth(x),fourth(y)));
  t.prove('The resulting fourth-power endpoints are positive and below the panel term',
    and(eq(fourth('210.0'),'1944810000.0'),eq(fourth('290.0'),'7072810000.0'),lt(fourth('290.0'),fourth('300.0'))));
  return t;
}

const axes=['power','battery','heat'];
function table(m,design,extra,wing,panel,t4){
  const env={...data(design),extra:real(extra),wingOut:flag(wing),panelOut:flag(panel)};
  const get=n=>formula(n,env);
  const values={};
  for(const key of ['load','battery','need','supply','thermal','cooling','max']){
    const value=key==='thermal'?thermalFactor(m,env,t4):get(v(m,key));
    env[key]=real(value);values[key]=value;
  }
  const pair=v(m,'margin').body.expression;
  const limits=axes.map(key=>{
    const c=field(v(m,'limits'),key);
    assert.equal(c.expression.getText(),'margin');assert.equal(c.arguments.length,2);
    const [a,b]=c.arguments.map(get);
    const args={capacity:real(a),used:real(b)};
    return Object.fromEntries(['capacity','used','delta'].map(k=>[k,formula(field(pair,k),args)]));
  });
  const out=result(m);
  assert.equal(field(out,'limits').getText(),'limits');
  assert.equal(field(out,'max').getText(),'max');assert.equal(field(out,'load').getText(),'load');
  return {...values,limits};
}
const passes=r=>and(...r.limits.map(m=>le(z,m.delta)));

function reviewBalances(source,t,m){
  const limits=v(m,'limits'),fields=axes.map(k=>field(limits,k));
  const margin=v(m,'margin');
  const holes=[...['load','battery','need','supply','thermal','cooling','max'].map(k=>v(m,k)),
    ...fields.flatMap(c=>[...c.arguments]),...['capacity','used','delta'].map(k=>field(margin.body.expression,k))];
  source.review('Balance expressions and positions',[m],'65a9c28ae232f66f10771235250901f222a25e9fc5aba2423b8307a7fd293b63',holes);
  assert.equal(m.parameters.at(-1).initializer.getText(),'data.sinkK');
  last(source,t,m,'balances',material+' The station-thermal lemma bounds the fourth power. Toggling wing or panel loss removes one quarter of the corresponding resource.');
  last(source,t,margin,'balances.margin',material);
}

export function balanceFormula(source){
  const {design,file}=parameters(source),m=fn(file,'balances');
  const t=new Theory('station-load','The exact largest feasible steady load and the three signed limits','QF_NRA');
  const wing=t.bool('wingOut'),panel=t.bool('panelOut'),heat=t.real('sinkFourth');
  const extra=t.real('extra'),requested=t.real('requested'),step=t.real('increase');
  t.assume(between(heat,'1944810000.0','7072810000.0'),between(extra,z,'750.0'),le(z,requested),lt(z,step));
  const tab=(amount,x=wing,y=panel)=>table(m,design,amount,x,y,heat);
  const a=tab(extra),[power,storage,thermal]=a.limits;
  const consume=demand=>tab(sub(demand,'760.0'));
  const none=tab(extra,'false','false'),p=tab(extra,'true','false'),h=tab(extra,'false','true');
  reviewBalances(source,t,m);
  t.prove('Extra demand is added once. The three reported capacities are positive in every control setting',
    and(eq(a.load,add('760.0',extra)),between(a.load,'760.0','1510.0'),...a.limits.map(l=>lt(z,l.capacity))));
  t.prove('One lost wing removes exactly one quarter of the supply and leaves the storage and cooling capacities alone',
    and(eq(mul(p.limits[0].capacity,'4.0'),mul('3.0',none.limits[0].capacity)),
      ...[1,2].map(j=>eq(none.limits[j].capacity,p.limits[j].capacity)),le(p.max,none.max)));
  t.prove('One lost radiator removes one quarter of cooling and leaves power and storage alone',
    and(eq(mul(h.limits[2].capacity,'4.0'),mul('3.0',none.limits[2].capacity)),
      ...[0,1].map(j=>eq(none.limits[j].capacity,h.limits[j].capacity)),le(h.max,none.max)));
  t.prove('The power margin includes eclipse recharge losses and uses the same demand as the storage margin',
    and(eq(mul(storage.used,'60.0'),mul(a.load,'35.1962412')),
      eq(mul('0.9',sub(power.used,div(mul(a.load,'63.78326741'),'60.0'))),storage.used),
      eq(thermal.used,add(a.load,'171.24'))));
  t.prove('Each signed margin is capacity minus use, and a negative margin is exactly an overloaded resource',
    and(...a.limits.flatMap(r=>[eq(r.delta,sub(r.capacity,r.used)),eq(lt(r.delta,z),lt(r.capacity,r.used))])));
  const r=consume(requested);
  t.prove('The maximum does not depend on demand, remains positive and never exceeds 1113',
    and(eq(a.max,r.max),between(a.max,'191.0','1113.0')));
  t.prove('Every nonnegative requested load fits all three constraints exactly when at or below the computed maximum',
    and(eq(r.load,requested),eq(le(requested,a.max),passes(r))));
  t.prove('For every slider setting a deficit is shown exactly when at least one margin is negative',
    eq(lt(a.max,a.load),or(...a.limits.map(l=>lt(l.delta,z)))));
  const at=consume(a.max),over=consume(add(a.max,step));
  t.prove('At least one limit is tight at the maximum. Any positive increase makes at least one margin negative',
    and(passes(at),or(...at.limits.map(r=>eq(r.delta,z))),not(passes(over))));
  const b=consume(add(requested,step));
  t.prove('Increasing total demand strictly lowers each margin and can never restore a failed configuration',
    and(...r.limits.map((l,i)=>lt(b.limits[i].delta,l.delta)),implies(not(passes(r)),not(passes(b)))));
  for(const [i,name] of axes.entries())t.cover('Negative '+name+' margin occurs with allowed controls',lt(a.limits[i].delta,z));
  return t;
}
export function marginWords(source){
  const m=fn(source.tree(figuresFile),'assessment');
  const t=new Theory('station-assessment','Integer headroom and the smallest sufficient whole-kilowatt reduction','QF_LIRA');
  const limit=t.real('limit'),load=t.real('load');
  const room=formula(v(m,'room'),{max:real(limit),load:real(load)});
  const n=result(m),f=call(n,'Math.floor').arguments[0],c=call(n,'Math.ceil').arguments[0];
  const positive=predicate(n.condition,{room:real(room)});
  const a=formula(f,{room:real(room)}),b=formula(c,{room:real(room)});
  const g=guarded(t,source,m,'assessment',{max:real(limit)},'slack impossible advice','cffb09de9b32119b6afa43d201980a97549325d8a082cb5e67c921df6af9d62d',
    'Nonnegative demand, a finite real-valued maximum and mathematical floor and ceiling. Advice is in whole kilowatts before applying the control step.',
    {holes:[v(m,'room'),n.condition,f,c]});
  const lower=t.int('floor'),upper=t.int('ceil'),r=op('to_real',lower),s=op('to_real',upper);
  t.assume(le(z,load),le(r,a),lt(a,add(r,u)),lt(sub(s,u),b),le(b,s));
  t.prove('The external heat warning is exactly the case in which no nonnegative load fits',
    and(eq(g.did('impossible'),lt(limit,z)),eq(g.did('advice'),le(z,limit)),implies(g.did('impossible'),lt(limit,load))));
  t.prove('A left-over capacity message requires that the present load fits, including exact equality',
    eq(and(g.did('advice'),positive),le(load,limit)));
  t.prove('The number of additional whole kilowatts fits, and adding one more exceeds the limit',
    implies(and(g.did('advice'),positive),and(le(z,r),le(add(load,r),limit),lt(limit,add(add(load,r),u)))));
  t.prove('A shortage always requests a positive whole reduction, sufficient and minimal in integer steps',
    implies(and(g.did('advice'),not(positive)),and(lt(z,s),le(sub(load,s),limit),lt(limit,add(sub(load,s),u)))));
  return t;
}
export function decimalWords(source){
  const tree=source.tree(figuresFile),fixed=v(tree,'fixed'),signed=v(tree,'signed');
  const n=signed.body,callFixed=call(n,'fixed');
  assert.equal(fixed.body.expression.getText(),'number.toFixed');assert.equal(fixed.body.arguments.length,1);
  assert.equal(fixed.parameters[1].initializer.getText(),'1');
  assert.equal(callFixed.arguments.length,1);assert.equal(fixed.body.arguments[0].getText(),'digits');
  const t=new Theory('station-decimals','Explicit signs and nearest-tenth display under the decimal rounding contract','QF_LIRA');
  const value=t.real('input'),mag=callFixed.arguments[0];
  const prefix=one(signed,ts.isConditionalExpression,'sign');
  const sense=predicate(prefix.condition,{number:real(value)});
  assert.equal(prefix.whenTrue.text,'−');assert.equal(prefix.whenFalse.text,'+');
  const abs=formula(mag,{number:real(value)});
  source.review('Sign and absolute-value formatting',[fixed,signed],'d6f7aa982d4f8ff534fc2a7408eee708a31e5dadb5cc9ee3c51bc5f4d0d0f98e',[prefix.condition,mag]);
  const note='Finite inputs below 1e21 in magnitude. Assumes decimal toFixed rounding to the closest scaled integer with ties toward larger magnitude. Native decimal rendering is checked independently on the slider grid.';
  last(source,t,fixed,'fixed','The body delegates to number.toFixed with one digit by default. '+note);
  last(source,t,signed,'signed',note);
  const digit=t.int('digits'),used=lower(fixed.body.arguments[0],{digits:num(digit)}).code;
  t.assume(between(digit,0,100));
  t.prove('Every requested digit count in the supported range is forwarded without change',eq(used,digit));
  t.prove('The prefix is negative only for a negative margin and the forwarded magnitude preserves the value',
    and(eq(sense,lt(value,z)),le(z,abs),eq(ite(sense,neg(abs),abs),value)));
  const tenth=t.int('roundedTenths'),whole=op('to_real',tenth),scaled=mul('10.0',abs);
  t.assume(le(sub(whole,'0.5'),scaled),lt(scaled,add(whole,'0.5')));
  const rounded=ite(sense,neg(div(whole,'10.0')),div(whole,'10.0'));
  t.prove('The displayed signed decimal is within five hundredths of the unrounded input',
    and(le(z,whole),between(sub(rounded,value),'(- 0.05)','0.05')));
  t.prove('The rounded magnitude is zero exactly for margins smaller than half a tenth',
    eq(eq(tenth,0),lt(abs,'0.05')));
  t.cover('A positive nonzero margin can display as plus zero',and(lt(z,value),eq(tenth,0)));
  return t;
}

export function curvePoints(source){
  const m=fn(source.tree(figuresFile),'curve'),generate=call(m,'Array.from'),item=generate.arguments[1];
  const t=new Theory('station-curve','Coverage and step spacing of the 61-point gravity response curve','QF_LIRA');
  const x=v(item,'x'),y=v(item,'y'),N=field(generate.arguments[0],'length'),sample=call(y,'rotation').arguments[1];
  const command=one(item,ts.isConditionalExpression,'move or draw');
  assert.equal(command.whenTrue.text,'L');assert.equal(command.whenFalse.text,'M');
  const length=lower(N,{}).code;
  const i=t.int('point'),r=op('to_real',i),gravity=t.real('floorGravity');
  t.assume(between(i,0,60),between(gravity,z,'2.26'));
  const axis=formula(x,{i:real(r)}),rpm=formula(sample,{i:real(r)});
  const rotation=call(y,'rotation');
  assert.equal(rotation.arguments.length,2);assert.equal(rotation.arguments[0].getText(),'data');
  assert.equal(rotation.parent.name.text,'floor');
  const height=formula(y,{[rotation.parent.getText()]:real(gravity)});
  const draw=predicate(command.condition,{i:num(i)});
  source.review('Ordered path samples',[m],'954aecbc14b0861f5552edd8b61760ec08b1e3268c6c155149cd3edb6340d3eb',[N,x,y,command.condition]);
  const note='Ordinary Array.from visits once in order and join preserves that order. The floor reading has the bounds from station-spin. Two-decimal output assumes ordinary toFixed.';
  last(source,t,m,'curve',note);last(source,t,item,'curve.sample',note);
  t.prove('The path has a move at the origin followed by sixty line segments',
    and(eq(length,61),eq(draw,lt(0,i)),lt(i,length)));
  t.prove('Every command matches the live horizontal indicator and its RPM control step',
    and(eq(rpm,mul('0.05',r)),between(rpm,z,'3.0'),eq(axis,mul('100.0',rpm)),between(axis,z,'300.0')));
  t.prove('The vertical point stays inside the chart and matches the indicator before decimal rounding',
    and(eq(height,sub('144.0',mul(gravity,'60.0'))),between(height,z,'144.0')));
  return t;
}

export function collectFigures(source){
  const {design,file}=parameters(source);
  const {balances,rotation,signed,fixed,assessment,curve}=fragment(file.statements,['balances','rotation','signed','fixed','assessment','curve']);
  const spin=[],loads=[];
  for(let i=0;i<=60;i++){
    const {floor,head,speed,coriolis}=rotation(design,i/20),y=144-floor*60;
    spin.push([[floor,head,speed,coriolis],[fixed(floor,3),fixed(head,3),fixed(speed),fixed(coriolis,2)],y,fixed(y,2)]);
  }
  for(let i=0;i<=750;i+=5)for(let k=210;k<=290;k++)for(const wing of [false,true])for(const panel of [false,true]){
    const {limits,load,max}=balances(design,i,wing,panel,k);
    const row=[load,max,assessment(max,load)];
    for(const key of axes){
      const {capacity,used,delta}=limits[key];
      row.push(capacity,used,delta,signed(delta));
    }
    loads.push(row);
    if(k===250)assert.deepEqual(balances(design,i,wing,panel),balances(design,i,wing,panel,k));
  }
  return gzipSync(JSON.stringify({spin,loads,path:curve(design)}));
}

export function figures(source){
  const theories=[spinFormula(source),thermalLaw(source),balanceFormula(source),marginWords(source),decimalWords(source),curvePoints(source)];
  source.figureEvidence??=collectFigures(source);
  theories[2].facts=validateFigures(source.figureEvidence);
  return theories;
}
