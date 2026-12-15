// The Library's cloth bindings, stamped illustrations and title lettering.
import * as THREE from 'three';
import { DIST, VERT, uMirror } from './kit/index.ts';
import { SERIF, canvas2d, canvasTexture, ellipsize, spacing, wrap } from './kit/canvas.ts';
import type { Screens, ScreenSet } from './screens.ts';

type Pen = CanvasRenderingContext2D;
const W = 648, H = 900, TAU = Math.PI * 2;
const cloth = ['#e1c799', '#812a23', '#183e66', '#1e533b', '#924217'];

function grain() {
  const g = canvas2d(128, 128), tile = g.createImageData(128, 128);
  let state = 139;
  for (let i = 0; i < tile.data.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    tile.data[i] = tile.data[i + 1] = tile.data[i + 2] = state >>> 24;
    tile.data[i + 3] = 16;
  }
  g.putImageData(tile, 0, 0);
  return g.canvas;
}

function medallion(c: Pen, url: string) {
  c.save();
  c.translate(W / 2, 295);
  function ring(x: number, y: number, a: number, b = a, theta = 0) {
    c.beginPath(); c.ellipse(x, y, a, b, theta, 0, TAU); c.stroke();
  }
  function star(x: number, y: number, r: number) {
    c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * .36, y);
    c.lineTo(x, y + r); c.lineTo(x - r * .36, y); c.closePath(); c.fill();
  }
  c.lineWidth = 3;
  ring(0, 0, 133);
  c.lineWidth = 1.5;
  ring(0, 0, 141);
  for (let i = 0; i < 60; i++) {
    if (!(i % 15)) star(0, -164, 19);
    else c.fillRect(-1.3, 147, 2.6, i % 5 ? 4 : 10);
    c.rotate(TAU / 60);
  }
  c.lineWidth = 2.8;
  if (url.includes('memory')) {
    for (let i = 0; i < 16; i++) ring(0, 0, 111, 56, i * TAU / 32);
    star(0, 0, 37);
  } else if (url.includes('homelab')) {
    for (let y = -60; y <= 60; y += 30) {
      c.beginPath(); c.moveTo(-86, y); c.lineTo(0, y + 41); c.lineTo(86, y);
      if (y === -60) { c.lineTo(0, y - 42); c.closePath(); }
      c.stroke();
      if (y < 60) for (const x of [-86, 0, 86]) c.fillRect(x - 1.5, y + (x ? 0 : 41), 3, 30);
      if (y > -60) for (let i = 1; i <= 11; i++) c.fillRect(-86 + i * 6, y - 18 + i * 2.86, 2, 8);
    }
  } else if (url.includes('kubernetes')) {
    for (let i = 0; i < 7; i++) {
      c.rotate(TAU / 7);
      ring(0, -84, 23); ring(0, -84, 16);
      c.fillRect(-2, -61, 4, 30);
      c.beginPath(); c.moveTo(12, -64); c.lineTo(43, -49); c.stroke();
    }
    ring(0, 0, 31); star(0, 0, 23);
  } else if (url.includes('lxc') || url.includes('lxd')) {
    for (let i = 0; i < 11; i++) {
      const r = 81 - 6 * i;
      c.strokeRect(-r, -r, r * 2, r * 2); c.rotate(Math.PI / 25);
    }
  } else {
    ring(0, 0, 82);
    for (let i = -3; i <= 3; i++) ring(0, 0, 82, 22, i * Math.PI / 7);
    ring(0, 0, 118, 41, -.5); star(92, -68, 18);
  }
  c.restore();
}

