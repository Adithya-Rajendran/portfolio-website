// Courier flight legs, the dispatch glider, the catalogue camera gaze and the inspection field.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, method, call, one, all, fragment, parse } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, ite, implies, between } from '../lib/logic.mjs';
import { real, flag, predicate, decisions } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, le, lt, neg, abs, min, max, decimal, formula, scalar } from '../lib/scalars.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { Flow, expression } from '../lib/control.mjs';

const flight='src/engine/courier.ts',glider='src/engine/room/courier.ts',attention='src/engine/room/attention.ts';
const inspection='src/engine/inspection-field.ts',motion='src/engine/kit/motion.ts',kit='src/engine/kit/index.ts';
const scene='assets-src/writing/scene.json';
const pi=decimal(Math.PI),tiny='0.0000001';

const calls=(node,name)=>all(node,n=>ts.isCallExpression(n)&&n.expression.getText()===name);
const own=(scope,test)=>all(scope.body,n=>test(n)&&ts.findAncestor(n.parent,ts.isFunctionLike)===scope);
const constant=(tree,name)=>formula(local(tree,name).initializer,{});
const sign=x=>ite(lt(z,x),u,ite(lt(x,z),neg(u),z));
const sameSide=(a,b)=>or(and(lt(z,a),lt(z,b)),and(lt(a,z),lt(b,z)));
const DIGITS=30;
const exact=n=>{
  assert(Number.isFinite(n));
  if(n<0)return neg(exact(-n));
  const s=String(n);
  if(/^\d+(?:\.\d+)?$/.test(s))return s.includes('.')?s:s+'.0';
  return n.toFixed(DIGITS).replace(/0+$/,'').replace(/\.$/,'.0');
};
function table(values,index){
  let code=exact(values.at(-1));
  for(let i=values.length-2;i>=0;i--)code=ite(eq(index,String(i)),exact(values[i]),code);
  return code;
}

function assign(f,expr,pc,env){
  assert(ts.isBinaryExpression(expr),'Expected an assignment '+expr.getText());
  const key=expr.left.getText(),old=f.vars[key],K=ts.SyntaxKind,kind=expr.operatorToken.kind;
  assert(old,'No symbolic value for '+key);
  const value=formula(expr.right,env,old.sort);
  if(kind!==K.EqualsToken)assert.equal(old.sort,'Real');
  const next=kind===K.EqualsToken?value:kind===K.MinusEqualsToken?sub(old.code,value):kind===K.PlusEqualsToken?add(old.code,value):
    assert.fail('Unsupported assignment '+expr.getText());
  f.set(key,{sort:old.sort,code:next},pc);
  return value;
}

const contract=(s,c,strict=false)=>[between(s,z,u),implies(eq(c,z),eq(s,z)),implies(eq(c,u),eq(s,u)),le(s,mul('1.5',c)),le(sub(u,s),mul('1.5',sub(u,c))),
  ...(strict?[implies(lt(z,c),lt(z,s)),implies(lt(c,u),lt(s,u))]:[])];
function eased(t,source,node,env,name,centred=false,strict=false){
  assert(ts.isCallExpression(node)&&node.expression.getText()==='smoothstep'&&node.arguments.length===3,'Expected a smoothstep call '+node.getText());
  const step=local(source.tree(motion),'smoothstep').initializer;
  assert.equal(step.body.getText(),'smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1))');
  const [a,b,k]=node.arguments,position=formula(k,env);
  const tests=[...new Set([a,b].filter(ts.isConditionalExpression).map(n=>n.condition.getText()))];
  assert(tests.length<=1,'At most one knot condition');
  const pick=(n,truth)=>ts.isConditionalExpression(n)?(truth?n.whenTrue:n.whenFalse):n;
  const make=(truth,suffix)=>{
    const knots={t:real(position),a:real(formula(pick(a,truth),{})),b:real(formula(pick(b,truth),{}))};
    const c=t.real(name+suffix+'Ratio',formula(step.body.arguments[0],knots));
    let s;
    if(centred)s=t.real(name+suffix,div(add(u,t.real(name+suffix+'Centred')),'2.0'));
    else s=t.real(name+suffix);
    t.assume(...contract(s,c,strict));
    return s;
  };
  if(!tests.length)return make(true,'');
  const condition=[a,b].find(ts.isConditionalExpression).condition;
  return ite(predicate(condition,env),make(true,'Pulled'),make(false,'Free'));
}

function lifted(t,source,node,env,name){
  assert(ts.isCallExpression(node)&&node.expression.getText()==='lift'&&node.arguments.length===3,'Expected a lift call '+node.getText());
  const body=fn(source.tree(flight),'lift');
  const [end,k,pull]=node.arguments,height=env[end.getText()+'.y'];
  assert(height,'Unknown lift end '+end.getText());
  const scope={'end.y':height,k:real(formula(k,env)),pull:real(formula(pull,env)),deck:env.deck};
  calls(body,'smoothstep').forEach((c,i)=>{scope[c.getText()]=real(eased(t,source,c,scope,name+'Step'+i));});
  return decisions(t,body.body,scope,name);
}

function legInputs(t){
  const [fx,fy,fz,tx,ty,tz]=['fromX','fromY','fromZ','toX','toY','toZ'].map(k=>t.real(k));
  const distance=t.real('legDistance'),product=t.real('sideProduct');
  t.assume(le(z,distance),eq(lt(z,product),sameSide(fx,tx)),eq(lt(product,z),or(and(lt(z,fx),lt(tx,z)),and(lt(fx,z),lt(z,tx)))));
  return {fx,fy,fz,tx,ty,tz,distance,product};
}
function routed(t,source,leg,digest){
  const tree=source.tree(flight),root=fn(tree,'route');
  const env={'from.x':real(leg.fx),'from.y':real(leg.fy),'to.x':real(leg.tx),'to.y':real(leg.ty),
    'from.x*to.x':real(leg.product),'from.distanceTo(to)':real(leg.distance),
    edge:real(constant(tree,'edge')),deck:real(constant(tree,'deck')),cruise:real(constant(tree,'cruise')),speed:real(constant(tree,'speed'))};
  for(const c of calls(root,'Math.sign'))env[c.getText()]=real(sign(formula(c.arguments[0],env)));
  const statements=root.body.statements,translated=[];
  for(const s of statements.slice(0,-1)){
    assert(ts.isVariableStatement(s)&&(s.declarationList.flags&ts.NodeFlags.Const),'Only constants in route');
    for(const d of s.declarationList.declarations){
      const v=scalar(d.initializer,env);
      env[d.name.text]={sort:v.sort,code:t.declare('route_'+d.name.text,v.sort,v.code)};
      translated.push(d.initializer);
    }
  }
  const last=statements.at(-1);
  assert(ts.isReturnStatement(last)&&ts.isObjectLiteralExpression(last.expression));
  assert.deepEqual(last.expression.properties.map(p=>p.getText()),['from','to','middle','pull','duration']);
  if(digest)source.review('Courier route legs',[root],digest,[...translated,last.expression]);
  return Object.fromEntries(['wall','turn','overhead','middle','pull','duration'].map(k=>[k,env[k].code]));
}

const flightNote='Exact real arithmetic on finite coordinates; floating-point rounding is outside the model.';
const easeNote='Each smoothstep call is the clamp from kit/motion.ts with the knots read from the call, split on the truth of a conditional knot. The cubic smooth01 of the clamped ratio is replaced by its contract: range [0, 1], fixed ends and slope at most 1.5 at both ends, proved for every input in courier-ease.';

export function courierEase(source){
  const tree=source.tree(motion),root=local(tree,'smooth01').initializer,step=local(tree,'smoothstep').initializer;
  assert.equal(root.parameters.map(p=>p.name.getText()).join(),'x');
  assert.equal(step.body.getText(),'smooth01(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1))');
  const t=new Theory('courier-ease','Smooth step contract used by the courier and gaze proofs','QF_NIRA');
  const x=t.real('easeInput'),y=t.real('reflectedInput');
  t.assume(between(x,z,u),between(y,z,u));
  const curve=v=>formula(root.body,{x:real(v)});
  const s=t.real('eased',curve(x)),r=t.real('reflectedEase',curve(sub(u,y)));
  t.prove('Smooth01 fixes both ends of the unit interval',and(eq(curve(z),z),eq(curve(u),u)));
  t.prove('Smooth01 never drops below zero on the unit interval',le(z,s));
  t.prove('Smooth01 never exceeds one on the unit interval, checked at one minus an arbitrary unit input',le(r,u));
  t.prove('Smooth01 rises at most 1.5 times its input above zero and stays at most 1.5 times its remaining input below one',
    and(le(s,mul('1.5',x)),le(sub(u,s),mul('1.5',sub(u,x)))));
  t.prove('Smooth01 is positive for every positive unit input',implies(lt(z,x),lt(z,s)));
  t.prove('Smooth01 stays below one before the end of the unit interval, checked at one minus an arbitrary positive unit input',implies(lt(z,y),lt(r,u)));
  source.record('Smooth step contract',[root,step],undefined,'symbolic');
  return t;
}

