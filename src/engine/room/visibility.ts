// Conservative per-pass frustum culling for index blocks of a packed room.
import * as THREE from 'three';

const JOIN = 2048 * 3;
type Range = { start: number; count: number; materialIndex: number };
type Blocks = { size: number; count: number; data: string };

function intervals({ size, count, data }: Blocks, margin: number) {
  if (!Number.isInteger(size) || size < 3 || size % 3 || typeof data !== 'string') return;
  const boxes: THREE.Box3[] = [];
  let bytes: string;
  try { bytes = atob(data); } catch { return; }
  if (bytes.length !== Math.ceil(count / size) * 6) return;
  for (let i = 0; i < bytes.length; i += 6) {
    const min = new THREE.Vector3(bytes.charCodeAt(i), bytes.charCodeAt(i + 1), bytes.charCodeAt(i + 2)).multiplyScalar(256);
    const max = new THREE.Vector3(bytes.charCodeAt(i + 3), bytes.charCodeAt(i + 4), bytes.charCodeAt(i + 5)).addScalar(1).multiplyScalar(256);
    if (min.x >= max.x || min.y >= max.y || min.z >= max.z) return;
    boxes.push(new THREE.Box3(min, max).expandByScalar(margin));
  }
  const pool: Range[] = [], ranges: Range[] = [];
  function select(frustum: THREE.Frustum) {
    let n = 0, last: Range | undefined;
    for (let j = 0; j < boxes.length; j++) {
      if (!frustum.intersectsBox(boxes[j])) continue;
      const i = j * size;
      if (!last || i > last.start + last.count + JOIN) {
        last = pool[n] ??= { start: 0, count: 0, materialIndex: 0 };
        last.start = i;
        ranges[n++] = last;
      }
      last.count = Math.min(i + size, count) - last.start;
    }
    ranges.length = n;
  }
  return { ranges, select };
}

export function roomVisibility(scene: THREE.Scene, baked: [THREE.Mesh, THREE.ShaderMaterial][]) {
  const subset: { mesh: THREE.Mesh; select: (f: THREE.Frustum) => void }[] = [];
  for (const [mesh, mat] of baked) {
    const g = mesh.geometry, p = g.attributes.position, index = g.index;
    const packed: Blocks | undefined = mesh.userData.cull;
    if (!packed || !index || index.count !== packed.count || g.groups.length || !(p instanceof THREE.InterleavedBufferAttribute)
      || !(p.array instanceof Uint16Array) || p.normalized || p.itemSize !== 3) continue;
    const copy = mesh.children.find(o => o.userData.depthCopy && o instanceof THREE.Mesh);
    const visible = intervals(packed, .005 / mesh.matrixWorld.getMaxScaleOnAxis());
    if (!visible) continue;
    const { ranges, select } = visible;
    g.groups = ranges;
    mesh.material = [mat];
    if (copy instanceof THREE.Mesh && copy.geometry === g && !Array.isArray(copy.material)) copy.material = [copy.material];
    subset.push({ mesh, select });
  }
  if (!subset.length) return;
  const f = new THREE.Frustum(), vp = new THREE.Matrix4(), local = new THREE.Matrix4();
  scene.onBeforeRender = (_renderer, _scene, camera) => {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const { mesh, select } of subset) {
      select(f.setFromProjectionMatrix(local.multiplyMatrices(vp, mesh.matrixWorld)));
    }
  };
}
