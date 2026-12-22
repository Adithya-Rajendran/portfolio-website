// Shipped-data replays for the arrival targets, pictures, share cards, clock view and Fabrication Bay flights.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ts, fn, local, fragment, parse } from './source.mjs';
import { cameraApi } from '../proofs/camera.mjs';
import { craneView } from './door-replay.mjs';
import { makePicks } from './pick-room-replay.mjs';

export const targetsFile='src/flight/targets.ts',shotsFile='src/flight/targets.json';
const code=tree=>tree.statements.filter(n=>!ts.isImportDeclaration(n));

export function exact(x){
  assert(Number.isFinite(x));
  if(x===0)return '0.0';
  if(x<0)return '(- '+exact(-x)+')';
  const view=new DataView(new ArrayBuffer(8));view.setFloat64(0,x);
  const bits=view.getBigUint64(0),e=Number((bits>>52n)&0x7ffn),f=bits&((1n<<52n)-1n);
  const m=e?f|(1n<<52n):f,p=(e?e:1)-1075;
  if(p>=0)return (m<<BigInt(p)).toString()+'.0';
  const q=-p,digits=(m*5n**BigInt(q)).toString().padStart(q+1,'0');
  const text=digits.slice(0,-q)+'.'+digits.slice(-q).replace(/0+$/,'');
  return text.endsWith('.')?text+'0':text;
}

export function targetsApi(source){
  const shots=JSON.parse(source.read(shotsFile));
  return {shots,...fragment(code(source.tree(targetsFile)),['arrivalTargets','span'],{shots})};
}

export const viewports=[[320,880],[320,800],[390,844],[430,932],[540,720],[541,720],[600,800],[601,800],[750,1000],[768,1024],
  [1024,768],[1279,720],[1280,720],[1281,720],[1366,768],[1440,900],[1920,1080],[2559,1000],[2560,1000],[2561,1000],
  [3440,1440],[3840,1080],[5120,1440],[1,1],[16,16],[17,17],[40,30],[100,100],[1e5,1],[1,1e5],[8192,8192]];

export function targetsReplay(source){
  const {shots,arrivalTargets}=targetsApi(source);
  const {tanHalf}=cameraApi(source),crane=craneView(source);
  const rooms=Object.keys(shots);
  let calls=0,rectangles=0,craneViews=0,cropped=0,maxEdge=0,maxReference=0;
  const perRoom={};
  for(const room of rooms){
    const frame=shots[room];
    perRoom[room]={rectangles:0,keys:Object.keys(frame.bounds),crane:frame.crane?Object.keys(frame.crane):null};
    for(const [w,h] of viewports){
      const result=arrivalTargets(room,w,h);calls++;
      const overhead=room==='projects'&&w*4<=h*3;
      assert.equal(!!frame.crane,room==='projects');
      const boxes=overhead?frame.crane:frame.bounds;
      if(overhead)craneViews++;
      const live=Math.min(overhead?crane.fov:96,THREE.MathUtils.radToDeg(2*Math.atan(tanHalf(frame.fov)*Math.max(1,(16/9)/(w/h)))));
      const lens=w>2.56*h?THREE.MathUtils.radToDeg(2*Math.atan(tanHalf(frame.fov)*2.56*h/w)):live;
      if(w>2.56*h)cropped++;
      const scale=h/(2*tanHalf(lens))/100000;
      const expected=[];
      for(const [key,[left,top,right,bottom]] of Object.entries(boxes)){
        const x0=Math.max(8,w/2+left*scale-6),x1=Math.min(w-8,w/2+right*scale+6);
        const y0=Math.max(8,h/2+top*scale-6),y1=Math.min(h-8,h/2+bottom*scale+6);
        if(x1-x0<2||y1-y0<2||(x1-x0)*(y1-y0)>.6*w*h)continue;
        expected.push({key,x0,x1,y0,y1});
      }
      const keys=Array.from(result,r=>r.key);
      assert.deepEqual(keys,expected.map(e=>e.key),room+' '+w+'x'+h);
      for(const [i,r] of result.entries()){
        const left=r.x-r.width/2,right=r.x+r.width/2,top=r.y-r.height/2,bottom=r.y+r.height/2;
        maxEdge=Math.max(maxEdge,8-left,right-(w-8),8-top,bottom-(h-8));
        assert(r.width>=2&&r.height>=2&&r.width*r.height<=.6*w*h);
        const e=expected[i];
        maxReference=Math.max(maxReference,Math.abs(left-e.x0),Math.abs(right-e.x1),Math.abs(top-e.y0),Math.abs(bottom-e.y1));
        rectangles++;perRoom[room].rectangles++;
      }
    }
  }
  assert(maxEdge<=1e-9&&maxReference<1e-6);
  let rejected=0;
  for(const room of ['crane','','constructor','toString','__proto__','hasOwnProperty'])for(const [w,h] of [[640,360],[360,640]]){
    assert.deepEqual(Array.from(arrivalTargets(room,w,h)),[]);rejected++;
  }
  for(const value of [0,-1,-0,Number.NaN,Infinity,-Infinity])for(const room of rooms){
    assert.deepEqual(Array.from(arrivalTargets(room,value,800)),[]);
    assert.deepEqual(Array.from(arrivalTargets(room,800,value)),[]);rejected+=2;
  }
  const overflow=Array.from(arrivalTargets('lobby',1.7e308,1.7e308)).length;
  return {viewports:viewports.length,calls,rectangles,craneViews,croppedViews:cropped,rejected,perRoom,overflowSum:overflow,
    maxEdgeOvershoot:maxEdge,maxLiveCameraDifference:Math.ceil(maxReference*1e12)/1e12,craneFov:crane.fov};
}

