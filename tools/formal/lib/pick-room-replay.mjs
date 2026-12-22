// Actual RoomPicks, factory and inspection bodies on Three.js CPU geometry with controlled device callbacks.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ts, local, fn, fragment } from './source.mjs';
import { furnishedRooms } from './catalog.mjs';
import { screens } from './door-replay.mjs';

const pickFile='src/engine/room/picks.ts';
export const showcaseFile='src/engine/room/showcase.ts';
const V=(...a)=>new THREE.Vector3(...a);
const B=([x,y,z])=>V(x,z,-y);
const scene=(source,id)=>JSON.parse(source.read('assets-src/'+id+'/scene.json'));
const code=tree=>tree.statements.filter(n=>!ts.isImportDeclaration(n));
export function makePicks(source,still){
  const kit=source.tree('src/engine/kit/index.ts'),lenses=JSON.parse(source.read('blender/studies.json'));
  const helpers=['V','B'].map(n=>local(kit,n).parent.parent);
  const content=source.tree('src/content/locations.ts'),study=source.tree(showcaseFile);
  const picks=source.tree(pickFile),nodes=[...helpers,local(source.tree('src/engine/kit/view.ts'),'tanHalf').parent.parent,
    local(content,'exhibits').parent.parent,fn(content,'exhibit'),...code(study),...code(picks)];
  return fragment(nodes,['RoomPicks','roomVolumes','study','Inspection','screenPicks','contactPick','readingPick','telescopePick','holoPick','exhibitPick','doorPick','screenPick','tabletop'],
    {THREE,Vector3:THREE.Vector3,MathUtils:THREE.MathUtils,lenses,still,maquette:()=>({update(){},settled:()=>true})});
}

function parts(source,id,api,options={}){
  const info=scene(source,id),text=structuredClone(furnishedRooms(source).rooms[id]);
  const {volumes,shelf}=api.roomVolumes(info,text),scene3=new THREE.Scene(),camera=new THREE.PerspectiveCamera(info.fov,16/9,.3,3000);
  const events=[],tray=new THREE.Group(),readerHit=new THREE.Mesh(new THREE.PlaneGeometry()),turns=[];
  let offered=null,from=null,open=-1,closed=true;
  const drone={size:[.42,.26],book:()=>open<0?null:tray,open:()=>open,bring(i){open=i;events.push(['bring',i]);},
    fetch(i){open=-1;events.push(['fetch',i]);},update(time){events.push(['update',time]);}};
  const reader={hit:readerHit,offer(next,by=null){offered=next;from=by;},offeredBy:()=>from,
    state:()=>closed?'closed':'open',available:()=>closed&&!!offered?.(),read(){closed=false;return true;},
    pose:()=>({pos:V(0,1,2),tgt:V()}),settled:()=>!closed,close(){closed=true;},url:()=>offered?.()?.url??null,title:()=>from?.name};
  scene3.add(reader.hit);
  const k={info,text,volumes,shelf,scene:scene3,camera,CAM:B(info.cam),TGT:B(info.tgt),reader,drone:info.drone?drone:null,comms:null,
    routeMap:{turn:{to:(i,now)=>turns.push([i,now])}},display:{read:'READ',inspect:'INSPECT',write:'WRITE',open:'OPEN',catalogue:'CATALOGUE'},
    words:{read:'Read',backToCatalogue:'Return'},...options};
  const rp=new api.RoomPicks(k);
  return {rp,k,reader,drone,events,turns,ready:b=>{closed=b;},open:i=>{open=i;}};
}

async function terminalMesh(source){
  const bytes=source.model('assets-src/writing/room.glb');
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  scene.updateMatrixWorld(true);
  const found=[];
  scene.traverse(m=>{
    if(!m.isMesh)return;
    const data={...m.parent?.userData,...m.userData};
    if(data.fx!=='screen')return;
    assert(!data.em&&!data.grp&&!data.atlas);
    m.userData=data;
    found.push(m);
  });
  assert.equal(found.length,1);
  const [mesh]=found;
  assert.equal(mesh.userData.name,'FX_screen0');
  assert.equal(mesh.geometry.attributes.position.count,4);
  assert.equal(mesh.geometry.index.count,6);
  assert(new Set(mesh.geometry.index.array).size===4&&mesh.geometry.index.array.every(i=>i<4));
  return mesh;
}

