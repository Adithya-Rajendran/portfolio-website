// Telescope view, aperture, magnification and pointer tracking.
import * as THREE from 'three';
import type { TexUniform } from './textures.ts';
import type { RoomOptions } from './info.ts';
import { still } from './phases.ts';
import { uTime } from '../kit/index.ts';

export function createEyepiece(sky: TexUniform, version: number, { view, pointer }: Pick<RoomOptions, 'view' | 'pointer'>) {
  const pan = new THREE.Vector2(), target = new THREE.Vector2();
  const size = new THREE.Vector2(), angle = { value: 1 }, iris = { value: 0 }, detail = { value: 0 };
  const field: THREE.IUniform<THREE.Texture | null> = { value: null };
  const glass = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { sky, field, iris, size: { value: size }, detail, angle, pan: { value: pan }, time: still ? { value: 0 } : uTime },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }
    `,
    fragmentShader: `
      uniform sampler2D field, sky;
      uniform float iris, detail, angle, time;
      uniform vec2 size, pan;
      varying vec2 vUv;
      float line(float d, float w) {
        return 1. - smoothstep(w, w + max(fwidth(d), .001), abs(d));
      }
      void main() {
        float aperture = min(size.x * .475, size.y * .369);
        vec2 p = (vUv - .5) * size / aperture;
        p.y -= clamp((size.x / size.y - 1.3) * .04, -.018, .04);
        float r = length(p), sweep = atan(p.y, p.x);
        vec2 drift = vec2(sin(time * .073), cos(time * .063)) * .008;
        vec2 ray = p * .459 / angle + drift + mix(vec2(0.), vec2(.015, .062) + pan, smoothstep(1., 2.48, angle));
        vec3 farView = texture2D(sky, vec2(.488, .495) + ray * .318).rgb;
        vec3 nearView = texture2D(field, clamp(.5 + ray, .001, .999)).rgb;
        vec3 radiation = (exp2(nearView * 11.) - 1.) / 2048.;
        vec3 c = mix(farView * farView, radiation, detail) * 11.;
        c /= 1. + .39 * max(c.r, max(c.g, c.b));
        c *= 1. - .19 * smoothstep(.66, 1., r);
        vec3 ice = vec3(.46, .813, 1.);
        vec3 amber = vec3(1., .526, .175);
        float ring = 1. - smoothstep(.987, .997, r);
        vec3 surround = vec3(.002, .004, .008) + ice * .013 * exp(-abs(1. - r) * 13.);
        c = mix(surround, c, ring);
        float tick = abs(sin(60. * sweep));
        float major = 1. - smoothstep(.04, .09, abs(sin(sweep * 6.)));
        float scale = (1. - smoothstep(.07, .24, tick)) * step(.976 - .024 * major, r) * step(r, .993);
        c += ice * (.37 * line(r - 1., .0012) + .074 * line(r - 1.039, .001) + .35 * scale);
        c += amber * major * line(r - 1.017, .004);
        vec2 a = abs(p);
        float crosshair = line(min(a.x, a.y), .00084) * smoothstep(.037, .043, r) * (1. - smoothstep(.14, .15, r));
        c += ice * .31 * (crosshair + .54 * line(r - .04, .001));
        gl_FragColor = vec4(c, iris);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), glass);
  mesh.name = 'Eyepiece'; mesh.renderOrder = 10; mesh.frustumCulled = false; mesh.visible = false;
  let start = 0, loaded = 0, active = false, power = 1, last = 0, closed = false;
  let request: THREE.Texture | undefined;

  function observe(on: boolean, zoom: number) {
    const now = uTime.value;
    if (on && !active) { start = now; last = now; angle.value = 1; pan.set(0, 0); }
    active = on; power = zoom;
    if (!on) { last = now; if (still) { mesh.visible = false; iris.value = 0; } return; }
    if (!request) {
      request = new THREE.TextureLoader().load(`/assets/about/tex/eyepiece.webp?v=${version}-log`, (map) => {
        if (closed) { map.dispose(); return; }
        loaded = uTime.value; field.value = map;
      }, undefined, () => { request?.dispose(); request = undefined; });
    }
  }
  const radius = () => Math.min(size.x * .475, size.y * .369);
  function contains(x: number, y: number) {
    const r = radius(), offset = THREE.MathUtils.clamp((size.x / size.y - 1.3) * .04, -.018, .04);
    return Math.hypot(x - size.x / 2, y - size.y / 2 + r * offset) <= r;
  }
  function update(t: number) {
    if (!active) {
      if (mesh.visible) {
        iris.value = Math.max(0, iris.value - Math.max(0, t - last) * 4.5);
        mesh.visible = iris.value > 0; last = t;
      }
      return;
    }
    size.set(...view());
    const cursor = pointer();
    if (cursor && power > 1) {
      const limit = (d: number) => THREE.MathUtils.clamp(d / radius(), -1, 1);
      target.set(.291 * limit(cursor[0] - size.x / 2), .272 * limit(size.y / 2 - cursor[1]));
    }
    else target.set(0, 0);
    pan.lerp(target, still ? 1 : 1 - Math.exp(-Math.max(0, t - last) * 5));
    const smooth = THREE.MathUtils.smoothstep;
    iris.value = still ? 1 : smooth(t - start, .38, .88);
    mesh.visible = iris.value > 0;
    detail.value = field.value ? (still ? 1 : smooth(t - loaded, 0, .55)) : 0;
    angle.value = still ? power : THREE.MathUtils.damp(angle.value, power, 8, Math.max(0, t - last));
    last = t;
  }
  return { mesh, iris, contains, observe, update, dispose() { closed = true; request?.dispose(); field.value = null; } };
}
