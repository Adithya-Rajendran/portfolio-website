// UploadQueue: texture uploads cut into bands of block rows and run under a byte budget for each frame.
export type Step = { bytes: number; run: () => void };
export type Staged = { steps: Step[]; dead: () => boolean; done: () => void; drop: (error?: unknown) => void };
export type Band = { y: number; rows: number; from: number; to: number };

export function bands(height: number, bytes: number, budget: number, block = 4): Band[] {
  const blocks = Math.ceil(height / block), per = bytes / blocks;
  const n = Number.isInteger(per) && Number.isFinite(budget) ? Math.max(1, Math.floor(budget / per)) : blocks, out: Band[] = [];
  for (let b = 0; b < blocks; b += n) {
    const y = b * block, end = Math.min(blocks, b + n);
    out.push({ y, rows: Math.min(height - y, n * block), from: b * per, to: end === blocks ? bytes : end * per });
  }
  return out;
}

export class UploadQueue {
  budget = Infinity;
  private readonly list: Staged[] = [];
  private bytes = 0;

  get size() { return this.list.length; }
  get waitingBytes() { return this.bytes; }

  add(s: Staged) {
    this.list.push(s);
    for (const step of s.steps) this.bytes += step.bytes;
  }

  pump() {
    let left = this.budget;
    while (this.list.length && left > 0) {
      const s = this.list[0];
      if (s.dead()) {
        this.list.shift();
        for (const step of s.steps) this.bytes -= step.bytes;
        s.drop();
        continue;
      }
      const step = s.steps[0];
      if (step && step.bytes > left && left < this.budget) break;
      if (step) {
        s.steps.shift(); this.bytes -= step.bytes; left -= step.bytes;
        try { step.run(); } catch (error) {
          this.list.shift();
          for (const rest of s.steps) this.bytes -= rest.bytes;
          s.drop(error);
          continue;
        }
      }
      if (!s.steps.length) { this.list.shift(); s.done(); }
    }
  }

  clear() { this.bytes = 0; for (const s of this.list.splice(0)) s.drop(); }
}
