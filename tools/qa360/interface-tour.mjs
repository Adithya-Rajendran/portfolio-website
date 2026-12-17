// Interactive room routes, experiments and reading pages.
import { openDirectory, pressMarker, viewPath } from '../../tests/e2e/helpers/browser.ts';
import { ROOM_PATH } from '../docker/roompath.mjs';

const rooms = [
  ['lobby', 'Atrium', 'Station design'],
  ['projects', 'Projects', 'Detection'],
  ['writing', 'Library', 'All notes'],
  ['about', 'About', 'My story'],
  ['experience', 'Experience', 'Canonical'],
  ['comms', 'Contact', 'Get in touch'],
];

const demos = [
  ['demo', 'Road detection', 'driving-detection-evaluation'],
  ['demo-clock', 'Object memory', 'robot-scene-memory'],
  ['demo-compute', 'Local AI', 'local-coding-agent-benchmarks'],
  ['demo-cloud', 'Homelab', 'homelab'],
  ['demo-wheel', 'Gravity', 'personal-website'],
];

export async function visitPreviews(page, profile, capture) {
  for (const [key, title, target] of rooms) {
    const block = '**/assets/' + key + '/**';
    const gate = Promise.withResolvers();
    const hold = async route => {
      await gate.promise;
      await route.continue().catch(() => {});
    };
    await page.route(block, hold);
    try {
      await page.goto(viewPath(ROOM_PATH[key]), { waitUntil: 'domcontentloaded' });
      const deck = page.locator('#transit');
      await deck.locator('picture[data-ready]').first().waitFor();
      const mark = deck.locator('.arrival-pin .point-name').filter({ hasText: target }).first();
      await mark.waitFor();
      if (key === 'lobby' || key === 'writing') await capture('Loading', 'preview-' + key, title);
      if (key === 'lobby') continue;
      await pressMarker(mark, profile.touch);
      await deck.locator('.arrival-selection').waitFor();
      if (key === 'writing') await deck.locator('.arrival-list a').first().waitFor();
      if (key === 'projects') await deck.locator('.arrival-model.ready').waitFor();
      await capture('Loading', 'preview-' + key + '-inspect', target, 760);
    } finally {
      try { await page.goto('about:blank'); } finally {
        gate.resolve();
        await page.unroute(block, hold);
      }
    }
  }
}

export async function visitInterface(page, profile, capture) {
  const compact = profile.id === 'mini';
  const press = target => profile.touch ? target.tap() : target.click();
  const show = path => page.goto(path, { waitUntil: 'domcontentloaded' });
  const jump = selector => page.locator(selector).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  const group = name => (id, title, delay) => capture(name, id, title, delay);
  const arrival = group('Arrival'), navigation = group('Navigation'), scene = group('Rooms');
  const trial = group('Experiments'), plan = group('Plans'), reading = group('Reading');

  await show('/?view=orbit');
  await page.locator('[data-orbit][data-live]').waitFor();
  await arrival('orbit', 'Orbit', 1200);
  await press(page.locator('#pagenav summary'));
  await navigation('menu', 'Site menu');
  await page.keyboard.press('Escape');
  if (!compact) {
    await show('/?view=read');
    for (const [selector, id, name] of [['#projects', 'work', 'Selected work'], ['#writing', 'dispatch', 'Recent writing'], ['.outro', 'footer', 'Contact links']]) {
      await jump(selector);
      await arrival(id, name);
    }
  }

  await visitPreviews(page, profile, capture);

  for (const [key, title, target] of rooms) {
    if (compact && !['lobby', 'projects', 'writing'].includes(key)) continue;
    await show(viewPath(ROOM_PATH[key]));
    await page.waitForFunction(id => window.__station?.room.get().id === id && window.__station.wideAtRest.get() &&
      document.querySelector('#loader.done'), key);
    await scene(key, title, 980);
    if (key === 'lobby') {
      for (const [panel, id] of [['All rooms', 'rooms'], ['This room', 'explore'], ['Settings', 'settings']]) {
        await openDirectory(page, panel, profile.touch);
        await navigation(id, panel);
      }
      await page.keyboard.press('Escape');
      await page.locator('#directory').waitFor({ state: 'hidden' });
    }
    const marker = page.locator('.picks [data-pin=name] .point-name').filter({ hasText: target }).first();
    if (await marker.isVisible()) await pressMarker(marker, profile.touch);
    else {
      const menu = await openDirectory(page, 'This room', profile.touch);
      await press(menu.locator('[data-object]').filter({ hasText: target }).first());
    }
    await page.waitForFunction(() => window.__station.focused.get() && !window.__station.gliding.get());
    await scene(key + '-inspect', target, 910);
    if (key === 'writing') {
      await press(page.locator('#ways [data-option]').first());
      await page.waitForFunction(() => document.querySelector('.delivery')?.textContent === 'Note delivered');
      await scene('book', 'Book delivery', 900);
      await press(page.locator('#ways [data-option][aria-current]'));
      await page.locator('#ways.list:not(.chosen)').waitFor();
      await scene('reopened', 'Reopened catalogue', 720);
    }
  }

  for (const [key, name, project] of demos) {
    if (compact && !['demo-compute', 'demo-clock'].includes(key)) continue;
    await show(viewPath(ROOM_PATH.projects + '?model=' + project + '&try=1'));
    await page.locator('#experiment[open], #clock-test[open]').waitFor();
    await trial(key, name, 1200);
    if (key === 'demo-clock') {
      await press(page.locator('.see-evidence'));
      await page.locator('.shelf-shot img').evaluate(img => img.decode());
      await trial('evidence', 'Shelf photos');
      await press(page.locator('[data-study=twin]'));
      await page.locator('.twin-shot img').evaluate(img => img.decode());
      await trial('comparison', 'Hidden box');
    }
  }

  await show('/station/');
  await plan('plans', 'Station plans', 950);
  if (!compact) {
    await press(page.locator('[data-inspect]'));
    await page.locator('#inspector[data-ready]').waitFor();
    await plan('inspector', 'Assembly inspector', 900);
    await press(page.locator('#inspector [data-pin=A02]'));
    await plan('assembly', 'Fabrication Bay', 1100);
    await page.keyboard.press('Escape');
    await press(page.locator('.assembly-map [data-jump="202"]'));
    await page.waitForURL('**/#ar-202');
    await plan('guide-drawings', 'Drawing register', 1000);
    await press(page.locator('#preview'));
    await page.locator('#paper').waitFor();
    await plan('paper', 'Floor plan');
    await show(viewPath('/blog/hidden-or-gone/'));
    await page.locator('#reader.open h1').waitFor();
    await reading('reader', 'In-room reader', 900);
    for (const [id, label, path] of [['post', 'Field note', '/blog/hidden-or-gone/'], ['project-post', 'Project report', '/portfolio/robot-scene-memory/']]) {
      await show(viewPath(path, { view: 'read' }));
      await reading(id, label);
    }
  }
  for (const [key, title] of rooms.slice(1)) {
    if (compact && key !== 'writing') continue;
    await show(viewPath(ROOM_PATH[key], { view: 'read' }));
    await reading(key === 'projects' ? 'folio' : 'plain-' + key, title);
  }
}
