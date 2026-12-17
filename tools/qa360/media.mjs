// Frame hashes, H.264 encoding, playback checks and chapter assembly.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export const fps = 30;
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const flags = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror'];
const ffmpeg = (args, opts = {}) => execFileSync('ffmpeg', [...flags, ...args], { windowsHide: true, ...opts });

export function checkEncoder() {
  assert.match(ffmpeg(['-encoders'], { encoding: 'utf8' }), /\blibx264\b/, 'FFmpeg needs libx264');
}

export function inspectFrame(data) {
  assert(data.length > 1024 && data.readUInt16BE(0) === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9, 'Invalid JPEG frame');
  return sha(data);
}

export async function encode(target, frames) {
  const process = spawn('ffmpeg', [...flags, '-n', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-an', '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:v', 'libx264', '-threads', '6',
    '-preset', 'medium', '-crf', '16', '-g', String(fps), '-movflags', '+faststart', target],
  { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  try {
    const [[code]] = await Promise.all([once(process, 'close'), pipeline(frames, process.stdin)]);
    assert.equal(code, 0, 'Video encoding failed');
  } finally {
    if (process.exitCode === null) process.kill();
  }
}

const pixels = 160 * 90;
export function motion(data, count) {
  assert.equal(data.length, pixels * count, 'Decoded frame count');
  let light = 255, contrast = 255, slowest = 255, fastest = 0;
  for (let i = 0; i < count; i++) {
    let sum = 0, squares = 0, delta = 0;
    for (let j = i * pixels; j < (i + 1) * pixels; j++) {
      const value = data[j];
      sum += value;
      squares += value * value;
      if (i) delta += Math.abs(value - data[j - pixels]);
    }
    const mean = sum / pixels;
    light = Math.min(light, mean);
    contrast = Math.min(contrast, Math.sqrt(Math.max(0, squares / pixels - mean * mean)));
    if (i) {
      slowest = Math.min(slowest, delta / pixels);
      fastest = Math.max(fastest, delta / pixels);
    }
  }
  assert(light > 5 && contrast > 4, 'Black or flat video frame');
  assert(slowest > .1, 'Frozen video frame');
  return { count, light, contrast, slowest, fastest };
}

function decode(file, count) {
  const data = ffmpeg(['-threads', '4', '-i', file, '-an', '-map', '0:v:0', '-vf', 'scale=160:90:flags=area,format=gray',
    '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: pixels * (count + 2) });
  assert.equal(data.length, count * pixels);
  return data;
}

function digest(file) {
  return { bytes: statSync(file).size, sha256: sha(readFileSync(file)) };
}

export function inspectMovie(file, count) {
  const data = decode(file, count);
  return { ...digest(file), decoded: sha(data), motion: motion(data, count) };
}

export function inspectWalkthrough(file, frames, marks) {
  const data = decode(file, frames);
  const samples = marks.map(({ frame }) => data.subarray(frame * pixels, (frame + 1) * pixels));
  return { ...digest(file), samples: motion(Buffer.concat(samples), samples.length) };
}

export function assemble(out, results) {
  const clips = [], chapters = [';FFMETADATA1', 'title=Arcadia Station'];
  let total = 0;
  for (const { name, key, orbit } of results) {
    clips.push("file 'orbits/" + key + ".mp4'");
    chapters.push('[CHAPTER]', 'TIMEBASE=1/' + fps, 'START=' + total, 'END=' + (total + orbit.frames), 'title=' + name);
    total += orbit.frames;
  }
  const list = join(out, 'orbits.ffconcat'), metadata = join(out, 'chapters.ffmeta'), video = join(out, 'Arcadia-360.mp4');
  writeFileSync(list, clips.join('\n') + '\n');
  writeFileSync(metadata, chapters.join('\n') + '\n');
  ffmpeg(['-n', '-f', 'concat', '-safe', '1', '-i', list, '-i', metadata, '-map', '0:v:0', '-map_metadata', '1',
    '-map_chapters', '1', '-c:v', 'copy', '-movflags', '+faststart', video]);
  const data = decode(video, total);
  let start = 0;
  for (const { orbit, key } of results) {
    const end = start + orbit.frames * pixels;
    assert.equal(sha(data.subarray(start, end)), orbit.movie.decoded, key + ' chapter differs from the recorded orbit');
    start = end;
  }
  return { ...digest(video), frames: total, seconds: total / fps };
}
