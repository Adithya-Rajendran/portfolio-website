// Nonblocking frame queue and scene resolution during camera movement.
export function sceneScale(scale: number, software: boolean, moving: boolean, preview = false) {
  if (!software) return scale;
  if (preview) return .6;
  return moving ? .75 : 1;
}

export type StudyFrame = { uploads: number; complete: boolean };
type Textures = { settled(): boolean; uploads(): number; pump(): boolean };

export function holdStudy(stream: Textures, last: StudyFrame, elapsed: number) {
  if (stream.settled()) return last.complete && stream.uploads() === last.uploads;
  if (!stream.pump()) return false;
  return stream.uploads() === last.uploads || elapsed < 650;
}

export function drained(gl: WebGL2RenderingContext, limit: number): Promise<void> {
  if (limit <= 0 || gl.isContextLost()) return Promise.resolve();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return Promise.resolve();
  const end = performance.now() + limit;
  gl.flush();
  return new Promise((done) => {
    const poll = () => {
      if (!gl.isContextLost() && performance.now() < end && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
        setTimeout(poll, 4);
        return;
      }
      gl.deleteSync(sync);
      done();
    };
    poll();
  });
}

export function frameQueue(gl: WebGL2RenderingContext, present?: () => void, depth = 1) {
  const capacity = present ? 1 : Math.max(1, Math.floor(depth));
  const pending: { sync: WebGLSync; placed: number }[] = [];
  let offscreen = false;
  const limit = present ? 9500 : 1200;
  function release() {
    const head = pending.shift();
    if (head) gl.deleteSync(head.sync);
  }
  function submit() {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) pending.push({ sync, placed: performance.now() });
    if (present) gl.flush();
  }
  return {
    ready() {
      if (pending.length >= capacity) {
        const head = pending[0];
        const state = gl.clientWaitSync(head.sync, 0, 0);
        if (state === gl.TIMEOUT_EXPIRED && performance.now() - head.placed < limit) return false;
        release();
      }
      if (offscreen && present) {
        offscreen = false;
        present();
        submit();
        return false;
      }
      return true;
    },
    finish() { if (pending.length >= capacity) release(); offscreen = !!present; submit(); },
    discard() { offscreen = false; },
    lost() { pending.length = 0; offscreen = false; },
    clear() { while (pending.length) release(); offscreen = false; },
  };
}