export const clockFile='src/engine/room/clock-view.ts';
export function clockReplay(source){
  const api=fragment(code(source.tree(clockFile)),['visibility','clockEye','clockFov','clockVisible','clockAim']);
  const {visibility,clockEye,clockFov,clockVisible}=api,last=clockVisible.length-1;
  for(let k=0;k<=last;k++)assert.equal(visibility(k/last),clockVisible[k]);
  let previous=-1,steps=0;
  for(let n=-200;n<=12200;n++){
    const v=visibility(n/10000);
    assert(Number.isInteger(v)&&v>=previous&&v>=0&&v<=100);
    previous=v;steps++;
  }
  assert(Number.isNaN(visibility(Number.NaN)));
  let radius=0,height=[Infinity,-Infinity];
  const [cx,,cz]=clockEye(0).map((v,i)=>i===1?v:v-2.16*[Math.cos(10*Math.PI/180),0,Math.sin(10*Math.PI/180)][i]);
  for(let n=0;n<=1000;n++){
    const [x,y,z]=clockEye(n/1000);
    radius=Math.max(radius,Math.abs(Math.hypot(x-cx,z-cz)-2.16));
    height=[Math.min(height[0],y),Math.max(height[1],y)];
  }
  const tangent=Math.tan(16.5*Math.PI/180);
  let widest=0,floorAspect=Infinity;
  for(let n=1;n<=4000;n++){
    const aspect=n/1000,fov=clockFov(aspect),horizontal=aspect*Math.tan(fov*Math.PI/360);
    assert(fov>=29&&horizontal>=tangent-1e-12);
    if(fov>29)widest=Math.max(widest,Math.abs(horizontal-tangent));
    else floorAspect=Math.min(floorAspect,aspect);
  }
  return {samples:clockVisible.length,monotoneSteps:steps,radiusError:radius<1e-12?0:radius,height,widestTangentError:widest<1e-12?0:widest,
    firstFloorAspect:floorAspect,floorThreshold:tangent/Math.tan(14.5*Math.PI/180)};
}

