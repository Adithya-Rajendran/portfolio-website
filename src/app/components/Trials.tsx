// Project experiments, the instrument camera controls and the model annotations.
import { Dynamic, type JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, flush, For, onCleanup, Show } from 'solid-js';
import type { ExhibitCamera, OverlayPoints, WheelDrive } from '../../engine/types.ts';
import { displays, intervals } from '../../engine/room/displays.ts';
import { benchmarkTasks, bootLayers, configurations, detector, differenceAP, online, stack, startLayer, versusFastest } from '../../content/experiments.ts';
import { rotation } from '../../station/figures.ts';
import design from '../../../station/design.json';
import { StudyButton } from './StudyButton.tsx';
import { useStation } from '../state/station.ts';
import '../../styles/trials.css';

type Meter = { marks: OverlayPoints; drive: WheelDrive; change: () => void };

const instruments = {
  rover: { title: 'Driving detection', view: Detector },
  compute: { title: 'Local AI', view: Compute },
  cloud: { title: 'Homelab', view: Cloud },
  wheel: { title: 'Arcadia', view: Wheel },
};

export function Trials(props: { model: ExhibitCamera['key'] }): JSX.Element {
  const { station } = useStation();
  const instrument = () => instruments[props.model];
  const [opened, setOpened] = createSignal(false);
  const [marks, setMarks] = createSignal<OverlayPoints>([]);
  const [split, setSplit] = createSignal(false);
  const [fold, setFold] = createSignal(false);
  const drive: WheelDrive = { rpm: 0, split: false, fold: false, angle: 0, spread: 0 };
  let panel!: HTMLDialogElement;
  let windowArea!: HTMLDivElement;
  let stop: (() => void) | undefined;
  let model: ExhibitCamera;
  function fit() {
    if (panel.open) station.demonstrate?.(model, windowArea.getBoundingClientRect());
  }
  function separate() {
    drive.split = !drive.split;
    setSplit(drive.split);
    fit();
  }
  function stow() {
    drive.fold = !drive.fold;
    setFold(drive.fold);
    fit();
  }
  function start() {
    if (panel.open) return;
    model = displays[props.model];
    if (model.key === 'wheel') {
      drive.fold = drive.split = false;
      setSplit(false);
      setFold(false);
      model = { ...model, drive };
    }
    setOpened(true);
    flush();
    panel.showModal();
    panel.scrollTop = 0;
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(windowArea);
    window.addEventListener('resize', fit);
    let last: OverlayPoints | null = null;
    const off = station.onFrame(() => {
      const frame = station.annotations?.();
      if (frame && frame !== last) { setMarks(frame); last = frame; }
    });
    stop = () => {
      off();
      window.removeEventListener('resize', fit);
      resize.disconnect();
      station.demonstrate?.(null);
    };
    panel.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }
  function finish() {
    if (!stop) return;
    stop();
    stop = undefined;
    if (panel.open) panel.close();
    setOpened(false);
    setMarks([]);
  }
  onCleanup(finish);
  return <>
    <StudyButton model={props.model} start={start} />
    <dialog id="experiment" ref={(el) => { panel = el; }} aria-labelledby="study-title" data-model={props.model}
      onClose={() => { if (!panel.open) finish(); }} onCancel={(e) => { e.preventDefault(); finish(); }}>
      <header>
        <p>A02 <i>/</i> {instrument().title}</p>
        <button type="button" onClick={finish}>Back to model <b aria-hidden="true">×</b></button>
      </header>
      <div class="instrument-body">
        <div class="instrument-window">
          <div class="instrument-view" aria-hidden="true" ref={(el) => { windowArea = el; }} />
          <Show when={props.model === 'wheel'}>
            <div class="assembly-tools" role="group" aria-label="Arcadia model">
              <button type="button" onClick={separate} aria-pressed={split() ? 'true' : 'false'}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
                  <ellipse cx="6.5" cy="10" rx="3.5" ry="8" /><ellipse cx="13.5" cy="10" rx="3.5" ry="8" />
                  <path d="M0 10h20" />
                </svg>
                {split() ? 'Reassemble' : 'Separate rings'}
              </button>
              <button type="button" onClick={stow} aria-pressed={fold() ? 'true' : 'false'}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
                  <path d="M1 6h7v8H1zM12 6h7v8h-7zM8 10h4M1 10h7m4 0h7M4.5 6v8m11-8v8" />
                </svg>
                {fold() ? 'Deploy wings' : 'Fold wings'}
              </button>
            </div>
          </Show>
        </div>
        <section>
          <Show when={opened()}>
            <Dynamic component={instrument().view} marks={marks()} drive={drive} change={fit} />
          </Show>
          <footer>
            <button class="read-study" type="button" onClick={() => { finish(); station.read(); }}>Read project <span aria-hidden="true">→</span></button>
            <Show when={props.model === 'wheel'}><a href="/station/">Station plans ↗</a></Show>
          </footer>
        </section>
      </div>
    </dialog>
  </>;
}

