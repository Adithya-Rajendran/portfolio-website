// Three.js CPU geometry through the original viewport, door, projection and hit functions.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fn, local, fragment } from './source.mjs';
import { cameraApi } from '../proofs/camera.mjs';

export const screens=[[1920,1080],[1440,900],[1280,720],[1024,768],[768,1024],[750,1000],[751,1000],[430,932],[360,740]];
export function craneView(source){
  const tree=source.tree('src/engine/room/showcase.ts');
  return fragment([local(tree,'vector').parent.parent,local(tree,'crane').parent.parent],['crane'],
    {Vector3:THREE.Vector3,lenses:JSON.parse(source.read('blender/studies.json'))}).crane;
}
export function stationCamera(source,room,camera,options={}){
  const station=source.tree('src/engine/station.ts'),crane=craneView(source);
  const {tanHalf}=cameraApi(source);
  const globals={THREE,room,camera,crane,tanHalf,queue:{discard(){}},displayedClock:null,repaint:false,readingChanged:false,
    roomFov:camera.fov,gov:{scalePinned:true},applyScale(){},focus:{pick:null},...options};
  return fragment([local(station,'fromCrane').parent.parent,fn(station,'resize')],
    ['resize:(W1,H1)=>{W=W1;H=H1;resize();return {overhead:fromCrane(),fov:roomFov,repaint,readingChanged,displayedClock}}'],
    globals,'let W,H;');
}

export function doorReplay(source){
  const {aimRay}=cameraApi(source);
  const tree=source.tree('src/engine/picking.ts');
  const {pickHit,rectOf}=fragment([local(tree,'PAD').parent.parent,local(tree,'ray').parent.parent,
    ...['pickHit','outline','rectOf','toRect'].map(name=>fn(tree,name))],['pickHit','rectOf'],{THREE,aimRay});
  const crane=craneView(source);
  const stats={revision:THREE.REVISION,dimensions:screens,views:0,doorViews:0,initialOnScreen:0,rectangles:0,focused:0,targets:[]};
  const cam=local(source.tree('src/engine/station.ts'),'camera').initializer;
  assert.equal(cam.getText(),'new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 3000)');
  function check(info,rp,B){
    const {picks,k:{scene}}=rp;
    scene.updateMatrixWorld();
    const camera=new THREE.PerspectiveCamera(50,16/9,.3,3000);
    const {resize}=stationCamera(source,{id:info.room,info},camera);
    const pose=(eye,tgt)=>{
      camera.position.copy(eye);camera.lookAt(tgt);camera.updateMatrixWorld();
    };
    for(const [W,H] of screens){
      const {overhead}=resize(W,H);
      assert.equal(overhead,info.room==='projects'&&W/H<=.75);
      const from=overhead?crane.pos:B(info.cam),to=overhead?crane.tgt:B(info.tgt);
      stats.views++;
      for(const p of picks){
        pose(from,to);stats.doorViews++;
        const point=p.mesh.getWorldPosition(new THREE.Vector3()).project(camera);
        const x=(1+point.x)*W/2,y=(1-point.y)*H/2;
        if(point.z>=-1&&point.z<=1&&x>=0&&x<=W&&y>=0&&y<=H){
          const hit=pickHit(picks,camera,x,y,W,H);
          assert(hit?.pick===p,'A door center ray reached another door in '+info.room);
          stats.initialOnScreen++;
        }
        const rect=rectOf(p,camera,W,H);
        if(rect){
          assert(rect.left>=8&&rect.top>=8&&rect.right<=W-8+1e-9&&rect.bottom<=H-8+1e-9);
          assert(rect.width>=2&&rect.height>=2&&rect.width*rect.height<=.6*W*H);
          stats.rectangles++;
        }
        const {pos,tgt}=p.pose();
        pose(pos,tgt);
        const result=pickHit(picks,camera,W/2,H/2,W,H);
        assert(result?.pick===p&&result.hit.object===p.mesh);
        assert(result.hit.distance>camera.near&&result.hit.distance<camera.far);
        const target=tgt.clone().project(camera);
        assert(Math.max(Math.abs(target.x),Math.abs(target.y))<1e-10);
        stats.focused++;
        stats.targets.push({room:info.room,door:p.name,W,H,distance:Math.round(1e6*result.hit.distance),centered:result.pick===p});
      }
    }
    for(const p of picks){p.mesh.geometry.dispose();p.mesh.material.dispose();}
  }
  return {stats,check};
}