export const clockTool='tools/clock-visibility.mjs',bayModel='assets-src/projects/room.glb';
export async function clockMeasurement(source){
  const view=fragment(code(source.tree(clockFile)),['clockAim','clockEye','clockFov','clockVisible']);
  const tool=code(parse(clockTool,source.read(clockTool))),check=tool.at(-1);
  assert.deepEqual(tool.slice(0,3).map(n=>n.getText()),["const source = process.argv[2] ?? new URL('../"+bayModel+"', import.meta.url);",
    'const data = await readFile(source);',"const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');"]);
  assert(ts.isForOfStatement(check)&&ts.isArrayLiteralExpression(check.expression)&&ts.isBlock(check.statement));
  const steps=check.statement.statements.map(n=>n.getText());
  assert(steps.length===3&&steps[0]==='const measured = trace(w, h);'&&steps[2]==='assert.deepEqual(measured, clockVisible);');
  const sizes=check.expression.elements.map(e=>{
    assert(ts.isArrayLiteralExpression(e)&&e.elements.length===2&&e.elements.every(ts.isNumericLiteral));
    return e.elements.map(x=>Number(x.text));
  });
  const bytes=source.model(bayModel);
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const {trace,samples,triangles}=fragment(tool.slice(3,-1),['trace','samples','triangles'],{scene,assert,
    Box3:THREE.Box3,Matrix4:THREE.Matrix4,PerspectiveCamera:THREE.PerspectiveCamera,Vector3:THREE.Vector3,Vector4:THREE.Vector4,
    clockAim:view.clockAim,clockEye:view.clockEye,clockFov:view.clockFov});
  const table=[...view.clockVisible],measured=sizes.map(([w,h])=>[...trace(w,h)]);
  return {table,sizes,measured,steps:samples.length,triangles:triangles.length,clockTriangles:triangles.filter(x=>x.target).length,
    match:measured.every(list=>list.length===table.length&&list.every((v,i)=>v===table[i]))};
}

