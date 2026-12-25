// Probe setup and transfer, chart reflection lifecycle and shader feature switches.
import assert from 'node:assert/strict';
import { ts, fn, method, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { roomNames } from './routes.mjs';
import { chartReplay, reflectionReplay, layoutReplay } from '../lib/reflection-replay.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';

import { z, lt, le, add, sub, mul, neg, formula } from '../lib/scalars.mjs';

export const reflectionFile='src/engine/reflections.ts';
const v=(m,key)=>local(m,key).initializer;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const renderNotes='Synchronous renderer. Setup, material assignment and cleanup calls return normally unless a call is specifically selected to throw. No concurrent draw or target changes.';

const ints=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,num(x)]));
const assigned=(m,key)=>one(m,n=>ts.isBinaryExpression(n)&&n.left.getText()===key,key).right;

export function shaderFeatures(source){
  const m=fn(source.tree(reflectionFile),'liveSpecPars');
  const t=new Theory('reflection-features','Lighting and reflection declarations match the branches that use them');
  const sky=t.bool('sky'),live=t.bool('live'),grid=t.int('grid'),lights=t.int('lights'),probes=t.int('probes');
  t.assume(between(grid,0,8),between(probes,0,16),between(lights,0,16));
  const cond=all(m,ts.isConditionalExpression).map(n=>n.condition);
  assert.equal(cond.length,13);
  const p=v(m,'P'),nl=v(m,'NL');
  const count=lower(nl,ints({lights})).code;
  const g=guarded(t,source,m,'liveSpecPars',{},'config generate','3547aed53d058e85edde499c1cbb3ad7761a8912a6ee53986b3c476dcebfbd84',
    'Inspects the actual TypeScript template switches. The shader bodies and selected substitutions are pinned. Zero to sixteen lights, at most eight grid channels. No GLSL compiler or image semantics.',
    {holes:[p,nl,...cond]});
  const vars={...ints({grid,NL:count}),sky:flag(sky),live:flag(live)};
  const [skyDecl,liveDecl,lamps,gridDecl,extra,skyFn,liveFn,skyUse,liveUse,lightFn,useGrid,more,readExtra]=cond.map(x=>predicate(x,vars));
  const present=lt(0,lights),volume=and(present,lt(0,grid)),large=and(present,lt(4,grid));
  const required=lower(p,ints({probes})).code;
  t.prove('Array capacity is at least one for probes and lamp arrays appear exactly for a positive lamp count',
    and(occurred(g,'config generate'),eq(required,ite(eq(probes,0),1,probes)),eq(count,lights),eq(lamps,present),eq(lightFn,present)));
  t.prove('Sky and local environment declarations, helper definitions and call sites have matching conditions',
    and(...[skyDecl,skyFn,skyUse].map(v=>eq(v,sky)),...[liveDecl,liveFn,liveUse].map(v=>eq(v,live))));
  t.prove('First and second lamp grids are declared precisely when the emitted loop uses each of them',
    and(eq(gridDecl,volume),eq(and(lightFn,useGrid),volume),eq(and(gridDecl,extra),large),
      eq(and(lightFn,useGrid,more),large),eq(and(lightFn,useGrid,readExtra),large)));
  const k=t.int('slot'),byte=t.int('byte');
  t.assume(between(k,0,15),between(byte,0,255));
  const second=and(volume,le(4,k),lt(k,8),readExtra);
  const hit=and(volume,lt(k,lights));
  const decoded=ite(or(lt(k,4),second),byte,255);
  t.prove('With nonnegative decoded bytes the sentinel cannot index a light and each grid lookup stays in its four lanes',
    and(implies(second,between(op('-',k,4),0,3)),implies(and(hit,lt(decoded,count)),
      and(between(decoded,0,op('-',lights,1)),ne(decoded,255),or(lt(k,4),second)))));
  return t;
}

