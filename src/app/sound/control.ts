// A visitor's sound switch, audio context and pending sound module.
import type { Station } from '../../engine/types.ts';

export type SoundMode = 'off' | 'starting' | 'on' | 'unavailable';
type Session = { audio: AudioContext; stop?: () => void; timer?: number };

export function soundSwitch(station: Station, show: (mode: SoundMode) => void) {
  let current: Session | undefined;
  function dispose() {
    if (!current) return;
    const { audio, timer, stop } = current;
    current = undefined;
    clearTimeout(timer);
    stop?.();
    void audio.close().catch(() => {});
  }
  async function toggle() {
    if (current) { dispose(); show('off'); return; }
    let session: Session;
    try { session = { audio: new AudioContext({ latencyHint: 'interactive' }) }; }
    catch { show('unavailable'); return; }
    current = session;
    show('starting');
    const failed = () => {
      if (current !== session) return;
      dispose();
      show('unavailable');
    };
    session.timer = window.setTimeout(failed, 8000);
    try {
      const [, { connect }] = await Promise.all([session.audio.resume(), import('./feedback.ts')]);
      if (current !== session) return;
      clearTimeout(session.timer);
      const stop = connect(session.audio, station, failed);
      if (current !== session) { stop(); return; }
      session.stop = stop;
      show('on');
    } catch { failed(); }
  }
  return { dispose, toggle };
}