export const picturesFile='src/flight/pictures.ts',shareFile='src/pages/site/share.ts',locationsFile='src/content/locations.ts';
const listings=new WeakMap();
export function shipped(source,root){
  if(!listings.has(source))listings.set(source,new Map());
  const cache=listings.get(source);
  if(!cache.has(root))cache.set(root,new Set(source.ref?source.git('ls-tree','-r','--name-only',source.ref,'--',root).trim().split('\n'):
    readdirSync(join(source.root,root),{recursive:true}).map(p=>root+'/'+String(p).replaceAll('\\','/'))));
  return cache.get(root);
}
export function picturesApi(source){
  const loc=source.tree(locationsFile);
  const {exhibit,exhibits}=fragment([local(loc,'exhibits').parent.parent,fn(loc,'exhibit')],['exhibit','exhibits']);
  return {exhibit,exhibits,...fragment(code(source.tree(picturesFile)),['pictures','roomVersion','views','scope','crane','tall'],{exhibit,exhibits})};
}
export function shareApi(source){
  const api=picturesApi(source);
  return {...api,...fragment(code(source.tree(shareFile)),['share','sharePaths','routes','models','sections','others'],
    {createHash,exhibit:api.exhibit,roomVersion:api.roomVersion})};
}
export function pictureCases(source,rooms){
  const api=picturesApi(source),files=shipped(source,'public/arrival');
  const slugs=[undefined,...Object.keys(api.exhibits),'agentbox','unknown','constructor','__proto__'];
  const rows=[],names=new Set(),fallbacks=[],extras=[];
  let calls=0;
  for(const room of rooms)for(const slug of slugs)for(const saver of [false,true]){
    const p=api.pictures(room,slug,saver);calls++;
    const model=room==='projects'&&Object.hasOwn(api.exhibits,slug??'')?api.exhibits[slug]:undefined;
    assert.equal(p.model,model);
    const name=model??room,crops=model?api.views:room==='projects'?[api.scope,api.crane,api.tall]:[api.scope,api.tall];
    names.add(name);
    const revision=api.roomVersion(name);
    fallbacks.push({name,saver,exact:p.fallback==='/arrival/'+name+'-960.webp'+revision,shipped:files.has('public/arrival/'+name+'-960.webp')});
    assert.equal(p.sources.length,2*crops.length);
    for(const [c,[kind,media,sizes,widths]] of crops.entries())for(const [e,ext] of ['avif','webp'].entries()){
      const s=p.sources[2*c+e];
      const entries=s.srcset.split(', ').map(x=>x.split(' '));
      let listed=0;
      for(const [k,w] of widths.entries()){
        const file=name+'-'+kind+'-'+w+'.'+ext,at=entries.findIndex(([url])=>url==='/arrival/'+file+revision);
        if(at>=0)listed++;
        rows.push({name,saver,crop:c,ext:e,width:k,listed:at>=0,position:at,shipped:files.has('public/arrival/'+file),
          descriptor:at>=0&&entries[at][1]===w+'w',versioned:revision!=='',typed:s.type==='image/'+ext&&s.media===media&&s.sizes===sizes});
      }
      extras.push(entries.length-listed);
    }
  }
  return {api,rows,calls,names:[...names],fallbacks,extras};
}
export function sharePages(source){
  const api=shareApi(source),files=shipped(source,'public/arrival/cards');
  const profile=JSON.parse(source.read('data/profile.json'));
  const projects=[...shipped(source,'data/projects')].filter(p=>p.endsWith('.md')).sort().map(p=>{
    const text=source.read(p),line=text.split('\n').find(l=>l.startsWith('title: '));
    return {slug:p.split('/').at(-1).slice(0,-3),title:JSON.parse(line.slice(7))};
  });
  const pages=[...api.sharePaths.map(path=>({path,project:path==='/'?profile.name+' — '+profile.headline:''})),
    ...projects.map(p=>({path:'/portfolio/'+p.slug+'/',project:p.title}))];
  const cards=[...files].sort();
  const rows=pages.map(({path,project})=>{
    const card=api.share(path,profile.name,project);
    const slug=path.split('/')[2]??'',model=api.exhibit(slug),other=Object.hasOwn(api.others,slug)?api.others[slug]:undefined;
    const scene=Object.hasOwn(api.routes,path)?api.routes[path][0]:model??other?.[0]??'projects';
    return {path,card:cards.indexOf('public/arrival/cards/'+card.file),scene:card.scene===scene,root:card.header==='Arcadia Station',
      picture:shippedPicture(source,card.scene),model:!!model,other:!!other,
      labelled:model?card.accent===api.models[model][0]&&card.alt===api.models[model][1]:other?card.accent===other[1]:true};
  });
  return {api,rows,cards,profile};
}
function shippedPicture(source,scene){
  const files=shipped(source,'public/arrival');
  return [...files].some(f=>f.startsWith('public/arrival/'+scene+'-')&&/-\d+\.webp$/.test(f.slice(('public/arrival/'+scene).length)));
}
export function webpSize(bytes){
  assert(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP','Not a WebP file');
  const tag=bytes.toString('ascii',12,16);
  if(tag==='VP8X')return [1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)];
  if(tag==='VP8 '){assert.equal(bytes.readUIntBE(23,3),0x9d012a);return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];}
  if(tag==='VP8L'){assert.equal(bytes[20],0x2f);const v=bytes.readUInt32LE(21);return [1+(v&0x3fff),1+((v>>>14)&0x3fff)];}
  assert.fail('Unknown WebP chunk '+tag);
}
export function previewShapes(source,rooms){
  const encode=source.read('blender/encode.mjs');
  const rename=/^  const id = room === '([a-z]+-[a-z]+)' \? '([a-z]+-[a-z]+)' : room;$/m.exec(encode);
  assert(rename&&/^  const file = join\(dest, id \+ '-preview\.webp'\);$/m.test(encode)&&/^      entry\(room\);$/m.test(encode),'Unexpected preview naming in blender/encode.mjs');
  const api=picturesApi(source),files=shipped(source,'public/arrival'),rows=[];
  for(const room of rooms)for(const [i,s] of api.pictures(room).sources.entries()){
    if(i%2)continue;
    const kind=/^\/arrival\/[a-z]+-([a-z]+)-\d+\.avif/.exec(s.srcset)[1],crop=room+'-'+kind;
    const file='public/arrival/'+(crop===rename[1]?rename[2]:crop)+'-preview.webp';
    assert(files.has(file),'Missing preview '+file);
    const [width,height]=webpSize(source.asset(file));
    rows.push({room,kind,file,width,height});
  }
  return rows;
}

