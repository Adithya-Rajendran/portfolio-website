// Actual room texture methods, Three.js resources and queue with controllable renderer and platform calls.
import * as THREE from 'three';
import { ts, fragment } from './source.mjs';

export const format=THREE.RGBA_ETC2_EAC_Format;
export const waitJobs=()=>new Promise(resolve=>setImmediate(resolve));
export const tag=0x9278;
export function image(levels=2,rgba=false,seed=1){
  const mipmaps=Array.from({length:levels},(_,i)=>{
    const w=Math.max(1,8>>i);
    const bytes=rgba?w*w*4:Math.ceil(w/4)**2*16;
    return {width:w,height:w,data:new Uint8Array(bytes).fill(seed+i)};
  });
  const h=new THREE.CompressedTexture(mipmaps,8,8,rgba?THREE.RGBAFormat:format);
  h.minFilter=THREE.LinearMipmapLinearFilter;
  return h;
}
export function textureSandbox(source,overrides={}){
  const nodes=path=>source.tree(path).statements.filter(n=>!ts.isImportDeclaration(n)&&!ts.isExportDeclaration(n));
  const parts=['uploads','progress','bundles','textures'].flatMap(n=>nodes('src/engine/room/'+n+'.ts'));
  const properties=new WeakMap(),released=new Map();
  const caps={maxTextureSize:8192},logs={writes:[],bindings:[],lod:[],warnings:[],errors:[],progress:[],initialized:[]};
  class WebGLTexture{}
  const gl={TEXTURE_MIN_LOD:0x813a,compressedTexSubImage2D(...a){logs.writes.push(a);},compressedTexSubImage3D(...a){logs.writes.push(a);},
    texParameterf(...a){logs.lod.push(a);}};
  const track=t=>{
    if(!released.has(t)){
      released.set(t,0);
      t.addEventListener('dispose',()=>released.set(t,released.get(t)+1));
    }
    return t;
  };
  const renderer={capabilities:caps,properties,extensions:{get:name=>name==='WEBGL_compressed_texture_etc'?{COMPRESSED_RGBA8_ETC2_EAC:tag}:null},
    getContext:()=>gl,state:{bindTexture:(...a)=>logs.bindings.push(a)},
    initTexture(t){
      track(t);logs.initialized.push(t);
      if(!properties.has(t))properties.set(t,{__webglTexture:new WebGLTexture()});
      if(t.source.dataReady)t.onUpdate?.(t);
    }};
  const state={quality:'auto',time:0,compact:false,early:false,hidden:false,save:false};
  const phases={CH_AT:[0,1,2],CH0:0,skySources:[0,1,2],skyAt:()=>[0,1,.5],settle(){}};
  class StreamingPolicy{
    target=1;uploadBytes=65536;parallel=1;assessing=false;rgba=false;
    constructor(hints){this.hints=hints;}
    begin(){}end(){}frame(){}state(){return {target:this.target};}
  }
  const globals={THREE,WebGLTexture,AbortController,StreamingPolicy,compact:()=>state.compact,num:(_k,d)=>d,
    performance:{now:()=>state.time,getEntriesByType:()=>[],getEntriesByName:()=>[]},
    console:{warn:(...a)=>logs.warnings.push(a),error:(...a)=>logs.errors.push(a)},
    getTextureQuality:()=>state.quality,navigator:{get connection(){return {saveData:state.save};}},
    document:{get hidden(){return state.hidden;},documentElement:{classList:{contains:()=>false}}},
    startSmall:()=>state.early,streamHints:maxSize=>({maxSize,connection:{get saveData(){return state.save;}}}),
    B:a=>new THREE.Vector3(...a),DEV:false,CH_FIXED:null,uTime:{value:0},smallKTX2:(b)=>b,...overrides};
  const api=fragment(parts,['RoomTextures','TextureSource','UploadQueue','predictTextures','transferOrigin','saveData','why','startKTX2','drop'],globals);
  const instance=(info={},loader={parse:(_b,ok)=>ok(track(image()))},name='lobby')=>new api.RoomTextures(name,'assets/'+name,info,loader,
    renderer,new THREE.PerspectiveCamera(50,1,.1,500),8,x=>logs.progress.push(x),phases);
  return {...api,instance,renderer,gl,logs,phases,state,track,released,properties};
}
