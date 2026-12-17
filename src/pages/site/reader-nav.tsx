// Site identity, contact shortcut and station destinations.
import { doorLabel, roomCodes } from '../../content/locations.ts';
import { arrow } from './approach.tsx';
import type { El } from './article.tsx';
import type { Rec } from './data.ts';

const routes = ['projects', 'writing', 'about', 'experience'].map(id => ({
  code: roomCodes[id][0], label: doorLabel(id), href: '/' + roomCodes[id][3] + '/',
})).concat({ code: 'AR', label: 'Station plans', href: '/station/' });

export function readerNav(profile: Rec, path: string): El {
  const current = (href: string) => path === href ? 'page' : href !== '/' && path.startsWith(href) ? 'location' : undefined;
  const home = path === '/' ? 'Arcadia Station' : profile.name;
  return <nav id="pagenav" aria-label="Site">
    <a class="ship" href="/" title="Lobby" aria-label={home + ' · Lobby'} aria-current={current('/')}>
      <img width="38" height="38" src="/arcadia.svg" alt="" />{home}
    </a>
    <a class="reach" href="/contact/" aria-label="Contact" title="Contact" aria-current={current('/contact/')}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2" /><path d="m3 6 9 7 9-7" />
      </svg><span>Contact</span>
    </a>
    <details>
      <summary>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
        </svg>Menu
      </summary>
      <div>
        {routes.map(({ href, code, label }) => <a href={href} aria-current={current(href)}>
          <b aria-hidden="true">{code}</b>{label}{arrow()}
        </a>)}
      </div>
    </details>
  </nav>;
}
