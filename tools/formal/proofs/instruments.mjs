// From the actual slider callbacks to the plotted gravity and all three budget indicators.
import { runControls } from '../lib/instrument-replay.mjs';
import { validateInstruments } from '../lib/instrument-certificate.mjs';
import { collectFigures } from './figures.mjs';
import assert from 'node:assert/strict';
import { ts, fn, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, not, eq, implies, between } from '../lib/logic.mjs';
import { num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { z, u, lt, le, add, sub, mul, formula } from '../lib/scalars.mjs';

const v=(m,key)=>local(m,key).initializer;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const arrows=m=>all(m,ts.isArrowFunction);
const effect=(m,key)=>one(m,n=>ts.isBinaryExpression(n)&&n.left.getText()===key&&n.operatorToken.getText()==='=',key+' assignment').right;

export const ui='src/station/main.ts';
const dom='Uses the checked control bindings from the station HTML, ordinary event dispatch and stable field identities. Formatting is handled by the decimal lemmas and the separate finite display ledger.';

export function controls(source){
  const file=source.tree(ui),m=fn(file,'instruments'),reset=arrows(m)[0];
  const t=new Theory('instrument-listeners','Control routing and one complete calculation reset');
  const index=t.int('field'),present=t.bool('iteration');
  t.assume(between(index,0,4));
  const dispatch=one(m,ts.isConditionalExpression,'spin or power');
  const selected=predicate(dispatch.condition,{field:num(index),rpm:num(0)});
  assert.deepEqual([dispatch.whenTrue,dispatch.whenFalse].map(n=>n.getText()),['updateSpin','updatePower']);
  const f=guarded(t,source,m,'instruments',{},'systems design controls chart defineSpin definePower loop enable listen spin power reveal reset','0bf5cc252f5a755ee0ef53b5816fb012968262d9e2ac0d7ac331b03abbc7e13f',dom,{
    holes:[dispatch.condition,reset,fn(m,'updateSpin'),fn(m,'updatePower')],
    step(k,f,n,pc){if(k==='loop')return iteration(f,n,pc,present,'enabled control');},
  });
  t.prove('Every present control is enabled with one input callback. Both readings are initialized and reset is exposed',
    and(occurred(f,'enable listen',present),occurred(f,'spin power reveal reset')));
  t.prove('The spin input alone selects rotation. Temperature, extra load and each fault flag trigger the power display',
    and(eq(selected,eq(index,0)),eq(not(selected),between(index,1,4))));
  const props=['rpm.value','extra.value','sink.value','wing.checked','panel.checked'];
  const values=props.map(k=>effect(reset,k));
  const inputs={'rpm.defaultValue':num(2),'extra.defaultValue':num(0),'sink.defaultValue':num(250)};
  const initial=values.map(n=>lower(n,inputs).code);
  const r=guarded(t,source,reset,'instruments.reset',{},'speed extra sink wing panel spin power','61a80d925b5f3695cf87bad1fa17d3e9d3fd4615f8eaec25f92d46f479e9bd1f',dom,{holes:values});
  t.prove('A reset restores the three initial numbers and both working components before refreshing both panels',
    and(occurred(r,'speed extra sink wing panel spin power'),...[2,0,250,'false','false'].map((v,i)=>eq(initial[i],v))));
  return t;
}

export function spinControls(source){
  const m=fn(source.tree(ui),'updateSpin');
  const t=new Theory('instrument-spin','Spin readout, plumb line and marker for every admissible reading','QF_LRA');
  const rate=t.real('rate'),g=t.real('gravity');
  t.assume(between(rate,z,'3.0'),between(g,z,'2.26'));
  const terms=['x','y'].map(key=>v(m,key).arguments[0]),vars={rate:real(rate),floor:real(g)};
  const [x,y]=terms.map(n=>formula(n,vars));
  const fmt=all(m,n=>ts.isCallExpression(n)&&n.expression.getText()==='fixed');
  const levels=fmt.map(n=>n.arguments[1]?lower(n.arguments[1],{}).code:1);
  assert.deepEqual(fmt.slice(0,6).map(n=>n.arguments[0].getText()),['rate','rate','floor','head','speed','coriolis']);
  const f=guarded(t,source,m,'instruments.updateSpin',{},'read motion display aria floor head speed coriolis axes line column row','1f28cc4190642980b37858d647576279e2d03118563fad3eeac518f5fdcbf5e5',dom,{
    holes:terms,
  });
  t.prove('For every input, the spoken rate, five visible readouts, line and both coordinates refresh together',
    occurred(f,'read motion display aria floor head speed coriolis axes line column row'));
  t.prove('Every chart position has the same scale as the curve and stays within its view box before formatting',
    and(eq(x,mul('100.0',rate)),eq(y,sub('144.0',mul(g,'60.0'))),between(x,z,'300.0'),between(y,z,'144.0')));
  const epsilon=t.real('nearestHundredth');
  t.prove('Rounding by at most half a hundredth keeps the plotted height inside the expanded view box',
    implies(between(epsilon,'(- 0.005)','0.005'),between(add(y,epsilon),'(- 4.0)','170.0')));
  assert.deepEqual(levels.map(Number),[2,2,3,3,1,2,1,2]);
  return t;
}

export function powerControls(source){
  const m=fn(source.tree(ui),'updatePower');
  const t=new Theory('instrument-power','Bar saturation and warnings for every positive capacity and nonnegative demand','QF_NRA');
  const available=t.real('capacity'),used=t.real('used'),limit=t.real('maximum'),load=t.real('load');
  const ratio=t.real('fractionUsed');
  const entering=t.bool('visitMetric');
  const env=vars({capacity:available,used,delta:sub(available,used),max:limit,load});
  const bar=call(m,'Math.min');
  const div=bar.arguments[1];
  assert.equal(div.operatorToken.getText(),'/');
  const numerator=formula(div.left,env),denominator=formula(div.right,env);
  assert.equal(denominator,available);
  const raw=t.real('percentageBeforeClamping',formula(div.left,{...env,used:real(ratio)}));
  const shown=formula(bar,{...env,[div.getText()]:real(raw)});
  const alert=all(m,n=>ts.isCallExpression(n)&&n.expression.getText().endsWith('.classList.toggle')).map(n=>n.arguments[1]);
  assert.equal(alert.length,2);
  const [red,warning]=alert.map(n=>formula(n,env,'Bool'));
  const f=guarded(t,source,m,'instruments.updatePower',{},'balance kelvin speakK demand speakLoad loop limit row text mark width advice warn','1e29af6d0fc45e35fdeeb41156585d4f4533695bb0aa7c688c37a2d0725cf7c9',dom+' The percentage quotient is constrained by multiplying back through its positive denominator.',{
    holes:[bar,...alert],step(k,f,n,pc){if(k==='loop')return iteration(f,n,pc,entering,'metric');},
  });
  t.assume(lt(z,available),le(z,ratio),eq(used,mul(ratio,available)));
  t.prove('Every input refreshes both display and accessibility outputs and updates each visited row as a unit',
    and(occurred(f,'kelvin speakK demand speakLoad advice warn'),occurred(f,'limit row text mark width',entering)));
  t.prove('Each red indicator means demand strictly exceeds capacity. The overall warning follows the feasible maximum',
    and(eq(red,lt(available,used)),eq(warning,lt(limit,load))));
  t.prove('The unclamped control maps the fraction of the resource in use to a true percentage',
    and(eq(mul(raw,denominator),numerator),eq(raw,mul('100.0',ratio))));
  t.prove('The bar spans zero to one hundred percent. Saturation before decimal formatting occurs exactly at capacity and above',
    and(between(shown,z,'100.0'),eq(eq(shown,'100.0'),le(u,ratio)),eq(eq(shown,z),eq(ratio,z))));
  const extra=t.real('excessFraction');
  t.assume(le(z,extra));
  t.prove('Full use saturates the bar, with no warning at exact equality',
    implies(eq(ratio,u),and(eq(shown,'100.0'),eq(available,used),not(red))));
  t.prove('Every positive excess over the full resource produces a warning on a saturated bar',
    implies(and(lt(z,extra),eq(ratio,add(u,extra))),and(red,eq(shown,'100.0'))));
  t.prove('Using a smaller fraction leaves demand below capacity',
    implies(and(lt(z,extra),eq(ratio,sub(u,extra))),and(not(red),lt(used,available))));
  t.prove('Every fraction strictly above or below one has the corresponding positive excess or shortfall',
    and(implies(lt(u,ratio),and(lt(z,sub(ratio,u)),eq(ratio,add(u,sub(ratio,u))))),
      implies(lt(ratio,u),and(lt(z,sub(u,ratio)),eq(ratio,sub(u,sub(u,ratio)))))));
  return t;
}
export function instruments(source){
  source.figureEvidence??=collectFigures(source);
  source.indicatorEvidence=runControls(source);
  const t=controls(source);
  t.facts=validateInstruments(source.indicatorEvidence,source.figureEvidence);
  return [t,spinControls(source),powerControls(source)];
}
