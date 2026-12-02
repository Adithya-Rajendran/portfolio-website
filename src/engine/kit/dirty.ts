// Recorder: the draw calls of a Canvas 2D context with their state and bounds, so that two drawings give the rectangle that changed.
export type Rect = { x: number; y: number; w: number; h: number };
type Box = [number, number, number, number];
type Op = [string, Box];

const STATE = ['font', 'fillStyle', 'strokeStyle', 'textAlign', 'textBaseline', 'letterSpacing', 'globalAlpha', 'lineWidth', 'globalCompositeOperation'] as const;
const QUIET = new Set(['measureText', 'createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern', 'getLineDash', 'getContextAttributes', 'isPointInPath', 'isPointInStroke', 'getImageData', 'getTransform']);

export class Recorder {
  readonly c: CanvasRenderingContext2D;
  private ops: Op[] = [];
  private last: Op[] | null = null;
  private pts: number[] = [];
  private path = '';
  private dash = '[]';

  constructor(readonly ctx: CanvasRenderingContext2D, readonly width: number, readonly height: number) {
    const op = (k: string, a: unknown[]) => this.op(k, a);
    this.c = new Proxy(ctx, {
      get(t, k) {
        const v: unknown = Reflect.get(t, k, t);
        if (typeof v !== 'function') return v;
        return (...a: unknown[]) => { if (typeof k === 'string') op(k, a); return Reflect.apply(v, t, a); };
      },
      set: (t, k, v) => Reflect.set(t, k, v, t),
    });
  }

  private state() {
    const ctx = this.ctx as unknown as Record<string, unknown>;
    return STATE.map((k) => { const v = ctx[k]; return typeof v === 'string' || typeof v === 'number' ? String(v) : v == null ? '' : 'object'; }).join('|') + '|' + this.dash;
  }

  private add(sig: string, box: Box) { this.ops.push([this.state() + '#' + sig, box]); }

  private around(pad: number): Box {
    const p = this.pts;
    if (!p.length) return [0, 0, 0, 0];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }

  private op(k: string, a: unknown[]) {
    const n = a.map(Number), lw = this.ctx.lineWidth;
    switch (k) {
      case 'beginPath': this.pts = []; this.path = ''; return;
      case 'moveTo': case 'lineTo': this.pts.push(n[0], n[1]); break;
      case 'rect': this.pts.push(n[0], n[1], n[0] + n[2], n[1] + n[3]); break;
      case 'arc': this.pts.push(n[0] - n[2], n[1] - n[2], n[0] + n[2], n[1] + n[2]); break;
      case 'quadraticCurveTo': this.pts.push(n[0], n[1], n[2], n[3]); break;
      case 'bezierCurveTo': this.pts.push(n[0], n[1], n[2], n[3], n[4], n[5]); break;
      case 'closePath': break;
      case 'setLineDash': this.dash = JSON.stringify(a[0]); return;
      case 'fillRect': case 'clearRect': this.add(k + JSON.stringify(a), [Math.min(n[0], n[0] + n[2]), Math.min(n[1], n[1] + n[3]), Math.max(n[0], n[0] + n[2]), Math.max(n[1], n[1] + n[3])]); return;
      case 'strokeRect': this.add(k + JSON.stringify(a), [Math.min(n[0], n[0] + n[2]) - lw, Math.min(n[1], n[1] + n[3]) - lw, Math.max(n[0], n[0] + n[2]) + lw, Math.max(n[1], n[1] + n[3]) + lw]); return;
      case 'fill': this.add(k + this.path + JSON.stringify(a), this.around(2)); return;
      case 'stroke': this.add(k + this.path + JSON.stringify(a), this.around(lw + 2)); return;
      case 'fillText': case 'strokeText': {
        const str = String(a[0]), m = this.ctx.measureText(str), gap = Math.abs(parseFloat(String((this.ctx as { letterSpacing?: string }).letterSpacing ?? '0')) || 0) * (str.length + 1);
        const pad = 4 + gap + (k === 'strokeText' ? lw : 0);
        this.add(k + JSON.stringify(a), [n[1] - m.actualBoundingBoxLeft - pad, n[2] - m.actualBoundingBoxAscent - pad, n[1] + m.actualBoundingBoxRight + pad, n[2] + m.actualBoundingBoxDescent + pad]);
        return;
      }
      default:
        if (!QUIET.has(k)) this.add(k + JSON.stringify(a), [0, 0, this.width, this.height]);
        return;
    }
    this.path += k + JSON.stringify(a) + ';';
  }

  take(): Rect | null {
    const now = this.ops, was = this.last;
    this.last = now; this.ops = []; this.pts = []; this.path = '';
    if (!was) return { x: 0, y: 0, w: this.width, h: this.height };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (b: Box) => { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); };
    for (let i = 0; i < Math.max(now.length, was.length); i++) {
      const p = now[i], q = was[i];
      if (p && q && p[0] === q[0]) continue;
      if (p) grow(p[1]);
      if (q) grow(q[1]);
    }
    if (x1 < x0 || y1 < y0) return null;
    const x = Math.max(0, Math.floor(x0) - 1), y = Math.max(0, Math.floor(y0) - 1);
    const w = Math.min(this.width, Math.ceil(x1) + 1) - x, h = Math.min(this.height, Math.ceil(y1) + 1) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }
}
