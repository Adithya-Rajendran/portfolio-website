// Room codes, signs, destinations and public paths on Arcadia.
export const roomCodes: Record<string, [string, string, string, string]> = {
  lobby: ['A01', 'Atrium', 'Lobby', ''],
  projects: ['A02', 'Fabrication bay', 'Projects', 'portfolio'],
  writing: ['A03', 'Library', 'Writing', 'blog'],
  about: ['B01', 'Observation lounge', 'About me', 'about'],
  experience: ['B02', 'Navigation', 'Experience', 'experience'],
  comms: ['B03', 'Communications', 'Contact', 'contact'],
};

export const lobbyDoors = {
  'LAB ROUTE': ['projects', 'writing'],
  'HUB LIFT': ['about', 'experience', 'comms'],
} as const;

export function doorRoutes(stops?: readonly string[]) {
  if (!stops) return [];
  const routes = stops.includes('about') ? lobbyDoors['HUB LIFT'] : lobbyDoors['LAB ROUTE'];
  return routes.filter((room) => stops.includes(room));
}

export function doorDestination(stops?: readonly string[]) {
  return doorRoutes(stops)[0];
}

export const doorLabel = (id: string) => id === 'about' ? 'About' : roomCodes[id][2];
export const roomLink = (id: string) => '/' + (roomCodes[id][3] ? roomCodes[id][3] + '/' : '') + '?view=3d';

export const exhibits = {
  'driving-detection-evaluation': 'rover',
  'robot-scene-memory': 'clock',
  'local-coding-agent-benchmarks': 'compute',
  homelab: 'cloud',
  'personal-website': 'wheel',
} as const;

export const studyLabels = {
  rover: 'Flip the result',
  clock: 'Find the clock',
  compute: 'Compare runs',
  cloud: 'Boot the lab',
  wheel: 'Test gravity',
} as const;

export const projectListAnchor = 'project-list';

export const studyShortcuts = [
  { slug: 'driving-detection-evaluation', label: 'Read detector study' },
  { slug: 'robot-scene-memory', label: 'Read robot pilot' },
] as const;

export const bootFailure = '/blog/my-homelab/#when-a-machine-sees-dhcp-but-gets-no-address';

export const noteShortcuts = [
  { slug: 'hidden-or-gone', label: 'The missing box' },
  { slug: 'my-homelab', label: 'Why boot failed', url: bootFailure },
] as const;

export function projectLink(slug?: string) {
  switch (slug) {
    case 'robot-scene-memory':
      return { url: '/blog/hidden-or-gone/', label: 'Would you erase the box?', short: 'Hidden or gone?' };
    case 'local-coding-agent-benchmarks':
    case 'gb10-memory-guard':
      return { url: '/blog/dgx-spark-unified-memory-oom-hardening/', label: 'Why my GX10 stopped answering', short: 'Why SSH froze' };
    case 'homelab':
      return { url: '/blog/my-homelab/', label: 'What survives a cloud rebuild?', short: 'What survives a rebuild?' };
    case 'personal-website':
      return { url: '/station/', label: 'Station design and 30 drawings', short: 'Station plans' };
  }
}

export function modelPath(slug: string) {
  return exhibit(slug) ? '/portfolio/?view=3d&model=' + slug : null;
}

export function study(slug?: string) {
  const model = exhibit(slug);
  if (model && slug) return { model, action: studyLabels[model], url: modelPath(slug) + '&try=1' };
}

export function linkedModel(path: string, search: string) {
  if (!/^\/portfolio(?:\/index\.html|\/)?$/.test(path)) return;
  const query = new URLSearchParams(search), slug = query.get('model');
  if (query.get('view') === '3d' && slug && exhibit(slug)) return slug;
}

export function exhibit(slug?: string) {
  if (slug && Object.hasOwn(exhibits, slug)) return exhibits[slug as keyof typeof exhibits];
}
