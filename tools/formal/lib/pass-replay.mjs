// Executable replays for the GPU timer, the first-frame probe, cover painters, the paired lamp template and band measurement.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, fragment } from './source.mjs';
import { readModel, dress } from './material-kit.mjs';
import { roomPlan } from './packed.mjs';
import { roomNames } from '../proofs/routes.mjs';

export const timerFile='src/engine/gpu-timer.ts';
export const probeFile='src/engine/first-frame.ts';
export const screensFile='src/engine/screens.ts';
export const pairFile='src/engine/room/pointPair.ts';
export const bandsFile='src/engine/room/bands.ts';
const TIME_ELAPSED=0x88BF,GPU_DISJOINT=0x8FBB,CURRENT_QUERY=0x8865,QUERY_RESULT=0x8866,QUERY_AVAILABLE=0x8867;

export function seeded(seed){
  let s=seed>>>0;
  return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}

function timerContext(withExtension){
  const s={lost:false,active:null,live:new Set(),ended:[],ready:new Set(),values:new Map(),uploads:new Map(),disjoint:false,
    disjointThisDrain:false,reads:[],deleted:[],created:0,next:0};
  const ext={TIME_ELAPSED_EXT:TIME_ELAPSED,GPU_DISJOINT_EXT:GPU_DISJOINT};
  const live=()=>assert(!s.lost,'WebGL call after context loss');
  const gl={
    CURRENT_QUERY,QUERY_RESULT,QUERY_RESULT_AVAILABLE:QUERY_AVAILABLE,
    getExtension(name){assert.equal(name,'EXT_disjoint_timer_query_webgl2');return withExtension?ext:null;},
    isContextLost(){return s.lost;},
    createQuery(){live();const q={id:++s.created};s.live.add(q);return q;},
    deleteQuery(q){
      live();assert(s.live.has(q),'deleting a query twice or a foreign query');assert.notEqual(s.active,q,'deleting the active query');
      s.live.delete(q);s.deleted.push(q);
    },
    beginQuery(target,q){
      live();assert.equal(target,TIME_ELAPSED);assert.equal(s.active,null,'nested timer query');
      assert(s.live.has(q)&&!s.ended.includes(q),'restarting a query');s.active=q;
    },
    endQuery(target){live();assert.equal(target,TIME_ELAPSED);assert.notEqual(s.active,null,'ending without an active query');s.ended.push(s.active);s.active=null;},
    getQuery(target,pname){live();assert.equal(target,TIME_ELAPSED);assert.equal(pname,CURRENT_QUERY);return s.active;},
    getQueryParameter(q,pname){
      live();assert(s.live.has(q)&&s.ended.includes(q),'reading a query that is not finished or was deleted');
      if(pname===QUERY_AVAILABLE)return s.ready.has(q);
      assert.equal(pname,QUERY_RESULT);
      assert(s.ready.has(q),'reading a result before it is available');
      assert(!s.disjointThisDrain,'reading a result after a disjoint report');
      s.reads.push(q);return s.values.get(q);
    },
    getParameter(p){live();assert.equal(p,GPU_DISJOINT);const d=s.disjoint;s.disjoint=false;s.disjointThisDrain=d;return d;},
  };
  return {gl,s};
}

