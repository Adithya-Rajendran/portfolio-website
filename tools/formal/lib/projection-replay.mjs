// Real final camera callbacks, aperture projections and route positions at both sides of every breakpoint.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { local, fn, fragment } from './source.mjs';
import { furnishedRooms } from './catalog.mjs';
import { makePicks } from './pick-room-replay.mjs';
import { screens } from './door-replay.mjs';

const V=(...p)=>new THREE.Vector3(...p),B=([x,y,z])=>V(x,z,-y);
const scene=(source,id)=>JSON.parse(source.read('assets-src/'+id+'/scene.json'));
const viewportCases=()=>[...screens,...[320,500,501,525,526,624,625,799,800,1080].flatMap(h=>
  [320,720,721,740,900,919,920,1440,2263,2264,5120,Math.ceil(1.04*h)-1,Math.ceil(1.04*h)].map(w=>[w,h]))];
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' does not equal '+y);
const linear=(tree,key)=>local(tree,key).parent.parent;
const tan=source=>linear(source.tree('src/engine/kit/view.ts'),'tanHalf');

function samples(design){
  const {structure:d,spin}=design,points=[];
  const shell=(length,radius)=>{
    for(const sign of [-1,1])for(let i=0;i<128;i++){
      const a=2*Math.PI*i/128;
      points.push(V(sign*length,radius*Math.sin(a),radius*Math.cos(a)));
    }
  };
  shell(d.plane+d.rimAxial,d.rimOuter);
  shell(d.plane+d.barrel/2+d.head,spin.radius-d.deckOffset+d.moduleRadius);
  shell(d.spineLength/2+d.portLength,d.portRadius);
  for(const wing of [design.solar,design.thermal]){
    for(const x of wing.stations)for(const sign of [-1,1])for(const radial of [-1,1]){
      const axial=x+sign*wing.chord/2,tip=radial*(wing.root+wing.span);
      points.push(wing===design.solar?V(axial,0,tip):V(axial,tip,0));
    }
  }
  return points;
}

function lobbyViews(source,stats,picks){
  const tree=source.tree('src/engine/hologram.ts'),info=scene(source,'lobby'),design=JSON.parse(source.read('station/design.json'));
  const d=design.structure,position=B(info.holo).add(V(0,.1,0)),camera=new THREE.PerspectiveCamera(info.fov,1,.3,3000);
  const radius=fn(tree,'createHologram').parameters[0].name.elements.find(k=>k.name.text==='radius');
  const R=Number(radius.initializer.text);
  assert(R>0);
  let view,placed;
  const field={place(...args){placed=args;}};
  const nodes=[tan(source),...['X','pitch','pose','axis'].map(key=>linear(tree,key)),fn(tree,'extent'),fn(tree,'stationFrame'),fn(tree,'frameCamera')];
  const api=fragment(nodes,['frameCamera','stationFrame','pose','lift','magnification'],
    {THREE,V,design,dim:d,spin:design.spin,position,view:()=>view,field,R});
  const points=samples(design).map(point=>point.applyQuaternion(api.pose).multiplyScalar(R*api.magnification/d.rimOuter)
    .add(position).add(V(0,api.lift,0)));
  const room={info,camera,CAM:B(info.cam),TGT:B(info.tgt),reader:null,display:{},scene:new THREE.Scene()};
  const rp=new picks.RoomPicks(room);
  picks.holoPick(rp,room.scene,position,1.08,3.9,.48,{frameCamera:api.frameCamera,setExpanded(){}},undefined,'Station');
  for(const [w,h] of viewportCases()){
    view=[w,h];camera.aspect=w/h;camera.updateProjectionMatrix();
    const {pos,tgt}=rp.picks[0].pose(),frame=api.stationFrame(w,h,camera.fov,R);
    near(tgt.distanceTo(position.clone().add(frame.offset)),0);
    near(pos.x,tgt.x);near(pos.y,tgt.y);near(pos.z-tgt.z,frame.distance);
    assert.equal(placed[0],w);assert.equal(placed[1],h);near(placed[2],frame.y);near(placed[3],.95*frame.r);
    camera.position.copy(pos);camera.lookAt(tgt);camera.updateMatrixWorld(true);
    for(const point of points){
      const at=point.clone().project(camera);
      const dx=Math.abs(at.x*w/2),dy=Math.abs((1-at.y)*h/2-frame.y);
      assert(dx<=frame.r+1e-6&&dy<=frame.r+1e-6&&Math.abs(at.z)<1);
      stats.projectedPoints++;
    }
    stats.lobbyViews++;
  }
}

