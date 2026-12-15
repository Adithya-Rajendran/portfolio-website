// Camera reprojection and the two colour buffers for antialiasing bright edges in motion.
import * as THREE from 'three';
import { VERT_CLIP } from './kit/index.ts';
import type { Format, Post } from './post.ts';

const FILTER = `
  varying vec2 vUv;
  uniform highp sampler2D tNow, tDepth, tLast;
  uniform vec2 uPixel;
  uniform mat4 uPrevious;
  uniform float uBlend;
  uniform bool uMultisampled;
  vec3 bounded(vec3 c) {
    const uvec3 exponent = uvec3(0x7f800000u);
    c = any(equal(floatBitsToUint(c) & exponent, exponent)) ? vec3(0.) : clamp(c, 0., 64.);
    return sqrt(c/(c + .58));
  }
  vec3 sampleAt(vec2 uv){ return bounded(texture2D(tNow, uv).rgb); }
  vec3 history(vec2 uv) {
    vec2 xy = uv/uPixel - .5, f = fract(xy), mid = xy - f + .5;
    vec2 a = -.5*f*(1. - f)*(1. - f);
    vec2 d = -.5*f*f*(1. - f);
    vec2 bc = 1. - a - d;
    vec2 c = f*(.5 + f*(2. - 1.5*f));
    vec2 q = (mid + c/bc)*uPixel;
    vec3 middle = bounded(texture2D(tLast, q).rgb);
    vec2 lo = (mid - 1.)*uPixel, hi = (mid + 2.)*uPixel;
    vec3 x0 = bounded(texture2D(tLast, vec2(lo.x, q.y)).rgb);
    vec3 x1 = bounded(texture2D(tLast, vec2(hi.x, q.y)).rgb);
    vec3 y0 = bounded(texture2D(tLast, vec2(q.x, lo.y)).rgb);
    vec3 y1 = bounded(texture2D(tLast, vec2(q.x, hi.y)).rgb);
    return middle + .85*(a.x*(x0 - middle) + d.x*(x1 - middle) + a.y*(y0 - middle) + d.y*(y1 - middle));
  }
  void main() {
    vec3 center = sampleAt(vUv);
    vec3 north = sampleAt(vUv + vec2(0., uPixel.y)), south = sampleAt(vUv - vec2(0., uPixel.y));
    vec3 east = sampleAt(vUv + vec2(uPixel.x, 0.)), west = sampleAt(vUv - vec2(uPixel.x, 0.));
    vec3 lo = min(center, min(min(north,south), min(east,west)));
    vec3 hi = max(center, max(max(north,south), max(east,west)));
    vec3 width = hi - lo;
    vec4 p = uPrevious * vec4(vec3(vUv, texture2D(tDepth, vUv).r)*2. - 1., 1.);
    vec2 uv = .5 + .5*p.xy/max(p.w, .00001);
    float v = length((vUv - uv)/uPixel);
    vec3 old = uMultisampled ? history(uv) : bounded(texture2D(tLast, uv).rgb);
    vec3 last = clamp(old, lo - .006, hi + .006);
    float edge = smoothstep(.03, .4, max(width.x, max(width.y, width.z)));
    if (!uMultisampled) {
      vec3 gx = abs(east - west), gy = abs(north - south);
      float x = gx.r + gx.g + gx.b, y = gy.r + gy.g + gy.b;
      vec3 axis = mix(east + west, north + south, (x + .06)/(x + y + .12));
      center = mix(center, axis*.5, .32*edge);
    }
    float reject = smoothstep(.09, .25, length(old - last));
    float amount = uBlend * mix(.67, .91, edge) * (1. - reject);
    amount *= 1. - .46 * smoothstep(.29, 3.75, v);
    amount *= 1. - smoothstep(10., 32., v);
    if(p.w <= 0. || any(greaterThan(abs(uv - .5), vec2(.5)))) amount = 0.;
    vec3 fused = clamp(mix(center, last, amount), 0., .9955);
    fused *= fused;
    gl_FragColor = vec4(.58*fused/max(1. - fused, .001), 1.);
  }`;

export class Temporal {
  private previous = new THREE.Matrix4();
  private current = new THREE.Matrix4();
  private ready = false;
  private read: THREE.WebGLRenderTarget;
  private write: THREE.WebGLRenderTarget;
  private readonly u = {
    tNow: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null },
    tLast: { value: null as THREE.Texture | null }, uPixel: { value: new THREE.Vector2() },
    uPrevious: { value: new THREE.Matrix4() }, uBlend: { value: 0 }, uMultisampled: { value: true },
  };
  readonly material = new THREE.ShaderMaterial({
    vertexShader: VERT_CLIP, fragmentShader: FILTER, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false,
  });

  constructor(format: Format) {
    const target = () => new THREE.WebGLRenderTarget(2, 2, { ...format, depthBuffer: false, generateMipmaps: false });
    this.read = target(); this.write = target();
    this.read.texture.name = this.write.texture.name = 'temporal';
  }

  reset() { this.ready = false; }

  resolve(post: Post, camera: THREE.Camera) {
    const { scene } = post;
    if (!scene.depthTexture) { this.reset(); return scene.texture; }
    if (scene.width !== this.read.width || scene.height !== this.read.height) {
      this.read.setSize(scene.width, scene.height);
      this.write.setSize(scene.width, scene.height);
      this.reset();
    }
    const u = this.u;
    u.tNow.value = scene.texture;
    u.uMultisampled.value = post.msaa > 0;
    u.tDepth.value = scene.depthTexture;
    u.tLast.value = this.ready ? this.read.texture : scene.texture;
    u.uPixel.value.set(1 / scene.width, 1 / scene.height);
    this.current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uPrevious.value.multiplyMatrices(this.previous, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.uBlend.value = this.ready ? 1 : 0;
    post._pass(this.material, this.write);
    this.previous.copy(this.current);
    this.ready = true;
    const next = this.read; this.read = this.write; this.write = next;
    return this.read.texture;
  }

  dispose() {
    this.reset();
    this.material.dispose();
    this.read.dispose();
    this.write.dispose();
    this.u.tNow.value = this.u.tDepth.value = this.u.tLast.value = null;
  }
}
