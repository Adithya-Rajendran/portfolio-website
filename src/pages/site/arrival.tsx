// The station pictures, entry button and published portfolio overview.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import { profileLines } from '../../content/site.js';
import type { Rec } from './data.ts';
import type { View } from '../../app/components/article/types.ts';
import type { El } from './article.tsx';
import { exhibits, study } from '../../content/locations.ts';
import { previewOf } from './approach.tsx';
import { pictures, roomVersion } from '../../flight/pictures.ts';

const atrium: { sub: string[] } = JSON.parse(readFileSync(join(ROOT, 'public/content.json'), 'utf8')).rooms.lobby;

const rooms = {
  lobby: ['Atrium', 'A hologram of Arcadia floats between two pressure doors. Earth’s horizon crosses the round window behind it.'],
  about: ['Observation lounge', 'The observation lounge with couches, a telescope and a view of Earth.'],
  projects: ['Fabrication bay', 'A rover, a robotic arm and a scale model of Arcadia in the fabrication bay.'],
  experience: ['Navigation', 'A brass orrery carries four milestones above the navigation table.'],
  writing: ['Library', 'A small robot checks the labels on the card catalogue. Beyond the long table, Earth fills the arched window.'],
  comms: ['Comms', 'A metal glider above the communications pedestal, with Earth beyond the window.'],
} as const;
type Room = keyof typeof rooms;

export function arrivalRoom(view: View): Room | null {
  if (view.kind === 'project' || view.kind === 'post') return null;
  if (view.kind === 'portfolio') return 'projects';
  if (view.kind === 'blog') return 'writing';
  return view.slug === 'contact' ? 'comms' : view.slug === 'experience' ? 'experience' : 'about';
}

export const picturePath = (room: Room, width: number) => '/arrival/' + room + '-' + width + '.webp' + roomVersion(room);
const portrait = '(max-width: 519px) and (min-height: 501px)';
const sizes = '(min-width: 550px) and (max-height: 540px) 46vw, (min-width: 880px) and (pointer: coarse) and (orientation: landscape) min(46vw, 516px), (max-width: 760px) 100vw, 760px';
const sources = (room: Room, format: 'avif' | 'webp', widths = [640, 960, 1440]) =>
  widths.map((w) => '/arrival/' + room + '-' + w + '.' + format + roomVersion(room) + ' ' + w + 'w').join(', ');
const narrow = [480, 800, 1080];
const mobileLobby = sources('lobby', 'avif', narrow);

export function opening(room: Room, profile?: Rec): El {
  const options = room === 'projects' ? [undefined, ...Object.keys(exhibits)] : [undefined];
  return <template id="arrival-set">
    {options.map((slug) => {
      const { model, sources, fallback } = pictures(room, slug);
      const first = previewOf(model ?? (room === 'lobby' ? 'lobby-entry' : room + '-tall'));
      const wide = !model && previewOf(room + '-scope');
      const crane = !model && room === 'projects' && previewOf('projects-crane');
      const style = [first && `--first:url(${first})`, wide && `--scope:url(${wide})`, crane && `--crane:url(${crane})`].filter(Boolean).join(';');
      return <picture data-room={room} data-model={slug} data-first="" style={style || undefined}>
        {sources.map((attrs) => <source {...attrs} />)}
        <img alt="" class={model ? 'arrival-model' : undefined} src={fallback} fetchpriority="high" decoding="sync" />
      </picture>;
    })}
    {room === 'lobby' && profile && <div class="arrival-bio">
      <strong>{profile.name}</strong>
      {profileLines(atrium.sub, profile).map((line: string) => <span>{line}</span>)}
    </div>}
  </template>;
}

export function preload(room: Room): El {
  const small = room === 'lobby'
    ? '(max-width: 519px) and (max-height: 500px), (min-width: 520px) and (max-width: 760px), (pointer: coarse) and (min-width: 761px) and (max-width: 1100px)'
    : '(max-width: 760px), (pointer: coarse) and (max-width: 1100px)';
  return <>
    {opening(room)}
    {room === 'lobby' && <link rel="preload" as="image" type="image/avif" media="not all" data-cover={portrait} imagesrcset={mobileLobby} imagesizes="100vw" fetchpriority="high" />}
    <link rel="preload" as="image" type="image/avif" media="not all" data-cover={small} imagesrcset={sources(room, 'avif')} imagesizes={sizes} fetchpriority="high" />
  </>;
}

export function arrival(room: Room | null, project?: string): El {
  const trial = study(project);
  const enter = <button type="button" data-enter="" hidden>
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" />
    </svg>
    {trial ? 'Read in 3D' : 'Explore in 3D'}
  </button>;
  if (!room) return <header class="story-entry">
    {trial && <a class="inspect-link" href={trial.url}>
      <span class="study-image" aria-hidden="true"
        style={`--thumb:url(/arrival/${trial.model}-640.webp${roomVersion(trial.model)});--small:url(/arrival/${trial.model}-640.avif${roomVersion(trial.model)})`} />
      <span><small>A02 · 3D demo</small>{trial.action}<b aria-hidden="true"> →</b></span>
    </a>}
    {enter}
  </header>;
  const preview = previewOf(room);
  return <header class={'arrival ' + room}>
    <picture style={preview ? `--preview:url(${preview})` : undefined}>
      {room === 'lobby' && <source media={portrait} type="image/avif" srcset={mobileLobby} sizes="100vw" />}
      {room === 'lobby' && <source media={portrait} type="image/webp" srcset={sources('lobby', 'webp', narrow)} sizes="100vw" />}
      <source type="image/avif" srcset={sources(room, 'avif')} sizes={sizes} />
      <img src={picturePath(room, 960)} alt={rooms[room][1]} width="960" height="540" srcset={sources(room, 'webp')}
        sizes={sizes} loading="lazy" fetchpriority="high" />
    </picture>
    <div class="arrival-controls">
      <span class="arrival-location">{rooms[room][0]}</span>
      {enter}
    </div>
  </header>;
}
