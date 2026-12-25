// Geometric validation of rank aggregation, focus overrides and deferred sorting on native Three.js objects.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { textureSandbox } from './texture-sandbox.mjs';

export function rankReplay(source){
  const api=textureSandbox(source),geometry=new THREE.BoxGeometry(1,1,1);
  const info={close:[0,0,10],close_tgt:[0,0,0],cam:[100,0,10],tgt:[100,0,0]};
  const positions=[0,2,100,102,200];
  let scenes=0,views=0,checks=0,orders=0,shared=0;
  for(const a of positions)for(const b of positions)for(const instanced of [false,true])for(const streaming of [false,true]){
    const r=api.instance(info),scene=new THREE.Scene();
    function add(name){
      const e={u:{value:null},stream:streaming?{}:null};
      r.cache.set(name,e);return e;
    }
    const both=add('props'),left=add('props_f'),right=add('folio'),detail=add('folio_a'),ignored=add('side');
    function surface(x,entry,array){
      const shader=new THREE.ShaderMaterial({uniforms:{other:{value:null},common:both.u,map:entry.u,detail:detail.u}});
      const material=array?[shader,new THREE.ShaderMaterial({uniforms:{unused:ignored.u}})]:shader;
      const mesh=instanced?new THREE.InstancedMesh(geometry,material,1):new THREE.Mesh(geometry,material);
      if(instanced)mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(x,0,0));
      else mesh.position.set(x,0,0);
      scene.add(mesh);
    }
    surface(a,left,false);surface(b,right,true);scene.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial()));
    const input=[2.5,1.5,0,7,undefined,undefined,1.5];
    for(const [i,rank] of input.entries())r.later.push({entry:i===4?left:i===5?right:both,k:i,rank});
    r.streamRest(scene);scenes++;
    const view=x=>x<10?0:x<110?1:2;
    assert.equal(ignored.rank,undefined);assert.equal(left.rank,view(a));assert.equal(right.rank,view(b));
    assert.equal(both.rank,Math.min(view(a),view(b)));assert.equal(detail.rank,both.rank);
    if(view(a)!==view(b))shared++;
    assert.equal(r.surfaces.length,streaming?2:0);
    if(streaming)assert.deepEqual(Array.from(r.surfaces,x=>x.bounds.center.x),[a,b]);
    const score=input.map((d,i)=>d??(i===4?view(a):view(b)));
    const expected=score.map((_,i)=>i).sort((i,j)=>score[i]-score[j]||i-j);
    assert.deepEqual(Array.from(r.later,j=>j.k),expected);orders++;
    for(const at of [0,100,200,300])for(const exhibit of [undefined,'props','folio']){
      r.exhibit=exhibit;
      r.camera.position.set(at,0,10);r.camera.lookAt(at,0,0);r.camera.updateMatrixWorld();
      r.focusRanks();views++;
      const current=x=>!streaming?view(x):x===at?-2:Math.abs(x-at)<=2?-1:view(x);
      const min=Math.min(current(a),current(b));
      assert.equal(both.focus,exhibit==='props'?-4:min);assert.equal(detail.focus,exhibit==='folio'?-3:min);
      assert.equal(left.focus,exhibit==='props'?-3:current(a));assert.equal(right.focus,exhibit==='folio'?-4:current(b));
      assert.equal(ignored.focus,undefined);checks+=5;
    }
  }
  return {scenes,shared,views,checks,orders};
}
