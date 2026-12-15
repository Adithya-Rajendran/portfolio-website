// Read-only WebMCP queries over the published experiments and the station model.
import { assessment, balances, controls, metrics, rotation, type Assumptions } from '../station/figures.ts';
import type { Experiment } from './experiment-data.ts';
import { benchmarkTasks, bootLayers, configurations, startLayer } from './experiments.ts';
import type { PublishedPage } from './portfolio.ts';

const range = ({ min, max, step }: { min: number; max: number; step: number }, description: string) => ({
  type: step < 1 ? 'number' : 'integer', minimum: min, maximum: max, multipleOf: step, description,
} as const);
const choice = <const T extends readonly string[]>(values: T, description: string) => ({ type: 'string', enum: values, description } as const);
const flag = (description: string) => ({ type: 'boolean', description } as const);
const layers: readonly string[] = bootLayers.map((layer) => layer.label);
const sequence = { type: 'array', items: choice(layers, 'Layer to start.'), maxItems: layers.length, description: 'Layers to try in order, starting with no machines online.' } as const;
type Rule = ReturnType<typeof range | typeof choice | typeof flag> | typeof sequence;
type Fields = Record<string, Rule>;
type Values<P extends Fields> = {
  [K in keyof P]?: P[K] extends { enum: readonly (infer T)[] } ? T
    : P[K]['type'] extends 'array' ? string[] : P[K]['type'] extends 'boolean' ? boolean : number;
};

function invalid(rule: Rule, value: unknown): string | undefined {
  switch (rule.type) {
    case 'boolean':
      if (typeof value !== 'boolean') return 'Use true or false.';
      break;
    case 'string':
      if (typeof value !== 'string' || !rule.enum.includes(value)) return 'Choose one of ' + rule.enum.join(', ') + '.';
      break;
    case 'array':
      if (!Array.isArray(value) || value.length > rule.maxItems) return 'Use a list of up to ' + rule.maxItems + ' layers.';
      for (const item of value) {
        const error = invalid(rule.items, item);
        if (error) return error;
      }
      break;
    case 'number':
    case 'integer': {
      const scale = rule.multipleOf < 1 ? 1 / rule.multipleOf : 1;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < rule.minimum || value > rule.maximum
        || !Number.isInteger(value * scale / (rule.multipleOf * scale)))
        return 'Use ' + rule.minimum + ' to ' + rule.maximum + ' in steps of ' + rule.multipleOf + '.';
    }
  }
}

const stationFields = {
  rpm: range(controls.rpm, 'Wheel speed in revolutions per minute. Defaults to the design speed.'),
  extraKW: range(controls.extraKW, 'Additional compute load in kW. Defaults to zero.'),
  sinkK: range(controls.sinkK, 'Effective sink temperature in kelvin. Defaults to the design value.'),
  wingOut: flag('Lose one solar wing. Defaults to false.'),
  radiatorOut: flag('Lose one radiator. Defaults to false.'),
};

export function stationResult(data: Assumptions, designRpm: number, input: Values<typeof stationFields>) {
  const { rpm = designRpm, extraKW = 0, sinkK = data.sinkK, wingOut = false, radiatorOut = false } = input;
  const { floor, head, speed, coriolis } = rotation(data, rpm);
  const { limits, max, load } = balances(data, extraKW, wingOut, radiatorOut, sinkK);
  const margin = (key: keyof typeof limits) => ({ ...limits[key], unit: metrics[key][1] });
  return {
    inputs: { rpm, extraKW, sinkK, wingOut, radiatorOut },
    rotation: { floorG: floor, headG: head, floorSpeedMS: speed, coriolisMS2: coriolis },
    loadKW: load, maximumLoadKW: max,
    limits: { orbitEnergy: margin('power'), eclipseStorage: margin('battery'), heatRejection: margin('heat') },
    assessment: assessment(max, load),
  };
}

type ForModel<M> = Extract<Experiment, { model: M }>;