function library(source,api,mesh){
  const p=parts(source,'writing',api);
  api.screenPicks(p.rp,[{mesh,screen:0}]);
  api.readingPick(p.rp,p.reader);
  assert.equal(p.rp.picks.length,2);
  assert.equal(p.rp.terminal,p.rp.picks[0]);
  assert.equal(p.rp.reading,p.rp.picks[1]);
  return p;
}

async function resolved(promise,expected){
  let state='pending';
  promise.then(x=>{state=x;});
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(state,expected);
}

async function books(source,api,still,mesh,stats){
  const {rp,reader,events,ready,open,k}=library(source,api,mesh);
  const {volumes}=k;
  assert.equal(volumes.length,5);
  assert.equal(rp.terminal.options.length,volumes.length);
  assert.equal(rp.book(),null);
  assert(!rp.reads(null)&&!rp.reads('')&&!rp.reads('/missing/'));
  const seen=new Map();
  for(const [i,v] of volumes.entries()){
    rp.terminal.onFocus(true);
    assert.equal(rp.terminal.options[i][0],v.title);
    rp.terminal.options[i][1]();
    assert.equal(rp.terminal.current(),i);
    assert.deepEqual(events.at(-1),[still?'bring':'fetch',i]);
    open(i);
    const book=rp.book();
    assert.equal(book.url,v.url);
    assert.equal(rp.terminal.enter(),rp.reading);
    assert.equal(rp.terminal.enterTarget(),k.drone.book());
    assert.equal(book.sheet.parent,k.drone.book());
    assert(book.foot().equals(V()));
    assert(![...seen.values()].includes(book));
    seen.set(i,book);
    rp.terminal.onFocus(false,rp.reading);
    assert.equal(rp.reading.back(),rp.terminal);
    assert.equal(rp.reading.backLabel,'Return');
    assert(rp.reading.live()&&!rp.reading.typing());
    assert(rp.reading.onFocus(true));
    assert(!rp.reading.live()&&rp.reading.typing());
    rp.reading.onFocus(false,rp.terminal);
    assert.equal(reader.offeredBy(),rp.terminal);
    rp.reading.onFocus(false,null);
    assert.equal(reader.offeredBy(),null);
    assert.equal(rp.terminal.current(),-1);
    assert.deepEqual(events.at(-1),['fetch',null]);
    stats.catalogueSelections++;
  }
  for(const [i,first] of volumes.entries())for(const [j,second] of volumes.entries())for(let mask=0;mask<64;mask++){
    const fly=!!(mask&1),software=!!(mask&2),allowed=!!(mask&4),fragment=!!(mask&8),already=!!(mask&16),miss=!!(mask&32);
    open(-1); ready(false);
    const a=rp.read(first.url,true);
    assert.equal(rp.waiting.i,i);
    open(already?j:-1);
    ready(allowed);
    events.length=0;
    const url=second.url+(fragment?'#target':'');
    assert(rp.reads(url));
    const b=rp.read(url,fly,software?0:undefined);
    const immediate=!fly&&software&&allowed;
    assert.equal(rp.waiting?.i,immediate?undefined:j);
    const expected=already?[]:[[!fly||still?'bring':'fetch',j]];
    if(!fly&&software)expected.push(['update',0]);
    assert.deepEqual(events,expected);
    await resolved(a,null);
    if(immediate)stats.inline++;
    else {
      await resolved(b,'pending');
      ready(true);
      if(miss){
        const wrong=(j+1)%volumes.length;
        open(wrong);rp.arrive();
        assert.equal(reader.url(),volumes[wrong].url);
        assert.equal(rp.waiting.i,j);
        await resolved(b,'pending');
        stats.mismatches++;
      }
      open(j);rp.arrive();
      stats.deferred++;
    }
    await resolved(b,rp.reading);
    assert.equal(rp.waiting,null);
    assert.equal(reader.url(),url);
    assert.equal(rp.book(),seen.get(j));
    rp.arrive();assert.equal(rp.waiting,null);
    stats.replacements++;
  }
  for(const [i,v] of volumes.entries()){
    ready(false);open(-1);
    const first=rp.read(v.url,true);
    await resolved(rp.read('/missing/',true),null);
    assert.equal(rp.waiting.i,i);
    rp.call(i);
    await resolved(first,'pending');
    rp.call(null);await resolved(first,null);
    assert.equal(rp.waiting,null);
    stats.cancellations++;
  }
  const missing=parts(source,'writing',api,{reader:null});
  api.screenPicks(missing.rp,[{mesh,screen:0}]);
  assert(!missing.rp.reads(volumes[0].url));
  await resolved(missing.rp.read(volumes[0].url,false,0),null);
  assert.equal(missing.rp.sources.size,0);
  assert.equal(missing.rp.terminal.source,undefined);
}

