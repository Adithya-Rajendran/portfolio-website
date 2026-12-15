// The orbital arrival and the responsive views of the exterior model.
import { roomVersion } from '../../flight/pictures.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import type { El } from './article.tsx';

const portrait = '(max-width: 819px)';
const small = [480, 800, 1080, 1440];
const wide = [960, 1440, 2048, 2880];
const sizes = '(min-width: 1840px) 1840px, 100vw';
const source = (id: string, format: string, widths: number[]) =>
  widths.map((w) => '/arrival/' + id + '-' + w + '.' + format + roomVersion(id) + ' ' + w + 'w').join(', ');

export const approachAlt = 'Two illuminated wheels and a central docking spine above Earth at sunrise.';

export function approachPreload(conditional = false): El {
  return <>
    <link rel="preload" as="image" type="image/avif" media={conditional ? 'not all' : portrait} data-cover={conditional ? portrait : undefined} imagesrcset={source('zenith', 'avif', small)} imagesizes="100vw" fetchpriority="high" />
    <link rel="preload" as="image" type="image/avif" media={conditional ? 'not all' : '(min-width: 820px)'} data-cover={conditional ? '(min-width: 820px)' : undefined} imagesrcset={source('portal', 'avif', wide)} imagesizes={sizes} fetchpriority="high" />
  </>;
}

export function previewOf(name: string) {
  const file = join(ROOT, 'public', 'arrival', name + '-preview.webp');
  return existsSync(file) ? 'data:image/webp;base64,' + readFileSync(file).toString('base64') : undefined;
}

function firstFrame() {
  const portal = previewOf('portal'), zenith = previewOf('zenith');
  return portal && zenith ? `--portal:url(${portal});--zenith:url(${zenith})` : undefined;
}

export function approach(conditional = false): El {
  return <picture class="orbit-picture" style={conditional ? firstFrame() : undefined}>
    <source media={portrait} type="image/avif" srcset={source('zenith', 'avif', small)} sizes="100vw" />
    <source media={portrait} type="image/webp" srcset={source('zenith', 'webp', small)} sizes="100vw" />
    <source type="image/avif" srcset={source('portal', 'avif', wide)} sizes={sizes} />
    <img src="/arrival/portal-1440.webp" srcset={source('portal', 'webp', wide)} sizes={sizes} width="1440" height="810"
      fetchpriority="high" loading={conditional ? 'lazy' : undefined} alt={approachAlt} />
  </picture>;
}

export function viewOf(name: string, alt: string, width: string): El {
  const sizes = '(max-width: 640px) 100vw, ' + width;
  const preview = previewOf(name);
  return <picture>
    {preview && <source data-preview="" type="image/webp" media="(scripting: enabled)" srcset={preview} />}
    <source type="image/avif" srcset={source(name, 'avif', [640, 960, 1440])} sizes={sizes} />
    <img width="960" height="540" loading="lazy" decoding="async" fetchpriority="low" src={'/arrival/' + name + '-960.webp' + roomVersion(name)} alt={alt}
      sizes={sizes} srcset={source(name, 'webp', [640, 960, 1440])} />
  </picture>;
}

export function cube(): El {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" />
  </svg>;
}

export function arrow(direction: 'right' | 'up' | 'down' | 'out' = 'right'): El {
  return <svg class={'arrow ' + direction} viewBox="0 0 24 24" width="20" height="20" fill="none"
    stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7" /></svg>;
}
