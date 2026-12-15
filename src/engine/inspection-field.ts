// The optical field behind the Atrium projection and the reader scan.
import * as THREE from 'three';
import { uMirror, VERT_CLIP } from './kit/index.ts';

export function inspectionField(scan: boolean) {
  const level = { value: 0 }, frame = { value: new THREE.Vector4(.5, .5, 1, 1) }, sweep = { value: 0 };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { level, frame, sweep, uMirror }, vertexShader: VERT_CLIP,
    fragmentShader: `uniform float level, sweep, uMirror; uniform vec4 frame; varying vec2 vUv;
      void main() {
        if (uMirror > .5) discard;
        vec2 p = (vUv - frame.xy) * frame.zw;
        float d = length(p), px = max(fwidth(p.x), fwidth(p.y));
        float field = exp(-dot(p, p) * .92);
        vec3 c = vec3(.001, .004, .009) + vec3(.004, .026, .047)*field;
        vec2 cell = abs(fract(p*5. + .5) - .5) * .2;
        c += vec3(.004, .018, .027) * (1. - smoothstep(0., px, min(cell.x, cell.y))) * field;
        ${scan ? `
          vec2 a = abs(p);
          float edge = max(a.x,a.y), line = exp(-abs(p.y - (1. - 2.*sweep))*100.);
          float marks = (1. - smoothstep(px, 2.*px, abs(edge - 1.))) * smoothstep(.8,.9,min(a.x,a.y));
          float beam = step(0.,sweep) * (line + .13*exp(-abs(p.y - (1. - 2.*sweep))*15.))*(1. - smoothstep(.8,1.,a.x));
          c += vec3(.09,.62,.94)*(marks + beam);
          float opacity = .25 + .63*smoothstep(.32, 1.38, d);
        ` : `
          float edge = abs(d - 1.08);
          float border = 1. - smoothstep(0., px, edge);
          float turns = atan(p.y, p.x) * 0.159154943;
          float tick = abs(fract(turns * 72. + .5) - .5);
          float cardinal = 1. - smoothstep(0., .012, min(abs(p.x), abs(p.y)));
          float marks = (1. - smoothstep(0., px*13., tick)) * (1. - smoothstep(.017,.017+px,edge));
          c += vec3(.055, .25, .35) * (.26*border + .46*marks + cardinal*(1. - smoothstep(.035,.04,edge)));
          float opacity = 1. - .027*smoothstep(1.04, 1.8, d);
        `}
        gl_FragColor = vec4(c * level, opacity * level);
      }`,
  });
  const field = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  field.name = scan ? 'ScanField' : 'StationField';
  field.frustumCulled = false;
  field.renderOrder = scan ? 6.8 : 6;
  field.visible = false;
  function place(w: number, h: number, y: number, radius: number) {
    frame.value.set(.5, 1 - y / h, w / radius, h / radius);
  }
  function show(amount: number, position = 0) {
    field.visible = amount > .001;
    level.value = amount;
    sweep.value = position;
  }
  return { field, place, show, level };
}
