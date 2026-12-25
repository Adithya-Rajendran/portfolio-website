// Quality control with real Governor and station code, in-memory storage and recorded GPU resizing.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, one, fragment, parse, call } from './source.mjs';
import { stationFile } from '../proofs/handoff.mjs';
import { governorFile } from '../proofs/modeStorage.mjs';

const decl=(t,k)=>local(t,k).parent.parent;
export function qualityLoop(source){
  const station=source.tree(stationFile),limit=source.tree('src/engine/resolution.ts'),gov=source.tree(governorFile);
  const kit=source.tree('src/engine/kit/index.ts'),projection=source.tree('src/engine/kit/view.ts');
  const gl=source.tree('src/engine/frame-pacing.ts'),frame=fn(station,'frame');
  const update=ts.findAncestor(call(frame,'gov.update'),ts.isIfStatement);
  const frameStep=fn(parse('tick.ts','function tick(rawDt, gpuSamples, uploadFrame, calm, change) {\n'+update.getText()+'\n}'),'tick');
  const selected=['firstTier','PINNED_SCALE','detailed','economy','safeStorage','TIER_PINNED'];
  const methods=['controller','setTier','pixelScale','pixelRatio','limit','configureScale','applyScale','sizeOutput',
    'resetMode','changeQuality','saveMode','releaseProbe'];
  const nodes=[decl(gov,'STORAGE_PREFIX'),decl(gov,'HELD_MS'),decl(gov,'clamp'),fn(gov,'median'),fn(gov,'storageKey'),
    fn(gov,'loadRoomMode'),fn(gov,'saveRoomMode'),one(gov,ts.isClassDeclaration,'Governor'),decl(kit,'num'),decl(projection,'tanHalf'),
    fn(gl,'sceneScale'),...['automaticResolution','screenRatio','samplingLimit','scaleRange','canvasRatio','modeKey','reflectionRatio'].map(k=>fn(limit,k)),
    ...selected.map(k=>decl(station,k)),...methods.map(k=>fn(station,k)),frameStep];
  return function create({width=1366,height=768,dpr=1,software=false,mobile=false,handheld=false,gpu=false,
    quality='auto',temporal=!software,prefs='',memory=8}={}){
    const writes=[],timeline=[],settings=new Map();
    const room={id:'lobby',scene:{userData:{stream:{bake:()=>8}}}};
    let at=0,calls=0,timers=0,query=quality,renderRatio=dpr;
    const clock={now:()=>2000000000000+Math.round(at)};
    const localStorage={getItem:key=>settings.get(key)??null,setItem:(key,value)=>{
      assert(key.startsWith('arcadia:gov:v1:lobby'));
      settings.set(key,value);writes.push(JSON.parse(value));
    }};
    const canvas={width:0,height:0},renderer={getPixelRatio:()=>renderRatio,setDrawingBufferSize(w,h,d){
      renderRatio=d;canvas.width=Math.floor(w*d);canvas.height=Math.floor(h*d);
    }};
    const noop=()=>{},mirror={size:new THREE.Vector2(),pxPerRad:{},minLod:{},rt:{dispose:noop,setSize:noop}};
    const post={setMSAA:noop,setFXAA:noop,scene:{height:1},setSize(w,h){calls++;this.scene.height=h;}};
    const uPx={},camera=new THREE.PerspectiveCamera(50,width/height,.3,3000);
    const api=fragment(nodes,['resetMode','applyScale','setTier','changeQuality','saveMode','tick',
      'controller','configureScale','pixelRatio','init:()=>{gov=controller();resetMode(room);applyScale();return gov}',
      'snapshot:()=>({gov,tier,savedRoom,quality,readingChanged,repaint})'],{
      THREE,Q:new URLSearchParams(prefs),localStorage,Date:clock,getTextureQuality:()=>query,compact:()=>mobile,
      quality,software,temporal,handheld,mobile,room,canvas,renderer,post,mirror,camera,uPx,timer:{has:gpu,reset(){timers++;}},
      queue:{discard:noop},lighting:null,DPR:dpr,W:width,H:height,maxEdge:8192,deviceMemory:memory,
    },'let savedRoom=null,slowFrames=0,gov,tier=-1,busy=false,moving=false,preview=false,outputRatio=1,probe=null,'+
      'readingChanged=false,repaint=false; const automatic=automaticResolution(Q);');
    let governor=api.init();
    function tick(ms,samples=null,upload=false,calm=false,change=false){
      at+=ms;
      const before={tier:governor.tier,scale:governor.scale,fx:governor.fx,calls,timers,writes:writes.length};
      api.tick(ms/1000,samples,upload,calm,change);
      const {gov:g,tier}=api.snapshot();
      assert(g===governor&&g.tier===tier);
      assert(g.scalePinned||g.scale>=g.min&&g.scale<=g.max);
      const row={at,scale:g.scale,tier,fx:g.fx,changed:before.scale!==g.scale||before.tier!==tier||before.fx!==g.fx,
        resized:calls!==before.calls,reset:timers!==before.timers,saved:writes.length!==before.writes};
      timeline.push(row);return row;
    }
    function changeQuality(q){
      query=q;
      api.changeQuality(room);
      const snap=api.snapshot();
      governor=snap.gov;
      assert(snap.readingChanged&&snap.repaint);assert.equal(snap.quality,q);
      return governor;
    }
    return {writes,timeline,governor,api,tick,changeQuality,mirror,uPx,post};
  };
}

export function loopReplay(source){
  const open=qualityLoop(source),run=open(),g=run.governor;
  const min=g.min;
  assert.equal(min,.4393);
  for(let i=0;i<120;i++)run.tick(75);
  const extra=run.timeline.filter(x=>!x.changed&&x.resized&&x.reset&&x.saved);
  const just=run.timeline.filter(x=>x.changed);
  const last=extra.at(-1);
  const comparable=open({width:1920,height:1080});
  for(let i=0;i<120;i++)comparable.tick(75);
  const control=comparable.timeline.filter(x=>!x.changed&&x.resized&&x.reset&&x.saved);
  let changes=0;
  for(const gpu of [false,true])for(const software of [false,true])for(const mobile of [false,true]){
    const sample=open({gpu,software,mobile,handheld:mobile});
    for(const q of ['economy','balanced','ultra','auto']){
      const gov=sample.changeQuality(q);
      assert.equal(gov.target,q==='ultra'&&!mobile&&!software?45:60);
      assert.equal(gov.tierPinned,q==='economy');
      assert.equal(gov.fx,!software);
      assert(gov.scale>=gov.min&&gov.scale<=gov.max&&sample.mirror.size.x>=8&&sample.mirror.size.y>=8);
      assert(Number.isFinite(sample.uPx.value)&&sample.uPx.value>0);
      changes++;
    }
  }
  return {width:1366,height:768,dpr:1,interval:75,frames:run.timeline.length,min,writes:run.writes.length,
    stableWrites:extra.length,last,transitions:just,controlWrites:control.length,changes};
}
