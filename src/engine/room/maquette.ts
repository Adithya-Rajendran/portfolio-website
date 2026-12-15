// The driven 1:100 Arcadia model, suspension, utility wings and rotor mechanisms in A02.
import * as THREE from 'three';
import design from '../../../station/design.json';
import { alloy, Hull } from './metals.ts';
import { smooth01 } from '../kit/motion.ts';
import { wheelControls } from './instrument.ts';

const { structure: dim, spin } = design;
const tau = 2 * Math.PI;

function rim(h: Hull) {
  const inside = dim.rimInner / 100, outside = dim.rimOuter / 100, half = dim.rimAxial / 100;
  const segments = dim.bays * 2;
  h.collar('carbon', 0, outside, 2 * half, inside, 0, segments);
  h.lathe('titanium', 0, half, inside, -half, inside, segments);
  for (const side of [-1, 1]) {
    h.collar('lamp', side * (half + .002), outside - .005, .012, inside + .009, 0, segments);
    h.collar('brass', side * (half - .027), outside + .006, .014, outside - .006, 0, segments);
    h.collar('steel', side * (half - .034), inside, .023, inside - .025, 0, segments);
    h.lathe('steel', 0, side * (half - .034) + .0115, inside - .025, side * (half - .034) - .0115, inside - .025, segments);
  }
  for (let i = 0; i < dim.bays; i++) {
    h.roll(tau * i / dim.bays);
    const major = i % 6 === 0;
    h.box(major ? 'copper' : 'ceramic', 0, outside + .003, 0, .195, .018, .184);
    h.box(major ? 'brass' : 'steel', 0, outside + .015, -.022, .126, .008, .07);
    h.box(major ? 'lamp' : 'titanium', 0, outside + .015, .055, .144, .009, .024);
    h.box(major ? 'ivory' : 'steel', 0, inside - .004, 0, .183, .015, .172);
    if (i % 3 === 0) h.box(major ? 'lamp' : 'titanium', 0, inside - .014, .003, .103, .01, .066);
  }
  h.roll(0);
}

function spoke(h: Hull) {
  const axis = (spin.radius - dim.deckOffset) / 100, r = dim.moduleRadius / 100;
  const end = dim.barrel / 200, lift = dim.liftAxis / 100, stop = axis - r * .9;
  const root = dim.hubOuter / 100;
  h.lathe('ivory', axis, -end, r, end, r, 32);
  for (const side of [-1, 1]) {
    const tip = end + dim.head / 100;
    const fronts = [[end, r], [end + .038, .112], [tip, .071], [tip, 0]];
    for (let k = 0; k < 3; k++) {
      const [a, b] = side > 0 ? [fronts[k], fronts[k + 1]] : [fronts[k + 1], fronts[k]];
      h.lathe(k === 2 ? 'steel' : 'ceramic', axis, side * a[0], a[1], side * b[0], b[1], 32);
    }
    h.collar('brass', side * end, r + .012, .022, r - .013, axis);
    h.collar('steel', side * .163, r + .006, .065, r - .008, axis);
    h.collar('lamp', side * .163, r + .008, .028, r + .004, axis);
    h.collar('titanium', side * .069, r + .007, .014, r - .003, axis);
    h.collar('lamp', side * tip, .057, .013, .042, axis);
    h.collar('glass', side * (tip + .001), .041, .015, 0, axis);
    const x = side * lift;
    h.rod('ceramic', [x, root - .015, 0], [x, stop, 0], dim.liftRadius / 100, 12);
    for (const z of [-.047, .047]) h.rod('steel', [x, root - .01, z], [x, stop, z], .012);
    for (const p of [.22, .65, 1.1, 1.55, 2.02]) {
      h.box('brass', x, p, 0, .065, .043, .125);
      h.box('titanium', x, p + .039, 0, .063, .025, .085);
    }
    h.rod('copper', [side * .114, axis + .11, 0], [side * .114, dim.rimInner / 100, 0], .025);
    for (const y of [.4, 1.74]) {
      h.rod('steel', [x, y, 0], [0, y + side * .14, 0], .013);
    }
  }
  for (let k = 0; k <= 4; k++) {
    const y = .22 + k * .45;
    h.rod('titanium', [-lift, y, 0], [lift, y, 0], .017);
    if (k === 4) break;
    const x = k % 2 ? -lift : lift;
    h.rod('ceramic', [x, y, 0], [-x, y + .45, 0], .017);
  }
  h.rod('steel', [0, root - .02, 0], [0, stop, 0], .023);
  h.rod('lamp', [0, .88, 0], [0, 1.05, 0], .029);
  h.box('carbon', 0, axis, 0, .091, .205, .253);
  h.box('glass', 0, axis, 0, .071, .156, .268);
}

