// Room arrival progress for scene data, geometry, texture transfers and decoded images.
export class RoomProgress {
  private files = 0;
  private transferred = 0;
  private decoded = 0;
  private geometry = false;
  private last = 0;

  constructor(private readonly update: (fraction: number) => void) {}

  private publish() {
    const fraction = this.files ? this.transferred / this.files : 0;
    const percent = 8 + (this.geometry ? 15 : 0) + Math.round(60 * fraction + 13 * this.decoded);
    if (percent <= this.last) return;
    this.last = percent;
    this.update(percent / 100);
  }

  modelReady() {
    this.geometry = true;
    this.publish();
  }

  images(fraction: number) {
    this.decoded = fraction;
    this.publish();
  }

  download(expected?: number) {
    this.files++;
    this.publish();
    let peak = 0;
    const report = (amount: number) => {
      if (amount <= peak) return;
      this.transferred += amount - peak;
      peak = amount;
      this.publish();
    };
    return async (response: Response) => {
      const size = expected ?? (response.body && !response.headers.has('content-encoding') ? Number(response.headers.get('content-length')) : 0);
      const stream = size >= 64 * 1024 && typeof TransformStream === 'function' && response.body;
      let received = 0;
      const bytes = stream ? await new Response(stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, out) {
          out.enqueue(chunk);
          received += chunk.byteLength;
          report(Math.min(.99, received / size));
        },
      }))).arrayBuffer() : await response.arrayBuffer();
      report(1);
      return bytes;
    };
  }
}