function Detector(props: Meter): JSX.Element {
  const [multi, setMulti] = createSignal(false);
  const score = () => multi() ? detector.multi : detector.single;
  const delta = () => differenceAP(score());
  const difference = () => (delta() > 0 ? '+' : '−') + Math.abs(delta()).toFixed(2);
  const frame = createMemo(() => {
    const marks = props.marks;
    if (!marks.length) return;
    const x = marks.map((m) => m.x), y = marks.map((m) => m.y);
    const left = Math.min(...x), top = Math.min(...y);
    return { left: left + 'px', top: top + 'px', width: Math.max(...x) - left + 'px', height: Math.max(...y) - top + 'px' };
  });
  return <>
    <h2 id="study-title">Can one setting change the winner?</h2>
    <p class="study-brief">Same YOLO26m weights. Same {detector.protocol.frames.toLocaleString('en-US')} KITTI frames. Change how many labels each box can keep.</p>
    <div class="study-switch" role="group" aria-label="Non-maximum suppression">
      <button type="button" aria-pressed={!multi() ? 'true' : 'false'} onClick={() => setMulti(false)}>Single label</button>
      <button type="button" aria-pressed={multi() ? 'true' : 'false'} data-first="" onClick={() => setMulti(true)}>Multi-label</button>
    </div>
    <div class="detector-meter" role="status" aria-atomic="true" data-win={multi() ? 'true' : 'false'}>
      <div><span>With NMS</span><strong>{score().toFixed(2)} <em>AP</em></strong></div>
      <div><span>NMS-free</span><strong>{detector.reference.toFixed(2)} <em>AP</em></strong></div>
      <p><b>{difference()} AP</b> {multi() ? 'Multi-label NMS pulls ahead.' : 'The NMS-free head leads.'}</p>
      <div class="delta-line" aria-hidden="true"><i style={{ width: Math.abs(delta()) * 47 + '%' }} /></div>
    </div>
    <small>{multi()
      ? '+' + differenceAP(detector.multi, detector.single).toFixed(2) + ' AP over single label. Paired 95% interval +' + detector.paired[0] + ' to +' + detector.paired[1] + '.'
      : 'Four mapped classes at ' + detector.protocol.inputPixels + ' px. Higher average precision (AP) wins.'}</small>
    <Show when={frame()}>{(box) =>
      <div class="rover-target" aria-hidden="true" data-win={multi() ? 'true' : 'false'} style={box()}>
        <i /><i /><i /><i /><strong>{difference()} AP</strong>
      </div>}
    </Show>
  </>;
}

