// Short sounds for the station controls, room changes and instruments.
export const sampleRate = 24000;
export const lengths = {
  online: .72, hatch: .94, arrive: .85, inspect: .38, back: .29, send: .61, book: .52, camera: .27, result: .44, switch: .105, turn: .46,
};

export type Cue = keyof typeof lengths;

const tau = 2 * Math.PI;

export function renderCue(name: Cue) {
  const samples = new Float32Array(Math.ceil(sampleRate * lengths[name]));
  function tone(start: number, hz: number, amplitude: number, decay: number, rise = .004, from = hz) {
    const offset = Math.round(start * sampleRate);
    const step = tau / sampleRate;
    const tail = Math.exp(-1 / (decay * sampleRate));
    const sweep = Math.exp(-1 / (.038 * sampleRate));
    let phase = 0, pitch = from - hz, power = amplitude;
    for (let i = offset; i < samples.length && power > .00003; i++) {
      phase += (hz + pitch) * step;
      pitch *= sweep;
      samples[i] += power * Math.min(1, (i - offset) / (sampleRate * rise)) * Math.sin(phase);
      power *= tail;
    }
  }
  function air(start: number, duration: number, amplitude: number, cutoff: number, to: number) {
    const offset = Math.round(start * sampleRate), count = Math.round(duration * sampleRate);
    let seed = 0x17ac, body = 0, bottom = 0;
    for (let i = 0; i < count && i + offset < samples.length; i++) {
      const t = i / count;
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      body += (seed / 2147483648 - body) * (cutoff + (to - cutoff) * t);
      bottom += (body - bottom) * .042;
      const arc = 4 * t * (1 - t);
      samples[i + offset] += (body - bottom) * amplitude * arc * arc;
    }
  }
  function latch(at: number, pitch = 1, force = 1) {
    tone(at, 156 * pitch, .11 * force, .024, .002, 241 * pitch);
    tone(at, 965 * pitch, .041 * force, .009, .0008);
    air(at, .012, .065 * force, .82, .25);
  }
  function bell(at: number, pitch: number, level: number) {
    tone(at, pitch, level, .119, .009, pitch * 1.003);
    tone(at, pitch * 2.009, level * .31, .065, .003);
    tone(at, pitch * 3.97, level * .055, .043, .004);
  }
  switch (name) {
    case 'online':
      latch(0, .93, .77);
      bell(.034, 293.66, .075);
      bell(.149, 440, .066);
      bell(.288, 659.26, .049);
      break;
    case 'hatch':
      latch(.003, .78);
      latch(.089, 1.13);
      air(.043, .39, .142, .45, .095);
      air(.227, .65, .115, .068, .31);
      tone(.05, 82, .1, .31, .112, 135);
      tone(.21, 166, .058, .21, .13, 84);
      tone(.14, 358, .022, .182, .058, 113);
      tone(.43, 247, .018, .123, .05, 341);
      tone(.68, 98, .062, .088, .009, 147);
      latch(.711, .66);
      break;
    case 'arrive':
      air(0, .37, .21, .055, .28);
      tone(0, 110, .115, .225, .11, 72);
      latch(.26, .87);
      latch(.301, 1.17);
      bell(.32, 293.66, .081);
      bell(.426, 440, .055);
      break;
    case 'inspect':
      latch(0, 1.26, .81);
      air(.014, .327, .096, .095, .24);
      tone(.015, 330, .043, .083, .033, 219);
      tone(.046, 664, .013, .054, .029, 419);
      latch(.227, .73, .26);
      break;
    case 'back':
      air(0, .195, .125, .24, .084);
      tone(0, 164.81, .048, .064, .012, 264);
      latch(.141, .84, .83);
      break;
    case 'send':
      latch(0, .91);
      tone(.023, 247, .055, .18, .09, 92);
      tone(.021, 494, .021, .165, .125, 186);
      air(.034, .51, .112, .136, .22);
      break;
    case 'book':
      latch(.016, .88, .7);
      air(.006, .109, .071, .26, .51);
      air(.056, .171, .058, .42, .086);
      bell(.044, 659.26, .043);
      bell(.126, 587.33, .041);
      break;
    case 'camera':
      latch(.002, 1.42, .81);
      latch(.064, .97, .73);
      air(.002, .18, .11, .16, .32);
      break;
    case 'result':
      latch(0, 1.27);
      bell(.004, 659.26, .058);
      bell(.095, 987.77, .046);
      break;
    case 'turn':
      tone(.005, 126, .058, .129, .056, 72);
      tone(.043, 254, .041, .11, .08, 156);
      air(.014, .35, .086, .12, .25);
      tone(.267, 192, .056, .034, .003, 292);
      tone(.31, 164, .05, .025, .003, 238);
      break;
    case 'switch':
      latch(0, 1.8, .73);
  }
  const end = samples.length;
  for (let i = 0; i < 768; i++) samples[end - i - 1] *= i / 768;
  return samples;
}
