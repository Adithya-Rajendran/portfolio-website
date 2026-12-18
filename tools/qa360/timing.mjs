// Visitor camera path, GPU timings and frame intervals during continuous movement.
import assert from 'node:assert/strict';

export const sweepSeconds = 6.4;

export function cameraPoint(t, width, height) {
  const a = Math.PI * 2 * t / sweepSeconds;
  return {
    x: width * (.5 + .416 * Math.sin(a)),
    y: height * (.36 + .2 * Math.sin(2 * a) + .125 * (1 - Math.cos(a))),
  };
}

export function percentiles(values) {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  const count = sorted.length;
  const at = (p) => Number(sorted[Math.ceil(count * p) - 1].toFixed(3));
  return count ? { count, median: at(.5), p95: at(.95) } : null;
}

export function cadence(times) {
  const intervals = times.slice(1).map((t, i) => t - times[i]);
  const summary = percentiles(intervals);
  if (!summary) return null;
  const max = Math.max(...intervals);
  const at = times[intervals.indexOf(max)] - times[0];
  return { ...summary, max: Number(max.toFixed(3)), at: Number(at.toFixed(3)) };
}

export async function movingCost(page) {
  const steps = Math.round(sweepSeconds * 120);
  const track = Array.from({ length: steps + 1 }, (_, i) => cameraPoint(i * sweepSeconds / steps, 1, 1));
  const result = await page.evaluate(async ({ track, duration }) => {
    const { camera, renderer, gov } = window.__station.debug;
    const start = camera.quaternion.clone(), previous = start.clone();
    const intervals = [], samples = [];
    const update = gov.update;
    let peak = 0, travel = 0, recording = false;
    gov.update = function (...args) {
      if (recording && !args[2]) {
        const values = args[1];
        if (Array.isArray(values)) samples.push(...values);
        else if (typeof values === 'number') samples.push(values);
      }
      return update.apply(this, args);
    };
    try {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const begin = await frame();
      let last = begin;
      while (last - begin < duration) {
        const now = await frame(), t = (now - begin) / duration;
        if (recording) intervals.push(now - last);
        recording = t >= .5;
        const { x, y } = track[Math.min(track.length - 1, Math.round(t * (track.length - 1)))];
        renderer.domElement.dispatchEvent(new PointerEvent('pointermove', {
          clientX: innerWidth * x, clientY: innerHeight * y, pointerType: 'mouse', bubbles: true,
        }));
        peak = Math.max(peak, start.angleTo(camera.quaternion));
        travel += previous.angleTo(camera.quaternion);
        previous.copy(camera.quaternion);
        last = now;
      }
    } finally {
      gov.update = update;
    }
    return { intervals, samples, peak, travel };
  }, { track, duration: sweepSeconds * 1000 });
  const frames = percentiles(result.intervals);
  assert(frames && frames.count >= 5, 'Incomplete frame timing');
  assert(result.peak > .003 && result.travel > .02, 'Camera did not follow the pointer');
  return { frames, gpu: percentiles(result.samples), radians: Number(result.travel.toFixed(4)) };
}
