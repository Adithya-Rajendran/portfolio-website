// Check a separating plane for each raw triangle against an entire focused sight line, using exact dyadic coordinates.
import assert from 'node:assert/strict';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const bits=256n,unit=1n<<bits;
export const denominator=128;
const distance=unit/BigInt(denominator);
function scaled(x){
  assert(Number.isFinite(x));
  const n=BigInt(x*Number(unit));
  assert.equal(Number(n)/Number(unit),x,'Coordinate does not fit the exact dyadic grid');
  return n;
}
const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const abs=x=>x<0n?-x:x;
const minimum=list=>list.reduce((a,b)=>a<b?a:b);
const maximum=list=>list.reduce((a,b)=>a>b?a:b);
function exactSeparator(p,q,points,code){
  const [a,b,c]=points.map(v=>v.map(scaled));
  const e=delta(b,a),f=delta(c,a),g=delta(c,b),direction=delta(q,p),normal=cross(e,f);
  const axes=[normal,cross(direction,e),cross(direction,f),cross(direction,g),cross(normal,e),cross(normal,f),cross(normal,g),cross(direction,normal)];
  for(const [index,axis] of axes.entries()){
    const key=6+index*2;
    if(code!==undefined&&code!==key&&code!==key+1)continue;
    const segment=[dot(p,axis),dot(q,axis)],tri=[dot(a,axis),dot(b,axis),dot(c,axis)];
    const tolerance=distance*(abs(axis[0])+abs(axis[1])+abs(axis[2]));
    if(minimum(segment)-maximum(tri)>tolerance)return key;
    if(minimum(tri)-maximum(segment)>tolerance)return key+1;
  }
  throw Error('No verified separating plane for '+JSON.stringify(points));
}

export function lineCertificate(segment,draws,expected){
  const [p,q]=segment;
  assert.equal(p.length,3);assert.equal(q.length,3);
  const a=p.map(scaled),b=q.map(scaled);
  const lo=p.map((v,k)=>Math.min(v,q[k])-2/denominator);
  const hi=p.map((v,k)=>Math.max(v,q[k])+2/denominator);
  const limits=Array(6).fill(null),counts=Array(22).fill(0);
  const triangles=draws.reduce((n,d)=>n+d.indices.length/3,0);
  const codes=expected?inflateRawSync(Buffer.from(expected,'base64'),{maxOutputLength:triangles}):Buffer.alloc(triangles);
  assert.equal(codes.length,triangles);
  let i=0;
  for(const {indices,position} of draws){
    for(let j=0;j<indices.length;j+=3){
      const x=indices[j]*3,y=indices[j+1]*3,z=indices[j+2]*3;
      let code=expected?codes[i]:-1;
      if(code<0){
        for(let k=0;k<3;k++){
          if(Math.max(position[x+k],position[y+k],position[z+k])<lo[k]){code=2*k;break;}
          if(Math.min(position[x+k],position[y+k],position[z+k])>hi[k]){code=2*k+1;break;}
        }
      }
      if(code>=0&&code<6){
        const k=code>>1,choose=code&1?Math.min:Math.max;
        const extreme=choose(position[x+k],position[y+k],position[z+k]);
        limits[code]=limits[code]===null?extreme:choose(limits[code],extreme);
      }else{
        const points=[x,y,z].map(k=>[position[k],position[k+1],position[k+2]]);
        const found=exactSeparator(a,b,points,expected?code:undefined);
        if(expected)assert.equal(code,found,'Incorrect triangle separator');
        code=found;
      }
      codes[i++]=code;counts[code]++;
    }
  }
  assert.equal(i,triangles);
  for(const [code,bound] of limits.entries()){
    if(bound===null)continue;
    const k=code>>1;
    const gap=code&1?scaled(bound)-maximum([a[k],b[k]]):minimum([a[k],b[k]])-scaled(bound);
    assert(gap>distance,'Insufficient axis separation for sight line');
  }
  return {triangles,denominator,limits,counts,oblique:counts.slice(6).reduce((a,b)=>a+b,0),
    codes:expected??deflateRawSync(codes,{level:9}).toString('base64')};
}
