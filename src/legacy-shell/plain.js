// The plain page with its notice when the station cannot start or load, and the message of a failure on the cover of the station.
export function stayPlain(reason, why = 'gl') {
  const html = document.documentElement, loader = document.getElementById('loader'), note = document.getElementById('nogl');
  if (loader?.dataset.failed) return;
  html.className = '';
  if (loader) loader.dataset.failed = 'true';
  for (const part of note.querySelectorAll('[data-why]')) part.toggleAttribute('hidden', part.getAttribute('data-why') !== why);
  document.querySelector('#page')?.prepend(note);
  note.hidden = false;
  if (reason) console.warn(reason);
}

export function showFailure(message) {
  const loader = document.getElementById('loader'), what = document.getElementById('what');
  if (!loader || !what) return;
  loader.dataset.failed = 'true';
  loader.classList.remove('done');
  what.textContent = message;
}
