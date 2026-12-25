// Native Three.js rooms, production graph traversal and shader material builders with external effects isolated.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ts, fragment, fn, local } from './source.mjs';

export function materialKit(source){
  const room=name=>source.tree('src/engine/room/'+name+'.ts');
  const core=source.tree('src/engine/kit/index.ts');
  const {B,V}=fragment(['V','B'].map(k=>local(core,k).parent.parent),['B','V'],{THREE});
  const nodes=['lamps','bands','materials'].flatMap(k=>room(k).statements.filter(n=>!ts.isImportDeclaration(n)));
  const graph=room('graph');
  nodes.push(local(graph,'str').parent.parent,fn(graph,'dressModel'));
  const text=()=>'',num=(_,d)=>d;
  const {createLook,dressModel,glassMat}=fragment(nodes,['createLook','dressModel','glassMat'],{
    THREE,B,V,Q:new Set(),SKIP:new Set(['chartreflection','cull']),num,
    VERT:'',DIST:'',DSCALE:'',GLOW:'',uMirror:{value:0},uPx:{value:1},tanHalf:a=>Math.tan(a*Math.PI/360),
    probePars:'',chartPars:'',chartParsLive:'',liveSpecPars:text,windowShadow:text,pointPair:text,
    mountArm:()=>null,mountSensor:()=>null
  });
  const mirror={rt:new THREE.WebGLRenderTarget(16,16),vp:new THREE.Matrix4(),size:16,minLod:{value:0},pxPerRad:{value:1}};
  return {B,V,mirror,createLook,dressModel,glassMat};
}
export async function readModel(source,name){
  const file=source.model('assets-src/'+name+'/room.glb');
  const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
  return scene;
}
export function dress(kit,info,tex,live,model,screens={materials:[]}){
  const scene=new THREE.Scene(),floors=[],hidden=[];
  const sun=kit.B(info.sun||[0,1,.2]).normalize();
  const look=kit.createLook(info,tex,kit.mirror,live,sun),glass=kit.glassMat(look);
  const result=kit.dressModel(info.room,look,model,scene,screens,glass,floors,hidden);
  scene.updateMatrixWorld(true);
  assert.equal(model.parent,scene);
  return {look,glass,scene,floors,hidden,...result};
}
