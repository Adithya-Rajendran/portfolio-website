// The twin rotors, radial lifts and utility wings projected over the atrium table.
import * as THREE from 'three';
import design from '../../station/design.json';
import { GLOW, VERT_XZ, CY, V, cy, gold, uTime, uPx, glsl, cloud, spring } from './kit/index.ts';
import { reducedMotion } from './kit/motion.ts';
import { tanHalf } from './kit/view.ts';
import { inspectionField } from './inspection-field.ts';

export interface HologramText {
  station: [string, string];
  title: string;
}

export interface HologramOptions {
  scene: THREE.Object3D;
  position: THREE.Vector3;
  text: HologramText;
  lensY?: number;
  gain?: number;
  radius?: number;
  view(): [number, number];
}

const { spin, structure: dim } = design;
const tau = 2 * Math.PI;
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const polar = (x: number, r: number, angle: number) => V(x, r * Math.sin(angle), -r * Math.cos(angle));

class Lattice {
  starts: number[] = [];
  ends: number[] = [];
  colors: number[] = [];
  panels: number[] = [];
  coating: number[] = [];
  points: number[] = [];
  radii: number[] = [];

  segment(a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color) {
    this.starts.push(a.x, a.y, a.z);
    this.ends.push(b.x, b.y, b.z);
    this.colors.push(color.r, color.g, color.b);
  }

  face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color) {
    for (const p of [a, b, c, a, c, d]) {
      this.panels.push(p.x, p.y, p.z);
      this.coating.push(color.r, color.g, color.b);
    }
  }

  sleeve(x0: number, x1: number, r0: number, r1: number, color: THREE.Color, center = V()) {
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24, b = (i + 1) * tau / 24;
      this.face(polar(x0, r0, a).add(center), polar(x0, r0, b).add(center),
        polar(x1, r1, b).add(center), polar(x1, r1, a).add(center), color);
    }
  }

  node(p: THREE.Vector3, size: number) {
    this.points.push(p.x, p.y, p.z);
    this.radii.push(size);
  }

  loop(x: number, r: number, color: THREE.Color, y = 0, z = 0, count = 144) {
    const center = V(x, y, z);
    let start = V(0, 0, -r).add(center);
    for (let k = 1; k <= count; k++) {
      const end = polar(0, r, k * tau / count).add(center);
      this.segment(start, end, color);
      start = end;
    }
  }

  tube(x: number, span: number, r: number, color: THREE.Color, center = V()) {
    this.sleeve(x - span / 2, x + span / 2, r, r, color, center);
    for (const t of [-.5, .5]) this.loop(x + t * span, r, color, center.y, center.z, 24);
    for (let i = 0; i < 6; i++) {
      const p = polar(x - span / 2, r, tau * i / 6).add(center);
      this.segment(p, p.clone().addScaledVector(X, span), color);
    }
  }

  build(mat: THREE.ShaderMaterial, skin: THREE.ShaderMaterial, time: THREE.IUniform<number>, color: THREE.Color) {
    const wire = new THREE.InstancedBufferGeometry();
    wire.setIndex([0, 1, 2, 2, 1, 3]);
    wire.setAttribute('position', new THREE.Float32BufferAttribute([0,-1,0, 1,-1,0, 0,1,0, 1,1,0], 3));
    const lines = (data: number[]) => new THREE.InstancedBufferAttribute(new Float32Array(data), 3);
    wire.setAttribute('begin', lines(this.starts));
    wire.setAttribute('endPoint', lines(this.ends));
    wire.setAttribute('tint', lines(this.colors));
    wire.instanceCount = this.starts.length / 3;
    wire.boundingSphere = new THREE.Sphere(V(), dim.rimOuter + dim.moduleRadius);
    const surfaces = new THREE.BufferGeometry();
    surfaces.setAttribute('position', new THREE.Float32BufferAttribute(this.panels, 3));
    surfaces.setAttribute('color', new THREE.Float32BufferAttribute(this.coating, 3));
    surfaces.computeVertexNormals();
    const body = new THREE.Mesh(surfaces, skin), grid = new THREE.Mesh(wire, mat);
    body.renderOrder = 6.1;
    grid.renderOrder = 6.2;
    const beacons = cloud(this.points, new THREE.ShaderMaterial({
      ...GLOW, uniforms: { uPx, uTime: time, light: { value: color } },
      vertexShader: `uniform float uPx, uTime; attribute float size; varying float energy;
        void main(){
          vec4 p = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * p;
          float width = size * length(modelViewMatrix[0].xyz) * uPx / max(-p.z, .08);
          gl_PointSize = clamp(width, 3., 94.);
          energy = .8 + .2 * cos(uTime * 2.4 + position.y * .02);
        }`,
      fragmentShader: `uniform vec3 light; varying float energy;
        void main(){
          float d = length(gl_PointCoord * 2. - 1.);
          float halo = 3. * exp(-d * d * 75.) + .32 * pow(max(1. - d, 0.), 3.);
          gl_FragColor = vec4(light * energy * halo, 1.);
        }`,
    }), { size: this.radii });
    beacons.renderOrder = 6.3;
    grid.add(body, beacons);
    return grid;
  }
}

