// Object names, interactions and room destinations in the station.
import type { Station, StationPick } from '../../engine/types.ts';

import { doorDestination, doorLabel } from '../../content/locations.ts';

const signs: Record<string, string> = {
  'driving-detection-evaluation': 'Detection',
  'robot-scene-memory': 'Object memory',
  'local-coding-agent-benchmarks': 'Local AI',
  homelab: 'Homelab',
  'personal-website': 'Arcadia',
  'hidden-or-gone': 'Hidden or gone?',
  'kubernetes-on-the-nvidia-dgx-spark': 'MicroK8s',
  'running-gui-apps-in-lxc-containers': 'LXD apps',
  'my-homelab': 'Homelab',
  'dgx-spark-unified-memory-oom-hardening': 'GPU memory',
};

export function destination(pick: StationPick) {
  return doorDestination(pick.stops);
}

export function visit(station: Station, id: string) {
  const target = station.picks.get().find((p) => p.id === id);
  if (!target) return;
  const to = destination(target);
  if (to) station.focus(id, { destination: to });
  else station.focus(id);
}

function words(value: string) {
  return value.toLowerCase().replace(/(^|\s)\w/g, (v) => v.toUpperCase());
}

const milestones: Record<string, string> = {
  'sjsu-2026': 'I built a camera rig and tested robot perception across 16 simulated layouts.',
  'canonical-2024': 'I led multi-rack cloud deployments and a multi-site MAAS rollout at Canonical.',
  'tcr-2023': 'As a cybersecurity intern, I checked cloud configurations against compliance requirements.',
  'ucsc-2019': 'I studied computer science at UC Santa Cruz, from network security to AI.',
};

const results: Record<string, string> = {
  'driving-detection-evaluation': '+1.60 KITTI AP',
  'robot-scene-memory': '12-photo pilot',
  'local-coding-agent-benchmarks': '8–13 of 18 tasks',
  homelab: '3 Pis · 1 cloud',
  'personal-website': '30 drawings',
};

export function result(pick: StationPick) {
  if (pick.surface === 'projection' && pick.kind !== 'station') return results['personal-website'];
  return pick.path?.startsWith('/portfolio/') ? results[pick.path.split('/')[2]] : undefined;
}

const evidence: Record<string, string> = {
  'driving-detection-evaluation': 'I changed one NMS setting. YOLO26m went from 26.2 to 27.8 AP on the same 3,769 KITTI frames.',
  'robot-scene-memory': 'Simulated arm · My fixed camera caught the clock 10 times. The detector missed all 10.',
  'local-coding-agent-benchmarks': 'I tested seven setups on one GX10. Each solved 8 to 13 of the same 18 coding tasks.',
  homelab: 'I built a seven-machine lab. MAAS stays up on three Raspberry Pis while I rebuild OpenStack.',
  'personal-website': 'I used the same 3D model for the six rooms and all 30 station drawings.',
};

export function headline(pick: StationPick) {
  if (pick.kind === 'terminal') return 'All field notes';
  if (pick.kind === 'contact') return 'Get in touch';
  if (pick.kind === 'station') return caption(pick);
  if (pick.surface === 'projection') return 'Arcadia Station';
  if (pick.name === 'FIELD BOOK') return 'My field book';
  if (pick.name === 'TELESCOPE') return 'Earth from orbit';
  if (pick.surface) return pick.headline || words(pick.name);
  return pick.name;
}

export function finding(pick?: StationPick) {
  if (pick?.name === 'TELESCOPE') return 'Zoom in and drag to explore.';
  if (pick?.path?.startsWith('/experience/#')) return milestones[pick.path.split('#')[1]];
  return pick?.path?.startsWith('/portfolio/') ? evidence[pick.path.split('/')[2]] : undefined;
}

export function sign(pick: StationPick) {
  const to = destination(pick);
  if (to) return doorLabel(to);
  if (pick.kind === 'door' && pick.name === 'ATRIUM') return 'Lobby';
  if (pick.kind === 'terminal') return 'All notes';
  if (pick.kind === 'contact') return 'Get in touch';
  if (pick.kind === 'station') return pick.name.replace('NOW · ', 'Now · ').replace('CANONICAL', 'Canonical');
  if (pick.surface === 'projection') return 'Station design';
  if (pick.name === 'FIELD BOOK') return 'My story';
  if (pick.name === 'TELESCOPE') return 'View Earth';
  if (pick.name === 'ORBITAL ROBOTICS LAB') return 'Lab brief';
  if (pick.path?.startsWith('/about/')) return pick.path.includes('#') ? 'Research' : 'About me';
  const slug = pick.path?.split('/')[2] ?? '';
  return signs[slug] ?? words(pick.name).slice(0, 15).trim();
}

export function markerLabel(pick: StationPick) {
  const label = sign(pick), value = result(pick);
  return value ? label + ' ' + value : label;
}

export function spokenSign(pick: StationPick) {
  const label = markerLabel(pick);
  if (destination(pick)) return label;
  const name = pick.name.toLowerCase();
  if (name.includes(label.toLowerCase())) return pick.name;
  return name === sign(pick).toLowerCase() ? label : label + ' · ' + pick.name;
}

export function caption(pick: StationPick) {
  if (destination(pick)) return sign(pick) + ' · ' + words(pick.name);
  if (pick.kind === 'terminal') return 'Choose a field note';
  if (pick.kind === 'contact') return 'Open contact links';
  if (pick.kind === 'door') return 'Return to ' + words(pick.name);
  if (pick.kind === 'station') return sign(pick);
  return pick.headline || pick.name;
}

export function importance(pick: StationPick) {
  if (pick.kind === 'door') return pick.stops?.length ? 6 : 1;
  if (pick.kind === 'terminal' || pick.kind === 'contact') return 7;
  if (pick.surface === 'projection') return 5;
  if (pick.surface === 'model') return 4;
  return pick.path?.startsWith('/blog/') ? 3 : 2;
}
