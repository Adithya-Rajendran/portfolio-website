// Bounded cross-check of the actual program cache against an independent ordered list of indivisible groups.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fragment, ts } from './source.mjs';

const keys=['A','B','C'];
const decode=mask=>keys.filter((_,i)=>(mask>>i)&1);
const assignments=(n,base)=>Array.from({length:base**n},(_,i)=>Array.from({length:n},(_,k)=>Math.floor(i/base**k)%base));
function* states(){
  for(const xs of assignments(3,4)){
    const count=Math.max(...xs);
    if(new Set(xs.filter(x=>x)).size!==count)continue;
    for(const ages of assignments(count,count||1)){
      if(ages.length&&new Set(ages).size!==Math.max(...ages)+1)continue;
      const ordered=Array.from({length:count},(_,i)=>({keys:keys.filter((_,j)=>xs[j]===i+1),age:ages[i]+1}));
      for(let cap=xs.filter(x=>x).length;cap<=3;cap++)yield {ordered,cap};
    }
  }
}
function runtime(){
  const properties=new WeakMap(),owner={properties};
  const disposed=new Map(),order=[];
  function material(keys,shader=true){
    const texture=new THREE.Texture(),uniforms={color:{value:texture},scalar:{value:3}};
    const m=shader?new THREE.ShaderMaterial({uniforms}):new THREE.MeshBasicMaterial({map:texture});
    m.userData={prior:true};
    for(const hook of ['onBeforeCompile','customProgramCacheKey','onBeforeRender','onBuild'])m[hook]=()=>{};
    const programs=new Map(keys.map(k=>[k,{}]));programs.set(17,{});programs.set(null,{});
    properties.set(m,{programs,uniforms,envMap:texture,environment:texture,fog:{}});
    disposed.set(m,0);m.addEventListener('dispose',()=>{disposed.set(m,disposed.get(m)+1);order.push(m);});
    return m;
  }
  function stripped(m){
    const x=properties.get(m);
    assert.deepEqual(Object.keys(m.userData),['retired']);assert.equal(m.userData.retired,true);
    for(const hook of ['onBeforeCompile','customProgramCacheKey','onBeforeRender','onBuild'])assert(!Object.hasOwn(m,hook));
    for(const key of ['environment','fog','envMap'])assert.equal(x[key],null);
    if('uniforms' in m){assert.equal(x.uniforms,m.uniforms);assert.equal(Object.keys(m.uniforms).length,0);}
    else{assert.equal(m.map,null);assert.equal(x.uniforms.color.value,null);assert.equal(x.uniforms.scalar.value,3);}
  }
  return {owner,disposed,order,material,stripped};
}
function keyCount(groups){return groups.reduce((n,g)=>n+g.keys.length,0);}
function check(lib,model,order,released){
  assert.equal(lib.size,keyCount(model));assert(lib.size<=lib.cap);
  assert.equal(lib.held.size,model.length);
  const held=[...lib.held];let i=0;
  for(const group of model){
    assert.equal(held[i++],group.m);assert(lib.holds(group.m));
    for(const key of group.keys){
      const record=lib.byKey.get(key);
      assert.equal(record.material,group.m);assert.equal(record.used,group.age);
      assert.deepEqual([...record.keys],group.keys);
    }
  }
  assert.equal(order.length,released.length);
  for(const [i,m] of order.entries()){assert.equal(m,released[i]);assert(!lib.holds(m));}
}
export function programReplay(source,file){
  const nodes=source.tree(file).statements.filter(n=>!ts.isImportDeclaration(n));
  const {ProgramLibrary,programsOf,PROGRAM_CAP}=fragment(nodes,['ProgramLibrary','programsOf','PROGRAM_CAP'],{THREE,WeakMap,Map,Set});
  assert.equal(PROGRAM_CAP,192);
  const r=runtime();
  assert.equal(programsOf(r.owner),programsOf(r.owner));
  assert.equal(programsOf(r.owner).cap,192);
  assert.notEqual(programsOf(r.owner),programsOf(runtime().owner));
  let configurations=0,transitions=0,drops=0,adoptions=0,heldCalls=0,strictFailures=0;
  for(const {ordered,cap} of states()){
    configurations++;
    for(const mask of Array.from({length:8},(_,i)=>i))for(const event of ['retire','adopt']){
      const {owner,material,order,disposed,stripped}=runtime(),lib=new ProgramLibrary(owner,cap);
      const model=ordered.map(({keys,age})=>({keys,age,m:material(keys)})),released=[];
      for(const g of model){
        const record={material:g.m,keys:g.keys,used:g.age};
        lib.held.add(g.m);
        for(const k of g.keys)lib.byKey.set(k,record);
        lib.clock=Math.max(lib.clock,g.age);
      }
      const tick=lib.clock+1,requested=decode(mask),next=material(requested,!!(mask&1));
      if(model.length){lib.retire(model[0].m);heldCalls++;assert.equal(lib.clock,tick-1);check(lib,model,order,[]);}
      for(const group of model)if(group.keys.some(k=>requested.includes(k)))group.age=tick;
      const added=requested.filter(k=>!model.some(g=>g.keys.includes(k)));
      if(event==='retire'){
        lib.retire(next);
        if(added.length){model.push({keys:added,age:tick,m:next});stripped(next);}
        else released.push(next);
        while(keyCount(model)>cap){
          const low=Math.min(...model.map(g=>g.age));
          const removed=model.splice(model.findIndex(g=>g.age===low),1)[0];
          released.push(removed.m);drops++;
        }
      }else{
        const scene=new THREE.Scene(),child=new THREE.Object3D();
        child.material=[null,next,next,{},7];scene.add(child);
        lib.adopt(scene,true);adoptions++;
        if(model.length){
          child.material=model.at(-1).m;
          assert.throws(()=>lib.adopt(scene,true),/retired material/);strictFailures++;
        }
      }
      assert.equal(lib.clock,tick+Number(event==='adopt'&&model.length>0));
      check(lib,model,order,released);transitions++;
      lib.dispose();lib.dispose();
      check(lib,[],order,[...released,...model.map(g=>g.m)]);
      for(const [m,n] of disposed)assert.equal(n,m===next&&event==='adopt'?0:1);
    }
  }
  const pmremKeys=['_blurMaterial','_ggxMaterial','_cubemapMaterial','_equirectMaterial'];
  let generators=0;
  for(const positions of assignments(4,3)){
    const {owner,material,disposed}=runtime(),lib=new ProgramLibrary(owner);
    const a=material(['A']),b=material(['B']);
    const pmrem={dispose(){this.called=(this.called??0)+1;}};
    positions.forEach((v,i)=>{pmrem[pmremKeys[i]]=[null,a,b][v];});
    lib.retirePmrem(pmrem);assert.equal(pmrem.called,1);
    for(const key of pmremKeys)assert.equal(pmrem[key],null);
    assert.equal(lib.holds(a),positions.includes(1));assert.equal(lib.holds(b),positions.includes(2));
    lib.dispose();
    assert.equal(disposed.get(a),Number(positions.includes(1)));assert.equal(disposed.get(b),Number(positions.includes(2)));
    generators++;
  }
  const dense=runtime(),lib=programsOf(dense.owner);
  const holders=Array.from({length:193},(_,i)=>dense.material(['p'+i]));
  for(const mat of holders)lib.retire(mat);
  assert.equal(lib.size,192);assert.equal(dense.order.length,1);assert.equal(dense.order[0],holders[0]);
  lib.dispose();assert.equal(dense.order.length,193);
  return {configurations,transitions,drops,adoptions,strictFailures,heldCalls,generators,cap:PROGRAM_CAP};
}
