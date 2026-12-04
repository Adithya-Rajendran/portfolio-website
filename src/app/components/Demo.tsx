// The demo of the page layer: the camera view of the Station in a segmented control.
import type { JSX } from '@solidjs/web';
import type { ViewName } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import '../../styles/demo.css';

const VIEWS: { value: ViewName; label: string }[] = [
  { value: 'wide', label: 'WIDE' },
  { value: 'close', label: 'CLOSE' },
];

export function Demo(): JSX.Element {
  const { station, state } = useStation();
  return (
    <section class="uidemo" aria-label="Page layer demo">
      <SegmentedControl label="Camera view" value={state.view()} choices={VIEWS} onChange={(view) => station.setView(view)} />
    </section>
  );
}
