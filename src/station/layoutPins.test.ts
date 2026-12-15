// Projected room markers during rotation, separation and viewport changes.
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import design from '../../station/design.json';
import { layoutPins, type Point } from './layoutPins.ts';
import { orbitView } from './orbit.ts';

const { spin, structure } = design;
const radius = spin.radius - structure.deckOffset;
const rooms = spin.rotors.flatMap(({ phase, sign, locations }) =>
  locations.map((_, i) => ({ sign, station: phase + i * 360 / locations.length })));

function clearance(labels: Point[], width: number, height: number, pinWidth: number) {
  let gap = Infinity;
  for (const [i, { x, y }] of labels.entries()) {
    gap = Math.min(gap, x - pinWidth / 2, width - x - pinWidth / 2, y - 22, height - y - 22);
    for (const p of labels.slice(0, i)) {
      gap = Math.min(gap, Math.max(Math.abs(x - p.x) - pinWidth, Math.abs(y - p.y) - 44));
    }
  }
  return gap;
}

test('the exploded overview fits both rims at every viewing angle', () => {
  const extent = Math.hypot(structure.plane + 256 + structure.rimAxial, structure.rimOuter);
  const minimumDistance = extent * Math.hypot(1, 1 / (.222 * .94));
  expect(orbitView(1).camera.length()).toBeGreaterThanOrEqual(minimumDistance);
});

test.each([[1280, 572, 128], [920, 428, 128], [390, 571, 84], [360, 320, 84], [320, 250, 50], [336, 264, 60]])(
  'room targets stay clear for one full revolution on a %i by %i stage', (width, height, pinWidth) => {
    const home = orbitView(0).camera, exploded = orbitView(1).camera;
    const camera = new PerspectiveCamera(360 / Math.PI * Math.atan(.222 / Math.min(1, width / height)), width / height, .6, 4800);
    camera.up.applyAxisAngle(home.clone().normalize(), Math.PI / 10);
    for (const origin of [home, new Vector3(home.length(), 0, 0), new Vector3(0, 0, home.length()), exploded]) {
      const spread = Number(origin === exploded);
      camera.position.copy(origin);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      let offsets: Point[] = [];
      for (let turn = 0; turn <= 360; turn += 3) {
        const anchors = rooms.map(({ station, sign }, i) => {
          const angle = (station + sign * turn) * Math.PI / 180;
          const p = new Vector3(sign * (structure.plane + 154 * spread), radius * Math.sin(angle), -radius * Math.cos(angle)).project(camera);
          return { x: (.5 + p.x / 2) * width, y: (.5 - p.y / 2) * height, offset: offsets[i] };
        });
        const labels = layoutPins(anchors, width, height, pinWidth, 44);
        expect(labels).toHaveLength(anchors.length);
        expect(clearance(labels, width, height, pinWidth)).toBeGreaterThanOrEqual(7);
        const covered = anchors.some((a) => labels.some((p) => Math.abs(a.x - p.x) < pinWidth / 2 + 3 && Math.abs(a.y - p.y) < 25));
        expect(covered).toBe(false);
        offsets = labels.map((p, i) => ({ x: p.x - anchors[i]!.x, y: p.y - anchors[i]!.y }));
      }
    }
  },
);

test('coincident anchors can resize down to exactly two columns and three rows', () => {
  const anchors = Array.from({ length: 6 }, () => ({ x: 60, y: 80 }));
  for (const width of [390, 320, 220, 156, 121]) {
    const labels = layoutPins(anchors, width, 160, 50, 44);
    expect(labels).toHaveLength(6);
    expect(clearance(labels, width, 160, 50)).toBeGreaterThanOrEqual(7);
  }
  expect(layoutPins(anchors, 64, 160, 50, 44)).toHaveLength(3);
  expect(layoutPins(anchors, 0, 0, 50, 44)).toEqual([]);
});
