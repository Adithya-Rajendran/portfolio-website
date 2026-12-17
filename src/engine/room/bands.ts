// Emissive band dimensions and reflected pixel coverage.
import * as THREE from 'three';

export function measureBands(mesh: THREE.Mesh) {
  const { geometry, matrixWorld } = mesh, position = geometry.getAttribute('position');
  const parent = new Int32Array(position.count), aliases = new Map<string, number>();
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const key = point.fromBufferAttribute(position, i).toArray().join(',');
    parent[i] = aliases.get(key) ?? i;
    aliases.set(key, parent[i]);
  }
  function root(i: number) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  const vertex = (i: number) => root(geometry.index?.getX(i) ?? i);
  const count = geometry.index?.count ?? position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const first = vertex(i);
    parent[vertex(i + 1)] = first;
    parent[vertex(i + 2)] = first;
  }
  const bounds = new Map<number, THREE.Box3>();
  for (let i = 0; i < position.count; i++) {
    const id = root(i);
    let box = bounds.get(id);
    if (!box) bounds.set(id, box = new THREE.Box3());
    box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
  }
  const band = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const { min, max } = bounds.get(root(i))!;
    const height = max.y - min.y;
    if (height < .001 || height > .05) continue;
    band.setXYZ(i, (max.y + min.y) * .5, height * .5, Math.min((max.z - min.z) * .5, .026));
  }
  geometry.setAttribute('band', band);
}

export const bandVertex = `uniform float uPx, uMirror;
  attribute vec3 band;
  varying vec3 vW;
  varying vec2 vStrip;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.);
    mat4 vp = projectionMatrix * viewMatrix;
    vW = w.xyz;
    vec4 clip = vp * w;
    gl_Position = clip;
    vStrip = vec2(0., .5);
    if (clip.w < .1 || uMirror < .5 || band.y < 1e-5) return;
    float px = uPx / clip.w;
    float side = clamp((w.y - band.x) / band.y, -1., 1.);
    float radius = px * (band.y + band.z * abs(cameraPosition.y - band.x) / clip.w);
    vStrip = vec2(side * (radius + .5), radius);
    w.y = band.x + vStrip.x / px;
    gl_Position = vp * w;
  }`;
