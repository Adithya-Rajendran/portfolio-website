// WebGL2 rendering, shadow texture and release of the orbital approach.
import { shadow, type camera, type Frame } from './camera.ts';
import { vertex, fragment, depth } from './surface.ts';
import type { Assembly } from './assembly.ts';

type GL = WebGL2RenderingContext;

function program(gl: GL, code: string) {
  const id = gl.createProgram();
  if (!id) throw new Error('No WebGL program.');
  function attach(type: number, text: string) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No WebGL shader.');
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(id, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, code);
  gl.linkProgram(id);
  const locations = new Map<string, WebGLUniformLocation | null>();
  function loc(key: string) {
    if (!locations.has(key)) locations.set(key, gl.getUniformLocation(id, key));
    return locations.get(key)!;
  }
  return {
    check() {
      if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(id) || 'Shader compilation failed.');
      }
    },
    use(transform: Float32Array, phase: number[], materials: Float32Array) {
      gl.useProgram(id);
      gl.uniformMatrix4fv(loc('projection'), false, transform);
      gl.uniform2fv(loc('phase[0]'), phase);
      gl.uniform3fv(loc('palette[0]'), materials);
    },
    loc,
    dispose: () => gl.deleteProgram(id),
  };
}

export function renderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, powerPreference: 'low-power', stencil: false });
  if (!context) throw new Error('The approach requires WebGL 2.');
  const gl = context;
  const lit = program(gl, fragment), sun = program(gl, depth);
  const buffer = gl.createFramebuffer(), texture = gl.createTexture();
  if (!texture || !buffer) throw new Error('No WebGL frame.');
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);
  let last = -1, resolution = -1, ready = false;
  function size(side: number) {
    resolution = side;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, side || 1, side || 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) resolution = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  return {
    gl,
    render(model: Assembly, frame: Frame, view: ReturnType<typeof camera>, angle: number, side: number) {
      if (!ready) { lit.check(); sun.check(); }
      const phase = [Math.cos(angle), -Math.sin(angle), 1, 0, Math.cos(2 * angle), -Math.sin(2 * angle)];
      const solar = shadow(frame.sun);
      const changed = resolution !== side;
      if (changed) size(side);
      if (resolution && (changed || Math.abs(angle - last) > .0001)) {
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.viewport(0, 0, side, side);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        sun.use(solar, phase, model.materials);
        model.draw();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        last = angle;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      lit.use(view.projection, phase, model.materials);
      gl.uniform3fv(lit.loc('eye'), view.eye);
      gl.uniform3fv(lit.loc('sun'), frame.sun);
      gl.uniform3fv(lit.loc('down'), frame.earth);
      gl.uniform3fv(lit.loc('right'), frame.right);
      gl.uniform3fv(lit.loc('up'), frame.up);
      gl.uniformMatrix4fv(lit.loc('solar'), false, solar);
      gl.uniform1f(lit.loc('pixel'), resolution ? 1 / resolution : 0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(lit.loc('shade'), 0);
      model.draw();
      if (!ready && gl.getError() !== gl.NO_ERROR) throw new Error('Station geometry unavailable.');
      ready = true;
    },
    dispose() {
      gl.useProgram(null);
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(buffer);
      lit.dispose();
      sun.dispose();
    },
  };
}