export function experimentTools(pages: () => Promise<PublishedPage[]>) {
  function tool<M extends Experiment['model'], P extends Fields, Result extends object>(
    model: M, name: ForModel<M>['tool'], description: string, properties: P, run: (data: ForModel<M>, input: Values<P>) => Result,
  ) {
    return {
      name, description, inputSchema: { type: 'object', properties, additionalProperties: false },
      async execute(input: Record<string, unknown>) {
        if (!input || typeof input !== 'object' || Array.isArray(input)
          || (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
          return { error: 'Use an object with the tool inputs.' };
        }
        const values = { ...input };
        for (const [key, value] of Object.entries(values)) {
          if (!Object.hasOwn(properties, key)) return { error: 'Use only the fields of this tool.' };
          const error = invalid(properties[key], value);
          if (error) return { error: key + ' — ' + error };
          if (Array.isArray(value)) values[key] = value.slice();
        }
        const records = await pages().catch(() => null);
        if (!records) return { error: 'The published results could not load. Try again.' };
        const page = records.find((p) => p.experiment?.model === model);
        if (page?.experiment?.tool !== name) return { error: 'This experiment is unavailable in the published pages.' };
        const data = page.experiment as ForModel<M>;
        return { source: page.url, ...(page.demo && { demo: page.demo }), evidence: data.evidence, scope: data.scope,
          ...run(data, values as Values<P>) };
      },
    };
  }
  return [
    tool('clock', 'inspect_clock_view', 'Move the simulated camera around the clock and estimate how much is visible. Returns the fixed-camera pilot and separate simulated shelf tests.', {
      cameraPercent: range({ min: 0, max: 100, step: 1 }, 'Position along the arc from view A (0, default) to view B (100).'),
    }, (data, { cameraPercent = 0 }) => ({ cameraPercent, visiblePercent: data.visiblePercentByCameraPercent[cameraPercent], shelfResults: data.shelfResults })),
    tool('rover', 'compare_detector_settings', 'Compare measured KITTI average precision for one YOLO26m NMS setting with the NMS-free head.', {
      nms: choice(['single', 'multi'], 'Keep a single label (default) or multiple labels per box.'),
    }, (data, { nms = 'single' }) => ({
      nms, protocol: data.protocol, nmsFreeAP: data.nmsFreeAP, ...data[nms],
      multiVsSingleAP: data.multiVsSingleAP, paired95IntervalsAP: data.paired95IntervalsAP,
    })),
    tool('compute', 'query_coding_benchmarks', 'Filter the measured GX10 coding setups. Returns fixes, median time per task, GPU energy for the full run and minimum free memory.', {
      model: choice(configurations.map((row) => row.name), 'Exact setup name including quantization.'),
      engine: choice([...new Set(configurations.map((row) => row.engine))], 'Serving engine.'),
      minFixes: range({ min: 0, max: benchmarkTasks, step: 1 }, 'Minimum number of tasks fixed.'),
      sortBy: choice(['medianMinutesPerTask', 'fixes', 'totalGpuWh', 'minimumFreeGiB'], 'Lowest time (default) or GPU energy first. Highest fixes or free memory first.'),
    }, (data, { model, engine, minFixes = 0, sortBy = 'medianMinutesPerTask' }) => {
      const results = data.results.filter((row) => (!model || row.model === model) && (!engine || row.engine === engine) && row.fixes >= minFixes);
      const sign = sortBy === 'fixes' || sortBy === 'minimumFreeGiB' ? -1 : 1;
      results.sort((a, b) => sign * (a[sortBy] - b[sortBy]));
      return { published: data.published, tasks: data.tasks, fastestMedian: data.fastestMedian, allSetupPriorities: data.priorities, results };
    }),
    tool('cloud', 'simulate_homelab', 'Replay the homelab startup sequence and check dependencies without contacting any machines. Complete the sequence for the commissioning failure and diagnosis.', { sequence },
      (data, { sequence = [] }) => {
        let step = 0;
        const attempts = sequence.map((layer) => {
          const next = startLayer(step, layers.indexOf(layer));
          if (next) step = next.step;
          return { layer, online: data.stages[step].online, started: !!next && !next.reason, ...(next?.reason && { blocked: next.reason }) };
        });
        return { attempts, ...data.stages[step], ...(step === layers.length && { rebuild: data.commissioning }) };
      }),
    tool('station', 'calculate_station', 'Inspect Arcadia’s design estimates for apparent gravity, orbit energy, eclipse storage and heat rejection. Negative deltas indicate deficits.',
      stationFields, (data, input) => ({
        modelData: data.modelData, issue: data.issue, designRpm: data.designRpm, design: data.design,
        ...stationResult(data.design, data.designRpm, input),
      })),
  ];
}
