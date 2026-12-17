// Command options, room selection and isolated output directories.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { rooms } from './paths.mjs';

export const root = realpathSync(resolve(import.meta.dirname, '../..'));
export const site = join(root, 'dist');
const output = join(root, '.qa360');

export const usage = `Build the site with pnpm build. Install Playwright Chromium.
Run pnpm qa:360 [--quick] [--room writing] [--out directory]
Run pnpm qa:360 --holograms [--out directory]

  --quick    Render stills and panoramas without FFmpeg.
  --room     Choose a room. Repeat for more rooms. Omit for all six.
             ${Object.keys(rooms).join(', ')}
  --out      Create a new review under this folder outside the checkout.
             The default is the ignored .qa360 folder.
  --holograms  Record the Atrium, Library and room controls in one MP4.
  --help     Print this guide.

Recordings require FFmpeg with libx264. Each room gets a 24-second turn
and a 20-second orbit at 1080p and 30 fps. Open index.html offline.
results.json contains capture checks and media hashes.`;

export function options(args) {
  const { values } = parseArgs({ args, options: {
    room: { type: 'string', multiple: true },
    quick: { type: 'boolean', default: false },
    holograms: { type: 'boolean', default: false },
    out: { type: 'string', default: output },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.holograms) {
    assert(!values.quick && !values.room, 'Use --holograms without --quick or --room');
    return { ...values, keys: ['lobby', 'writing'] };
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

export function prepare(input) {
  const dir = destination(input);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const out = mkdtempSync(join(destination(dir), stamp + '-'));
  for (const name of ['panoramas', 'frames', 'tours', 'orbits']) mkdirSync(join(out, name));
  return out;
}
