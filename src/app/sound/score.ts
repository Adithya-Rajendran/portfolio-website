// The room scores, air circulation, service motors and stereo reflections.
import type { RoomId } from '../../engine/types.ts';

type RoomScore = {
  chords: number[];
  melody: number[];
  beat: number;
  air: number;
  decay: number;
  motor: number;
  side: number;
};

const rooms: Record<RoomId, RoomScore> = {
  lobby:      { chords: [0, 1, 2, 3], melody: [69, 76, 74, 71, 66], beat: 1.55, air: 630, decay: .91, motor: 146, side: -3 },
  projects:   { chords: [3, 4, 1, 0], melody: [64, 69, 71, 76, 74], beat: 1.29, air: 880, decay: .48, motor: 184, side: 4 },
  writing:    { chords: [1, 2, 0, 4], melody: [66, 69, 64, 62, 71], beat: 1.71, air: 420, decay: .36, motor: 123, side: -2 },
  about:      { chords: [2, 0, 4, 1], melody: [62, 66, 69, 64, 59], beat: 1.91, air: 310, decay: .26, motor: 0, side: 0 },
  experience: { chords: [4, 3, 0, 1], melody: [71, 74, 78, 76, 69], beat: 1.42, air: 570, decay: .67, motor: 165, side: 3 },
  comms:      { chords: [5, 1, 3, 2], melody: [76, 71, 69, 78, 74], beat: 1.48, air: 720, decay: .55, motor: 219, side: -4 },
};

const voicings = [[38, 57, 66], [35, 54, 62], [31, 59, 66], [33, 57, 64], [40, 55, 62], [42, 57, 64]];
const pitch = (key: number) => 440 * 2 ** ((key - 69) / 12);

function noise(audio: BaseAudioContext, seconds: number, rate: number, decay = false) {
  const buffer = audio.createBuffer(2, Math.ceil(seconds * rate), rate);
  let seed = 0x1284fa;
  for (let i = 0; i < 2; i++) {
    const channel = buffer.getChannelData(i);
    const start = decay ? Math.round((i ? .013 : .009) * rate) : 0;
    const tail = decay ? Math.exp(-7 / channel.length) : 1;
    let power = decay ? Math.sqrt(42 / channel.length) : 1;
    for (let j = start; j < channel.length; j++) {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      channel[j] = power * (seed / 2147483648);
      power *= tail;
    }
  }
  return buffer;
}

function instruments(audio: BaseAudioContext) {
  const wave = (...harmonics: number[]) => audio.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
  let response: AudioBuffer | undefined;
  return {
    felt: wave(0, 1, .25, .047, .014),
    glass: wave(0, 1, .13, .035, .082, 0, 0, .017),
    drive: wave(0, .45, 1, .36, .06, .15, 0, .08, .03, .05),
    air: noise(audio, 3.73, 12000),
    wall(seconds: number) {
      if (response?.length !== Math.ceil(seconds * audio.sampleRate)) response = noise(audio, seconds, audio.sampleRate, true);
      return response;
    },
  };
}

const bank = new WeakMap<BaseAudioContext, ReturnType<typeof instruments>>();
export const idleSeconds = 9.5;

