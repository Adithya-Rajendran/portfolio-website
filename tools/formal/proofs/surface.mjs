// Exterior shadow camera, cached depth pass, resource release, shader uniforms and the shadow filter weights.
import assert from 'node:assert/strict';
import { ts, fn, one, local, call } from '../lib/source.mjs';
import { Theory, and, not, eq, implies, between, ite } from '../lib/logic.mjs';
import { flag, real } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { faults } from '../lib/iteration.mjs';
import { effectValue as field } from '../lib/control.mjs';
import { z, u, add, sub, mul, div, neg, lt, le, abs, formula } from '../lib/scalars.mjs';
import { exteriorReplay, surfaceFile } from '../lib/exterior-replay.mjs';

const io='Three.js constructors, setters and matrix updates are synchronous and return normally. The renderer and scene are the viewer instances. GPU execution is outside the model.';
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const member=(obj,name)=>one(obj,n=>ts.isMethodDeclaration(n)&&n.name.getText()===name,'method '+name);
const dot=(a,b)=>add(add(mul(a[0],b[0]),mul(a[1],b[1])),mul(a[2],b[2]));

function controller(source){
  const file=source.tree(surfaceFile),m=fn(file,'shadow'),result=m.body.statements.at(-1).expression;
  assert(ts.isObjectLiteralExpression(result));
  return {file,m,result,cast:member(result,'cast'),dispose:member(result,'dispose')};
}

export function shadowSetup(source){
  const {file,m,cast,dispose}=controller(source);
  const t=new Theory('exterior-shadow','Shadow resources, sun camera placement and depth along the sun direction','QF_NRA');
  const keys='depth filter target material camera position aim world projection cache return';
  const {lens,place}=sunCamera(m);
  const f=guarded(t,source,m,'shadow',{},keys,
        'be23b8a0c1e2e42ad780db4f65af93223ebb5a46aa11c07867febd714b076950',
    io+' lookAt points the camera -Z axis at the origin. The camera sits at a positive multiple of the unit sun direction, so by homogeneity of the Euclidean norm that axis is the position divided by the multiplier and reversed. An orthographic camera keeps points whose depth along that axis lies between near and far. exterior-depth bounds that depth for points within 550 units of the origin.',
    {holes:[...lens.arguments.slice(4),place.arguments[0],cast,dispose]});
  t.prove('Each controller creates its depth texture, render target, override material and aimed sun camera before it is returned',occurred(f,keys));
  const sun=local(file,'sun').initializer;
  assert(ts.isCallExpression(sun)&&sun.expression.name.getText()==='normalize'&&sun.arguments.length===0);
  const made=sun.expression.expression;
  assert(ts.isNewExpression(made)&&made.expression.getText()==='Vector3'&&made.arguments.length===3);
  const raw=made.arguments.map(n=>formula(n,{}));
  const [near,far]=lens.arguments.slice(4).map(n=>formula(n,{}));
  const distance=formula(place.arguments[0],{});
  assert.equal(call(m,'camera.lookAt').getText(),'camera.lookAt(0, 0, 0)');
  source.record('Sun direction, depth camera and placement',[sun,lens,place,call(m,'camera.lookAt')],undefined,'translated');
  const k=t.real('sunScale');
  t.assume(lt(z,k),eq(mul(mul(k,k),dot(raw,raw)),u));
  const s=raw.map((c,i)=>t.real('sun'+'XYZ'[i],mul(k,c))),c=s.map(x=>mul(distance,x));
  const p=['X','Y','Z'].map(a=>t.real('point'+a));
  const axis=c.map(x=>div(neg(x),distance));
  const depth=dot(p.map((x,i)=>sub(x,c[i])),axis);
  const along=t.real('sunComponent',dot(p,s)),cross=[[1,2],[2,0],[0,1]].map(([i,j])=>sub(mul(p[i],s[j]),mul(p[j],s[i])));
  t.prove('The normalized sun direction has unit length, the camera position has squared length 600 squared and the camera looks along the reversed sun direction',
    and(eq(dot(s,s),u),eq(dot(c,c),mul(distance,distance)),...axis.map((x,i)=>eq(x,neg(s[i])))));
  t.prove('Depth along the sun camera axis is the camera distance minus the component of a point along the sun direction',
    eq(depth,sub(distance,along)));
  t.prove('The Lagrange identity splits the squared distance of a point times the squared sun length into its squared sun component and the squared norm of its cross product with the sun direction',
    eq(mul(dot(p,p),dot(s,s)),add(mul(along,along),dot(cross,cross))));
  t.cover('A point 550 units from the origin toward the sun touches the near plane',and(...p.map((x,i)=>eq(x,mul('550.0',s[i]))),eq(sub(distance,along),near)));
  t.cover('A point 550 units from the origin away from the sun touches the far plane',and(...p.map((x,i)=>eq(x,mul('(- 550.0)',s[i]))),eq(sub(distance,along),far)));
  return [t,shadowDepth(source)];
}