export const flybyFile='src/engine/room/flyby.ts';
const B=([x,y,z])=>new THREE.Vector3(x,z,-y);
function projectViews(source){
  const picks=makePicks(source,false),{tanHalf}=cameraApi(source),crane=craneView(source);
  const info=JSON.parse(source.read('assets-src/projects/scene.json')),content=JSON.parse(source.read('public/content.json'));
  return aspect=>{
    const text=structuredClone(content.rooms.projects);
    text.exhibits=text.exhibits.map(slug=>({url:'/portfolio/'+slug+'/'}));
    const tall=aspect<=.75,CAM=B(info.cam),TGT=B(info.tgt);
    const fov=Math.min(tall?crane.fov:96,THREE.MathUtils.radToDeg(2*Math.atan(tanHalf(info.fov)*Math.max(1,16/9/aspect))));
    const camera=new THREE.PerspectiveCamera(fov,aspect,.3,3000);
    const rp=new picks.RoomPicks({info,text,scene:new THREE.Scene(),CAM,TGT,camera,display:content.display,reader:null,drone:null,comms:null,volumes:[],routeMap:null});
    info.focus.forEach((f,i)=>picks.exhibitPick(rp,f,i,'projects'));
    picks.doorPick(rp,'projects',info.doors[0]);
    const main=[tall?{pos:crane.pos,tgt:crane.tgt}:{pos:CAM,tgt:TGT},{pos:B(info.close),tgt:B(info.close_tgt)},...rp.picks.map(p=>p.pose())];
    const orbit=[];
    for(const p of rp.picks){
      if(!p.inspection)continue;
      for(const x of [-2,2])for(const y of [-2,2]){p.inspection.reset();p.inspection.move(x,y);orbit.push(p.pose());}
    }
    assert(main.length===8&&orbit.length===20);
    return {main,orbit,radius:camera.near*Math.hypot(1,tanHalf(fov),aspect*tanHalf(fov))};
  };
}

export function clearanceReplay(source){
  const survey=JSON.parse(source.read('blender/surveyors.json')),fleet=JSON.parse(source.read('src/engine/room/machines.json'));
  const tree=source.tree(flybyFile),host=fn(tree,'liftWeight'),clear=local(host,'clearance').initializer;
  const {liftWeight,machinePositions,PLINTHS}=fragment(code(tree),['liftWeight','machinePositions','PLINTHS'],{MathUtils:THREE.MathUtils,survey,fleet});
  const ret=host.body.statements.at(-1).expression,back=clear.body.statements.at(-1).expression;
  const band=/^1 - smoothstep\(distance, ?inner, ?inner ?\+ ?(\.\d+|\d+(?:\.\d+)?)\)$/.exec(back.getText());
  assert(band&&ts.isCallExpression(ret),'Unexpected clearance weight');
  const inner=Object.fromEntries(ret.arguments.filter(a=>ts.isCallExpression(a)&&a.expression.getText()==='clearance').map(a=>[a.arguments[0].getText(),Number(a.arguments[1].getText())]));
  assert.deepEqual(Object.keys(inner),['PLINTHS','machinePositions()']);
  const line=new THREE.Line3(),near=new THREE.Vector3(),point=new THREE.Vector3(),{smoothstep}=THREE.MathUtils;
  const weight=(list,radius,from,to)=>1-smoothstep(Math.min(...list.map(([x,z])=>{
    line.set(from,to).closestPointToPoint(point.set(x,from.y,z),true,near);
    return Math.hypot(near.x-x,near.z-z);
  })),radius,radius+Number(band[1]));
  let seed=20261218,flights=0,near1=0,partial=0,maxError=0;
  const rand=()=>(seed=seed*48271%2147483647)/2147483647;
  for(let i=0;i<4000;i++){
    const from=new THREE.Vector3(-8+16*rand(),2,-16+19*rand()),to=new THREE.Vector3(-8+16*rand(),2,-16+19*rand());
    const span=Math.hypot(to.x-from.x,to.z-from.z);
    if(span<.01)continue;
    const expected=Math.max(weight(PLINTHS,inner.PLINTHS,from,to),weight(machinePositions(),inner['machinePositions()'],from,to));
    maxError=Math.max(maxError,Math.abs(liftWeight(from,to,span)-expected));
    flights++;if(expected===1)near1++;else if(expected>0)partial++;
  }
  return {flights,fullLift:near1,partialLift:partial,maxError};
}

