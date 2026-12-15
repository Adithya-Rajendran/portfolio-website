// The region of the inspect bar: the bar, the name of the thing in focus, the controls, and the focus that comes back after a reading.
import { Dynamic, type JSX } from '@solidjs/web';
import { Show, createEffect, createMemo, createSignal, flush, onSettled, type Component } from 'solid-js';
import { exhibit, linkedModel, projectLink } from '../../content/locations.ts';
import type { ExhibitCamera, Focused } from '../../engine/types.ts';
import { readerPort } from '../reader/port.ts';
import { useStation } from '../state/station.ts';
import { StationDirectory, StationFacts } from './StationCard.tsx';
import { RouteCard } from './RouteCard.tsx';
import { finding, headline } from './points.ts';
import '../../styles/bar.css';

export const BACK_TO = ['#ways [aria-current]', '#enter:not([hidden])', '#ways [data-option]', '.hero .cta', '#back'];

export function backTarget(doc: Document): HTMLElement | null {
  for (const sel of BACK_TO) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (el) return el;
  }
  return null;
}

export interface ControlsProps {
  root: () => HTMLElement;
}

type ExperimentModel = ExhibitCamera['key'] | 'clock';

async function experimentFor(model: ExperimentModel): Promise<Component> {
  if (model === 'clock') return (await import('./ClockTest.tsx')).ClockTest;
  const { Trials } = await import('./Trials.tsx');
  return () => <Trials model={model} />;
}

function Experiment(props: { model: ExperimentModel }): JSX.Element {
  const { station } = useStation();
  const [show, setShow] = createSignal<Component>();
  createEffect(() => props.model, (model) => {
    let active = true;
    void experimentFor(model).then(
      (view) => { if (active) setShow(() => view); },
      () => {
        if (!active) return;
        if (model === 'clock') station.observeClock?.(null);
        setShow(() => () => <span role="status">Demo unavailable</span>);
      },
    );
    return () => { active = false; };
  });
  return <Show when={show()}>{(view) => <Dynamic component={view()} />}</Show>;
}

export function Bar(): JSX.Element {
  const { station, state } = useStation();
  const selected = createMemo(() => {
    const now = state.focused();
    if (!now || now.reads) return;
    return state.picks().find((p) => p.id === now.pick);
  });
  const projection = () => state.room().id === 'lobby' && selected()?.surface === 'projection';
  const field = () => state.room().id === 'about' && selected()?.name === 'FIELD BOOK';
  const related = () => selected()?.surface === 'model' ? projectLink(selected()?.path?.split('/')[2]) : undefined;
  const followLink = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (readerPort.follow(event.currentTarget.getAttribute('href')!, event.currentTarget) !== false) event.preventDefault();
  };
  const experiment = () => {
    const model = exhibit(selected()?.path?.split('/')[2]);
    return model === 'clock' && !station.observeClock ? undefined : model;
  };
  const title = () => {
    const item = selected();
    return item ? headline(item) : state.focused()?.name ?? '';
  };
  const [controls, setControls] = createSignal<Component<ControlsProps> | undefined>(undefined);
  let root: HTMLDivElement | undefined;
  onSettled(() => {
    let reading: string | null = null, alive = true;
    const requested = exhibit(linkedModel(location.pathname, location.search));
    if (requested && new URLSearchParams(location.search).get('try') === '1') void experimentFor(requested).catch(() => {});
    import('./InspectBar.tsx').then(
      (m) => { if (alive) setControls(() => m.InspectBar); },
      (e: unknown) => console.error('The inspect bar did not load: ' + (e instanceof Error ? e.message : String(e))),
    );
    const back = () => {
      flush();
      const now = document.activeElement;
      if (now && now !== document.body && !now.closest('#reader')) return;
      backTarget(document)?.focus({ preventScroll: true });
    };
    const seen = (f: Focused | null) => {
      const room = station.room.get().id;
      if (f?.reads) { reading = room; return; }
      const was = reading;
      reading = null;
      if (was !== null && was === room) void Promise.resolve().then(back);
    };
    seen(station.focused.get());
    const stop = station.focused.subscribe(seen);
    return () => { alive = false; stop(); };
  });
  return (
    <>
      <Show when={state.room().id === 'experience' && selected()?.surface === 'projection'}><RouteCard /></Show>
      <Show when={projection()}><StationDirectory /></Show>
      <div id="inspectbar" ref={(el) => { root = el; }} hidden={!state.focused()} class={{ aside: !!state.focused()?.aside }}>
        <Show when={projection()}><StationFacts /></Show>
        <span id="named" aria-live="polite" title={title()}>
          <Show when={title()}>
            <span>{title()}</span>
            <Show when={field()}>
              <a class="field-study" href="/portfolio/?view=3d" onClick={followLink}>Visit Projects →</a>
            </Show>
            <Show when={related()}>{(item) => (
              <a class="project-link" href={item().url} onClick={followLink}>
                <Show when={item().url.startsWith('/blog/')}><span>Field note</span></Show>
                {item().short} →
              </a>
            )}</Show>
            <Show when={finding(selected())}>{(text) => <small>{text()}</small>}</Show>
          </Show>
        </span>
        {controls() ? <Dynamic component={controls()} root={() => root!} /> : null}
      </div>
      <Show when={state.focused()?.rotatable}>
        <div id="angles" role="group" aria-label="Inspect model">
          <Show when={experiment()} keyed>{(model) => <Experiment model={model} />}</Show>
          <button type="button" aria-label="Rotate view left" onClick={() => station.orbit?.(-.38, 0)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M8 4 4 8l4 4M4 8h8a4 4 0 0 1 0 8H9" />
            </svg>
          </button>
          <span>Drag to rotate</span>
          <button type="button" aria-label="Rotate view right" onClick={() => station.orbit?.(.38, 0)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="m12 4 4 4-4 4m4-4H8a4 4 0 0 0 0 8h3" />
            </svg>
          </button>
        </div>
      </Show>
    </>
  );
}
