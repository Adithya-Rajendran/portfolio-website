// Compare the data given to Three.js with an independent image for every permutation of 1–4 layers.
import assert from 'node:assert/strict';
import { textureSandbox,image } from './texture-sandbox.mjs';

function* orders(rest,head=[]){
  if(!rest.length){yield head;return;}
  for(const x of rest)yield* orders(rest.filter(y=>y!==x),[...head,x]);
}

export async function arrayReplay(source){
  const {instance,renderer,logs,released}=textureSandbox(source);
  const init=renderer.initTexture;
  const stats={orders:0,layers:0,levels:0,duplicates:0,direct:0,canceled:0};
  for(const rgba of [false,true])for(const count of [1,2,3,4]){
    const ids=Array.from({length:count},(_,i)=>i);
    for(const order of orders(ids)){
      const r=instance(),loaded=new Map();
      const layer={name:'atlas_s',n:count,whole:false,have:new Set(),failed:new Set()};
      const e={layer,u:{value:null},aniso:12,panorama:true};
      const observed=[];
      for(const k of order){
        const picture=image(3,rgba,10+k*7);
        loaded.set(k,picture.mipmaps.map(m=>m.data));
        renderer.initTexture=t=>{
          assert.equal(t,e.u.value);assert.equal(t.image.depth,count);assert.equal(t.anisotropy,8);
          assert.equal(t.source.dataReady,true);assert.equal(t.mipmaps.length,3);
          if(!rgba)assert.deepEqual([...t.layerUpdates],[k]);
          for(const [i,m] of t.mipmaps.entries()){
            if(!rgba)assert.equal(m.data.subarray(0),loaded.get(k)[i]);
            else{
              const size=loaded.get(k)[i].length;
              const reference=ids.flatMap(j=>Array.from(loaded.get(j)?.[i]??new Uint8Array(size)));
              assert.deepEqual(Array.from(m.data),reference);
            }
            stats.levels++;
          }
          init(t);observed.push(k);
        };
        r.putLayer(e,k,picture);
        assert.equal(layer.whole,rgba);assert.equal(e.u.value.source.dataReady,false);
        assert(e.u.value.mipmaps.every(m=>m.data===null));assert.equal(e.u.value.layerUpdates.size,0);
        assert.deepEqual([...layer.have],order.slice(0,observed.length));
        if(rgba)assert.equal(!!layer.parts,observed.length<count);
        r.putLayer(e,k,picture);
        assert.equal(observed.length,loaded.size);
        stats.layers++;stats.duplicates++;
      }
      assert.equal(layer.parts,null);assert.equal(r.uploads,count);assert.deepEqual(observed,order);stats.orders++;
    }
  }
  renderer.initTexture=init;
  for(const array of [false,true])for(const state of ['immediate','missing','first','closed','dead','staged','rejected']){
    const r=instance(),t=image(),layer={name:'test_s',n:3,have:new Set(),failed:new Set(),whole:false};
    const e={u:{value:null},aniso:3,panorama:false,...(array?{layer}:{})};
    r.streaming=state!=='immediate';r.staged.budget=64;
    if(state==='closed')r.dispose();if(state==='dead')e.dead=true;
    if(state==='missing')r.handle=()=>null;
    const place=()=>array?r.placeLayer(e,0,t):r.place(e,t);
    const record=logs.initialized.length;
    if(state==='missing'&&!array){
      await assert.rejects(place(),/no storage/);assert.equal(released.get(t),1);assert.equal(r.uploads,0);
    }else if(['first','staged','rejected'].includes(state)){
      const task=place();assert.equal(r.staged.size,1);
      if(array){await place();assert.equal(r.staged.size,1);stats.duplicates++;}
      if(state==='staged')r.dispose();
      if(state==='rejected')e.dead=true;
      while(r.staged.size)r.staged.pump();
      await task;
      assert.equal(r.uploads,Number(state==='first'));
      assert.equal(r.staging.size,0);
      if(!array&&state!=='first')assert.equal(released.get(t),1);
      if(state!=='first')stats.canceled++;
    }else{
      await place();
      if(['dead','closed'].includes(state)){
        assert.equal(logs.initialized.length,record);assert.equal(r.uploads,0);
      }else assert.equal(r.uploads,1);
    }
    assert.equal(r.staged.size,0);stats.direct++;
  }
  return stats;
}