export function courierRoute(source){
  const t=new Theory('courier-route','Shelf approach points and the classification, pull and timing of courier legs','QF_LRA');
  const tree=source.tree(flight),reach=fn(tree,'approach'),deck='3.6';
  const [,inset,raise,result]=reach.body.statements;
  assert(ts.isExpressionStatement(inset)&&ts.isIfStatement(raise)&&!raise.elseStatement&&ts.isReturnStatement(result));
  const sx=t.real('shelfX'),sy=t.real('shelfY'),sz=t.real('shelfZ');
  const env={'shelf.x':real(sx),'shelf.y':real(sy),'shelf.z':real(sz),'point.x':real(sx),'point.y':real(sy),'point.z':real(sz),deck:real(constant(tree,'deck'))};
  for(const c of calls(reach,'Math.sign'))env[c.getText()]=real(sign(formula(c.arguments[0],env)));
  let point;
  const a=guarded(t,source,reach,'courier.approach',env,'copy inset raise result','2cb6560c67e36f3c52fc94daba2785a75e41fd45879b7a8ad23a34578d903e4f',
    flightNote+' shelf.clone() returns a new vector with the shelf coordinates. Math.sign is translated by its positive, negative and zero cases.',{
      holes:[expression(inset),expression(raise.thenStatement)],
      step(k,f,n,pc){
        if(k==='copy')assert.equal(n.getText(),'const point = shelf.clone();');
        if(k==='inset'||k==='raise')assign(f,expression(n),pc,f.env());
        if(k==='result'){assert.equal(n.getText(),'point');point=['x','y','z'].map(c=>f.get('point.'+c));}
      }});
  const [px,py,pz]=point;
  t.prove('Approaches step 0.85 toward the centre line from either wall and keep the shelf depth',
    and(implies(lt(z,sx),eq(px,sub(sx,'0.85'))),implies(lt(sx,z),eq(px,add(sx,'0.85'))),implies(eq(sx,z),eq(px,z)),eq(pz,sz)));
  t.prove('High shelves are approached at 5.26 or at their own greater height and low shelves at their own height',
    and(implies(lt(deck,sy),and(le('5.26',py),le(sy,py),or(eq(py,'5.26'),eq(py,sy)))),implies(le(sy,deck),eq(py,sy))));
  t.prove('Every approach copies the shelf, steps inward and returns, and lifts only above the deck',
    and(occurred(a,'copy inset result'),eq(a.did('raise'),lt(deck,sy))));
  const leg=legInputs(t),{fx,fy,tx,ty,distance}=leg;
  const q=routed(t,source,leg,'4c3d11b33833213468e63cb57d6d87c7f01c9bdca4e17e2af4ac81eeba3c0f3e');
  source.account(t,fn(tree,'route'),'courier.route','body',{notes:flightNote+' distanceTo is an arbitrary nonnegative distance. The test from.x*to.x > 0 is decided by the sign rule of real multiplication, so the claims hold for the exact product. Math.abs and Math.sign are translated by cases. The returned object carries the input points unchanged.'});
  const wall=and(lt('4.36',abs(fx)),lt('4.36',abs(tx)),sameSide(fx,tx)),change=ne(lt(deck,fy),lt(deck,ty)),high=and(lt(deck,fy),lt(deck,ty));
  t.prove('Only same-wall legs between a high and a low end are pulled, by 2.26 with the sign of their wall side',
    and(eq(ne(q.pull,z),and(wall,change)),eq(q.turn,and(wall,change)),implies(ne(q.pull,z),and(eq(abs(q.pull),'2.26'),eq(lt(z,q.pull),lt(z,fx))))));
  t.prove('Legs between two high ends cruise at the higher end and all other legs at 2.66',
    and(eq(q.overhead,high),implies(high,eq(q.middle,max(fy,ty))),implies(not(high),eq(q.middle,'2.66'))));
  const straight=add('0.24',div(distance,'9.0')),long=lt('0.01',distance);
  t.prove('Legs up to one centimetre take no time, longer straight legs take 0.24 s plus their length at 9 m/s and wall turns add exactly 1.4 m of travel',
    and(eq(eq(q.duration,z),le(distance,'0.01')),implies(and(long,not(q.turn)),eq(q.duration,straight)),
      implies(and(long,q.turn),eq(q.duration,add('0.24',div(add(distance,'1.4'),'9.0'))))));
  t.cover('A pulled turn on the right wall',and(lt(z,q.pull),lt('0.01',distance)));
  t.cover('A pulled turn on the left wall',lt(q.pull,z));
  return t;
}

const sampleNote=flightNote+' q is the route() result for the same endpoints, translated without change. lerpVectors sets each coordinate to from + (to - from) * fraction, as in Three.js. The initial point coordinates are arbitrary and overwritten. '+easeNote;
function sampled(t,source,digest){
  const tree=source.tree(flight),root=fn(tree,'sample');
  const leg=legInputs(t),{fx,fy,fz,tx,ty,tz}=leg,progress=t.real('progress');
  const q=routed(t,source,leg);
  const statements=root.body.statements,fractionInit=local(root,'fraction').initializer;
  assert.equal(statements.length,6);
  const env={'point.x':real(t.real('pointX')),'point.y':real(t.real('pointY')),'point.z':real(t.real('pointZ')),
    'from.x':real(fx),'from.y':real(fy),'from.z':real(fz),'to.x':real(tx),'to.y':real(ty),'to.z':real(tz),
    middle:real(q.middle),pull:real(q.pull),t:real(progress),deck:real(constant(tree,'deck'))};
  const out={...leg,q,progress,lifts:[]};
  const step=(k,f,n,pc)=>{
    if(k==='unpack')assert.equal(n.getText(),'const { from, to, middle, pull } = q;');
    if(k==='ease'){out.F=eased(t,source,fractionInit,f.env(),'fraction',true);f.vars.fraction=real(out.F);}
    if(k==='lerp'){
      assert.equal(n.getText(),'point.lerpVectors(from,to,fraction);');
      for(const c of ['x','y','z'])f.set('point.'+c,real(add(f.get('from.'+c),mul(sub(f.get('to.'+c),f.get('from.'+c)),out.F))),pc);
    }
    if(k==='bow')assign(f,expression(n),pc,f.env());
    if(k==='height'){
      const scope=f.env();
      calls(n,'lift').forEach((c,i)=>{const v=lifted(t,source,c,scope,'lift'+i);out.lifts.push(v);scope[c.getText()]=real(v);});
      assign(f,expression(n),pc,scope);
    }
    if(k==='result'){assert.equal(n.getText(),'point');[out.X,out.Y,out.Z]=['x','y','z'].map(c=>f.get('point.'+c));}
  };
  const names='unpack ease lerp bow height result';
  if(digest)guarded(t,source,root,'courier.sample',env,names,digest,sampleNote,{holes:[fractionInit,expression(statements[3]),expression(statements[4])],step});
  else{
    const f=new Flow(t,source,root,'courier.sample',env);
    names.split(' ').forEach((k,i)=>step(k,f,k==='result'?statements[i].expression:statements[i],'true'));
  }
  return out;
}

