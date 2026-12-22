// Actual refinement, cancellation and upload callbacks across both storage layouts.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { textureSandbox, image, waitJobs } from './texture-sandbox.mjs';

export async function refinementReplay(source){
  const a=textureSandbox(source),{renderer,gl,logs,track,released}=a;
  const original=renderer.initTexture,stats={runs:0,commits:0,drops:0,closed:0,failures:0,pumps:0,shapes:0,worker:0};
  const write2=gl.compressedTexSubImage2D,write3=gl.compressedTexSubImage3D;
  for(const layers of [0,1,2,3,10])for(const path of ['direct','rgba','staged']){
    stats.shapes++;
    const count=layers||1,paced=path==='staged';
    const cases=['normal','init','stale','closed','read','parse'];
    if(paced)cases.push('fault','cancel','obsolete');
    for(const scenario of cases)for(const slot of scenario==='normal'||scenario==='init'?[0]:new Set([0,count-1])){
      logs.warnings.length=0;logs.initialized.length=0;logs.writes.length=0;released.clear();
      const r=a.instance(),old=track(image(1)),entry={u:{value:old},aniso:4,panorama:true,split:true,full:false};
      if(layers)entry.layer={name:'glass_s',n:layers,have:new Set(Array.from({length:layers},(_,i)=>i)),failed:new Set(),whole:false};
      r.streaming=true;r.running=1;r.next=()=>{};r.staged.budget=paced?32:Infinity;
      const detail=1,stream=entry.stream={busy:true,at:0,sources:[]};
      r.cache.set('glass',entry);
      let reads=0,decodes=0;
      for(let i=0;i<count;i++)stream.sources.push({name:'glass'+i,max:1,async read(d){
        assert.equal(d,detail);reads++;
        if(i===slot&&scenario==='read')throw new Error('read');
        if(i===slot&&scenario==='closed')r.dispose();
        return [i,0];
      }});
      r.loader.parse=(i,ok,no)=>{
        decodes++;
        if(i===slot&&scenario==='parse'){no(new Error('parse'));return;}
        if(i===slot&&scenario==='stale')entry.dead=true;
        const texture=track(image(2,path==='rgba',2*i+1));
        ok(texture);
      };
      renderer.initTexture=t=>{
        track(t);
        if(scenario==='init')throw new Error('init');
        original(t);
      };
      gl.compressedTexSubImage2D=(...args)=>{if(scenario==='fault')throw new Error('write');write2(...args);};
      gl.compressedTexSubImage3D=(...args)=>{if(scenario==='fault'&&args[4]===slot)throw new Error('write');write3(...args);};
      let done=false,error;
      r.refine({entry,stream,detail}).then(()=>done=true,e=>{done=true;error=e;});
      for(let k=0;k<160&&!done;k++){
        await waitJobs();
        if(done)break;
        assert(r.staged.size,'Hung worker '+scenario);
        if(scenario==='cancel'&&reads>slot&&!r.disposed)r.dispose();
        else{
          if(scenario==='obsolete'&&reads>slot)entry.dead=true;
          r.staged.pump();stats.pumps++;
        }
      }
      assert(done);assert.equal(error,undefined);
      assert.equal(r.staging.size,0);assert.equal(r.staged.waitingBytes,0);assert.equal(r.staged.size,0);
      assert.equal(r.awaitingUpload,0);
      const committed=scenario==='normal',failing=['init','fault','read','parse'].includes(scenario);
      const label=[layers,path,scenario,slot].join('/');
      assert.equal(stream.at,committed?detail:0,label);assert.equal(entry.full,committed,label);
      assert.equal(stream.failed,failing?detail:undefined,label);
      assert.equal(logs.warnings.length,Number(failing),label);
      assert.equal(entry.u.value===old,!committed,label);
      assert.equal(released.get(old),Number(committed),label);
      assert.equal(r.disposed,['cancel','closed'].includes(scenario),label);
      if(committed){
        assert.equal(reads,count);assert.equal(decodes,count);
        assert.equal(r.uploads,count);assert.equal(released.get(entry.u.value),0);
        assert.equal(entry.u.value instanceof THREE.CompressedArrayTexture,!!layers);
        if(layers)assert.equal(entry.layer.whole,path==='rgba');
        if(paced)assert.equal(logs.writes.length,count*3);
        stats.commits++;
      }
      for(const [obj,times] of released){
        assert(times<=1,label);
        if(obj!==old&&obj!==entry.u.value&&(obj instanceof THREE.CompressedArrayTexture||logs.initialized.includes(obj))){
          assert.equal(times,1,label);stats.drops++;
        }
      }
      stats.runs++;if(failing)stats.failures++;if(r.disposed)stats.closed++;
    }
  }
  renderer.initTexture=original;gl.compressedTexSubImage2D=write2;gl.compressedTexSubImage3D=write3;
  for(const layers of [0,1,2,3])for(const mode of ['live','reject','closed','discard']){
    for(const k of Array.from({length:layers||1},(_,i)=>i)){
      const r=a.instance(),old=track(image(1)),head=new ArrayBuffer(2);
      const entry={u:{value:old},head,aniso:1,panorama:false,full:false};
      const job=layers?{entry,k}:{entry,tail:'test'};
      if(layers)entry.layer={name:'glass_s',n:layers,have:new Set(Array.from({length:k},(_,i)=>i)),failed:new Set(),parts:[]};
      logs.warnings.length=0;
      const load=async()=>{
        if(mode==='closed')r.dispose();
        if(mode==='discard')entry.dead=true;
        if(mode==='reject'||mode==='closed')throw Error('offline');
        return track(image());
      };
      r.loadLayer=load;r.loadWhole=load;
      await r.work(job);
      assert.equal(logs.warnings.length,Number(mode==='reject'));
      assert.equal(r.uploads,Number(mode==='live'));
      if(!layers){
        assert.equal(entry.full,mode==='live');
        assert.equal(entry.head,mode==='reject'?null:head);
      }else{
        assert.equal(entry.layer.have.has(k),mode==='live');
        assert.equal(entry.layer.failed.has(k),mode==='reject');
        assert.equal(entry.layer.parts===null,(mode==='live'||mode==='reject')&&k+1===layers);
      }
      stats.worker++;
    }
  }
  return stats;
}
