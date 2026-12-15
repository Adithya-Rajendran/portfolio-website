// Project index tiles descend in staggered columns and lock together into the reader.
import * as THREE from 'three';
import { CY, GOLD } from '../kit/index.ts';
import type { Opening, OpeningKit } from '../types-f4c.d.ts';

export function createAssembly({ panel, uSize, uVeil, uPhone, light, ramp }: OpeningKit): Opening {
  const progress = { value: 0 };
  const tile = new THREE.PlaneGeometry();
  const geometry = new THREE.InstancedBufferGeometry().setAttribute('position', tile.attributes.position).setAttribute('uv', tile.attributes.uv).setIndex(tile.index);
  geometry.instanceCount = 48;
  const material = light(`
    uniform vec2 uSize;
    uniform float progress, uPhone;
    varying vec2 vUv;
    varying float settle, identity;
    void main(){
      vec2 cell = uSize / mix(vec2(8.,6.),vec2(4.,12.),uPhone);
      vec2 d = (0.5 - abs(vUv - 0.5)) * cell;
      float edge = 1. - smoothstep(.3, 1.35, min(d.x, d.y));
      float tip = (1. - smoothstep(.5, 1.65, vUv.y * cell.y)) * (1.-settle);
      float ink = step(.37, identity) * step(d.x, 7.) * step(d.y, 2.);
      float seal = smoothstep(.72, .95, settle) * (1. - smoothstep(.95, 1., settle));
      vec3 tone = mix(${CY}, ${GOLD}, step(.81, identity));
      float bit = step(.55, fract(identity * 57. + floor(vUv.x * 11.) * .537));
      float marks = bit * step(.74, vUv.y) * step(d.y, 7.) * step(4., d.y) * step(.54, vUv.x);
      float fill = .052 + .09 * identity + .34 * seal;
      vec3 rgb = tone * (fill + edge * .55 + tip * 2. + ink * .57 + marks * .77);
      float a = smoothstep(.01, .18, settle) * (1. - smoothstep(.76, 1., progress));
      gl_FragColor = vec4(rgb * a, a);
    }`, { progress, uPhone, uSize }, {
    vertexShader: `
      uniform float progress, uPhone;
      varying vec2 vUv;
      varying float settle, identity;
      void main(){
        float id = float(gl_InstanceID);
        vec2 grid = mix(vec2(8.,6.),vec2(4.,12.),uPhone);
        vec2 tile = vec2(mod(id,grid.x), floor(id/grid.x));
        identity = fract((id + 1.) * .618034);
        float start = .25 * tile.y / grid.y + .19 * identity;
        float phase = clamp((progress - start) / .43, 0., 1.);
        settle = 1. - pow(1. - phase, 2.5);
        float fall = 1. - settle;
        vec2 size = vec2(1. - fall * .75, 1. - fall * .96);
        vec2 target = (tile + .5 + position.xy * size) / grid - .5;
        target.y += fall * (1.15 - tile.y / grid.y);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(target, .014 * fall, 1.);
      }
    `,
    depthTest: false,
  });
  const parts = new THREE.Mesh(geometry, material);
  parts.name = 'ProjectTiles'; parts.visible = false; parts.frustumCulled = false;
  parts.renderOrder = 9; panel.add(parts);
  return {
    asks: false, waits: true, word: null, from: 0,
    ACT: [0, 1.4], UNFOLD: [0, .06], REVEAL: [1.37, 1.78],
    lay() {},
    update({ on, T }) {
      progress.value = on ? ramp(T, [0, 1.56]) : 0;
      parts.visible = progress.value > 0 && progress.value < 1;
    },
    shape(T) { uVeil.value = ramp(T, [.89, 1.36]); },
    dispose(retire = (m) => m.dispose()) { geometry.dispose(); retire(material); parts.removeFromParent(); },
  };
}
