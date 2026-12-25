// Mirror-scissor projection, edge clipping and restoration of temporary object visibility.
import assert from 'node:assert/strict';
import { ts, fn, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { mirrorReplay } from '../lib/mirror-replay.mjs';
import { roomNames } from './routes.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { z, u, lt, le, add, sub, mul, min, max, neg, formula } from '../lib/scalars.mjs';

export const mirrorFile='src/engine/mirror.ts';
const v=(m,key)=>local(m,key).initializer;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const arrows=m=>all(m,ts.isArrowFunction);
const body=(s,t,n,key,notes)=>s.account(t,n,key,'body',{notes});
const renderNotes='Synchronous renderer. Setup, material assignment and cleanup calls return normally unless a call is specifically selected to throw. No concurrent draw or target changes.';

const floorSource=s=>fn(s.tree(mirrorFile),'floorRect');
const projection='Nonempty finite floor bounding box, positive integer viewport and finite real projection. Each corner and one of the three candidate edge bits are arbitrary. Bounds apply before binary64 rounding. The near clipping threshold is positive.';

export function mirrorDraw(source){
  const tree=source.tree(mirrorFile),setup=fn(tree,'createMirror'),floors=fn(tree,'setFloors'),m=fn(tree,'renderMirror');
  const t=new Theory('mirror-state','Mirror pass isolation for floor and excluded objects, including drawing failure');
  const floor=t.bool('oneFloor'),rect=t.bool('rectangle'),candidate=t.bool('listed'),shown=t.bool('wasVisible'),prior=t.bool('wasHidden');
  const object=t.bool('restoreItem'),fault=faults(t,'bind draw');
  const notes=renderNotes+' Object visibility changes only through this function, the restore list starts empty and set operations return normally. The next station pass sets the target.';
  const init=guarded(t,source,setup,'createMirror',{},'create','4832ca0bc6f536816aa2278f0499c4be98587764887282dde6b6b3fc4a597fa6',notes);
  const set=guarded(t,source,floors,'setFloors',{},'empty scan expand','c647f568e792a3f9dc2a24fc8768e427d1653c7c2af16201bdbcc2cc2d24668f',notes,
    {step(k,f,n,pc){if(k==='scan')return iteration(f,n,pc,floor,'next floor');}});
  const [hide]=arrows(m);
  const g=guarded(t,source,m,'renderMirror',{rect:flag(rect)},
    'context hide pose rect scissor clip floors hidden save setPx setPass bind draw pass px restore reveal clear','b5e58193206e49c60d073f8db175684a58739c93400631e68a27c950c0dc9554',notes,
    {holes:[hide.body],step(k,f,n,pc){if(k==='restore')return iteration(f,n,pc,object,'restore entry');return fault.step(k,f,n,pc);}});
  const h=guarded(t,source,hide,'renderMirror.hide',{'o.visible':flag(and(shown,not(prior)))},'objects hide save','87b11fccefd8972b23c334b2f19b6415f33a7ebd5427bfbdcb3fc9ae74823cb9',notes,
    {step(k,f,n,pc){if(k==='objects')return iteration(f,n,pc,candidate,'next object');}});
  t.prove('Setup starts from a fresh floor box. Expansion visits each registered object',
    and(init.did('create'),set.did('empty'),eq(set.did('expand'),floor)));
  t.prove('No reflection work after clipping an empty rectangle, and a bind exception skips the draw',
    and(occurred(g,'scissor clip floors hidden save setPx setPass bind',rect),eq(g.did('draw'),and(rect,not(fault.failed.bind))),
      eq(g.result.fail,and(rect,not(fault.clear)))));
  t.prove('Only a visible object absent from the restore list is hidden and appended. Repeats cannot duplicate it',
    occurred(h,'hide save',and(candidate,shown,not(prior))));
  const listed=or(prior,h.did('save'));
  t.prove('Visibility ownership is monotone over each list prefix and originally invisible items stay out',
    implies(implies(prior,shown),and(eq(listed,or(prior,and(candidate,shown))),implies(not(shown),not(listed)))));
  t.prove('Both uniforms, each saved object and the scratch array are restored even after either injected failure',
    and(occurred(g,'pass px restore clear',rect),eq(g.did('reveal'),and(rect,object))));
  return t;
}
function clipParam(m){return call(m,'_c.lerp').arguments[1];}
const coords=['x','y','z'];
const masks=[1,2,4];
const mapBit=(i,bit)=>or(...Array.from({length:8},(_,k)=>k).filter(k=>(k&bit)!==0).map(k=>eq(i,k)));
const axisBit=(i,b)=>or(...masks.map(bit=>and(eq(b,bit),mapBit(i,bit))));

export function mirrorBounds(source){
  const m=floorSource(source),[corner,addPoint]=arrows(m);
  const loop=one(m,ts.isForStatement,'corners'),edge=one(m,ts.isForOfStatement,'edges');
  const t=new Theory('mirror-scan','Full box-corner and potential clipping-edge scan','QF_LIRA');
  const i=t.int('corner'),b=t.int('edgeBit'),p=t.real('originW'),q=t.real('endW');
  const lo=t.real('lowerX'),hi=t.real('upperX'),low=t.real('lowerY'),high=t.real('upperY');
  const x=t.real('coordinateX'),y=t.real('coordinateY');
  t.assume(between(i,0,8),or(...masks.map(k=>eq(b,k))));
  const threshold=v(m,'W');assert.equal(threshold.getText(),'1e-3');
  const w='0.001';
  const vars={'i & b':flag(axisBit(i,b)),'corner(i, _c).w':real(p),'corner(i | b, _d).w':real(q),W:real(w),
    '_lo.x':real(lo),'_hi.x':real(hi),'_lo.y':real(low),'_hi.y':real(high)};
  const scan=predicate(loop.condition,{i:num(i)});
  const end=m.body.statements.at(-1).expression;
  const g=guarded(t,source,m,'floorRect',vars,
    'corner add lo hi corners original edges clipped clampLow clampHigh empty radius padding starts result','f698c5ff9079a5c50c9ed3e085a33d0985bbdcc22b008e3ea64a2fe14ea4beff',
    projection,{holes:[corner.body,addPoint.body,loop.condition,clipParam(m),...['a','rv','pad','x0','y0'].map(k=>v(m,k)),end],
    step(k,f,node,pc){
      if(k==='corners')return iteration(f,node,pc,scan,'corner candidate');
      if(k==='edges')return iteration(f,node,pc,t.bool('edgeItem'),'edge candidate');
    }});
  assert.equal(edge.expression.getText(),'[1, 2, 4]');
  const before=lt(w,p),after=lt(w,q),ready=lt(i,8);
  const shape=and(lt(lo,hi),lt(low,high));
  t.prove('The corner scan tests eight vertices and includes those strictly beyond the near threshold',
    and(eq(scan,ready),eq(g.did('original'),and(ready,before))));
  t.prove('An edge contributes exactly when the varying bit begins at zero and the two visibility tests differ',
    eq(g.did('clipped'),and(ready,'edgeItem',not(axisBit(i,b)),ne(before,after))));
  t.prove('The clamped projection returns no rectangle on either zero or reversed extent',
    and(eq(g.did('empty'),not(shape)),occurred(g,'radius padding starts result',shape)));
  const set=corner.body.expression.expression;
  assert.equal(set.expression.getText(),'v.set');assert.equal(set.arguments.length,4);assert.equal(set.arguments[3].getText(),'1');
  assert.equal(corner.body.arguments[0].getText(),'mirror.vp');assert.equal(corner.body.expression.name.text,'applyMatrix4');
  const choose=set.arguments.slice(0,3).map((a,j)=>{
    const k=coords[j];
    const map=Object.fromEntries(masks.map(b=>['i & '+b,flag(mapBit(i,b))]));
    const c=lower(a,{...map,['floorBox.min.'+k]:num(0),['floorBox.max.'+k]:num(1)}).code;
    return eq(c,ite(mapBit(i,masks[j]),1,0));
  });
  body(source,t,corner,'floorRect.corner',projection);
  t.prove('Each corner selects the three independent coordinates of its bit pattern before projection',
    implies(ready,and(...choose)));
  const j=t.int('destination');t.assume(between(j,0,7));
  const selected=and(ready,not(axisBit(i,b)),eq(j,op('+',i,b)));
  const directed=and(...masks.map(k=>eq(mapBit(j,k),or(eq(b,k),mapBit(i,k)))));
  t.prove('Every selected endpoint is the in-range neighbor, with exactly one bit set and the other two unchanged',
    implies(and(ready,not(axisBit(i,b))),and(between(op('+',i,b),0,7),eq(selected,directed),implies(selected,ne(i,j)))));
  const projected=call(addPoint,'_n.set').arguments;
  assert.equal(projected.length,2);
  const gAdd=guarded(t,source,addPoint,'floorRect.add',{},'divide min max','2f1d7df4ea7c25422bead57bb9d62adf8572e1ef1460673e1f465729516cbdbf',projection,{holes:projected});
  const minX=min(lo,x),maxX=max(hi,x),minY=min(low,y),maxY=max(high,y);
  t.prove('Each perspective-divided point extends both extrema and retains every earlier bound',
    and(occurred(gAdd,'divide min max'),le(minX,x),le(x,maxX),le(minY,y),le(y,maxY),
      le(minX,lo),le(hi,maxX),le(minY,low),le(high,maxY)));
  return t;
}
export function crossing(source){
  const m=floorSource(source),ratio=clipParam(m);
  const t=new Theory('mirror-crossing','Safe interpolation on every near-plane crossing','QF_NRA');
  const p=t.real('p'),q=t.real('q'),w=t.real('near'),k=t.real('fraction');
  t.assume(lt(z,w),ne(lt(w,p),lt(w,q)));
  const env=vars({'_c.w':p,'_d.w':q,W:w});
  assert.equal(ratio.operatorToken.getText(),'/');
  const num=formula(ratio.left,env),den=formula(ratio.right,env);
  t.prove('Opposite classifications force a nonzero denominator and both endpoints bound the clipping plane',
    and(ne(den,z),le(min(p,q),w),le(w,max(p,q))));
  const solved=eq(mul(k,den),num);
  t.prove('The numerator is between zero and the signed denominator, so the ratio belongs to the unit interval',
    or(and(lt(z,den),between(num,z,den)),and(lt(den,z),between(num,den,z))));
  t.prove('Interpolation at this fraction lands at positive homogeneous w',
    implies(solved,eq(add(p,mul(k,sub(q,p))),w)));
  return t;
}
export function mirrorPixels(source){
  const m=floorSource(source),out=m.body.statements.at(-1).expression;
  const t=new Theory('mirror-pixels','Scissor padding and integer bounds on both viewport axes','QF_NIRA');
  const p=t.real('px'),c=t.real('blurRadius'),exponential=t.real('mipPower');
  const glossA=t.real('firstRoughness'),glossB=t.real('secondRoughness');
  t.assume(lt(z,p),le(z,c),lt(z,exponential),between(glossA,z,u),between(glossB,z,u));
  const a=v(m,'a');
  assert.equal(a.operatorToken.getText(),'**');assert.equal(a.right.getText(),'2');
  const average=formula(a.left,vars({'room.info.floor.rough[0]':glossA,'room.info.floor.rough[1]':glossB}));
  const rv=formula(v(m,'rv'),vars({a:mul(average,average),'mirror.pxPerRad.value':p}));
  const power=one(v(m,'pad'),n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='**','padding power');
  assert.equal(power.left.getText(),'2');
  assert.equal(power.right.getText(),'(Math.max(Math.log2(Math.max(rv / 4, 1)), mirror.minLod.value) + 3)');
  const pad=formula(v(m,'pad'),vars({rv:c,[power.getText()]:exponential}));
  t.prove('The blur radius is nonnegative and every positive mip scale implies at least eight pixels of padding',
    and(between(average,z,u),le(z,rv),le('8.0',pad)));
  assert.equal(out.elements.length,4);
  const lo=t.real('unitLo'),hi=t.real('unitHi');
  const pixels=t.int('pixels'),realPixels=op('to_real',pixels),start=t.real('start'),end=t.real('end');
  t.assume(between(lo,neg(u),u),between(hi,neg(u),u),lt(lo,hi),between(pixels,1,2147483647));
  t.assume(between(start,z,realPixels),between(end,z,realPixels),lt(start,end));
  for(const [index,key,dimension] of [[0,'x','w'],[1,'y','h']]){
    const lowerEdge=v(m,key+'0'),extent=out.elements[2+index];
    const floor=call(lowerEdge,'Math.floor'),ceil=call(extent,'Math.ceil');
    const left=floor.arguments[0],right=ceil.arguments[0];
    for(const product of [left.left,right.left]){
      assert.equal(product.operatorToken.getText(),'*');assert.equal(product.right.getText(),dimension);
    }
    const from=formula(left.left.left,vars({['_lo.'+key]:lo})),to=formula(right.left.left,vars({['_hi.'+key]:hi}));
    t.prove('Axis '+key+' maps the ordered clamped endpoints into an ordered unit interval',
      and(between(from,z,u),lt(from,to),between(to,z,u),eq(mul('2.0',from),add(u,lo)),eq(mul('2.0',to),add(u,hi))));
    const low=formula(left,vars({[left.left.getText()]:start,pad})),high=formula(right,vars({[right.left.getText()]:end,pad}));
    const f=t.int('floor_'+key),g=t.int('ceil_'+key),fr=op('to_real',f),gr=op('to_real',g);
    t.assume(le(fr,low),lt(low,add(fr,u)),lt(sub(gr,u),high),le(high,gr));
    const x=lower(lowerEdge,{[floor.getText()]:num(f)}).code;
    const inputs={[dimension]:num(pixels),[key+'0']:num(x),[ceil.getText()]:num(g)};
    const size=lower(extent,inputs).code;
    const first=lower(out.elements[index],inputs).code;
    t.prove('Axis '+key+' returns a positive in-range rectangle, containing both real projected endpoints',
      and(eq(first,x),between(first,0,op('-',pixels,1)),between(size,1,op('-',pixels,first)),
        le(op('to_real',first),start),le(end,op('to_real',op('+',first,size)))));
  }
  return t;
}
export function perspectiveEnvelope(source){
  const t=new Theory('mirror-envelope','Perspective division and preservation of bounds through the convex hull of the clipped vertices','QF_NRA');
  const [,addPoint]=arrows(floorSource(source));
  const [dx,dy]=call(addPoint,'_n.set').arguments;
  const x=t.real('x'),y=t.real('y'),w=t.real('w');
  t.assume(lt(z,w));
  const obs=vars({'v.x':x,'v.y':y,'v.w':w});
  for(const [name,coord,observed] of [['x',x,dx],['y',y,dy]]){
    assert.equal(observed.operatorToken.getText(),'/');
    const numerator=formula(observed.left,obs),denominator=formula(observed.right,obs);
    t.prove('Coordinate '+name+' is divided by the positive homogeneous component',
      and(eq(coord,numerator),eq(w,denominator),lt(z,denominator)));
  }
  const r=t.real('weight'),h=t.real('otherW'),v=t.real('otherX'),bound=t.real('plane');
  const a=t.real('slackA'),b=t.real('slackB');
  const s=t.real('complement');
  const mix=(p,q)=>add(mul(s,p),mul(r,q));
  const slack=(p,d)=>sub(mul(bound,d),p);
  t.assume(le(z,r),le(z,s),lt(z,h),le(z,a),le(z,b));
  const sw=mul(s,w),rh=mul(r,h),sa=mul(s,a),rb=mul(r,b);
  const p1=implies(lt(z,s),lt(z,sw)),p2=implies(lt(z,r),lt(z,rh));
  t.prove('Unit total weight requires at least one strictly positive weight',implies(eq(add(r,s),u),or(lt(z,r),lt(z,s))));
  const premise=and(eq(add(r,s),u),p1,p2,le(z,sw),le(z,rh),le(z,sa),le(z,rb));
  t.prove('The first strictly positive weight gives strictly positive depth contribution',p1);
  t.prove('The second strictly positive weight gives strictly positive depth contribution',p2);
  for(const [name,term] of Object.entries({sw,rh,sa,rb}))
    t.prove('The signed contribution '+name+' is nonnegative',le(z,term));
  t.prove('A mixed point stays at positive depth and mixing nonnegative distances cannot make a distance negative',
    implies(premise,and(lt(z,mix(w,h)),le(z,mix(a,b)))));
  t.prove('For either signed axis the homogeneous half-space test commutes with interpolation',
    eq(slack(mix(x,v),mix(w,h)),mix(slack(x,w),slack(v,h))));
  return t;
}

export async function mirror(source){
  const pass=mirrorDraw(source);
  pass.facts=await mirrorReplay(source,mirrorFile,roomNames);
  return [pass,mirrorBounds(source),crossing(source),perspectiveEnvelope(source),mirrorPixels(source)];
}