function sunCamera(m){
  const lens=local(m,'camera').initializer;
  assert(ts.isNewExpression(lens)&&lens.expression.getText()==='OrthographicCamera'&&lens.arguments.length===6);
  const place=call(m,'camera.position.copy(sun).multiplyScalar');
  assert(ts.isExpressionStatement(place.parent)&&place.arguments.length===1);
  return {lens,place};
}

function shadowDepth(source){
  const {lens,place}=sunCamera(controller(source).m);
  const t=new Theory('exterior-depth','Depth range for points within 550 units of the station origin','QF_NIRA');
  const [near,far]=lens.arguments.slice(4).map(n=>formula(n,{})),distance=formula(place.arguments[0],{});
  const [x,y,w]=['X','Y','Z'].map(a=>t.real('cross'+a));
  t.prove('A sum of three squares is nonnegative, so the cross product term is never negative',le(z,add(add(mul(x,x),mul(y,y)),mul(w,w))));
  const a=t.real('component'),q=t.real('remainder');
  t.prove('A sun component whose square plus a nonnegative remainder is at most 550 squared puts the camera distance minus that component between the near and far planes',
    implies(and(le(z,q),le(add(mul(a,a),q),'302500.0')),between(sub(distance,a),near,far)));
  return t;
}

export function shadowCast(source){
  const {cast,dispose}=controller(source);
  const t=new Theory('exterior-cast','Cached depth rendering, symmetric bounds, state restoration and release','QF_LIRA');
  const angle=t.bool('sameAngle'),extent=t.bool('sameSpread'),spread=t.real('spread'),stop=faults(t,'render');
  t.assume(between(spread,z,u));
  const bound=local(cast,'bound').initializer;
  const keys='angle extent bound horizontal vertical update matrix override target render screen restore';
  const f=guarded(t,source,cast,'shadow.cast',flags({'spin === angle':angle,'spread === extent':extent}),keys,
        '9a145b78aff7098c1ac5d6988c2042b41e239b5923fb11ad88b92fba06c20859',
    io+' Arguments are finite. NaN never equals the cache, so the first call always renders. The orbit proof bounds the separation to [0, 1]. Only the depth draw is selected to throw.',
    {holes:[bound],step:stop.step});
  const changed=not(and(angle,extent));
  t.prove('The depth pass runs exactly when the angle or the separation differs from the cached pair',
    and(eq(f.did('render'),changed),occurred(f,'angle extent bound horizontal vertical update matrix override target',changed)));
  t.prove('After every call the cache holds the latest angle and separation',
    and(implies(not(angle),f.did('angle')),implies(not(extent),f.did('extent'))));
  const half=formula(bound,{spread:real(spread)});
  for(const [side,text] of [['horizontal','camera.left = camera.bottom = -bound'],['vertical','camera.right = camera.top = bound']])
    assert(cast.body.statements.some(s=>s.getText()===text+';'),side);
  t.prove('The square depth frustum grows linearly from 258 units at rest to 438 units at full separation',
    and(eq(half,add('258.0',mul('180.0',spread))),between(half,'258.0','438.0')));
  t.prove('A completed depth pass rebinds the screen target and removes the override material',
    and(occurred(f,'screen restore',and(changed,stop.clear)),eq(f.result.fail,and(changed,stop.failed.render))));
  t.prove('A call with the cached pose leaves the target and scene override untouched',
    implies(and(angle,extent),and(not(f.did('override')),not(f.did('target')),not(f.did('screen')),not(f.did('restore')))));
  t.goal('A depth draw exception keeps the override material and shadow target after the pose is cached, so a retry with that pose is skipped',
    and(stop.failed.render,f.did('angle'),f.did('extent'),f.did('override'),f.did('target'),f.result.fail,not(f.did('screen')),not(f.did('restore'))),'sat','defect');
  const d=guarded(t,source,dispose,'shadow.dispose',{},'material target depth','454ed81dbe52c99a5b92b3561f506c4524156c5ae36b12671539d606dab6347f',io);
  t.prove('Release frees the override material, the render target and the depth texture once each',
    and(occurred(d,'material target depth'),d.once('material'),d.once('target'),d.once('depth')));
  return t;
}