export function stampBinding(c: Pen, index: number, title: string, url: string) {
  c.save();
  c.scale(c.canvas.width / W, c.canvas.height / H);
  const ink = c.createLinearGradient(0, 0, W, H);
  const tones = index ? ['#bd7c31', '#fff2be', '#ce9043', '#ffecae', '#bb782e'] : ['#6c321f', '#8c482e', '#40221e', '#863d26', '#532015'];
  tones.forEach((colour, i) => ink.addColorStop(i / 4, colour));
  c.strokeStyle = c.fillStyle = ink;
  c.lineWidth = 2;
  c.strokeRect(14, 14, W - 28, H - 28);
  for (let i = 0; i < 4; i++) {
    c.save(); c.translate(i % 2 ? W : 0, i > 1 ? H : 0); c.scale(i % 2 ? -1 : 1, i > 1 ? -1 : 1);
    c.beginPath(); c.moveTo(117, 26); c.lineTo(26, 26); c.lineTo(26, 117); c.stroke();
    c.beginPath(); c.arc(26, 26, 36, 0, TAU / 4); c.stroke();
    c.translate(44, 44); c.rotate(Math.PI / 4); c.fillRect(-5, -5, 10, 10); c.restore();
  }
  c.textBaseline = 'middle'; c.textAlign = 'center';
  c.font = `600 22px ${SERIF}`; spacing(c, 5);
  c.fillText(index ? 'FIELD NOTES   ·   ' + (['I', 'II', 'III', 'IV', 'V'][index - 1] ?? index) : 'ARCADIA STATION', W / 2 + 2, 83);
  spacing(c, 0);
  medallion(c, url);
  let size = 72, lines: string[];
  do {
    size -= 2; c.font = `400 ${size}px ${SERIF}`;
    lines = wrap(c, title, W - 118);
  } while (size > 34 && lines.length * size > 197);
  const count = Math.min(5, lines.length);
  if (lines.length > count) lines[count - 1] = ellipsize(c, lines.slice(count - 1).join(' '), W - 118);
  c.fillStyle = index ? '#ffedbc' : '#4b241c';
  for (let i = 0; i < count; i++) c.fillText(lines[i], W / 2, 605 + (i - (count - 1) / 2) * size * 1.07, W - 108);
  c.fillStyle = ink;
  c.fillRect(182, 750, 119, 2); c.fillRect(347, 750, 119, 2);
  c.save(); c.translate(W / 2, 751); c.rotate(Math.PI / 4); c.fillRect(-6, -6, 12, 12); c.restore();
  c.font = `italic 34px ${SERIF}`; c.fillText('Adithya Rajendran', W / 2, 809);
  c.restore();
}

export function createLibrary({ list }: ScreenSet, anisotropy: number, gain = .9, scale = 1): Screens {
  const fibres = grain(), textures = new Set<THREE.CanvasTexture>();
  const materials = list.map((card, index) => {
    const c = canvas2d(Math.max(1, Math.round(W * scale)), Math.max(1, Math.round(H * scale)));
    const { width, height } = c.canvas;
    c.fillStyle = cloth[index % cloth.length]; c.fillRect(0, 0, width, height);
    const light = c.createRadialGradient(width * .5, 0, 1, width * .5, 0, height);
    light.addColorStop(0, 'rgba(255,199,124,.18)'); light.addColorStop(.33, 'rgba(95,44,11,0)'); light.addColorStop(1, 'rgba(20,8,4,.3)');
    c.fillStyle = light; c.fillRect(0, 0, width, height);
    stampBinding(c, index, index ? card.name : 'Library catalogue', card.url ?? '');
    c.fillStyle = c.createPattern(fibres, 'repeat')!; c.fillRect(0, 0, width, height);
    const tex = canvasTexture(c.canvas, { srgb: true, anisotropy });
    tex.flipY = false; tex.userData.canvas = c.canvas;
    textures.add(tex);
    tex.addEventListener('dispose', () => { c.canvas.width = c.canvas.height = 1; textures.delete(tex); });
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uMirror, uGain: { value: gain } }, vertexShader: VERT, side: THREE.DoubleSide,
      fragmentShader: `uniform sampler2D map; uniform float uMirror, uGain; varying vec2 vUv; varying vec3 vW;
        void main(){
          vec3 albedo = texture2D(map, vUv).rgb;
          vec3 normal = normalize(cross(dFdx(vW), dFdy(vW)));
          vec3 eye = normalize(cameraPosition - vW);
          float foil = smoothstep(.25, .78, albedo.g);
          float sheen = pow(max(0., dot(eye, normalize(normal + vec3(.18, .04, 0.)))), 16.);
          gl_FragColor = vec4(albedo * uGain * (.78 + foil * (.50 + sheen * .82)), 1.); ${DIST}
        }`,
    });
  });
  return { materials, update() {}, dispose() { for (const tex of textures) tex.dispose(); } };
}
