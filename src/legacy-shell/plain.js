// The plain page with its notice when the station cannot start or load, and a failure on the cover with the notice under it and the rest of the page inert.
export function stayPlain(reason, why = 'gl') {
  if (reason && !document.getElementById('loader')?.dataset.failed) console.warn(reason);
  window.stationPlain(why === 'load' ? 'load' : 'gl');
}

export const failureWords = () => document.querySelector('#nogl [data-why="load"]')?.textContent ?? '';

export function showFailure() {
  const loader = document.getElementById('loader'), what = document.getElementById('what');
  if (!loader || !what) return;
  loader.dataset.failed = 'true';
  loader.classList.remove('done');
  what.textContent = failureWords();
}

export function coverFailure() {
  const loader = document.getElementById('loader'), note = document.getElementById('nogl');
  if (!loader || !note) return;
  note.classList.add('cover');
  note.hidden = false;
  const keep = [loader, note];
  const walk = (parent) => {
    for (const el of parent.children) {
      if (keep.includes(el)) continue;
      if (keep.some((k) => el.contains(k))) walk(el);
      else el.toggleAttribute('inert', true);
    }
  };
  walk(document.body);
}