export function score(audio: BaseAudioContext, id: RoomId, verse = 0) {
  const room = rooms[id] ?? rooms.lobby;
  let sounds = bank.get(audio);
  if (!sounds) { sounds = instruments(audio); bank.set(audio, sounds); }
  const { felt, glass, drive } = sounds;
  const output = audio.createGain(), input = audio.createGain(), bed = audio.createGain();
  output.gain.value = .76;
  output.connect(audio.destination);
  input.connect(output);
  bed.gain.value = 0;
  bed.connect(input);
  const wall = audio.createConvolver(), damp = audio.createBiquadFilter(), reflections = audio.createGain();
  wall.normalize = false;
  wall.buffer = sounds.wall(room.decay);
  damp.frequency.value = 2300 + room.decay * 1600;
  reflections.gain.value = .12 + room.decay * .16;
  input.connect(wall).connect(damp).connect(reflections).connect(output);

  const voices = new Set<AudioScheduledSourceNode>();
  function start(source: AudioScheduledSourceNode, at: number, end?: number) {
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); };
    source.start(at);
    if (end !== undefined) source.stop(end);
  }

  const fan = audio.createBufferSource(), vent = audio.createBiquadFilter(), air = audio.createGain();
  fan.buffer = sounds.air;
  fan.loop = true;
  vent.frequency.value = room.air;
  air.gain.value = .018;
  fan.connect(vent).connect(air).connect(bed);

  const machine = audio.createPanner();
  machine.distanceModel = 'linear';
  machine.maxDistance = 17;
  machine.rolloffFactor = .64;
  machine.positionX.value = room.side;
  machine.positionZ.value = -4;
  machine.connect(bed);
  const speed = audio.createGain();
  speed.gain.value = 0;
  speed.connect(machine);
  let rotor: OscillatorNode | undefined;
  const startAt = audio.currentTime;
  start(fan, startAt);

  function note(at: number, key: number, level: number, pan: number, plucked = false) {
    const tone = audio.createOscillator(), envelope = audio.createGain(), side = audio.createStereoPanner();
    const attack = plucked ? .023 : room.beat * .99;
    const release = plucked ? .53 : .68 * room.beat;
    const sustain = plucked ? .023 : 2.52 * room.beat;
    tone.setPeriodicWave(plucked && id !== 'about' && id !== 'writing' ? glass : felt);
    tone.frequency.value = pitch(key);
    tone.detune.setValueAtTime(plucked ? 3 : pan * 7, at).linearRampToValueAtTime(-pan * 3, at + 2.2);
    side.pan.value = pan;
    envelope.gain.setValueAtTime(0, at).linearRampToValueAtTime(level, at + attack).setTargetAtTime(0, at + sustain, release);
    tone.connect(envelope).connect(side).connect(bed);
    start(tone, at, at + sustain + release * 6);
  }

  function service(at: number) {
    const motor = audio.createOscillator(), clutch = audio.createGain();
    const hz = room.motor;
    motor.setPeriodicWave(drive);
    motor.frequency.setValueAtTime(hz * .55, at).exponentialRampToValueAtTime(hz, at + .26)
      .linearRampToValueAtTime(hz * .96, at + .6).exponentialRampToValueAtTime(hz * .48, at + 1.04);
    clutch.gain.setValueAtTime(0, at).linearRampToValueAtTime(.013, at + .15).linearRampToValueAtTime(.006, at + .56)
      .linearRampToValueAtTime(.009, at + .69).linearRampToValueAtTime(0, at + 1.04);
    motor.connect(clutch).connect(machine);
    start(motor, at, at + 1.05);
  }

  function phrase(at: number) {
    const { chords, melody, beat } = room;
    const [bass, fifth, top] = voicings[chords[verse % chords.length]];
    const lead = verse * 2;
    const side = verse % 2 ? 1 : -1;
    vent.frequency.linearRampToValueAtTime(room.air * (1 + .16 * side), at + beat * 3);
    note(at, bass, .017, 0);
    note(at + .09, fifth, .012, side * .57);
    note(at + .33, top, .009, -side * .61);
    note(at + beat * .65, melody[lead % melody.length], .015, side * .39, true);
    note(at + beat * 1.4, melody[(lead + 1) % melody.length], .011, side * .13, true);
    if (side < 0) note(at + beat * 2.72, melody[(lead + 2) % melody.length], .012, -side * .43, true);
    if (room.motor && (verse % 2 === 0 || id === 'projects')) service(at + beat * 1.86);
    verse++;
  }

  let next = startAt;
  function activity(now: number) {
    bed.gain.cancelScheduledValues(now).setTargetAtTime(1, now, .28).setTargetAtTime(0, now + 5.6, .55);
    next = Math.max(now, next);
    while (next < now + 5.6) {
      phrase(next);
      next += room.beat * 4;
    }
  }
  function depart(now: number) {
    bed.gain.cancelScheduledValues(now).setTargetAtTime(0, now, .087);
  }
  function flight(on: boolean, now: number) {
    if (!rotor && on) {
      rotor = audio.createOscillator();
      rotor.setPeriodicWave(drive);
      rotor.frequency.value = 108;
      rotor.connect(speed);
      start(rotor, now);
    }
    if (rotor) speed.gain.setTargetAtTime(on ? .024 : 0, now, on ? .19 : .066);
  }
  function move(point: number[], velocity: number, now: number) {
    machine.positionX.setTargetAtTime(point[0], now, .045);
    machine.positionY.setTargetAtTime(point[1], now, .045);
    machine.positionZ.setTargetAtTime(point[2], now, .045);
    rotor?.frequency.setTargetAtTime(103 + Math.min(60, velocity * 5), now, .12);
  }
  function stop() {
    output.disconnect();
    for (const voice of voices) voice.stop();
    voices.clear();
  }
  return { input, activity, depart, flight, move, stop };
}
