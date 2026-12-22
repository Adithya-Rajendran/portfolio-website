// Exercise actual level blending and replacement with Three.js samplers and variable frame intervals.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { image, textureSandbox } from './texture-sandbox.mjs';

export function blendReplay(source){
  const kit=textureSandbox(source),{logs,state,renderer,released,track}=kit;
  const stats={transitions:0,interrupted:0,blends:0,frames:0,held:0};
  for(const array of [true,false])for(const old of [1,2,3,4])for(const next of [1,2,3,4]){
    for(const pending of new Set([0,(old-1)*.625]))for(const filter of [true,false])for(const bias of [true,false])for(const bound of [true,false]){
      const r=kit.instance();
      const texture=count=>{
        const t=image(count);
        if(!array)return track(t);
        return track(new THREE.CompressedArrayTexture(t.mipmaps,8,8,3,t.format,t.type));
      };
      const previous=texture(old),current=texture(next),u={value:previous},entry={u,...(array?{layer:{n:3}}:{})};
      if(bias)u.lodBias={value:pending};
      if(pending){r.blends.set(entry,{level:pending});stats.interrupted++;}
      current.minFilter=filter?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;
      if(bound)renderer.initTexture(current);
      logs.bindings.length=0;logs.lod.length=0;state.time=100;
      r.install(entry,current);
      const from=next-old+pending,blend=bound&&filter&&from>0;
      assert.equal(u.value,current);assert.equal(released.get(previous),1);assert.equal(released.get(current),0);
      assert.equal(r.blends.has(entry),blend);
      if(bias)assert.equal(u.lodBias.value,blend?from:0);
      assert.equal(logs.lod.length,Number(blend));stats.transitions++;
      if(!blend)continue;
      const target=array?0x8c1a:0x0de1;
      assert.deepEqual(logs.lod[0],[target,0x813a,from]);assert.equal(logs.bindings[0][1],r.handle(current));
      let elapsed=0,level=from,i=0;
      while(r.blends.size){
        assert(i<=60);
        const before=logs.lod.length,prev=level;
        const step=[0,1,16.7,50,150][i++%5];
        state.time+=step;r.advanceBlends();
        if(!step){
          assert.equal(logs.lod.length,before);stats.held++;continue;
        }
        elapsed+=Math.min(step,50);
        const s=Math.min(1,elapsed/(220+140*from));
        const expected=from*(1-3*s*s+2*s*s*s);
        assert.equal(logs.lod.length,before+1);
        level=logs.lod.at(-1)[2];
        assert(Math.abs(level-expected)<1e-12);assert(level<=prev&&level>=0);
        if(bias)assert.equal(u.lodBias.value,level);
        assert.equal(r.blends.has(entry),s<1);stats.frames++;
      }
      assert.equal(level,0);stats.blends++;
    }
  }
  return stats;
}