export function flybyReplay(source){
  const survey=JSON.parse(source.read('blender/surveyors.json')),fleet=JSON.parse(source.read('src/engine/room/machines.json'));
  const {flyby,liftWeight,shortTurn}=fragment(code(source.tree(flybyFile)),['flyby','liftWeight','shortTurn'],{MathUtils:THREE.MathUtils,survey,fleet});
  const views=projectViews(source),V=()=>new THREE.Vector3();
  const eye=V(),aim=V(),last=V(),gaze=V(),e2=V(),a2=V();
  const machines=fleet.projects.map(({name,foot,extent})=>({name,extent,body:B(foot),nearest:Infinity}));
  const stats={aspects:0,flights:0,steps:0,minDot:1,minRange:Infinity,radius:0,endpointDrift:0,outsideSegment:0,aliasing:0,full:0,partial:0,straight:0};
  for(const aspect of [320/880,390/844,640/960,768/1024,1440/900,3440/1200]){
    const {main,orbit,radius}=views(aspect);
    stats.aspects++;stats.radius=Math.max(stats.radius,radius);
    for(const a of [...main,...orbit])for(const b of main){
      if(a===b)continue;
      stats.flights++;
      const w=liftWeight(a.pos,b.pos,Math.hypot(b.pos.x-a.pos.x,b.pos.z-a.pos.z));
      assert(w>=0&&w<=1);
      stats[w===1?'full':w===0?'straight':'partial']++;
      for(let i=0;i<=40;i++){
        flyby(eye,aim,a.pos,a.tgt,b.pos,b.tgt,i/40);stats.steps++;
        stats.minRange=Math.min(stats.minRange,gaze.subVectors(aim,eye).length());
        gaze.normalize();
        if(i)stats.minDot=Math.min(stats.minDot,gaze.dot(last));
        last.copy(gaze);
        for(const m of machines)m.nearest=Math.min(m.nearest,Math.hypot(eye.x-m.body.x,Math.max(0,eye.y-m.extent[1]),eye.z-m.body.z)-m.extent[0]);
        const lo=(c)=>Math.min(a.pos[c],b.pos[c])-1e-9,hi=(c)=>Math.max(a.pos[c],b.pos[c])+1e-9;
        if(!(eye.x>=lo('x')&&eye.x<=hi('x')&&eye.z>=lo('z')&&eye.z<=hi('z')))stats.outsideSegment++;
        if(i===0||i===40){const e=i?b:a;assert(eye.equals(e.pos)&&aim.equals(e.tgt));}
      }
      for(const [s,e] of [[1e-9,a],[1-1e-9,b]]){
        flyby(eye,aim,a.pos,a.tgt,b.pos,b.tgt,s);
        stats.endpointDrift=Math.max(stats.endpointDrift,eye.distanceTo(e.pos),aim.distanceTo(e.tgt));
      }
      for(const s of [0,.37,1]){
        flyby(eye,aim,a.pos,a.tgt,b.pos,b.tgt,s);
        const r=a.tgt.clone();
        flyby(V(),r,a.pos,r,b.pos,b.tgt,s);
        flyby(e2,a2,a.pos,a.tgt,b.pos,b.tgt,s,b.pos.clone());
        assert(r.equals(aim)&&e2.equals(eye)&&a2.equals(aim));
        flyby(e2,a2,a.pos,a.tgt,b.pos,b.tgt,s,'overview');
        const p=b.pos.clone(),q=b.tgt.clone();
        flyby(p,q,a.pos,a.tgt,p,q,s,'overview');
        assert(p.equals(e2)&&q.equals(a2));
        stats.aliasing++;
      }
    }
  }
  for(const m of machines)assert(m.nearest>stats.radius,m.name);
  assert(stats.minRange>2&&stats.minDot>.99&&stats.endpointDrift<1e-6&&stats.outsideSegment===0);
  let turns=0;
  for(let n=-3000;n<=3000;n++){
    const x=n*Math.PI/1000,r=shortTurn(x);
    assert(Math.abs(r)<=Math.PI+1e-12&&(Math.abs(x)>Math.PI||r===x));turns++;
  }
  return {...stats,turns,machines:machines.map(({name,nearest})=>({name,nearest}))};
}