function fixedFrame() {
  const mesh = new Lattice();
  mesh.tube(0, dim.spineLength, dim.spineRadius, cy(.59));
  for (const sign of [1, -1]) {
    mesh.tube(sign * (dim.spineLength + dim.portLength) / 2, dim.portLength, dim.portRadius, cy(1.3));
    mesh.node(V(sign * (dim.spineLength / 2 + dim.portLength)), 36);
    for (let i = 0; i < 6; i++) mesh.loop(sign * (86 + 18 * i), dim.spineRadius * 1.12, cy(.38), 0, 0, 12);
  }
  for (const { spec, axis } of [{ spec: design.solar, axis: Z }, { spec: design.thermal, axis: Y }]) {
    for (const x of spec.stations) for (const sign of [1, -1]) {
      const at = (u: number, v: number) => V(x + u * spec.chord).addScaledVector(axis, sign * (spec.root + v * spec.span));
      mesh.face(at(-.5, 0), at(.5, 0), at(.5, 1), at(-.5, 1), axis === Z ? cy(.72) : cy(.42));
      for (const side of [-.5, 0, .5]) mesh.segment(at(side, 0), at(side, 1), cy(.63));
      for (let j = 0; j <= 10; j++) mesh.segment(at(-.5, j / 10), at(.5, j / 10), cy(.39));
      mesh.segment(V(x), at(0, 0), cy(.9));
    }
  }
  return mesh;
}

