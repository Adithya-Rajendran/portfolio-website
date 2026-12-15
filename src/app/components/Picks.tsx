// The projected room buttons, the display lock and the cue over the picks.
import type { JSX } from '@solidjs/web';
import { onSettled } from 'solid-js';
import { Things } from './Things.tsx';
import { useStation } from '../state/station.ts';
import { createMarks, type MarksState } from './marks.ts';
import '../../styles/signals.css';
import '../../styles/picks.css';

export interface PicksMirror {
  state(): MarksState;
}

export const quietMarks = (): MarksState => ({ lock: null, cue: null });

export function Picks(props: { mirror: PicksMirror }): JSX.Element {
  const { station } = useStation();
  onSettled(() => {
    const lock = document.getElementById('lock'), marks = lock ? createMarks(station, lock) : null, mirror = props.mirror;
    if (marks) mirror.state = marks.state;
    return () => { marks?.dispose(); mirror.state = quietMarks; };
  });
  return <Things />;
}
