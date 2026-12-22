// Run unmodified createStation with the site's store, controller, screen math and picking, substituting the renderer and room I/O.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, fn, local, fragment } from './source.mjs';
import { stationFile } from '../proofs/handoff.mjs';
import { contentFile, roomNames } from '../proofs/routes.mjs';

const plain=value=>JSON.parse(JSON.stringify(value));
const V=(...args)=>new THREE.Vector3(...args);
function load(source,path,names,globals={}){
  const nodes=source.tree('src/engine/'+path+'.ts').statements.filter(n=>!ts.isImportDeclaration(n));
  return fragment(nodes,names.split(' '),globals);
}
function harness(source){
  const input=source.tree(stationFile);
  const view=load(source,'kit/view','aimRay coverView tanHalf',{THREE});
  const resolution=load(source,'resolution','canvasRatio modeKey reflectionRatio samplingLimit scaleRange screenRatio automaticResolution softwareRenderer');
  const pick=load(source,'picking','toRect rectOf pickHit tourOrder',{THREE,aimRay:view.aimRay});
  const gov=load(source,'governor','Governor loadRoomMode saveRoomMode');
  const stores=load(source,'readable','store polled');
  const frames=load(source,'reader-frame','readerBounds readerFrame');
  const {sceneScale}=fragment([fn(source.tree('src/engine/frame-pacing.ts'),'sceneScale')],['sceneScale']);
  const Q=new URLSearchParams(),SKIP=new Set();
  let state,denied=0;
  const event=label=>state.trace.push(label);
  class Renderer{
    debug={};
    info={reset(){}};
    capabilities={getMaxAnisotropy:()=>8,maxTextureSize:8192};
    constructor(options){state.canvas=options.canvas;event('renderer');}
    getContext(){return {
      getExtension:name=>({
        EXT_color_buffer_float:state.float,EXT_color_buffer_half_float:state.half,
        WEBGL_debug_renderer_info:{UNMASKED_RENDERER_WEBGL:6},
      })[name],getParameter:n=>n===6?state.soft?'SwiftShader':'GPU':4096,
      isContextLost:()=>false,
    };}
    setDrawingBufferSize(w,h,ratio){state.canvas.width=Math.floor(w*ratio);state.canvas.height=Math.floor(h*ratio);this.ratio=ratio;}
    getPixelRatio(){return this.ratio??1;}
    setRenderTarget(){}
    render(){event('render');}
    dispose(){event('renderer disposed');}
  }
  class Post{
    scene={height:1,width:1};
    constructor(renderer,options){state.options=options;event('post');}
    setMSAA(n){this.msaa=n;}setFXAA(on){this.fxaa=on;}
    setSize(w,h){this.scene.width=w;this.scene.height=h;}
    setKeep(){}setExposure(){}
    render(){event('post pass');}
    renderOffscreen(){event('offscreen');}
    present(){event('present');}
    async precompile(){}
    async precompileBloom(){event('bloom build');if(state.throwBloom)throw Error('compile');}
    dispose(){event('post disposed');}
  }
  class Lighting{
    constructor(){event('lighting');}
    use(){event('use lighting');}
    setLevel(level){this.level=level;}
    setRoom(){}prepass(){}async precompile(){}
    mirror(job){job();}
    dispose(){event('lighting disposed');}
  }
  class Lens{
    clear(){return false;}read(w,h){return [w,h];}set(){}show(){}
  }
  const globals={...view,...resolution,...gov,...stores,...frames,sceneScale,pickHit:pick.pickHit,rectOfPick:pick.rectOf,
    globalThis:{get localStorage(){denied++;throw Error('denied');}},
    toRect:pick.toRect,orderOf:pick.tourOrder,Post,Lighting,THREE:{...THREE,WebGLRenderer:Renderer},GL_ATTRS:{},
    Q,SKIP,V,TURN:{},uTime:{value:0},uPx:{value:0},uMirror:{},DSCALE:1,windowShadow(){},DEV:true,
    num:(k,d)=>Q.has(k)?Number(Q.get(k)):d,getTextureQuality:()=>'auto',compact:()=>state.mobile,
    streamHints:()=>({handheld:state.mobile,deviceMemory:4}),createGpuTimer:()=>({has:false,lost:()=>event('timer lost'),reset(){}}),
    setDistanceScale(x){state.distance=x;},
    createMirror:hdr=>state.mirror=({hdr,rt:{dispose:()=>event('mirror disposed'),setSize(){}},pxPerRad:{},minLod:{},size:new THREE.Vector2()}),
    askedEffects:()=>new Set(state.fx?['light']:[]),postFormat:()=>0,
    frameQueue(gl,present,limit){
      assert.equal(limit,2);state.queue=!!present;
      return {lost:()=>event('queue lost'),discard(){},clear:()=>event('queue clear')};
    },
    reducedMotion:()=>true,Observation:Lens,Instrument:Lens,programsOf:()=>({dispose:()=>event('programs disposed')}),
    cancelAnimationFrame(){},performance:{now:()=>0},console:{warn(){event('warning');}},setFloors(){},renderMirror(){},
    drained:async()=>{},bounded:async job=>{await job;},loadRoom:async(id,info,parts)=>state.load(id,info,parts),
    crane:{pos:V(1,1,0),tgt:V(0,0,-1),fov:66},
  };
  const {createStation}=fragment([local(input,'sleep').parent.parent,fn(input,'createStation')],['createStation'],globals);
  const content=JSON.parse(source.read(contentFile));
  const create=options=>{
    state={trace:[],...options};
    Q.delete('scale');if(state.pin)Q.set('scale','1');
    Q.delete('lightcheck');if(state.inspect)Q.set('lightcheck','');
    SKIP.clear();if(state.skipTemporal)SKIP.add('temporal');if(state.skipBloom)SKIP.add('bloom');
    const canvas={width:1,height:1,style:{},addEventListener(k,callback){assert.equal(k,'webglcontextlost');state.lost=callback;}};
    const station=createStation(canvas,content,{posts:[{url:'/notes/',title:'Notes'}],projects:[{url:'/project/',title:'Project'}]},{});
    state.checkDensities=()=>{
      const factor=2*Math.tan(station.debug.camera.fov*Math.PI/360);
      assert(Math.abs(globals.uPx.value-station.debug.post.scene.height/factor)<1e-9);
      assert(Math.abs(state.mirror.pxPerRad.value-state.mirror.size.y/factor)<1e-9);
    };
    return {station,state};
  };
  return Object.assign(create,{denials:()=>denied});
}

