// Observe reflection targets, scene state and callback cleanup using original Three.js geometry.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderKit } from './render-kit.mjs';
import { roomPlan } from './packed.mjs';
import { fragment, fn } from './source.mjs';

export function reflectionReplay(source,names){
  const api=renderKit(source),{state,renderer,freed,targets}=api;
  let prepared=0,released=0,unclaimed=0,successes=0;
  const cases=[];
  for(const name of names){
    const {info}=roomPlan(source,name);
    if(!info.drone&&!info.comms)continue;
    const target={setEnv(t){this.texture=t;}};
    assert(api.prepareProbe(info.probe,null,target));assert.equal(target.texture.image.height,512);
    prepared++;
    for(const mode of ['','bind','render']){
      state.fault=mode;
      let geom=0,mat=0;
      state.during=(mesh,camera,rt)=>{
        assert(mesh.isMesh&&camera.isCamera&&rt.isWebGLRenderTarget);
        mesh.geometry.addEventListener('dispose',()=>geom++);
        mesh.material.addEventListener('dispose',()=>mat++);
      };
      const create=()=>api.probeEnvironment(renderer,{},info.probe);
      let output;
      if(mode)assert.throws(create,/bind|draw/);
      else {output=create();successes++;}
      const [kind,atlas]=targets.at(-1);
      assert.equal(kind,'atlas');
      assert.equal(renderer.getRenderTarget(),state.original);
      assert.equal(freed.get(atlas),0);
      if(mode!=='bind'){assert.equal(geom,1);assert.equal(mat,1);released++;}
      if(mode)unclaimed++;
      else{assert.equal(output,atlas);output.dispose();assert.equal(freed.get(atlas),1);}
      cases.push({name,mode:mode||'success',returns:!!output,disposedByCaller:freed.get(atlas)});
    }
  }
  return {prepared,released,unclaimed,successes,cases};
}
export function chartReplay(source){
  const api=renderKit(source),{renderer,state,uPx,targets,freed}=api;
  const {info}=roomPlan(source,'experience');
  const scene=new THREE.Scene(),bg=new THREE.Color(0x111111),eye=api.camera;
  const plane=api.kit.B(info.map.c);
  let draws=0,dirty=0,restored=0,points=0;
  const viewport=[[4,4],[128,800],[8192,4],[1280,720],[1024,768],[1920,1080],[2500,2500],[720,1280]];
  for(const [x,y] of viewport)for(const fault of ['','bind','render']){
    const mirror={rt:new THREE.WebGLRenderTarget(4,4),size:new THREE.Vector2(x,y),pxPerRad:{value:401}};
    const chart=api.chartReflection(plane,info.map.r,mirror);
    const [,rt]=targets.at(-1);
    state.fault=fault;scene.background=bg;uPx.value=7;
    renderer.setRenderTarget(state.original);
    eye.position.set(1,3.5,4);eye.lookAt(0,1,0);eye.updateMatrixWorld();
    state.during=(node,cam,target)=>{
      assert.equal(node,scene);assert.equal(scene.background.getHex(),0);assert.equal(target,rt);
      assert.equal(cam.layers.mask,4);assert.equal(uPx.value,401*rt.height/y);
    };
    const pass=()=>api.basePass({scene,chart});
    if(fault){
      assert.throws(pass,/bind|draw/);
      assert.notEqual(scene.background,bg);assert.equal(scene.background.getHex(),0);
      assert.notEqual(uPx.value,7);assert.equal(uPx.value,401*rt.height/y);dirty++;
    }else{
      pass();assert.equal(scene.background,bg);assert.equal(uPx.value,7);restored++;
    }
    assert(rt.width>=4&&rt.width<=640);assert(rt.height>=4&&rt.height<=440);
    assert.equal(rt.texture,chart.uniforms.tChart.value);
    const prior=freed.get(rt);chart.dispose();assert.equal(freed.get(rt),prior+1);draws++;
  }
  const reflected=new THREE.PerspectiveCamera(),vp=new THREE.Matrix4();
  const sign=new THREE.Vector3(1,-1,1);
  for(const height of [-4,-.3,0,1,3.5])for(const yaw of [-2,-.25,0,.7,2])for(const pitch of [-1,-.35,0,.9]){
    eye.position.set(.3,height+1,2);eye.rotation.set(pitch,yaw,.08,'YXZ');
    eye.updateMatrixWorld();
    api.reflectEye(eye,reflected,height,vp);
    const direction=eye.getWorldDirection(new THREE.Vector3()).multiply(sign);
    const expected=eye.position.clone().multiply(sign);expected.y+=2*height;
    assert(expected.distanceTo(reflected.position)<1e-12);
    assert(direction.distanceTo(reflected.getWorldDirection(new THREE.Vector3()))<1e-12);
    assert(vp.equals(new THREE.Matrix4().multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse)));
    points++;
  }
  return {draws,dirty,restored,points};
}

export function layoutReplay(source,path){
  const m=fn(source.tree(path),'liveSpecPars');
  const {liveSpecPars}=fragment([m],['liveSpecPars']);
  let samples=0;
  for(const live of [true,false])for(const sky of [true,false])for(const probes of [0,1,2,3,4])
    for(let lights=0;lights<=16;lights++)for(const grid of [0,4,8]){
      const out=liveSpecPars({live,sky,probes,lights,grid});
      assert(out.includes('#define PROBES '+Math.max(1,probes)));
      assert.equal(out.includes('uniform sampler2D tSky;'),sky);
      assert.equal(out.includes('uniform sampler2D tLive;'),live);
      assert.equal(out.includes('uniform vec3 uLP['+lights+']'),!!lights);
      assert.equal(out.includes('uniform highp sampler3D tLampGrid0;'),!!lights&&!!grid);
      assert.equal(out.includes('uniform highp sampler3D tLampGrid1;'),!!lights&&grid===8);
      assert.equal(out.includes('texelFetch(tLampGrid1'),!!lights&&grid===8);
      samples++;
    }
  return {samples};
}
