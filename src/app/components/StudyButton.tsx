// The shared control for model experiments and the link from each project.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { studyLabels } from '../../content/locations.ts';
import { usePage } from '../state/page.ts';
import '../../styles/clock.css';

export function StudyButton(props: { model: keyof typeof studyLabels; start: () => void }): JSX.Element {
  const page = usePage();
  let launch!: HTMLButtonElement;
  onSettled(() => {
    if (!page.takeStudy?.(props.model)) return;
    const frame = requestAnimationFrame(() => {
      if (launch.isConnected && !document.querySelector('dialog[open]')) {
        launch.focus({ preventScroll: true });
        props.start();
      }
    });
    return () => cancelAnimationFrame(frame);
  });
  return <button ref={(el) => { launch = el; }} class={props.model === 'clock' ? 'try-clock' : 'try-study'}
    type="button" aria-haspopup="dialog" aria-controls={props.model === 'clock' ? 'clock-test' : 'experiment'} onClick={() => props.start()}>
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">
      <path d="M2 7V3h4m8 0h4v4m0 6v4h-4M6 17H2v-4M8 6.5 13.5 10 8 13.5Z" />
    </svg>
    {studyLabels[props.model]}
  </button>;
}
