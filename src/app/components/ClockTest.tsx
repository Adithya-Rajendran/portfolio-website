// Controls for the two-view scene memory demonstration.
import type { JSX } from '@solidjs/web';
import { createSignal, onCleanup } from 'solid-js';
import type { ClockView } from '../../engine/types.ts';
import { StudyButton } from './StudyButton.tsx';
import { useStation } from '../state/station.ts';

export function ClockTest(): JSX.Element {
  const { station } = useStation();
  const [percent, setPercent] = createSignal<number | null>(null);
  const [returning, setReturning] = createSignal(false);
  let panel!: HTMLDialogElement;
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
  function start() {
    if (panel.open) return;
    last = null;
    frame.hidden = true;
    range.value = '0';
    range.removeAttribute('aria-valuetext');
    setPercent(null);
    setReturning(false);
    station.observeClock?.(0);
    stop = station.onFrame(paint);
    panel.showModal();
    paint();
    resume.focus({ preventScroll: true });
  }
  function finish() {
    if (!stop) return;
    stop();
    stop = undefined;
    station.observeClock?.(null);
    if (panel.open) panel.close();
  }
  function move() {
    const next = returning() ? 0 : 1;
    station.observeClock?.(next, true);
    setReturning(next === 1);
  }
  onCleanup(finish);
  const visible = () => (percent() ?? 0) > 0;
  return <>
    <StudyButton model="clock" start={start} />
    <dialog id="clock-test" ref={(el) => { panel = el; }} aria-labelledby="clock-question" aria-describedby="clock-note"
      onClose={() => { if (!panel.open) finish(); }} onCancel={(e) => { e.preventDefault(); finish(); }}>
      <header>
        <p>A02 <i>/</i> Object memory</p>
        <button type="button" onClick={finish}>Back to model <b aria-hidden="true">×</b></button>
      </header>
      <div class="tracked" ref={(el) => { frame = el; }} aria-hidden="true" hidden data-found={visible() ? '' : undefined}>
        <i /><i /><i /><i />
        <div>{visible() ? 'Clock' : 'Last seen'} <strong>≈{percent() ?? 0}% visible</strong></div>
      </div>
      <section>
        <div class="question">
          <h2 id="clock-question">Is the clock gone?</h2>
          <p role="status">{visible()
            ? 'The clock stayed put. Only the camera moved.'
            : 'The robot saw a clock here. Move the camera to look behind the barrier.'}</p>
          <small id="clock-note">3D illustration · My 12-image pilot used one fixed view.</small>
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
    </dialog>
  </>;
}
