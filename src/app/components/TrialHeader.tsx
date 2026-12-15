// The common exits from a project experiment to the room and the selected exhibit.
import type { JSX } from '@solidjs/web';
import { useStation } from '../state/station.ts';

export function TrialHeader(props: { title: string; close: () => void }): JSX.Element {
  const { station } = useStation();
  const leave = () => {
    const pick = station.focused.get()?.pick;
    props.close();
    station.focus(null, { travel: false });
    if (pick) requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.picks [data-pick="' + CSS.escape(pick) + '"]')?.focus({ preventScroll: true });
    });
  };
  return <header>
    <button type="button" class="trial-projects" onClick={leave} aria-label="All projects" title="Return to the project room">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M2 2h4.5v4.5H2z M9.5 2H14v4.5H9.5z M2 9.5h4.5V14H2z M9.5 9.5H14V14H9.5z" />
      </svg>
      Projects
    </button>
    <p><span>A02 <i>/</i> </span>{props.title}</p>
    <button type="button" onClick={() => props.close()}>Back to model <b aria-hidden="true">×</b></button>
  </header>;
}
