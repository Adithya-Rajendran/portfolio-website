// Clip actual floor triangles independently and replay mirror draws with renderer exceptions.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { renderKit } from './render-kit.mjs';
import { roomPlan } from './packed.mjs';
import { dress,readModel } from './material-kit.mjs';
import { ts,fragment } from './source.mjs';

function clip(poly,side){
  const out=[];
  let a=poly.at(-1);
  for(const b of poly){
    const p=side(a),q=side(b);
    if((p<0)!==(q<0))out.push(a.clone().lerp(b,p/(p-q)));
    if(q>=0)out.push(b);
    a=b;
  }
  return out;
}
const planes=[p=>p.w-.001,p=>p.w+p.x,p=>p.w-p.x,p=>p.w+p.y,p=>p.w-p.y];
function triangles(floors){
  const all=[];
  for(const f of floors){
    const {index,attributes:{position:p}}=f.geometry;
    assert.equal(index.count%3,0);
    const vertices=Array.from({length:p.count},(_,i)=>
      new THREE.Vector4(p.getX(i),p.getY(i),p.getZ(i),1).applyMatrix4(f.matrixWorld));
    for(let i=0;i<index.count;i+=3)all.push([0,1,2].map(k=>vertices[index.getX(i+k)]));
  }
  return all;
}
function compare(points,vp,w,h,rect){
  if(rect){
    const [x,y,dx,dy]=rect;
    assert(rect.every(Number.isInteger)&&x>=0&&y>=0&&dx>0&&dy>0&&x+dx<=w&&y+dy<=h);
  }
  let checks=0,clipped=0;
  for(const triangle of points){
    const vertices=triangle.map(p=>p.clone().applyMatrix4(vp));
    const poly=planes.reduce(clip,vertices);
    if(poly.length<3)continue;
    const pixels=poly.map(p=>[(1+p.x/p.w)*w*.5,(1+p.y/p.w)*h*.5]);
    const area=pixels.reduce((a,[x,y],i)=>a+x*pixels[(i+1)%pixels.length][1]-y*pixels[(i+1)%pixels.length][0],0);
    if(Math.abs(area)<1e-10)continue;
    assert(rect,'A visible floor triangle was culled');
    const [x,y,dx,dy]=rect;
    if(vertices.some(p=>p.w<=.001))clipped++;
    for(const [u,v] of pixels){
      assert(u>=x-1e-7&&u<=x+dx+1e-7&&v>=y-1e-7&&v<=y+dy+1e-7,'Floor extends outside scissor');
      checks++;
    }
  }
  return {checks,clipped};
}
export async function mirrorReplay(source,path,names){
  const {kit,renderer,uPx,reflectEye,state,log}=renderKit(source),uMirror={value:.25};
  const nodes=source.tree(path).statements.filter(n=>!ts.isImportDeclaration(n));
  const {createMirror,renderMirror,setFloors,floorRect}=fragment(nodes,
    ['createMirror','renderMirror','setFloors','floorRect'],{THREE,uPx,uMirror,reflectEye});
  const dimensions=[[4,4],[17,23],[231,1050],[1920,1080],[1440,900],[8192,256],[3136,3136],[768,1024]];
  let checks=0,clipped=0,draws=0,failed=0,skips=0,views=0,partial=0;
  const rooms=[];
  for(const name of names){
    const {info}=roomPlan(source,name);
    const {floors,scene,hidden}=dress(kit,info,{bake:()=>({value:null})},true,await readModel(source,name));
    const extra=new THREE.Group(),inactive=new THREE.Group();
    inactive.visible=false;
    const room={floors,scene,hidden:[...hidden,extra,extra,inactive,...floors],info};
    const all=[...new Set([...floors,...room.hidden])];
    const shown=all.filter(o=>o.visible);
    const box=new THREE.Box3();
    for(const f of floors)box.expandByObject(f);
    const center=box.getCenter(new THREE.Vector3()),points=triangles(floors);
    assert(points.length>0);
    setFloors(floors);
    rooms.push({name,floors:floors.length,triangles:points.length});
    const poses=[[0,2,4,0,0,0],[1,.05,.25,0,0,-1],[2,.3,-.4,3,0,2],[-1,1,-2,-2,0,-2],
      [0,1,4,0,5,5],[-6,10,14,1,0,0],[6,.02,5,0,0,0],[9,1,11,-3,2,0],[0,4,8,1,4,0]];
    for(const [w,h] of dimensions){
      const mirror=createMirror(w%2===0);
      assert.equal(mirror.rt.texture.type,w%2===0?THREE.HalfFloatType:THREE.UnsignedByteType);
      mirror.size.set(w,h);mirror.rt.setSize(w,h);mirror.minLod.value=h>1000?.8:0;
      for(const [x,y,z,a,b,c] of poses){
        const camera=new THREE.PerspectiveCamera(y<.1?93:58,w/h,.01,2000);
        camera.position.set(x,y,z).add(center);
        camera.lookAt(new THREE.Vector3(a,b,c).add(center));
        camera.updateMatrixWorld();
        mirror.pxPerRad.value=h/(2*Math.tan(camera.fov*Math.PI/360));
        reflectEye(camera,mirror.cam,0,mirror.vp);
        const rect=floorRect(mirror,room);
        const edge=compare(points,mirror.vp,w,h,rect);
        views++;checks+=edge.checks;clipped+=edge.clipped;
        if(rect&&(rect[2]!==w||rect[3]!==h))partial++;
        for(const mode of ['','bind','render']){
          state.fault=mode;log.length=0;
          state.during=(node,cam,rt)=>{
            assert(node===scene&&cam===mirror.cam&&rt===mirror.rt&&rt.scissorTest);
            assert.deepEqual(rt.scissor.toArray(),Array.from(rect));
            assert(all.every(o=>!o.visible));
            assert.equal(mirror.restore.length,shown.length);
            assert.equal(new Set(mirror.restore).size,shown.length);
            assert(shown.every(o=>mirror.restore.includes(o)));
            assert.equal(uPx.value,mirror.pxPerRad.value);assert.equal(uMirror.value,1);
          };
          const run=()=>renderMirror(renderer,mirror,room,camera);
          if(rect&&mode){assert.throws(run,mode==='bind'?/bind/:/draw/);failed++;}
          else{run();if(rect)draws++;else skips++;}
          assert.deepEqual(log,rect?(mode==='bind'?['target']:['target','render']):[]);
          for(const o of all)assert.equal(o.visible,shown.includes(o));
          assert.equal(mirror.restore.length,0);assert.equal(uPx.value,2);assert.equal(uMirror.value,.25);
        }
      }
      mirror.rt.dispose();
    }
  }
  assert(checks&&clipped&&skips&&partial&&draws);
  return {rooms,views,checks,clipped,draws,failed,skips,partial};
}
