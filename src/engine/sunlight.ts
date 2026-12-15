// The window sunlight shadow for the live objects of a room.
import * as THREE from 'three';
import { uMirror, DSCALE } from './kit/index.ts';

type ShadowPass = (renderer: THREE.WebGLRenderer) => void;

export function windowShadowPass(target: THREE.WebGLRenderTarget, sun: THREE.Vector3, fixedCasters: boolean, draw: ShadowPass): ShadowPass {
  if (!fixedCasters) return draw;
  const direction = sun.clone();
  let owner: THREE.WebGLRenderer | null = null;
  target.addEventListener('dispose', () => { owner = null; });
  return renderer => {
    if (owner === renderer && direction.equals(sun)) return;
    owner = null;
    draw(renderer);
    direction.copy(sun);
    owner = renderer;
  };
}

export const windowShadow = (unit: number, size: number) => `float windowVisibility(vec3 W,vec3 N,float nl){
  const float unit=${unit.toFixed(8)}, halfWidth=${(unit*size*.5).toFixed(6)};
  const int resolution=${Math.max(1,Math.floor(size))};
  vec3 face=cross(dFdx(W),dFdy(W)); float len2=dot(face,face);
  face=len2>1.e-18?face*inversesqrt(len2):N; if(dot(face,N)<0.)face=-face;
  float incidence=dot(face,uSunDir); if(nl<=0. || incidence<=.0001) return 0.;
  vec3 sp=(uSunVP*vec4(W+face*min(.001,unit*.15),1.)).xyz*.5+.5;
  if(any(lessThanEqual(sp,vec3(0.))) || any(greaterThanEqual(sp,vec3(1.)))) return 0.;
  vec3 right=vec3(uSunVP[0][0],uSunVP[1][0],uSunVP[2][0])*halfWidth;
  vec3 up=vec3(uSunVP[0][1],uSunVP[1][1],uSunVP[2][1])*halfWidth;
  vec2 dz=vec2(dot(face,right),dot(face,up))*(unit/(70.*incidence));
  vec2 tc=sp.xy*float(resolution); float open=0.,z=sp.z-(.0015+unit*.12)/70.;
  vec2 b=tc-1.5, f=fract(b); ivec2 i0=ivec2(floor(b));
  for(int i=0;i<4;i++) for(int j=0;j<4;j++){
    float w=(i==0?1.-f.x:i==3?f.x:1.)*(j==0?1.-f.y:j==3?f.y:1.);
    ivec2 ij=clamp(i0+ivec2(i,j),ivec2(0),ivec2(resolution-1));
    float receiver=z+dot(dz,vec2(ij)+.5-tc);
    open+=w*step(receiver,texelFetch(tShadow,ij,0).r);
  }
  return open/9.;
}`;

export function receiveWindowSun(root: THREE.Object3D, uniforms: Record<string, THREE.IUniform>, visibility: string) {
  const materials=new Set<THREE.MeshStandardMaterial>();
  root.traverse(o=>{const m='material' in o ? o.material : undefined; if(m instanceof THREE.MeshStandardMaterial) materials.add(m);});
  for(const m of materials){
    if(m.transparent){ m.blending=THREE.CustomBlending; m.blendSrc=THREE.SrcAlphaFactor; m.blendDst=THREE.OneMinusSrcAlphaFactor;
      m.blendSrcAlpha=THREE.ZeroFactor; m.blendDstAlpha=THREE.OneFactor; }
    m.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms,{uMirror});
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform mat4 uSunVP; uniform sampler2D tShadow; uniform vec3 uSunDir,uSunE; uniform float uMirror;
        ${visibility}`)
        .replace('#include <lights_fragment_begin>',`#include <lights_fragment_begin>
          vec3 W=cameraPosition+(vec4(geometryPosition,0.)*viewMatrix).xyz;
          vec3 N=normalize((vec4(geometryNormal,0.)*viewMatrix).xyz);
          float open=windowVisibility(W,N,dot(N,uSunDir));
          if(open>0.){
            directLight.direction=(viewMatrix*vec4(uSunDir,0.)).xyz;
            directLight.color=uSunE*(PI*open); directLight.visible=true;
            RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
          }`);
      if(!m.transparent) shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
        `#include <opaque_fragment>\nif(uMirror>.5) gl_FragColor.a=length(geometryPosition)*${DSCALE.toFixed(3)};`);
    };
    m.customProgramCacheKey=()=>`window-sun:${m.transparent}:${DSCALE}:${visibility}`; m.needsUpdate=true;
  }
}