export function exteriorMaterial(source){
  const {file,result}=controller(source),m=fn(file,'surface');
  const t=new Theory('exterior-material','Selection uniform, shared shadow uniforms and the normalized shadow filter','QF_NIRA');
  const made=m.body.statements[0].expression;
  assert(ts.isNewExpression(made)&&made.expression.getText()==='ShaderMaterial'&&made.arguments.length===1);
  const options=made.arguments[0],text=key=>{const n=field(options,key);assert(ts.isNoSubstitutionTemplateLiteral(n));return n.text;};
  const vertex=text('vertexShader'),fragmentShader=text('fragmentShader');
  assert.equal(field(options,'vertexColors').getText(),'true');
  const f=guarded(t,source,m,'surface',{},'material','35ed14ddda96692363272121ae10c442c43cedfd1b8f29d1e7b7043b57462a1d',
    io+' The shader text is reviewed with the body. The declarations and filter are checked separately against the source text.');
  t.prove('Each call returns a new shader material',f.did('material'));
  const uniforms=field(options,'uniforms');
  const own=uniforms.properties.filter(ts.isPropertyAssignment).map(p=>p.name.getText());
  assert.deepEqual(own,['selected']);assert.equal(field(field(uniforms,'selected'),'value').getText(),'selected');
  assert.deepEqual(uniforms.properties.filter(ts.isSpreadAssignment).map(p=>p.expression.getText()),['light.uniforms']);
  const light=field(result,'uniforms').properties.map(p=>p.name.getText());
  const declared=Object.fromEntries([...fragmentShader.matchAll(/\buniform\s+(\w+)\s+(\w+);/g)].map(x=>[x[2],x[1]]));
  assert.deepEqual(Object.keys(declared).sort(),[...own,...light].sort());
  assert.equal(/\buniform\b/.test(vertex),false);
  const vary=s=>[...s.matchAll(/\bvarying\s+(\w+)\s+(\w+);/g)].map(x=>x[1]+' '+x[2]).sort();
  assert.deepEqual(vary(vertex),vary(fragmentShader));
  const replay=exteriorReplay(source);
  assert.deepEqual(replay.uniformTypes,Object.fromEntries(Object.keys(replay.uniformTypes).map(k=>[k,declared[k]])));
  for(const line of ['if (cosine <= 0.) return 0.;','vec2 off = fract(base);','float weight = 0.;','for (int i = 0; i <= 1; ++i) {','for (int j = 0; j <= 1; ++j) {',
    'vec2 shift = vec2(float(i),float(j));','vec2 f = 1. - abs(shift - off);','weight += f.x * f.y * step(coord.z - .000065, d);','return weight;'])
    assert(fragmentShader.includes(line),'Changed shadow filter '+line);
  assert.equal(fragmentShader.split('weight').length,4);
  source.record('Exterior shader declarations and shadow filter',[options],undefined,'translated');
  const ox=t.real('subtexelX'),oy=t.real('subtexelY');
  t.assume(le(z,ox),lt(ox,u),le(z,oy),lt(oy,u));
  const tap=(i,o)=>sub(u,abs(sub(i?u:z,o)));
  const taps=[[0,0],[0,1],[1,0],[1,1]],lit=taps.map(([i,j])=>t.bool('lit'+i+j));
  const weights=taps.map(([i,j])=>mul(tap(i,ox),tap(j,oy)));
  const weight=taps.reduce((sum,_,k)=>add(sum,ite(lit[k],weights[k],z)),z);
  t.prove('The four bilinear tap weights are nonnegative and sum to one for every subtexel offset',
    and(...weights.map(w=>le(z,w)),eq(weights.reduce((a,b)=>add(a,b)),u)));
  t.prove('Filtered visibility lies in [0, 1]. It is one when every tap is lit and zero when every tap is occluded',
    and(between(weight,z,u),implies(and(...lit),eq(weight,u)),implies(and(...lit.map(not)),eq(weight,z))));
  t.facts=replay;
  return t;
}

export function surfaces(source){
  return [...shadowSetup(source),shadowCast(source),exteriorMaterial(source)];
}
