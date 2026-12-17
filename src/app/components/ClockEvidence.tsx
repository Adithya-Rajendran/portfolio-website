// A replay of the camera pilot, the identical MuJoCo pair and the two shelf tests.
import { navigateItems } from '../../content/navigation.ts';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Match, onSettled, Show, Switch } from 'solid-js';
import { pilotShots, shelfResults } from '../../content/scene-memory.ts';
import { readerPort } from '../reader/port.ts';
import { viewFor } from '../reader/views.ts';
import { useStation } from '../state/station.ts';
import '../../styles/evidence.css';

const tabs = [['photos', 'Real photos'], ['twin', 'Hidden box'], ['retest', 'Retest']] as const;
type Study = typeof tabs[number][0];

export function ClockEvidence(props: { camera: () => void; close: () => void; source: string | null }): JSX.Element {
  const { station } = useStation();
  const [study, setStudy] = createSignal<Study>('photos');
  const [pair, setPair] = createSignal('');
  const [missing, setMissing] = createSignal(false);
  let pane!: HTMLDivElement, first!: HTMLButtonElement;
  onSettled(() => { first.focus({ preventScroll: true }); });
  function choose(next: Study) {
    setStudy(next);
    pane.scrollTop = 0;
    pane.querySelector<HTMLButtonElement>('[data-study="' + next + '"]')?.focus({ preventScroll: true });
    if (next === 'twin' && !pair()) {
      setMissing(false);
      void viewFor(shelfResults.note).then((note) => {
        const photo = note.kind === 'post' && note.body.find((block) => block.kind === 'figure');
        if (photo) setPair(photo.src);
        else setMissing(true);
      }).catch(() => setMissing(true));
    }
  }
  const jump = (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.currentTarget;
    props.close();
    if (readerPort.follow(link.pathname, link) !== false) event.preventDefault();
  };
  return <div class="case-pane" ref={(el) => { pane = el; }}>
    <div class="case-tabs" onKeyDown={navigateItems} role="group" aria-label="Compare the evidence">
      <button type="button" onClick={() => props.camera()}>← 3D<span> view</span></button>
      <For each={tabs}>{([key, label]) =>
        <button type="button" ref={(el) => { if (key === 'photos') first = el; }}
          data-study={key} aria-pressed={study() === key ? 'true' : 'false'} onClick={() => choose(key)}>{label}</button>
      }</For>
    </div>
    <div class="case-content">
      <div class="case-layout" data-active={study()}>
        <Switch>
          <Match when={study() === 'photos'}><Photos source={props.source} /></Match>
          <Match when={study() === 'twin'}><Twin source={pair()} missing={missing()} /></Match>
          <Match when={study() === 'retest'}><Retest /></Match>
        </Switch>
        <div class="case-links">
          <Show when={study() !== 'retest'} fallback={<a class="project-link" href={shelfResults.note} onClick={jump}>Read the field note →</a>}>
            <button class="next-case" type="button" onClick={() => choose(study() === 'photos' ? 'twin' : 'retest')}>
              {study() === 'photos' ? 'Try the hidden box' : 'Test the decision rule'} <span aria-hidden="true">→</span>
            </button>
          </Show>
          <button type="button" onClick={() => { props.close(); station.read(); }}>Read project</button>
        </div>
      </div>
    </div>
  </div>;
}

function Photos(props: { source: string | null }): JSX.Element {
  const [index, setIndex] = createSignal(0);
  const [after, setAfter] = createSignal(false);
  const [missing, setMissing] = createSignal(false);
  const shot = () => pilotShots[index()];
  const questions = ['What did the detector miss?', 'Is the cup still there?', 'What hid the mug?', 'Did the clock move?'] as const;
  return <>
    <div class="case-heading">
      <span>Fixed Pi camera · 1 reference + 12 test photos</span>
      <h2 id="case-title">{questions[index()]}</h2>
    </div>
    <div class="case-media">
      <div class="shelf-shot" data-frame={index()}>
        <Show when={props.source && !missing()} fallback={<p>{missing() || props.source === null ? 'Photo unavailable. The observations are below.' : 'Loading the shelf photo…'}</p>}>
          <img alt={shot().label + '. ' + shot().description} src={props.source || undefined} onError={() => setMissing(true)} />
          <i aria-hidden="true" />
          <span>{shot().target}</span>
        </Show>
      </div>
      <div class="case-choices" onKeyDown={navigateItems} role="group" aria-label="Shelf photo">
        <For each={pilotShots}>{(item, i) =>
          <button type="button" data-case={i()} aria-pressed={i() === index() ? 'true' : 'false'} onClick={() => { setIndex(i()); setAfter(false); }}>
            {item.label}
          </button>
        }</For>
      </div>
    </div>
    <div class="case-copy">
      <div role="status" class="decision-data">
        <span>{index() === 0 ? after() ? 'Reference comparison' : 'Detector alone' : after() ? 'Revised verifier' : 'First verifier'}</span>
        <h3>{after() ? shot().revised : shot().first}</h3>
        <p>{after() ? shot().change : shot().description}</p>
      </div>
      <button type="button" class="revise-decision" aria-pressed={after() ? 'true' : 'false'} onClick={() => setAfter(!after())}>
        {index() === 0 ? after() ? 'Use the detector alone' : 'Compare with the reference' : after() ? 'Show the first result' : 'Apply my changes'}
      </button>
      <p class="case-note">I fixed three errors, from 45/48 to 48/48. I tested my changes on the same photos I used to make them.</p>
    </div>
  </>;
}

