// WebMCP experiment inputs, evidence labels and agreement with the project and station controls.
import { expect, test, vi } from 'vitest';
import { visibility } from '../engine/room/occlusion.ts';
import { stationDesign } from '../pages/site/station.tsx';
import { balances, rotation } from '../station/figures.ts';
import { experimentData } from './experiment-data.ts';
import { experimentTools } from './experiment-tools.ts';
import { configurations, detector } from './experiments.ts';
import { exhibits, study } from './locations.ts';
import type { PublishedPage } from './portfolio.ts';

const published: PublishedPage[] = Object.keys(exhibits).map((slug) => {
  const trial = study(slug)!;
  const path = '/portfolio/' + slug + '/';
  return { path, url: path, title: slug, kind: 'project', markdown: '', demo: { label: trial.action, url: trial.url },
    experiment: experimentData(trial.model, stationDesign) };
});
published.push({ path: '/station/', url: '/station/', title: 'Station', kind: 'page', markdown: '', experiment: experimentData('station', stationDesign) });

function register() {
  const read = vi.fn(async () => published);
  const tools = experimentTools(read);
  const call = (name: string, input = {}) => tools.find((tool) => tool.name === name)!.execute(input);
  return { read, tools, call };
}

test('malformed, out-of-range and off-step values fail before a request', async () => {
  const { tools, read, call } = register();
  for (const tool of tools) {
    expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
    for (const input of [{ path: '/other/' }, [], Object.create({ rpm: -1 }), JSON.parse('{"__proto__":{}}'), null, false]) {
      expect(await call(tool.name, input), tool.name).toHaveProperty('error');
    }
  }
  const invalid = {
    inspect_clock_view: [{ cameraPercent: -1 }, { cameraPercent: 101 }, { cameraPercent: 52.5 }, { cameraPercent: '1' }],
    compare_detector_settings: [{ nms: 'other' }, { nms: 'constructor' }, { nms: true }],
    query_coding_benchmarks: [{ model: 'missing' }, { engine: 0 }, { minFixes: 19 }, { minFixes: 1.1 }, { sortBy: 'gpu' }],
    simulate_homelab: [{ sequence: 'Juju' }, { sequence: ['Rebuild'] }, { sequence: [0] }, { sequence: Array(4).fill('3 Pis') }],
    calculate_station: [{ rpm: NaN }, { rpm: Infinity }, { rpm: -1 }, { rpm: 3.05 }, { rpm: .012 }, { extraKW: 1 },
      { extraKW: 755 }, { sinkK: 209 }, { sinkK: 290.1 }, { wingOut: 'false' }, { radiatorOut: 1 }],
  };
  for (const [tool, cases] of Object.entries(invalid)) {
    for (const input of cases) expect(await call(tool, input), tool).toHaveProperty('error');
  }
  expect(read).not.toHaveBeenCalled();
});

test('a failed read gives a structured error and permits another attempt', async () => {
  const { read, call } = register();
  read.mockRejectedValueOnce(new Error('offline'));
  expect(await call('inspect_clock_view')).toHaveProperty('error');
  expect(await call('inspect_clock_view')).toMatchObject({ visiblePercent: 0 });
  expect(read).toHaveBeenCalledTimes(2);
});

test('the clock follows the camera path at every slider position and keeps the pilot separate', async () => {
  const { call } = register();
  for (let i = 0; i <= 100; i++) {
    expect(await call('inspect_clock_view', { cameraPercent: i })).toMatchObject({
      evidence: 'simulation', scope: expect.stringContaining('one fixed view'), cameraPercent: i, visiblePercent: visibility(i / 100),
      source: '/portfolio/robot-scene-memory/', demo: { url: study('robot-scene-memory')!.url },
    });
  }
  expect(await call('inspect_clock_view')).toMatchObject({
    cameraPercent: 0, visiblePercent: 0,
    shelfResults: {
      pilot: {
        testPhotos: 12, decisions: 48, visibleClockDetections: 0, visibleClockPhotos: 10, visibleClockVerifications: 10,
        originalCorrect: 45, revisedCorrect: 48, tunedOnTestPhotos: true,
      },
      note: '/blog/hidden-or-gone/', report: '/blog/files/Scene-Memory-Course-Report.pdf',
      twins: { evidence: 'simulation', matchedPairs: { MuJoCo: 88, IsaacSim: 0 } },
      retests: { replication: { checked: { falseDeletions: 2, found: 35 } } },
    },
  });
});

test('the detector reports paired intervals for the correct differences and no multi-label timing', async () => {
  const { call } = register();
  const result = await call('compare_detector_settings', { nms: 'multi' });
  expect(result).toMatchObject({
    evidence: 'measurement', scope: expect.stringContaining('no latency measurement'), protocol: detector.protocol,
    nmsFreeAP: detector.reference, ap: detector.multi, vsNmsFreeAP: .9, multiVsSingleAP: 1.6,
    paired95IntervalsAP: { multiVsSingle: detector.paired, multiVsNmsFree: detector.versusFree },
  });
  expect(await call('compare_detector_settings')).toMatchObject({ nms: 'single', ap: detector.single, vsNmsFreeAP: -.7 });
});

