// Camera views and annotation points on the models in the fabrication bay.
import design from '../../../station/design.json';
import type { ExhibitCamera } from '../types.ts';

function local(cx: number, cy: number, cz: number, angle: number) {
  const a = angle * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
  return (x: number, y: number, z: number) => [cx + x * c - y * s, cz + z, -cy - x * s - y * c];
}

const rover = local(-4.6, 2.5, .425, -28);
const board = local(-4.6, 12.5, .425, 20);
const rack = local(4.6, 12.5, .425, -21);
const station = local(0, 19, 3.1, -42);
const sign = [-1, 1];
const marks = sign.flatMap((x) => sign.flatMap((y) => sign.map((z) => rover(.889 * x, .817 * y, .874 + .838 * z))));
const rows = Array.from({ length: 7 }, (_, i) => rack(.358, -.49, .23 + .089 + .186 * (7 - i)));
export const intervals = 96;
const tracks = design.spin.rotors.flatMap((rotor) => Array.from({ length: intervals }, (_, i) => {
  const a = rotor.sign * i * 2 * Math.PI / intervals + rotor.phase * Math.PI / 180;
  const radius = design.structure.rimOuter / 100;
  return station(rotor.sign * design.structure.plane / 100, radius * Math.cos(a), radius * Math.sin(a));
}));

export const displays: Record<ExhibitCamera['key'], ExhibitCamera> = {
  rover: { key: 'rover', eye: [-1.22, 2.17, -3.14], aim: rover(0, 0, .89), span: [3.55, 3.42], marks },
  compute: { key: 'compute', eye: [-2.38, 2.78, -10.16], aim: board(0, 0, .93), span: [2.83, 3.22],
    marks: [board(.325, -.575, .35), board(0, 0, 1.27), board(.531, -.636, 1.68)] },
  cloud: { key: 'cloud', eye: rack(-.87, -3.48, 1.4), aim: rack(0, -.08, 1.04), span: [2.38, 2.96], marks: rows },
  wheel: { key: 'wheel', eye: [.53, 4.16, -12.08], aim: station(0, 0, 0), span: [6.5, 6.46], marks: tracks },
};
