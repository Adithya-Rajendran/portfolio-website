// Viewport switching, gallery navigation and the comparison slider.
const { profiles, views } = window.gallery;
const by = id => document.getElementById(id);
const choose = by('choose'), rail = by('views'), frame = by('frame'), slider = by('split');
const buttons = [...by('modes').children];
const viewport = profiles.length > 3 ? document.createElement('select') : null;
let visible = [], index = 0, mode = 'new', selection;

function option(title, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = title;
  button.addEventListener('click', run);
  return button;
}

function reveal() {
  const item = visible[index];
  const active = item.before ? mode : 'new';
  const comparing = active === 'split';
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === active));
  by('modes').hidden = !item.before;
  by('before').hidden = active === 'new';
  by('after').hidden = active === 'old';
  by('divider').hidden = slider.hidden = !comparing;
  frame.dataset.mode = active;
  by('open').href = active === 'old' ? item.before : item.file;
  by('status').textContent = comparing ? 'Drag to compare' : selection.width + ' × ' + selection.height;
}

function compare() {
  frame.style.setProperty('--split', slider.value + '%');
  slider.setAttribute('aria-valuetext', slider.value + '% before');
}

function show(position) {
  index = (position + visible.length) % visible.length;
  const item = visible[index];
  choose.value = item.key;
  by('title').textContent = item.group === 'Loading' ? item.title + ' · Loading' : item.title;
  rail.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const marker = rail.querySelector('[data-key="' + item.key + '"]');
  marker.setAttribute('aria-current', 'page');
  marker.scrollIntoView({ block: 'nearest' });
  by('count').textContent = String(index + 1).padStart(2, '0') + ' / ' + visible.length;
  by('after').src = item.file;
  by('after').alt = item.title + ' after';
  if (item.before) {
    by('before').src = item.before;
    by('before').alt = item.title + ' before';
  } else by('before').removeAttribute('src');
  reveal();
  const hash = '#' + item.profile + '/' + item.key;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

function switchTo(profile, key) {
  selection = profile;
  if (viewport) viewport.value = profile.id;
  else for (const button of by('profiles').children) button.setAttribute('aria-pressed', String(button.dataset.id === profile.id));
  frame.style.setProperty('--ratio', profile.width / profile.height);
  const available = views.filter(view => view.profile === profile.id);
  const groups = [...new Set(available.map(view => view.group))];
  rail.replaceChildren();
  choose.replaceChildren();
  visible = [];
  for (const name of groups) {
    const heading = document.createElement('h3');
    heading.textContent = name;
    rail.append(heading);
    const group = document.createElement('optgroup');
    group.label = name;
    choose.append(group);
    for (const item of available.filter(view => view.group === name)) {
      const position = visible.push(item) - 1;
      const button = option(item.title, () => show(position));
      button.dataset.key = item.key;
      rail.append(button);
      group.append(new Option(item.title, item.key));
    }
  }
  show(Math.max(0, visible.findIndex(view => view.key === key)));
}

if (viewport) {
  viewport.setAttribute('aria-label', 'Viewport size');
  for (const { id, title, width, height } of profiles) viewport.append(new Option(title + ' · ' + width + ' × ' + height, id));
  viewport.addEventListener('change', () => switchTo(profiles[viewport.selectedIndex], visible[index].key));
  by('profiles').append(viewport);
} else {
  for (const profile of profiles) {
    const button = option(profile.title, () => switchTo(profile, visible[index].key));
    button.dataset.id = profile.id;
    by('profiles').append(button);
  }
}
for (const button of buttons) button.addEventListener('click', () => {
  mode = button.dataset.mode;
  reveal();
});
choose.addEventListener('change', () => show(choose.selectedIndex));
slider.addEventListener('input', compare);
by('next').addEventListener('click', () => show(index + 1));
by('prev').addEventListener('click', () => show(index - 1));
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.target.matches('input, select')) return;
  if (event.key === 'ArrowLeft') show(index - 1);
  if (event.key === 'ArrowRight') show(index + 1);
});
function resume() {
  const [id, key] = location.hash.slice(1).split('/');
  switchTo(profiles.find(item => item.id === id) ?? profiles[0], key);
}
window.addEventListener('hashchange', resume);
compare();
resume();
