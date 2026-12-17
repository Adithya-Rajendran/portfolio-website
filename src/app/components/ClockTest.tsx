// Controls for the two-view scene memory demonstration.
import { Dynamic, type JSX } from '@solidjs/web';
import { closeOnBackdrop, openDialog } from '../../tap.ts';
import { createSignal, flush, onCleanup, Show } from 'solid-js';
import { Hologram } from './Hologram.tsx';
import { TrialHeader } from './TrialHeader.tsx';
import type { ClockEvidence } from './ClockEvidence.tsx';
import type { ClockView } from '../../engine/types.ts';
import shelf from '../../content/clock-shelf.webp?inline';
import { StudyButton } from './StudyButton.tsx';
import { useStation } from '../state/station.ts';

export function ClockTest(): JSX.Element {
  const { station } = useStation();
  const [percent, setPercent] = createSignal<number | null>(null);
  const [returning, setReturning] = createSignal(false);
  const [source, setSource] = createSignal<string | null>('');
  const [evidence, setEvidence] = createSignal<typeof ClockEvidence | null>(null);
  const [reviewing, setReviewing] = createSignal(false);
  let panel!: HTMLDialogElement;
  let photos!: HTMLButtonElement;
  let frame!: HTMLDivElement;
  let range!: HTMLInputElement;
  let resume!: HTMLButtonElement;
  let last: ClockView | null = null;
  let stop: (() => void) | undefined;
  function paint() {
    const shot = station.clockView?.();
    if (!shot || shot === last) return;
    last = shot;
    const { left, top, width, height } = shot.rect;
    frame.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    frame.style.width = Math.round(width) + 'px';
    frame.style.height = Math.round(height) + 'px';
    frame.hidden = false;
    range.value = String(Math.round(100 * shot.at));
    range.setAttribute('aria-valuetext', range.value + '% along the arc, about ' + shot.percent + '% of the clock visible');
    setPercent(shot.percent);
  }
  function start(opener: HTMLButtonElement) {
    if (panel.open) return;
    last = null;
    frame.hidden = true;
    range.value = '0';
    range.removeAttribute('aria-valuetext');
    setPercent(null);
    setReturning(false);
    setReviewing(false);
    station.observeClock?.(0);
    stop = station.onFrame(paint);
    openDialog(panel, opener);
    paint();
    resume.focus({ preventScroll: true });
  }
  function finish() {
    if (!stop) return;
    stop();
    stop = undefined;
    station.observeClock?.(null);
    if (panel.open) panel.close();
    setReviewing(false);
  }
  async function review() {
    setReviewing(true);
    if (!source()) {
      void import('../reader/views.ts').then(({ viewFor }) => viewFor('/portfolio/robot-scene-memory/')).then((page) => {
        if (panel.open) setSource(page.kind === 'project' && page.cover?.shelf ? page.cover.img.src : null);
      }).catch(() => { if (panel.open) setSource(null); });
    }
    try {
      if (!evidence()) {
        const module = await import('./ClockEvidence.tsx');
        if (panel.open) setEvidence(() => module.ClockEvidence);
      }
    } catch {
      if (panel.open) { finish(); station.read(); }
    }
  }
  function camera() {
    setReviewing(false);
    flush();
    photos.focus({ preventScroll: true });
  }
  function move() {
    const next = returning() ? 0 : 1;
    station.observeClock?.(next, true);
    setReturning(next === 1);
  }
  function dismiss() { if (reviewing()) camera(); else finish(); }
  function connect(el: HTMLDialogElement) {
    panel = el;
    closeOnBackdrop(el);
  }
  onCleanup(finish);
  const visible = () => (percent() ?? 0) > 0;
  return <>
    <StudyButton model="clock" start={start} />
    <dialog id="clock-test" ref={connect} aria-labelledby={reviewing() ? 'case-title' : 'clock-question'}
      aria-describedby={reviewing() ? undefined : 'clock-note'} data-review={reviewing() ? '' : undefined}
      onClose={() => { if (!panel.open) finish(); }} onCancel={(e) => { e.preventDefault(); dismiss(); }}>
      <TrialHeader title={reviewing() ? 'Object memory' : 'Simulation'} close={finish} />
      <div class="tracked" ref={(el) => { frame = el; }} aria-hidden="true" hidden data-found={visible() ? '' : undefined}>
        <i /><i /><i /><i />
        <div>{visible() ? 'Clock' : 'Last seen'} <strong>≈{percent() ?? 0}% visible</strong></div>
      </div>
      <section class="hologram instrument">
        <Hologram edge="frame" />
        <div class="question">
          <h2 id="clock-question">Is the clock gone?</h2>
          <p role="status">{visible()
            ? 'The clock stayed put. Only the camera moved.'
            : 'The robot saw a clock here. Move the camera to look behind the barrier.'}</p>
          <small id="clock-note">3D illustration · My 12-image pilot used one fixed view.</small>
          <button type="button" class="see-evidence" ref={(el) => { photos = el; }} onClick={() => void review()}>
            <img class="clock-thumb" src={shelf} width="296" height="230" alt="" />
            <span><em>12 fixed-camera photos</em>Can you spot the clock?</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <div class="camera-controls" data-revealed={visible() ? '' : undefined}>
          <label>View A
            <input type="range" min="0" max="100" step="1" aria-label="Camera position" ref={(el) => { range = el; }}
              onInput={(e) => {
                const at = e.currentTarget.valueAsNumber / 100;
                station.observeClock?.(at);
                setReturning(at >= .8);
              }} />
            View B
          </label>
          <div>
            <button type="button" class="move-clock" ref={(el) => { resume = el; }} onClick={move}>
              {returning() ? '← Reset view' : 'Move camera →'}
            </button>
            <button type="button" class="read-clock" onClick={() => { finish(); station.read(); }}>{visible() ? 'Read the pilot' : 'Read project'}</button>
          </div>
        </div>
      </section>
      <Show when={reviewing()}>
        <Show when={evidence()} fallback={<p class="evidence-wait" id="case-title" role="status">Opening the shelf photos…</p>}>
          {(view) => <Dynamic component={view()} camera={camera} close={finish} source={source()} />}
        </Show>
      </Show>
    </dialog>
  </>;
}
