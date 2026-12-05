// The head of a room.glb, read from its room.head.json or by range, and a copy of it with no vertex data: the parts that a scene graph needs to build its materials.
export interface Accessor { count: number; componentType: number; type: string; bufferView?: number; byteOffset?: number; normalized?: boolean; sparse?: unknown; min?: number[]; max?: number[] }
export interface Gltf {
  accessors?: Accessor[]; bufferViews?: unknown[]; buffers?: unknown[]; images?: unknown[]; textures?: unknown[]; samplers?: unknown[];
  extensionsUsed?: string[]; extensionsRequired?: string[]; [key: string]: unknown;
}

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942, FIRST = 32768, MAX_JSON = 4 << 20;
const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const ITEMS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const DROPPED = new Set(['EXT_meshopt_compression', 'KHR_draco_mesh_compression']);

function flat(parts: Uint8Array[], n: number) {
  if (parts.length === 1 || !n) return (parts[0] ?? new Uint8Array(0)).subarray(0, n);
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { if (at >= n) break; const take = p.subarray(0, n - at); out.set(take, at); at += take.length; }
  return out;
}
const pad4 = (n: number) => Math.ceil(n / 4) * 4;

export function jsonLength(head: Uint8Array): number | null {
  if (head.length < 20) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(16, true) !== JSON_CHUNK) throw new Error('not a binary glTF file');
  return view.getUint32(12, true);
}

export interface ReadOptions { signal?: AbortSignal; between?(): Promise<void>; head?: string }

function asGltf(url: string, text: string): Gltf {
  const json: unknown = JSON.parse(text);
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error(`${url}: the JSON chunk is not an object`);
  return json as Gltf;
}

async function readHeadFile(url: string, signal?: AbortSignal): Promise<{ json: Gltf; bytes: number } | null> {
  const response = await fetch(url, { signal });
  if (!response.ok || /text\/html/.test(response.headers.get('content-type') ?? '')) { await response.body?.cancel(); return null; }
  const body = new Uint8Array(await response.arrayBuffer());
  if (body.byteLength > MAX_JSON) throw new Error(`${url}: the JSON chunk has ${body.byteLength} bytes, more than ${MAX_JSON}`);
  return { json: asGltf(url, new TextDecoder().decode(body)), bytes: body.byteLength };
}

export async function readHead(url: string, { signal, between, head }: ReadOptions = {}): Promise<{ json: Gltf; bytes: number }> {
  if (head) {
    const file = await readHeadFile(head, signal);
    if (file) return file;
    await between?.();
  }
  const parts: Uint8Array[] = [];
  let have = 0, bytes = 0, need = FIRST, length: number | null = null;
  while (have < need) {
    if (have) await between?.();
    if (signal?.aborted) throw signal.reason;
    const response = await fetch(url, { headers: { Range: `bytes=${have}-${need - 1}` }, signal });
    if (response.status === 416) break;
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const partial = response.status === 206, start = /^bytes (\d+)-/.exec(response.headers.get('content-range') ?? '')?.[1];
    if (partial && (start === undefined || +start !== have)) throw new Error(`${url}: the range starts at ${start ?? 'an unknown byte'}, not at ${have}`);
    const body = new Uint8Array(await response.arrayBuffer());
    bytes += body.byteLength;
    if (!partial) { parts.length = 0; have = 0; }
    parts.push(body); have += body.byteLength;
    if (length === null) length = jsonLength(flat(parts, Math.min(have, 20)));
    if (length !== null) {
      if (length > MAX_JSON) throw new Error(`${url}: the JSON chunk has ${length} bytes, more than ${MAX_JSON}`);
      need = 20 + length;
    }
    if (!partial || !body.byteLength) break;
  }
  const all = flat(parts, have);
  if (length === null || have < 20 + length) throw new Error(`${url}: the file ends before its JSON chunk`);
  return { json: asGltf(url, new TextDecoder().decode(all.subarray(20, 20 + length))), bytes };
}

export function skeleton(source: Gltf): ArrayBuffer {
  const views: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let at = 0;
  const accessors = (source.accessors ?? []).map((a, i): Accessor => {
    const count = Math.min(a.count, 3), byteLength = pad4((SIZE[a.componentType] ?? 4) * (ITEMS[a.type] ?? 4) * Math.max(count, 1));
    views.push({ buffer: 0, byteOffset: at, byteLength }); at += byteLength;
    const { sparse: _sparse, ...rest } = a;
    return { ...rest, bufferView: i, byteOffset: 0, count };
  });
  const json: Gltf = { ...source, accessors, bufferViews: views, buffers: [{ byteLength: at }] };
  for (const key of ['images', 'textures', 'samplers']) Reflect.deleteProperty(json, key);
  json.extensionsUsed = (source.extensionsUsed ?? []).filter((e) => !DROPPED.has(e));
  json.extensionsRequired = (source.extensionsRequired ?? []).filter((e) => !DROPPED.has(e));
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonPad = pad4(text.length), binPad = pad4(at);
  const out = new Uint8Array(12 + 8 + jsonPad + 8 + binPad), view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true); view.setUint32(4, 2, true); view.setUint32(8, out.length, true);
  view.setUint32(12, jsonPad, true); view.setUint32(16, JSON_CHUNK, true);
  out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + jsonPad);
  view.setUint32(20 + jsonPad, binPad, true); view.setUint32(24 + jsonPad, BIN_CHUNK, true);
  return out.buffer;
}
