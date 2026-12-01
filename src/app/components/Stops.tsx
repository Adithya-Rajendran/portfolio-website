// The stops of a door with several: a menu of the stops, each a way to its room.
import type { JSX } from '@solidjs/web';
import type { Way } from '../../engine/types.ts';
import { useStation } from '../state/station.ts';
import { Menu } from '../ui/Menu.tsx';

export interface StopsProps {
  label: string;
  ways: Way[];
  onShown: () => void;
}

export function Stops(props: StopsProps): JSX.Element {
  const { station } = useStation();
  return (
    <Menu
      label={`${props.label}  ▾`}
      entries={props.ways.map((way) => ({ value: way.to, label: way.to ? `${way.label}  →` : `${way.label}  ·  NOT YET OPEN`, disabled: !way.to }))}
      onAction={(to) => { if (to) station.travel(to); }}
      onShown={() => props.onShown()}
    />
  );
}