function Twin(props: { source: string; missing: boolean }): JSX.Element {
  const [removed, setRemoved] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const [reference, setReference] = createSignal(true);
  const missing = () => failed() || props.missing;
  const frame = () => reference() ? 'reference' : removed() ? 'removed' : 'hidden';
  return <>
    <div class="case-heading">
      <span>MuJoCo simulation · Shelf PAM01 · View P5</span>
      <h2 id="case-title">Would you erase the box?</h2>
    </div>
    <div class="case-media">
      <div class="shelf-shot twin-shot" data-frame={frame()}>
        <Show when={props.source && !missing()} fallback={<p>{missing() ? 'Image unavailable. The recorded answers are below.' : 'Loading the simulated shelf…'}</p>}>
          <img src={props.source} alt={reference() ? 'A yellow outline marks a gelatin box on the shelf.' : 'A gray panel blocks the spot where the box was.'}
            onError={() => setFailed(true)} />
          <span>{reference() ? 'Before' : removed() ? 'Box removed' : 'Box behind panel'}</span>
        </Show>
      </div>
      <div class="case-choices" onKeyDown={navigateItems} role="group" aria-label="Simulated shelf">
        <button type="button" data-scene="reference" aria-pressed={reference() ? 'true' : 'false'} onClick={() => setReference(true)}>Before</button>
        <button type="button" data-scene="hidden" aria-pressed={frame() === 'hidden' ? 'true' : 'false'} onClick={() => { setReference(false); setRemoved(false); }}>Box hidden</button>
        <button type="button" data-scene="removed" aria-pressed={frame() === 'removed' ? 'true' : 'false'} onClick={() => { setReference(false); setRemoved(true); }}>Box removed</button>
      </div>
    </div>
    <div class="case-copy">
      <div class="decision-data" role="status">
        <span>{reference() ? 'Reference image' : 'Qwen3.5-9B answered “removed”'}</span>
        <h3>{reference() ? 'Box visible' : removed() ? 'Correct removal' : 'False deletion'}</h3>
        <p>{reference() ? 'Find the box inside the yellow outline. Try hiding it behind the panel. Then remove it. What changes in the image?'
          : removed() ? 'The box is gone. Every pixel still matches the view with the box behind the panel. Both geometry methods answered “unknown.”'
          : 'The box is still there. Remove it and watch the image. The panel hides every clue. Both geometry methods answered “unknown.”'}</p>
      </div>
      <p class="case-note">I found 88 identical pairs like this in MuJoCo. I found none in Isaac Sim.</p>
      <p class="case-credit">YCB models by Calli and colleagues · CC BY 4.0 · Crops of my simulation</p>
    </div>
  </>;
}

function Retest(): JSX.Element {
  const [checked, setChecked] = createSignal(false);
  const [repeat, setRepeat] = createSignal(false);
  const test = () => repeat() ? shelfResults.retests.replication : shelfResults.retests.primary;
  const result = () => checked() ? test().checked : test().still;
  return <>
    <div class="case-heading">
      <span>Recorded test · 8 simulated shelf layouts</span>
      <h2 id="case-title">What did the extra check cost?</h2>
    </div>
    <div class="case-media">
      <div class="case-choices" onKeyDown={navigateItems} role="group" aria-label="Camera views">
        <button type="button" aria-pressed={!repeat() ? 'true' : 'false'} onClick={() => setRepeat(false)}>First set · 192</button>
        <button type="button" data-replication="" aria-pressed={repeat() ? 'true' : 'false'} onClick={() => setRepeat(true)}>Repeat · 128</button>
      </div>
      <div class="case-counts" role="status">
        <div><span>False deletions</span><strong>{result().falseDeletions} <small>/ {test().kept} kept</small></strong>
          <i style={{ '--ratio': result().falseDeletions / test().kept }} />
        </div>
        <div><span>Real removals found</span><strong>{result().found} <small>/ {test().removed} removed</small></strong>
          <i style={{ '--ratio': result().found / test().removed }} />
        </div>
      </div>
    </div>
    <div class="case-copy">
      <p>I tried a rule for the STILL model. If the two views fail the alignment check, keep the object in memory.</p>
      <button type="button" data-filter="" aria-pressed={checked() ? 'true' : 'false'} onClick={() => setChecked(!checked())}>Check alignment <span>{checked() ? 'On' : 'Off'}</span></button>
      <p class="case-answer" role="status">{checked()
        ? 'The rule prevented ' + (test().still.falseDeletions - result().falseDeletions) + ' false deletions but missed ' + (test().still.found - result().found) + ' more real removals.'
        : 'STILL missed ' + (test().removed - result().found) + ' removals. Try the check to see which errors it prevented.'}</p>
      <p class="case-note">A simpler method, homography, found {test().homography.found} removals and made {test().homography.falseDeletions} false {test().homography.falseDeletions === 1 ? 'deletion' : 'deletions'}.</p>
    </div>
  </>;
}