const results=[1e6,2.5e6,0,-3,NaN,Infinity,7.25e5];
function operate(timer,ctx,op,tally){
  const {s}=ctx;
  if('fun'.includes(op)||op==='t'){
    const want=op!=='n',upload=op==='u';
    const before=s.created;
    const q=timer.begin(want);
    if(q)s.uploads.set(q,upload);
    try{
      try{if(op==='t')throw new Error('draw failed');}
      finally{timer.end(q,upload);}
    }catch(e){assert.equal(e.message,'draw failed');}
    assert.equal(s.active,null,'a frame left a timer query open');
    assert(s.created-before<=1);
    if(q)tally.frames++;
    return;
  }
  if(op==='a'){
    if(s.lost)return;
    const q=s.ended.find(x=>s.live.has(x)&&!s.ready.has(x));
    if(q){s.ready.add(q);s.values.set(q,results[s.next++%results.length]);}
    return;
  }
  if(op==='x'){s.disjoint=true;return;}
  if(op==='k'){s.lost=true;return;}
  if(op==='l'){s.lost=true;timer.lost();return;}
  if(op==='r'){
    timer.reset();
    if(!s.lost)assert.equal([...s.live].filter(q=>q!==s.active).length,0,'reset kept a query alive');
    return;
  }
  assert.equal(op,'d');
  s.disjointThisDrain=false;
  const reads=s.reads.length,deleted=s.deleted.length,pendingBefore=[...s.live].filter(q=>s.ended.includes(q));
  const out=timer.drain();
  if(out===null){
    assert(s.lost||!pendingBefore.length||!timer.has,'drain returned null with work pending');
    assert.equal(s.reads.length,reads);
    return null;
  }
  const read=s.reads.slice(reads),removed=s.deleted.slice(deleted);
  const expected=read.filter(q=>!s.uploads.get(q)).map(q=>s.values.get(q)).filter(v=>Number.isFinite(v)&&v>0).map(v=>v/1e6);
  assert.deepEqual(Array.from(out),expected,'samples differ from the finished non-upload results');
  for(const q of read)assert(removed.includes(q));
  const head=pendingBefore.findIndex(q=>!s.ready.has(q));
  const finished=head<0?pendingBefore:pendingBefore.slice(0,head);
  for(const q of finished)assert(removed.includes(q),'an available result was left pending');
  tally.samples+=out.length;tally.drains++;
  return out;
}

function sequences(alphabet,length){
  const out=[[]];
  for(let n=1;n<=length;n++)for(const prefix of out.filter(x=>x.length===n-1))for(const op of alphabet)out.push([...prefix,op]);
  return out;
}

export function timerReplay(source){
  const make=fn(source.tree(timerFile),'createGpuTimer');
  const {createGpuTimer}=fragment([make],['createGpuTimer']);
  source.record('Executed GPU timer',[make]);
  const tally={sequences:0,frames:0,drains:0,samples:0,maxPending:0};
  const run=(ops,withExtension=true)=>{
    const ctx=timerContext(withExtension),timer=createGpuTimer(ctx.gl);
    assert.equal(timer.has,withExtension);
    for(const op of ops){
      operate(timer,ctx,op,tally);
      tally.maxPending=Math.max(tally.maxPending,[...ctx.s.live].length);
    }
    tally.sequences++;
    return ctx;
  };
  const alphabet=[...'funtaxdrkl'];
  for(const ops of sequences(alphabet,4))run(ops);
  for(const ops of sequences([...'fuad'],7))run(ops);
  const random=seeded(0x7174);
  for(let k=0;k<200;k++)run(Array.from({length:400},()=>{
    const r=random();
    return r<.35?'f':r<.42?'u':r<.45?'n':r<.47?'t':r<.7?'a':r<.72?'x':r<.96?'d':r<.993?'r':r<.996?'k':'l';
  }));
  for(const ops of sequences(alphabet,3))run(ops,false);
  assert(tally.maxPending<=24);
  const flood=run([...'f'.repeat(40),'d']);
  assert.equal([...flood.s.live].length,24);
  const stall=(drains)=>{
    const ctx=timerContext(true),timer=createGpuTimer(ctx.gl);
    for(const op of 'ffad')operate(timer,ctx,op,tally);
    const pending=[...ctx.s.live];
    assert.equal(pending.length,1);
    let resetAt=0;
    for(let k=1;k<=drains;k++){
      const out=timer.drain();
      if(out===null)break;
      assert.equal(out.length,0);
      if(!ctx.s.live.has(pending[0])&&!resetAt)resetAt=k;
    }
    return resetAt;
  };
  assert.equal(stall(90),0);
  const resetAt=stall(200);
  assert.equal(resetAt,91);
  return {...tally,stallResetDrain:resetAt,floodPending:24,exhaustiveLength:4};
}