function wheel(sign: number, phase: number) {
  const mesh = new Lattice(), c = sign > 0 ? cy : gold, x = sign * dim.plane;
  mesh.tube(x, dim.hubSpan, dim.hubOuter, c(.64));
  mesh.loop(x, dim.rimOuter, c(.43));
  for (const side of [1, -1]) {
    const sideX = x + side * dim.rimAxial;
    mesh.loop(sideX, dim.rimInner, c(.47));
    mesh.loop(sideX, dim.rimOuter, c(.96));
    mesh.loop(x + side * (dim.hubSpan / 2 + 2), dim.hubInner, c(.76), 0, 0, 24);
  }
  for (let i = 0; i < dim.bays; i++) {
    const a = i / dim.bays * tau, next = (i + 1) / dim.bays * tau;
    const edge = (side: number, angle: number, radius = dim.rimOuter) => polar(x + side * dim.rimAxial, radius, angle);
    const panel = c(i % 3 ? .52 : .89);
    mesh.face(edge(-1, a), edge(1, a), edge(1, next), edge(-1, next), panel);
    for (const side of [-1, 1]) mesh.face(edge(side, a), edge(side, next), edge(side, next, dim.rimInner), edge(side, a, dim.rimInner), panel);
    mesh.segment(edge(-1, a), edge(1, a), c(i % 3 === 0 ? .79 : .31));
    if (i % 3 === 0) mesh.node(edge(sign, a), i % 6 ? 8 : 14);
    if (i % 6 === 0) {
      mesh.segment(edge(sign, a, dim.rimInner), edge(sign, a, dim.rimInner - 5), c(1.18));
      mesh.segment(edge(sign, a, dim.rimInner - 5), edge(sign, a + tau / 240, dim.rimInner - 5), c(1.18));
    }
  }
  for (let j = 0; j < 3; j++) {
    const a = phase * Math.PI / 180 + tau * j / 3;
    const r = spin.radius - dim.deckOffset, center = polar(0, r, a);
    mesh.tube(x, dim.barrel, dim.moduleRadius, c(.96), center);
    mesh.node(polar(x + sign * (dim.barrel / 2 + dim.head), r, a), 44);
    for (const side of [1, -1]) {
      const cap = x + side * dim.barrel / 2;
      mesh.sleeve(cap, cap + side * dim.head, dim.moduleRadius, 4, c(.75), center);
      mesh.loop(cap + side * dim.head, 4, c(1.3), center.y, center.z, 16);
      mesh.loop(cap - side * 5, dim.moduleRadius, c(.58), center.y, center.z, 20);
      const at = (edge: number, rho: number) => polar(x + side * dim.liftAxis + edge * dim.liftRadius, rho, a);
      mesh.face(at(-1, dim.hubOuter), at(1, dim.hubOuter), at(1, r - dim.moduleRadius), at(-1, r - dim.moduleRadius), c(.48));
      for (const edge of [1, -1]) mesh.segment(at(edge, dim.hubOuter), at(edge, r - dim.moduleRadius), c(.53));
      for (let k = 0; k < 12; k++) {
        const radius = (i: number) => dim.hubOuter + i * (r - dim.moduleRadius - dim.hubOuter) / 12;
        mesh.segment(at(1, radius(k)), at(-1, radius(k + 1)), c(.32));
        mesh.segment(at(0, radius(k)), polar(x, radius(k + 1), a), c(.22));
        if (k % 3 === 0) mesh.segment(at(0, radius(k)), polar(x, radius(k), a), c(.4));
      }
    }
  }
  return mesh;
}

const pitch = .62, yaw = -.73, bank = 1.19, lift = .488, magnification = 1.36;
const pose = new THREE.Quaternion().setFromAxisAngle(Z, bank)
  .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0)));
const axis = X.clone().applyQuaternion(pose), across = Y.clone().applyQuaternion(pose), along = Z.clone().applyQuaternion(pose);

function extent(n: THREE.Vector3) {
  const axial = Math.abs(n.dot(axis)), radial = Math.hypot(n.dot(across), n.dot(along));
  const ring = (dim.plane + dim.rimAxial) * axial + dim.rimOuter * radial;
  const habitat = (dim.plane + dim.barrel / 2 + dim.head) * axial + (spin.radius - dim.deckOffset + dim.moduleRadius) * radial;
  const wing = (spec: typeof design.solar | typeof design.thermal, direction: THREE.Vector3) =>
    (Math.max(...spec.stations.map(Math.abs)) + spec.chord / 2) * axial + (spec.root + spec.span) * Math.abs(n.dot(direction));
  return Math.max(ring, habitat, wing(design.solar, along), wing(design.thermal, across), (dim.spineLength / 2 + dim.portLength) * axial + dim.portRadius * radial);
}

export function stationFrame(w: number, h: number, fov: number, radius: number) {
  const short = h <= 500, panels = w >= 920 && h >= 625;
  const side = panels ? THREE.MathUtils.clamp(w * .18, 201, 275) + Math.min(40, w * .03) + 14 : 0;
  const compact = panels && h < 800;
  const top = short || compact ? 54 : 58;
  const controls = compact ? 53 : panels ? 61 : short ? 64 : w <= 720 ? 169 : 230;
  const bottom = Math.max(top + 80, h - controls);
  const r = Math.min(.44 * Math.min(w, h), w / 2 - side, (bottom - top) / 2);
  const y = (top + bottom) / 2;
  const scale = radius * magnification / dim.rimOuter, p = 2 * tanHalf(fov) / h;
  function limits(direction: THREE.Vector3, center: number) {
    const lo = (center - r) * p, hi = (center + r) * p;
    const near = extent(direction.clone().addScaledVector(Z, hi)) * scale;
    const far = extent(direction.clone().addScaledVector(Z, lo)) * scale;
    return { distance: (near + far) / (hi - lo), offset: (d: number) => (near - far - d * (hi + lo)) / 2 };
  }
  const horizontal = limits(X, 0), vertical = limits(Y, h / 2 - y);
  const distance = Math.max(horizontal.distance, vertical.distance);
  return { distance, offset: V(horizontal.offset(distance), lift + vertical.offset(distance), 0), y, r };
}

