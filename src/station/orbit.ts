// The orbital inspector, assembly selection, spin, separation and camera controls.
import {
  ACESFilmicToneMapping, Box3, MathUtils, Mesh, PerspectiveCamera, Raycaster, Scene, Spherical, Vector2, Vector3, WebGLRenderer,
  type Object3D, type Material,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { layoutPins, type Point, type Anchor } from './layoutPins.ts';
import { shadow, surface } from './surface.ts';

const home = new Vector3(1, .36, .84).normalize();
const up = new Vector3(0, 1, 0).applyAxisAngle(home, MathUtils.degToRad(18));
const xAxis = new Vector3(1, 0, 0);
const tau = Math.PI * 2;
const view = (direction: Vector3, distance: number, centre = new Vector3()) =>
  ({ camera: direction.clone().setLength(distance).add(centre), target: centre });
type View = ReturnType<typeof view>;
type Flight = { from: View; to: View; start: number; spread: number };
export const orbitView = (spread: number) => view(home.clone().lerp(new Vector3(.47, .25, 1), spread), 1330 + spread * 600);

export async function orbit(modal: HTMLDialogElement, assembly: HTMLSelectElement, signal: AbortSignal, fail: () => void, bytes: ArrayBuffer) {
  const find = <T extends Element = HTMLElement>(selector: string) => modal.querySelector<T>(selector)!;
  const previous = find<HTMLCanvasElement>('#model');
  const canvas = previous.cloneNode(false) as HTMLCanvasElement;
  previous.replaceWith(canvas);
  const stage = canvas.parentElement!;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  const scene = new Scene();
  const camera = new PerspectiveCamera(25, 1, .6, 4800);
  camera.position.copy(orbitView(0).camera);
  camera.up.copy(up);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 48;
  controls.maxDistance = 2800;
  controls.rotateSpeed = .72;
  controls.zoomSpeed = 1.15;
  const light = shadow(renderer, scene, stage.clientWidth < 800 ? 1024 : 2048);
  const normal = surface(light), focus = surface(light, 1);
  const pins = Array.from(modal.querySelectorAll<HTMLButtonElement>('[data-pin]'), (button) => {
    const leader = find<SVGGElement>('[data-leader="' + button.dataset.pin + '"]');
    return { button, leader, line: leader.querySelector('path')!, offset: undefined as Point | undefined };
  });
  type Pin = typeof pins[number];
  const hidePin = (pin: Pin) => {
    if (pin.button.hidden) return;
    pin.button.hidden = true;
    pin.leader.removeAttribute('transform');
    pin.offset = undefined;
  };
  let frame = 0, size: ResizeObserver | undefined;
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    size?.disconnect();
    for (const pin of pins) hidePin(pin);
    scene.traverse((node) => { if (node instanceof Mesh) node.geometry.dispose(); });
    light.dispose();
    normal.dispose();
    focus.dispose();
    controls.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  }, { once: true });
  canvas.addEventListener('webglcontextlost', fail, { signal });
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
  if (signal.aborted) return;
  scene.add(gltf.scene);

  const options = new Map(Array.from(assembly.options, (item) => [item.value, item]));
  const groups = gltf.scene.children.map((obj) => {
    const id = obj.name;
    const option = options.get(id)!;
    const direction = id.startsWith('A') ? 1 : id.startsWith('B') ? -1 : 0;
    const offset = direction ? direction * (id.includes('R') ? 256 : 154) : id.startsWith('PV') ? -140 : id.startsWith('HX') ? 140 : 0;
    const centre = option.dataset.angle !== undefined
      ? new Vector3(Number(option.dataset.x), 0, -Number(assembly.dataset.radius)).applyAxisAngle(xAxis, MathUtils.degToRad(Number(option.dataset.angle)))
      : new Box3().setFromObject(obj, true).getCenter(new Vector3());
    const meshes: Mesh[] = [];
    obj.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      (node.material as Material).dispose();
      node.material = normal;
      node.userData.assembly = id;
      meshes.push(node);
    });
    return { id, obj, meshes, direction, offset, baseX: obj.position.x, centre, pin: pins.find((pin) => pin.button.dataset.pin === id) };
  });
  if (groups.length !== options.size - 1) throw new Error('The drawing register and the model do not match.');

  const spin = find('[data-spin]'), labels = find('[data-pins]'), explode = find('[data-explode]');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let angle = 0, running = false, separate = false, markers = true, spread = 0;
  let flight: Flight | undefined, last = 0, width = 0, height = 0, pinWidth = 0, pinHeight = 0, resized = false;
  let heldPointer: number | undefined;
  const project = new Vector3();
  const speed = tau * Number(assembly.dataset.rpm) / 60;
  const button = (element: HTMLElement, active: boolean) => element.setAttribute('aria-pressed', String(active));

  function position(centre: Vector3, node: Object3D) {
    return project.copy(centre).applyQuaternion(node.quaternion).add(node.position);
  }

  function display() {
    spin.textContent = running ? 'Pause' : 'Spin';
    labels.textContent = assembly.value ? 'All rooms' : 'Labels';
    button(spin, running);
    button(labels, markers && !assembly.value);
    button(explode, separate);
    const option = assembly.selectedOptions[0]!;
    find('#part-name').textContent = option.dataset.title!;
    const detail = separate && !option.value ? 'Exploded view. The wheels, rims and utilities are separated along the docking axis.' : option.dataset.story!;
    find('#part-detail').textContent = running && !option.value ? 'Counter-rotation at ' + assembly.dataset.rpm + ' rpm. Select any part to pause and inspect.' : detail;
    find<HTMLAnchorElement>('#part-plan').href = '#ar-' + option.dataset.code;
    const room = find<HTMLAnchorElement>('#part-room');
    room.hidden = !option.dataset.path;
    if (option.dataset.path) room.href = option.dataset.path + '?view=3d';
    else room.removeAttribute('href');
    for (const group of groups) {
      for (const mesh of group.meshes) mesh.material = group.id === option.value ? focus : normal;
    }
  }

  function moveParts() {
    for (const { obj, direction, offset, baseX } of groups) {
      obj.position.x = baseX + spread * offset;
      obj.rotation.x = direction * angle;
    }
  }

  function placeLabels() {
    if (!width || !height) return;
    const anchors: (Anchor & { pin: Pin })[] = [];
    for (const { pin, obj, centre } of groups) {
      if (!pin) continue;
      if (!markers || assembly.value) { hidePin(pin); continue; }
      const p = position(centre, obj).project(camera);
      const x = (.5 + p.x / 2) * width, y = (.5 - p.y / 2) * height;
      if (p.z > 1 || p.z < -1 || x < 1 || y < 1 || x > width || y > height) { hidePin(pin); continue; }
      anchors.push({ x, y, pin, offset: pin.offset });
    }
    const positions = layoutPins(anchors, width, height, pinWidth, pinHeight);
    for (const [i, { x, y, pin }] of anchors.entries()) {
      const label = positions[i];
      if (!label) { hidePin(pin); continue; }
      const dx = label.x - x, dy = label.y - y;
      const end = Math.max(0, 1 - Math.min((pinWidth / 2 - 2) / Math.abs(dx), (pinHeight / 2 - 2) / Math.abs(dy)));
      pin.offset = { x: dx, y: dy };
      if (pin.button.hidden) pin.button.hidden = false;
      pin.button.style.transform = 'translate(' + label.x + 'px,' + label.y + 'px) translate(-50%,-50%)';
      pin.leader.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      pin.line.setAttribute('d', 'M0 0L' + dx * end + ' ' + dy * end);
    }
  }

  function request() {
    if (!frame && !document.hidden && !signal.aborted) frame = requestAnimationFrame(draw);
  }

  function draw(time: number) {
    frame = 0;
    if (document.hidden || signal.aborted || heldPointer !== undefined) return;
    if (running) {
      if (!resized && last && time - last < (width < 720 ? 31 : 15)) { request(); return; }
      angle = (angle + (last ? time - last : 0) * .001 * speed) % tau;
      last = time;
    }
    if (flight) {
      const t = media.matches ? 1 : MathUtils.smootherstep(time - flight.start, 0, 760);
      camera.position.lerpVectors(flight.from.camera, flight.to.camera, t);
      controls.target.lerpVectors(flight.from.target, flight.to.target, t);
      spread = MathUtils.lerp(flight.spread, Number(separate), t);
      if (t >= 1) flight = undefined;
      controls.update();
    }
    resized = false;
    moveParts();
    light.cast(angle, spread);
    renderer.render(scene, camera);
    placeLabels();
    if (running || flight) request();
  }

  function select(id: string) {
    assembly.value = id;
    running = false;
    const destination = Number(separate);
    const group = groups.find((item) => item.id === id);
    let to = orbitView(destination);
    if (group) {
      const { centre, direction, offset } = group;
      const target = centre.clone().applyAxisAngle(xAxis, direction * angle);
      target.x += destination * offset;
      if (group.pin) {
        const radial = new Vector3(0, target.y, target.z).normalize();
        const tangent = new Vector3().crossVectors(xAxis, radial);
        const forward = tangent.multiplyScalar(.8).addScaledVector(xAxis, .93 * direction).addScaledVector(radial, -.23);
        to = view(forward, 186, target);
      } else if (id.endsWith('00')) {
        to = id === 'F00' ? view(new Vector3(.25, .44, .9), 1040, target)
          : view(new Vector3(.48 * direction, .21, 1), 264, target);
      } else if (id.includes('R')) to = view(new Vector3(1.5 * direction, .22, .65), 1260, target);
      else to = view(id.startsWith('PV') ? new Vector3(-.68, 1, .28) : new Vector3(.54, .3, 1), 253, target);
    }
    flight = { from: { camera: camera.position.clone(), target: controls.target.clone() }, to, start: performance.now(), spread };
    display();
    request();
  }

  function interrupt() {
    if (flight) {
      flight = undefined;
      spread = Number(separate);
      request();
    }
  }

  controls.addEventListener('change', request);
  controls.addEventListener('start', interrupt);
  assembly.addEventListener('change', () => select(assembly.value), { signal });
  for (const { button: pin } of pins) {
    pin.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || (!running && !flight)) return;
      pin.setPointerCapture(event.pointerId);
      heldPointer = event.pointerId;
    }, { signal });
    pin.addEventListener('lostpointercapture', (event) => {
      if (heldPointer !== event.pointerId) return;
      heldPointer = undefined;
      last = 0;
      request();
    }, { signal });
    pin.addEventListener('click', () => { select(pin.dataset.pin!); assembly.focus(); }, { signal });
  }
  spin.addEventListener('click', () => {
    if (assembly.value) select('');
    running = !running;
    last = 0;
    display();
    request();
  }, { signal });
  labels.addEventListener('click', () => {
    markers = !markers;
    if (assembly.value) { markers = true; select(''); }
    display();
    request();
  }, { signal });
  explode.addEventListener('click', () => {
    separate = !separate;
    select('');
  }, { signal });
  find('[data-reset]').addEventListener('click', () => {
    separate = false;
    angle = 0;
    markers = true;
    for (const pin of pins) pin.offset = undefined;
    select('');
  }, { signal });

  function changeView(multiplier: number, left = 0, vertical = 0) {
    interrupt();
    const orbit = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    orbit.theta += left;
    orbit.phi = MathUtils.clamp(orbit.phi + vertical, .015, Math.PI - .015);
    orbit.radius = MathUtils.clamp(orbit.radius * multiplier, controls.minDistance, controls.maxDistance);
    camera.position.setFromSpherical(orbit).add(controls.target);
    controls.update();
    request();
  }

  for (const zoom of modal.querySelectorAll<HTMLButtonElement>('[data-distance]')) {
    zoom.addEventListener('click', () => changeView(1.25 ** Number(zoom.dataset.distance)), { signal });
  }
  canvas.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === '+' || key === '=') changeView(.8);
    else if (key === '-') changeView(1.25);
    else if (key.startsWith('Arrow')) {
      changeView(1, key === 'ArrowLeft' ? -.12 : key === 'ArrowRight' ? .12 : 0, key === 'ArrowUp' ? -.12 : key === 'ArrowDown' ? .12 : 0);
    } else return;
    event.preventDefault();
  }, { signal });

  let pointer: Vector2 | undefined;
  canvas.addEventListener('pointerdown', (event) => {
    pointer = event.isPrimary && event.button === 0 ? new Vector2(event.clientX, event.clientY) : undefined;
  }, { signal });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointer || Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY) > 5) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((pointer.x - rect.left) * 2 / rect.width - 1, 1 - (pointer.y - rect.top) * 2 / rect.height);
    const pick = new Raycaster();
    pick.setFromCamera(pointer, camera);
    const hit = pick.intersectObjects(scene.children, true)[0];
    if (hit) select(hit.object.userData.assembly as string);
    pointer = undefined;
  }, { signal });

  document.addEventListener('visibilitychange', () => {
    heldPointer = undefined;
    last = 0;
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
    else request();
  }, { signal });
  size = new ResizeObserver(() => {
    resized = true;
    width = Math.max(1, stage.clientWidth);
    height = Math.max(1, stage.clientHeight);
    const style = getComputedStyle(pins[0]!.button);
    pinWidth = parseFloat(style.minWidth);
    pinHeight = parseFloat(style.minHeight);
    for (const pin of pins) pin.offset = undefined;
    camera.aspect = width / height;
    camera.fov = 2 * MathUtils.radToDeg(Math.atan(.222 / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_000_000 / (width * height)));
    renderer.setSize(Math.floor(width * scale), Math.floor(height * scale), false);
    request();
  });
  size.observe(stage);
  display();
  moveParts();
  request();
}
