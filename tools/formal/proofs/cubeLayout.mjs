// Cube-UV atlas face orientation, disjoint packed rectangles and triangle data.
import assert from 'node:assert/strict';
import { ts, all, fn, call, local } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, op, between, implies, ite } from '../lib/logic.mjs';
import { num, predicate, lower } from '../lib/translate.mjs';
import { z, u, add, sub, mul, div, le, lt, abs, neg, formula } from '../lib/scalars.mjs';
import { cubeReplay } from '../lib/cube-replay.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';

export const cubeFile='src/engine/cube-uv.ts';
const v=(n,k)=>local(n,k).initializer;
const env=o=>Object.fromEntries(Object.entries(o).map(([key,x])=>[key,num(x)]));
const reals=o=>Object.fromEntries(Object.entries(o).map(([key,x])=>[key,{sort:'Real',code:x}]));
const exe=s=>fn(s.tree(cubeFile),'cubeLayout');
const two='2.0',first='(- 2)';
const plus=(...xs)=>op('+',...xs),minus=(a,b)=>op('-',a,b),times=(a,b)=>op('*',a,b);
const minHeight='The input panorama has a floor power of two of at least 64. Its side is one quarter of this height, and the largest mip is its base-two logarithm. Integer pixels and exact reals before Float32 upload.';

