// Three.js CubeUV faces and roughness levels for the prefiltered room lighting.
import * as THREE from 'three';

function ray(face: number, u: number, v: number) {
  switch (face) {
    case 0: return [1, v, u];
    case 1: return [-u, 1, -v];
    case 2: return [-u, v, 1];
    case 3: return [-1, v, -u];
    case 4: return [-u, -1, v];
    default: return [u, v, -1];
  }
}

const roughness = [1, .8, 2 / 3, 8 / 15, .4, .305, .21];

export function cubeLayout(panorama: number) {
  const height = THREE.MathUtils.floorPowerOfTwo(panorama);
  const side = height / 4, width = 3 * Math.max(112, side);
  const position: number[] = [], direction: number[] = [], vertices: number[] = [];
  const largest = Math.log2(side);
  for (let mip = largest; mip >= -2; mip--) {
    const size = 2 ** Math.max(4, mip);
    const r = roughness[mip + 2] ?? 2 ** (-.5 * mip) / 1.16;
    const level = mip === largest ? 0 : r * 4;
    for (let face = 0; face < 6; face++) {
      const x = Math.max(4 - mip, 0) * 48 + (face % 3) * size;
      const y = height - 4 * size + (face >= 3 ? size : 0);
      const first = position.length / 3;
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        position.push((2 * x + (u + 1) * size) / width - 1, (2 * y + (v + 1) * size) / height - 1, 0);
        direction.push(...ray(face, u * size / (size - 2), v * size / (size - 2)), level);
      }
      vertices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('direction', new THREE.Float32BufferAttribute(direction, 4));
  geometry.setIndex(vertices);
  return { geometry, width, height };
}
