// The shared navigation for articles, room pages and the station study.
import type { El } from './article.tsx';
import type { Rec } from './data.ts';

const routes = [
  ['/', 'Lobby'], ['/portfolio/', 'Projects'], ['/blog/', 'Writing'], ['/station/', 'Station'], ['/about/', 'About'],
  ['/experience/', 'Experience'], ['/contact/', 'Contact'],
] as const;

export function readerNav(profile: Rec, path: string): El {
  const links = () => routes.map(([href, label]) => <a href={href} aria-current={path === href ? 'page' : href !== '/' && path.startsWith(href) ? 'location' : undefined}>{label}</a>);
  return <nav id="pagenav" aria-label="Site">
    <a class="ship" href="/" title="Lobby" aria-label={(path === '/' ? 'Arcadia Station' : profile.name) + ' · Lobby'}>
      <img width="38" height="38" src="/arcadia.svg" alt="" />{path === '/' ? 'Arcadia Station' : profile.name}
    </a>
    <div class="wide-menu">{links()}</div>
    <details>
      <summary>Menu</summary>
      <div>{links()}</div>
    </details>
  </nav>;
}