export function courierPath(source){
  const t=new Theory('courier-path','Courier legs rest exactly at both ends of every leg and hold the height of high shelves','QF_NIRA');
  const {fx,fy,fz,tx,ty,tz,q,progress,X,Y,Z}=sampled(t,source,'3fa8824e2e0d4ea1121c484d9cedbefec937827666194dcfcfb8d00900f402f6');
  const deck='3.6';
  t.prove('The courier rests exactly at the start up to progress 0.018',implies(le(progress,'0.018'),and(eq(X,fx),eq(Y,fy),eq(Z,fz))));
  t.prove('The courier rests exactly at the destination from progress 0.982',implies(le('0.982',progress),and(eq(X,tx),eq(Y,ty),eq(Z,tz))));
  t.prove('Leaving a high shelf the courier holds the shelf height exactly up to progress 0.322, or 0.36 on a wall turn',
    implies(and(lt(deck,fy),le(progress,ite(q.turn,'0.36','0.322'))),eq(Y,fy)));
  t.prove('Arriving at a high shelf the courier holds the shelf height exactly from progress 0.678, or 0.64 on a wall turn',
    implies(and(lt(deck,ty),le(ite(q.turn,'0.64','0.678'),progress)),eq(Y,ty)));
  return t;
}

export function courierLift(source){
  const t=new Theory('courier-lift','Courier lift profiles of high and low leg ends','QF_NIRA');
  const tree=source.tree(flight),lift=fn(tree,'lift'),statements=lift.body.statements;
  assert(statements.length===2&&ts.isIfStatement(statements[0])&&ts.isReturnStatement(statements[0].thenStatement)&&ts.isReturnStatement(statements[1]));
  source.review('Courier lift profile',[lift],'d0cd07dff33a83c87b7b84d1d2d3fdc724cd3a75e4422b03dc75c62e2cb13077',[statements[0].expression,statements[0].thenStatement.expression,statements[1].expression]);
  const height=t.real('endHeight'),k=t.real('liftProgress'),pull=t.real('liftPull');
  const scope={'end.y':real(height),k:real(k),pull:real(pull),deck:real(constant(tree,'deck'))};
  calls(lift,'smoothstep').forEach((c,i)=>{scope[c.getText()]=real(eased(t,source,c,scope,'liftStep'+i,false,true));});
  const L=decisions(t,lift.body,scope,'lift');
  source.account(t,lift,'courier.lift','body',{notes:flightNote+' Translated by decisions() for an arbitrary end height, progress and pull; pull is truthy exactly when it is nonzero, as for the numbers route() returns. sample() calls it as lift(from, t, pull) and lift(to, 1 - t, pull), and courier-path and courier-height translate those calls the same way. '+easeNote+' Here the contract also states that the eased value is positive for a positive ratio and below one for a ratio below one, which courier-ease proves.'});
  const high=lt('3.6',height),pulled=ne(pull,z);
  const profile=(a,b)=>and(implies(le(k,a),eq(L,z)),implies(and(lt(a,k),lt(k,b)),and(lt(z,L),lt(L,u))),implies(le(b,k),eq(L,u)));
  t.prove('Every lift stays between rest and completion',between(L,z,u));
  t.prove('A low end rests up to progress 0.018, moves strictly in between and is complete from 0.357',implies(not(high),profile('0.018','0.357')));
  t.prove('A high end on a pulled leg rests up to progress 0.36, moves strictly in between and is complete from 0.64',implies(and(high,pulled),profile('0.36','0.64')));
  t.prove('A high end on a free leg rests up to progress 0.322, moves strictly in between and is complete from 0.645',implies(and(high,not(pulled)),profile('0.322','0.645')));
  return t;
}

export function courierHeight(source){
  const t=new Theory('courier-height','Courier height envelope between the leg ends and the middle altitude','QF_NIRA');
  const {fy,ty,q,Y}=sampled(t,source),m=q.middle,deck='3.6';
  t.prove('The height stays between both ends and the middle altitude at every progress value, so high-to-high legs never dip below their lower end',
    and(between(Y,min(min(fy,ty),m),max(max(fy,ty),m)),implies(and(lt(deck,fy),lt(deck,ty)),le(min(fy,ty),Y))));
  return t;
}

export function courierBow(source){
  const t=new Theory('courier-bow','Courier wall-turn bow and depth','QF_NIRA');
  const {fx,fz,tx,tz,q,F,X,Z}=sampled(t,source);
  const straight=add(fx,mul(sub(tx,fx),F)),dev=sub(straight,X);
  t.prove('The depth moves between the depths of both ends',between(Z,min(fz,tz),max(fz,tz)));
  t.prove('Off turns the path is straight in x and on a turn it bows at most 2.26 toward the centre line',
    and(implies(not(q.turn),eq(X,straight)),implies(and(q.turn,lt(z,fx)),between(dev,z,'2.26')),implies(and(q.turn,lt(fx,z)),between(dev,neg('2.26'),z))));
  t.prove('On a turn the bow reaches the full pull of the leg halfway along the eased path',implies(and(q.turn,eq(F,'0.5')),eq(dev,q.pull)));
  return t;
}

export function courierGlider(source){
  const t=new Theory('courier-glider','Dispatch glider geometry, fold shading and scene graph','QF_LIRA');
  const tree=source.tree(glider),root=fn(tree,'courier'),fold=fn(root,'fold');
  const factory=one(root,n=>ts.isArrowFunction(n)&&ts.isCallExpression(n.parent)&&n.parent.expression.getText()==='[0, 1, 2].map','ring factory');
  const onlyAdd=all(root.body,n=>ts.isIdentifier(n)&&n.text==='root').every(n=>ts.isPropertyAccessExpression(n.parent)&&n.parent.expression===n&&
    n.parent.name.text==='add'&&ts.isCallExpression(n.parent.parent)&&n.parent.parent.expression===n.parent);
  const spread=['a','b','c'].every(k=>all(fold.body,n=>ts.isIdentifier(n)&&n.text===k).every(n=>ts.isSpreadElement(n.parent)));
  const colourUse=all(fold.body,n=>ts.isIdentifier(n)&&n.text==='color').every(n=>ts.isNewExpression(n.parent)&&n.parent.expression.getText()==='THREE.Color');
  class Color{constructor(c){this.c=c;this.k=1;}clone(){const x=new Color(this.c);x.k=this.k;return x;}
    multiplyScalar(s){this.k*=s;return this;}toArray(){return [0,1,2].map(ch=>({c:this.c,ch,k:this.k}));}}
  const faces=[],tint=[],corners=['a','b','c'].map(k=>[0,1,2].map(i=>({corner:k,i}))),colour={colour:true};
  fragment([fold],['fold'],{THREE:{Color},faces,tint}).fold(...corners,colour);
  const inOrder=faces.length===9&&faces.every((x,i)=>x===corners[Math.floor(i/3)][i%3]);
  const lights=[0,3,6].map(i=>tint[i]?.k??0);
  const oneColour=tint.length===9&&tint.every((x,i)=>x?.c===colour&&x.ch===i%3&&x.k===lights[Math.floor(i/3)]);
  t.prove('A fold appends its three corners in order and one colour lit three times, brightest at the first corner and darkest at the second',
    and(String(spread&&colourUse&&inOrder&&oneColour),lt(exact(lights[2]),exact(lights[0])),lt(exact(lights[1]),exact(lights[2]))));
  const kitTree=source.tree(kit);
  const {GLOW}=fragment(['ADD','GLOW'].map(k=>local(kitTree,k).parent.parent),['GLOW'],{THREE});
  const added=[],touched=new Set();
  const host=new Proxy({},{get(_,key){touched.add(String(key));return key==='add'?(...xs)=>{added.push(...xs);}:undefined;}});
  const update=fragment([root],['courier'],{THREE,GLOW}).courier(host);
  const [pivot,...rings]=added,[paper,ink]=pivot?.children??[];
  const position=[...(paper?.geometry?.getAttribute('position')?.array??[])],colours=[...(paper?.geometry?.getAttribute('color')?.array??[])];
  const lines=[...(ink?.geometry?.getAttribute('position')?.array??[])];
  const coord=(values,c)=>values.filter((_,i)=>i%3===c);
  const vertex=t.int('vertex'),inkPoint=t.int('inkPoint'),half=position.length/6,halfInk=lines.length/6;
  t.assume(between(vertex,0,Math.max(0,half-1)),between(inkPoint,0,Math.max(0,halfInk-1)));
  const mirrored=(values,index,offset)=>!(Number.isInteger(offset)&&offset>0)?['false']:[0,1,2].map(c=>{
    const v=coord(values,c),a=table(v,index),b=table(v,op('+',index,String(offset)));
    return c===0?eq(b,neg(a)):eq(b,a);
  });
  t.prove('The paper glider and its ink are mirror images across the centre plane, corner by corner',
    and(String(Number.isInteger(half)&&half>0&&Number.isInteger(halfInk)&&halfInk>0),...mirrored(position,vertex,half),...mirrored(lines,inkPoint,halfInk)));
  const glow=m=>m?.transparent===true&&m.depthWrite===false&&m.blending===THREE.CustomBlending&&m.blendSrc===THREE.SrcAlphaFactor&&m.blendDst===THREE.OneFactor;
  const tints=paper?.geometry?.getAttribute('color');
  const facts={
    order:added.length===4&&pivot instanceof THREE.Group&&rings.every(r=>r instanceof THREE.Mesh&&r.geometry instanceof THREE.TorusGeometry)&&new Set(rings).size===3,
    only:onlyAdd&&[...touched].every(k=>k==='add'),
    flat:rings.every(r=>r.rotation.x===-Math.PI/2&&r.rotation.y===0&&r.rotation.z===0),
    glow:rings.every(r=>glow(r.material))&&glow(ink?.material),
    paper:pivot?.children.length===2&&paper instanceof THREE.Mesh&&ink instanceof THREE.LineSegments&&paper.material.side===THREE.DoubleSide&&
      paper.material.vertexColors===true&&tints?.itemSize===3&&position.length>0&&colours.length===position.length&&
      paper.material.polygonOffset===true&&paper.material.polygonOffsetFactor>0&&paper.material.polygonOffsetUnits>0,
    updater:typeof update==='function'&&update.length===2,
  };
  let animated=false;
  try{
    const fresh=rings.every(r=>r.visible===true&&r.position.y===0&&r.scale.x===1);
    update(0,1);
    const shown=pivot.visible===true&&pivot.scale.x>0&&rings.every(r=>r.visible===true&&r.position.y<0&&r.scale.x<1&&r.material.opacity>=0);
    update(1,0);
    const hidden=pivot.visible===false&&rings.every(r=>r.visible===false);
    animated=fresh&&shown&&hidden;
  }catch{animated=false;}
  t.prove('The root receives the glider and then three distinct flat rings with additive glow, only through its add method',
    String(facts.order&&facts.only&&facts.flat&&facts.glow&&facts.updater));
  t.prove('The paper is double sided with a vertex colour for every corner and pushed behind its glowing ink outline',String(facts.paper));
  t.prove('The returned updater lowers, shrinks and shows every ring it added, and hides them with the glider',String(animated));
  const parametric=' The paper and ink vertex positions enter SMT exactly as executed (float32 attribute values). The materials, the scene graph, the colour attribute and the updater replay are checked in JavaScript on the executed objects and enter SMT as Boolean constants. Which colour literal each fold uses and the corner order inside each fold are art direction and are not specified beyond the fold lighting rule.';
  source.account(t,root,'courier','body',{notes:'Parametricity: courier never reads or branches on root and only calls root.add, checked syntactically and by a recording proxy, so one execution with real Three.js characterizes every call.'+parametric});
  source.account(t,fold,'courier.fold','body',{notes:'Parametricity: fold never branches on its arguments. The corners are only spread into faces and the colour only reaches new THREE.Color, checked syntactically. Executed once with opaque sentinel corners, a sentinel colour and a recording Color class; the glider execution also runs it for all 14 real folds.'});
  source.account(t,factory,'courier.ring','body',{notes:'No parameters and no branches. Executed three times by the glider construction with real Three.js: each call adds a fresh torus with the additive glow material to the root, lays it flat and returns it.'});
  source.record('Glider construction',[root],undefined,'executed');
  const maxTint=Math.max(...colours);
  t.facts={corners:position.length/3,inkSegments:lines.length/6,colours:colours.length/3,rings:rings.length,
    maxColourChannel:Number(maxTint.toFixed(4)),depth:[Math.min(...coord(position,2)),Math.max(...coord(position,2))].map(x=>Number(x.toFixed(4)))};
  return t;
}

