// The random points of a room: the lightning in Earth's storms and the dust in the air.
import { B, V } from '../kit/index.ts';

export function stormPoints(earth, SUN, CAM) {
  const C = B(earth.c), U = B(earth.u).normalize(), pos = [], seed = [];
  const across = V().crossVectors(U, SUN).normalize(), sunward = SUN.clone().addScaledVector(U, -SUN.dot(U)).normalize(), jit = () => (Math.random() - 0.5) * 0.035;
  for (const [a, b, n] of [[-0.09, -0.16, 7], [0.07, -0.21, 6], [-0.2, -0.1, 5], [0.16, -0.13, 6], [0.0, -0.27, 5]]) {
    for (let i = 0; i < n; i++) {
      const p = U.clone().addScaledVector(across, a + jit()).addScaledVector(sunward, b + jit()).normalize().multiplyScalar(earth.r * 1.002).add(C).sub(CAM).setLength(870);
      pos.push(p.x, p.y, p.z); seed.push(a * 91.7 + b * 37.3 + Math.random() * 0.3);
    }
  }
  return { pos, seed };
}

export function dustPoints() {
  const N = 1200, rnd = Math.random, pos = Array.from({ length: N }, () => [(rnd() - 0.5) * 13, rnd() * 9 + 0.2, 4 - rnd() * 30]).flat();
  return { pos, seed: Array.from({ length: N }, () => rnd() * 100) };
}
