// Compressed texture spans, shared downloads and progressive KTX2 mip levels.
import type { Detail } from './streaming.ts';

export type TextureIndex = Record<string, [file: number, start: number, size: number, drop: number]>;

export class TextureBundles {
  private readonly pending = new Map<number, { response: Promise<ArrayBuffer>; used: Set<string> }>();
  private readonly counts = new Map<number, number>();

  constructor(readonly index: TextureIndex, readonly read: (file: number) => Promise<ArrayBuffer>) {
    for (const [file] of Object.values(index)) this.counts.set(file, (this.counts.get(file) ?? 0) + 1);
  }

  fileSize(id: number) {
    let end = 0;
    for (const [file, start, size] of Object.values(this.index)) if (file === id) end = Math.max(end, start + size);
    return end;
  }

  private async span(name: string) {
    const [file, start, size] = this.index[name];
    let pending = this.pending.get(file);
    if (!pending) {
      pending = { response: this.read(file), used: new Set<string>() };
      this.pending.set(file, pending);
    }
    try {
      const bytes = await pending.response;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(size) || start < 0 || size <= 0 || start + size > bytes.byteLength) {
        throw new Error('Invalid texture span for ' + name);
      }
      pending.used.add(name);
      if (pending.used.size === this.counts.get(file) && this.pending.get(file) === pending) this.pending.delete(file);
      return new Uint8Array(bytes, start, size);
    } catch (e) {
      if (this.pending.get(file) === pending) this.pending.delete(file);
      throw e;
    }
  }

  async bytes(name: string, prefix?: ArrayBuffer | Promise<ArrayBuffer>): Promise<ArrayBuffer> {
    const span = this.span(name);
    if (!prefix) return (await span).slice().buffer;
    const [head, part] = await Promise.all([prefix, span]);
    const result = new Uint8Array(head.byteLength + part.byteLength);
    result.set(new Uint8Array(head));
    result.set(part, head.byteLength);
    return result.buffer;
  }

  clear() { this.pending.clear(); }
}

export class TextureSource {
  private readonly keys: string[];
  private readonly pending: (Promise<ArrayBuffer> | undefined)[] = [];
  private prefix?: ArrayBuffer;
  private through = -1;
  readonly hasStart: boolean;
  readonly max: Detail;

  constructor(readonly bundles: TextureBundles, readonly name: string) {
    this.hasStart = !!bundles.index[name + '.start'];
    this.keys = [name, name + '.mid', name + '.tail'];
    this.max = bundles.index[this.keys[2]] ? 2 : bundles.index[this.keys[1]] ? 1 : 0;
  }

  private extend(level: number): Promise<ArrayBuffer> {
    const slot = level + 1, loading = this.pending[slot];
    if (loading) return loading;
    const key = level < 0 ? this.name + '.start' : this.keys[level];
    const head = this.prefix ?? (level === 0 && this.hasStart ? this.extend(-1) : undefined);
    const task = this.bundles.bytes(key, head);
    if (level === this.max) return task;
    return this.pending[slot] = task.then((bytes) => {
      this.prefix = bytes;
      this.through = level;
      return bytes;
    }).finally(() => { this.pending[slot] = undefined; });
  }

  async start(): Promise<[bytes: ArrayBuffer, drop: number]> {
    if (!this.hasStart) return this.read(0);
    const [, , size, drop] = this.bundles.index[this.name + '.start'];
    if (!Number.isSafeInteger(drop) || drop <= this.bundles.index[this.name][3]) throw new Error('Invalid KTX2 start for ' + this.name);
    const bytes = this.prefix ?? await this.extend(-1);
    return [bytes.byteLength === size ? bytes : bytes.slice(0, size), drop];
  }

  async read(detail: Detail): Promise<[bytes: ArrayBuffer, drop: number]> {
    const level = Math.min(detail, this.max);
    for (let i = this.through + 1; i <= level; i++) {
      const bytes = await this.extend(i);
      if (i === this.max) return [bytes, 0];
    }
    const drop = this.bundles.index[this.keys[level]][3];
    if (!this.prefix || !drop) throw new Error('Missing KTX2 prefix for ' + this.name);
    return [this.prefix, drop];
  }
}
