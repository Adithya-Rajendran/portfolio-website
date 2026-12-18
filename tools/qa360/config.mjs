// Command options, room selection and isolated output directories.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { rooms } from './paths.mjs';

export const root = realpathSync(resolve(import.meta.dirname, '../..'));
export const site = join(root, 'dist');
const output = join(root, '.qa360');

const screens = [
  { id: 'desk', title: 'Desktop', width: 1440, height: 810 },
  { id: 'cell', title: 'Phone', width: 390, height: 844, touch: true },
  { id: 'mini', title: 'Landscape', width: 568, height: 320, touch: true },
  { id: 'small', title: 'Small phone', width: 320, height: 568, touch: true },
  { id: 'tablet', title: 'Tablet', width: 768, height: 1024, touch: true },
  { id: 'laptop', title: 'Small laptop', width: 1024, height: 625 },
  { id: 'landscape', title: 'Landscape phone', width: 844, height: 390, touch: true },
  { id: 'wide', title: 'Wide desktop', width: 2160, height: 900 },
];

export const usage = `Build the site with pnpm build. Install Playwright Chromium.
Run pnpm qa:360 [--quick] [--room writing] [--out directory]
Run pnpm qa:360 --motion [--graphics quality] [--room projects] [--out directory]
Run pnpm qa:360 --stability [--bearings] [--rotation] [--compare previous] [--room projects] [--out directory]
Run pnpm qa:360 --presets [--screen desktop|hidpi|uhd|phone] [--bearings] [--rotation] [--compare previous] [--room writing] [--out directory]
Run pnpm qa:360 --holograms [--out directory]
Run pnpm qa:360 --interface [--all-sizes] [--compare previous] [--out directory]

  --screen   Select the display for --presets. The default is desktop.
  --graphics Select auto, performance, balanced or quality for --motion.
  --gpu      Use system selection (system) or request the high-performance adapter (high).
  --quick    Render stills and panoramas without FFmpeg.
  --room     Choose a room. Repeat for more rooms. Omit for all six.
             ${Object.keys(rooms).join(', ')}
  --out      Create a new review under this folder outside the checkout.
             The default is the ignored .qa360 folder.
  --motion   Record a pointer-driven camera sweep at half speed with graphics settings.
  --stability  Measure luminance variation across matching camera paths on both graphics tiers.
  --presets    Compare graphics settings at the same camera positions. Save images and frame costs.
  --bearings   Add slow and fast turns at eight angles to --stability or --presets.
  --rotation   Add a complete 720-frame turn at a fixed animation time to --stability or --presets.
  --holograms  Record an interactive visit to all six rooms in one MP4.
  --interface  Check desktop, phone and landscape controls. Save an offline gallery.
  --all-sizes  Include all eight viewport sizes in the interface review.
  --compare    Compare matching interface views or lighting sweeps with an earlier run.
  --help       Print this guide.

Recordings require FFmpeg with libx264. Each room gets a 24-second turn
and a 20-second orbit at 1080p and 30 fps. Open index.html offline.
results.json contains capture checks and media hashes.`;

export function options(args) {
  const { values } = parseArgs({ args, options: {
    room: { type: 'string', multiple: true },
    gpu: { type: 'string', default: 'system' },
    screen: { type: 'string' },
    graphics: { type: 'string' },
    quick: { type: 'boolean', default: false },
    holograms: { type: 'boolean', default: false },
    bearings: { type: 'boolean', default: false },
    rotation: { type: 'boolean', default: false },
    presets: { type: 'boolean', default: false },
    stability: { type: 'boolean', default: false },
    motion: { type: 'boolean', default: false },
    interface: { type: 'boolean', default: false },
    'all-sizes': { type: 'boolean', default: false },
    compare: { type: 'string' },
    out: { type: 'string', default: output },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.graphics !== undefined) {
    const presets = { auto: 'auto', performance: 'economy', balanced: 'balanced', quality: 'ultra' };
    assert(values.motion && Object.hasOwn(presets, values.graphics), 'Use --motion --graphics auto, performance, balanced or quality');
    values.graphics = presets[values.graphics];
  }
  assert(values.screen === undefined || values.presets && ['desktop', 'hidpi', 'uhd', 'phone'].includes(values.screen), 'Use --presets --screen desktop, hidpi, uhd or phone');
  assert(['system', 'high'].includes(values.gpu), 'Use --gpu system or --gpu high');
  assert(values.compare === undefined || (values.interface || values.stability || values.presets) && values.compare, 'Use --compare with --interface, --stability or --presets and an earlier run');
  for (const flag of ['bearings', 'rotation']) {
    assert(!values[flag] || values.stability || values.presets, 'Use --' + flag + ' with --stability or --presets');
  }
  assert(!values['all-sizes'] || values.interface, 'Use --all-sizes with --interface');
  assert([values.quick, values.interface, values.motion, values.stability, values.presets, values.holograms].filter(Boolean).length <= 1, 'Choose one capture mode');
  if (values.interface) {
    assert(!values.room, 'Use --interface without --room');
    return { ...values, keys: Object.keys(rooms), profiles: values['all-sizes'] ? screens : screens.slice(0, 3) };
  }
  if (values.holograms) {
    assert(!values.room, 'Use --holograms without --room');
    return { ...values, keys: Object.keys(rooms) };
  }
  const keys = [...new Set(values.room ?? Object.keys(rooms))];
  for (const key of keys) assert(Object.hasOwn(rooms, key), 'Unknown room ' + key);
  return { ...values, keys };
}

function under(base, path) {
  const rel = relative(base, path);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

export function destination(input) {
  const dest = resolve(input);
  let parent = dest;
  while (!existsSync(parent)) {
    assert(dirname(parent) !== parent, 'No writable output parent');
    parent = dirname(parent);
  }
  const path = resolve(realpathSync(parent), relative(parent, dest));
  for (const dir of [dest, path]) {
    assert(!under(root, dir) || under(output, dir), 'Use .qa360 or a directory outside the checkout');
  }
  return path;
}

export function prepare(input, folders = ['panoramas', 'frames', 'tours', 'orbits']) {
  const dir = destination(input);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const out = mkdtempSync(join(destination(dir), stamp + '-'));
  for (const name of folders) mkdirSync(join(out, name));
  return out;
}
