// First rendered frame and idle start of the router and the room agent.
import type { Station } from '../../engine/types.ts';

export function startRoom(station: Pick<Station, 'onFrame' | 'view' | 'start'>, later: () => void) {
  const idle = () => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(later, { timeout: 1500 });
    else setTimeout(later, 200);
  };
  const first = station.onFrame(() => {
    first();
    if (station.view.get() === 'wide') return idle();
    const timeout = setTimeout(ready, 4000);
    const stop = station.view.subscribe((v) => { if (v === 'wide') ready(); });
    function ready() {
      clearTimeout(timeout);
      stop();
      idle();
    }
  });
  station.start();
}
