// Vector and matrix identities, nonzero view construction and positive projection depth of flight landmarks.
import assert from 'node:assert/strict';
import { ts, one, fn, local } from '../lib/source.mjs';
import { Theory, and, eq, op, between, implies, ite } from '../lib/logic.mjs';
import { real } from '../lib/translate.mjs';
import { z,u,decimal,formula,add,sub,mul,div,neg,le,lt } from '../lib/scalars.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { effectValue } from '../lib/control.mjs';
import { flightFile, flightNames, vectorShapes, frameInputs } from '../lib/flight-shapes.mjs';
import { flightReplay } from '../lib/flight-replay.mjs';
import { roomNames } from './routes.mjs';

const v=(node,name)=>local(node,name).initializer;
const result=node=>node.body.statements.at(-1).expression;
const dot=(a,b)=>a.map((x,i)=>mul(x,b[i])).reduce(add);
const mag=a=>dot(a,a);
const vector=(t,prefix)=>[0,1,2].map(i=>t.real(prefix+i));
const sum=(a,b)=>a.map((x,i)=>add(x,b[i]));
const scale=(a,k)=>a.map(x=>mul(x,k));
const equal=(a,b)=>and(...a.map((x,i)=>eq(x,b[i])));
const values=(name,a)=>Object.fromEntries(a.map((x,i)=>[name+'['+i+']!',real(x)]));
const realMap=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const contract='Ideal real arithmetic on three-component vectors. The Euclidean norm is the nonnegative square root of the sum of squares. Normal JS evaluation, before binary64 rounding or final Float32 conversion.';
const body=(t,s,n,name,note=contract)=>s.account(t,n,name,'body',{notes:note});

export function vectorClaims(source){
  const tree=source.tree(flightFile),t=new Theory('flight-vectors','Vector algebra, cross-product orientation and dot products in the flight camera','QF_NIRA');
  const algebra=vectorShapes(source,tree);
  const [length,unit,scaling,adding,cross,product]=['length','unit','scale','add','cross','dot'].map(k=>v(tree,k));
  const item=node=>one(node.body,ts.isArrowFunction,'coordinate');
  const scaled=item(scaling),combined=item(adding);
  assert.equal(length.body.getText(),'Math.hypot(...a)');
  assert.equal(unit.body.expression.getText(),'scale');
  const a=vector(t,'a'),b=vector(t,'b'),k=t.real('factor');
  const env={...values('a',a),...values('b',b),k:real(k),t:real(k)};
  const created=a.map(x=>formula(scaled.body,{...env,x:real(x)}));
  const blend=a.map((x,i)=>formula(combined.body,{...env,x:real(x),'b[i]!':real(b[i])}));
  const axis=cross.body.elements.map(n=>formula(n,env)),total=formula(product.body,env);
  t.prove('Map-based scaling and weighted addition preserve all three ordered components',
    and(equal(created,scale(a,k)),equal(blend,sum(a,scale(b,k)))));
  t.prove('The scalar product equals the sum of corresponding products and distributes through the weighted sum',
    and(eq(total,dot(a,b)),eq(dot(a,blend),add(mag(a),mul(k,total)))));
  t.prove('The cross product is perpendicular to both source vectors, including parallel inputs',
    and(eq(dot(axis,a),z),eq(dot(axis,b),z)));
  t.prove('The exact cross and dot implementations satisfy the three-dimensional area identity',
    eq(add(mag(axis),mul(total,total)),mul(mag(a),mag(b))));
  t.prove('Crossing positive X with positive Y gives positive Z',
    implies(and(equal(a,[u,z,z]),equal(b,[z,u,z])),equal(axis,[z,z,u])));
  t.prove('Any nonzero component makes squared length strictly positive',
    and(...a.map(e=>implies(op('distinct',e,z),lt(z,mag(a))))));
  t.prove('Every squared coordinate is bounded by the sum of squares',
    and(...a.map(e=>le(mul(e,e),mag(a)))));
  t.prove('A squared coordinate at most one lies between negative and positive one',
    implies(le(mul(k,k),u),between(k,neg(u),u)));
  const syntax=unit.body.arguments[1];
  assert.equal(syntax.operatorToken.getText(),'/');assert.equal(syntax.right.getText(),'length(a)');
  const norm=t.real('norm'),reciprocal=t.real('reciprocal');
  t.assume(lt(z,norm),eq(mul(reciprocal,norm),formula(syntax.left,{})));
  t.prove('Normalization uses a positive reciprocal for every positive vector length',
    and(lt(z,reciprocal),eq(mul(reciprocal,norm),u)));
  t.prove('Scaling multiplies squared magnitude by the squared scale factor',
    eq(mag(created),mul(mul(k,k),mag(a))));
  t.prove('The scale factor of the unit helper takes squared input length to one',
    eq(mul(mul(reciprocal,reciprocal),mul(norm,norm)),u));
  for(const [node,name] of [[unit,'unit'],[scaling,'scale'],[scaled,'scale.component'],[adding,'add'],[combined,'add.component'],[cross,'cross'],[product,'dot']])
    body(t,source,node,'flight.'+name);
  source.account(t,length,'flight.length','shape',{notes:'Maps Math.hypot to the Euclidean norm in the mathematical model. The numeric library is a trust boundary.'});
  source.review('Vector argument, map and normalization forms',[length,unit,scaling,adding,cross,product],
    '9af409f8351f4f7bf547a807c62c5b731b99c2ce682197c20402463f39da8fb3',[scaled.body,combined.body,cross.body,product.body,syntax.left]);
  t.facts={uses:algebra.sites.size,arguments:algebra.inputs.length};
  return t;
}

