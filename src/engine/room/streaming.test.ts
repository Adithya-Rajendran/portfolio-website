// Tests of quality preferences, frame costs and transfer budgets.
import { afterEach, expect, test, vi } from 'vitest';
import type { StreamingPolicy, TextureQuality } from './streaming.ts';

const desktop = { handheld: false, maxSize: 8192, hardwareConcurrency: 8, deviceMemory: 8 };

async function settings(saved: unknown = null) {
  vi.resetModules();
  const storage = { getItem: vi.fn(() => saved), setItem: vi.fn() };
  const events: string[] = [];
  const tab = Object.assign(new EventTarget(), { localStorage: storage });
  tab.addEventListener('arcadia:quality', (e) => events.push((e as CustomEvent<string>).detail));
  vi.stubGlobal('window', tab);
  return { ...await import('./streaming.ts'), events, storage };
}

function draw(policy: StreamingPolicy, dt = 16, gpu: number | null = 9, frames = 120, scale = 1, tier = 0, excluded = false) {
  for (let i = 0; i < frames; i++) policy.frame(dt, gpu === null ? null : [gpu], scale, tier, excluded);
}

afterEach(() => vi.unstubAllGlobals());

test('only constrained links or slow uncached transfers start below Economy', async () => {
  const { startSmall } = await settings();
  const slow = { responseStart: 350, responseEnd: 1300, transferSize: 180000 };
  expect(startSmall(undefined, 'auto', [], 1350)).toBe(false);
  expect(startSmall({ saveData: true }, 'auto', [], 1350)).toBe(true);
  expect(startSmall({ downlink: 1.6 }, 'economy', [], 1350)).toBe(true);
  expect(startSmall({ effectiveType: '3g' }, 'auto', [], 1350)).toBe(true);
  expect(startSmall({ downlink: 10 }, 'auto', [slow], 1350)).toBe(true);
  expect(startSmall({ downlink: 10 }, 'auto', [slow], 25000)).toBe(false);
  for (const change of [{ responseStart: 0 }, { transferSize: 0 }, { responseEnd: 490 }, { transferSize: 640000 }]) {
    expect(startSmall(undefined, 'auto', [{ ...slow, ...change }], 1350)).toBe(false);
  }
  for (const quality of ['balanced', 'ultra'] as const) {
    expect(startSmall({ downlink: 0.8 }, quality, [slow], 1350)).toBe(false);
  }
});

test('valid preferences persist and send the selected quality in the same tab', async () => {
  const { events, storage, getTextureQuality, setTextureQuality } = await settings('balanced');
  expect(getTextureQuality()).toBe('balanced');
  for (const value of ['economy', 'ultra', 'auto'] as const) {
    setTextureQuality(value);
    expect(getTextureQuality()).toBe(value);
    expect(storage.setItem).toHaveBeenLastCalledWith('arcadia.quality', value);
  }
  expect(storage.getItem).toHaveBeenCalledExactlyOnceWith('arcadia.quality');
  expect(events).toEqual(['economy', 'ultra', 'auto']);
});

test('invalid preferences are ignored and blocked storage leaves in-memory controls usable', async () => {
  const invalid = await settings('extreme');
  expect(invalid.getTextureQuality()).toBe('auto');
  invalid.setTextureQuality('extreme' as TextureQuality);
  expect(invalid.events).toEqual([]);
  const session = await settings();
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  expect(session.getTextureQuality()).toBe('auto');
  session.setTextureQuality('balanced');
  expect(session.getTextureQuality()).toBe('balanced');
  expect(session.events).toEqual(['balanced']);
});

test('automatic detail starts small and requires sustained headroom before full resolution', async () => {
  const { StreamingPolicy } = await settings();
  const stream = new StreamingPolicy(desktop);
  expect(stream.target).toBe(0);
  draw(stream, 16, 9, 28);
  expect(stream.target).toBe(0);
  draw(stream, 16, 9, 1);
  expect(stream.target).toBe(1);
  draw(stream, 16, 9, 86);
  expect(stream.target).toBe(1);
  draw(stream, 16, 9, 1);
  expect(stream.state()).toMatchObject({ choice: 'auto', target: 'ultra', frameMs: 16, gpuMs: 9 });
  draw(stream, 50, 38, 18);
  expect(stream.target).toBe(0);
  draw(stream, 16, null);
  expect(stream.target).toBe(2);
  expect(stream.state().gpuMs).toBeNull();
});

