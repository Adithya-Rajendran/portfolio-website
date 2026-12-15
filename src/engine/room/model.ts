// The first room request, geometry and shadow detail, and compressed and regular GLB files.
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { unpackGLB } from '../../glb.ts';
import { params } from '../dev.js';
import { automaticResolution, softwareRenderer } from '../resolution.ts';
import type { SceneInfo } from './info.ts';
import { getTextureQuality, streamHints } from './streaming.ts';

type Geometry = Pick<SceneInfo, 'mobile_model' | 'model_v' | 'model_gzip' | 'v'>;
type Packed = { url: string; bytes: Promise<ArrayBuffer | null> };
type Arrival = { base: string; reading: Promise<SceneInfo>; packed?: Packed };
let first: Arrival | null | undefined;

export function compact(software = false) {
  const pin = parseFloat(params().get('compact') ?? '');
  if (!Number.isNaN(pin)) return !!pin;
  const quality = getTextureQuality(), { handheld, deviceMemory, connection } = streamHints();
  const limited = !!deviceMemory && deviceMemory <= 2;
  const slow = connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g';
  return limited || quality === 'economy' || (quality !== 'ultra' && (software || handheld || slow || !!connection?.saveData));
}

export function roomDetail(base: string, info: Geometry, software = false) {
  const model = info.mobile_model && compact(software) ? 'mobile' : 'room';
  const file = `${base}/${model}.glb`, version = `?v=${info.model_v || info.v || 0}`;
  const gzip = info.model_gzip && typeof DecompressionStream === 'function' ? file + '.gz' + version : null;
  const shadowSize = software && getTextureQuality() !== 'ultra' ? 1024 : 2048;
  return { url: file + version, gzip, shadowSize };
}

async function readScene(base: string): Promise<SceneInfo> {
  const response = await fetch(`${base}/scene.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${base}/scene.json: HTTP ${response.status}`);
  return response.json();
}

export function primeRoom(id: string, gl: WebGL2RenderingContext) {
  if (first !== undefined) return;
  const base = `assets/${id}`;
  const request: Arrival = { base, reading: readScene(base) };
  first = request;
  void request.reading.then((info) => {
    if (first !== request) return;
    const { gzip } = roomDetail(base, info, automaticResolution(params()) && softwareRenderer(gl));
    if (gzip) request.packed = { url: gzip, bytes: unpackGLB(gzip, { priority: 'low' }) };
  }).catch(() => {});
}

export async function roomFiles(base: string, software = false) {
  const request = first;
  first = null;
  const info = await (request?.base === base ? request.reading.catch(() => readScene(base)) : readScene(base));
  const { url, gzip, shadowSize } = roomDetail(base, info, software);
  const bytes = gzip ? (request?.packed?.url === gzip ? request.packed.bytes : unpackGLB(gzip, { priority: 'auto' })) : null;
  return { info, shadowSize, model: { url, bytes } };
}

export async function loadModel(loader: Pick<GLTFLoader, 'loadAsync' | 'parseAsync'>, model: { url: string; bytes: Promise<ArrayBuffer | null> | null }) {
  const bytes = await model.bytes;
  if (bytes) return loader.parseAsync(bytes, model.url.slice(0, model.url.lastIndexOf('/') + 1));
  return loader.loadAsync(model.url);
}
