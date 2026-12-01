// The visitor's display in the legacy shell: the state that the tests read with the marks, the hint and the bar of the page layer.
export function createDisplay({ station }) {
  const $ = (s) => document.querySelector(s);
  return {
    state: (marks) => ({ lock: marks?.lock ?? null, named: $('#named')?.textContent ?? '', hint: $('#hud .hint .how')?.textContent ?? '', gliding: station.gliding.get(), cue: marks?.cue ?? null }),
  };
}
