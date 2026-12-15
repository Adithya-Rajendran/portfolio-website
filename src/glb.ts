// Binary glTF downloads, gzip decoding, header checks and the original model fallback.
export async function unpackGLB(url: string, options: RequestInit) {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const response = await fetch(url, options);
    if (response.ok && response.body) {
      const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const header = new DataView(bytes);
      if (bytes.byteLength >= 20 && header.getUint32(0, true) === 0x46546c67 && header.getUint32(4, true) === 2 && header.getUint32(8, true) === bytes.byteLength) return bytes;
    }
  } catch {}
  return null;
}

export async function readGLB(url: string, signal: AbortSignal) {
  if (signal.aborted) throw signal.reason;
  const packed = await unpackGLB(url + '.gz', { signal });
  if (signal.aborted) throw signal.reason;
  if (packed) return packed;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.arrayBuffer();
}
