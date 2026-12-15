// Positional sound sources, camera tracking and playback for one room.
import type { PickId, RoomId, Station } from '../../engine/types.ts';
import { renderCue, sampleRate, type Cue } from './tones.ts';
import { score } from './score.ts';

type Point = [number, number, number];
export type Origin = { pick: PickId | null } | { pan: number };

function locate(node: PannerNode, point: Point, at: number, smooth: boolean) {
  const params = [node.positionX, node.positionY, node.positionZ];
  for (const [i, param] of params.entries()) {
    if (smooth) param.setTargetAtTime(point[i], at, .035);
    else param.setValueAtTime(point[i], at);
  }
}

export function playback(audio: BaseAudioContext, station: Station, room: RoomId, buffers: Map<Cue, AudioBuffer>, still: boolean, verse = 0) {
  const mix = score(audio, room, verse);
  const point = (id: PickId | null) => station.soundPoint?.(id);
  const spatial = audio.createPanner(), controls = audio.createStereoPanner();
  spatial.panningModel = audio.sampleRate < 44100 ? 'equalpower' : 'HRTF';
  spatial.distanceModel = 'linear';
  spatial.maxDistance = 20;
  spatial.rolloffFactor = .52;
  spatial.connect(mix.input);
  controls.connect(mix.input);
  let tracking: PickId | null | undefined;
  let active: { source: AudioBufferSourceNode; level: GainNode } | undefined;
  let drone: Point | undefined, frameAt = -Infinity;
  function update() {
    const at = audio.currentTime;
    const dt = at - frameAt;
    if (dt < .04) return;
    frameAt = at;
    const next = point(null);
    if (tracking !== undefined) {
      const here = tracking === null ? next : point(tracking);
      if (here) locate(spatial, here, at, true);
    }
    if (!next) return;
    const speed = drone ? Math.hypot(next[0] - drone[0], next[1] - drone[1], next[2] - drone[2]) / dt : 0;
    mix.move(next, speed, at);
    drone = next;
  }

  function route(where: Origin | undefined, at: number) {
    tracking = undefined;
    if (where && 'pick' in where) {
      const here = point(where.pick);
      if (here) {
        locate(spatial, here, at, false);
        tracking = where.pick;
        return spatial;
      }
    }
    controls.pan.value = where && 'pan' in where ? where.pan : 0;
    return controls;
  }

  function play(name: Cue, where?: Origin) {
    let buffer = buffers.get(name);
    if (!buffer) {
      const samples = renderCue(name);
      buffer = audio.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);
      buffers.set(name, buffer);
    }
    const at = audio.currentTime;
    if (name === 'hatch') mix.depart(at);
    else mix.activity(at);
    if (name === 'send' || name === 'book' || name === 'back' || name === 'inspect') mix.flight(!still && name === 'send', at);
    if (active) {
      active.level.gain.setTargetAtTime(0, at, .006);
      active.source.stop(at + .04);
    }
    const source = audio.createBufferSource(), level = audio.createGain(), node = route(where, at);
    source.buffer = buffer;
    level.gain.value = name === 'hatch' ? .67 : 1;
    source.connect(level).connect(node);
    source.onended = () => {
      if (active?.source === source) { active = undefined; tracking = undefined; }
      source.disconnect();
      level.disconnect();
    };
    source.start(at);
    active = { source, level };
  }

  const untrack = still ? undefined : station.onFrame(update);
  function stop() {
    untrack?.();
    active?.source.stop();
    spatial.disconnect();
    controls.disconnect();
    mix.stop();
  }
  return { play, stop };
}