test('benchmark filtering preserves ties, the fastest reference and the original ordering', async () => {
  const { call } = register();
  const query = (input = {}) => call('query_coding_benchmarks', input);
  expect(await query({ minFixes: 13 })).toMatchObject({
    tasks: 18, evidence: 'measurement', scope: expect.stringContaining('one attempt'), fastestMedian: configurations[0].name,
    allSetupPriorities: [
      { metric: 'minutes', model: 'Qwen3.6-35B-A3B' }, { metric: 'fixes', model: 'Flash-Next 4-bit' },
      { metric: 'free', model: 'Nemotron-3.5-Bolt' },
    ],
    results: [
      { model: 'Flash-Next 4-bit', engine: 'llama.cpp', fixes: 13, medianMinutesPerTask: 8.7, totalGpuWh: 140, minimumFreeGiB: 40,
        vsFastest: { fixes: 5, medianMinutesPerTask: 4.4 } },
      { model: 'Laguna S 2.1', fixes: 13 },
    ],
  });
  expect(await query({ engine: 'vLLM', sortBy: 'fixes' })).toMatchObject({ results: [{ fixes: 12 }, { fixes: 10 }, { fixes: 8 }, { fixes: 8 }] });
  expect(await query({ model: configurations[2].name })).toMatchObject({ results: [{ model: configurations[2].name }] });
  expect(await query({ minFixes: 18 })).toMatchObject({ results: [] });
  expect(await query()).toMatchObject({ results: configurations.map((r) => ({
    model: r.name, engine: r.engine, fixes: r.fixes, medianMinutesPerTask: r.minutes, minimumFreeGiB: r.free, totalGpuWh: r.energy,
  })) });
});

test('the homelab checks each layer in order, reports blocked attempts and never carries state between calls', async () => {
  const { call } = register();
  const simulate = (sequence: string[]) => call('simulate_homelab', { sequence });
  expect(await simulate(['3 Pis'])).not.toHaveProperty('rebuild');
  expect(await simulate(['3 Pis', 'Juju', 'OpenStack'])).toMatchObject({
    online: 7, rebuild: { symptom: expect.stringContaining('DHCP'), port: expect.stringContaining('tagged frames') },
  });
  expect(await simulate(['Juju', '3 Pis', 'OpenStack'])).toMatchObject({
    evidence: 'simulation', online: 3, nextLayer: 'Juju',
    attempts: [{ blocked: expect.stringContaining('MAAS') }, { started: true }, { blocked: expect.stringContaining('controller') }],
  });
  expect(await simulate(['3 Pis', 'Juju', 'OpenStack'])).toMatchObject({
    online: 7, nextLayer: null, attempts: [{ online: 3 }, { online: 4 }, { online: 7 }],
  });
  expect(await simulate([])).toMatchObject({ online: 0, nextLayer: '3 Pis', attempts: [] });
});

test('the station uses the same nominal, wing loss and high heat calculations as its controls', async () => {
  const { call } = register();
  const { design, rpm } = stationDesign;
  const calculate = (input = {}) => call('calculate_station', input);
  expect(await calculate()).toMatchObject({
    source: '/station/', evidence: 'design estimate', modelData: '/station/model.json',
    inputs: { rpm, extraKW: 0, sinkK: design.sinkK, wingOut: false, radiatorOut: false },
    rotation: { floorG: rotation(design, rpm).floor }, loadKW: design.load,
  });
  for (let i = 0; i <= 60; i++) {
    const rate = i / 20;
    const r = rotation(design, rate);
    expect(await calculate({ rpm: rate })).toMatchObject({
      rotation: { floorG: r.floor, headG: r.head, floorSpeedMS: r.speed, coriolisMS2: r.coriolis },
    });
  }
  for (const input of [
    { extraKW: 100, wingOut: true, radiatorOut: false, sinkK: design.sinkK },
    { extraKW: 750, wingOut: true, radiatorOut: true, sinkK: 290 },
    { extraKW: 0, wingOut: false, radiatorOut: true, sinkK: 210 },
  ]) {
    const { limits, max, load } = balances(design, input.extraKW, input.wingOut, input.radiatorOut, input.sinkK);
    expect(await calculate(input)).toMatchObject({
      maximumLoadKW: max, loadKW: load, limits: {
        orbitEnergy: { ...limits.power, unit: 'kWh' }, eclipseStorage: { ...limits.battery, unit: 'kWh' }, heatRejection: { ...limits.heat, unit: 'kW' },
      },
    });
  }
});