function sines(t,scope,env,name){
  const out={};
  own(scope,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.sin').forEach((c,i)=>{
    const x=formula(c.arguments[0],{...env,...out}),s=t.real(name+i);
    t.assume(between(s,neg(u),u),implies(between(x,z,pi),and(le(z,s),le(s,x),le(s,sub('3.1416',x)))));
    out[c.getText()]=real(s);
  });
  return out;
}
function remainder(t,node,env,name){
  assert(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PercentToken&&node.right.getText()==='1','Expected a remainder by one');
  const x=t.real(name+'Dividend',formula(node.left,env)),n=t.int(name+'Whole'),N=op('to_real',n);
  t.assume(implies(le(z,x),and(le(N,x),lt(x,add(N,u)))),implies(lt(x,z),and(lt(sub(N,u),x),le(x,N))));
  return t.real(name,sub(x,N));
}

export function courierWave(source){
  const t=new Theory('courier-wave','Glider sway and visibility and the staggered dispatch rings','QF_NIRA');
  const tree=source.tree(glider),root=fn(tree,'courier');
  const update=one(root,n=>ts.isArrowFunction(n)&&ts.isReturnStatement(n.parent),'glider update');
  const ring=one(root,n=>ts.isArrowFunction(n)&&ts.isCallExpression(n.parent)&&n.parent.expression.getText()==='waves.forEach','ring update');
  const waves=local(root,'waves').initializer;
  assert(ts.isCallExpression(waves)&&ts.isPropertyAccessExpression(waves.expression)&&waves.expression.name.text==='map'&&ts.isArrayLiteralExpression(waves.expression.expression));
  const count=waves.expression.expression.elements.length;
  const time=t.real('clock'),amount=t.real('amount');
  t.assume(between(amount,z,u));
  const [show,sway,bob,scale]=update.body.statements.map(expression);
  const inputs={t:real(time),amount:real(amount),'Math.PI':real(pi)};
  const swing=sines(t,update,inputs,'swingSine');
  const state={};
  const setters={sway:'pivot.rotation.set',bob:'pivot.position.set',scale:'pivot.scale.setScalar'};
  const g=guarded(t,source,update,'courier.update',{...inputs,'pivot.visible':flag(t.bool('gliderWasShown'))},'show sway bob scale rings','95885b45a29eed6293bc746420142bb6545dd6113e0e24ba3035815da7fc5816',
    'Exact real arithmetic. Each Math.sin call is an arbitrary value in [-1, 1], and for arguments in [0, Math.PI] between 0 and min(x, 3.1416 - x). Three.js rotation.set, position.set and scale.setScalar store their arguments. amount is in [0, 1] because comms.ts passes 1 or 1 - smoothstep(0, .64, near). The ring callback is reviewed, translated and accounted separately, so it is a hole here.',{
      holes:[show.right,...sway.arguments,...bob.arguments,...scale.arguments,ring],
      step(k,f,n,pc){
        const scope={...f.env(),...swing};
        if(k==='show')assign(f,expression(n),pc,scope);
        if(setters[k]){
          const c=expression(n);assert.equal(c.expression.getText(),setters[k]);
          state[k]=c.arguments.map((a,i)=>t.real(k+i,formula(a,scope)));
        }
        if(k==='rings'){assert.equal(expression(n).expression.getText(),'waves.forEach');assert.equal(expression(n).arguments[0],ring);}
      }});
  const visible=g.get('pivot.visible'),[rx,ry,rz]=state.sway,[bx,by,bz]=state.bob,[size]=state.scale;
  t.prove('The glider is shown exactly when its uniform scale exceeds 0.0099',eq(visible,lt('0.0099',size)));
  t.prove('The glider sways within 0.039 rad of pitch and 0.293 rad of yaw around a fixed roll and bobs within 0.055',
    and(between(rx,'0.287','0.365'),between(ry,neg('1.287'),neg('0.701')),eq(rz,neg('0.158')),eq(bx,z),between(by,'0.146','0.256'),eq(bz,neg('0.05'))));
  const sineOf=(arg,k)=>{
    const found=all(arg,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.sin');
    if(found.length===1)return swing[found[0].getText()].code;
    const s=t.real('detachedSine'+k);t.assume(between(s,neg(u),u));return s;
  };
  const reach=[[sway.arguments[0],rx,'0.287','0.365'],[sway.arguments[1],ry,neg('1.287'),neg('0.701')],[bob.arguments[1],by,'0.146','0.256']]
    .flatMap(([arg,v,lo,hi],k)=>{const s=sineOf(arg,k);return [implies(eq(s,neg(u)),eq(v,lo)),implies(eq(s,u),eq(v,hi))];});
  t.prove('The pitch, yaw and bob reach both ends of their ranges when their sines do',and(...reach));
  const I=t.int('ring');
  t.assume(between(I,0,count-1));
  const [,shownStmt,opacityStmt,riseStmt,growStmt]=ring.body.statements;
  const phaseInit=local(ring,'p').initializer,[shown,opacity,rise,grow]=[shownStmt,opacityStmt,riseStmt,growStmt].map(expression);
  const ringEnv={...inputs,i:real(op('to_real',I)),'pivot.visible':flag(visible),'wave.visible':flag(t.bool('ringWasShown')),
    'wave.material.opacity':real(t.real('ringOpacityBefore')),'wave.position.y':real(t.real('ringHeightBefore'))};
  let p,ringSize,glow;
  const otherAmount=t.real('otherAmount');
  t.assume(between(otherAmount,z,u));
  const refaded={};
  const r=guarded(t,source,ring,'courier.ringUpdate',ringEnv,'phase visible opacity rise grow','4986c36ce45184bf14709b90e26447ac7f9fe9c4a8ad8eb0e21017622da6e19d',
    'Array.prototype.forEach calls the callback once for each of the '+count+' rings with i = 0, 1 or 2. JS % by one is x - trunc(x) with an integer witness. Math.sin is bounded as the real sine: within [-1, 1], and for 0 <= x <= Math.PI between 0 and min(x, 3.1416 - x). Visibility, opacity, height and setScalar store their values. The ring claims are stated from clock zero: station.ts accumulates the room clock from zero by nonnegative frame steps and comms.ts passes 0 when motion is reduced; only the lightcheck debug hook can pass another time. The negative-clock case is a recorded boundary goal.',{
      holes:[phaseInit,shown.right,opacity.right,rise.right,...grow.arguments],
      step(k,f,n,pc){
        if(k==='phase'){p=remainder(t,phaseInit,f.env(),'ringPhase');f.vars.p=real(p);glow=sines(t,ring,f.env(),'ringSine');}
        if(k==='visible'||k==='opacity'||k==='rise')assign(f,expression(n),pc,{...f.env(),...glow});
        if(k==='rise')refaded.lift=formula(expression(n).right,{...f.env(),...glow,amount:real(otherAmount)});
        if(k==='grow'){
          const c=expression(n);assert.equal(c.expression.getText(),'wave.scale.setScalar');ringSize=t.real('ringSize',formula(c.arguments[0],f.env()));
          refaded.size=formula(c.arguments[0],{...f.env(),amount:real(otherAmount)});
        }
      }});
  const ringShown=r.get('wave.visible'),alpha=r.get('wave.material.opacity'),lift=r.get('wave.position.y');
  t.prove('Rings are shown exactly when the glider is shown',eq(ringShown,visible));
  t.prove('Ring height and size follow the phase alone and do not depend on the fade amount',and(eq(lift,refaded.lift),eq(ringSize,refaded.size)));
  t.prove('From time zero each ring rises from -0.537 below -0.146 and grows from 0.16 below 0.59 as its phase runs through [0, 1)',
    implies(le(z,time),and(le(z,p),lt(p,u),le(neg('0.537'),lift),lt(lift,neg('0.146')),le('0.16',ringSize),lt(ringSize,'0.59'))));
  t.prove('From time zero ring opacity stays within 0.686 times the amount and is below 0.022 within one percent of a wrap',
    implies(le(z,time),and(le(z,alpha),le(alpha,mul('0.686',amount)),implies(or(le(p,'0.01'),le('0.99',p)),le(alpha,'0.022')))));
  t.goal('A negative clock would give a ring negative opacity',and(lt(time,z),lt(alpha,z)),'sat','boundary');
  return t;
}

export function courierCycle(source){
  const t=new Theory('courier-cycle','Dispatch ring phase spacing and speed','QF_LIRA');
  const root=fn(source.tree(glider),'courier');
  const ring=one(root,n=>ts.isArrowFunction(n)&&ts.isCallExpression(n.parent)&&n.parent.expression.getText()==='waves.forEach','ring update');
  const waves=local(root,'waves').initializer;
  assert(ts.isCallExpression(waves)&&ts.isPropertyAccessExpression(waves.expression)&&waves.expression.name.text==='map'&&ts.isArrayLiteralExpression(waves.expression.expression));
  assert.equal(ring.parameters.map(p=>p.name.getText()).join(),'wave,i');
  const count=waves.expression.expression.elements.length,phaseInit=local(ring,'p').initializer;
  const time=t.real('clock'),I=t.int('ring');
  t.assume(between(I,0,count-1));
  const at=(clock,index,name)=>remainder(t,phaseInit,{t:real(clock),i:real(op('to_real',index))},name);
  const p=at(time,I,'ringPhase'),next=at(time,op('+',I,'1'),'nextPhase'),later=at(add(time,u),I,'laterPhase');
  t.prove('Neighbouring rings are a third of a cycle apart from time zero',
    implies(and(le(z,time),lt(I,count-1)),or(eq(sub(next,p),div(u,'3.0')),eq(sub(next,p),neg(div('2.0','3.0'))))));
  t.prove('Each ring advances 0.299 of a cycle per second of clock from time zero, a period of about 3.34 s',
    implies(le(z,time),or(eq(sub(later,p),'0.299'),eq(sub(later,p),neg('0.701')))));
  source.record('Ring phase schedule',[phaseInit],undefined,'symbolic');
  return t;
}

export function courierGaze(source){
  const t=new Theory('courier-gaze','Catalogue camera tracking resets, aiming and turn steps','QF_LRA');
  const tree=source.tree(attention),track=fn(tree,'trackDelivery'),restore=method(tree,'restore'),follow=method(tree,'follow');
  const returned=track.body.statements.at(-1),clockStart=local(track,'previous');
  assert(ts.isReturnStatement(returned)&&ts.isObjectLiteralExpression(returned.expression)&&(clockStart.parent.flags&ts.NodeFlags.Let));
  let start;
  guarded(t,source,track,'trackDelivery',{},'pose vectors rotations clock result','537c8ad85b7bbf2ff5f7172d9f1b3651d5297435c3aeba5caa0492363d2e19d7',
    'Three.js Quaternion and Vector3 constructors and clone() are opaque. The clock initialization is translated. The returned methods are reviewed and accounted separately, so the returned object is a hole here.',{
      holes:[clockStart.initializer,returned.expression],
      step(k){
        if(k==='clock')start=t.real('initialPrevious',formula(clockStart.initializer,{}));
        if(k==='result')assert.deepEqual(returned.expression.properties.map(p=>p.name.getText()),['restore','follow']);
      }});
  assert.equal(restore.body.getText(),'{ head.quaternion.copy(natural); }');
  source.account(t,restore,'trackDelivery.restore','shape',{notes:'Shape: copies the pose captured by the most recent follow call back into head.quaternion, so the animation mixer starts from the untracked pose. The gaze replay calls it before every follow and checks that the restored head matches the animated pose.'});
  const dtInit=local(follow,'dt').initializer,resetInit=local(follow,'reset').initializer,limitInit=local(follow,'limit').initializer;
  const clock=one(follow,n=>ts.isBinaryExpression(n)&&n.left.getText()==='previous'&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken,'clock update');
  const time=t.real('clock'),prev=t.real('previous'),drone=t.bool('dronePresent'),gap=t.real('turnGap');
  t.assume(le(z,gap));
  const env={t:real(time),previous:real(prev),drone:flag(drone),'0':real(z),'1e-7':real(tiny)};
  let limit;
  const g=guarded(t,source,follow,'trackDelivery.follow',env,'interval natural clear classify forgetTurn forgetIntent clock range forward normalize seen aim limit smooth gap rate step apply','a8668ce699033530011e5677b3fb21ae0eab438fe72c356850c50d7de1473ca8',
    'Quaternion and vector operations are opaque effects. drone is truthy exactly when a Vector3 is passed. turn.angleTo(intent) is an arbitrary nonnegative angle. The slerp fractions are analysed in courier-gimbal (sighting and gimbal limit), courier-intent (intent smoothing) and courier-turn (turn rate), which assume Three.js behavior: forward.dot(toward) is in [-1, 1] for unit vectors, the drone distance is nonnegative, desired.angleTo(rest) is in [0, pi], and slerp(q, f) moves the fraction f of the shortest arc. courier-intent and courier-turn also assume Math.exp(x) is positive, at least 1 + x, at most 1 for nonpositive x and below 1 for negative x, and courier-intent also that it is at most 1 / (1 - x) for nonpositive x. courier-gimbal uses the courier-ease smoothstep contract including its strict interior bounds. The quaternion composition order is not modelled; the gaze replay checks it on the attention.test.ts scenario, where the camera axis must stay in the plane of its rest axis and the delivery and come closer to the delivery. Floating-point rounding is outside the model.',{
      holes:[dtInit,resetInit,clock,limitInit],
      step(k,f,n,pc){
        if(k==='interval')f.vars.dt=real(t.real('interval',formula(dtInit,f.env())));
        if(k==='classify')f.vars.reset=flag(t.bool('reset',formula(resetInit,f.env(),'Bool')));
        if(k==='clock')assign(f,expression(n),pc,f.env());
        if(k==='gap'){assert.equal(n.getText(),'const distance = turn.angleTo(intent);');f.vars.distance=real(gap);}
        if(k==='rate')limit=t.real('limit',formula(limitInit,f.env()));
      }});
  const dt=sub(time,prev),resetSpec=or(lt(prev,z),le(dt,z),lt('0.48',dt));
  t.prove('A first call, a stalled or reversed clock or a gap over 0.48 s resets the turn and the intent and skips smoothing',
    and(occurred(g,'forgetTurn forgetIntent',resetSpec),occurred(g,'smooth gap rate',not(resetSpec))));
  t.prove('The gaze aims only at a present delivery after time zero',occurred(g,'range forward normalize seen aim limit',and(drone,lt(z,time))));
  t.prove('The turn steps only without a reset and above 1e-7 rad, at 1.75 rad/s toward a delivery and 2.1 rad/s otherwise',
    and(eq(g.did('step'),and(not(resetSpec),lt(tiny,gap))),not(and(g.did('step'),g.did('forgetTurn'))),eq(limit,ite(drone,'1.75','2.1'))));
  t.prove('Every call records its time, recaptures the animated pose and applies the turn',
    and(occurred(g,'interval natural clear classify clock apply'),eq(g.get('previous'),time)));
  const first=formula(resetInit,{previous:real(start),dt:real(formula(dtInit,{t:real(time),previous:real(start)}))},'Bool');
  t.prove('A new tracker starts with a negative clock, so its first follow resets at any time',and(lt(start,z),first));
  return t;
}

function exponentials(t,node,env,name,reciprocal=false){
  const out={};
  calls(node,'Math.exp').forEach((c,i)=>{
    const x=formula(c.arguments[0],env),e=t.real(name+i);
    t.assume(lt(z,e),le(add(u,x),e),implies(le(x,z),le(e,u)),implies(lt(x,z),lt(e,u)));
    if(reciprocal)t.assume(implies(le(x,z),le(mul(e,sub(u,x)),u)));
    out[c.getText()]=real(e);
  });
  return out;
}

function followClock(t,follow,extra){
  const dtInit=local(follow,'dt').initializer,resetInit=local(follow,'reset').initializer;
  const env={t:real(t.real('clock')),previous:real(t.real('previous')),...extra};
  const dt=t.real('interval',formula(dtInit,env));
  return {env,dt,reset:t.bool('reset',formula(resetInit,{...env,dt:real(dt)},'Bool'))};
}

export function courierGimbal(source){
  const t=new Theory('courier-gimbal','Catalogue camera delivery sighting and gimbal limit','QF_NIRA');
  const follow=method(source.tree(attention),'follow');
  const seenInit=local(follow,'seen').initializer,aim=call(follow,'desired.slerp');
  assert.equal(aim.arguments[0].getText(),'rest');
  const dot=t.real('alignment'),range=t.real('droneDistance'),angle=t.real('restAngle');
  t.assume(between(dot,neg(u),u),le(z,range),between(angle,z,'3.1416'));
  const sight={'forward.dot(toward)':real(dot),distance:real(range)};
  calls(seenInit,'smoothstep').forEach((c,i)=>{sight[c.getText()]=real(eased(t,source,c,sight,'sight'+i,false,true));});
  const seen=t.real('seen',formula(seenInit,sight));
  const toward=t.real('aimFraction',formula(aim.arguments[1],{seen:real(seen),'desired.angleTo(rest)':real(angle)}));
  const unseen=or(le(dot,'0.14'),le('6.4',range));
  t.prove('A desired gaze stays within 0.72 rad of the rest pose and turns at most 90 percent of the way, and an unseen delivery leaves it at rest',
    and(between(toward,z,u),le(mul(sub(u,toward),angle),'0.72'),le(sub(u,toward),'0.9'),implies(unseen,eq(toward,u))));
  t.prove('The gaze leaves rest exactly for a delivery more than 0.14 ahead and nearer than 6.4',eq(lt(toward,u),not(unseen)));
  source.record('Gaze sighting fraction',[seenInit,aim],undefined,'symbolic');
  return t;
}

export function courierIntent(source){
  const t=new Theory('courier-intent','Catalogue camera intent smoothing','QF_NIRA');
  const follow=method(source.tree(attention),'follow');
  const smooth=call(follow,'intent.slerp');
  assert.equal(smooth.arguments[0].getText(),'desired');
  const {dt,reset}=followClock(t,follow,{});
  const blend=t.real('intentFraction',formula(smooth.arguments[1],{dt:real(dt),...exponentials(t,smooth.arguments[1],{dt:real(dt)},'intentDecay',true)}));
  const rate=mul('12.0',dt);
  t.prove('Without a reset the intent eases toward the desired gaze by a fraction in (0, 1) between 12 dt / (1 + 12 dt) and 12 dt for the interval dt',
    implies(not(reset),and(lt(z,blend),lt(blend,u),le(blend,rate),le(rate,mul(blend,add(u,rate))))));
  source.record('Gaze intent fraction',[smooth],undefined,'symbolic');
  return t;
}

export function courierTurn(source){
  const t=new Theory('courier-turn','Catalogue camera turn rate','QF_NIRA');
  const follow=method(source.tree(attention),'follow');
  const limitInit=local(follow,'limit').initializer,step=call(follow,'turn.slerp');
  assert.equal(step.arguments[0].getText(),'intent');
  const guard=one(follow,n=>ts.isIfStatement(n)&&n.thenStatement===step.parent,'turn step guard').expression;
  const drone=t.bool('dronePresent'),gap=t.real('turnGap');
  t.assume(le(z,gap));
  const {env,dt,reset}=followClock(t,follow,{drone:flag(drone)});
  const limit=t.real('limit',formula(limitInit,env));
  const fraction=t.real('turnFraction',formula(step.arguments[1],{limit:real(limit),dt:real(dt),distance:real(gap),...exponentials(t,step.arguments[1],{dt:real(dt)},'turnDecay')}));
  const moving=t.bool('stepTaken',and(not(reset),formula(guard,{distance:real(gap),'1e-7':real(tiny)},'Bool')));
  t.prove('Each turn step moves by a positive fraction of at most 9.2 times the interval, by at most the rate limit times the interval and never past the intent',
    implies(moving,and(lt(z,fraction),le(fraction,u),le(fraction,mul('9.2',dt)),le(mul(fraction,gap),mul(limit,dt)))));
  source.record('Gaze turn fraction',[step,guard],undefined,'symbolic');
  return t;
}

function fieldBuilder(source){
  const kitTree=source.tree(kit);
  const {uMirror,VERT_CLIP}=fragment([local(kitTree,'uMirror').parent.parent,local(kitTree,'VERT_CLIP').parent.parent],['uMirror','VERT_CLIP'],{});
  const {inspectionField}=fragment([fn(source.tree(inspection),'inspectionField')],['inspectionField'],{THREE,uMirror,VERT_CLIP});
  return {uMirror,VERT_CLIP,inspectionField};
}
const fieldHosts=[['src/engine/hologram.ts','src/engine/hologram.test.ts','inspectionField(false)'],
  ['src/engine/opening/scan.ts','src/engine/opening/scan.test.ts','inspectionField(true)']];
function fieldHost(source,[path,test,creation]){
  const tree=source.tree(path);
  assert.equal(calls(tree,'inspectionField').map(c=>c.getText()).join(),creation,'Unexpected field creation in '+path);
  const orders=all(tree,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(n.left)&&n.left.name.text==='renderOrder')
    .map(n=>{assert(ts.isNumericLiteral(n.right),'Unmodelled render order in '+path);return Number(n.right.text);});
  assert(orders.length>0);
  const names=all(source.tree(test),n=>ts.isCallExpression(n)&&n.expression.getText().endsWith('.getObjectByName')&&ts.isStringLiteral(n.arguments[0])&&n.arguments[0].text.endsWith('Field'))
    .map(n=>n.arguments[0].text);
  assert.equal(new Set(names).size,1,'Expected one field name in '+test);
  return {layer:Math.min(...orders),name:names[0]};
}

export function courierField(source){
  const t=new Theory('courier-field','Inspection field material, placement and visibility','QF_NIRA');
  const tree=source.tree(inspection),root=fn(tree,'inspectionField'),place=fn(root,'place'),show=fn(root,'show');
  const {uMirror,VERT_CLIP,inspectionField:build}=fieldBuilder(source);
  const hosts=fieldHosts.map(h=>fieldHost(source,h));
  const runs=[false,true].map(scan=>{
    const api=build(scan),field=api.field,m=field?.material,shader=m?.fragmentShader??'',frame=m?.uniforms?.frame?.value;
    return {
      hidden:field.visible===false&&api.level===m.uniforms.level&&api.level.value===0&&m.uniforms.sweep.value===0,
      returned:Object.keys(api).join()==='field,place,show,level'&&typeof api.place==='function'&&typeof api.show==='function'&&
        Object.keys(m.uniforms).join()==='level,frame,sweep,uMirror',
      named:field.name===hosts[+scan].name,order:field.renderOrder,
      unculled:field.frustumCulled===false,
      overlay:m.transparent===true&&m.depthWrite===false&&m.depthTest===false,
      premultiplied:m.blending===THREE.CustomBlending&&m.blendSrc===THREE.OneFactor&&m.blendDst===THREE.OneMinusSrcAlphaFactor,
      keepsAlpha:m.blendSrcAlpha===THREE.ZeroFactor&&m.blendDstAlpha===THREE.OneFactor,
      scaled:shader.includes('gl_FragColor = vec4(c * level, opacity * level);'),
      mirror:m.uniforms.uMirror===uMirror&&shader.includes('if (uMirror > .5) discard;'),
      clip:m.vertexShader===VERT_CLIP&&field.geometry instanceof THREE.PlaneGeometry&&field.geometry.parameters.width===2&&field.geometry.parameters.height===2,
      frame:shader.includes('vec2 p = (vUv - frame.xy) * frame.zw;')&&frame instanceof THREE.Vector4&&frame.x===.5&&frame.y===.5&&frame.z===1&&frame.w===1,
      beam:shader.includes('float beam ='),border:shader.includes('float border ='),
    };
  });
  const scan=t.bool('scan'),pick=k=>ite(scan,String(runs[1][k]),String(runs[0][k]));
  t.prove('Both fields start hidden at level zero with the sweep at zero behind the returned level uniform and are never frustum culled',
    and(pick('hidden'),pick('returned'),pick('unculled')));
  t.prove('Both fields add premultiplied colour scaled by the level over the scene without depth and keep the destination alpha',
    and(pick('overlay'),pick('premultiplied'),pick('keepsAlpha'),pick('scaled')));
  t.prove('Both fields are discarded in mirror passes and map the full-screen quad through a centred unit placement frame',
    and(pick('mirror'),pick('clip'),pick('frame')));
  t.prove('Only the scan field draws the sweep beam and only the station field draws the compass border',and(eq(pick('beam'),scan),eq(pick('border'),not(scan))));
  const order=t.real('renderOrder',ite(scan,exact(runs[1].order),exact(runs[0].order))),layer=t.real('hostLayer',ite(scan,exact(hosts[1].layer),exact(hosts[0].layer)));
  t.prove('Each field draws after the default layer and before every other layer its host orders, and carries the name its host test looks up',
    and(lt(z,order),lt(order,layer),pick('named')));
  source.account(t,root,'inspectionField','finite',{notes:'Executed with real Three.js and the kit uMirror and VERT_CLIP for both values of scan, the entire domain. Material, uniform, geometry and returned-object facts are checked on the executed objects. The render order is compared with every renderOrder that the creating module (hologram.ts for the station field, opening/scan.ts for the scan field) assigns to its other layers, and the name with the one its test looks up. Shader facts are string tests on the executed text; the opacity and beam lines are also parsed and translated in courier-shader. WebGL is not run.'});
  const setter=expression(place.body.statements[0]);
  assert(place.body.statements.length===1&&setter.expression.getText()==='frame.value.set');
  const [w,h,y,radius]=['width','height','centreHeight','radius'].map(k=>t.real(k));
  t.assume(lt(z,w),lt(z,h),lt(z,radius));
  let frame;
  guarded(t,source,place,'inspectionField.place',{w:real(w),h:real(h),y:real(y),radius:real(radius)},'frame','7e8f225fe53d3d163397d484d0f2d87835a2f81f3faa65bb59a9ecf213ebeced',
    'Exact real arithmetic with positive width, height and radius. Vector4.set stores its arguments. The fragment shader computes p = (vUv - frame.xy) * frame.zw, and the full-screen quad gives vUv = (X / w, 1 - Y / h) for a pixel (X, Y) measured from the top-left corner.',{
      holes:[...setter.arguments],
      step(k,f,n){frame=expression(n).arguments.map((a,i)=>t.real('frame'+'XYZW'[i],formula(a,f.env())));}});
  const U=t.real('uvX'),V=t.real('uvY');
  t.assume(between(U,z,u),between(V,z,u));
  const px=mul(sub(U,frame[0]),frame[2]),py=mul(sub(V,frame[1]),frame[3]);
  t.prove('Each field point is its pixel offset from the horizontal middle at the requested height divided by the radius',
    and(eq(mul(px,radius),sub(mul(U,w),div(w,'2.0'))),eq(mul(py,radius),sub(y,mul(sub(u,V),h)))));
  const statements=show.body.statements.map(expression),param=show.parameters[1];
  assert.equal(param.name.getText(),'position');
  const amount=t.real('amount'),given=t.bool('positionGiven'),pos=t.real('position');
  const env={amount:real(amount),position:real(ite(given,pos,formula(param.initializer,{}))),'field.visible':flag(t.bool('fieldWasVisible')),
    'level.value':real(t.real('levelBefore')),'sweep.value':real(t.real('sweepBefore'))};
  const g=guarded(t,source,show,'inspectionField.show',env,'visible level sweep','6013f14a2d662f7df7e20d72fe03dae7f7dcce0618fc53fa046d38b43304c299',
    'Exact real arithmetic. Assignments store their values. An omitted position takes the default from the parameter list.',{
      holes:[...statements.map(s=>s.right),param.initializer],step(k,f,n,pc){assign(f,expression(n),pc,f.env());}});
  t.prove('The field is drawn exactly when its level exceeds 0.001',eq(g.get('field.visible'),lt('0.001',g.get('level.value'))));
  t.prove('An omitted sweep position resets the sweep to 0 and a given one passes through',
    and(implies(not(given),eq(g.get('sweep.value'),z)),implies(given,eq(g.get('sweep.value'),pos))));
  return t;
}

function shaderLine(shader,name){
  const found=[...shader.matchAll(new RegExp('float '+name+' = ([^;]+);','g'))];
  assert.equal(found.length,1,'Expected one '+name+' line');
  const declaration=parse('shader-'+name+'.ts','const '+name+' = '+found[0][1]+';').statements[0].declarationList.declarations[0];
  return declaration.initializer;
}

export function courierShader(source){
  const t=new Theory('courier-shader','Inspection field opacity ramps and sweep beam','QF_NIRA');
  const {inspectionField:build}=fieldBuilder(source);
  const [station,scanner]=[false,true].map(scan=>build(scan).field.material.fragmentShader);
  for(const shader of [station,scanner])assert(shader.includes('float d = length(p),'),'Expected d = length(p)');
  const d=t.real('fieldDistance');
  t.assume(le(z,d));
  const opacity=(shader,name)=>{
    const node=shaderLine(shader,'opacity'),env={d:real(d)};
    calls(node,'smoothstep').forEach((c,i)=>{env[c.getText()]=real(eased(t,source,c,env,name+'Step'+i,false,true));});
    return t.real(name,formula(node,env));
  };
  const still=opacity(station,'stationOpacity'),scanning=opacity(scanner,'scanOpacity');
  t.prove('The station field is opaque out to radius 1.04, never fades by more than 2.7 percent and reaches 0.973 from radius 1.8',
    and(implies(le(d,'1.04'),eq(still,u)),between(still,'0.973',u),implies(le('1.8',d),eq(still,'0.973'))));
  t.prove('The scan field is a quarter opaque out to radius 0.32, stays between 0.25 and 0.88 and reaches 0.88 from radius 1.38',
    and(implies(le(d,'0.32'),eq(scanning,'0.25')),between(scanning,'0.25','0.88'),implies(le('1.38',d),eq(scanning,'0.88'))));
  const factors=[];
  const flatten=n=>{
    if(ts.isParenthesizedExpression(n))return flatten(n.expression);
    if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.AsteriskToken){flatten(n.left);flatten(n.right);}
    else factors.push(n);
  };
  flatten(shaderLine(scanner,'beam'));
  const gates=factors.filter(n=>ts.isCallExpression(n)&&n.expression.getText()==='step');
  assert(gates.length===1&&gates[0].arguments.length===2,'Expected one step factor in the beam');
  const sweep=t.real('sweep'),rest=t.real('beamRest');
  const [edge,x]=gates[0].arguments.map(a=>formula(a,{sweep:real(sweep)}));
  const beam=t.real('beam',ite(lt(x,edge),z,rest));
  t.prove('The scan beam is dark for a negative sweep, which opening/scan.ts passes when it has nothing to scan, and passes through otherwise',
    and(implies(lt(sweep,z),eq(beam,z)),implies(le(z,sweep),eq(beam,rest))));
  source.record('Inspection field opacity and beam lines',[fn(source.tree(inspection),'inspectionField')],undefined,'executed');
  return t;
}