const PACK=0x88EB,STREAM_READ=0x88E1,RGBA=0x1908,UNSIGNED_BYTE=0x1401,GPU_DONE=0x9117;
const SIGNALED=0x911A,TIMEOUT=0x911B,SATISFIED=0x911C,FAILED=0x911D;
function probeContext(width,height,{buffer=true,fence=true}={}){
  const s={lost:false,bound:null,buffers:new Set(),syncs:new Set(),status:SATISFIED,pixels:new Uint8Array(36),log:[],reads:[],size:0};
  const gl={
    PIXEL_PACK_BUFFER:PACK,STREAM_READ,RGBA,UNSIGNED_BYTE,SYNC_GPU_COMMANDS_COMPLETE:GPU_DONE,
    ALREADY_SIGNALED:SIGNALED,TIMEOUT_EXPIRED:TIMEOUT,CONDITION_SATISFIED:SATISFIED,WAIT_FAILED:FAILED,
    drawingBufferWidth:width,drawingBufferHeight:height,
    isContextLost(){return s.lost;},
    createBuffer(){s.log.push('createBuffer');if(!buffer)return null;const b={};s.buffers.add(b);return b;},
    bindBuffer(target,b){assert.equal(target,PACK);assert(b===null||s.buffers.has(b));s.bound=b;s.log.push(b?'bind':'unbind');},
    bufferData(target,size,usage){assert.equal(target,PACK);assert(s.bound);assert.equal(usage,STREAM_READ);s.size=size;s.log.push('bufferData');},
    readPixels(x,y,w,h,format,type,offset){
      assert(s.bound,'readPixels without a pack buffer');assert.equal(format,RGBA);assert.equal(type,UNSIGNED_BYTE);
      assert(Number.isInteger(x)&&Number.isInteger(y));s.reads.push([x,y,w,h,offset]);
    },
    fenceSync(condition,flags){
      assert.equal(condition,GPU_DONE);assert.equal(flags,0);assert.equal(s.bound,null,'fence while the pack buffer is bound');
      s.log.push('fence');if(!fence)return null;const f={};s.syncs.add(f);return f;
    },
    clientWaitSync(sync,flags,timeout){assert(s.syncs.has(sync),'waiting on a deleted fence');assert.equal(flags,0);assert.equal(timeout,0);s.log.push('wait');return s.status;},
    getBufferSubData(target,offset,dst){
      assert.equal(target,PACK);assert(s.buffers.has(s.bound));assert.equal(offset,0);assert.equal(dst.length,s.size);
      dst.set(s.pixels);s.log.push('copy');
    },
    deleteSync(x){assert(s.syncs.delete(x),'fence deleted twice');s.log.push('deleteSync');},
    deleteBuffer(x){assert(s.buffers.delete(x),'buffer deleted twice');s.log.push('deleteBuffer');},
  };
  return {gl,s};
}

