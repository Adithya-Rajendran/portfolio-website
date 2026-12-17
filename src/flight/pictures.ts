// Picture sources for station interiors and exhibit close-ups.
import { exhibit, exhibits } from '../content/locations.ts';

const rooms = new Set(['lobby', 'projects', 'experience', 'about', 'comms', 'writing', ...Object.values(exhibits)]);
export const roomVersion = (name: string) => rooms.has(name) ? '?v=20261216a' : '';

type Crop = [string, string, string, number[]];

const views: Crop[] = [
  ['view-phone', '(max-aspect-ratio: 13/25)', 'max(100vw, 52vh)', [576, 900, 1296]],
  ['view-pad', '(max-aspect-ratio: 7/5)', 'max(100vw, 70vh)', [768, 1080, 1536]],
  ['view-book', '(max-aspect-ratio: 5/3)', '100vw', [960, 1440, 2048]],
  ['view-wide', 'all', 'max(100vw, 256vh)', [1280, 1920, 2560]],
];
const scope: Crop = ['scope', '(min-aspect-ratio: 16/9)', 'max(100vw, 256vh)', [1536, 2304, 3072]];
const crane: Crop = ['crane', '(max-aspect-ratio: 3/4)', 'max(100vw, 70vh)', [720, 1080, 1536]];
const tall: Crop = ['tall', 'all', 'max(100vw, 90vh)', [720, 1080, 1536]];

export function pictures(room: string, slug?: string, saver = false) {
  const model = room === 'projects' ? exhibit(slug) : undefined;
  const crops = model ? views : room === 'projects' ? [scope, crane, tall] : [scope, tall];
  const base = '/arrival/' + (model ?? room) + '-', revision = roomVersion(model ?? room);
  const sources = crops.flatMap(([kind, media, sizes, widths]) => ['avif', 'webp'].map((ext) => ({
    type: 'image/' + ext, media, sizes,
    srcset: (saver ? widths.slice(0, 1) : widths).map((w) => base + kind + '-' + w + '.' + ext + revision + ' ' + w + 'w').join(', '),
  })));
  return { model, sources, fallback: base + '960.webp' + revision };
}
