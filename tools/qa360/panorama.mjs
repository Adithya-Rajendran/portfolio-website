// Overscanned cube faces, fixed-time exposure and the twelve shared boundaries.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rooms } from './paths.mjs';
import { inspectFrame } from './media.mjs';

const directions = [
  ['front', [0, 0, -1], [0, 1, 0]], ['right', [1, 0, 0], [0, 1, 0]],
  ['back', [0, 0, 1], [0, 1, 0]], ['left', [-1, 0, 0], [0, 1, 0]],
  ['top', [0, 1, 0], [0, 0, 1]], ['bottom', [0, -1, 0], [0, 0, -1]],
];

export function seams(faces) {
  function difference(a, b) {
    let forward = 0, reverse = 0;
    for (let i = 0; i < a.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        forward += Math.abs(a[i + c] - b[i + c]);
        reverse += Math.abs(a[i + c] - b[b.length - 4 - i + c]);
      }
    }
    return Math.min(forward, reverse) / (a.length * .75);
  }
  const edges = [];
  for (let i = 0; i < 4; i++) {
    edges.push(difference(faces[i][1], faces[(i + 1) % 4][0]));
    edges.push(difference(faces[i][2], faces[4][[3, 1, 2, 0][i]]));
    edges.push(difference(faces[i][3], faces[5][[2, 1, 3, 0][i]]));
  }
  return edges;
}

export async function panorama(page, key, out, size) {
  const images = await page.evaluate(async ({ eye, directions, size }) => {
    const l = window.__station.debug, cam = l.camera, canvas = l.renderer.domElement, gl = l.renderer.getContext();
    const side = document.createElement('canvas');
    side.width = side.height = size;
    const ctx = side.getContext('2d', { alpha: false, willReadFrequently: true });
    const offset = (canvas.width - size) / 2;
    cam.aspect = 1;
    cam.fov = 2 * Math.atan(canvas.width / size) * 180 / Math.PI;
    cam.updateProjectionMatrix();
    const time = Math.max(20, performance.now() / 1000), result = [];
    for (const [name, direction, up] of directions) {
      const at = direction.map((n, i) => n + eye[i]);
      cam.up.set(...up);
      for (let i = 0; i < 3; i++) l.lightFrame(eye, at, time);
      if (gl.isContextLost() || gl.getError()) throw Error('WebGL error at ' + name);
      ctx.drawImage(canvas, offset, offset, size, size, 0, 0, size, size);
      const image = new Image();
      image.src = side.toDataURL('image/jpeg', .976);
      await image.decode();
      if (image.naturalWidth !== size || image.naturalHeight !== size) throw Error('Invalid face ' + name);
      ctx.drawImage(image, 0, 0);
      const row = (x, y, w, h) => Array.from(ctx.getImageData(x, y, w, h).data);
      const borders = [row(0, 0, 1, size), row(size - 1, 0, 1, size), row(0, 0, size, 1), row(0, size - 1, size, 1)];
      result.push({ name, jpeg: image.src.split(',')[1], borders });
    }
    return result;
  }, { eye: rooms[key].eye, directions, size });
  const edges = seams(images.map(({ borders }) => borders));
  assert(Math.max(...edges) < 40, key + ' cube boundary contrast ' + Math.max(...edges));
  const faces = {};
  for (const { name, jpeg } of images) {
    const bytes = Buffer.from(jpeg, 'base64');
    faces[name] = inspectFrame(bytes);
    writeFileSync(join(out, 'panoramas', key + '-' + name + '.jpg'), bytes);
  }
  assert.equal(new Set(Object.values(faces)).size, 6);
  return { size, edges, faces };
}