async function initialize(create){
  let deferred=0,rejected=0,lights=0;
  for(let mask=0;mask<512;mask++){
    const bit=i=>!!(mask&(1<<i));
    const [float,half,soft,mobile,fx,pin,skipTemporal,skipBloom,throwBloom]=Array.from({length:9},(_,i)=>bit(i));
    const {station:s,state}=create({float,half,soft,mobile,fx,pin,skipTemporal,skipBloom,throwBloom});
    const hdr=float||half,software=soft&&!pin,lighting=hdr&&fx,bloom=software&&!skipBloom;
    assert.equal(state.distance,hdr?1:.01);
    assert.equal(state.options.hdr,hdr);assert.equal(state.options.packed,float&&!software);
    assert.equal(state.options.temporal,float&&!software&&!skipTemporal);
    assert.equal(state.queue,software);assert.equal(state.options.msaa,mobile||software?0:4);
    assert.equal(!!state.options.effects,lighting);
    assert.equal(state.trace.includes('use lighting'),lighting);
    assert.equal(state.trace.includes('bloom build'),bloom);
    assert.equal(s.debug.gov.fx,!software);
    assert.equal(s.debug.lightFrame,undefined);
    assert.equal(s.debug.modules.kit.DSCALE,1);
    assert.equal(s.debug.volumes().length,0);assert.equal(s.debug.turn,null);
    s.choose(0);s.setContactLinkState(0,false);s.setReaderContentReady(false,0);
    assert.equal(s.debug.renderer.info.autoReset,false);
    assert.equal(s.debug.renderer.debug.checkShaderErrors,true);
    assert.equal(s.debug.mode().hdr,hdr);assert.equal(s.debug.room,null);assert.equal(s.debug.ready(),0);
    assert.equal(s.room.get().status,'loading');assert.equal(s.reader.get().state,'closed');
    assert.equal(s.contact.get().open,false);assert.equal(s.focused.get(),null);assert.equal(s.picks.get().length,0);
    assert.equal(s.gliding.get(),false);assert.equal(s.view.get(),'wide');assert.equal(s.turn,null);
    assert.equal(s.volumesCount,0);assert.equal(s.reads('/notes/'),false);
    assert.equal(s.routeCard(),null);assert.equal(s.rectOf('p1'),null);
    assert.equal(s.contactField(),null);assert.equal(s.contactLinkRect(0),null);
    assert.equal(s.soundPoint(null),null);assert.equal(s.debug.held(),null);
    s.start();state.lost();assert.deepEqual(state.trace.slice(-2),['queue lost','timer lost']);
    s.dispose();
    assert.equal(state.trace.includes('renderer disposed'),!bloom);
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    assert.deepEqual(state.trace.slice(-4),['post disposed','mirror disposed','programs disposed','renderer disposed']);
    assert.equal(state.trace.includes('lighting disposed'),lighting);
    assert.equal(state.trace.includes('warning'),bloom&&throwBloom);
    deferred+=Number(bloom);rejected+=Number(bloom&&throwBloom);lights+=Number(lighting);
  }
  return {settings:512,deferred,rejected,lights};
}

