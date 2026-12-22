// Fault injection between texture prediction and the release block of loadRoom.
import assert from 'node:assert/strict';
import { fn, local, one, method, ts, fragment } from './source.mjs';
import { controllers } from '../proofs/handoff.mjs';
import { observableFile } from '../proofs/observable.mjs';
import { progressFile } from '../proofs/progress.mjs';
import { textureFile } from '../proofs/layout.mjs';

export const assemblyFile='src/engine/room/index.ts',infoFile='src/engine/room/info.ts';

export async function assemblyReplay(source,rooms){
  const {engine,known}=controllers(source),textures=source.tree(textureFile),store=source.tree(observableFile);
  const progress=one(source.tree(progressFile),ts.isClassDeclaration,'RoomProgress');
  const forward=one(textures,n=>ts.isNewExpression(n)&&n.expression.getText()==='RoomProgress','progress callback');
  const load=fn(source.tree(assemblyFile),'loadRoom');
  const info=JSON.parse(source.read('assets-src/about/scene.json'));
  assert(info.telescope&&info.portal);
  const sky=local(fn(source.tree('src/engine/room/materials.ts'),'createLook'),'skyTex');
  assert.equal(sky.initializer.getText(),"info.portal ? bakeTex('backdrop', 4) : null");
  const gate=Promise.withResolvers(),imports=[],injected=new Error('Injected failure of the eyepiece import');
  const require=path=>{imports.push(path);if(path==='./eyepiece.ts')throw injected;throw new Error('Unexpected import '+path);};
  const body=[
    'async function run(){',
    'const noop=()=>{}, content={rooms}, still=true, software=true, SKIP=new Set(), DEV=false,',
    '  queue={clear:noop},releaseProbe=noop,setFocus=noop,renderer={},camera={},mirror={},maxAniso=4;',
    'let room=null,busy=false,warming=false,ahead=null,lighting=null,crop,pausedStudy,renderTime,renderStart,steeringUntil,',
    '  moving,steeringFrame,preview,requestedPreview,intro,clearance,manager,job,disposedScene=0,transfers=0;',
    'const controller=new AbortController(), signal=controller.signal;',
    'const roomState=store({id:null,status:"empty",progress:0}), updates=[];',
    'roomState.subscribe(s=>updates.push([s.status,s.progress]));',
    'const startKTX2=noop, roomFiles=async()=>({info,model:{},shadowSize:1024}), Phases=class{},',
    '  thingsCode=async()=>[],coverPainter=async()=>()=>({dispose:noop}),loadModel=async()=>({scene:{}}),',
    '  GLTFLoader=class{setMeshoptDecoder(){return this;}},MeshoptDecoder={},',
    '  THREE={Scene:class{userData={};updateMatrixWorld(){}},Color:class{}},',
    '  B=()=>({normalize(){return this;},clone(){return this;}}),',
    '  bakeTex=()=>({}),createLook=()=>({skyTex:'+sky.initializer.getText()+'}),glassMat=noop,',
    '  roomVolumes=()=>({}),num=(_,n)=>n,compact=()=>false,dressModel=()=>({}),buildSky=noop,',
    '  addThings=async()=>({}),RoomPicks=class{},screenPicks=noop,exhibitPick=noop,',
    '  dispose=()=>{disposedScene++;},transferOrigin=()=>"network",fetch=()=>gate.promise;',
    'class RoomTextures {',
    '  disposed=false;streaming=false;abort=new AbortController();cache=new Map();',
    '  policy={begin(){transfers++;},end(){transfers--;}};',
    '  constructor(id,base,info,loader,renderer,camera,maxAniso,onProgress){manager=this;this.progress='+forward.getText()+';}',
    '  predict(){job=this.fetchUrl("test-texture",64);}',
    '  dispose(){this.disposed=true;this.abort.abort();} forget(){} focus(){} frame(){}',
    method(textures,'fetchUrl').getText(),
    '}',
    'const '+known.getText()+';',
    load.getText().replace(/^export\s+/,''),engine.getText(),
    'let failure;try{await enter("about",{signal});}catch(e){failure=e;}',
    'if(failure!==injected)throw failure??Error("Missing import failure");',
    'const before=roomState.get(), unfinished=transfers, active=!manager.disposed;',
    'gate.resolve({ok:true,body:null,arrayBuffer:async()=>new ArrayBuffer(64)});',
    'await job;',
    'return {before:before.status,after:roomState.get().status,active,unfinished,transfers,disposedScene,busy,updates};',
    '}',
  ].join('\n');
  const api=fragment([progress,...['same','emitter','store'].map(n=>fn(store,n)),fn(source.tree(infoFile),'isRoomWords')],
    ['run'],{rooms,info,gate,AbortController,performance,injected,require},body,ts.ModuleKind.CommonJS);
  const actual=JSON.parse(JSON.stringify(await api.run()));
  assert.deepEqual(imports,['./eyepiece.ts']);
  assert.deepEqual(actual,{before:'failed',after:'loading',active:true,unfinished:1,transfers:0,disposedScene:0,busy:false,
    updates:[['loading',0],['loading',0.08],['loading',0.23],['failed',0.23],['loading',0.83]]});
  return actual;
}
