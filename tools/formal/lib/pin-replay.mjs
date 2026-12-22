// Project the six registered room centers through the website camera and inspect each actual placement.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, MathUtils } from 'three';
import { local,fragment } from './source.mjs';

const pin='src/station/layoutPins.ts';
export function loadPinApi(source){
  const orbit=source.tree('src/station/orbit.ts');
  const declarations=['home','up','view','orbitView'].map(name=>local(orbit,name).parent.parent);
  const {up,orbitView}=fragment(declarations,['up','orbitView'],{Vector3,MathUtils});
  const {layoutPins}=fragment(source.tree(pin).statements,['layoutPins']);
  const design=JSON.parse(source.read('public/station/model.json'));
  const rooms=Object.values(design.geometry.roomIndex);
  const raw=source.asset('public/station/arcadia.glb');
  const data=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  const ordered=data.scenes[data.scene??0].nodes.map(n=>data.nodes[n]).filter(n=>rooms.some(v=>v.id===n.name));
  assert.equal(ordered.length,6);
  assert(ordered.every(n=>!n.translation&&!n.rotation&&!n.matrix));
  return {up,orbitView,layoutPins,rooms:ordered.map(n=>rooms.find(r=>r.id===n.name)),radius:design.geometry.moduleAxisRadius};
}

export function frames(api,width,height,pinWidth,mode=0,steps=360){
  const {up,orbitView,rooms,radius,layoutPins}=api;
  const xyz=(...a)=>new Vector3(...a);
  const normal=orbitView(0).camera;
  const position=[normal,orbitView(1).camera,xyz(0,0,normal.length()),xyz(normal.length(),0,0)][mode];
  const camera=new PerspectiveCamera(360/Math.PI*Math.atan(.222/Math.min(1,width/height)),width/height,.6,4800);
  camera.position.copy(position);
  camera.up.copy(up);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const offsets=new Map(),result=[];
  for(let i=0;i<=steps;i++){
    const angle=i*360/steps,spread=mode===1?1:0;
    const anchors=rooms.map(({id,x,sign,angle:base})=>{
      const rad=(base+sign*angle)*Math.PI/180;
      const p=xyz(x+spread*sign*154,radius*Math.sin(rad),-radius*Math.cos(rad)).project(camera);
      return {id,x:(.5+p.x/2)*width,y:(.5-p.y/2)*height,z:p.z,offset:offsets.get(id)};
    }).filter(p=>p.x>=1&&p.y>=1&&p.x<=width&&p.y<=height&&Math.abs(p.z)<=1);
    const labels=layoutPins(anchors,width,height,pinWidth,44);
    offsets.clear();
    const values=Array.from(labels,({x,y},i)=>{
      const a=anchors[i];offsets.set(a.id,{x:x-a.x,y:y-a.y});
      return {id:a.id,x,y};
    });
    result.push({angle,values,anchors:anchors.length});
  }
  return result;
}
function clearance(values,w,h,pw){
  let gap=Infinity;
  const touch=v=>{gap=Math.min(gap,v);};
  for(const [i,p] of values.entries()){
    touch(Math.min(p.x-pw/2,w-p.x-pw/2,p.y-22,h-p.y-22));
    for(let j=0;j<i;j++){
      const q=values[j];
      touch(Math.max(Math.abs(p.x-q.x)-pw,Math.abs(p.y-q.y)-44));
    }
  }
  return gap;
}
export function pinReplay(source){
  const api=loadPinApi(source),{layoutPins}=api;
  const screens=[[320,326,48],[320,250,50],[336,264,60],[368,344,60],[360,320,84],[390,571,84],
    [390,619,84],[920,428,128],[1280,572,128]];
  let framesChecked=0,labels=0,gap=Infinity;
  for(const [w,h,p] of screens)for(let k=0;k<4;k++){
    for(const f of frames(api,w,h,p,k)){
      assert.equal(f.values.length,f.anchors);
      framesChecked++;labels+=f.values.length;
      gap=Math.min(gap,clearance(f.values,w,h,p));
    }
  }
  assert(gap>=7);
  let counts=0,partial=0,edges=0;
  for(const p of [48,60,84,128])for(let cols=1;cols<=6;cols++)for(let rows=1;rows<=6;rows++){
    for(const x of [-1,0,1])for(const y of [-1,0,1]){
      const w=7+(p+7)*cols+x,h=7+51*rows+y;
      const capacity=(cols-Number(x<0))*(rows-Number(y<0));
      for(const len of [0,1,2,3,4,5,6]){
        const anchors=Array.from({length:len},()=>({x:w/2,y:h/2}));
        const out=layoutPins(anchors,w,h,p,44);
        assert.equal(out.length,Math.min(len,capacity));
        assert(clearance(out,w,h,p)>=7);
        counts++;if(out.length<len)partial++;
      }
    }
  }
  for(let n=0;n<=32768;n++)for(const pitch of [51,55,67,91,135]){
    const rounded=Math.floor((n-7)/pitch);
    assert(rounded*pitch<=n-7&&(rounded+1)*pitch>n-7);
    edges++;
  }
  const initial=frames(api,320,326,48)[0];
  assert.equal(initial.values.find(p=>p.id==='A02').x,31);
  return {frames:framesChecked,labels,minGap:gap,coincidentCases:counts,shortened:partial,exactDivisions:edges,initial};
}