function rotor() {
  const h = new Hull(), r = dim.hubOuter / 100, bore = dim.hubInner / 100, half = dim.hubSpan / 200;
  rim(h);
  h.collar('titanium', 0, r, half * 2, bore, 0, 40);
  h.lathe('carbon', 0, half, bore, -half, bore, 40);
  h.collar('steel', 0, r + .013, .151, r - .001, 0, 40);
  h.collar('lamp', 0, r + .016, .036, r + .011, 0, 40);
  for (const side of [-1, 1]) {
    h.collar('brass', side * (half - .015), r + .017, .035, r - .007, 0, 40);
    h.collar('steel', side * half, r - .011, .032, bore - .006, 0, 40);
    h.collar('lamp', side * (half + .013), r - .028, .014, bore + .026, 0, 40);
  }
  for (let i = 0; i < 3; i++) {
    h.roll(i * tau / 3);
    spoke(h);
  }
  return h.build();
}

function spine() {
  const h = new Hull();
  h.rod('ceramic', [-.7, 0, 0], [.7, 0, 0], dim.spineRadius / 100, 24);
  h.collar('titanium', 0, .098, .254, .059);
  h.collar('steel', 0, .102, .115, .092);
  for (const side of [-1, 1]) {
    h.collar('brass', side * .139, .106, .032, .058);
    h.collar('steel', side * .414, .089, .506, .057);
    h.collar('ice', side * .677, .093, .021, .059);
    const z = .11 * side;
    h.rod('brass', [-.139, .018, z], [.139, .018, z], .024);
    h.rod('brass', [.115 * side, .033, -.112], [.115 * side, .033, .112], .024);
    for (const d of [-1, 1]) h.rod('steel', [d * .133, .012, z], [d * .022, 1.362, 0], .01);
  }
  return h.build();
}

const leaves = 6;