const finite=v=>v.isVector3&&v.toArray().every(Number.isFinite);
function geometry(k,picks,stats){
  k.scene.updateMatrixWorld(true);
  for(const [w,h] of screens){
    k.camera.aspect=w/h;k.camera.updateProjectionMatrix();
    for(const p of picks){
      const {pos,tgt}=p.pose();
      assert(finite(pos)&&finite(tgt)&&pos.distanceTo(tgt)>.001);
      k.camera.position.copy(pos);k.camera.lookAt(tgt);k.camera.updateMatrixWorld(true);
      const c=tgt.clone().project(k.camera);
      assert(Math.abs(c.x)<1e-6&&Math.abs(c.y)<1e-6&&Math.abs(c.z)<1,JSON.stringify([p.name,c]));
      const outline=p.bounds?.();
      if(outline){
        assert(outline.length>0&&outline.every(finite));
        if(k.info.room==='about'&&p.source){
          const frame=p.source();
          assert.equal(frame.bodies.length,2);
          assert.equal(outline.length,16);
          k.reader.offer(p.source,p);
          const focused=p.bounds();
          assert.equal(focused.length,8);
          for(const point of focused){
            const ndc=point.clone().project(k.camera);
            assert(Math.abs(ndc.x)<=.8100001&&Math.abs(ndc.y)<=.6400001&&Math.abs(ndc.z)<=1);
            stats.framed++;
          }
          k.reader.offer(null);
        }
        stats.outlines++;
      }
      const offer=p.source?.();
      if(offer){
        assert(finite(offer.foot())&&finite(offer.sheet.position));
        assert(offer.sheet.size.every(x=>Number.isFinite(x)&&x>0));
        assert(offer.sheet.quaternion.toArray().every(Number.isFinite));
        stats.sheets++;
      }
      stats.poses++;
    }
  }
}

async function restore(source,api,stats){
  const {rp,k,reader,turns}=parts(source,'experience',api);
  api.readingPick(rp,reader);
  const add=(name,url,station)=>{
    const p=rp.offers({name,station},()=>rp.afloat(url));
    rp.picks.push(p);
    return p;
  };
  const same='/topic/',hash=same+'#top';
  const wall=add('A',hash,0),book=add('B',same,1),second=add('B',hash,2);
  add('C','/portfolio/',3);
  for(const [u,by,p] of [[hash,'A',wall],[hash,'B',second],[same,'B',book],[same,null,wall],[hash,'C',wall],
    [same+'#other','C',wall],['/missing/',null,null],['/portfolio/#top',null,rp.picks[4]]]){
    for(const fly of [true,false]){
      turns.length=0;
      assert(rp.reads(u));
      await resolved(rp.read(u,fly,undefined,by),rp.reading);
      assert.equal(reader.offeredBy(),p);
      assert.equal(reader.url(),u);
      assert.deepEqual(turns,p?[[p.station,!fly]]:[]);
      stats.restores++;
    }
  }
  assert.equal(rp.afloat('/portfolio/#intro').how,'assembly');
  assert.equal(rp.afloat('/blog/').how,'receive');
  const plain=new THREE.Mesh(new THREE.PlaneGeometry(2,1));
  plain.position.y=1;plain.updateWorldMatrix(true,false);
  k.text.screens.list=[{url:same,name:'Panel'},{title:'Notice'}];
  k.text.screens.inspect=false;
  const before=rp.picks.length;
  api.screenPicks(rp,[{mesh:plain,screen:0}]);assert.equal(rp.picks.length,before);
  k.text.screens.inspect=true;
  for(const screen of [0,1,2]){
    api.screenPicks(rp,[{mesh:plain,screen}]);
    const p=rp.picks.at(-1);
    assert.equal(p.verb,screen===0?'READ':'INSPECT');
    assert.equal(p.source?.().url,screen===0?same:undefined);
    assert.equal(p.name,['PANEL','NOTICE',''][screen]);
  }
  geometry(k,rp.picks.slice(before),stats);
}

