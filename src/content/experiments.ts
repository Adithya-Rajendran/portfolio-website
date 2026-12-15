// KITTI and GX10 measurements, score comparisons and the homelab startup sequence.
import { bootFailure } from './locations.ts';

export const detector = {
  protocol: { frames: 3769, inputPixels: 640, mappedClasses: 4, pairedImageResamples: 300 },
  reference: 26.9,
  single: 26.2,
  multi: 27.8,
  paired: [1.29, 1.93],
  versusFree: [.57, 1.15],
} as const;

export const configurations = [
  { name: 'Qwen3.6-35B-A3B', engine: 'vLLM', fixes: 8, minutes: 4.3, energy: 81, free: 49 },
  { name: 'Flash-Next 4-bit', engine: 'llama.cpp', fixes: 13, minutes: 8.7, energy: 140, free: 40 },
  { name: 'Ornith-1.5', engine: 'vLLM', fixes: 10, minutes: 10.3, energy: 160, free: 34 },
  { name: 'Flash-Next 3-bit', engine: 'llama.cpp', fixes: 11, minutes: 10.6, energy: 194, free: 16 },
  { name: 'Laguna S 2.1', engine: 'Ollama', fixes: 13, minutes: 12.1, energy: 224, free: 22 },
  { name: 'Nemotron-3.5-Bolt', engine: 'vLLM', fixes: 8, minutes: 12.6, energy: 404, free: 64 },
  { name: 'Qwen3.8-27B', engine: 'vLLM', fixes: 12, minutes: 18.7, energy: 252, free: 33 },
] as const;

export const priorities = [
  { key: 'minutes', label: 'Fastest', title: 'Lowest median time per task' },
  { key: 'fixes', label: 'Most fixes', title: 'Most fixes, with the faster median breaking a tie' },
  { key: 'free', label: 'Most free RAM', title: 'Most memory available at the lowest point' },
] as const;

export function bestRun(key: typeof priorities[number]['key']) {
  return configurations.reduce((best, candidate) => {
    const delta = key === 'minutes' ? best.minutes - candidate.minutes : candidate[key] - best[key];
    return delta > 0 || (delta === 0 && candidate.minutes < best.minutes) ? candidate : best;
  });
}

export const commissioning = {
  note: bootFailure,
  symptom: 'One MS-01 sees DHCP traffic but gets no address. Which part would you check first?',
  controller: 'Juju needs a provisioned host. The failure is earlier. Look at how the switch handles tagged traffic.',
  port: 'The port was in access mode. It dropped tagged frames. Matching the port to the VLAN lets the host boot.',
} as const;

export const stack = [
  { label: '3 Pis', nodes: 3, title: 'Start the lab', hint: 'Start with the only machines I install by hand.' },
  { label: 'Juju', nodes: 4, title: 'Management online', hint: 'Three Pi 5s run MAAS and Landscape. MAAS can now provision the Dell controller over PXE.' },
  { label: 'OpenStack', nodes: 7, title: 'Controller online', hint: 'The Dell hosts Juju. Deploy the cloud on three MS-01s provisioned by MAAS.' },
  { label: 'Rebuild', nodes: 7, title: 'Cloud online', hint: 'OpenStack and Ceph are up. My NAS stays outside this rebuild and still needs its own backups.' },
] as const;

export const bootLayers = stack.slice(0, -1);
export const benchmarkTasks = 18;

export function differenceAP(ap: number, reference: number = detector.reference) {
  return Number((ap - reference).toFixed(2));
}

export function versusFastest(row: typeof configurations[number]) {
  const first = configurations[0];
  return { fixes: row.fixes - first.fixes, minutes: Number((row.minutes - first.minutes).toFixed(1)) };
}

export function online(step: number) {
  return step ? stack[step - 1].nodes : 0;
}

export function startLayer(step: number, layer: number) {
  if (layer < step) return;
  if (layer === step) return { step: step + 1, reason: '' };
  return { step, reason: step === 0
    ? 'The x86 machines need MAAS. Start the three Pis first.'
    : 'OpenStack needs a controller. Bring up Juju on the Dell first.' };
}