export function rotateClaims(source){
  const tree=source.tree(flightFile),t=new Theory('flight-turn','Rotation length and responsive orbit limits','QF_NIRA');
  const turn=fn(tree,'turn'),limits=fn(tree,'orbitLimits'),pitch=v(limits,'pitch');
  const a=vector(t,'point'),s=t.real('sin'),c=t.real('cos'),w=t.real('width');
  t.assume(le(z,w));
  const moved=result(turn).elements.map(n=>formula(n,{...values('a',a),s:real(s),c:real(c)}));
  const g=guarded(t,source,turn,'flight.turn',{},'angle vector','f8e219b8739ecbd17ae9ff316c208f01be06b46de8a6def02dc3b2ec6795ab75',contract,{holes:[result(turn)]});
  const rotation=add(mul(s,s),mul(c,c));
  t.prove('Rotation about X keeps X and has the exact sine-cosine squared-length identity',
    and(occurred(g,'angle vector'),eq(moved[0],a[0]),
      eq(mag(moved.slice(1)),mul(rotation,mag(a.slice(1))))));
  t.prove('The total squared length changes by the trigonometric error times the perpendicular squared length',
    eq(sub(mag(moved),mag(a)),mul(sub(rotation,u),mag(a.slice(1)))));
  const factor=t.real('sinSqPlusCosSq'),perpendicular=t.real('perpendicularSquare');
  t.prove('The correction term vanishes for ideal trigonometric values',
    implies(eq(factor,u),eq(mul(sub(factor,u),perpendicular),z)));
  const a1=formula(pitch,{width:real(w)}),a2=formula(effectValue(result(limits),'left'),{width:real(w)});
  const h=guarded(t,source,limits,'flight.orbitLimits',{},'pitch limits','7eb170408edf200d514662acc5c7dec3a426b7646cd12d5c2ced08b433244f83',contract,{holes:[pitch,effectValue(result(limits),'left')]});
  t.prove('All five width breakpoints select the declared pitch and horizontal intervals',
    and(occurred(h,'pitch limits'),between(a1,'0.15','0.38'),between(a2,'(- 0.64)','(- 0.42)'),
      eq(a1,ite(lt(w,'350.0'),'0.15',ite(lt(w,'385.0'),'0.24',ite(lt(w,'425.0'),'0.33','0.38')))),
      eq(a2,ite(lt(w,'440.0'),'(- 0.42)',ite(lt(w,'640.0'),'(- 0.51)','(- 0.64)')))));
  return t;
}

