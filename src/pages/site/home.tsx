// The portfolio landing page, exterior destinations and selected research and writing.
import { camera, modules, portal, zenith } from '../../flight/camera.ts';
import { approach, arrow, cube, viewOf as photo } from './approach.tsx';
import type { El } from './article.tsx';
import type { Rec } from './data.ts';
import { homeSelection, humanDate } from './data.ts';

const routes = [
  ['lobby', 'A01', 'Atrium', '/'],
  ['projects', 'A02', 'Projects', '/portfolio/'],
  ['writing', 'A03', 'Writing', '/blog/'],
] as const;

function pins(): El {
  return <nav class="orbit-links" aria-label="Station destinations">
    {routes.map(([id, code, label, path]) => {
      const wide = camera(portal).project(modules[id]), small = camera(zenith).project(modules[id]);
      const pct = (n: number) => (100 * n).toFixed(3) + '%';
      return <a href={path + '?view=3d'} data-dock={id} class={'orbit-link ' + id}
        style={`--wx:${pct(wide.x)};--wy:${pct(wide.y)};--mx:${pct(small.x)};--my:${pct(small.y)}`}
        aria-label={code + ' ' + label + ' in 3D'}>
        <span class="locator" aria-hidden="true"><i /></span>
        <span class="callout"><span>{code}</span> {label}{arrow()}</span>
      </a>;
    })}
  </nav>;
}

function introduction(profile: Rec, resume: string | null, pilot: ReturnType<typeof homeSelection>['pilot']): El {
  return <section class="approach" aria-labelledby="pilot-name">
    <div class="arrival-art" data-orbit="">
      {approach(true)}
      <div class="orbital" aria-hidden="true"><canvas /></div>
      <div class="sky-fade" />
      {pins()}
      <a class="orbit-preview" href="/?view=orbit" hidden>{cube()} Orbit in 3D</a>
      <a class="orbit-exit" href="/?view=read">Exit 3D</a>
      <div class="orbit-controls" hidden>
        <span>Drag to orbit</span>
        <button class="motion" type="button" aria-label="Pause station movement">
          <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path class="hold" d="M5 4h3v12H5zm7 0h3v12h-3z" />
            <path class="play" d="M5 3v14l12-7z" />
          </svg>
        </button>
      </div>
    </div>
    <div class="arrival-copy">
      <p class="eyeline">Infrastructure <i>/</i> Intelligent robotics</p>
      <h1 id="pilot-name">{profile.name}</h1>
      <p class="opening">{profile.tagline}{pilot && <> <span class="play-pilot">
        <a class="pilot-article" href={pilot.path}>Read the pilot</a>
        <a class="inspect-link" href={pilot.url} aria-label={'Try it in 3D — ' + pilot.action}>
          <svg aria-hidden="true" width="12" height="13" viewBox="0 0 12 13" fill="currentColor"><path d="M2 1L11 6.5 2 12Z" /></svg>Try it in 3D
        </a>
      </span></>}</p>
      <p class="history">M.S. Engineering student at San José State.<br />Previously a field engineer at Canonical.</p>
      <div class="home-actions">
        <a class="launch" href="/?view=3d" data-dock="lobby">{cube()} Enter station</a>
        <a class="skip-ahead" href="/#projects">See my work {arrow('down')}</a>
      </div>
      <div class="credentials">{resume && <a href={resume}>Résumé {arrow('out')}</a>}<a href="/station/">Station plans {arrow('out')}</a></div>
    </div>
  </section>;
}

function selected(work: ReturnType<typeof homeSelection>['featured'][number]): El {
  return <li>
    <a href={work.url}>
      {photo(work.image, work.alt, '(max-width: 760px) 90vw, (max-width: 1540px) 29vw, 480px')}
      <div class="subject">{work.name} {arrow('out')}</div>
      <h3>{work.title}</h3>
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
            <p>I designed Arcadia as a robotics lab in orbit. Inspect the two wheels, trace a route from the dock to the lab, or open the drawings behind these rooms.</p>
            <span class="learn">Explore the design {arrow()}</span>
          </div>
        </a>
      </section>
      <footer class="outro">
        <div>
          <p class="eyeline">B03 <i>/</i> Communications</p>
          <h2>Get in touch</h2>
          <p>{profile.contact_invitation}</p>
          <a class="launch" href="/contact/">Contact me {arrow()}</a>
        </div>
        <nav aria-label="More about me">
          <a href="/about/">About me {arrow()}</a>
          <a href="/experience/">Experience {arrow()}</a>
          {resume && <a href={resume}>Résumé {arrow('out')}</a>}
          <a href="/feed.xml">RSS {arrow('out')}</a>
        </nav>
      </footer>
    </div>
  </main>;
}
