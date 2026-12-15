// Instanced meshes, material data and baked exposure for the two wheels and docking spine.
type GL = WebGL2RenderingContext;
type Instance = { vao: WebGLVertexArrayObject; count: number; copies: number; vertices: WebGLBuffer; indices: WebGLBuffer };
type V = number[];

function shape(kind: number, n: number) {
  const data: number[] = [], triangles: number[] = [];
  const vertex = (position: V, normal: V, part: number, bore = 0) =>
    data.push(...position, ...normal, part, bore) / 8 - 1;
  function quad(a: number, b: number, c: number, d: number) {
    triangles.push(a, b, c, a, c, d);
  }
  if (!kind) {
    const corners = Array.from({ length: 8 }, (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
    const normals = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
    [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [1, 3, 7, 5], [3, 2, 6, 7], [2, 0, 4, 6]].forEach((face, k) => {
      const [a, b, c, d] = face.map((i) => vertex(corners[i]!, normals[k]!, k));
      quad(a!, b!, c!, d!);
    });
  } else {
    const ring = (i: number, r = 1) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)];
    const band = (point: (i: number, j: number) => number, reverse = false) => {
      let a = point(0, 0), d = point(0, 1);
      for (let i = 1; i <= n; i++) {
        const b = point(i, 0), c = point(i, 1);
        if (reverse) quad(a, d, c, b);
        else quad(a, b, c, d);
        a = b;
        d = c;
      }
    };
    if (kind === 3) {
      for (let j = 0; j < 6; j++) {
        band((i, k) => {
          const a = Math.PI * (j + k) / 12;
          const point = [...ring(i, Math.cos(a)), Math.sin(a)];
          return vertex(point, point, j);
        });
      }
    } else {
      for (let inside = 0; inside < kind; inside++) {
        band((i, j) => vertex([...ring(i), j * 2 - 1], [...ring(i, inside ? -1 : 1), 0], Math.floor((i % n) * 4 / n), inside), !!inside);
      }
      for (const z of [-1, 1]) {
        const normal = [0, 0, z], part = z < 0 ? 4 : 5;
        if (kind === 2) band((i, j) => vertex([...ring(i), z], normal, part, j), z < 0);
        else {
          const cap = data.length / 8;
          for (let i = 0; i < n; i++) vertex([...ring(i * z), z], normal, part);
          for (let i = 1; i < n - 1; i++) triangles.push(cap, cap + i, cap + i + 1);
        }
      }
    }
  }
  return { data: new Float32Array(data), indices: new Uint16Array(triangles) };
}

function upload(gl: GL, batch: WebGLBuffer, offset: number, kind: number, sides: number, copies: number): Instance {
  const vao = gl.createVertexArray(), vertices = gl.createBuffer(), indices = gl.createBuffer();
  if (!vao || !vertices || !indices) throw new Error('Insufficient memory for the approach model.');
  const base = shape(kind, sides);
  gl.bindVertexArray(vao);
  function attribute(index: number, size: number, at: number, type: number, normalized = false) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, type, normalized, 32, index > 2 ? offset + at : at);
    if (index > 2) gl.vertexAttribDivisor(index, 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, base.data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, base.indices, gl.STATIC_DRAW);
  attribute(0, 3, 0, gl.FLOAT);
  attribute(1, 3, 12, gl.FLOAT);
  attribute(2, 2, 24, gl.FLOAT);
  gl.bindBuffer(gl.ARRAY_BUFFER, batch);
  attribute(3, 3, 0, gl.SHORT);
  attribute(4, 3, 6, gl.UNSIGNED_SHORT);
  attribute(5, 4, 12, gl.SHORT, true);
  attribute(6, 1, 20, gl.UNSIGNED_SHORT, true);
  attribute(7, 2, 22, gl.UNSIGNED_BYTE);
  attribute(8, 4, 24, gl.UNSIGNED_BYTE, true);
  attribute(9, 2, 28, gl.UNSIGNED_BYTE, true);
  gl.bindVertexArray(null);
  return { vao, vertices, indices, count: base.indices.length, copies };
}

export async function mesh(file: 'approach' | 'orbital', signal: AbortSignal) {
  const response = await fetch('/flight/' + file + '.arc', { signal });
  if (!response.ok || !response.body) throw new Error('Approach model missing.');
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const view = new DataView(bytes);
  if (view.getUint32(0) !== 0x41524331) throw new Error('Unknown approach format.');
  const length = view.getUint16(4, true);
  const count = view.getUint16(6, true);
  if (length > 32 || count > 48) throw new Error('Invalid material or mesh count.');
  let start = 8 + length * 24;
  const materials = new Float32Array(bytes, 8, 6 * length);
  const groups: { kind: number; sides: number; copies: number; offset: number }[] = [];
  for (let n = 0; n < count; n++) {
    const kind = view.getUint8(start), sides = view.getUint8(start + 1), copies = view.getUint16(start + 2, true);
    groups.push({ kind, sides, copies, offset: start + 4 });
    start += 4 + copies * 32;
  }
  if (start !== bytes.byteLength) throw new Error('Incomplete approach geometry.');
  return (gl: GL) => {
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('Failed to allocate station geometry.');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
    const batches = groups.map(({ kind, sides, copies, offset }) => upload(gl, buffer, offset, kind, sides, copies));
    return {
      materials,
      draw() {
        for (const item of batches) {
          gl.bindVertexArray(item.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, item.count, gl.UNSIGNED_SHORT, 0, item.copies);
        }
        gl.bindVertexArray(null);
      },
      dispose() {
        gl.deleteBuffer(buffer);
        for (const item of batches) {
          gl.deleteVertexArray(item.vao);
          gl.deleteBuffer(item.vertices);
          gl.deleteBuffer(item.indices);
        }
      },
    };
  };
}

export type Assembly = ReturnType<Awaited<ReturnType<typeof mesh>>>;
