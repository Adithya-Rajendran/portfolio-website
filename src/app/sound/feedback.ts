// Station events and the lifetime of the visitor's optional room audio.
import type { RoomId, Station } from '../../engine/types.ts';
import { playback, type Origin } from './playback.ts';
import { idleSeconds } from './score.ts';
import type { Cue } from './tones.ts';

type Play = (name: Cue, where?: Origin) => void;

function control(element: Element) {
  const box = element.getBoundingClientRect();
  return { pan: .48 * Math.max(-1, Math.min(1, (box.left + box.right) / innerWidth - 1)) };
}

export function listen(station: Station, play: Play, document: Document, quiet = () => {}) {
  const controller = new AbortController();
  const signal = controller.signal;
  let room = station.room.get(), focus = station.focused.get();
  let selected: string | undefined;
  const enter = station.room.subscribe(next => {
    const last = room;
    room = next;
    if (next.status === 'failed') quiet();
    else if (next.status === 'loading' && last.status === 'ready' && !focus?.reads) {
      const pick = selected ?? station.pointed.get();
      const door = focus?.ways.length ? focus.pick : station.picks.get().find(p => p.kind === 'door' && p.id === pick)?.id;
      selected = undefined;
      play('hatch', door ? { pick: door } : undefined);
    } else if (next.status === 'ready' && (next.id !== last.id || last.status !== 'ready')) play('arrive');
  });
  const reader = station.reader.subscribe(info => { if (info.state !== 'closed') quiet(); });
  const inspect = station.focused.subscribe(next => {
    const last = focus;
    focus = next;
    if (room.status !== 'ready') return;
    if (next?.reads) quiet();
    else if (last?.reads || (!next && last)) play('back', last?.reads ? undefined : { pick: last.pick });
    else if (next && next.pick !== last?.pick) play('inspect', { pick: next.pick });
    else if (next?.list && next.current >= 0) {
      if (next.current !== last?.current) play(next.retrieving ? 'send' : 'book', { pick: null });
      else if (last?.retrieving && next.canRead && !next.retrieving) play('book', { pick: null });
    } else if (next?.options && next.current !== last?.current) play('camera', { pick: next.pick });
  });
  const view = station.view.subscribe(name => {
    if (room.status === 'ready' && !focus) play(name === 'close' ? 'inspect' : 'back');
  });
  document.addEventListener('click', e => {
    selected = undefined;
    if (!(e.target instanceof Element) || focus?.reads) return;
    const button = e.target.closest('button');
    if (!button || button.matches(':disabled, [aria-disabled="true"]')) return;
    selected = button.dataset.pick ?? button.dataset.object;
    if (button.matches('.try-clock, .try-study, .move-clock')) play('camera', control(button));
    else if (button.matches('#experiment .chain button[data-ready]')) play('result', control(button));
    else if (button.matches(':is(#experiment, #clock-test) > header button')) play('back', control(button));
    else if (button.matches('#angles > button') && focus) play('turn', { pick: focus.pick });
    else if (button.matches('#experiment section button:not(.read-study), .room-toggle, .directory-tabs button, .label-toggle')) play('switch', control(button));
  }, { signal, capture: true });
  document.addEventListener('change', e => {
    if (e.target instanceof Element && e.target.matches('#experiment select, #experiment input, #clock-test input')) play('switch', control(e.target));
  }, { signal });
  let lastTurn = -Infinity;
  const turn = (event: PointerEvent | WheelEvent) => {
    if (focus?.reads || event.timeStamp - lastTurn < 950 || !(event.target instanceof Element)) return;
    if (event instanceof PointerEvent) {
      if (!event.buttons || !event.target.hasPointerCapture(event.pointerId)) return;
    } else if (!event.defaultPrevented) return;
    if (!event.target.matches('#scene.turns, #scene.revolving')) return;
    lastTurn = event.timeStamp;
    play('turn', focus ? { pick: focus.pick } : undefined);
  };
  document.addEventListener('pointermove', turn, { signal, passive: true });
  document.addEventListener('wheel', turn, { signal, passive: true });
  return () => { controller.abort(); enter(); inspect(); view(); reader(); };
}

export function connect(audio: AudioContext, station: Station, failed: () => void) {
  const buffers = new Map<Cue, AudioBuffer>();
  const controller = new AbortController(), signal = controller.signal;
  const html = document.documentElement;
  let mix: ReturnType<typeof playback> | undefined;
  let id: RoomId | undefined, verse = 0, idle = 0, last = -Infinity;
  let closed = false, paused = false, away = !document.hasFocus();
  const pause = () => {
    if (closed || paused) return;
    clearTimeout(idle);
    mix?.stop();
    mix = undefined;
    paused = true;
    last = -Infinity;
    void audio.suspend().catch(failed);
  };
  const inactive = () => away || document.hidden || !html.classList.contains('station') || html.classList.contains('reading') || html.classList.contains('browse');
  const play: Play = (name, where) => {
    if (closed) return;
    const room = station.room.get();
    if (inactive() || !room.id || station.reader.get().state !== 'closed' || station.focused.get()?.reads) return pause();
    const time = performance.now();
    if (time - last < 60 && name !== 'hatch' && name !== 'arrive' && name !== 'send' && name !== 'book') return;
    last = time;
    clearTimeout(idle);
    try {
      if (paused || audio.state !== 'running') void audio.resume().catch(failed);
      paused = false;
      if (!mix || room.id !== id) {
        mix?.stop();
        verse = room.id === id ? verse + 1 : 0;
        id = room.id;
        mix = playback(audio, station, id, buffers, matchMedia('(prefers-reduced-motion: reduce)').matches, verse);
      }
      mix.play(name, where);
      idle = window.setTimeout(pause, name === 'hatch' ? 1450 : idleSeconds * 1000);
    } catch { failed(); }
  };
  const visibility = () => { if (inactive()) pause(); };
  const mode = new MutationObserver(visibility);
  mode.observe(html, { attributes: true, attributeFilter: ['class'] });
  const stop = listen(station, play, document, pause);
  document.addEventListener('visibilitychange', visibility, { signal });
  window.addEventListener('blur', () => { away = true; pause(); }, { signal });
  window.addEventListener('focus', () => { away = false; }, { signal });
  window.addEventListener('pagehide', pause, { signal });
  play('online');
  return () => {
    closed = true;
    clearTimeout(idle);
    controller.abort();
    mode.disconnect();
    stop();
    mix?.stop();
    buffers.clear();
  };
}
