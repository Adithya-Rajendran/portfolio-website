// Browser checks of the projected catalogue marker, its hit targets and the drone's delivery time.
// @ts-nocheck
import { expect, measured as test } from '../fixtures/site.ts';
import { markerCenter, pressMarker } from '../helpers/browser.ts';
import { camStill, checklist, dstate, inRoom, open, poke, sleep, until } from '../helpers/kit.ts';

const terminal = '.picks [data-pin="name"] [data-kind="terminal"]';
const marker = (p) => p.evaluate((selector) => {
  const THREE = window.__modules?.THREE ?? window.__qaGeometry, l = window.__lobby, q = l.picks.find((x) => x.options), m = q.mesh; l.camera.updateMatrixWorld(true); m.updateWorldMatrix(true, false);
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const { min, max } = m.geometry.boundingBox; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld).project(l.camera), x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const element = document.querySelector(selector);
  const pin = element?.querySelector('.reticle')?.getBoundingClientRect();
  const tag = element?.querySelector('.point-name')?.getBoundingClientRect();
  if (!pin || !tag) return null;
  const meets = (b) => tag.left < b.right && tag.right > b.left && tag.top < b.bottom && tag.bottom > b.top;
  const zones = document.querySelectorAll('#hud .hero > *, #hud > header > *, #hud > footer > *, #hud .instruments, #leave, .picks .point-name');
  const covered = [];
  const range = document.createRange();
  for (const node of zones) {
    if (element.contains(node)) continue;
    let box = node.getBoundingClientRect();
    if (node.matches('p') && box.width) {
      range.selectNodeContents(node);
      box = range.getBoundingClientRect();
    }
    if (box.width && box.height && meets(box)) covered.push(node.className);
  }
  return {
    dx: pin.x + pin.width / 2 - (x0 + x1) / 2,
    dy: pin.y + pin.height / 2 - (y0 + y1) / 2,
    side: tag.top >= pin.bottom ? 'under' : tag.left >= pin.right ? 'right' : tag.right <= pin.left ? 'left' : 'over',
    inside: tag.left >= 0 && tag.top >= 0 && tag.right <= innerWidth && tag.bottom <= innerHeight,
    words: element.querySelector('.point-name').textContent.trim(),
    hit: element.contains(document.elementFromPoint(tag.x + tag.width / 2, tag.y + tag.height / 2)),
    covered,
  };
}, terminal);

const opened = (p) => until(p, () => document.querySelectorAll('#ways.list [data-option]').length > 0 && !window.__lobby.display.state().gliding, null, 90000);

test('the catalogue marker tracks the screen, accepts a press and retrieves the farthest volume @timing', async ({ context, profile, siteData }) => {
  test.setTimeout(900_000);
  const S = checklist(profile.name), { chk, note } = S;
  const { phone, still } = profile, errs = [];
  const p = await open(context, '/blog/?rollat=20', 'writing', errs, { pin: false });
  const label = p.locator(terminal + ' .point-name');
  const showingCatalogue = async () => await opened(p)
    && (await dstate(p)).named === 'Catalogue'
    && await p.evaluate(() => window.__station.focused.get()?.name) === siteData.content.display.catalogue;
  await expect(label).toBeVisible({ timeout: 90_000 });
  const { lock, cue } = await dstate(p);
  chk('C', lock === null && cue === null, 'the named terminal shows no duplicate pointer lock or cue');
  const samples = [await marker(p)];
  for (let i = 0; i < 4; i++) { await sleep(1300); samples.push(await marker(p)); }
  chk('C', samples.every((s) => s && Math.abs(s.dx) <= 2.5 && Math.abs(s.dy) <= 2.5),
    'the marker stays centred on the projected terminal mesh for five samples', samples);
  chk('C', samples.every((s) => s && s.side === samples[0].side && s.words === 'All notes'),
    'the marker keeps its side and label as the camera sways', samples);
  chk('C', samples.every((s) => s?.hit && s.inside && !s.covered.length),
    'the label stays clickable inside the viewport and clear of other text', samples);
  if (!phone) {
    const { x, y } = await markerCenter(label);
    await p.mouse.move(x, y);
    await expect(p.locator('#lock.pinned .lock-name')).toHaveText(String(siteData.content.display.catalogue));
    await expect(p.locator('#lock.pinned .lock-tag')).toBeHidden();
    await expect(label).toHaveCSS('cursor', 'pointer');
    await p.mouse.move(profile.width - 6, profile.height / 2, { steps: 3 });
    chk('C', await until(p, () => !window.__lobby.display.state().lock, null, 30000), 'the pointer lock clears when the pointer leaves');
    await sleep(1000);
    const target = await markerCenter(label);
    await p.mouse.move(target.x, target.y, { steps: 18 });
    await sleep(350);
    expect(await label.evaluate((el, at) => el.contains(document.elementFromPoint(at.x, at.y)), target)).toBe(true);
  }
  await pressMarker(label, phone);
  chk('C', await showingCatalogue(), 'the label opens and names the catalogue');
  await expect(label).toBeHidden();
  await expect(p.locator('#cue')).toBeHidden();

  if (!phone && !still) {
    const far = await p.evaluate(() => window.__lobby.volumes().length - 1), slug = await p.evaluate((i) => window.__lobby.volumes()[i].slug, far);
    const title = `#ways [data-option="${far}"]`;
    const timing = await p.locator(title).evaluateHandle((option, book) => {
      const time = { pressed: null, held: null };
      const now = () => (window.__modules?.kit.uTime ?? window.__qaClock()).value;
      const frame = () => {
        if (window.__lobby.held() === book) time.held = now();
        else requestAnimationFrame(frame);
      };
      option.addEventListener('pointerdown', (event) => {
        if (!event.isTrusted) return;
        time.pressed = now();
        requestAnimationFrame(frame);
      }, { capture: true, once: true });
      return time;
    }, slug);
    chk('D', (await poke(p, title, false)) === true, `the farthest title (${slug}) is pressed`);
    const got = await until(p, (time) => time.held !== null, timing, 150000);
    const { pressed, held } = await timing.jsonValue();
    await timing.dispose();
    const took = held - pressed;
    chk('D', got && pressed !== null && took > 0 && took <= 5.5, `from the press to the book held: ${took.toFixed(2)} station seconds (at most 5.5)`, took);
    note(`the farthest shelf: ${took.toFixed(2)} s of the station's clock`);
  }
  await p.evaluate(() => window.__lobby.setFocus(null));
  await camStill(p);
  await expect(label).toBeVisible({ timeout: 60_000 });
  if (!phone && !still) {
    for (const id of ['lobby', 'writing']) {
      await p.evaluate((to) => window.__lobby.enter(to), id);
      expect(await inRoom(p, id, 240_000)).toBe(true);
    }
    const reticle = p.locator(terminal + ' .reticle');
    await expect(reticle).toBeVisible({ timeout: 90_000 });
    await pressMarker(reticle);
    chk('C', await showingCatalogue(), 'the reticle opens the catalogue again after a room change');
  }
  chk('C', errs.length === 0, 'no page errors, console errors or failed requests', [...new Set(errs)].slice(0, 5));
  S.finish();
});
