// Service machines, reflected room light, contact shadows and timed operations.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { B, DIST, SKIP, uMirror, V, dispose } from '../kit/index.ts';
import type { Look } from './materials.ts';
import { trackDelivery } from './attention.ts';
import { liveSpecPars } from '../reflections.ts';
import fleet from './machines.json';

type Machine = (typeof fleet)[keyof typeof fleet][number];
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const tint: Record<string, number[]> = { lobby: [1.39, 1.29, 1.24], projects: [1.02, 1.05, 1.1], writing: [1.14, .91, .68] };

function enamel(id: string, k: Look) {
  const { shadow, uSunVP, uSunDir, uSunE, visibility, probe, probeU, skyU } = k;
  const daylight = shadow && !SKIP.has('sunlight');
  const probes = probe?.probes?.length;
  return new THREE.ShaderMaterial({
    name: 'Service hardware', vertexColors: true,
    uniforms: { ...probeU, ...skyU, uTint: { value: V(...tint[id]) }, uMirror, uSunVP, uSunDir, uSunE,
      ...(daylight ? { tShadow: { value: shadow.rt.depthTexture } } : {}) },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec2 vSurface;
      varying vec3 vW, vPaint, vN;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vSurface=uv;
        vPaint=color.rgb;
        vW=(modelMatrix*vec4(transformed,1.)).xyz;
        vN=normalize((vec4(transformedNormal,0.)*viewMatrix).xyz);
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`,
    fragmentShader: `
      varying vec3 vW, vPaint, vN;
      varying vec2 vSurface;
      uniform vec3 uTint;
      uniform float uMirror;
      ${probes ? liveSpecPars({ probes, sky: !!skyU, live: false, lights: 0 }) : ''}
      ${daylight ? `uniform mat4 uSunVP; uniform sampler2D tShadow; uniform vec3 uSunDir,uSunE;
        ${visibility}` : ''}
      void main(){
        vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
        float nv=max(0.,dot(N,V));
        float rough=clamp(vSurface.x,.12,1.);
        float metal=clamp(vSurface.y,0.,1.);
        vec3 key=normalize(vec3(-.52,.81,.33));
        float back=max(dot(N,normalize(vec3(.23,.36,-.91))),0.);
        vec3 light=uTint*(.49+.23*N.y+.48*max(0.,dot(N,key)));
        light+=vec3(.55,.71,1.)*back*.38;
        light+=vec3(1.,.87,.75)*max(0.,-N.y)*.19;
        ${daylight ? 'float nl=dot(N,uSunDir); light+=uSunE*max(nl,0.)*windowVisibility(vW,N,nl);' : ''}
        vec3 F0=mix(vec3(.042),vPaint,metal);
        vec3 body=vPaint*light*(1.-.81*metal);
        float sheen=pow(max(dot(N,normalize(V+key)),0.),mix(122.,5.,rough));
        vec3 result=body+F0*sheen*(1.-rough);
        ${probes ? `vec2 split=envAB(rough,nv);
          vec3 reflected=envAlong(vW,reflect(-V,N),rough);
          result+=reflected*max(vec3(0.),F0*split.x+split.y)*uSpecGain;` : 'result+=F0*max(0.,N.y)*.32;'}
        if (vSurface.y>1.1) result=vPaint*vSurface.y;
        gl_FragColor=vec4(result,1.);
        ${DIST}
      }`,
  });
}

function contact(indexer: boolean) {
  const material = new THREE.ShaderMaterial({
    name: 'Chassis contact', transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 p; void main(){ p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; void main(){
      float f=1.-smoothstep(.06,.95,dot(p,p));
      vec2 d=abs(p*vec2(.74,.85))-vec2(${indexer ? '.247' : '.31'},.239);
      float wheels=1.-smoothstep(.022,.131,length(d*vec2(1.,.78)));
      gl_FragColor=vec4(.007,.009,.012,max(.76*f*f,.84*wheels));
    }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.48,1.7), material);
  return mesh;
}

async function loadHardware(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, priority: 'low' });
  if (!response.ok) throw new Error('Machine ' + response.status);
  const bytes = await response.arrayBuffer();
  if (signal.aborted) throw signal.reason;
  return loader.parseAsync(bytes, '');
}

function machine(id: string, who: Machine, scene: THREE.Scene, k: Look, small: boolean, signal: AbortSignal) {
  const [reach, height] = who.extent;
  const center = B(who.foot).add(V(0, id === 'lobby' ? .34 : height/2,0));
  const bounds = new THREE.Sphere(center, Math.hypot(reach,height/2));
  let active: { figure: THREE.Group; mixer: THREE.AnimationMixer; shade: THREE.Mesh | null } | undefined;
  let marker: THREE.Object3D | undefined, base: THREE.Object3D | undefined, glance: ReturnType<typeof trackDelivery> | undefined;
  let loading = false, last = -1, elapsed = 0;
  const bones = new Set<THREE.Skeleton>();
  async function start() {
    loading = true;
    const gltf = await loadHardware(small ? who.far : who.near, signal).catch((error: unknown) => {
      if (signal.aborted) throw error;
      return loadHardware(who.far, signal);
    });
    const figure = gltf.scene;
    figure.traverse(o => { if (o instanceof THREE.SkinnedMesh) bones.add(o.skeleton); });
    if (signal.aborted) {
      dispose(figure);
      for (const skeleton of bones) skeleton.dispose();
      return;
    }
    const mesh = figure.getObjectByProperty('isSkinnedMesh',true);
    if (!(mesh instanceof THREE.SkinnedMesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) {
      dispose(figure);
      for (const skeleton of bones) skeleton.dispose();
      throw new Error('Invalid service equipment');
    }
    const uniform = enamel(id, k);
    figure.name = 'Machine ' + who.name;
    figure.traverse(o => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      if (o.material instanceof THREE.Material) o.material.dispose();
      o.material = uniform;
      o.frustumCulled = false;
      o.layers.enable(1);
    });
    marker = figure.getObjectByName('datum');
    base = figure.getObjectByName('base');
    const optical = who.name === 'indexer' && figure.getObjectByName('head');
    if (optical) glance = trackDelivery(optical);
    const mixer = new THREE.AnimationMixer(figure);
    mixer.clipAction(gltf.animations[0]).play();
    mixer.setTime(elapsed);
    const shade = base ? contact(who.name === 'indexer') : null;
    active = { figure, mixer, shade };
    if (shade && base) {
      shade.position.copy(base.position); shade.position.y += .013;
      shade.quaternion.copy(base.quaternion);
      scene.add(shade);
    }
    scene.add(figure);
  }
  return {
    update(t: number, frustum: THREE.Frustum, eye: THREE.Vector3, delivery?: THREE.Vector3) {
      elapsed = t;
      const visible = frustum.intersectsSphere(bounds) && eye.distanceToSquared(bounds.center) > .36;
      if (!active) {
        if (visible && !loading && !signal.aborted) void start().catch((e: unknown) => {
          if (!signal.aborted) console.warn('The robot is unavailable',e);
        });
        return;
      }
      active.figure.visible = visible;
      if (active.shade) active.shade.visible = visible;
      if (!visible || Math.abs(t-last) < (small ? 1/30 : 1/60) - .001) return;
      glance?.restore();
      active.mixer.setTime(t);
      glance?.follow(t,delivery);
      if (active.shade && base) {
        active.shade.position.copy(base.position);
        active.shade.position.y += .013;
      }
      last = t;
    },
    target() {
      return active?.figure.visible ? marker?.position : undefined;
    },
    stop() {
      if (!active) return;
      active.mixer.stopAllAction();
      active.mixer.uncacheRoot(active.figure);
      for (const skeleton of bones) skeleton.dispose();
    },
  };
}

export function machines(id: string, scene: THREE.Scene, k: Look, camera: THREE.PerspectiveCamera, small: boolean) {
  const signal = new AbortController();
  const frustum = new THREE.Frustum(), transform = new THREE.Matrix4();
  const units = (fleet[id as keyof typeof fleet] ?? []).map(who => machine(id,who,scene,k,small,signal.signal));
  return {
    prepare(eye: THREE.Vector3, target: THREE.Vector3, fov: number) {
      const opening = new THREE.PerspectiveCamera(fov, 16/9, .3, 3000);
      opening.position.copy(eye);
      opening.lookAt(target);
      opening.updateMatrixWorld();
      frustum.setFromProjectionMatrix(transform.multiplyMatrices(opening.projectionMatrix,opening.matrixWorldInverse));
      for (const unit of units) unit.update(0,frustum,eye);
    },
    update(elapsed: number, delivery?: THREE.Vector3) {
      frustum.setFromProjectionMatrix(transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      let target: THREE.Vector3 | undefined;
      for (const unit of units) {
        unit.update(elapsed,frustum,camera.position,delivery);
        target ??= unit.target();
      }
      return target;
    },
    dispose() {
      signal.abort();
      for (const unit of units) unit.stop();
    },
  };
}
