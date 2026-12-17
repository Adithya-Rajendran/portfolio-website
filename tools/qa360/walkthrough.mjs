// Real-time hologram walkthrough, browser frames and review stills.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOM_PATH, roomURL } from '../docker/roompath.mjs';
import { streamAbort } from '../docker/reqfail.mjs';
import { rooms } from './paths.mjs';
import { encode, fps, inspectFrame, inspectWalkthrough } from './media.mjs';

export async function walkthrough(browser, origin, out) {
  const width = 1440, height = 810;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const frames = [], steps = [], chapters = [], errors = [];
  let start = 0, last = 0, longest = 0, received = 0;
  const onFrame = ({ data, timestamp }) => {
    const now = timestamp / 1000;
    if (!start) start = last = now;
    if (!Number.isFinite(now) || now < last || now - start > 240) return;
    longest = Math.max(longest, now - last);
    last = now;
    received++;
    const index = Math.round((now - start) * fps);
    while (frames.length < index) frames.push(frames.at(-1));
    frames[index] = data;
  };
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (request) => {
    if (!streamAbort(request)) errors.push(new URL(request.url()).pathname);
  });
  await page.addInitScript(() => localStorage.setItem('arcadia.quality', 'ultra'));
  page.setDefaultTimeout(45_000);
  const pause = (ms) => page.waitForTimeout(ms);
  const mark = async (name, delay, chapter) => {
    if (chapter) chapters.push({ name: chapter, frame: chapters.length ? frames.length : 0 });
    await pause(delay);
    const frame = frames.length - 1;
    assert(frame > (steps.at(-1)?.frame ?? 0), 'No new frames for ' + name);
    const file = 'frames/' + name + '.jpg';
    const sha256 = inspectFrame(frames[frame]);
    writeFileSync(join(out, file), frames[frame]);
    steps.push({ name, frame, file, sha256 });
    console.log(name, frame);
  };
  const activate = async (target) => {
    await target.hover();
    await pause(340);
    await target.click();
  };
  const wide = (key) => page.waitForFunction((room) => {
    const station = window.__station;
    return station?.room.get().id === room && station.wideAtRest.get() &&
      station.debug.ready() === 1 && document.querySelector('#loader.done');
  }, key);
  const directory = page.locator('#directory');
  const visit = async (key) => {
    if (!await directory.isVisible()) await activate(page.locator('.room-toggle'));
    await activate(directory.locator('a[data-room="' + key + '"]'));
    await wide(key);
    await page.waitForFunction(() => window.__station.debug.room.scene.userData.stream.settled());
    await mark(key, 1080, rooms[key].name);
  };
  const inspect = async (label) => {
    await activate(page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: label }).first());
    await page.waitForFunction(() => window.__station.focused.get() && !window.__station.gliding.get());
  };
  try {
    const entrance = new URL(ROOM_PATH.lobby, origin);
    entrance.search = new URLSearchParams({ tier: '0', scale: '1', dpr: '1', uploadkb: '4096' });
    await page.goto(roomURL(entrance));
    await wide('lobby');
    await page.waitForFunction(() => window.__station.debug.room.scene.userData.stream.settled());
    await pause(750);
    await page.screencast.start({ onFrame, size: { width, height }, fps: 2 * fps, quality: 96 });
    await page.screencast.showActions({
      duration: 460, cursor: 'pointer',
      style: { point: 'width: 19px; height: 19px; border: 2px solid #cbf8ff; border-radius: 50%; background: #64eaff40; box-shadow: 0 0 5px #002a40, 0 0 12px #39d8ff' },
    });
    await mark('atrium', 900, rooms.lobby.name);
    await inspect('Station design');
    await mark('station-design', 1350);
    await activate(page.locator('.station-stops a').filter({ hasText: 'Writing' }));
    await wide('writing');
    await page.waitForFunction(() => window.__station.debug.room.scene.userData.stream.settled());
    await mark('library', 1200, rooms.writing.name);
    await inspect('All notes');
    await mark('catalogue', 1040);
    const panel = page.locator('#inspectbar');
    const list = panel.locator('.choices');
    const down = panel.getByRole('button', { name: 'Scroll down' });
    while (await down.isVisible() && await down.isEnabled()) {
      const before = await list.evaluate((el) => el.scrollTop);
      await activate(down);
      await pause(700);
      assert(await list.evaluate((el) => el.scrollTop) > before, 'Catalogue did not scroll');
    }
    const note = list.locator('[data-option]').last();
    const title = await note.evaluate((el) => el.firstChild.textContent.trim());
    await activate(note);
    await mark('delivery', 1350);
    await page.waitForFunction(() => document.querySelector('.delivery')?.textContent === 'Note delivered');
    await mark('book', 1150, 'Book and reader');
    const point = await page.evaluate(() => {
      const { room, camera } = window.__station.debug;
      const book = room.terminal.enterTarget();
      const p = camera.position.clone().set(.12, .026, 0).applyMatrix4(book.matrixWorld).project(camera);
      const x = (1 + p.x) * innerWidth / 2, y = (1 - p.y) * innerHeight / 2;
      if (document.elementFromPoint(x, y)?.id !== 'scene') throw Error('Covered book');
      return { x, y };
    });
    await page.mouse.move(point.x, point.y);
    await pause(400);
    await page.mouse.click(point.x, point.y);
    const headline = page.locator('#reader.open h1');
    await headline.waitFor();
    assert.equal((await headline.textContent()).trim(), title);
    await mark('article', 1550);
    await page.mouse.click(4, height / 2);
    await headline.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => window.__station.focused.get()?.list && !window.__station.gliding.get());
    await activate(panel.locator('#back'));
    await wide('writing');
    await activate(page.locator('.room-toggle'));
    await page.locator('#directory [role="tab"][aria-selected="true"]').filter({ hasText: 'All rooms' }).waitFor();
    await mark('directory', 950, 'Room directory');
    await activate(directory.getByRole('tab', { name: 'This room' }));
    await mark('shortcuts', 900);
    await activate(directory.getByRole('tab', { name: 'Settings' }));
    await mark('settings', 950);
    await page.mouse.click(10, height / 2);
    await directory.waitFor({ state: 'hidden' });
    await mark('return', 700);

    await visit('projects');
    await inspect('Detection');
    await mark('model', 900);
    await activate(page.getByRole('button', { name: 'Flip the result' }));
    const test = page.locator('#experiment[open]');
    await test.waitFor();
    await mark('detector', 1450, 'Detection experiment');
    const multi = test.getByRole('button', { name: 'Multi-label' });
    await activate(multi);
    assert.equal(await multi.getAttribute('aria-pressed'), 'true');
    await mark('result', 1300);
    await activate(test.getByRole('button', { name: 'Project room' }));
    await wide('projects');

    await visit('about');
    await inspect('My story');
    await mark('journal', 1200);
    await visit('experience');
    await inspect('Canonical');
    await mark('map', 1000);
    const name = await panel.locator('#named').textContent();
    await activate(panel.locator('#next'));
    await page.waitForFunction((before) => document.getElementById('named')?.textContent !== before &&
      window.__lobby.turn.settled() && !window.__station.gliding.get(), name);
    await mark('milestone', 1200);
    await visit('comms');
    await inspect('Get in touch');
    await page.locator('.comms-ink .holo-close').waitFor();
    await mark('contact', 2000);
    await page.screencast.stop();
    await page.screencast.hideActions();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
  const file = 'Arcadia-holograms.mp4';
  const movie = join(out, file);
  await encode(movie, frames, chapters);
  const stats = inspectWalkthrough(movie, frames.length, steps);
  return { file, width, height, fps, frames: frames.length, received, longest, chapters, steps, ...stats };
}