function makeRoom(id,context){
  const scene=new THREE.Scene(),CAM=V(0,0,0),TGT=V(0,0,-1);
  const v={slug:'notes',title:'Notes',url:'/notes/'};
  const props={id,scene,CAM,TGT,CLOSE:CAM.clone(),CLOSE_TGT:TGT.clone(),info:{},exposure:1,light:null,floors:[],
    update(){},dispose(){context.retired.push(id);},volumes:[v],heldVolume:()=>0,
    reads:url=>url===v.url,routeCard:i=>({label:'step '+i}),reader:{frame:()=>({test:1}),
      state:()=>context.open?'open':'closed',url:()=>context.open?v.url:null,title:()=>context.open?v.title:null,
      offeredBy:()=>context.open?props.terminal:null,content:(ready,h)=>{context.content=[ready,h];},revealNow(){context.revealed++;}}};
  function pick(name,opt={}){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(.3,.3,.3),new THREE.MeshBasicMaterial());
    mesh.position.set(0,0,-3);scene.add(mesh);mesh.updateMatrixWorld();
    return {name,mesh,pose:()=>({pos:CAM.clone(),tgt:TGT.clone()}),...opt};
  }
  const reader=pick('Article',{reads:true,url:()=>v.url,title:()=>v.title,back:()=>props.terminal,onFocus:on=>{context.open=on;}});
  const terminal=pick('Library',{current:()=>context.at,enter:()=>context.available?reader:null,enterLabel:'Open',
    options:[['First',()=>{context.at=0;},'A'],['Second',()=>{context.at=1;}]],list:true,
    typing:()=>context.typing,verb:'Read',backLabel:'Back'});
  const door=pick('Door',{door:{label:'Lobby',to:'lobby'},cta:true});
  const group=pick('Destinations',{door:{label:'Wing',stops:[['About','about'],['Experience','experience']]}});
  const exhibit=pick('Paper',{surface:'model',source:()=>({url:'/project/#section'}),inspection:{key:'thing',reset(){}}});
  const stop=pick('Map',{station:0,steady:true,live:()=>true});
  const contact=pick('Contact',{click:()=>null,aside:true,cue:{pointer:'press',touch:'tap'}});
  const thing=pick('Thing'),hidden=pick('Invisible',{live:()=>false});
  const choices=[door,group,terminal,exhibit,stop,contact,thing];
  Object.assign(props,{picks:[...choices,reader,hidden],terminal,read:async url=>url===v.url?reader:null,
    drone:thing.mesh,comms:{expanded:()=>true,links:()=>[{label:'Git',url:'/project/'}],area:()=>false,
      field:()=>['surface',.1,.2,.4,.5],linkRect:i=>i===0?[.25,.5,.5,.25]:null,
      setLinkState:(i,on)=>{context.style=[i,on];}},
    turn:{angle:()=>context.angle,grab:()=>context.angle,drag:x=>{context.angle=x;},release:(v,l)=>{context.release=[v,l];},
      step:d=>{context.angle+=d;},moving:()=>false,grip:(camera,h)=>camera.isPerspectiveCamera?h:-1},
  });
  return props;
}