export function probeReplay(source){
  const tree=source.tree(probeFile),first=fn(tree,'firstFrame'),grid=['positions','count'].map(k=>local(tree,k).parent.parent);
  const {firstFrame,positions,count}=fragment([...grid,first],['firstFrame','positions','count']);
  source.record('Executed first-frame probe',[...grid,first]);
  assert.equal(count,9);
  const sizes=[[1,1],[1,7],[2,3],[3,2],[4,4],[7,5],[300,150],[1366,768],[1920,1080],[2560,1440],[3840,2160]];
  for(const [W,H] of sizes){
    const {gl,s}=probeContext(W,H),probe=firstFrame(gl);
    assert(probe);
    assert.deepEqual(s.log,['createBuffer','bind','bufferData','unbind','fence']);
    assert.equal(s.size,4*count);
    assert.equal(s.reads.length,count);
    for(const [j,[x,y,w,h,offset]] of s.reads.entries()){
      assert(x>=0&&x<W&&y>=0&&y<H,'sample outside the drawing buffer');
      assert.deepEqual([w,h,offset],[1,1,4*j]);
      assert.equal(x,Math.floor(positions[j%3]*W));assert.equal(y,Math.floor(positions[Math.floor(j/3)]*H));
    }
  }
  const zero=probeContext(0,4);firstFrame(zero.gl);
  assert(zero.s.reads.every(([x])=>x===0));
  const total=px=>{let t=0;for(let k=0;k<count;k++)t+=px[4*k]+px[4*k+1]+px[4*k+2];return t;};
  const random=seeded(0xb1ac);
  const cases=[new Uint8Array(36),Uint8Array.from({length:36},(_,i)=>i%4===3?255:0),Uint8Array.from({length:36},()=>255)];
  for(const at of [0,1,2,32,33,34])for(const value of [53,54])cases.push(Uint8Array.from({length:36},(_,i)=>i===at?value:i%4===3?255:0));
  for(let k=0;k<400;k++){const top=k%2?4:256;cases.push(Uint8Array.from({length:36},()=>Math.floor(random()*top)));}
  let black=0,checks=0;
  for(const [k,pixels] of cases.entries()){
    const {gl,s}=probeContext(64,48),probe=firstFrame(gl);
    s.pixels=pixels;s.status=TIMEOUT;
    assert.equal(probe.black(),undefined);assert(!s.log.includes('copy'));
    s.status=k%2?SIGNALED:SATISFIED;
    const expected=total(pixels)<54,result=probe.black();
    assert.equal(result,expected);black+=expected?1:0;checks++;
    const before=s.log.length;
    probe.dispose();
    assert.deepEqual(s.log.slice(before),['deleteSync','deleteBuffer']);
    assert.equal(probe.black(),false);probe.dispose();
    assert.equal(s.log.length,before+2);
  }
  {
    const {gl,s}=probeContext(8,8),probe=firstFrame(gl);
    s.status=FAILED;assert.equal(probe.black(),false);assert(!s.log.includes('copy'));
    s.status=SATISFIED;s.lost=true;const waits=s.log.filter(e=>e==='wait').length;
    assert.equal(probe.black(),false);assert.equal(s.log.filter(e=>e==='wait').length,waits);
  }
  {
    const {gl,s}=probeContext(8,8,{buffer:false});
    assert.equal(firstFrame(gl),null);assert.deepEqual(s.log,['createBuffer']);
  }
  {
    const {gl,s}=probeContext(8,8,{fence:false});
    assert.equal(firstFrame(gl),null);assert.equal(s.log.at(-1),'deleteBuffer');assert.equal(s.buffers.size,0);
  }
  return {sizes:sizes.length,verdicts:checks,black,zeroWidthReadsAtColumnZero:zero.s.reads.length};
}

export async function coverReplay(source){
  const paint=fn(source.tree(screensFile),'coverPainter');
  const library={createLibrary(){}},loads=[];
  let failure=null;
  const {coverPainter}=fragment([paint],['coverPainter'],{require:path=>{loads.push(path);if(failure)throw failure;return library;}},'',ts.ModuleKind.CommonJS);
  source.record('Executed cover painter',[paint]);
  assert.equal(await coverPainter(true),library.createLibrary);
  assert.deepEqual(loads,['./library.ts']);
  const empty=await coverPainter(false);
  assert.equal(loads.length,1);
  const a=empty(),b=empty({list:[]},8,.9,0);
  assert.notEqual(a,b);assert.notEqual(a.materials,b.materials);
  for(const s of [a,b]){
    assert.deepEqual(Object.keys(s),['materials','update','dispose']);
    assert.equal(s.materials.length,0);assert.equal(s.update(),undefined);assert.equal(s.dispose(),undefined);
  }
  failure=new Error('chunk failed');
  let rejected=null;
  try{await coverPainter(true);}catch(e){rejected=e;}
  assert.equal(rejected,failure);
  const drones=roomNames.filter(id=>!!JSON.parse(source.read('assets-src/'+id+'/scene.json')).drone);
  return {libraryRooms:drones,emptyRooms:roomNames.filter(id=>!drones.includes(id))};
}

const pairBound=glsl=>{
  const at=glsl.indexOf('void pointPair(');
  assert(at>=0);
  return Number(glsl.slice(at).match(/for \(int i = 0; i < (\d+); i\+\+\)/)[1]);
};
const lampSizes=glsl=>{
  const m=glsl.match(/uniform vec3 uLP\[(\d+)\], uLI\[(\d+)\], uLD\[(\d+)\], uLS\[(\d+)\];/);
  assert(m,'missing lamp uniforms');
  return m.slice(1).map(Number);
};
function stringFunctions(source){
  const pp=fn(source.tree(pairFile),'pointPair'),ls=fn(source.tree('src/engine/reflections.ts'),'liveSpecPars');
  source.record('Executed paired lamp template',[pp]);source.record('Executed live specular declarations',[ls]);
  return {pp,...fragment([pp],['pointPair']),...fragment([ls],['liveSpecPars'])};
}
export function pairExecutions(source){
  const {pp,pointPair,liveSpecPars}=stringFunctions(source);
  const tpl=pp.body.statements[0].expression,head=tpl.head.text,tail=tpl.templateSpans[0].literal.text;
  for(let n=1;n<=16;n++){
    const text=pointPair(n);
    assert.equal(text,head+n+tail);
    assert.equal(pairBound(text),n);
    assert.equal(text.match(/\bfor\b/g).length,1);
    assert.deepEqual(lampSizes(liveSpecPars({probes:1,sky:false,live:false,lights:n})),[n,n,n,n]);
  }
  return {counts:16};
}

