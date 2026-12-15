// Folded metal dispatch glider suspended over the communications pedestal.
import * as THREE from 'three';
import { GLOW } from '../kit/index.ts';

export function courier(root: THREE.Group) {
  type Point = [number, number, number];
  const pivot = new THREE.Group(), faces: number[] = [], tint: number[] = [], lines: number[] = [];
  function fold(a: Point, b: Point, c: Point, color: number) {
    const shade = new THREE.Color(color);
    faces.push(...a, ...b, ...c);
    for (const light of [1.52, .55, .87]) tint.push(...shade.clone().multiplyScalar(light).toArray());
  }
  const nose: Point = [0, .057, -.85], spine: Point = [0, -.208, .497];
  for (const sign of [-1, 1]) {
    const keel: Point = [sign * .042, -.206, .492];
    const crease: Point = [sign * .111, .071, .328];
    const wing: Point = [sign * .661, .168, .601];
    const edge: Point = [sign * .53, .13, .552];
    const flap: Point = [sign * .627, .058, .528];
    fold(nose, crease, edge, sign < 0 ? 0xe1cfad : 0xdceaff);
    fold(nose, edge, wing, 0xf7963e);
    fold(nose, wing, flap, 0x966142);
    fold(wing, edge, flap, 0x99602b);
    fold(nose, keel, crease, sign < 0 ? 0x5786a2 : 0x294662);
    fold(nose, spine, keel, 0xe3a957);
    fold(keel, spine, crease, 0x142435);
    lines.push(...nose, ...crease, ...crease, ...wing, ...wing, ...nose, ...keel, ...crease);
  }
  const foil = new THREE.BufferGeometry();
  foil.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
  foil.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const ink = new THREE.BufferGeometry();
  ink.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const edges = new THREE.LineSegments(ink, new THREE.LineBasicMaterial({ color: 0x8eeaff, ...GLOW, opacity: .47 }));
  const paper = new THREE.Mesh(foil, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  pivot.add(paper, edges);
  root.add(pivot);
  const waves = [0, 1, 2].map(() => {
    const wave = new THREE.Mesh(new THREE.TorusGeometry(1, .008, 5, 80), new THREE.MeshBasicMaterial({ color: 0x89ceff, ...GLOW }));
    root.add(wave); wave.rotation.x = -Math.PI / 2;
    return wave;
  });
  return (t: number, amount: number) => {
    pivot.visible = amount > .01;
    pivot.rotation.set(.326 + .039 * Math.sin(t * .9), -.994 + .293 * Math.sin(t * .413), -.158);
    pivot.position.set(0, .201 + .055 * Math.sin(1.24 * t), -.05);
    pivot.scale.setScalar(amount * .99);
    waves.forEach((wave, i) => {
      const p = (t * .299 + i / 3) % 1;
      wave.visible = pivot.visible; wave.material.opacity = .686 * Math.sin(Math.PI * p) * amount;
      wave.position.y = -.537 + p * .391; wave.scale.setScalar(.16 + p * .43);
    });
  };
}