function materialize(source,api,mesh,identities,stats){
  for(const id of ['writing','lobby','about','projects','experience','comms']){
    const {rp,k,reader}=parts(source,id,api),{info,text,camera}=k;
    assert(!identities.has(rp.picks));identities.add(rp.picks);
    const observe=[],expand=[];
    for(let rep=0;rep<2;rep++){
      if(info.drone)api.screenPicks(rp,[{mesh,screen:0}]);
      if(info.holo)api.holoPick(rp,k.scene,B(info.holo),1.08,3.9,.48,{setExpanded:b=>expand.push(b)},'/portfolio/personal-website/','Arcadia');
      for(const [i,s] of (text.stations??[]).entries()){
        const grp=new THREE.Group(),at=B(info.map.c).add(V(info.map.r,1,0));
        k.scene.add(grp);grp.position.copy(at);
        const target={setExpanded:b=>expand.push(b),page:new THREE.Sprite(),frameCamera(){}};
        api.holoPick(rp,grp,V(0,.42,0),.48,2.9,.3,target,s.url,s.title,{i,at});
      }
      for(const [i,f] of (info.focus??[]).entries())api.exhibitPick(rp,f,i,id);
      if(info.telescope){
        api.telescopePick(rp,(active,zoom)=>observe.push([active,zoom]));
        const lens=rp.picks.at(-1);
        for(const [i,o] of lens.options.entries()){
          o[1]();assert.equal(lens.current(),i);
          assert.deepEqual(observe.at(-1),[true,2**i]);
          lens.onFocus(false);assert.equal(lens.current(),0);assert.deepEqual(observe.at(-1),[false,1]);
          stats.zooms++;
        }
      }
      if(info.comms){
        const hit=new THREE.Mesh(new THREE.PlaneGeometry());
        hit.position.copy(B(info.comms.c));k.scene.add(hit);hit.updateMatrixWorld();
        api.contactPick(rp,{hit,mode:rep?'links':'compose',frame:()=>({size:[2,1],beside:rep>0}),setExpanded(b,c){assert.equal(c,camera);expand.push(b);}},
          text.comms.title);
        const pick=rp.picks.at(-1);
        assert.equal(pick.verb,rep?'OPEN':'WRITE');
        pick.onFocus(true);assert.equal(expand.at(-1),true);
      }
      api.readingPick(rp,reader);
      for(const door of info.doors??[])api.doorPick(rp,id,door);
    }
    for(const p of rp.picks){
      assert(!identities.has(p));identities.add(p);stats.identities++;
      if(p.surface==='projection'){
        p.onFocus(true);assert.equal(expand.at(-1),true);
        if(p.source)assert.equal(reader.offeredBy(),p);
        p.onFocus(false,null);assert.equal(expand.at(-1),false);
      }
    }
    geometry(k,rp.picks,stats);
    if(id==='projects'){
      const inspections=rp.picks.filter(p=>p.inspection);
      assert.equal(inspections.length,10);
      for(const p of inspections){
        const model=p.inspection;
        for(const [w,h] of screens){
          camera.aspect=w/h;
          for(const x of [-100,0,100])for(const y of [-100,0,100]){
            model.reset();assert(model.settled());
            model.move(x,y);
            const {pos,tgt}=model.pose();
            assert(model.settled()&&finite(pos)&&finite(tgt));
            assert(pos.y>=(model.key==='wheel'?2.94:1.7)-1e-10);
            stats.inspections++;
          }
        }
      }
    }
    stats.rooms++;
  }
}

export async function factoryReplay(source){
  const stats=Object.fromEntries(('rooms identities poses outlines framed sheets inspections zooms restores catalogueSelections replacements inline deferred mismatches cancellations').split(' ').map(k=>[k,0]));
  const mesh=await terminalMesh(source),identities=new Set();
  for(const still of [false,true]){
    const api=makePicks(source,still);
    materialize(source,api,mesh,identities,stats);
    await restore(source,api,stats);
    await books(source,api,still,mesh,stats);
  }
  return stats;
}
