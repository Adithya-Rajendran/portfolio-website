// Asynchronous brightness check of the first multisampled frame.
export interface FrameProbe {
  black(): boolean | undefined;
  dispose(): void;
}

const positions = [.25, .5, .75];
const count = positions.length ** 2;

export function firstFrame(gl: WebGL2RenderingContext): FrameProbe | null {
  const bytes = new Uint8Array(count * 4);
  const buffer = gl.createBuffer();
  if (!buffer) return null;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes.byteLength, gl.STREAM_READ);
  let offset = 0;
  for (const v of positions) for (const u of positions) {
    gl.readPixels(Math.floor(u * gl.drawingBufferWidth), Math.floor(v * gl.drawingBufferHeight),
      1, 1, gl.RGBA, gl.UNSIGNED_BYTE, offset);
    offset += 4;
  }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) { gl.deleteBuffer(buffer); return null; }
  let pending = true;
  return {
    black() {
      if (!pending || gl.isContextLost()) return false;
      const result = gl.clientWaitSync(sync, 0, 0);
      if (result === gl.TIMEOUT_EXPIRED) return;
      if (result === gl.WAIT_FAILED) return false;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let sum = 0;
      for (let i = 0; i < bytes.length; i += 4) sum += bytes[i] + bytes[i + 1] + bytes[i + 2];
      return sum < 6 * count;
    },
    dispose() {
      if (!pending) return;
      pending = false;
      gl.deleteSync(sync);
      gl.deleteBuffer(buffer);
    },
  };
}
