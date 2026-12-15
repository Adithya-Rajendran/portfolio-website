// The Navigation orrery, its planetary gearing and the four moving career miniatures.
import * as THREE from 'three';
import { Hull } from './metals.ts';

const pi = Math.PI, tau = pi * 2;
type Skin = THREE.ShaderMaterial;

function piece(hull: Hull, skin: Skin, name: string) {
  const mesh = new THREE.Mesh(hull.build(), skin);
  mesh.name = name;
  return mesh;
}

function globe(skin: Skin) {
  const fixed = new Hull(), sphere = new Hull(), relay = new Hull();
  fixed.place(0, -.018, 0, 0, -pi / 2, 0);
  fixed.hoop('brass', .588, .032, .056);
  fixed.place();
  fixed.rod('titanium', [0, -.59, 0], [0, .584, 0], .041, 12);
  for (const y of [-.55, .55]) fixed.rod('brass', [0, y - .052, 0], [0, y + .032, 0], .083, 16);
  sphere.place(0, 0, 0, 0, 0, pi / 2);
  sphere.globe('solar', .442, 40);
  for (let k = -2; k <= 2; k++) {
    const y = k * .15, r = Math.sqrt(.442 ** 2 - y * y);
    sphere.collar(k ? 'titanium' : 'brass', y, r + .008, .011, r - .011, 0, 40);
  }
  for (let k = 0; k < 6; k++) {
    sphere.place(0, 0, 0, 0, k * pi / 6);
    sphere.hoop('titanium', .452, .014, .012, 40);
  }
  for (let k = 0; k < 12; k++) {
    sphere.place(0, 0, 0, 0, k * pi / 6);
    const y = ((k * 7) % 5 - 2) * .15;
    sphere.box('ice', Math.sqrt(.442 ** 2 - y * y) + .005, y, 0, .022, .04, .04);
  }
  relay.place(0, 0, 0, 0, 0, pi / 2);
  relay.hoop('brass', .494, .01, .011);
  relay.place();
  relay.box('ivory', .5, 0, 0, .099, .092, .102);
  relay.box('lamp', .558, 0, 0, .02, .048, .042);
  for (const side of [-1, 1]) {
    relay.box('brass', .5, 0, side * .126, .015, .092, .157);
    relay.box('solar', .5, 0, side * .133, .021, .073, .123);
  }
  const model = piece(fixed, skin, 'Network globe');
  const earth = piece(sphere, skin, 'Coordinate grid');
  const orbit = new THREE.Group(), satellite = piece(relay, skin, 'Relay');
  orbit.rotation.z = .55;
  orbit.add(satellite);
  model.add(earth, orbit);
  return { model, tick(t: number) { earth.rotation.y = .15 * t; satellite.rotation.y = -.71 * t - .65; } };
}

function vault(skin: Skin) {
  const fixed = new Hull(), lock = new Hull();
  fixed.box('steel', 0, -.183, 0, .806, .721, .36);
  for (const sign of [-1, 1]) {
    fixed.rod('titanium', [sign * .267, .17, 0], [sign * .267, .347, 0], .069, 16);
    fixed.rod('brass', [sign * .267, .156, 0], [sign * .267, .246, 0], .099, 16);
    fixed.rod('brass', [sign * .395, -.541, 0], [sign * .395, .163, 0], .046, 12);
    fixed.box('brass', 0, -.183 + sign * .334, 0, .856, .044, .387);
    for (const d of [-1, 1]) {
      fixed.rod('titanium', [.35 * d, -.183 + sign * .278, .166], [.35 * d, -.183 + sign * .278, .197], .023);
    }
  }
  fixed.place(0, .332, 0);
  fixed.shape('titanium', new THREE.TorusGeometry(.267, .069, 16, 32, pi));
  fixed.place(0, -.183, .18, 0, -pi / 2);
  fixed.collar('brass', 0, .317, .058, .216, 0, 48);
  fixed.collar('carbon', .027, .29, .026, .22, 0, 48);
  fixed.collar('lamp', .042, .281, .011, .267, 0, 48);
  lock.place(0, 0, 0, 0, -pi / 2);
  lock.collar('titanium', 0, .24, .112, 0, 0, 48);
  lock.collar('steel', .049, .186, .064, 0, 0, 48);
  lock.collar('brass', .094, .11, .057, 0);
  lock.collar('carbon', .115, .071, .03, 0);
  for (let i = 0; i < 36; i++) {
    lock.place(0, 0, 0, 0, 0, i * tau / 36);
    lock.box(i % 3 ? 'carbon' : 'ivory', .212, 0, .06, i % 3 ? .022 : .042, .013, .012);
  }
  lock.place();
  lock.box('lamp', 0, .117, .106, .023, .108, .026);
  const model = piece(fixed, skin, 'Security vault'), dial = piece(lock, skin, 'Combination dial');
  dial.position.set(0, -.183, .21);
  model.add(dial);
  return { model, tick(t: number) { dial.rotation.z = .75 + 1.7 * Math.sin(t * .71) + .4 * Math.sin(t * 1.42); } };
}