function utility(side: number, material: THREE.ShaderMaterial) {
  const spec = side < 0 ? design.solar : design.thermal;
  const tilt = (side < 0 ? Math.PI / 2 : 0) + .62;
  const length = spec.span / (100 * leaves), root = spec.root / 100, width = spec.chord / 100;
  const h = new Hull(), leaf = new Hull();
  const end = side * dim.spineLength / 200, tip = end + side * dim.portLength / 100;
  h.rod('ivory', [side * .697, 0, 0], [end, 0, 0], dim.spineRadius / 100, 16);
  h.rod('steel', [end - side * .01, 0, 0], [tip, 0, 0], dim.portRadius / 100, 16);
  for (const x of [.773, .959, 1.35, 1.76, 1.88]) {
    h.collar('steel', side * x, .092, .082, .059);
    h.collar('brass', side * x, .096, .026, .083);
  }
  h.collar('titanium', tip, .061, .07, .03);
  h.collar('ice', tip + side * .029, .05, .024, .032);
  for (const x of spec.stations) {
    for (const sign of [-1, 1]) {
      h.roll(tilt + (sign < 0 ? Math.PI : 0));
      h.rod('brass', [x / 100, .048, 0], [x / 100, root, 0], .029);
      h.box('steel', x / 100, root, 0, width + .028, .041, .045);
    }
  }
  leaf.box(side < 0 ? 'solar' : 'ceramic', 0, length / 2, 0, width, length - .006, .012);
  for (const sign of [-1, 1]) leaf.box('titanium', sign * width / 2, length / 2, 0, .009, length, .019);
  leaf.box('steel', 0, length, 0, width, .009, .019);
  leaf.box(side < 0 ? 'brass' : 'titanium', 0, length / 2, 0, .008, length, .016);
  if (side < 0) leaf.box('steel', 0, length / 2, 0, width, .006, .013);
  const group = new THREE.Mesh(h.build(), material);
  const panels = new THREE.InstancedMesh(leaf.build(), material, spec.stations.length * 2 * leaves);
  panels.geometry.addEventListener('dispose', () => panels.dispose());
  group.add(panels);
  const matrix = new THREE.Matrix4(), hinge = new THREE.Matrix4();
  function deploy(fold: number) {
    const angle = 1.375 * fold, step = length * Math.cos(angle), depth = length * Math.sin(angle);
    let i = 0;
    for (const x of spec.stations) for (const sign of [-1, 1]) {
      matrix.makeRotationX(tilt + (sign < 0 ? Math.PI : 0));
      for (let j = 0; j < leaves; j++) {
        hinge.makeRotationX(j % 2 ? -angle : angle).setPosition(x / 100, root + j * step, (j % 2) * depth);
        panels.setMatrixAt(i++, hinge.premultiply(matrix));
      }
    }
    panels.instanceMatrix.needsUpdate = true;
  }
  deploy(0);
  return { group, deploy };
}

export function maquette(scene: THREE.Scene, camera: THREE.PerspectiveCamera, still: boolean) {
  const root = new THREE.Group();
  root.position.set(0, 3.1, -19);
  const silver = alloy(root.position);
  const frame = new THREE.Mesh(spine(), silver);
  const wheel = rotor();
  const rotors = spin.rotors.map(({ sign, phase, id }) => {
    const mesh = new THREE.Mesh(wheel, sign > 0 ? silver : alloy(root.position, true));
    const mount = utility(sign, silver);
    mesh.name = 'Rotor ' + id;
    mount.group.name = sign > 0 ? 'Radiators' : 'Solar arrays';
    root.add(mesh, mount.group);
    return { sign, phase: (phase - 90) * Math.PI / 180, mesh, mount };
  });
  root.name = 'Arcadia 1:100';
  frame.name = 'Fixed spine';
  root.add(frame);
  root.rotation.y = -42 * Math.PI / 180;
  scene.add(root);
  let angle = 0, spread = 0, fold = 0, last = 0, moving = false;

  function update(time: number) {
    const drive = wheelControls.get(camera);
    const dt = last ? THREE.MathUtils.clamp(time - last, 0, .2) : 0;
    last = time;
    const rate = drive?.rpm ?? (still ? 0 : spin.rpm);
    angle = (angle + rate * dt * tau / 60) % tau;
    const gap = drive?.split ? 1 : 0, folded = drive?.fold ? 1 : 0;
    const before = fold;
    const step = still ? 1 : 1 - Math.exp(-9 * dt);
    spread = THREE.MathUtils.lerp(spread, gap, step);
    fold = THREE.MathUtils.lerp(fold, folded, step);
    if (Math.abs(gap - spread) < .001) spread = gap;
    if (Math.abs(folded - fold) < .001) fold = folded;
    moving = (!!drive && rate !== 0) || spread !== gap || fold !== folded;
    if (drive) { drive.angle = angle; drive.spread = spread; }
    const shift = smooth01(spread);
    for (const { sign, phase, mesh, mount } of rotors) {
      mesh.rotation.x = phase + sign * angle;
      mesh.position.x = sign * (dim.plane / 100 + .76 * shift);
      mount.group.position.x = sign * 1.12 * shift;
      if (fold !== before) mount.deploy(smooth01(fold));
    }
  }
  update(0);
  return { update, settled: () => !moving };
}