export function probePass(source){
  const tree=source.tree(reflectionFile),setup=fn(tree,'prepareProbe'),render=fn(tree,'probeEnvironment');
  const t=new Theory('reflection-probe','Probe layout preparation, successful ownership transfer and aborted atlas draw');
  const exists=t.bool('hasProbe'),present=t.bool('someTarget'),item=t.bool('next'),target=t.bool('nonnull');
  t.assume(implies(and(item,target),present));
  const g=guarded(t,source,setup,'prepareProbe',{probe:flag(exists),'targets.some(Boolean)':flag(present)},
    'skip texture mapping dimensions targets set success','3fc12cb5add60c31bfbbf82e38c7d4eeedd2f208d39aa359d23da7dbfbb621c2',
    'Dense finite list of nullable targets. Present setEnv callbacks accept the layout. The loop represents an arbitrary prefix.',
    {step(k,f,n,pc){if(k==='targets')return iteration(f,n,pc,item,'probe target');if(k==='set')f.emit('send',and(pc,target));}});
  const selected=and(exists,present);
  t.prove('Without a probe and at least one target no temporary layout is created. Otherwise each nonnull target receives it',
    and(eq(g.did('skip'),not(selected)),occurred(g,'texture mapping dimensions targets success',selected),
      eq(g.did('send'),and(exists,item,target))));
  const fail=faults(t,'bind draw');
  const d=guarded(t,source,render,'probeEnvironment',{},
    'layout atlas mapping name material mesh cull before bind draw publish restore dispose retire','efd3538a64771c9c26600c17ca9ed6566d7409de1dc4820a985075bc3a94435a',renderNotes,
    {step:fail.step});
  const disposed=all(render,n=>ts.isCallExpression(n)&&n.expression.getText()==='atlas.dispose');
  assert.equal(disposed.length,0);
  t.prove('Every entered draw or target bind exception restores the prior target and retires both temporary inputs',
    and(occurred(d,'atlas material mesh before bind restore dispose retire'),eq(d.did('draw'),not(fail.failed.bind))));
  t.prove('A completed render returns its atlas and both modeled failures propagate before ownership transfer',
    and(eq(d.did('publish'),fail.clear),eq(d.result.fail,not(fail.clear))));
  t.goal('A failed probe render allocates a target then exits without returning or disposing that target',
    and(fail.failed.draw,d.did('atlas'),d.did('draw'),not(d.did('publish')),d.result.fail),'sat','defect');
  return t;
}
export function reflectedEye(source){
  const m=fn(source.tree(reflectionFile),'reflectEye');
  const t=new Theory('reflection-pose','Reflected camera eye, look direction and up vector','QF_LRA');
  const y=t.real('eye'),h=t.real('plane'),aim=t.real('target'),up=t.real('up');
  const vertical=assigned(m,'reflected.position.y'),target=call(m,'reflected.lookAt').arguments[1];
  const multiplier=assigned(m,'up.y');
  const g=guarded(t,source,m,'reflectEye',{},'world forward up flip copyUp copyEye position aim projection inverse update matrix','d13f679bb9a23a7cadb0876c79030fb96459b8aa831749b370987ba4188cb6fb',
    'Unparented eye and reflected camera. Ordinary Three.js calls provide the world direction and up vector. The algebra covers mirroring across a horizontal plane before lookAt.',
    {holes:[vertical,target,multiplier]});
  const flip=z=>formula(vertical,vars({height:h,'eye.position.y':z}));
  const pos=flip(y),to=formula(target,vars({height:h,'direction.y':aim}));
  const roll=mul(up,formula(multiplier,{}));
  t.prove('Both the original eye and target are reflected at equal signed distance on the other side of the plane',
    and(eq(sub(pos,h),sub(h,y)),eq(sub(to,h),sub(h,aim)),eq(sub(to,pos),sub(y,aim))));
  t.prove('The vertical up component changes sign. Reflecting twice restores the eye, including points on the plane',
    and(eq(roll,neg(up)),eq(flip(pos),y),eq(flip(h),h)));
  t.prove('Every reflection updates both projection matrices and the composed view projection',
    occurred(g,'world forward up flip copyUp copyEye position aim projection inverse update matrix'));
  return t;
}