function liveKit(source,globals){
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
    mountArm:()=>null,mountSensor:()=>null,...globals,
  });
  const mirror={rt:new THREE.WebGLRenderTarget(16,16),vp:new THREE.Matrix4(),size:16,minLod:{value:0},pxPerRad:{value:1}};
  return {B,V,mirror,createLook,dressModel,glassMat};
}

function islands(mesh){
  const g=mesh.geometry,p=g.getAttribute('position'),n=p.count,index=g.index,e=mesh.matrixWorld.elements;
  const weld=new Int32Array(n),seen=new Map();
  for(let i=0;i<n;i++){const k=p.getX(i)+'|'+p.getY(i)+'|'+p.getZ(i);if(!seen.has(k))seen.set(k,i);weld[i]=seen.get(k);}
  const next=Array.from({length:n},()=>[]),corners=index?index.count:n,at=c=>weld[index?index.getX(c):c];
  for(let c=0;c+2<corners;c+=3){const [a,b,d]=[at(c),at(c+1),at(c+2)];next[a].push(b,d);next[b].push(a);next[d].push(a);}
  const part=new Int32Array(n).fill(-1);let parts=0;
  for(let i=0;i<n;i++){
    if(part[weld[i]]>=0)continue;
    const stack=[weld[i]];part[weld[i]]=parts;
    while(stack.length)for(const y of next[stack.pop()])if(part[y]<0){part[y]=parts;stack.push(y);}
    parts++;
  }
  const lo=Array.from({length:parts},()=>[Infinity,Infinity,Infinity]),hi=Array.from({length:parts},()=>[-Infinity,-Infinity,-Infinity]);
  for(let i=0;i<n;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),w=1/(e[3]*x+e[7]*y+e[11]*z+e[15]);
    const q=[(e[0]*x+e[4]*y+e[8]*z+e[12])*w,(e[1]*x+e[5]*y+e[9]*z+e[13])*w,(e[2]*x+e[6]*y+e[10]*z+e[14])*w],c=part[weld[i]];
    for(let k=0;k<3;k++){lo[c][k]=Math.min(lo[c][k],q[k]);hi[c][k]=Math.max(hi[c][k],q[k]);}
  }
  return {n,parts,of:i=>part[weld[i]],lo,hi};
}
function checkBands(mesh){
  const band=mesh.geometry.getAttribute('band'),o=islands(mesh);
  assert(band&&band.itemSize===3&&band.count===o.n);
  let banded=0,edge=0;
  const close=(a,b)=>Math.abs(a-b)<=1e-6+1e-6*Math.abs(b);
  for(let i=0;i<o.n;i++){
    const c=o.of(i),height=o.hi[c][1]-o.lo[c][1];
    if(Math.abs(height-.001)<1e-9||Math.abs(height-.05)<1e-9){edge++;continue;}
    const want=height<.001||height>.05?[0,0,0]:[(o.hi[c][1]+o.lo[c][1])*.5,height*.5,Math.min((o.hi[c][2]-o.lo[c][2])*.5,.026)];
    if(want[1])banded++;
    const got=[band.getX(i),band.getY(i),band.getZ(i)];
    assert(got.every((v,k)=>close(v,Math.fround(want[k]))),'band mismatch at vertex '+i+' '+got+' '+want);
  }
  return {vertices:o.n,islands:o.parts,banded,edge};
}
function bandFixtures(measureBands){
  const box=(w,h,d,y=0)=>new THREE.BoxGeometry(w,h,d).translate(0,y,0);
  const merge=(...parts)=>{
    const g=new THREE.BufferGeometry(),pos=[],idx=[];let base=0;
    for(const p of parts){
      const a=p.getAttribute('position');
      for(let i=0;i<a.count;i++)pos.push(a.getX(i),a.getY(i),a.getZ(i));
      if(p.index)for(let i=0;i<p.index.count;i++)idx.push(base+p.index.getX(i));
      else for(let i=0;i<a.count;i++)idx.push(base+i);
      base+=a.count;
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);return g;
  };
  const shapes={
    strip:()=>box(1,.02,.1),flat:()=>box(1,.0005,.1),tall:()=>box(1,.2,.1),thin:()=>box(1,.03,.01),
    pair:()=>merge(box(1,.02,.1,0),box(1,.04,.1,1)),stacked:()=>merge(box(1,.02,.1,0),box(1,.02,.1,.02)),
    ragged:()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,.01,0,5,5,5],3));g.setIndex([0,1,2,3]);return g;},
  };
  const transforms=[[1,1,1,0],[2,2,2,-1],[1,3,1,0],[1,.5,1,4]];
  const rows=[];
  for(const [name,make] of Object.entries(shapes))for(const indexed of [true,false])for(const [sx,sy,sz,ty] of transforms){
    const geometry=indexed?make():make().toNonIndexed(),mesh=new THREE.Mesh(geometry);
    mesh.scale.set(sx,sy,sz);mesh.position.y=ty;mesh.updateMatrixWorld();
    measureBands(mesh);
    rows.push([name,indexed,sx,sy,checkBands(mesh)]);
  }
  return rows;
}

