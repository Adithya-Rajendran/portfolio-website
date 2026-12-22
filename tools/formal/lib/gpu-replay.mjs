// Native typed-array views and Three.js format conversion with a recorded WebGL 2 interface.
import assert from 'node:assert/strict';
import { textureSandbox, image, tag } from './texture-sandbox.mjs';

export function gpuReplay(source){
  const kit=textureSandbox(source),r=kit.instance(),{gl,logs,renderer}=kit;
  const storage=image();
  assert.equal(r.glFormat(storage),tag);
  assert.equal(r.glFormat(image(1,true)),null);
  assert.equal(r.handle(storage),null);
  for(const state of [null,0,{},false,{__webglTexture:{}},'not a handle']){
    renderer.properties.set(storage,state);
    assert.equal(r.handle(storage),null);
  }
  renderer.properties.delete(storage);
  renderer.initTexture(storage);
  const tex=r.handle(storage);assert(tex);
  let bands=0,sets=0,mode=0;
  for(const streaming of [true,false])for(const budget of [0,1,16,Infinity,NaN]){
    r.streaming=streaming;r.staged.budget=budget;
    assert.equal(r.paced(),streaming&&Number.isFinite(budget));mode++;
  }
  for(const z of [-1,0,3])for(const offset of [0,1,32])for(const width of [1,7,16])for(const height of [1,4,5,8,19,32])for(const budget of [1,16,64,Infinity]){
    const size=Math.ceil(width/4)*16,bytes=Math.ceil(height/4)*size;
    const buffer=Uint8Array.from({length:offset+bytes+11},(_,i)=>(57*i+2)%251);
    const data=new Uint8Array(buffer.buffer,offset,bytes),target=z<0?0x0de1:0x8c1a;
    r.staged.budget=budget;logs.bindings.length=0;logs.writes.length=0;
    const steps=r.rows(target,tex,2,{width,height,data},tag,z);
    let copied=0,y=0;
    for(const [i,s] of steps.entries()){
      s.run();
      const args=logs.writes[i],part=args.at(-1);
      const rows=Math.min(height-y,4*s.bytes/size);
      assert.deepEqual(logs.bindings[i],[target,tex]);
      assert.deepEqual(args.slice(0,-1),[target,2,0,y,...(z<0?[]:[z]),width,rows,...(z<0?[]:[1]),tag]);
      assert.equal(part.buffer,buffer.buffer);assert.equal(part.byteOffset,offset+copied);
      assert.equal(part.byteLength,s.bytes);assert(s.bytes<=Math.max(size,budget));
      copied+=s.bytes;y+=rows;bands++;
    }
    assert.equal(copied,bytes);assert.equal(y,height);sets++;
  }
  const prior=logs.writes.length;
  delete gl.compressedTexSubImage3D;
  r.rows(0x0de1,tex,0,{width:4,height:4,data:new Uint8Array(16)},tag)[0].run();
  assert.equal(logs.writes.length,prior);
  return {mode,sets,bands};
}