export function faceRays(source){
  const m=fn(source.tree(cubeFile),'ray');
  const t=new Theory('cube-faces','Six signed face bases and nondegenerate cube directions','QF_NRA');
  const a=t.real('u'),b=t.real('v');
  const [block]=m.body.statements;
  assert.equal(m.body.statements.length,1);assert(ts.isSwitchStatement(block));assert.equal(block.expression.getText(),'face');
  const faces=block.caseBlock.clauses;
  assert.equal(faces.length,6);
  const basis=[[u,b,a],[neg(a),u,neg(b)],[neg(a),b,u],[neg(u),b,neg(a)],[neg(a),neg(u),b],[a,b,neg(u)]];
  const rays=faces.map((clause,i)=>{
    if(i<5){assert(ts.isCaseClause(clause));assert.equal(clause.expression.getText(),String(i));}
    else assert(ts.isDefaultClause(clause));
    assert.equal(clause.statements.length,1);
    const [stmt]=clause.statements;
    assert(ts.isReturnStatement(stmt));assert.equal(stmt.expression.elements.length,3);
    return stmt.expression.elements.map(x=>formula(x,reals({u:a,v:b})));
  });
  source.account(t,m,'ray','body',{notes:'Each switch arm is translated including the default for the final face. Axis order follows the six signed directions of the atlas. The claim is over the real input plane.'});
  t.prove('All six directions use their expected signed axes and texture orientation',
    and(...rays.flatMap((r,k)=>r.map((x,i)=>eq(x,basis[k][i])))));
  const squared=r=>op('+',...r.map(x=>mul(x,x)));
  t.prove('No generated ray is zero. Every face has the same squared length at common local coordinates',
    and(...rays.map(r=>and(le(u,squared(r)),eq(squared(r),add(u,add(mul(a,a),mul(b,b))))))));
  return t;
}
const levels=m=>all(m,ts.isForStatement);
export function atlasFlow(source){
  const m=exe(source),[loop,faces]=levels(m);
  const t=new Theory('cube-atlas','Complete mip and face traversal with four vertices and six indices per face');
  const top=t.int('largest'),i=t.int('mip'),face=t.int('face'),a=t.int('outerCorner'),b=t.int('innerCorner');
  t.assume(between(top,4,29),between(i,'(- 3)',top),between(face,0,6),between(a,0,2),between(b,0,2));
  const inputs=env({mip:i,face,largest:top,'-2':first});
  const inMip=predicate(loop.condition,inputs),inFace=predicate(faces.condition,inputs);
  const tests={mips:inMip,faces:inFace,u:lt(a,2),v:lt(b,2)};
  const vertices=call(m,'vertices.push'),position=call(m,'position.push'),ray=call(m,'ray');
  const f=guarded(t,source,m,'cubeLayout',{},
    'height dimensions arrays mip mips size roughness level faces x y first u v position direction triangles geometry pos dir index return',
    'f0db120443f5c8a95b7b930bb4ba90577018f16e78624ed88f4e707ea512542c',minHeight+' Structural induction across finite mip, face and two-corner loops. Calls to Three.js buffer geometry complete normally.',
    {holes:[loop.condition,faces.condition,...['width','x','y','size','level'].map(k=>v(m,k)),
      ...vertices.arguments,...position.arguments,...ray.arguments.slice(1)],step(k,f,n,pc){
      if(tests[k])return iteration(f,n,pc,tests[k],k+' step');
    }});
  const valid=le(first,i),cell=and(valid,lt(face,6)),corner=and(cell,lt(a,2),lt(b,2));
  t.prove('Each active level reaches exactly the six valid face positions, then leaves the atlas data with both attributes',
    and(occurred(f,'size roughness level faces',valid),occurred(f,'x y first u triangles',cell),
      occurred(f,'position direction',corner),occurred(f,'geometry pos dir index return')));
  const p=plus(times(minus(top,i),6),face);
  const total=times(plus(top,3),6);
  t.prove('The flattened face number increments within a row, continues at the next mip and ends at the correct count',
    and(implies(cell,and(between(p,0,minus(total,1)),eq(plus(p,1),plus(times(minus(top,i),6),plus(face,1))))),
      implies(and(valid,eq(face,6)),eq(p,times(minus(top,minus(i,1)),6))),
      implies(and(eq(i,'(- 3)'),eq(face,0)),eq(p,total))));
  const k=times(p,4),indices=vertices.arguments.map(x=>lower(x,{first:num(k)}).code);
  assert.equal(indices.length,6);assert.equal(position.arguments.length,3);
  const expect=[0,2,1,1,2,3];
  t.prove('Both triangles have the intended winding and reference only the current four adjacent vertices',
    implies(cell,and(...indices.flatMap((x,j)=>[eq(x,plus(k,expect[j])),between(x,k,plus(k,3)),lt(x,times(total,4))]))));
  t.prove('Every position and direction append uses one of four unique consecutive vertex slots',
    implies(corner,between(plus(k,times(a,2),b),k,plus(k,3))));
  return t;
}
export function atlasTiles(source){
  const m=exe(source);
  const t=new Theory('cube-tiles','Disjoint and in-bounds texture rectangles for every face and mip');
  const side=t.int('side'),height=times(side,4);
  t.assume(between(side,16,536870912));
  const width=lower(v(m,'width'),env({side})).code;
  const size=v(m,'size');
  assert.equal(size.getText(),'2 ** Math.max(4, mip)');
  const x=v(m,'x'),y=v(m,'y');
  const mod=oneMod(x);
  assert.equal(mod.left.getText(),'face');assert.equal(mod.right.getText(),'3');
  function rect(name){
    const mip=t.int(name+'Mip'),face=t.int(name+'Face'),s=t.int(name+'Edge');
    t.assume(between(mip,first,29),between(face,0,5),between(s,16,side),
      eq(le(mip,4),eq(s,16)),implies(lt(4,mip),le(32,s)));
    const byFace=node=>{
      const choices=Array.from({length:6},(_,k)=>lower(node,env({height,mip,size:s,face:k,[mod.getText()]:k%3})).code);
      return t.int(name+(node===x?'X':'Y'),choices.slice(0,5).reduceRight((rest,item,i)=>ite(eq(face,i),item,rest),choices[5]));
    };
    const left=byFace(x),bottom=byFace(y);
    return {mip,face,s,left,bottom,right:plus(left,s),top:plus(bottom,s)};
  }
  const a=rect('a'),b=rect('b');
  const equal=eq(a.mip,b.mip),ascending=lt(a.mip,b.mip);
  t.assume(implies(equal,eq(a.s,b.s)),implies(and(ascending,lt(4,b.mip)),le(times(2,a.s),b.s)));
  const horizontal=or(le(a.right,b.left),le(b.right,a.left));
  const vertical=or(le(a.top,b.bottom),le(b.top,a.bottom));
  t.prove('All pixel rectangles have positive area and fit the atlas regardless of face orientation',
    and(le(0,a.left),lt(a.left,a.right),le(a.right,width),le(0,a.bottom),lt(a.bottom,a.top),le(a.top,height)));
  t.prove('Faces at the same level are pairwise disjoint, allowing only a shared edge',
    implies(and(equal,ne(a.face,b.face)),or(horizontal,vertical)));
  t.prove('The seven small levels occupy separate 48-pixel columns for every pair of faces',
    implies(and(ascending,le(b.mip,4)),horizontal));
  t.prove('Larger mips use different vertical strips, including the transition from 16 to 32',
    implies(and(ascending,lt(4,b.mip)),vertical));
  const current=t.int('index');
  t.assume(between(current,first,28));
  t.prove('The exponent stays fixed through four then increases by one per level',
    and(eq(lower(size.right,env({mip:current})).code,ite(le(current,4),4,current)),
      eq(minus(lower(size.right,env({mip:plus(current,1)})).code,lower(size.right,env({mip:current})).code),
        ite(lt(current,4),0,1))));
  return t;
}
function oneMod(n){
  const nodes=all(n,x=>ts.isBinaryExpression(x)&&x.operatorToken.getText()==='%');
  assert.equal(nodes.length,1);return nodes[0];
}
export function atlasCoordinates(source){
  const m=exe(source),positions=call(m,'position.push'),ray=call(m,'ray');
  const t=new Theory('cube-coordinates','Vertex positions, seam padding and the five texture roughness samples','QF_NRA');
  const s=t.real('edge'),w=t.real('atlasWidth'),h=t.real('atlasHeight'),x=t.real('x'),y=t.real('y');
  const a=t.real('u'),b=t.real('v');
  const corner=k=>or(eq(k,u),eq(k,neg(u)));
  t.assume(le('16.0',s),between(x,z,sub(w,s)),between(y,z,sub(h,s)),corner(a),corner(b));
  const vars=reals({size:s,width:w,height:h,x,y,u:a,v:b});
  const ratio=expr=>{
    assert.equal(expr.operatorToken.getText(),'/');
    return [formula(expr.left,vars),formula(expr.right,vars)];
  };
  const coordinates=positions.arguments.slice(0,2).map((c,i)=>{
    assert.equal(c.operatorToken.getText(),'-');
    const [n,d]=ratio(c.left),shift=formula(c.right,vars),base=i?y:x,dir=i?b:a;
    return and(eq(d,i?h:w),lt(z,d),eq(shift,u),between(n,z,mul(two,d)),
      eq(n,mul(two,ite(eq(dir,u),add(base,s),base))));
  });
  t.prove('All four corners project to the requested boundaries within the normalized square at zero depth',
    and(...coordinates,eq(formula(positions.arguments[2],{}),z)));
  const seam=ray.arguments.slice(1).map((expr,i)=>{
    const [n,d]=ratio(expr),sign=i?b:a;
    return and(eq(n,mul(s,sign)),eq(d,sub(s,two)),lt(z,d),lt(d,abs(n)),le(mul('7.0',abs(n)),mul('8.0',d)));
  });
  t.prove('Each direction extends past the nominal seam by a bounded fraction and preserves the corner signs',and(...seam));
  const r=t.real('roughness'),mip=t.real('mip'),largest=t.real('largest');
  t.assume(between(r,z,u),between(largest,'4.0','29.0'),between(mip,'(- 2.0)',largest));
  const level=formula(v(m,'level'),reals({mip,largest,r}));
  t.prove('A roughness in the unit interval selects a level from zero to four and the largest face uses zero',
    and(between(level,z,'4.0'),eq(level,ite(eq(mip,largest),z,mul(r,'4.0')))));
  const table=v(source.tree(cubeFile),'roughness').elements.map(x=>formula(x,{}));
  assert.equal(table.length,7);
  const denominator=formula(v(m,'r').right.right,{});
  const factor=t.real('exponential');t.assume(between(factor,z,u));
  t.prove('The seven listed roughness values are ordered and each high-mip factor in [0,1] stays in range',
    and(...table.map(x=>between(x,z,u)),...table.slice(1).map((x,k)=>lt(x,table[k])),
      le(u,denominator),between(div(factor,denominator),z,u)));
  return t;
}
export function cubeLayout(source){
  const f=atlasFlow(source);
  f.facts=cubeReplay(source,cubeFile);
  return [f,atlasTiles(source),atlasCoordinates(source),faceRays(source)];
}