async function exercise(create){
  let pairs=0,views=0,focuses=0,previews=0,sound=0,books=0,turns=0;
  for(const first of roomNames)for(const second of roomNames){
    const context={retired:[],open:false,at:0,available:false,typing:false,angle:0,revealed:0};
    const {station:s,state}=create({load(id,info,args){
      assert.equal(args.titleOf('/project/'),'Project');
      assert.equal(args.view().length,2);
      args.onProgress(.25);
      return makeRoom(id,context);
    },float:true,inspect:true});
    const W=first==='writing'?720:1200,H=800;
    s.resize(W,H,1);
    const notified=[];
    const unsubscribe=s.room.subscribe(r=>notified.push([r.id,r.status,r.progress]));
    await s.enter(first);state.checkDensities();
    assert.equal(s.room.get().id,first);assert.equal(s.room.get().status,'ready');
    assert.deepEqual(notified.at(-1),[first,'ready',1]);
    const all=s.picks.get(),ids=all.map(p=>p.id);
    const room=s.debug.room;
    assert.equal(typeof s.debug.lightFrame,'function');
    const trace=[],old=room.update;
    room.update=t=>trace.push(t);
    s.debug.lightFrame([0,0,0],[0,0,-1],42);
    assert.deepEqual(trace,[42]);assert.equal(state.trace.at(-1),'post pass');
    const len=state.trace.length;
    room.update=()=>{throw Error('light-test');};
    assert.throws(()=>s.debug.lightFrame([0,0,0],[0,0,-1],43),/light-test/);
    assert.equal(state.trace.length,len);
    room.update=old;
    s.debug.setFocus(null);assert.equal(s.focused.get(),null);
    s.pointer(W/2,H/2,'mouse',{scene:true,at:1000});
    assert.equal(state.canvas.style.cursor,'pointer');
    s.pointer(-W,-H,'mouse',{scene:true,at:1200});
    assert.equal(state.canvas.style.cursor,'');s.pointerGone();
    assert.deepEqual([...ids],['p1','p2','p3','p4','p5','p6','p7']);
    assert.deepEqual(Array.from(all,x=>x.kind),['door','door','terminal','exhibit','station','contact','thing']);
    assert.deepEqual([...all[1].stops],['about','experience']);
    assert.equal(all[0].cta,true);assert.equal(all[5].cue.touch,'tap');
    assert.equal(all[3].headline,'Project');assert.equal(all[3].path,'/project/#section');
    for(const [i,id] of ids.entries()){
      s.focus(id,{travel:false,now:true});
      const f=s.focused.get();
      assert.equal(f.pick,id);assert.equal(f.name,all[i].name);
      assert.equal(f.rotatable,i===3);assert.equal(f.aside,i===5);
      assert.equal(f.steady,i===4);
      assert.equal(f.list,i===2);assert.equal(f.retrieving,i===2);assert.equal(f.canRead,i===2);
      assert.equal(f.offeredPath,i===2?'/notes/':i===3?'/project/#section':undefined);
      assert.equal(f.ways.length,i===0?1:i===1?2:0);
      if(i===0)assert.deepEqual(plain(f.ways),[{label:'ENTER Lobby',to:'lobby'}]);
      if(i===1)assert.equal(f.ways[1].label,'Experience');
      if(i===2)assert.deepEqual(plain(f.options),[{label:'First',sub:'A'},{label:'Second'}]);
      if(i===4)assert.equal(s.routeCard().label,'step 0');
      else assert.equal(s.routeCard(),null);
      assert.deepEqual(s.picks.get().map(p=>p.id),[...ids]);
      assert.equal(s.gliding.get(),false);
      const rect=s.rectOf(id);assert(rect&&rect.width>0&&rect.height>0);
      const point=s.soundPoint(id);assert.equal(point.length,3);assert(point.every(Number.isFinite));
      sound++;focuses++;
    }
    assert.equal(s.soundPoint(null).length,3);assert.equal(s.soundPoint('unknown'),null);
    s.debug.room.drone.visible=false;assert.equal(s.soundPoint(null),null);
    s.debug.room.drone.visible=true;
    assert.equal(s.volumesCount,1);assert(s.reads('/notes/'));assert(!s.reads('/other/'));
    assert.deepEqual(plain(s.debug.volumes()),[{slug:'notes',title:'Notes'}]);assert.equal(s.debug.held(),'notes');
    assert.equal(s.contact.get().links.length,1);assert.equal(s.contact.get().open,true);
    assert.equal(s.contactField().image,'surface');assert.equal(s.contactField().rect.width,.4*W);
    assert.equal(s.contactLinkRect(0).bottom,.75*H);assert.equal(s.contactLinkRect(1),null);
    s.setContactLinkState(0,true);assert.deepEqual(context.style,[0,true]);
    s.setReaderContentReady(true,42);assert.deepEqual(context.content,[true,42]);
    s.setCovered('reader',null);s.jump();s.readerScrollTo();
    assert.equal(s.frameOf('reader').test,1);
    assert.deepEqual(s.annotations(),[W,H]);assert.deepEqual(s.clockView(),[W,H]);
    const t=s.turn;
    assert(t.usable()&&!t.moving());assert.equal(t.grip(),H);assert.equal(t.grab(),0);
    t.drag(2);t.release(.5,-1);t.step(-1);assert.equal(t.angle(),1);assert.deepEqual(context.release,[.5,-1]);
    assert.equal(s.debug.turn.grip(),H);turns++;
    s.focus(ids[2],{travel:false});
    s.choose(-1);s.choose(2);assert.equal(s.focused.get().current,0);
    s.choose(1);assert.equal(s.focused.get().current,1);assert(!s.focused.get().canRead);
    s.choose(0);assert(s.focused.get().retrieving);
    s.previewRead(first,'/notes/#part');
    assert.equal(s.reader.get().opening,first);assert.equal(s.reader.get().phone,W<=720);
    assert.equal(s.reader.get().title,'Notes');assert.equal(s.frameOf('reader').reveal,1);
    s.previewRead(first,null);assert.equal(s.reader.get().state,'closed');
    previews++;
    context.available=true;
    assert(s.focused.get().canRead&&!s.focused.get().retrieving);assert(s.read(ids[2]));
    assert.equal(s.reader.get().source,'Library');assert.equal(s.reader.get().url,'/notes/');
    assert(s.focused.get().reads&&!s.turn.usable());
    s.closeReader();assert(!s.focused.get().reads);
    context.available=false;
    assert(s.read());await Promise.resolve();await Promise.resolve();await Promise.resolve();
    assert(s.focused.get().reads);s.closeReader();books+=2;
    for(const v of ['wide','close']){s.setView(v,{now:true});assert.equal(s.view.get(),v);views++;}
    s.back();assert.equal(s.focused.get(),null);
    await s.enter(second);pairs++;
    assert.equal(s.room.get().id,second);
    assert.equal(context.retired.length,Number(first!==second));
    const after=s.picks.get().map(p=>p.id);
    assert.equal(after.length,ids.length);
    for(const id of ids){
      assert.equal(after.includes(id),first===second);
      if(first!==second){s.focus(id,{travel:false});assert.equal(s.focused.get(),null);assert.equal(s.rectOf(id),null);}
    }
    unsubscribe();s.dispose();assert.equal(context.retired.length,1+Number(first!==second));
  }
  return {pairs,views,focuses,previews,sound,books,turns,lightFrames:pairs*2,pointerMoves:pairs*2};
}

export async function stationApiReplay(source){
  const create=harness(source);
  const results={...await initialize(create),...await exercise(create)};
  assert(create.denials()>0);
  return {...results,deniedStorageReads:create.denials()};
}