function cluster(skin: Skin) {
  const bank = new Hull(), carriage = new Hull();
  bank.box('steel', 0, -.531, 0, 1.036, .079, .544);
  for (let i = -1; i <= 1; i++) {
    const x = .344 * i, rows = i === 0 ? 9 : 7, top = rows * .106 - .457;
    bank.box('carbon', x, (top - .5) / 2, 0, .32, top + .5, .443);
    bank.box('ceramic', x, top, 0, .322, .034, .452);
    for (const sign of [-1, 1]) {
      bank.box('titanium', x + sign * .147, (top - .5) / 2, .219, .026, top + .5, .041);
      bank.box('brass', x + sign * .149, (top - .5) / 2, -.219, .028, top + .5, .037);
    }
    for (let j = 0; j < rows; j++) {
      const y = -.426 + j * .106;
      bank.box('steel', x, y, .225, .25, .084, .064);
      for (let k = 0; k < 3; k++) bank.box('carbon', x - .078 + .052 * k, y, .257, .038, .056, .014);
      bank.box(j % 3 === 0 ? 'brass' : 'ice', x + .086, y + .012, .26, .033, .017, .012);
    }
  }
  for (const side of [-1, 1]) {
    const d = side * .171;
    bank.rod('copper', [d, -.38, -.188], [d, -.38, -.305], .028);
    bank.rod('copper', [d, .153, -.188], [d, .153, -.305], .028);
    bank.rod('copper', [d, -.38, -.301], [d, .153, -.301], .029);
    bank.box('brass', d, -.112, -.301, .076, .085, .066);
  }
  carriage.box('lamp', 0, 0, .276, .24, .019, .021);
  const model = piece(bank, skin, 'Private cloud'), scan = piece(carriage, skin, 'Rack indicator');
  model.add(scan);
  return { model, tick(t: number) { scan.position.y = -.425 + .106 * Math.floor((t * 1.7) % 9); } };
}

function manipulator(skin: Skin) {
  const fixed = new Hull(), lower = new Hull(), upper = new Hull(), head = new Hull();
  fixed.place(-.153, -.502, 0, 0, 0, pi / 2);
  fixed.collar('steel', 0, .269, .13, 0);
  fixed.collar('brass', .083, .221, .045, 0);
  fixed.collar('lamp', .092, .235, .019, .191);
  for (const side of [-1, 1]) {
    fixed.box('ceramic', .15, 0, .129 * side, .174, .199, .063);
    lower.rod('brass', [side * .077, .06, 0], [side * .077, .647, 0], .025);
    upper.rod('steel', [0, .038, side * .07], [0, .64, side * .07], .024);
    head.rod('steel', [side * .102, 0, .062], [side * .102, 0, .138], .067, 16);
    head.rod('ice', [side * .102, 0, .135], [side * .102, 0, .147], .046, 16);
    head.rod('glass', [side * .102, 0, .145], [side * .102, 0, .159], .028, 16);
    head.rod('brass', [side * .081, -.072, 0], [side * .125, -.2, 0], .025);
    head.rod('titanium', [side * .125, -.2, 0], [side * .079, -.262, 0], .025);
  }
  lower.box('ivory', 0, .355, 0, .137, .617, .184);
  lower.box('steel', 0, .353, .096, .079, .302, .025);
  upper.box('ceramic', 0, .358, 0, .143, .556, .108);
  upper.box('copper', .075, .349, 0, .026, .228, .103);
  head.box('steel', 0, 0, 0, .369, .175, .21);
  head.box('ivory', 0, .092, 0, .376, .04, .207);
  head.place(0, -.248, 0);
  head.globe('lamp', .073, 16);
  for (const joint of [lower, upper]) {
    joint.place(0, 0, 0, 0, -pi / 2);
    joint.collar('steel', 0, .134, .349, 0);
    joint.collar('brass', .175, .105, .053, 0);
    joint.collar('glass', .206, .069, .022, 0);
    joint.collar('lamp', .223, .041, .019, 0);
  }
  const model = piece(fixed, skin, 'Robotics bench');
  const shoulder = piece(lower, skin, 'Shoulder'), elbow = piece(upper, skin, 'Elbow'), tool = piece(head, skin, 'Stereo vision');
  model.add(shoulder); shoulder.add(elbow); elbow.add(tool);
  shoulder.position.set(-.153, -.299, 0); elbow.position.y = .706; tool.position.y = .666;
  return { model, tick(t: number) {
    shoulder.rotation.z = .29 + .128 * Math.sin(t * .63);
    elbow.rotation.z = -1.95 - .215 * Math.sin(t * .79);
    tool.rotation.z = -elbow.rotation.z - shoulder.rotation.z;
    tool.rotation.y = .18 * Math.cos(t * .81);
  } };
}