const cross=(a,b)=>[0,1,2].map(i=>{
  const j=(i+1)%3,k=(i+2)%3;
  return sub(mul(a[j],b[k]),mul(a[k],b[j]));
});
function vectorExpr(node,env,number,units=[]){
  if(ts.isArrayLiteralExpression(node)){
    assert.equal(node.elements.length,3);
    return node.elements.map(n=>formula(n,number));
  }
  if(!ts.isCallExpression(node)){
    assert(Object.hasOwn(env,node.getText()),node.getText());
    return env[node.getText()];
  }
  const args=node.arguments,vec=i=>vectorExpr(args[i],env,number,units);
  switch(node.expression.getText()){
    case 'unit': {
      assert.equal(args.length,1);
      const a=vec(0),u=units.shift();
      assert(u);
      u.argument=a;
      return scale(a,u.factor);
    }
    case 'cross': assert.equal(args.length,2);return cross(vec(0),vec(1));
    case 'scale': assert.equal(args.length,2);return scale(vec(0),formula(args[1],number));
    case 'add': assert(args.length===2||args.length===3);return sum(vec(0),scale(vec(1),args.length===2?u:formula(args[2],number)));
    default: throw Error('Unsupported vector formula '+node.getText());
  }
}
const coords=nums=>nums.map(decimal);
const xyz=[z,z,z];
const unitBox=v=>and(...v.map(e=>between(e,neg(u),u)));
const square=k=>mul(k,k);
const lens=(up,x)=>cross(up,x)[1];

export function matrixClaims(source){
  const tree=source.tree(flightFile),m=fn(tree,'matrix'),shadow=fn(tree,'shadow');
  const t=new Theory('flight-matrix','All homogeneous coordinates and the solar basis','QF_NIRA');
  const axes=['x','y','z','w'],basis=axes.map(axis=>vector(t,'basis'+axis));
  const eye=vector(t,'eye'),point=vector(t,'point'),near=t.real('near'),distance=t.real('distance');
  const env=realMap({near,distance});
  axes.forEach((a,i)=>Object.assign(env,values(a,basis[i]),realMap({['dot(eye, '+a+')']:dot(eye,basis[i])})));
  const array=result(m).arguments[0],entries=array.elements.map(n=>formula(n,env));
  assert.equal(entries.length,16);
  const rows=basis.map((_,i)=>[0,1,2,3].map(col=>entries[col*4+i]));
  const g=guarded(t,source,m,'flight.matrix',{},'packed','ee16d4cd7c66e6b5235962fc6ca4145dd70e2f5b2250dc9a09fb6e3d49303e39',contract,{holes:[array]});
  const offsets=[z,z,neg(near),distance],difference=sum(point,scale(eye,neg(u)));
  t.prove('Column-major multiplication transforms every input point into the four translated clip coordinates',
    and(occurred(g,'packed'),...rows.map((r,i)=>eq(dot(r,[...point,u]),add(dot(difference,basis[i]),offsets[i])))));
  t.prove('The camera position maps to the declared near and distance offsets in every basis',
    and(...rows.map((r,i)=>eq(dot(r,[...eye,u]),offsets[i]))));
  const tangent=v(shadow,'tangent'),args=result(shadow).arguments;
  assert.equal(args.length,7);
  const h=guarded(t,source,shadow,'flight.shadow',{},'tangent matrix','5020e1c58f24ee148bbd293d15319186680bfc44bf2b1419a0a91fa869f789e0',contract,{holes:[tangent,...args]});
  const sun=vector(t,'sun'),unitT={factor:t.real('tangentReciprocal')};
  const tan=vectorExpr(tangent,{sun},{},[unitT]);
  const a=args.slice(0,5).map(node=>vectorExpr(node,{sun,tangent:tan,origin:xyz},{}));
  const [offset,last]=args.slice(5).map(n=>formula(n,{}));
  t.prove('Solar tangent uses the horizontal perpendicular and the depth basis is opposite the sun',
    and(occurred(h,'tangent matrix'),equal(unitT.argument,[neg(sun[1]),sun[0],z]),equal(scale(a[2],'260.0'),scale(sun,neg(u)))));
  t.prove('Solar axes are pairwise perpendicular and the homogeneous coordinate is one',
    and(eq(dot(a[0],a[1]),z),eq(dot(a[1],a[2]),z),eq(dot(a[0],a[2]),z),equal(a[3],xyz),equal(a[4],xyz),eq(offset,z),eq(last,u)));
  t.prove('The two lateral shadow coordinates use the same 250 unit scale and orientation',
    and(equal(scale(a[0],'250.0'),tan),equal(scale(a[1],'250.0'),cross(sun,tan))));
  const frames=frameInputs(source);
  for(const key of flightNames){
    const star=coords(frames[key].sun);
    t.prove(key+' has a nonzero horizontal component for shadow normalization',lt('0.5',mag(star.slice(0,2))));
  }
  source.review('Flight origin',[local(tree,'origin')],'321e345265a1a7e3e199558bc1524609c5ea78c7f54d209a15411136cabd8ac1');
  return t;
}