export function routeDevices(source,still,helpers={}){
  const tree=source.tree('src/engine/routemap.ts'),turn=source.tree('src/engine/turn.js');
  const nodes=[tan(source),...['ROUND','TURN'].map(k=>linear(turn,k)),fn(turn,'createTurn'),
    ...['UP','CARD_WIDTH','aboveModel','compact'].map(k=>linear(tree,k)),fn(tree,'routeCardFrame'),fn(tree,'itinerary'),fn(tree,'createRouteMap')];
  const alloy=()=>({uniforms:{gain:{value:0}}});
  const parts={THREE,V,alloy,CY:'vec3(1.)',GOLD:'vec3(1.)',GLOW:{},VERT_XZ:'',uTime:{value:0},reducedMotion:()=>still,
    spring:()=>({to:0,step(){return this.to;}}),glsl:()=>new THREE.MeshBasicMaterial(),carriage:()=>new THREE.Group(),
    orrery:()=>({orbit:new THREE.Group(),star:new THREE.Group(),base:new THREE.Group()}),miniature:()=>({model:new THREE.Group(),tick(){}}),
    ...helpers};
  return fragment(nodes,['createRouteMap','routeCardFrame','itinerary','aboveModel','compact'],parts);
}

function routeViews(source,stats,picks){
  const info=scene(source,'experience'),text=furnishedRooms(source).rooms.experience;
  const {createRouteMap}=routeDevices(source,true);
  const camera=new THREE.PerspectiveCamera(info.fov,1,.3,3000),center=B(info.map.c);
  let view;
  const room={info,camera,CAM:B(info.cam),TGT:B(info.tgt),reader:null,display:{},scene:new THREE.Scene()};
  const map=createRouteMap({scene:room.scene,center,stops:text.stations,radius:info.map.r,view:()=>view});
  map.face(room.CAM,camera);
  const rp=new picks.RoomPicks(room);
  map.stations.forEach((s,i)=>picks.holoPick(rp,s.grp,V(0,.42,0),.48,2.9,.3,s,text.stations[i].url,'Route',{i,at:map.home(i)}));
  for(const [w,h] of viewportCases()){
    view=[w,h];camera.aspect=w/h;camera.updateProjectionMatrix();
    for(const [i,s] of map.stations.entries()){
      map.turn.to(i,true);map.update(1);
      const at=map.home(i);
      near(at.distanceTo(s.grp.getWorldPosition(V())),0);
      const centre=at.clone().add(V(0,.42+.3,0));
      const proposed=rp.picks[i].pose(),delta=proposed.tgt.clone().sub(centre);
      const axis=proposed.pos.clone().sub(centre);
      near(axis.dot(delta),0);
      const compact=Math.max(0,Math.min(1,(900-w)/160));
      const expected=w<1.04*h?0:Math.max(0,Math.min(.6+.35*compact,5*(498/w-.22)));
      near(delta.length(),expected);
      assert(delta.length()<=.950001);
      near(proposed.pos.distanceToSquared(proposed.tgt),axis.lengthSq()+delta.lengthSq());
      stats.routeViews++;
    }
  }
}

export function projectionReplay(source){
  const stats={lobbyViews:0,projectedPoints:0,routeViews:0};
  const picks=makePicks(source,true);
  lobbyViews(source,stats,picks);
  routeViews(source,stats,picks);
  return stats;
}