function easing(source){
  const m=source.tree(motion);
  return fragment(['smooth01','smoothstep'].map(k=>local(m,k).parent.parent),['smoothstep'],{THREE}).smoothstep;
}

function legsReplay(source){
  const tree=source.tree(flight),kitTree=source.tree(kit),ease=easing(source);
  const {B}=fragment(['V','B'].map(k=>local(kitTree,k).parent.parent),['B'],{THREE});
  const api=fragment([local(tree,'cruise').parent.parent,local(tree,'speed').parent.parent,...['approach','route','lift','sample'].map(k=>fn(tree,k))],
    ['approach','route','sample'],{smoothstep:ease});
  const info=JSON.parse(source.read(scene)).drone;
  const shelves=info.slots.map(B).map(api.approach),positions=[...shelves,B(info.dock),B(info.deliver)];
  const steps=2400;
  let legs=0,turns=0,rail=0,reader=Infinity,rest=0,envelope=0,bow=0,shortest=Infinity,longest=0;
  for(const from of positions)for(const to of positions){
    if(from===to)continue;
    const q=api.route(from,to),p=new THREE.Vector3();
    legs++;if(q.pull)turns++;
    shortest=Math.min(shortest,q.duration);longest=Math.max(longest,q.duration);
    const lo=Math.min(from.y,to.y,q.middle),hi=Math.max(from.y,to.y,q.middle);
    for(let i=0;i<=steps;i++){
      const k=i/steps;api.sample(q,k,p);
      if(p.y>2.87&&p.y<5.02)rail=Math.max(rail,Math.abs(p.x));
      if(p.y<2.15)reader=Math.min(reader,Math.hypot(p.x-3.21,p.z+2.31));
      if(k<=.018)rest=Math.max(rest,p.distanceTo(from));
      if(k>=.982)rest=Math.max(rest,p.distanceTo(to));
      envelope=Math.max(envelope,lo-p.y,p.y-hi);
      bow=Math.max(bow,Math.abs(from.x+(to.x-from.x)*ease(.104,.896,k)-p.x));
    }
  }
  assert.equal(legs,42);assert(rail<4.54&&reader>1.02&&rest<1e-9&&envelope<1e-9&&bow<=2.26+1e-9);
  const r=x=>Number(x.toFixed(4));
  return {positions:positions.length,legs,turns,samplesPerLeg:steps+1,approachHeights:shelves.map(s=>r(s.y)),
    railBandMaxAbsX:r(rail),readerMinDistance:r(reader),restError:rest,envelopeError:envelope,maxBow:r(bow),durations:[r(shortest),r(longest)]};
}

