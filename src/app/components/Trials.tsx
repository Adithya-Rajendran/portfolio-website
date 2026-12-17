// Project experiments, the instrument camera controls and the model annotations.
import { navigateItems } from '../../content/navigation.ts';
import { Dynamic, type JSX } from '@solidjs/web';
import { closeOnBackdrop, openDialog } from '../../tap.ts';
import { createEffect, createMemo, createSignal, flush, For, onCleanup, Show } from 'solid-js';
import type { ExhibitCamera, OverlayPoints, WheelDrive } from '../../engine/types.ts';
import { displays, intervals } from '../../engine/room/displays.ts';
import { benchmarkTasks, bestRun, bootLayers, commissioning, configurations, detector, differenceAP, online, priorities, stack, startLayer, versusFastest } from '../../content/experiments.ts';
import { rotation } from '../../station/figures.ts';
import design from '../../../station/design.json';
import { readerPort } from '../reader/port.ts';
import { projectLink } from '../../content/locations.ts';
import { Hologram } from './Hologram.tsx';
import { TrialHeader } from './TrialHeader.tsx';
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
  const related = () => {
    if (props.model === 'wheel') {
      if (fold()) return { label: 'Power · AR-303 ↗', url: '/station/#ar-303' };
      if (split()) return { label: 'Rings · AR-102 ↗', url: '/station/#ar-102' };
      return { label: 'Gravity · AR-301 ↗', url: '/station/#ar-301' };
    }
    if (props.model === 'cloud') return { label: 'Why boot failed', url: commissioning.note };
    if (props.model === 'compute') {
      const note = projectLink('local-coding-agent-benchmarks')!;
      return { label: note.short, url: note.url };
    }
  };
  function follow(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.currentTarget;
    if (link.pathname === '/station/') return;
    finish();
    if (readerPort.follow(link.pathname + link.hash, link) !== false) event.preventDefault();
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
  function start(opener: HTMLButtonElement) {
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
    openDialog(panel, opener);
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
  function connect(el: HTMLDialogElement) {
    panel = el;
    closeOnBackdrop(el, '.instrument-body, .instrument-window');
  }
  onCleanup(finish);
  return <>
    <StudyButton model={props.model} start={start} />
    <dialog id="experiment" ref={connect} aria-labelledby="study-title" data-model={props.model}
      onClose={() => { if (!panel.open) finish(); }} onCancel={(e) => { e.preventDefault(); finish(); }}>
      <TrialHeader title={instrument().title} close={finish} />
      <div class="instrument-body">
        <div class="instrument-window">
          <div class="instrument-view" aria-hidden="true" ref={(el) => { windowArea = el; }} />
          <Show when={props.model === 'wheel'}>
            <div class="assembly-tools" onKeyDown={navigateItems} role="group" aria-label="Arcadia model">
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
        <section class="hologram instrument">
          <Hologram edge="frame" />
          <Show when={opened()}>
            <Dynamic component={instrument().view} marks={marks()} drive={drive} change={fit} />
          </Show>
          <footer>
            <button class="read-study" type="button" onClick={() => { finish(); station.read(); }}>Read project <span aria-hidden="true">→</span></button>
            <Show when={related()}>{(item) => <a href={item().url} class="project-link" onClick={follow}>{item().label}</a>}</Show>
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
    <p class="study-brief">Change the labels per box. The YOLO26m weights and {detector.protocol.frames.toLocaleString('en-US')} KITTI frames stay fixed.</p>
    <div class="study-switch" onKeyDown={navigateItems} role="group" aria-label="Non-maximum suppression">
      <button type="button" aria-pressed={!multi() ? 'true' : 'false'} onClick={() => setMulti(false)}>Single label</button>
      <button type="button" aria-pressed={multi() ? 'true' : 'false'} data-first="" onClick={() => setMulti(true)}>Multi-label</button>
    </div>
    <div class="detector-meter" role="status" aria-atomic="true" data-win={multi() ? 'true' : 'false'}>
      <div><span>With NMS</span><strong>{score().toFixed(2)} <em>AP</em></strong></div>
      <div><span>NMS-free</span><strong>{detector.reference.toFixed(2)} <em>AP</em></strong></div>
      <p><b>{multi() ? 'Multi-label NMS' : 'The NMS-free head'}</b> leads.<span class="difference"> NMS minus NMS-free is {difference()} AP.</span></p>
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
  const [goal, setGoal] = createSignal('');
  function select(index: number, metric = '') { setIndex(index); setGoal(metric); }
  const row = () => configurations[index()];
  const difference = createMemo(() => versusFastest(row()));
  const relative = () => goal() === 'fixes'
    ? 'Flash-Next and Laguna fixed 13 each. Flash-Next had the lower median, 8.7 vs. 12.1 minutes.'
    : goal() === 'free' ? 'The most spare memory, but only 8 fixes. This run also used the most GPU energy.'
    : index() === 0
    ? 'Fastest median. Try another setup to see what the extra time buys.'
    : (difference().fixes ? '+' + difference().fixes + ' fixes' : 'Same fix count') + ' at +' + difference().minutes.toFixed(1) + ' min per task vs. the fastest median.';
  function step(d: number) { select((index() + d + configurations.length) % configurations.length); }
  return <>
    <h2 id="study-title">Does faster fix more?</h2>
    <p class="study-brief">Rank seven setups on {benchmarkTasks} coding tasks on one GX10.</p>
    <div class="study-switch priorities" onKeyDown={navigateItems} role="group" aria-label="Best setup by priority">
      <For each={priorities}>{(item) =>
        <button type="button" title={item.title} data-priority={item.key} aria-pressed={goal() === item.key ? 'true' : 'false'}
          onClick={() => select(configurations.indexOf(bestRun(item.key)), item.key)}>{item.label}</button>
      }</For>
    </div>
    <div class="bench-select">
      <button type="button" aria-label="Previous setup" onClick={() => step(-1)}>‹</button>
      <div class="bench-run">
        <select aria-label="Model and server" value={index()} onChange={(e) => select(Number(e.currentTarget.value))}>
          <For each={configurations}>
            {(config, i) => <option value={i()}>{config.name} · {config.engine}</option>}
          </For>
        </select>
        <span aria-hidden="true">{row().name}<em>{row().engine}</em></span>
      </div>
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
  const [rebuild, setRebuild] = createSignal<'idle' | 'blocked' | 'controller' | 'port'>('idle');
  const blocked = () => rebuild() === 'blocked' || rebuild() === 'controller';
  const count = () => blocked() ? 6 : online(step());
  let rack!: HTMLDivElement;
  function nextControl() {
    flush();
    rack.parentElement?.querySelector<HTMLButtonElement>('.fault button, .chain [data-ready], .rebuild')?.focus();
  }
  function rebuildLab(state: 'blocked' | 'port') {
    setRebuild(state);
    nextControl();
  }
  const hint = () => {
    const state = rebuild();
    if (state === 'idle') return reason() || stack[step()].hint;
    return state === 'blocked' ? commissioning.symptom : commissioning[state];
  };
  function restart() {
    setStep(0);
    setReason('');
    setRebuild('idle');
    nextControl();
  }
  function boot(layer: number) {
    const next = startLayer(step(), layer);
    if (!next) return;
    setReason(next.reason);
    if (next.step === step()) return;
    setStep(next.step);
    nextControl();
  }
  return <>
    <h2 id="study-title">{blocked() ? 'One machine won’t boot' : stack[step()].title}</h2>
    <p class="study-brief">{blocked() ? 'Two cloud nodes came back after a reinstall. The third stalled. The Pis and Dell stayed online.' : 'Bring seven machines online, one layer at a time.'}</p>
    <Show when={!blocked()} fallback={
      <div class="study-switch fault" onKeyDown={navigateItems} role="group" aria-label="Trace the boot failure">
        <button type="button" aria-pressed={rebuild() === 'controller' ? 'true' : 'false'} onClick={() => setRebuild('controller')}>Juju controller</button>
        <button type="button" onClick={() => rebuildLab('port')}>Switch port</button>
      </div>
    }>
    <div class="study-switch chain" onKeyDown={navigateItems} role="group" aria-label="Start a layer">
      <For each={bootLayers}>{(layer, i) =>
        <button type="button" data-first={i() === 0 ? '' : undefined} data-ready={step() === i() ? '' : undefined} aria-pressed={step() > i() ? 'true' : 'false'} aria-disabled={step() > i() ? 'true' : 'false'} onClick={() => boot(i())}>
          {step() > i() ? '✓ ' : ''}{layer.label}
        </button>}
      </For>
    </div>
    </Show>
    <div class="rack" ref={(el) => { rack = el; }}>
      <div><strong aria-live="polite" aria-atomic="true">{count()} <em>/ 7 online</em></strong>
        <Show when={step() === bootLayers.length && !blocked()}>
          <button class="rebuild" type="button" onClick={() => rebuildLab('blocked')}>Rebuild cloud</button>
        </Show>
        <button type="button" onClick={restart}>↻ Restart</button>
      </div>
      <p role="status">{hint()}</p>
    </div>
    <small>Simulation of my lab. No live servers.</small>
    <div class="slot-lights" aria-hidden="true">
      <For each={props.marks}>{(point, i) =>
        <i data-stuck={blocked() && i() === 6 ? '' : undefined} data-lit={i() < count() ? 'true' : 'false'} style={{ left: point.x + 'px', top: point.y + 'px' }} />}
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
    <div class="study-switch" onKeyDown={navigateItems}>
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