test('warmup gaps and upload frames do not count as evidence of spare capacity', async () => {
  const { StreamingPolicy } = await settings();
  const stream = new StreamingPolicy(desktop);
  draw(stream, 16, 6, 240, 1, 0, true);
  for (const dt of [NaN, Infinity, -1, 0, 20000]) stream.frame(dt, [6], 1, 0, false);
  expect(stream.state()).toMatchObject({ target: 'economy', frameMs: null, gpuMs: null });
  draw(stream, 16, 24);
  expect(stream.target).toBe(1);
  draw(stream, 16, 6, 120, 0.8);
  expect(stream.target).toBe(1);
  draw(stream, 16, 6, 120, 1, 1);
  expect(stream.target).toBe(1);
  draw(stream, 16, 6, 120, 0.5);
  expect(stream.target).toBe(0);
});

test('a stall cancels an incomplete measurement without keeping a stationary exhibit awake', async () => {
  const { StreamingPolicy } = await settings();
  const stream = new StreamingPolicy(desktop);
  draw(stream, 16, 8, 8);
  expect(stream.assessing).toBe(true);
  stream.frame(1500, null, 1, 0, false);
  expect(stream.assessing).toBe(false);
  expect(stream.state()).toMatchObject({ target: 'economy', frameMs: null, gpuMs: null });
  draw(stream, 16, 8, 29);
  expect(stream.assessing).toBe(true);
  stream.frame(1100, null, 1, 0, false);
  expect(stream.assessing).toBe(false);
  draw(stream, 16, 8, 100);
  expect(stream.target).toBe(1);
  draw(stream, 16, 8, 16);
  expect(stream.target).toBe(2);
});

test('a low refresh display can still qualify for full detail with a fast GPU timer', async () => {
  const { StreamingPolicy } = await settings();
  const timed = new StreamingPolicy(desktop), untimed = new StreamingPolicy(desktop);
  draw(timed, 33, 10);
  draw(untimed, 33, null);
  expect(timed.target).toBe(2);
  expect(timed.parallel).toBe(1);
  expect(untimed.target).toBe(1);
});

test('parallel transfers share one elapsed interval and measured bandwidth limits later requests', async () => {
  const { StreamingPolicy } = await settings();
  const stream = new StreamingPolicy(desktop);
  draw(stream);
  stream.begin(0);
  stream.begin(250);
  stream.end(400000, 500);
  expect(stream.state().mbps).toBeNull();
  stream.end(600000, 1000);
  expect(stream.state()).toMatchObject({ mbps: 8, target: 'balanced' });
  stream.begin(1000);
  stream.end(500, 1000);
  expect(stream.state().mbps).toBe(8);
  stream.begin(2000);
  stream.end(2000000, 3000);
  expect(stream.target).toBe(2);
  const slow = new StreamingPolicy(desktop);
  draw(slow);
  slow.begin(0);
  slow.end(100000, 1000);
  expect(slow.target).toBe(0);
  expect(slow.parallel).toBe(1);
  expect(slow.uploadBytes).toBeLessThan(stream.uploadBytes);
});

test('moderate variation does not churn the full tier and changing networks clears stale measurements', async () => {
  const { StreamingPolicy } = await settings();
  const connection = { effectiveType: '4g', downlink: 10 };
  const stream = new StreamingPolicy({ ...desktop, connection });
  draw(stream);
  function sample(mbps: number) {
    stream.begin(0);
    stream.end(125000 * mbps, 1000);
    return stream.target;
  }
  expect(sample(10)).toBe(2);
  expect(sample(8)).toBe(2);
  expect(sample(5)).toBe(1);
  expect(sample(12)).toBe(1);
  expect(sample(16)).toBe(2);
  connection.effectiveType = '3g';
  draw(stream);
  expect(stream.state()).toMatchObject({ mbps: null, target: 'balanced' });
  connection.effectiveType = '4g';
  draw(stream);
  expect(stream.target).toBe(2);
});

