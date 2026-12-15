// Bounds of consecutive triangle blocks in a quantized room GLB.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BLOCK = 256 * 3;

export function bounds(index, position) {
  const data = Buffer.alloc(Math.ceil(index.count / BLOCK) * 6);
  for (let i = 0; i < index.count; i += BLOCK) {
    const offset = i / BLOCK * 6, end = Math.min(i + BLOCK, index.count);
    data.fill(255, offset, offset + 3);
    for (let j = i; j < end; j++) for (let k = 0; k < 3; k++) {
      const v = position.getComponent(index.getX(j), k) >> 8;
      data[offset + k] = Math.min(data[offset + k], v);
      data[offset + k + 3] = Math.max(data[offset + k + 3], v);
    }
  }
  return { size: BLOCK, count: index.count, data: data.toString('base64') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const groups = {};
  const glb = readFileSync(process.argv[2]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  scene.traverse(mesh => {
    const group = mesh.parent?.userData.grp;
    if (!mesh.isMesh || !group) return;
    const { index, attributes: { position } } = mesh.geometry;
    if (!index || index.count < BLOCK || !(position.array instanceof Uint16Array) || position.normalized) return;
    if (Object.hasOwn(groups, group) || mesh.parent.children.length !== 1) throw Error('Ambiguous packed group ' + group);
    groups[group] = bounds(index, position);
  });
  if (!Object.keys(groups).length) throw Error('No quantized groups found in ' + process.argv[2]);
  process.stdout.write(JSON.stringify(groups));
}
