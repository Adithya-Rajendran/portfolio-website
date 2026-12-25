// In-flight split requests and cache sampler changes in the original RoomTextures.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { textureSandbox, image, waitJobs } from './texture-sandbox.mjs';

export async function requestReplay(source){
  let cases=0,stale=0,joins=0,forgotten=0,failures=0,late;
  const kit=textureSandbox(source);
  for(const save of [false,true])for(const mode of ['live','left','forgotten'])for(const reject of [false,true]){
    kit.state.save=save;
    let resolve,fail;
    const r=kit.instance({tex_split:{cut:{a:true},drop:1}},
      {parse(_,ok,no){resolve=ok;fail=no;}});
    const head=new Uint8Array([23,17,8,9,4,7,1,0]).buffer;
    r.fetchBytes=async name=>{assert.equal(name,'a.head');return head;};
    const u=r.request('a'),entry=r.cache.get('a');
    assert.equal(u,r.request('a'));
    await waitJobs();assert.equal(typeof resolve,'function');
    if(mode==='left')r.dispose();
    if(mode==='forgotten')r.forget(['a']);
    assert(!entry.head);assert(!r.later.length);
    const decoded=kit.track(image());
    if(reject)fail(new Error('decoder'));else resolve(decoded);
    await Promise.all(r.pending);
    assert.equal(r.pending.length,1);assert.equal(r.arrived,1);
    assert.equal(!!r.error,reject);
    assert.equal(u.value,!reject&&mode==='live'?decoded:null);
    assert.equal(kit.released.get(decoded),Number(!reject&&mode!=='live'));
    const queued=Number(!reject&&!save);
    assert.equal(r.later.length,queued);assert.equal(!!entry.head,!!queued);
    if(reject)failures++;
    if(queued&&mode==='left'){
      assert.equal(entry.head,head);assert.equal(r.later[0].entry,entry);
      late={queued:r.state().queued,bytes:head.byteLength,disposed:r.disposed,decodedReleases:kit.released.get(decoded)};
      stale++;
    }
    if(queued&&mode==='forgotten')forgotten++;
    cases++;
  }
  for(let a=0;a<=16;a++)for(let b=0;b<=16;b++){
    const first=Uint8Array.from({length:a},(_,i)=>i),tail=Uint8Array.from({length:b},(_,i)=>128+i);
    const r=kit.instance({},{parse(buf,ok){assert.deepEqual([...new Uint8Array(buf)],[...first,...tail]);ok(image());}});
    r.fetchBytes=async name=>{assert.equal(name,'a.tail');return tail.buffer;};
    const entry={head:first.buffer};
    await r.loadWhole(entry,'a');assert.equal(entry.head,null);
    await assert.rejects(r.loadWhole(entry,'a'),/head is gone/);
    joins++;
  }
  let samplers=0;
  for(const DEV of [false,true]){
    const api=textureSandbox(source,{DEV});
    for(const present of [false,true])for(const array of [true,false])for(const aniso of [1,4,8,9,12])for(const pano of [true,false]){
      const r=api.instance();
      const value=present?image():null,entry={u:{value},aniso:4,panorama:false,layer:array?{}:undefined};
      r.cache.set('x',entry);
      const diff=aniso!==4||pano;
      if(diff&&DEV)assert.throws(()=>r.bake('x',aniso,pano),/sampler mismatch/);
      else assert.equal(r.bake('x',aniso,pano),entry.u);
      assert.equal(r.uploads,Number(diff&&!DEV&&!array&&present));
      if(r.uploads){
        assert.equal(value.anisotropy,Math.min(aniso,8));
        assert.equal(value.wrapS,pano?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping);
      }
      assert(r.used.has('x'));assert.equal(r.pending.length,0);samplers++;
    }
  }
  assert.deepEqual([stale,forgotten],[1,1]);
  return {cases,failures,stale,forgotten,joins,samplers,late};
}