function gazeReplay(source){
  const {trackDelivery}=fragment([fn(source.tree(attention),'trackDelivery')],['trackDelivery'],{THREE,smoothstep:easing(source)});
  const head=new THREE.Bone();
  head.position.set(3.25,1.56,-2.32);
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),new THREE.Vector3(-.67,-.56,.44).normalize());
  const neutral=head.quaternion.clone(),glance=trackDelivery(head);
  const passing=new THREE.Vector3(.8,1.93,-1.35),behind=new THREE.Vector3(5.2,2,-2.8);
  const axis=q=>new THREE.Vector3(0,-1,0).applyQuaternion(q);
  let restored=0,widest=0,fastest=0,last=0,frames=0,offPlane=0,gain=Infinity;
  const frame=(time,target)=>{
    glance.restore();restored=Math.max(restored,head.quaternion.angleTo(neutral));
    glance.follow(time,target);frames++;
    const angle=head.quaternion.angleTo(neutral);widest=Math.max(widest,angle);
    if(target&&angle>1e-3){
      const toward=target.clone().sub(head.position).normalize(),normal=new THREE.Vector3().crossVectors(axis(neutral),toward).normalize();
      offPlane=Math.max(offPlane,Math.abs(axis(head.quaternion).dot(normal)));
      gain=Math.min(gain,axis(neutral).angleTo(toward)-axis(head.quaternion).angleTo(toward));
    }
    return angle;
  };
  assert(frame(0,passing)<1e-4);
  for(let n=1;n<=60;n++)assert(frame(n/60,behind)<1e-4);
  for(let n=61;n<360;n++){const a=frame(n/60,passing);fastest=Math.max(fastest,Math.abs(a-last)*60);last=a;}
  let held=Infinity;
  for(let n=360;n<=420;n++)held=Math.min(held,frame(n/60,passing));
  for(let n=421;n<600;n++)frame(n/60,passing);
  const after=frame(10,passing);
  for(let n=601;n<=690;n++)frame(n/60);
  const parked=frame(11.52),again=frame(0);
  assert(restored<1e-4&&widest<.721&&fastest<1.751&&held>.29&&after>.29&&parked<2e-4&&again<1e-4);
  assert(offPlane<1e-9&&gain>0,'The camera must turn toward the delivery in the plane of its rest axis');
  const r=x=>Number(x.toFixed(4));
  return {frames,maxAngle:r(widest),maxAngularSpeed:r(fastest),restoredError:restored,heldAngle:r(held),parkedAngle:parked,resetAngle:again,
    maxOffPlane:offPlane,minAngleGainTowardDelivery:r(gain)};
}