export function chartPass(source){
  const tree=source.tree(reflectionFile),m=fn(tree,'chartReflection'),draw=method(m,'draw'),dispose=method(m,'dispose');
  const t=new Theory('reflection-chart','Chart draw setup, visibility of temporary settings and restoration on success');
  const fail=faults(t,'bind draw');
  const parent=guarded(t,source,m,'chartReflection',{},'target camera height layer result','5955d795d6203099bea895589749502617d56bca65ffc6915e47a0711eb2ea6c',renderNotes,{holes:[draw.body,dispose.body]});
  const g=guarded(t,source,draw,'chartReflection.draw',{},
    'size resize pose before black scale bind draw restoreBg restorePx','495554cca68f15852ce9b467a3c3a5af5ca19b76c5ac25b3a468f48c3f6a493b',renderNotes,
    {holes:[v(draw,'k'),v(draw,'w'),v(draw,'hpx'),draw.body.statements[5].expression.right],step:fail.step});
  const d=guarded(t,source,dispose,'chartReflection.dispose',{},'release','8d6c3e78525a1cc0483de5d5490f401f2055577261dd7eb963860af0f5bf4483',renderNotes);
  t.prove('Construction allocates a target and camera. Invoking the disposal callback releases the target',
    and(occurred(parent,'target camera height layer result'),d.did('release')));
  t.prove('A chart draw sets a black background and pixel scale before binding and restores both on normal return',
    and(occurred(g,'size resize pose before black scale bind'),eq(g.did('draw'),not(fail.failed.bind)),
      occurred(g,'restoreBg restorePx',fail.clear),eq(g.result.done,fail.clear)));
  t.goal('A failed route-map reflection draw can leave the background and pixel scale changed',
    and(fail.failed.draw,g.did('black'),g.did('scale'),g.result.fail,not(g.did('restoreBg')),not(g.did('restorePx'))),'sat','defect');
  return t;
}
export function chartSize(source){
  const m=method(fn(source.tree(reflectionFile),'chartReflection'),'draw');
  const t=new Theory('reflection-size','Chart viewport caps and pixel scale','QF_NIRA');
  const w=t.real('width'),h=t.real('height'),px=t.real('pixelsPerRadian');
  const hBound=t.real('heightRatio'),wBound=t.real('widthRatio');
  const k=v(m,'k'),[,x,y]=k.arguments;
  assert.equal(k.expression.getText(),'Math.min');assert.equal(k.arguments.length,3);
  assert.equal(x.right.getText(),'mirror.size.x');assert.equal(y.right.getText(),'mirror.size.y');
  assert.equal(x.operatorToken.getText(),'/');assert.equal(y.operatorToken.getText(),'/');
  t.assume(le('4.0',w),le('4.0',h),lt(z,px),lt(z,wBound),lt(z,hBound));
  const ratio=formula(k,vars({[x.getText()]:wBound,[y.getText()]:hBound}));
  t.prove('The chart scale is positive, at most 62 percent and no larger than either ratio',
    and(lt(z,ratio),le(ratio,'0.62'),le(ratio,wBound),le(ratio,hBound)));
  const margin=t.real('margin'),scale=t.real('scale'),extent=t.real('extent');
  const exceeds=sub(mul(add(scale,margin),extent),mul(scale,extent));
  t.prove('Multiplication by a positive extent preserves every nonnegative margin between the two ratios',
    implies(and(le(z,margin),lt(z,extent)),and(eq(exceeds,mul(margin,extent)),le(z,exceeds))));
  let height;
  for(const [field,limit] of [['w','640.0'],['hpx','440.0']]){
    const node=v(m,field),round=call(node,'Math.round');
    const product=round.arguments[0];
    assert.equal(product.operatorToken.getText(),'*');assert.equal(product.right.getText(),'k');
    assert.equal(product.left.getText(),field==='w'?'mirror.size.x':'mirror.size.y');
    const cap=formula((field==='w'?x:y).left,{});
    t.prove('The '+field+' numerator is the exact viewport cap',eq(cap,limit));
    const leftover=t.real('remaining_'+field);
    t.assume(le(z,leftover));
    const raw=sub(cap,mul(leftover,field==='w'?w:h));
    const result=op('to_real',t.int('rounded_'+field));
    t.assume(le(sub(result,'0.5'),raw),lt(raw,add(result,'0.5')));
    const actual=formula(node,vars({[round.getText()]:result}));
    t.prove('Chart '+field+' remains at least four and respects the integer cap including nearest rounding',between(actual,'4.0',limit));
    if(field==='hpx')height=actual;
  }
  const set=m.body.statements[5].expression.right;
  assert.equal(set.operatorToken.getText(),'/');assert.equal(set.right.getText(),'mirror.size.y');
  const numerator=formula(set.left,vars({'mirror.pxPerRad.value':px,hpx:height}));
  t.prove('The temporary scale uses the final rounded height and a positive denominator',
    and(lt(z,h),lt(z,numerator),eq(numerator,mul(px,height))));
  return t;
}
export function reflections(source){
  const setup=probePass(source),chart=chartPass(source),defs=shaderFeatures(source);
  setup.facts=reflectionReplay(source,roomNames);
  chart.facts=chartReplay(source);
  defs.facts=layoutReplay(source,reflectionFile);
  return [defs,setup,reflectedEye(source),chart,chartSize(source)];
}
