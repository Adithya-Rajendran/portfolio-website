// The artwork and file names of link previews for the station and the portfolio.
import { createHash } from 'node:crypto';
import { exhibit } from '../../content/locations.ts';
import { roomVersion } from '../../flight/pictures.ts';

const routes = {
  '/': ['portal', 'Infrastructure', 'Robotics', 'Arcadia above Earth at sunrise.'],
  '/station/': ['sight', 'Design study', '30 drawings', 'A close view of a rotating habitat module on Arcadia.'],
  '/portfolio/': ['projects', 'A02', 'Fabrication bay', 'Project models on display in the fabrication bay.'],
  '/blog/': ['writing', 'A03', 'Library', 'Two levels of bookshelves flank a tall window overlooking Earth.'],
  '/about/': ['about', 'B01', 'Observation lounge', 'A telescope and an open field book overlooking Earth.'],
  '/experience/': ['experience', 'B02', 'Navigation', 'A mechanical orrery on the navigation table.'],
  '/contact/': ['comms', 'B03', 'Communications', 'A folded metal plane in the communications room.'],
} as const;

const models = {
  rover: ['detectors', 'A small rover on the driving detection stand.'],
  clock: ['robot', 'A simulated robot arm behind a chess clock and a movable screen.'],
  compute: ['coding agents', 'The GB10 model with its exposed heat sink.'],
  cloud: ['OpenStack', 'A server rack in the fabrication bay.'],
  wheel: ['Arcadia Station', 'The station model on its rotating platform.'],
} as const;

const sections: Record<string, [string, string]> = {
  '/station/': ['Arcadia Station', 'Station'],
  '/portfolio/': ['Projects', 'Projects'],
  '/blog/': ['Field notes', 'notes'],
  '/about/': ['About me', 'me'],
  '/experience/': ['Experience', 'Experience'],
  '/contact/': ['Contact', 'Contact'],
};

const others: Record<string, [string, string]> = {
  'gb10-memory-guard': ['compute', 'GB10'],
  'juju-agent-mcps': ['cloud', 'Juju'],
  'agentbox': ['projects', 'Agentbox'],
  'gmail-spam-filter': ['writing', 'Gmail'],
  'kubernetes-cluster': ['cloud', 'Kubernetes'],
};

export function share(path: string, author: string, project = '') {
  const root = path === '/';
  const header = root ? 'Arcadia Station' : author;
  const slug = path.split('/')[2] ?? '';
  const model = exhibit(slug);
  const section = sections[path];
  const extra = Object.hasOwn(others, slug) ? others[slug] : undefined;
  const [title, accent] = root ? [author, author.split(' ').at(-1)] : section ?? [project, model ? models[model][0] : extra?.[1]];
  const [scene, tag, mark, alt] = Object.hasOwn(routes, path)
    ? routes[path as keyof typeof routes]
    : [model ?? extra?.[0] ?? 'projects', 'A02', 'Projects', model ? models[model][1] : 'An illustration from Arcadia Station.'];
  const id = createHash('sha256').update(JSON.stringify([path, header, title, accent, scene, tag, mark, roomVersion(scene)])).digest('hex').slice(0, 16);
  return { header, title, accent, scene, tag, mark, alt, file: id + '.jpg' };
}

export const sharePaths = Object.keys(routes);