export function miniature(sub: string, model: string, skin: Skin) {
  switch (sub.toUpperCase()) {
    case 'UCSC': return globe(skin);
    case 'TCR': return vault(skin);
    case 'CANONICAL': return cluster(skin);
    case 'SJSU': return manipulator(skin);
    default: return model === 'warp' ? manipulator(skin) : model === 'torus' ? vault(skin) : model === 'cylinders' ? cluster(skin) : globe(skin);
  }
}

export function orrery(points: THREE.Vector3[], skin: Skin) {
  const mast = new Hull(), arms = new Hull(), crown = new Hull();
  const top = Math.max(...points.map(p => p.y)) + .21;
  mast.place(0, 0, 0, 0, 0, pi / 2);
  mast.collar('carbon', .139, .457, .225, 0, 0, 64);
  mast.collar('brass', .14, .472, .053, .417, 0, 64);
  mast.collar('titanium', .267, .386, .098, 0, 0, 64);
  mast.lathe('brass', 0, .306, .335, .522, .157, 48);
  mast.collar('steel', top / 2 + .206, .139, top - .404, 0, 0, 40);
  mast.collar('brass', top, .171, .093, 0, 0, 40);
  mast.collar('carbon', top + .061, .117, .061, 0, 0, 40);
  for (let i = 0; i < 8; i++) {
    const a = tau * i / 8;
    mast.rod(i % 2 ? 'brass' : 'ice', [.418, .14 * Math.sin(a), .14 * Math.cos(a)], [top, .14 * Math.sin(a), .14 * Math.cos(a)], .012);
  }
  for (const [i, pt] of points.entries()) {
    const y = pt.y - .057, r = Math.hypot(pt.x, pt.z);
    mast.collar('carbon', y, .183, .286, .124);
    mast.collar('brass', y - .119, .225, .081, .175);
    mast.collar('brass', y + .119, .225, .081, .175);
    mast.collar('titanium', y, .204, .102, .17);
    mast.collar('lamp', y, .211, .031, .187);
    arms.place(0, y, 0, 0, Math.atan2(-pt.z, pt.x));
    arms.box('brass', r / 2 - .394, 0, 0, r + .788, .083, .188);
    arms.box('carbon', r / 2 + .071, .047, 0, r - .149, .033, .122);
    arms.box('ice', r / 2 + .071, .066, 0, r - .163, .011, .047);
    arms.collar('steel', -.675, .141, .281, 0);
    arms.collar('carbon', -.821, .112, .023, 0);
    arms.collar('brass', -.839, .085, .021, 0);
    arms.collar('lamp', -.85, .045, .016, 0);
    for (const x of [-.782, -.566]) arms.collar('brass', x, .157, .056, .128);
    for (const side of [-1, 1]) {
      arms.rod('steel', [.159, -.108, side * .108], [r, -.108, side * .108], .031);
      for (let j = 0; j < 3; j++) {
        const x = .3 + j * (r - .6) / 3;
        arms.rod('brass', [x, -.108, side * .108], [x + .18, 0, side * .074], .016);
        arms.box('steel', x + .18, 0, .096 * side, .077, .096, .021);
        arms.rod('titanium', [x + .18, 0, .1 * side], [x + .18, 0, .117 * side], .025);
      }
    }
    arms.place(pt.x, pt.y, pt.z, 0, 0, pi / 2);
    arms.collar('carbon', -.057, .353, .198, 0, 0, 48);
    arms.collar('brass', -.134, .367, .038, .337, 0, 48);
    arms.collar(i === points.length - 1 ? 'lamp' : 'ice', -.031, .356, .038, .341, 0, 48);
    arms.collar('titanium', .047, .321, .043, 0, 0, 48);
    arms.collar('brass', .079, .254, .038, 0, 0, 48);
  }
  const height = top + .455;
  crown.place(0, 0, 0, 0, 0, pi / 2);
  crown.globe('lamp', .113);
  crown.hoop('titanium', .32, .023, .036);
  for (const a of [0, pi / 2]) {
    crown.place(0, 0, 0, 0, a, .36);
    crown.hoop('brass', .398, .019, .039);
  }
  crown.place();
  crown.rod('brass', [0, -.41, 0], [0, .411, 0], .023);
  const base = piece(mast, skin, 'Azimuth spindle'), orbit = piece(arms, skin, 'Counterweighted arms');
  const star = piece(crown, skin, 'Armillary sphere');
  star.position.y = height;
  base.add(orbit, star);
  return { base, orbit, star };
}

export function carriage(skin: Skin) {
  const h = new Hull();
  h.place(0, 0, 0, 0, 0, pi / 2);
  h.collar('steel', .14, .194, .141, 0);
  h.collar('brass', .155, .201, .029, .178);
  h.collar('titanium', .242, .151, .087, 0);
  return piece(h, skin, 'Lift');
}
