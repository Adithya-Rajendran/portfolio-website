// Exercise the station's base pass and RoomFrame callbacks under synchronous draw failures.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderKit } from './render-kit.mjs';
import { roomPlan } from './packed.mjs';
import { ts, fragment, fn, one } from './source.mjs';

const skip=()=>null;
export function frameParts(api,info,options={}){
  const {kit,renderer,RoomFrame}=api;
  const SUN=kit.B(info.sun||[0,1,.2]).normalize(),sunNow=SUN.clone();
  const tex={tick:skip,skyIn:()=>true,renderer,bake:()=>({value:null})};
  const k=kit.createLook(info,tex,kit.mirror,true,sunNow);
  const p={info,tex,k,SUN,sunNow,PORTAL:kit.B(info.portal||[0,1e4,0]),scene:new THREE.Scene(),
    sky:{sky:new THREE.Group(),AXIS:new THREE.Vector3(0,1,0),frame:new THREE.Matrix3()},pivots:new Map(),
    phases:{rollAt:()=>0,phi:()=>0,skySources:[0,1,5],skyAt:()=>[0,1,0],chIn:[true,true,true]},
    rp:{arrive:skip},screens:{update:skip},...options};
  const frame=new RoomFrame(p);
  return {frame,p};
}
const dummy=()=>({root:new THREE.Group(),update:skip,setEnv(t){this.env=t;}});
export function passReplay(source,names){
  const api=renderKit(source),{renderer,state,targets,freed,log}=api;
  const reset=fault=>{
    state.count=state.cubes=0;state.fault=fault;
    renderer.xr.enabled=renderer.autoClearColor=true;state.alpha=.625;
    renderer.setRenderTarget(state.original,2,1);log.length=0;
    state.during=null;
  };
  const shadows=[],prelit=[];
  let captures=0,restored=0,attempts=0;
  const setup=one(fn(source.tree('src/engine/room/index.ts'),'loadRoom'),n=>ts.isIfStatement(n)&&n.expression.getText()==='drone && probe && probeU','drone lighting setup');
  const {apply}=fragment([],['apply'],{probeEnvironment:api.probeEnvironment,renderer},'function apply(drone,probe,probeU){'+setup.getText()+'}');
  for(const name of names){
    const {info}=roomPlan(source,name);
    const {p,frame}=frameParts(api,info);
    const {shadow}=p.k;
    assert.equal(!!shadow,!!info.spin);
    if(shadow)shadows.push(name);
    for(const fault of ['','bind','render']){
      reset(fault);
      const scene=p.scene;scene.overrideMaterial=null;
      const r={scene,prepass:shadow?api.windowShadowPass(shadow.rt,p.sunNow,false,x=>frame.prepass(x)):null};
      state.during=(node,cam,target)=>{
        assert.equal(node,scene);assert.equal(cam,shadow.cam);assert.equal(target,shadow.rt);
        assert(!renderer.autoClearColor);assert.equal(scene.overrideMaterial,shadow.mat);
        assert.equal(cam.layers.mask,2);assert(p.k.uSunVP.value.elements.every(Number.isFinite));
      };
      if(shadow&&fault){
        assert.throws(()=>api.basePass(r),/bind|draw/);
        assert.equal(scene.overrideMaterial,shadow.mat);assert.equal(renderer.autoClearColor,false);
        assert.equal(renderer.getRenderTarget(),shadow.rt);attempts++;
      }else{
        api.basePass(r);assert.equal(scene.overrideMaterial,null);assert(renderer.autoClearColor);
        assert.equal(state.count,Number(!!shadow));
      }
    }
    if(!info.drone)continue;
    const drone=dummy();p.drone=drone;
    reset('');
    apply(drone,p.k.probe,p.k.probeU);
    assert(drone.lit?.isWebGLRenderTarget);assert.equal(drone.env,drone.lit.texture);
    for(let i=1;i<=12;i++)frame.update(i/60);
    assert.equal(frame.frames,0);assert.equal(state.cubes,0);assert(drone.root.visible);prelit.push(name);
  }
  assert.deepEqual(prelit,['writing']);
  const {info}=roomPlan(source,'writing');
  for(let mask=0;mask<16;mask++)for(const fault of ['','clear','bind','render']){
    reset(fault);
    const {p,frame}=frameParts(api,info);
    const live=new THREE.WebGLRenderTarget(4,4),blank=new THREE.WebGLRenderTarget(1,1),u={value:live.texture};
    const bg=p.scene.background=new THREE.Color(0x123456);
    const cam=p.liveCam=mask&1?new THREE.PerspectiveCamera():null;
    p.k.liveRT=mask&2?live:null;p.k.liveBlank=mask&4?blank:null;p.k.liveU=mask&8?{tLive:u}:null;
    state.during=(scene,camera,target)=>{
      assert.equal(scene.background,null);assert.equal(camera,cam);
      assert.equal(target,live);assert.equal(u.value,blank.texture);assert.equal(state.alpha,0);
    };
    if(mask===15&&fault)assert.throws(()=>frame.capture(renderer),/clear|bind|draw/);
    else frame.capture(renderer);
    if(mask!==15)assert.equal(log.length,0);
    assert.equal(u.value,live.texture);assert.equal(p.scene.background,bg);
    assert.equal(renderer.getRenderTarget(),state.original);assert.equal(state.alpha,.625);
    assert.equal(state.face,2);assert.equal(state.mip,1);
    captures++;if(mask===15)restored++;
  }
  let hidden=0,early=0;
  for(const fault of [1,2,3,4,5,6,'convert','']){
    reset(fault);
    const drone=dummy();
    const {frame}=frameParts(api,info,{drone});
    for(let i=1;i<=3;i++){frame.update(i/60);assert.equal(state.count,0);early++;}
    state.during=()=>assert(!drone.root.visible);
    if(fault)assert.throws(()=>frame.update(4/60),/draw|convert/);
    else frame.update(4/60);
    assert.equal(frame.frames,4);
    const [kind,cube]=targets.at(-1);assert.equal(kind,'cube');
    assert.equal(freed.get(cube),fault?0:1);assert.equal(log.includes('retire'),!fault);
    assert.equal(state.count,typeof fault==='number'?fault:6);
    if(typeof fault==='number'){
      assert(!drone.root.visible);assert(!drone.lit);
      assert.equal(renderer.getRenderTarget(),cube);hidden++;
    }else{
      assert(drone.root.visible);assert.equal(renderer.getRenderTarget(),state.original);
      if(!fault){assert.equal(drone.env,drone.lit.texture);frame.update(5/60);assert.equal(state.count,6);}
    }
  }
  return {shadows,attempts,prelit,captures,restored,early,hidden};
}
export function skyReplay(source){
  const api=renderKit(source);
  const {info}=roomPlan(source,'writing'),{frame,p}=frameParts(api,info);
  let choices=0,unchanged=0,nearest=0,selected=0,fixtures=0;
  const result=p.k.uSky.value;
  const fractions=[0,.01,.05,.25,.5,.75,.875,.999];
  for(const n of [1,3,6])for(let bits=0;bits<1<<n;bits++)for(let i=0;i<n;i++)for(const f of fractions){
    if(n===1&&f)continue;
    const j=(i+1)%n;
    const live=k=>!!(bits&1<<k);
    p.tex.skyIn=live;p.phases.skyAt=()=>[i,j,f];result.set(17,17,17);
    frame.skyLayer(3,n);
    if(live(i)&&(!f||live(j))){
      assert.deepEqual(result.toArray(),[i,j,f]);selected++;
    }else if(!bits){
      assert.deepEqual(result.toArray(),[17,17,17]);unchanged++;
    }else{
      const x=i+f,candidates=[];
      for(let k=0;k<n;k++)if(live(k)){
        const delta=Math.abs(k-x);
        candidates.push([k,Math.min(delta,n-delta)]);
      }
      const score=Math.min(...candidates.map(x=>x[1]));
      const [a,b,q]=result.toArray();
      assert(live(a)&&b===a&&q===0);
      assert(Math.abs(candidates.find(([k])=>k===a)[1]-score)<1e-12);
      if([0,.25,.5,.75,.875].includes(f))assert.equal(a,candidates.find(x=>x[1]===score)[0]);
      nearest++;
    }
    choices++;
  }
  for(const f of [.0001,.015,.05])for(const third of [true,false]){
    p.phases.skyAt=()=>[0,2,f];p.tex.skyIn=k=>k!==2||third;
    frame.skyLayer(1,3);
    assert.deepEqual(result.toArray(),third?[0,2,f]:[0,0,0]);choices++;
  }
  const angles=[0,2*Math.PI/3,4*Math.PI/3];
  for(let bits=0;bits<8;bits++)for(let i=-360;i<=360;i++){
    const phi=i*Math.PI/180;
    p.phases.chIn=[0,1,2].map(k=>!!(bits&1<<k));
    frame.chand(phi,angles);
    const actual=p.k.uChand.value.toArray();
    assert(actual.every(Number.isFinite));
    const weight=angles.map((a,k)=>p.phases.chIn[k]?(1+2*Math.cos(phi-a))/3:0);
    const total=weight.reduce((a,x)=>a+x,0);
    assert(Math.abs(actual.reduce((a,x)=>a+x,0)-(bits?1:0))<1e-12);
    for(const [k,x] of actual.entries()){
      if(!p.phases.chIn[k])assert.equal(x,0);
      else if(total>.05)assert(Math.abs(total*x-weight[k])<1e-12);
      else if(x!==0){
        assert.equal(x,1);
        assert(weight.every((a,j)=>!p.phases.chIn[j]||a<=weight[k]));
      }
    }
    fixtures++;
  }
  return {choices,nearest,selected,unchanged,fixtures};
}
export function updateReplay(source){
  const api=renderKit(source),{info}=roomPlan(source,'writing');
  const {frame,p}=frameParts(api,info);
  const node=new THREE.Group();p.pivots.set(-2,node);
  const order=['tick','holo','route','drone','reader','advance','arrive','comms','screens','light'];
  const optional=['holo','route','drone','reader','advance','comms'];
  let operations=0,exceptions=0;
  for(let mask=0;mask<256;mask++)for(const fault of ['',...order]){
    const active=k=>!optional.includes(k)||!!(mask&1<<optional.indexOf(k)),calls=[];
    const counter=mask&64?3:2,lit=!!(mask&128);
    const expected=order.filter(k=>active(k)&&(k!=='light'||active('drone')&&counter===3&&!lit));
    if(expected.includes(fault))expected.splice(expected.indexOf(fault)+1);
    const op=k=>(...values)=>{
      calls.push(k);
      if(k==='comms')assert.equal(values[1],.1);
      if(fault===k)throw new Error('fault '+k);
    };
    const actor=k=>active(k)?{update:op(k)}:null;
    p.tex.tick=op('tick');p.phases.phi=()=>2.5;
    p.hologram=actor('holo');p.routeMap=actor('route');p.drone=actor('drone');if(p.drone)p.drone.lit=lit;
    p.reader=actor('reader');p.rp.advance=active('advance')?op('advance'):undefined;p.rp.arrive=op('arrive');
    p.comms=actor('comms');p.screens.update=op('screens');frame.lightDrone=op('light');
    frame.last=1;frame.frames=counter;
    if(expected.includes(fault)){
      assert.throws(()=>frame.update(2),{message:'fault '+fault});exceptions++;
    }else frame.update(2);
    assert.deepEqual(calls,expected);
    assert.equal(frame.last,calls.includes('screens')?2:1);
    const step=calls.includes('screens')&&fault!=='screens'&&!!p.drone&&!lit;
    assert.equal(frame.frames,counter+Number(step));
    if(fault!=='tick')assert.equal(node.rotation.y,-5);
    operations++;
  }
  return {operations,exceptions};
}
