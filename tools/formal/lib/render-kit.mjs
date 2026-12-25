// Native Three cameras, render targets and materials with observable synchronous renderer calls.
import * as THREE from 'three';
import { ts, fragment, fn } from './source.mjs';
import { materialKit } from './material-kit.mjs';

export function renderKit(source){
  const kit=materialKit(source),uPx={value:2};
  const nodes=path=>source.tree(path).statements.filter(n=>!ts.isImportDeclaration(n));
  const log=[],freed=new Map(),targets=[];
  const state={face:2,mip:1,alpha:.625,original:new THREE.WebGLRenderTarget(2,2),fault:'',count:0,cubes:0};
  let target=state.original;
  const tracked=(value,kind)=>{
    targets.push([kind,value]);freed.set(value,0);
    value.addEventListener('dispose',()=>{freed.set(value,1+freed.get(value));log.push(kind+' released');});
  };
  class Atlas extends THREE.WebGLRenderTarget{constructor(...a){super(...a);tracked(this,'atlas');}}
  class Cube extends THREE.WebGLCubeRenderTarget{constructor(...a){super(...a);tracked(this,'cube');}}
  class PMREMGenerator {
    constructor(){log.push('generator');}
    fromCubemap(){log.push('convert');if(state.fault==='convert')throw new Error('convert');return new THREE.WebGLRenderTarget(1,1);}
    dispose(){log.push('retire');}
  }
  const renderer={properties:new WeakMap(),info:{reset(){}},autoClearColor:true,xr:{enabled:true},coordinateSystem:THREE.WebGLCoordinateSystem,
    getRenderTarget:()=>target,getActiveCubeFace:()=>state.face,getActiveMipmapLevel:()=>state.mip,getClearAlpha:()=>state.alpha,
    setRenderTarget(value,face=0,mip=0){
      target=value;state.face=face;state.mip=mip;log.push('target');
      if(value!==state.original&&state.fault==='bind')throw new Error('bind');
    },
    setClearAlpha(x){state.alpha=x;log.push('alpha');if(x===0&&state.fault==='clear')throw new Error('clear');},
    render(node,cam){
      state.count++;log.push('render');
      if(cam.parent?.isCubeCamera||cam.parent instanceof THREE.CubeCamera)state.cubes++;
      state.during?.(node,cam,target);
      if(state.fault==='render'||state.fault===state.count)throw new Error('draw');
    }};
  const three={...THREE,WebGLCubeRenderTarget:Cube,WebGLRenderTarget:Atlas,PMREMGenerator};
  const {programsOf}=fragment(nodes('src/engine/programs.ts'),['programsOf'],{THREE:three});
  const {cubeLayout}=fragment(nodes('src/engine/cube-uv.ts'),['cubeLayout'],{THREE:three});
  const reflections=fragment(nodes('src/engine/reflections.ts'),['probeEnvironment','prepareProbe','reflectEye','chartReflection'],
    {THREE:three,cubeLayout,programsOf,uPx});
  const {RoomFrame}=fragment(nodes('src/engine/room/frame.ts'),['RoomFrame'],{THREE:three,B:kit.B,programsOf});
  const {windowShadowPass}=fragment([fn(source.tree('src/engine/sunlight.ts'),'windowShadowPass')],['windowShadowPass']);
  const camera=new THREE.PerspectiveCamera();
  const {basePass}=fragment([fn(source.tree('src/engine/station.ts'),'basePass')],['basePass'],{renderer,camera,SKIP:new Set()});
  return {kit,camera,RoomFrame,basePass,windowShadowPass,cubeLayout,...reflections,renderer,uPx,log,targets,freed,state};
}