export function createHologram({ scene, position, lensY = .937, gain = 1.5, radius = .92, view }: HologramOptions) {
  const R = radius, K = R / .76, still = reducedMotion();
  const root = new THREE.Group(); root.position.copy(position); scene.add(root);
  const field = inspectionField(false);
  root.add(field.field);
  const U = { uTime: still ? { value: 0 } : uTime, uPx, uGain: { value: gain }, uFocus: { value: 0 } };
  const skin = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, vertexColors: true, uniforms: U,
    vertexShader: `varying vec3 ink, n, p;
      void main(){
        ink = color;
        n = normalMatrix * normal;
        p = mat3(modelViewMatrix) * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `uniform float uTime, uGain, uFocus; varying vec3 ink, n, p;
      void main(){
        vec3 normal = normalize(n);
        float rim = pow(1. - abs(normal.z), 2.);
        float light = .12 + .32 * abs(dot(normal, vec3(-.48,.86,.16))) + .58 * rim;
        float scan = exp(-26. * abs(fract(p.y*.29 - uTime*.145) - .5));
        float a = (.41 + .34*uFocus) * (.79 + .17*p.z);
        gl_FragColor = vec4(ink * (light + scan * .35) * uGain, a);
      }`,
  });
  const wire = new THREE.ShaderMaterial({
    ...GLOW, side: THREE.DoubleSide, forceSinglePass: true, uniforms: U,
    vertexShader: `attribute vec3 begin, endPoint, tint; uniform float uPx, uFocus;
      varying vec3 ink, p; varying float edge;
      void main(){
        vec4 a = modelViewMatrix * vec4(begin,1.);
        vec4 b = modelViewMatrix * vec4(endPoint,1.);
        vec2 line = b.xy/max(.04,-b.z) - a.xy/max(.04,-a.z);
        float span = max(length(line),1e-6);
        vec4 v = mix(a,b,position.x);
        p = v.xyz - modelViewMatrix[3].xyz;
        edge = position.y;
        ink = tint * min(1., span*uPx);
        float width = mix(.98,1.4,uFocus);
        v.xy += vec2(-line.y,line.x) * edge * width * max(.04,-v.z) / (uPx * span);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform float uTime, uGain, uFocus; varying vec3 ink, p; varying float edge;
      void main(){
        float scan = exp(-26. * abs(fract(p.y*.29 - uTime*.145) - .5));
        float intensity = (.58 + .27*p.z) * (1. + .6*scan) * uGain;
        float line = 1. - smoothstep(.04,1.,abs(edge));
        gl_FragColor = vec4(ink * intensity * line * mix(.78,1.,uFocus), 1.);
      }`,
  });
  const table = new THREE.Group(), model = new THREE.Group();
  table.add(model); root.add(table);
  model.name = 'Arcadia';
  const fixed = fixedFrame().build(wire, skin, U.uTime, cy(2));
  const rotors = spin.rotors.map(({ sign, phase }) => ({
    object: wheel(sign, phase).build(wire, skin, U.uTime, sign > 0 ? cy(2) : gold(2)), sign,
  }));
  model.add(fixed, ...rotors.map(({ object }) => object));
  const y0 = lensY - position.y, y1 = -R * 0.78;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, 0.42, y1 - y0, 56, 1, true), glsl(`uniform float uTime, uGain; varying vec2 vUv;
    void main(){ float a = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.7)*0.2;
      a *= 0.72 + 0.28*sin(vUv.y*80.0 - uTime*4.5); a *= 0.82 + 0.18*sin(vUv.x*140.0);
      gl_FragColor = vec4(${CY}*a*uGain, 1.0); }`, U, { side: THREE.DoubleSide }));
  cone.position.y = (y0 + y1) / 2;
  const motes = cloud(Array.from({ length: 660 }, Math.random), new THREE.ShaderMaterial({ ...GLOW,
    uniforms: { ...U, uY: { value: new THREE.Vector2(y0, y1) }, uR: { value: new THREE.Vector2(0.38, R * 0.88) } },
    vertexShader: `uniform float uTime, uPx, uGain; uniform vec2 uY, uR; varying float vA;
      void main(){ float h = fract(position.z + uTime*0.07*(0.5 + position.y)), a = position.x*6.2832 + uTime*0.2;
        float r = mix(uR.x, uR.y, h)*sqrt(position.y);
        vec4 mv = modelViewMatrix*vec4(cos(a)*r, mix(uY.x, uY.y, h), sin(a)*r, 1.0); gl_Position = projectionMatrix*mv;
        float px = 0.012*uPx/max(-mv.z, 0.01); gl_PointSize = max(px, 1.6);
        vA = sin(h*3.14159)*uGain*min(1.0, px*px/2.56); }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(${CY}*1.4*vA*(1.0 - smoothstep(0.1, 0.5, d)), 1.0); }` }));
  const TICKS = ['b = step(0.07, fract(a*6.0))*0.75;',
    'float tk = fract(a*180.0), major = step(fract(a*18.0), 1.0/10.0); b = step(tk, 0.2)*mix(step(0.55, rr)*0.55, 1.0, major);',
    'b = step(fract(a*3.0), 0.6)*0.9;'];
  const dials = [[0.745, 0.76, 0.07], [0.9, 0.99, 0.12], [1.21, 1.225, 0.17]].map(([r0, r1, lift], mode) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r0 * K, r1 * K, 160, 1).rotateX(-Math.PI / 2), glsl(`uniform float uGain; uniform vec2 uR; varying vec2 vP;
      void main(){ float a = atan(vP.y, vP.x)/6.2832 + 0.5, rr = (length(vP) - uR.x)/(uR.y - uR.x), b;
        ${TICKS[mode]}
        gl_FragColor = vec4(${CY}*b*uGain*0.9, 1.0); }`, { uGain: U.uGain, uR: { value: new THREE.Vector2(r0 * K, r1 * K) } }, { vertexShader: VERT_XZ, side: THREE.DoubleSide }));
    m.position.y = y0 + lift; return m;
  });
  root.add(cone, motes, ...dials);

  const open = spring(.068);
  function frameCamera(pos: THREE.Vector3, tgt: THREE.Vector3, camera: THREE.PerspectiveCamera) {
    const [w, h] = view();
    const frame = stationFrame(w, h, camera.fov, R);
    field.place(w, h, frame.y, frame.r * .95);
    tgt.copy(position).add(frame.offset);
    pos.copy(tgt).addScaledVector(Z, frame.distance);
  }
  let last = 0, readAt = -Infinity;
  function setExpanded(on: boolean, next?: { reads?: boolean } | null) {
    open.to = +on;
    readAt = next?.reads ? last : -Infinity;
  }
  function update(t: number) {
    const k = still ? open.to : open.step(Math.min(.2, t - last)), angle = still ? 0 : t * tau * spin.rpm / 60;
    const reading = still ? 0 : 1 - THREE.MathUtils.smoothstep(t - readAt, .42, .77);
    last = t;
    for (const rotor of rotors) rotor.object.rotation.x = rotor.sign * angle;
    U.uFocus.value = k;
    field.show(Math.max(k, reading));
    table.rotation.z = bank + .07 * Math.sin(angle * .5) * (1 - k);
    model.rotation.set(pitch, yaw + .125 * Math.sin(angle * .72) * (1 - k), 0, 'XYZ');
    model.scale.setScalar(R / dim.rimOuter * THREE.MathUtils.lerp(1.16, magnification, k));
    table.position.y = THREE.MathUtils.lerp(.13, lift, Math.max(k, reading));
  }
  update(0);
  return { root, update, frameCamera, setExpanded, cover: field.level };
}
