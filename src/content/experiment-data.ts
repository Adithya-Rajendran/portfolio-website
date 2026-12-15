// Public records for the five project exhibits and the station calculations.
import { shelfResults } from './scene-memory.ts';
import { visibility } from '../engine/room/clock-view.ts';
import { rotation, type Assumptions } from '../station/figures.ts';
import { benchmarkTasks, bestRun, commissioning, configurations, detector, priorities, differenceAP, online, stack, versusFastest } from './experiments.ts';
import type { exhibits } from './locations.ts';
import { stationResult } from './experiment-tools.ts';

type Model = typeof exhibits[keyof typeof exhibits] | 'station';
type StationDesign = { design: Assumptions; rpm: number; issue: string; status: string };

export function experimentData(model: Model, station: StationDesign) {
  switch (model) {
    case 'clock':
      return {
        model, tool: 'inspect_clock_view', evidence: 'simulation',
        scope: 'Only the camera moves. The pilot used one fixed view and the same 12 photos for tuning and evaluation. It cannot establish performance on new shelf arrangements.',
        shelfResults,
        visiblePercentByCameraPercent: Array.from({ length: 101 }, (_, i) => visibility(i / 100)),
      } as const;
    case 'rover': {
      const score = (ap: number) => ({ ap, vsNmsFreeAP: differenceAP(ap) });
      return {
        model, tool: 'compare_detector_settings', evidence: 'measurement',
        scope: 'YOLO26m on the same KITTI validation frames. AP measures average precision. The multi-label setting has no latency measurement.',
        protocol: detector.protocol,
        nmsFreeAP: detector.reference,
        single: score(detector.single), multi: score(detector.multi),
        multiVsSingleAP: differenceAP(detector.multi, detector.single),
        paired95IntervalsAP: { multiVsSingle: detector.paired, multiVsNmsFree: detector.versusFree },
      } as const;
    }
    case 'compute':
      return {
        model, tool: 'query_coding_benchmarks', evidence: 'measurement',
        scope: 'Fresh pull requests on one ASUS GX10. Most tasks had one attempt per setup. Errors count as unresolved. These results compare complete setups and cannot isolate the model weights.',
        published: '2026-10-25', tasks: benchmarkTasks, fastestMedian: configurations[0].name,
        priorities: priorities.map((p) => ({ metric: p.key, definition: p.title, model: bestRun(p.key).name })),
        results: configurations.map((row) => {
          const delta = versusFastest(row);
          return {
            model: row.name, engine: row.engine, fixes: row.fixes, medianMinutesPerTask: row.minutes,
            totalGpuWh: row.energy, minimumFreeGiB: row.free,
            vsFastest: { fixes: delta.fixes, medianMinutesPerTask: delta.minutes },
          };
        }),
      } as const;
    case 'cloud':
      return {
        model, tool: 'simulate_homelab', evidence: 'simulation',
        scope: 'This illustration checks the provisioning order without connecting to any machines.',
        commissioning,
        stages: stack.map(({ title, hint, label }, step) => ({
          title, hint, online: online(step), nextLayer: step === stack.length - 1 ? null : label,
        })),
      } as const;
    case 'wheel':
      return {
        model, tool: 'calculate_station', evidence: 'design estimate', scope: station.status,
        calculations: '/station/#systems', drawings: { rotation: '/station/#ar-102', gravity: '/station/#ar-301', power: '/station/#ar-303' }, designRpm: station.rpm,
        designFloorG: rotation(station.design, station.rpm).floor,
      } as const;
    case 'station':
      return {
        model, tool: 'calculate_station', evidence: 'design estimate', scope: station.status,
        modelData: '/station/model.json', issue: station.issue, design: station.design, designRpm: station.rpm,
        nominal: stationResult(station.design, station.rpm, {}),
        wingLossExample: stationResult(station.design, station.rpm, { wingOut: true, extraKW: 100 }),
      } as const;
  }
}

export type Experiment = ReturnType<typeof experimentData>;