function Compute(props: Meter): JSX.Element {
  const [index, setIndex] = createSignal(0);
  const row = () => configurations[index()];
  const difference = createMemo(() => versusFastest(row()));
  const relative = () => index() === 0
    ? 'Fastest median. Try another setup to see what the extra time buys.'
    : (difference().fixes ? '+' + difference().fixes + ' fixes' : 'Same fix count') + ' at +' + difference().minutes.toFixed(1) + ' min per task vs. the fastest median.';
  function step(d: number) { setIndex((i) => (i + d + configurations.length) % configurations.length); }
  return <>
    <h2 id="study-title">Does faster fix more?</h2>
    <p class="study-brief">I ran the same {benchmarkTasks} coding tasks on one GX10 with seven different setups.</p>
    <div class="bench-select">
      <button type="button" aria-label="Previous setup" onClick={() => step(-1)}>‹</button>
      <select aria-label="Model and server" value={index()} onChange={(e) => setIndex(Number(e.currentTarget.value))}>
        <For each={configurations}>
          {(config, i) => <option value={i()}>{config.name} · {config.engine}</option>}
        </For>
      </select>
      <button type="button" aria-label="Next setup" data-first="" onClick={() => step(1)}>›</button>
    </div>
    <div class="bench" role="status" aria-atomic="true">
      <dl>
        <div><dt>Fixed</dt><dd>{row().fixes}<em> / {benchmarkTasks}</em></dd></div>
        <div><dt>Median</dt><dd>{row().minutes.toFixed(1)}<em> min</em></dd></div>
        <div><dt>GPU total</dt><dd>{row().energy}<em> Wh</em></dd></div>
      </dl>
      <div class="fixes" aria-hidden="true">
        <For each={Array.from({ length: benchmarkTasks }, (_, i) => i)}>{(n) => <i data-lit={n < row().fixes ? 'true' : 'false'} />}</For>
      </div>
      <p>{relative()}</p>
    </div>
    <small>Oct 25, 2026 · Fresh PRs · Mostly one attempt per setup.</small>
    <Show when={props.marks[0]}>{(chip) =>
      <div class="gpu-label" aria-hidden="true" style={{ left: chip().x + 'px', top: chip().y + 'px' }}>
        <i />{row().free} GiB min free
      </div>}
    </Show>
  </>;
}

function Cloud(props: Meter): JSX.Element {
  const [step, setStep] = createSignal(0);
  const [reason, setReason] = createSignal('');
  const count = () => online(step());
  function boot(layer: number) {
    const next = startLayer(step(), layer);
    if (!next) return;
    setReason(next.reason);
    setStep(next.step);
  }
  return <>
    <h2 id="study-title">{stack[step()].title}</h2>
    <p class="study-brief">Bring up seven machines in the right order. Each layer depends on the one before it.</p>
    <div class="study-switch chain" role="group" aria-label="Start a layer">
      <For each={bootLayers}>{(layer, i) =>
        <button type="button" data-first={i() === 0 ? '' : undefined} data-ready={step() === i() ? '' : undefined} aria-pressed={step() > i() ? 'true' : 'false'} aria-disabled={step() > i() ? 'true' : 'false'} onClick={() => boot(i())}>
          {step() > i() ? '✓ ' : ''}{layer.label}
        </button>}
      </For>
    </div>
    <div class="rack" role="status" aria-atomic="true">
      <div><strong>{count()} <em>/ 7 online</em></strong>
        <button type="button" onClick={() => { setStep(0); setReason(''); }}>↻ Restart</button>
      </div>
      <p>{reason() || stack[step()].hint}</p>
    </div>
    <small>Illustration of my provisioning sequence. No live servers.</small>
    <div class="slot-lights" aria-hidden="true">
      <For each={props.marks}>{(point, i) =>
        <i data-lit={i() < count() ? 'true' : 'false'} style={{ left: point.x + 'px', top: point.y + 'px' }} />}
      </For>
    </div>
  </>;
}

