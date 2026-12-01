// The visitor's display in the legacy shell: the caption of the bar, and the state that the tests read with the marks of the page layer.
export function createDisplay({ station }) {
  const $ = (s) => document.querySelector(s), named = $('#named');
  return {
    focused(pick) {
      named.textContent = named.title = pick?.name ?? '';
    },
    state: (marks) => ({ lock: marks?.lock ?? null, named: named.textContent, hint: $('#hud .hint .how')?.textContent ?? '', gliding: station.gliding.get(), cue: marks?.cue ?? null }),
  };
}