export function hatchClaims(source){
  const tree=source.tree(flightFile),node=fn(tree,'hatch'),data=frameInputs(source);
  const t=new Theory('flight-hatch','Projected station pins and approach targets have bounded depth contributions','QF_NIRA');
  const zAxis=vector(t,'axis');
  t.assume(unitBox(zAxis));
  const g=guarded(t,source,node,'flight.hatch',{},'select offset','e9f93e9b5fb286a5b971b9f31faf2dcf37777da3aaa492646b51a75636b50565',contract,{holes:[result(node)]});
  const targetAt=([x,y,z])=>vectorExpr(result(node),{},realMap({x,y,z,'frames.hatch':decimal(data.hatch)}));
  for(const room of roomNames){
    const pin=coords(data.modules[room]),target=targetAt(pin);
    t.prove(room+' selects the configured module with the specified hatch offset and both projections are bounded',
      and(occurred(g,'select offset'),equal(target,sum(pin,['30.5',z,z])),
        ...[target,pin].map(p=>between(dot(p,zAxis),'(- 400.0)','400.0'))));
  }
  return t;
}

export function flightFrameClaims(source){
  const tree=source.tree(flightFile),camera=fn(tree,'camera'),frames=frameInputs(source);
  const t=new Theory('flight-frame','The camera axes do not degenerate across the full approach','QF_NIRA');
  const dx=t.real('dx'),dy=t.real('dy'),p=t.real('progress'),k=t.real('eyeReciprocal');
  t.assume(between(p,z,u),le('(- 0.7)',dx),between(k,div(u,'1241.0'),div(u,'1239.0')));
  const lim=t.real('eyeLength'),rec=t.real('reciprocal');
  t.prove('Every length in the frame interval admits only a reciprocal in the interval used below',
    implies(and(between(lim,'1239.0','1241.0'),eq(mul(lim,rec),u)),
      between(rec,div(u,'1241.0'),div(u,'1239.0'))));
  t.prove('A nonnegative length with squared value in the checked interval is between 1239 and 1241',
    implies(and(le(z,lim),between(square(lim),square('1239.0'),square('1241.0'))),between(lim,'1239.0','1241.0')));
  const axis=vector(t,'direction'),factor=t.real('scale'),inward=t.real('inward'),last=t.real('last');
  t.prove('Multiplication by a positive normalization factor preserves a strictly positive component',
    implies(and(lt(z,inward),lt(z,factor)),lt(z,mul(inward,factor))));
  t.prove('Every convex blend of positive components stays strictly positive including both endpoints',
    implies(and(lt(z,inward),lt(z,last)),lt(z,add(mul(sub(u,p),inward),mul(p,last)))));
  for(const name of flightNames){
    const frame=frames[name],eye=coords(frame.eye),up=coords(frame.up),right=coords(frame.right);
    const args=realMap({dx,dy,approach:p});
    const lensInput=t.real(name+'OutScale'),lensZ=t.real(name+'ZScale'),lensRight=t.real(name+'RightScale');
    const a={factor:k},b={factor:lensInput},c={factor:lensZ},d={factor:lensRight};
    const out=vectorExpr(v(camera,'out'),{'frame.eye':eye,'frame.right':right,'frame.up':up},args,[a,b]);
    const direction=vectorExpr(v(camera,'z'),{out:axis},args,[c]);
    const lateral=vectorExpr(v(camera,'right'),{'frame.up':up,z:axis},args,[d]);
    const hint=coords([.92,-.19,.17]);
    t.prove(name+' eye uses a strictly positive length with the advertised reciprocal bounds',
      and(equal(a.argument,eye),between(mag(eye),square('1239.0'),square('1241.0'))));
    t.prove(name+' all allowed horizontal positions and every vertical position give a nonzero raw view',
      and(lt('0.34',lens(up,b.argument)),eq(lens(up,out),mul(lensInput,lens(up,b.argument)))));
    t.prove(name+' approach and normalization use the positive blend and the exact horizontal cross component',
      and(lt('0.9',lens(up,hint)),eq(lens(up,c.argument),add(mul(sub(u,p),lens(up,axis)),mul(p,lens(up,hint)))),
        eq(lens(up,direction),mul(lensZ,lens(up,c.argument))),equal(d.argument,cross(up,axis)),eq(lateral[1],mul(lensRight,lens(up,axis)))));
    const crop=decimal(frame.crop),focus=formula(v(camera,'f'),realMap({'frame.lens':decimal(frame.lens),'frame.crop':crop}));
    t.prove(name+' lens scale is defined, positive and uses the declared crop',and(lt(z,crop),lt(z,focus),eq(mul(focus,crop),div('42.0','18.0'))));
  }
  const x=vector(t,'right'),y=vectorExpr(v(camera,'up'),{z:axis,right:x},{});
  t.prove('The final up direction is the oriented cross; orthogonal unit inputs give a unit result',
    and(equal(y,cross(axis,x)),eq(mag(y),sub(mul(mag(axis),mag(x)),square(dot(axis,x))))));
  const kx=t.real('rightSquare'),kz=t.real('zSquare'),xz=t.real('axesDot');
  t.prove('The orthogonal unit specialization of the area identity has squared norm one',
    implies(and(eq(kx,u),eq(kz,u),eq(xz,z)),eq(sub(mul(kx,kz),square(xz)),u)));
  return t;
}

