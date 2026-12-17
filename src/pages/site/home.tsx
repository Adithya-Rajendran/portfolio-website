// The portfolio landing page, exterior destinations and selected research and writing.
import { roomCodes, roomLink } from '../../content/locations.ts';
import { camera, modules, portal, zenith } from '../../flight/camera.ts';
import { approach, arrow, cube, viewOf as photo } from './approach.tsx';
import type { El } from './article.tsx';
import type { Rec } from './data.ts';
import { homeSelection, humanDate } from './data.ts';

const routes = ['lobby', 'projects', 'writing'] as const;

function pins(): El {
  return <nav class="orbit-links" aria-label="Station destinations">
    {routes.map((id) => {
      const [code, , label] = roomCodes[id];
      const wide = camera(portal).project(modules[id]), small = camera(zenith).project(modules[id]);
      const pct = (n: number) => (100 * n).toFixed(3) + '%';
      return <a href={roomLink(id)} data-dock={id} class={'orbit-link ' + id}
        style={`--wx:${pct(wide.x)};--wy:${pct(wide.y)};--mx:${pct(small.x)};--my:${pct(small.y)}`}
        aria-label={code + ' ' + label + ' in 3D'}>
        <span class="locator" aria-hidden="true"><i /></span>
        <span class="callout"><span>{code}</span> {label}</span>
      </a>;
    })}
  </nav>;
}

function introduction(profile: Rec, resume: string | null, pilot: ReturnType<typeof homeSelection>['pilot']): El {
  return <section class="approach" aria-labelledby="pilot-name">
    <div class="arrival-art" data-orbit="">
      {approach()}
      <div class="orbital" aria-hidden="true"><canvas /></div>
      <div class="sky-fade" />
      {pins()}
      <div class="orbit-tools">
        <div class="orbit-controls" hidden>
          <span>Drag to orbit</span>
          <button class="motion" type="button" aria-label="Pause station movement">
            <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path class="hold" d="M5 4h3v12H5zm7 0h3v12h-3z" />
              <path class="play" d="M5 3v14l12-7z" />
            </svg>
          </button>
        </div>
        <a class="orbit-exit" href="/?view=read" title="Switch to the standard page">2D view</a>
        <a class="orbit-preview" href="/?view=orbit" hidden>{cube()} Orbit in 3D</a>
      </div>
    </div>
    <div class="arrival-copy">
      <p class="eyeline">{profile.headline}</p>
      <h1 id="pilot-name">{profile.name}</h1>
      <p class="opening">{profile.tagline}</p>
      <div class="home-actions">
        <a class="launch" href="/?view=3d" data-dock="lobby">{cube()} Enter station</a>
        <a class="skip-ahead" href="/#projects">See my work {arrow('down')}</a>
      </div>
      <div class="credentials">
        {pilot && <span class="play-pilot">
          <a class="pilot-article" href={pilot.path}>Read the robot study {arrow()}</a>
          <a class="inspect-link" href={pilot.url} aria-label={'Try the robot demo — ' + pilot.action}>
            <svg aria-hidden="true" width="13" height="14" viewBox="0 0 12 13" fill="currentColor"><path d="M2 1L11 6.5 2 12Z" /></svg>
            Try the robot demo
          </a>
        </span>}
        {resume && <a href={resume}>Résumé {arrow('out')}</a>}
      </div>
    </div>
  </section>;
}

function selected(work: ReturnType<typeof homeSelection>['featured'][number]): El {
  return <li>
    <a href={work.url}>
      {photo(work.image, work.alt, '(max-width: 760px) 90vw, (max-width: 1540px) 29vw, 480px')}
      <h3>{work.title}{arrow('out')}</h3>
      <p>{work.result}</p>
    </a>
    {work.inspect && <a class="inspect-link" href={work.inspect}
      aria-label={'Inspect in 3D — ' + work.title}>
      {cube()} Inspect in 3D
    </a>}
  </li>;
}

export function home(profile: Rec, projects: Rec[], posts: Rec[], resume: string | null): El {
  const { featured, recent, pilot } = homeSelection(projects, posts);
  return <main id="page" class="home">
    {introduction(profile, resume, pilot)}
    <div class="library">
      {featured.length > 0 && <section id="projects" class="project-deck">
        <p class="eyeline">A02 <i>/</i> Fabrication bay</p>
        <div class="shelf-title">
          <h2>Selected projects</h2>
          <a href="/portfolio/">All projects {arrow()}</a>
        </div>
        <ol>{featured.map(selected)}</ol>
      </section>}
      {recent.length > 0 && <section class="dispatches" id="writing">
        <div>
          <p class="eyeline">A03 <i>/</i> Library</p>
          <h2>Field notes</h2>
          <a href="/blog/">All writing {arrow()}</a>
          {photo('writing', 'The station library overlooking Earth.', '(max-width: 760px) 90vw, 32vw')}
        </div>
        <ol>
          {recent.map((post) => <li><a href={'/blog/' + post.slug + '/'}>
            <div><time datetime={post.published}>{humanDate(post.published)}</time><span>{post.minutes} min</span></div>
            <h3>{post.title} {arrow('out')}</h3>
          </a></li>)}
        </ol>
      </section>}
      <section class="sketchbook">
        <a href="/station/">
          {photo('sight', 'Close view of a wheel and its attached laboratory.', '(max-width: 760px) 90vw, 44vw')}
          <div>
            <p class="eyeline">AR <i>/</i> Design study</p>
            <h2>How the station works</h2>
            <p>Follow a crew from dock to lab, see how the wheels create artificial gravity, and open the drawings behind these rooms.</p>
            <span class="learn">Explore the design {arrow()}</span>
          </div>
        </a>
      </section>
      <footer class="outro">
        <div>
          <p class="eyeline">B03 <i>/</i> Communications</p>
          <h2>Get in touch</h2>
          <p>M.S. Engineering student at San José State. Previously a field engineer at Canonical.</p>
          <p>{profile.contact_invitation}</p>
          <a class="launch" href="/contact/">Contact me {arrow()}</a>
        </div>
        <nav aria-label="More about me">
          <a href="/about/">About me {arrow()}</a>
          <a href="/experience/">Experience {arrow()}</a>
          <a href="/feed.xml">RSS {arrow('out')}</a>
        </nav>
      </footer>
    </div>
  </main>;
}
