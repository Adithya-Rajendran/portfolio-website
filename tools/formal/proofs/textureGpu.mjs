// Storage availability, signed layer routing and view-relative bounds at the WebGL call sites.
import assert from 'node:assert/strict';
import { ts, all, method, local, call } from '../lib/source.mjs';
import { Theory, and, eq, op, not, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';

import { effectValue } from '../lib/control.mjs';
import { gpuReplay } from '../lib/gpu-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const max=4294967295;

const abi='Assumes normal platform calls with standard subarray semantics. Checks call arguments and dispatch only. The graphics driver and the meaning of compressed pixel data are outside this model.';
const result=n=>n.body.statements.at(-1).expression;
const numMap=o=>Object.fromEntries(Object.entries(o).map(([key,x])=>[key,num(x)]));
const eqArgs=(node,env,want)=>{
  assert.equal(node.arguments.length,want.length);
  return and(...node.arguments.map((n,i)=>eq(lower(n,env).code,want[i])));
};

export function gpuRows(source){
  const m=method(source.tree(textureFile),'rows');
  const [map,run]=arrows(m),t=new Theory('texture-rows','Band byte intervals and the two compressed WebGL upload calls');
  const offset=t.int('viewOffset'),size=t.int('viewLength'),buffer=t.int('bufferLength');
  const from=t.int('from'),to=t.int('to'),height=t.int('height'),y=t.int('y'),rows=t.int('rows');
  const level=t.int('level'),width=t.int('width'),target=t.int('target'),format=t.int('format');
  const ready=t.bool('webgl2'),z=t.int('layer');
  t.assume(between(buffer,0,max),between(offset,0,buffer),between(size,1,buffer),op('<=',plus(offset,size),buffer),
    between(from,0,op('-',size,1)),between(to,plus(from,1),size),between(height,1,max),
    between(y,0,op('-',height,1)),between(rows,1,op('-',height,y)),between(width,1,max),between(z,'(- 1)',max),between(level,0,31));
  const bytes=v(m,'bytes'),band=call(m,'bands'),part=v(map,'part'),count=effectValue(result(map),'bytes');
  const setup=guarded(t,source,m,'textures.rows',{},'view list','af181ba3e7245575f5d68b43246644b9d4ee0bf9858549e45a7ad22295e06a97',abi,{holes:[map,bytes]});
  const task=guarded(t,source,map,'textures.rows.step',{},'part step','9b5515084a14d24c30c8ab3d4fee7b0a5106ce3866f8fed07628523af948307d',abi,{holes:[run,...part.arguments,count]});
  const c2=call(run,'gl.compressedTexSubImage2D'),c3=call(run,'gl.compressedTexSubImage3D');
  const exec=guarded(t,source,run,'textures.rows.run',{"'compressedTexSubImage3D' in gl":flag(ready),z:num(z)},
    'bind two three','518f480b925e84e82d8078b78eb37b060b2769be7645f874e06dbcef8a6cf84a',abi,{holes:[...c2.arguments,...c3.arguments]});
  assert.equal(bytes.expression.getText(),'Uint8Array');assert.equal(bytes.arguments.length,3);
  assert.equal(bytes.arguments[0].getText(),'data.buffer');
  assert.equal(band.getText(),'bands(height, data.byteLength, this.staged.budget)');
  const env=numMap({'data.byteOffset':offset,'data.byteLength':size,from,to});
  const first=lower(bytes.arguments[1],env).code,total=lower(bytes.arguments[2],env).code;
  assert.equal(part.arguments.length,2);
  const [a,b]=part.arguments.map(n=>lower(n,env).code);
  const length=op('-',b,a);
  const charged=lower(count,{'part.byteLength':num(length)}).code;
  t.prove('A uniform caller band stays inside the original view and its backing buffer at any byte offset',
    and(occurred(setup,'view list'),occurred(task,'part step'),eq(first,offset),eq(total,size),
      eq(a,from),eq(b,to),eq(charged,op('-',to,from)),lt(0,charged),
      between(plus(first,a),offset,plus(offset,size)),between(plus(first,b),plus(first,a),buffer)));
  t.prove('Without WebGL 2 no bind or upload occurs. A negative layer selects 2D and zero is already an array layer',
    and(eq(exec.did('bind'),ready),eq(exec.did('two'),and(ready,eq(z,'(- 1)'))),
      eq(exec.did('three'),and(ready,op('>=',z,0)))));
  const slice=t.int('sliceIdentity'),args=numMap({target,level,y,width,h:rows,z,part:slice,format});
  t.prove('Each sub-image preserves the target, mip, row offset, region, compression format and byte slice',
    and(eqArgs(c2,args,[target,level,0,y,width,rows,format,slice]),eqArgs(c3,args,[target,level,0,y,z,width,rows,1,format,slice]),
      op('<=',plus(y,rows),height)));
  return t;
}

export function gpuChecks(source){
  const tree=source.tree(textureFile);
  const t=new Theory('texture-storage','Format conversion and platform handle extraction');
  const block=t.bool('isBlock'),numeric=t.bool('numericFormat');
  const format=method(tree,'glFormat'),handle=method(tree,'handle');
  const k=guarded(t,source,format,'textures.glFormat',{'BLOCKS.has(format)':flag(block)},
    'format skip convert output','c7c69108e0929af540eb940d073a74ef6693d522a108367f5a1b55afc8d2d758',abi,{holes:[result(format)]});
  const out=result(format);
  assert.equal(out.whenTrue.getText(),'f');assert.equal(out.whenFalse.getText(),'null');
  const supplied=predicate(out.condition,{"typeof f === 'number'":flag(numeric)});
  t.prove('Only a supported block format reaches conversion and only a numeric conversion can be returned',
    and(eq(k.did('skip'),not(block)),occurred(k,'convert output',block),eq(and(k.did('output'),supplied),and(block,numeric))));
  const state=t.bool('objectType'),present=t.bool('nonnull'),texture=t.bool('textureInstance');
  const get=v(handle,'h'),test=result(handle);
  assert.equal(get.whenTrue.getText(),"Reflect.get(state, '__webglTexture')");
  assert.equal(get.whenFalse.getText(),'null');
  const env={"typeof state === 'object'":flag(state),'state !== null':flag(present)};
  const fetch=predicate(get.condition,env);
  const usable=predicate(test.condition,{'h instanceof WebGLTexture':flag(and(fetch,texture))});
  assert.equal(test.whenTrue.getText(),'h');assert.equal(test.whenFalse.getText(),'null');
  const h=guarded(t,source,handle,'textures.handle',{},'state read handle','3ed013d3f59db69a32abdfee2fb50256d784eb868cd99625c0d8416de413fd05',abi,{holes:[get,test]});
  t.prove('The internal property is read only from an object other than null and only an actual texture handle escapes',
    and(h.result.ret,eq(fetch,and(state,present)),eq(usable,and(state,present,texture))));
  return t;
}

export function textureGpu(source){
  const t=gpuRows(source);t.facts=gpuReplay(source);
  return [t,gpuChecks(source)];
}