function fieldReplay(source){
  const {inspectionField}=fieldBuilder(source);
  let worst=0,cases=0;
  for(const scan of [false,true])for(const [w,h,y,r] of [[1280,720,330,300*.95],[390,844,420,170*.95],[1.6,1,.46,.424],[.5,1,.46,.424*.5]]){
    const api=inspectionField(scan),f=api.field.material.uniforms.frame.value;
    api.place(w,h,y,r);
    for(const [X,Y] of [[0,0],[w/2,y],[w,h],[w*.3,h*.8]]){
      const U=X/w,V=1-Y/h,px=(U-f.x)*f.z,py=(V-f.y)*f.w;
      worst=Math.max(worst,Math.abs(px*r-(X-w/2)),Math.abs(py*r-(y-Y)));cases++;
    }
    api.show(0);assert.equal(api.field.visible,false);
    api.show(.5);assert(api.field.visible&&api.level.value===.5&&api.field.material.uniforms.sweep.value===0);
    api.show(1,.25);assert(api.field.material.uniforms.sweep.value===.25);
  }
  assert(worst<1e-9);
  return {placements:cases,maxPixelError:worst};
}

export function couriers(source){
  const path=courierPath(source),gaze=courierGaze(source),field=courierField(source);
  path.facts=legsReplay(source);
  gaze.facts=gazeReplay(source);
  field.facts=fieldReplay(source);
  return [courierEase(source),courierRoute(source),path,courierLift(source),courierHeight(source),courierBow(source),courierGlider(source),
    courierWave(source),courierCycle(source),gaze,courierGimbal(source),courierIntent(source),courierTurn(source),field,courierShader(source)];
}
