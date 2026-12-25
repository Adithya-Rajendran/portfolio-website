// Raw storage bounds, per-draw index validity and convex separation for entire focused sight lines.
import assert from 'node:assert/strict';
import { Theory, and, eq, op, implies, between } from '../lib/logic.mjs';
import { meshEvidence, byteTheory } from '../lib/mesh-certificate.mjs';
import { denominator } from '../lib/sightlines.mjs';
import { createHash } from 'node:crypto';
import { inhabited } from '../lib/inhabited.mjs';

const z='0.0',u='1.0',le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b);
const add=(...v)=>op('+',...v),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b);
export function separation(){
  const t=new Theory('sight-lines','Static line of sight to every focused door','QF_NRA');
  const p=t.real('lowerExcess'),q=t.real('excessDifference'),a=t.real('vertexA'),b=t.real('vertexB'),c=t.real('vertexC');
  const s=t.real('weightOfHigherEndpoint'),v=sub(u,s),x=t.real('weightA'),y=t.real('weightB'),w=t.real('weightC');
  const r=t.real('margin','0.0078125');
  assert.equal(denominator,128);
  t.assume(lt(z,p),le(z,q),le(a,z),le(b,z),le(c,z),between(s,z,u),
    between(x,z,u),between(y,z,u),between(w,z,u),eq(add(x,y,w),u));
  const segment=add(mul(v,add(r,p)),mul(s,add(r,p,q))),triangle=add(mul(x,a),mul(y,b),mul(w,c));
  t.prove('Every point of a triangle lies at or below the largest certified vertex projection',le(triangle,z));
  t.prove('Weighting the two projections equals their minimum plus the upper weight times the gap',
    eq(segment,add(r,p,mul(s,q))));
  t.prove('The whole camera-to-target segment has strictly positive excess over the margin',
    lt(r,segment));
  const shift=t.real('signedOffset');
  t.assume(between(shift,op('-',r),r));
  t.prove('Even an offset up to the certified margin leaves the sight line disjoint from that triangle',
    lt(triangle,add(segment,shift)));
  t.cover('An interior sight-line point and a proper barycentric interior point exist',and(eq(s,'0.5'),eq(x,'0.5'),eq(y,'0.25'),eq(w,'0.25')));
  return t;
}

export function projectionBound(){
  const t=new Theory('sight-clearance','Projection of an axis-bounded position error','QF_NRA');
  const n=t.real('normalMagnitude'),slack=t.real('distanceToBound'),d=t.real('delta'),r='0.0078125';
  t.assume(le(z,n),le(z,slack),between(d,op('-',r),r));
  t.prove('Either sign of a displacement within the radius has nonnegative distance to the upper bound',
    and(le(z,sub(r,d)),le(z,add(r,d))));
  t.prove('The shortfall below the weighted bound equals normal magnitude times distance to the bound',
    eq(sub(mul(n,r),mul(n,sub(r,slack))),mul(n,slack)));
  t.prove('For either sign a nonnegative normal magnitude preserves a nonnegative shortfall',
    le(z,mul(n,slack)));
  t.prove('A displacement at any nonnegative distance from the upper bound respects the weighted bound',
    le(mul(n,sub(r,slack)),mul(n,r)));
  t.prove('Changing the sign on the normal or the displacement gives the same signed contribution',
    and(eq(mul(op('-',n),d),mul(n,sub(r,add(r,d)))),eq(mul(n,d),mul(n,sub(r,sub(r,d))))));
  const coords=['x','y','z'].map(axis=>{
    const size=t.real('weight_'+axis),v=t.real('error_'+axis);
    t.assume(le(z,size),between(v,op('-',mul(size,r)),mul(size,r)));return {v,size};
  });
  t.assume(eq(add(...coords.map(c=>c.size)),u));
  t.prove('Three absolute normal weights summing to one preserve the same displacement bound in projection',
    between(add(...coords.map(c=>c.v)),op('-',r),r));
  return t;
}

export function meshIndices(meshes){
  const t=new Theory('mesh-indices','Triangle connectivity and vertex lookup');
  const counts=meshes.rooms.flatMap(m=>m.primitives.map(p=>({min:m.accessors[p.indices].min,max:m.accessors[p.indices].max,
    count:m.accessors[p.attributes.POSITION].count,refs:m.accessors[p.indices].count})));
  const vertices=t.int('vertices'),limit=t.int('highestIndex'),index=t.int('fetchedIndex'),tri=t.int('triangle');
  const n=t.int('triangles'),corner=t.int('corner');
  const gap=t.int('safetyGap',sub(vertices,limit));
  const gaps=counts.map(c=>c.count-c.max);
  const bounds=key=>[Math.min(...counts.map(c=>c[key])),Math.max(...counts.map(c=>c[key]))];
  t.assume(between(vertices,...bounds('count')),between(limit,...bounds('max')),between(gap,Math.min(...gaps),Math.max(...gaps)),
    between(index,bounds('min')[0],limit),between(corner,0,2),between(n,...bounds('refs').map(q=>q/3)),between(tri,0,sub(n,1)));
  const access=add(mul(3,tri),corner);
  t.prove('Every triangle corner is a valid index-buffer position, including the last corner of the last triangle',
    and(between(access,0,sub(mul(n,3),1)),implies(and(eq(tri,sub(n,1)),eq(corner,2)),eq(access,sub(mul(n,3),1)))));
  t.prove('Each fetched index selects a complete position, normal and any additional attached attributes',
    and(le(0,index),lt(index,vertices),lt(mul(4,index),mul(4,vertices))));
  t.cover('At least one primitive addresses the last vertex exactly',and(eq(gap,1),eq(index,limit)));
  t.facts={bounds:{vertices:bounds('count'),references:bounds('refs'),gap:[Math.min(...gaps),Math.max(...gaps)]}};
  return t;
}

export function meshes(source,doors){
  const mesh=meshEvidence(path=>source.model(path),doors);
  source.meshEvidence=mesh;
  return meshTheories(mesh);
}

function meshTheories(mesh){
  const t=byteTheory(mesh);
  const {rooms,...stats}=mesh;
  t.facts.stats=stats;
  t.facts.rooms=rooms.map(r=>({id:r.id,sha256:r.sha256,path:r.path,bytes:r.bytes,triangles:r.triangles,vertices:r.vertices,
    references:r.references,accessors:r.accessors.length,doors:r.lines.map(d=>({label:d.label,oblique:d.oblique}))}));
  return [t,meshIndices(mesh),separation(),projectionBound()];
}

export function validateMeshes(data,read,report){
  const doors=report.theories.find(t=>t.id==='door-poses').facts.doors;
  const fresh=meshEvidence(read,doors,data);
  assert.deepEqual(fresh,data,'Mesh certificate does not match the original GLB bytes');
  const rebuilt=meshTheories(fresh);
  inhabited(rebuilt,[]);
  for(const t of rebuilt){
    const expected=report.theories.find(e=>e.id===t.id);
    assert.equal(createHash('sha256').update(t.script()).digest('hex'),expected.sha256,'Mismatched geometric proof '+t.id);
    assert.deepEqual(t.facts,expected.facts);
  }
  return {triangles:fresh.triangles,sightLines:fresh.tests};
}