export function flightCameraClaims(source){
  const tree=source.tree(flightFile),node=fn(tree,'camera'),project=fn(node,'project');
  const t=new Theory('flight-camera','Projection and depth of all six pins and their hatch approaches','QF_NIRA');
  const steps='out direction right up range distance eye f x y projection project view';
  const inputs='out z right up distance eye f x y'.split(' ').map(k=>v(node,k));
  const exp=v(node,'range'),projection=v(node,'projection'),args=projection.arguments;
  assert.equal(exp.expression.getText(),'Math.exp');assert.equal(exp.arguments.length,1);
  assert.equal(projection.expression.getText(),'matrix');assert.equal(args.length,7);
  const g=guarded(t,source,node,'flight.camera',{},steps,'2cb489f888190528498583f0857fc4804ddbe325f19183565b5fe78f0cc15447',contract+
    ' Frame and hatch lemmas supply lengths and dot bounds. dx ≥ −0.7, any dy, progress in [0,1], positive Math.exp. The model covers normal camera construction and separates pins at rest from the selected hatch on approach.',
    {holes:[...inputs,exp.arguments[0],...args,project]});
  const dp=v(project,'d'),depth=v(project,'depth'),obj=result(project);
  const h=guarded(t,source,project,'flight.project',{},'delta screen','c38fb8bb9fead7b904402e43cc79e420e414c97cf3be904bf88ac17e32bd2158',contract+
    ' Returned horizontal and vertical fractions before GPU rounding, defined for positive depth. Arbitrary user points need a separate depth contract.',
    {holes:[dp,depth,effectValue(obj,'x'),effectValue(obj,'y')]});
  const target=vector(t,'target'),axis=vector(t,'axis'),right=vector(t,'rightAxis'),up=vector(t,'upAxis');
  const p=t.real('progress'),k=t.real('range'),len=t.real('eyeLength'),f=t.real('focus'),shift=t.real('shift'),crop=t.real('crop');
  const env=realMap({approach:p,range:k,'length(frame.eye)':len,f,'frame.crop':crop,'frame.shift':shift});
  const distance=formula(v(node,'distance'),env),expArg=formula(exp.arguments[0],env);
  const eyeFor=target=>vectorExpr(v(node,'eye'),{target,z:axis},{...env,distance:real(distance)});
  const x=vectorExpr(v(node,'x'),{right,z:axis},env),y=vectorExpr(v(node,'y'),{up},env);
  const eye=eyeFor(target),basis=args.slice(0,5).map(n=>vectorExpr(n,{x,y,z:axis,eye},env));
  const d=(point,eye)=>vectorExpr(dp,{point,eye},{});
  const depthOf=v=>formula(depth,realMap({'dot(d, z)':dot(v,axis)}));
  const point=vector(t,'point'),delta=d(point,eye);
  t.assume(between(p,z,u),lt(z,k),between(len,'1239.0','1241.0'));
  t.prove('Every stage of camera construction and projection runs, with a nonpositive range exponent',
    and(occurred(g,steps),occurred(h,'delta screen'),between(expArg,'(- 2.94)',z),eq(expArg,mul('(- 2.94)',p)),eq(distance,mul(len,k))));
  t.prove('The two lateral axes use the chosen crop, field of view and vanishing shift',
    and(equal(x,sum(scale(right,f),scale(axis,mul(mul('2.0',shift),sub(u,p))))),
      equal(y,scale(up,mul(mul(f,crop),div('16.0','9.0'))))));
  const [near,bias]=args.slice(5).map(n=>formula(n,env));
  t.prove('Homogeneous depth uses the exact negated viewing axis with zero translation bias',
    and(equal(basis[3],scale(axis,neg(u))),eq(bias,z)));
  t.prove('The matrix implements the same two screen numerators, signed depth and near clip as project',
    and(equal(delta,sum(point,scale(eye,neg(u)))),equal(basis[4],eye),
      eq(dot(delta,basis[0]),dot(delta,x)),eq(dot(delta,basis[1]),dot(delta,y)),
      eq(add(dot(delta,basis[3]),bias),depthOf(delta)),
      eq(sub(dot(delta,basis[2]),near),sub(mul('1.0005',depthOf(delta)),'1.500375'))));
  t.prove('At the selected hatch the signed depth factors into range times the shifted axial distance',
    eq(depthOf(d(target,eye)),mul(k,sub(mul(len,mag(axis)),mul(sub(u,p),dot(target,axis))))));
  t.prove('A pin with an origin target has depth equal to the axial camera distance less its axial position',
    eq(depthOf(d(point,eyeFor(xyz))),sub(mul(mul(k,len),mag(axis)),dot(point,axis))));
  const axial=t.real('axial'),sq=t.real('directionSquare');
  t.assume(between(axial,'(- 400.0)','400.0'),eq(sq,u));
  const bracket=sub(mul(len,sq),mul(sub(u,p),axial));
  t.prove('For a unit direction and any checked hatch the projection denominator is positive throughout approach',
    and(le('839.0',bracket),lt(z,mul(k,bracket))));
  t.prove('At rest with exp(0) equal to one every checked pin is at least 839 depth units in front',
    implies(and(eq(k,u),eq(p,z)),le('839.0',sub(mul(mul(k,len),sq),axial))));
  const alignment=t.real('orthogonalDot');
  t.prove('At full approach the camera is displaced only along the view axis and centered for the two perpendicular axes',
    implies(and(eq(p,u),eq(alignment,z)),and(equal(d(target,eye),scale(axis,neg(distance))),
      equal(x,scale(right,f)),eq(mul(mul(f,neg(distance)),alignment),z),eq(mul(mul(mul(f,crop),neg(distance)),alignment),z))));
  const den=t.real('depth'),hx=t.real('clipX'),hy=t.real('clipY');
  const screen=realMap({depth:den,'dot(x, d)':hx,'dot(y, d)':hy});
  const sx=formula(effectValue(obj,'x'),screen),sy=formula(effectValue(obj,'y'),screen);
  t.prove('Perspective divide maps clip X to screen X and flips increasing Y, with center at one half',
    implies(lt(z,den),and(eq(mul(sub(mul('2.0',sx),u),den),hx),eq(mul(sub(u,mul('2.0',sy)),den),hy))));
  return t;
}

export function flightView(source){
  const t=flightCameraClaims(source);
  t.facts=flightReplay(source);
  return [vectorClaims(source),rotateClaims(source),matrixClaims(source),hatchClaims(source),flightFrameClaims(source),t];
}
