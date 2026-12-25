// Native Three.js objects with controlled shader compilation, browser loading and cleanup observations.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MessageChannel } from 'node:worker_threads';
import { local, fn, fragment } from './source.mjs';
import { contentFile, roomNames } from '../proofs/routes.mjs';

export async function shaderReplay(source){
  const tree=source.tree('src/engine/room/warm.ts');
  const decl=k=>local(tree,k).parent.parent;
  const {nextTask,shaderCopy,compileTo,standIn}=fragment([decl('nextTask'),fn(tree,'shaderCopy'),fn(tree,'compileTo'),decl('standIn')],
    ['nextTask','shaderCopy','compileTo','standIn'],{THREE,MessageChannel});
  await nextTask();
  const shader=new THREE.ShaderMaterial({uniforms:{sky:{value:2}}}),uniforms=shader.uniforms;
  const defines={PROBE:1};
  const duplicate=shaderCopy(shader,defines);
  assert(shader.uniforms===uniforms&&duplicate!==shader&&duplicate.uniforms===uniforms&&duplicate.defines===defines);
  duplicate.dispose();shader.dispose();
  const failure={uniforms,clone(){throw new Error('clone');}};
  assert.throws(()=>shaderCopy(failure,{}),/clone/);assert(failure.uniforms===uniforms);
  const old={},temp={},trace=[];
  let target=old,clock=0;
  const renderer={getRenderTarget:()=>target,setRenderTarget(t){target=t;trace.push(t);},info:{programs:[]},
    properties:{get:()=>({})},compile(){return [];}};
  assert.deepEqual(compileTo(renderer,{},null,temp),[]);assert.equal(target,old);
  renderer.compile=()=>{throw new Error('compile');};
  assert.throws(()=>compileTo(renderer,{},null,temp),/compile/);assert.equal(target,old);
  assert.deepEqual(trace,[temp,old,temp,old]);
  let disposed=0;
  const buffer=new THREE.WebGLRenderTarget(7,9);
  buffer.addEventListener('dispose',()=>disposed++);
  const sample=standIn(buffer);
  assert.equal(sample.mapping,buffer.texture.mapping);assert.equal(sample.image.width,7);assert.equal(sample.image.height,9);
  assert.equal(disposed,1);sample.dispose();
  const retired=[],keep={retire:m=>retired.push(m)};
  const {warmQuads,linked}=fragment(['compileTo','linked','warmQuads'].map(k=>fn(tree,k)),['warmQuads','linked'],
    {THREE,performance:{now:()=>++clock},programsOf:()=>keep,nextTask:async()=>{clock++;}});
  let polls=0;
  renderer.properties.get=()=>({currentProgram:{isReady:()=>++polls===3}});
  await linked(renderer,[1],()=>true);assert.equal(polls,3);renderer.properties.get=()=>({});
  for(const fail of ['none','step','compile']){
    const materials=Array.from({length:4},()=>new THREE.ShaderMaterial());
    retired.length=0;
    let steps=0,calls=0,released=0;
    renderer.compile=q=>{
      if(!calls++)q.geometry.addEventListener('dispose',()=>released++);
      assert(q.frustumCulled===false&&target===temp);
      if(fail==='compile'&&calls===2)throw new Error('compile');
      return [q.material];
    };
    const pending=warmQuads(renderer,materials,temp,()=>true,async()=>{if(++steps===2&&fail==='step')throw new Error('step');});
    if(fail==='none')await pending;
    else await assert.rejects(pending,new RegExp(fail));
    assert.equal(target,old);assert.equal(released,1);assert.equal(retired.length,materials.length);
    for(const [i,m] of materials.entries()){assert(retired[i]===m);m.dispose();}
  }
  const content=JSON.parse(source.read(contentFile));
  const results=[];
  for(const [room,fail] of [...roomNames.map(id=>[id,'none']),['writing','conversion'],['writing','post'],['writing','build'],['writing','step']]){
    const raw=source.read('assets-src/'+room+'/scene.json'),info=JSON.parse(raw);
    const counters={cube:0,released:0,retired:0,scene:0,screens:0,step:0,build:0,env:0,after:0};
    const resources=[];
    class Cube extends THREE.WebGLCubeRenderTarget{
      constructor(...args){super(...args);counters.cube++;resources.push(this);this.addEventListener('dispose',()=>counters.released++);}
    }
    const noop=()=>{};
    const programs={retire:noop,retirePmrem(){counters.retired++;}};
    const generator=class{
      fromCubemap(){
        if(fail==='conversion')throw new Error('conversion');
        return new THREE.WebGLRenderTarget(1,1);
      }
    };
    const r={...renderer,compile(){
      counters.build++;
      if(fail==='build')throw new Error('build');
      return [];
    }};
    const drone=info.drone?{root:new THREE.Group(),setEnv(){counters.env++;}}:null;
    const {warmRoom}=fragment([decl('blank'),decl('standIn'),fn(tree,'linked'),fn(tree,'compileTo'),fn(tree,'warmRoom')],['warmRoom'],{
      THREE:{...THREE,WebGLCubeRenderTarget:Cube,PMREMGenerator:generator},SKIP:new Set(),num:(_,v)=>v,
      B:([x,y,z])=>new THREE.Vector3(x,z,-y),isRoomWords:()=>true,programsOf:()=>programs,performance:{now:()=>++clock},
      fetch:async()=>({text:async()=>raw}),roomDetail:()=>({url:'head',shadowSize:256}),readHead:async()=>({json:{},bytes:117}),
      GLTFLoader:class{async parseAsync(){return {scene:new THREE.Scene()};}},skeleton:x=>x,createLook:()=>({}),glassMat:noop,
      roomVolumes:()=>({volumes:[]}),coverPainter:async()=>()=>({dispose(){counters.screens++;}}),buildSky:noop,
      dressModel(_id,_k,_model,scene){scene.add(new THREE.Mesh());},addThings:async()=>({drone}),
      dispose(scene){counters.scene++;scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});},
    });
    const signal=new AbortController().signal;
    const task=warmRoom(room,content.rooms[room],{renderer:r,camera:new THREE.PerspectiveCamera(),mirror:{rt:temp},signal,
      maxAniso:4,may:()=>true,step:async()=>{if(++counters.step===4&&fail==='step')throw new Error('step');},
      after:async()=>{counters.after++;if(fail==='post')throw new Error('post');}});
    if(fail==='none'){
      const result=await task;
      assert.equal(result.id,room);assert.equal(result.bytes,raw.length+117);
      assert.equal(counters.env,Number(!!info.drone));assert.equal(counters.after,1);
    }else await assert.rejects(task,new RegExp(fail));
    assert.equal(counters.scene,1);assert.equal(target,old);
    const missing=Number(fail==='conversion');
    assert.equal(counters.cube-counters.released,missing);
    assert.equal(counters.cube-counters.retired,missing);
    results.push({room,fail,...counters});
    if(missing)for(const resource of resources)resource.dispose();
  }
  return {trials:results.length,results,polls,conversion:results.find(r=>r.fail==='conversion')};
}