export async function roomReplays(source){
  const {pointPair,liveSpecPars}=stringFunctions(source),requested=[];
  const kit=liveKit(source,{liveSpecPars,pointPair:n=>{requested.push(n);return pointPair(n);}});
  const bandsNode=fn(source.tree(bandsFile),'measureBands');
  const {measureBands}=fragment([bandsNode],['measureBands'],{THREE});
  source.record('Executed band measurement',[bandsNode]);
  const fixtures=bandFixtures(measureBands);
  const pairs={},bands={fixtures:fixtures.length,fixtureBanded:fixtures.reduce((s,r)=>s+r[4].banded,0),fixtureIslands:fixtures.reduce((s,r)=>s+r[4].islands,0)};
  for(const name of roomNames){
    const {info}=roomPlan(source,name),lights=info.lights||[];
    if(!lights.length&&name!=='projects'){pairs[name]={lights:0,probe:!!info.probe,compiled:[]};continue;}
    requested.length=0;
    const {scene}=dress(kit,info,{bake:()=>({value:null})},true,await readModel(source,name));
    const materials=new Set(),compiled=[],banded=[];
    scene.traverse(o=>{
      if(!o.isMesh)return;
      if(o.geometry.getAttribute('band'))banded.push(o);
      for(const m of [o.material].flat())if(m?.fragmentShader?.includes('void pointPair(')&&!materials.has(m)){
        materials.add(m);
        const bound=pairBound(m.fragmentShader);
        assert.deepEqual(lampSizes(m.fragmentShader),[bound,bound,bound,bound]);
        for(const k of ['uLP','uLI','uLS'])assert.equal(m.uniforms[k].value.length,bound);
        assert(bound>=1&&bound<=16);
        compiled.push(bound);
      }
    });
    assert.deepEqual([...new Set(compiled)].sort((a,b)=>a-b),[...new Set(requested)].sort((a,b)=>a-b));
    const omni=lights.every(l=>!l.dir);
    if(compiled.length)assert(omni&&!!info.probe&&lights.slice(0,16).every(l=>!('cos' in l)));
    pairs[name]={lights:lights.length,probe:!!info.probe,omni,compiled:[...new Set(compiled)],materials:compiled.length};
    if(name==='projects'){
      const geometries=new Set(banded.map(o=>o.geometry));
      assert.equal(geometries.size,banded.length);
      const rows=banded.map(o=>checkBands(o));
      Object.assign(bands,{meshes:banded.length,vertices:rows.reduce((s,r)=>s+r.vertices,0),islands:rows.reduce((s,r)=>s+r.islands,0),
        banded:rows.reduce((s,r)=>s+r.banded,0),thresholdEdges:rows.reduce((s,r)=>s+r.edge,0)});
    }
  }
  return {pairs,bands};
}
