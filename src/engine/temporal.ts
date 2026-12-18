// Camera reprojection and the two colour buffers for antialiasing bright edges in motion.
import * as THREE from 'three';
import { VERT_CLIP } from './kit/index.ts';
import type { Format, Post } from './post.ts';

const FILTER = `
  varying vec2 vUv;
  uniform highp sampler2D tNow, tDepth, tLast;
  uniform vec2 uPixel, uTap;
  uniform mat4 uPrevious;
  uniform float uBlend;
  uniform bool uMultisampled;
  vec3 bounded(vec3 c) {
    const uvec3 exponent = uvec3(0x7f800000u);
    c = any(equal(floatBitsToUint(c) & exponent, exponent)) ? vec3(0.) : clamp(c, 0., 64.);
    return sqrt(c/(c + .58));
  }
  vec3 sampleAt(vec2 uv) {
    if (uTap.x == 0. && uTap.y == 0.) return bounded(texture2D(tNow, uv).rgb);
    vec2 crossTap = vec2(uTap.x, -uTap.y);
    return .25*(bounded(texture2D(tNow, uv + uTap).rgb) + bounded(texture2D(tNow, uv - uTap).rgb)
              + bounded(texture2D(tNow, uv + crossTap).rgb) + bounded(texture2D(tNow, uv - crossTap).rgb));
  }
  vec3 prior(ivec2 q, ivec2 edge) {
    return sqrt(texelFetch(tLast, clamp(q, ivec2(0), edge), 0).rgb);
  }
  vec3 history(vec2 uv, float motion) {
    vec2 pos = uv/uPixel - .5, f = fract(pos);
    ivec2 p = ivec2(floor(pos)), edge = textureSize(tLast, 0) - 1;
    vec3 c00 = prior(p, edge), c10 = prior(p + ivec2(1, 0), edge);
    vec3 c01 = prior(p + ivec2(0, 1), edge), c11 = prior(p + ivec2(1, 1), edge);
    vec3 top = mix(c00, c10, f.x), bottom = mix(c01, c11, f.x);
    vec3 c = mix(top, bottom, f.y);
    if (uMultisampled) {
      vec3 left = mix(c00, c01, f.y), right = mix(c10, c11, f.y);
      vec2 q = (vec2(p) + .5) * uPixel;
      vec3 west = sqrt(texture2D(tLast, vec2(q.x - uPixel.x, uv.y)).rgb);
      vec3 east = sqrt(texture2D(tLast, vec2(q.x + 2.*uPixel.x, uv.y)).rgb);
      vec3 north = sqrt(texture2D(tLast, vec2(uv.x, q.y - uPixel.y)).rgb);
      vec3 south = sqrt(texture2D(tLast, vec2(uv.x, q.y + 2.*uPixel.y)).rgb);
      vec2 k = (.41 + .22*motion)*f*(1. - f);
      c += k.x*mix(2.*left - right - west, 2.*right - left - east, f.x)
         + k.y*mix(2.*top - bottom - north, 2.*bottom - top - south, f.y);
      c = clamp(c, min(min(c00,c10),min(c01,c11)), max(max(c00,c10),max(c01,c11)));
    }
    return bounded(c*c);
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
    float motion = smoothstep(.29, 3.75, v);
    bool tracked = uBlend > 0. && p.w > 0. && all(lessThanEqual(abs(uv - .5), vec2(.5)));
    vec3 old = tracked ? history(uv, motion) : center;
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
    amount *= 1. - (uMultisampled ? .33 : .40) * motion;
    amount *= 1. - .10 * (1. - smoothstep(0., .015, v));
    amount *= 1. - smoothstep(10., 32., v);
    if (!tracked) amount = 0.;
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
    tLast: { value: null as THREE.Texture | null }, uPixel: { value: new THREE.Vector2() }, uTap: { value: new THREE.Vector2() },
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

  setSize(w: number, h: number, outputW = w, outputH = h) {
    const width = Math.max(1, Math.min(w, Math.round(outputW))), height = Math.max(1, Math.min(h, Math.round(outputH)));
    if (this.read.width !== width || this.read.height !== height) {
      this.read.setSize(width, height);
      this.write.setSize(width, height);
      this.reset();
    }
    this.u.uPixel.value.set(1 / width, 1 / height);
    this.u.uTap.value.set(Math.min(.28 / width, 1 / width - 1 / w), Math.min(.28 / height, 1 / height - 1 / h));
  }

  resolve(post: Post, camera: THREE.Camera) {
    const { scene } = post;
    if (!scene.depthTexture) { this.reset(); return scene.texture; }
    const u = this.u;
    u.tNow.value = scene.texture;
    u.uMultisampled.value = post.msaa > 0;
    u.tDepth.value = scene.depthTexture;
    u.tLast.value = this.ready ? this.read.texture : scene.texture;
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