test('system data and hardware hints cap automatic tiers while explicit detail obeys storage limits', async () => {
  const { StreamingPolicy, setTextureQuality } = await settings();
  const measured = (hints: ConstructorParameters<typeof StreamingPolicy>[0]) => {
    const stream = new StreamingPolicy(hints);
    draw(stream);
    return stream;
  };
  const connection = { saveData: true, effectiveType: '4g', downlink: 20 };
  const stream = measured({ ...desktop, connection });
  expect(stream.target).toBe(0);
  connection.saveData = false;
  expect(stream.target).toBe(2);
  connection.effectiveType = '2g';
  expect(stream.target).toBe(0);
  connection.effectiveType = '3g';
  expect(stream.target).toBe(1);
  const phone = measured({ ...desktop, handheld: true, deviceMemory: undefined });
  expect(phone.target).toBe(1);
  expect(measured({ ...desktop, handheld: true }).target).toBe(2);
  expect(measured({ ...desktop, hardwareConcurrency: 2 }).target).toBe(1);
  setTextureQuality('ultra');
  expect(phone.target).toBe(2);
  expect(measured({ ...desktop, maxSize: 2048 }).target).toBe(1);
  expect(measured({ ...desktop, maxSize: 1024 }).target).toBe(0);
  expect(measured({ ...desktop, deviceMemory: 2 }).target).toBe(1);
  phone.rgba = true;
  expect(phone.target).toBe(0);
  stream.rgba = true;
  expect(stream.target).toBe(1);
});

test('cached texture bytes do not inflate a concurrent slow network transfer', async () => {
  const { StreamingPolicy } = await settings();
  const stream = new StreamingPolicy({ ...desktop, connection: { downlink: 3, effectiveType: '4g' } });
  draw(stream);
  stream.begin(0);
  stream.begin(0);
  stream.begin(0);
  stream.end(4000000, 10, 'cache');
  stream.end(4000000, 12, 'unknown');
  stream.end(375000, 1000, 'network');
  expect(stream.state()).toMatchObject({ mbps: 3, target: 'balanced' });
  stream.begin(1100);
  stream.end(5000000, 1105, 'cache');
  expect(stream.state()).toMatchObject({ mbps: 3, target: 'balanced' });
  expect(stream.parallel).toBe(1);
});

test('unverified fast responses cannot bypass a slow connection hint', async () => {
  const { StreamingPolicy } = await settings();
  for (const [downlink, target] of [[0.7, 0], [1.6, 1], [3, 1], [9.7, 2]] as const) {
    const stream = new StreamingPolicy({ ...desktop, connection: { downlink, effectiveType: '4g' } });
    stream.begin(0);
    stream.end(2000000, 500, 'unknown');
    draw(stream);
    expect(stream.state().mbps).toBeNull();
    expect(stream.target).toBe(target);
    expect(stream.parallel).toBe(1);
  }
});

test('Auto limits speculative high detail until network capacity is known', async () => {
  const { StreamingPolicy, setTextureQuality } = await settings();
  const stream = new StreamingPolicy(desktop);
  stream.begin(0);
  stream.end(2000000, 10, 'cache');
  draw(stream);
  expect(stream.target).toBe(2);
  expect(stream.parallel).toBe(1);
  setTextureQuality('ultra');
  expect(stream.parallel).toBe(2);
  setTextureQuality('auto');
  stream.begin(100);
  stream.end(2500000, 1100, 'network');
  expect(stream.state()).toMatchObject({ mbps: 20, target: 'ultra' });
  expect(stream.parallel).toBe(2);
  const unknown = new StreamingPolicy(desktop);
  draw(unknown);
  unknown.begin(0);
  unknown.end(250000, 1000, 'unknown');
  expect(unknown.state()).toMatchObject({ mbps: 2, target: 'balanced' });
});

test('Quality can upload larger batches after the frame and GPU measurements settle', async () => {
  const { StreamingPolicy } = await settings('ultra');
  const stream = new StreamingPolicy(desktop);
  expect(stream.uploadBytes).toBe(512 * 1024);
  draw(stream, 16.7, 5);
  expect(stream.uploadBytes).toBe(2048 * 1024);
  draw(stream, 16.7, 16, 120, .54, 1);
  expect(stream.uploadBytes).toBe(1024 * 1024);
  for (const [dt, ms] of [[24, 16], [16, 25], [16, null]] as const) {
    draw(stream, dt, ms, 120, .54, 1);
    expect(stream.uploadBytes).toBe(256 * 1024);
  }
  for (const hints of [{ ...desktop, handheld: true }, { ...desktop, deviceMemory: 4 }]) {
    const limited = new StreamingPolicy(hints);
    draw(limited, 16.7, 15, 120, .55, 1);
    expect(limited.uploadBytes).toBe(256 * 1024);
  }
});
