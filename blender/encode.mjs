// Responsive AVIF and WebP files from the Cycles room and station pictures.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, ...rooms] = process.argv.slice(2);
if (!source) throw new Error('Usage: node blender/encode.mjs <directory> [--previews] [room ...]');
const previews = rooms[0] === '--previews';
if (previews) rooms.shift();
const webp = join(homedir(), '.local/opt/webp/bin');
const dest = fileURLToPath(new URL('../public/arrival', import.meta.url));
const ids = ['lobby', 'projects', 'about', 'experience', 'writing', 'comms'];
const studies = ['rover', 'clock', 'compute', 'cloud', 'wheel'];
const inspections = {
  phone: [576, 900, 1296],
  pad: [768, 1080, 1536],
  book: [960, 1440, 2048],
  wide: [1280, 1920, 2560],
};
const orbit = {
  'clean-portal': [1280, 2048, 2880],
  'clean-zenith': [640, 1080, 1440],
  portal: [960, 1440, 2048, 2880],
  zenith: [480, 800, 1080, 1440],
  daybreak: [640, 960, 1440, 2048],
  sight: [640, 960, 1440],
  meridian: [1280],
  plate: [1600],
};
const tmp = mkdtempSync(join(tmpdir(), 'arrival-'));
mkdirSync(dest, { recursive: true });

function entry(room) {
  const id = room === 'lobby-tall' ? 'lobby-entry' : room;
  const wide = room.endsWith('-scope'), lobby = room.startsWith('lobby-');
  const width = lobby ? (wide ? 128 : 84) : (wide ? 60 : 40);
  const file = join(dest, id + '-preview.webp');
  for (const quality of [36, 30, 24, 18]) {
    execFileSync(join(webp, 'cwebp'), ['-quiet', '-resize', String(width), '0', '-q', String(quality),
      '-metadata', 'none', '-m', '6', join(source, room + '.png'), '-o', file]);
    if (statSync(file).size < (lobby ? 1536 : 640)) return;
  }
  throw new Error('Check the size of ' + file);
}

function encode(room, width, cropped) {
  const input = join(source, room + '.png');
  const header = readFileSync(input);
  const w = header.readUInt32BE(16), h = header.readUInt32BE(20);
  const large = /-(?:tall|scope|crane)$/.test(room) || room.includes('-view-');
  if ((!large && w * 9 !== h * 16) || w < Math.max(1440, width) || w % 16) throw new Error('Expected a 16:9 render at least 1440 pixels wide for ' + room);
  const base = join(dest, room + '-' + width);
  if (width === 640 && (ids.includes(room) || studies.includes(room) || room === 'sight')) {
    execFileSync(join(webp, 'cwebp'), ['-quiet', '-resize', '40', '0', '-q', '45', '-metadata', 'none', input, '-o', join(dest, room + '-preview.webp')]);
  }
  const crop = cropped ? ['-crop', String(w / 8), '0', String(w * 3 / 4), String(h)] : [];
  if ((room === 'portal' || room === 'zenith') && width === orbit[room][0]) {
    execFileSync(join(webp, 'cwebp'), ['-quiet', ...crop, '-resize', cropped ? '144' : '160', '0',
      '-q', '39', '-metadata', 'none', '-m', '6', input, '-o', join(dest, room + '-preview.webp')]);
  }
  const resized = join(tmp, 'resized.webp'), png = join(tmp, 'resized.png');
  execFileSync(join(webp, 'cwebp'), ['-quiet', '-lossless', ...crop, '-resize', String(width), '0', '-metadata', 'none', input, '-o', resized]);
  execFileSync(join(webp, 'dwebp'), ['-quiet', resized, '-o', png]);
  execFileSync('avifenc', ['-y', '420', '-j', '3', '-s', '4', '-q', room in orbit ? '65' : '62', png, base + '.avif']);
  execFileSync(join(webp, 'cwebp'), ['-quiet', '-sharp_yuv', '-q', room in orbit ? '85' : '82', '-m', '6', png, '-o', base + '.webp']);
  console.log(room, width, statSync(base + '.avif').size, statSync(base + '.webp').size);
}

try {
  for (const room of rooms.length ? rooms : ids) {
    if (ids.includes(room.split('-')[0]) && /-(?:tall|scope|crane)$/.test(room)) {
      entry(room);
      if (previews) continue;
      for (const width of room.endsWith('scope') ? [1536, 2304, 3072] : [720, 1080, 1536]) encode(room, width, false);
      continue;
    }
    if (previews) continue;
    const [exhibit, view] = room.split('-view-');
    if (studies.includes(exhibit) && Object.hasOwn(inspections, view)) {
      for (const width of inspections[view]) encode(room, width, false);
      continue;
    }
    if (Object.hasOwn(orbit, room)) {
      for (const width of orbit[room]) encode(room, width, room.endsWith('zenith'));
      continue;
    }
    if (!ids.includes(room) && !studies.includes(room)) throw new Error('Unknown room ' + room);
    if (room === 'lobby') for (const width of [480, 800, 1080]) encode(room, width, true);
    for (const width of [640, 960, 1440]) encode(room, width, false);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
