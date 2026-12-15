// The browser materials for the screens and the additive projections in the room pictures.
import * as THREE from 'three';
import '../src/styles/tokens.css';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { EXRExporter } from 'three/addons/exporters/EXRExporter.js';
import { loadData } from '../src/content/load.js';
import { furnish } from '../src/content/site.js';
import { createLibrary } from '../src/engine/library.ts';
import { createHologram } from '../src/engine/hologram.ts';
import { createRouteMap } from '../src/engine/routemap.ts';
import { createComms } from '../src/engine/comms.ts';
import { createDrone } from '../src/engine/drone.ts';
import { B, V, uPx, uTime } from '../src/engine/kit/index.ts';

async function projection(renderer, room, info) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(info.fov, 16 / 9, 0.1, 500);
  camera.position.copy(B(info.cam));
  camera.lookAt(B(info.tgt));
  const display = info.holo
    ? createHologram({ scene, position: B(info.holo).add(V(0, .1, 0)), text: room.hologram })
    : createRouteMap({ scene, center: B(info.map.c), stops: room.stations, radius: info.map.r, gain: 1.6 });
  const target = new THREE.WebGLRenderTarget(3840, 2160, { type: THREE.HalfFloatType });
  uPx.value = target.height / (2 * Math.tan(info.fov * Math.PI / 360));
  uTime.value = info.holo ? 5 : 10;
  display.face?.(camera.position);
  display.update(uTime.value);
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const data = await new EXRExporter().parse(renderer, target);
  renderer.setRenderTarget(null);
  target.dispose();
  return dataURL(data);
}

function dataURL(data) {
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([data]));
  });
}

async function vehicles(room, info, images) {
  const scene = new THREE.Scene(), assembly = new THREE.Scene();
  const thing = info.drone
    ? createDrone({ scene, dock: B(info.drone.dock), deliver: B(info.drone.deliver), slots: info.drone.slots.map(B), volumes: room.volumes })
    : createComms({ scene, center: B(info.comms.c), facing: B(info.comms.facing).setY(0).normalize(), text: room.comms, view: () => [1600, 900] });
  for (let i = 0; i < 150; i++) thing.update(i / 60, 1 / 60);
  thing.root.updateWorldMatrix(true, true);
  thing.root.traverseVisible((object) => {
    if (!object.isMesh) return;
    let material = object.material, name = object.name;
    if (!material.visible || material.opacity < .005) return;
    if (material.isMeshBasicMaterial) {
      material = material.vertexColors
        ? new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, metalness: .35, roughness: .42 })
        : new THREE.MeshStandardMaterial({ color: 0, emissive: material.color, emissiveIntensity: 2.4 * material.opacity });
    } else if (!material.isMeshStandardMaterial) return;
    const mesh = new THREE.Mesh(object.geometry, material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(object.matrixWorld);
    assembly.add(mesh);
  });
  images[info.room + '.glb'] = await dataURL(await new GLTFExporter().parseAsync(assembly, { binary: true }));
  thing.dispose?.();
}

export async function displays(cameras = {}) {
  let state = 313;
  Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  performance.now = () => 4000;
  Date.now = () => 43464000;
  await Promise.all([document.fonts.load('500 16px "Space Grotesk"'), document.fonts.load('500 16px "IBM Plex Mono"')]);
  const [content, site] = await loadData();
  if (!site.profile || !site.posts.length || !site.projects.length) throw new Error('Build public pages first');
  furnish(content, site);
  const renderer = new THREE.WebGLRenderer(), images = {};
  for (const [id, room] of Object.entries(content.rooms)) {
    const info = cameras[id] ?? await fetch('/assets/' + id + '/scene.json').then((response) => response.json());
    for (const card of room.screens.list) {
      if (card.layout === 'catalogue') Object.assign(card, { volumes: room.volumes, selected: -1, rev: 0 });
    }
    const screens = createLibrary(room.screens, 1);
    info.screens.forEach((name, i) => {
      const texture = screens.materials[i % screens.materials.length].uniforms.map.value;
      images[id + '-' + name + '.png'] = texture.userData.canvas.toDataURL();
    });
    renderer.setRenderTarget(null);
    screens.dispose();
    if (info.holo || info.map) images[id + '.exr'] = await projection(renderer, room, info);
    if (info.drone || info.comms) await vehicles(room, info, images);
  }
  renderer.dispose();
  return images;
}
