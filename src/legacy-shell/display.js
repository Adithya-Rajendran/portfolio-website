// The visitor's display in the legacy shell: the caption of the bar and the hint, and the state that the tests read with the marks of the page layer.
export function createDisplay({ station, words }) {
  const $ = (s) => document.querySelector(s), named = $('#named');
  let kind = matchMedia('(hover: none)').matches ? 'touch' : 'pointer', inspected = false, own = null;
  const done = new Set();

  const hint = () => (own && !done.has(own.until) ? own[kind] ?? '' : inspected ? '' : words.hint[kind] ?? '');
  function paintHint() {
    const el = $('#hud > footer .hint'); if (!el) return;
    const t = hint(); el.querySelector('.how').textContent = t; el.classList.toggle('gone', !t);
  }
  return {
    paintHint,
    pointing(type) {
      const k = type === 'touch' ? 'touch' : type ? 'pointer' : kind;
      if (k !== kind) { kind = k; paintHint(); }
    },
    room(hint) { own = hint ?? null; },
    did(what) { if (!done.has(what)) { done.add(what); paintHint(); } },
    focused(pick) {
      named.textContent = named.title = pick?.name ?? '';
      if (pick && !inspected) { inspected = true; paintHint(); }
    },
    state: (marks) => ({ lock: marks?.lock ?? null, named: named.textContent, hint: hint(), gliding: station.gliding.get(), cue: marks?.cue ?? null }),
  };
}