function Wheel(props: Meter): JSX.Element {
  const spin = design.spin;
  const [rpm, setRpm] = createSignal(1);
  const [running, setRunning] = createSignal(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { station } = useStation();
  let overlay!: SVGSVGElement;
  createEffect(() => ({ rate: running() ? rpm() : 0, drive: props.drive, change: props.change }), ({ rate, drive, change }) => {
    const restart = !drive.rpm && !!rate;
    drive.rpm = rate;
    if (restart) change();
  });
  createEffect(() => props.drive, (drive) => {
    const sync = () => overlay.toggleAttribute('data-separated', drive.spread > .015);
    sync();
    return station.onFrame(sync);
  });
  const live = createMemo(() => rotation(spin, rpm()));
  const tracks = createMemo(() => spin.rotors.map((row, i) => ({
    id: row.id, points: props.marks.slice(i * intervals, (i + 1) * intervals),
  })));
  const status = () => {
    if (!rpm()) return 'At rest, the floor supplies no artificial gravity.';
    if (rpm() === spin.rpm) return 'Closest to 1 g. The two decks turn in opposite directions.';
    if (rpm() === spin.rpm / 2) return 'Double the spin rate to quadruple the floor acceleration.';
    const difference = (100 * Math.abs(1 - live().floor)).toFixed(1);
    return difference + (live().floor < 1 ? '% below 1 g. Spin a little faster.' : '% above 1 g. Slow the rings down.');
  };
  return <>
    <h2 id="study-title">Can you get close to 1 g?</h2>
    <p class="study-brief">Set the spin of both rings. The floor sits {spin.radius} m from the fixed spine.</p>
    <div class="gravity" role="status" aria-atomic="true">
      <strong>{live().floor.toFixed(3)} <em>g</em></strong>
      <span>{live().speed.toFixed(1)} m/s <i>at the floor</i></span>
    </div>
    <label class="spin-control">Spin <input aria-label="Spin rate" aria-describedby="spin-feedback" type="range" value={rpm()} min="0" max="2.4" step=".05" data-first=""
      aria-valuetext={rpm().toFixed(2) + ' revolutions per minute'} onInput={(e) => setRpm(e.currentTarget.valueAsNumber)} />
      <span>{rpm().toFixed(2)} rpm</span>
    </label>
    <div class="study-switch">
      <button type="button" onClick={() => setRpm(spin.rpm)}>Design speed</button>
      <button type="button" aria-pressed={running() ? 'true' : 'false'} onClick={() => setRunning((v) => !v)}>{running() ? 'Pause spin' : 'Resume spin'}</button>
    </div>
    <small id="spin-feedback" data-goal={rpm() === spin.rpm ? '' : undefined}>{status()}</small>
    <svg ref={(el) => { overlay = el; }} aria-hidden="true" class="rotors" width="100%" height="100%" fill="none">
      <For each={tracks()}>{(rotor) =>
        <Show when={rotor.points.length === intervals}>
          <g class={'ring-' + rotor.id}>
            <path d={'M' + rotor.points.map((p) => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' L') + ' Z'} />
            <OrbitMark points={rotor.points} drive={props.drive} />
          </g>
        </Show>}
      </For>
    </svg>
  </>;
}

function OrbitMark(props: { points: OverlayPoints; drive: WheelDrive }): JSX.Element {
  const { station } = useStation();
  let mark!: SVGCircleElement;
  createEffect(() => ({ drive: props.drive, points: props.points }), ({ drive, points }) => {
    let last = -1;
    const sync = () => {
      if (last === drive.angle || drive.spread > .015) return;
      last = drive.angle;
      const phase = drive.angle * intervals / (2 * Math.PI);
      const i = Math.floor(phase), t = phase - i;
      const a = points[i], b = points[(i + 1) % intervals];
      mark.setAttribute('cx', String(a.x + (b.x - a.x) * t));
      mark.setAttribute('cy', String(a.y + (b.y - a.y) * t));
    };
    sync();
    return station.onFrame(sync);
  });
  return <circle ref={(el) => { mark = el; }} r="5.5" />;
}
