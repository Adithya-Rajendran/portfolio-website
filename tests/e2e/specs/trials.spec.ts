// Browser checks for project experiments, their direct links and the reports reached from the numbered tour.
import type { Locator } from '@playwright/test';
import { exhibits } from '../../../src/content/locations.ts';
import { roomVersion } from '../../../src/flight/pictures.ts';
import { graphicsFallback, labelContrast, openDirectory, expectClearTargets, pressMarker, swipe, viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const long = { timeout: 120_000 };
test.use({ actionTimeout: process.env.SOFT === '1' ? 120_000 : 45_000 });

test('project results lead into the field note, back to the model and on to station plans', async ({ page, profile }) => {
  test.setTimeout(300_000);
  const errors = attachErrorCollector(page);
  const note = '/blog/dgx-spark-unified-memory-oom-hardening/';
  const link = page.locator('#named .project-link');
  const labels = page.locator('.picks [data-pin="name"] .point-name');
  await page.goto('/portfolio/');
  await expect(labels.filter({ hasText: 'Detection' }).locator('small')).toHaveText('+1.60 KITTI AP', long);
  await expect(labels.filter({ hasText: 'Object memory' }).locator('small')).toHaveText('12-photo pilot');
  await pressMarker(labels.filter({ hasText: 'Local AI' }), profile.phone);
  await expect(link).toHaveAttribute('href', note, long);
  await expect(link).toContainText('Field note');
  await expect(link).toContainText('Why SSH froze');
  await page.waitForFunction(() => window.__station?.gliding.get() === false, undefined, long);
  if (profile.phone) await link.tap(); else await link.click();
  await expect(page.locator('#reader.open h1')).toContainText('GX10', long);
  await expect(page).toHaveURL(note);
  await expect(page.locator('#loader.done')).toBeAttached(long);
  await expect(page.locator('#reader')).not.toHaveAttribute('data-opening', '');
  await page.goBack();
  await expect(link).toHaveAttribute('href', note, long);
  await expect(link).toBeFocused(long);
  await page.locator('#back').click();
  await pressMarker(labels.filter({ hasText: 'Arcadia' }), profile.phone);
  const plans = page.locator('#inspectbar a[href="/station/"]');
  await expect(plans).toHaveCount(1, long);
  await plans.click();
  await expect(page).toHaveURL('/station/');
  await expect(page.locator('h1')).toHaveText(/Arcadia\s*Station/);
  await page.waitForLoadState('load');
  await expect.poll(() => page.locator('.brand img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await page.goto('/portfolio/?view=read');
  await expect(page.locator('.project-resources a')).toHaveCount(2);
  await expect(page.locator('.project-resources a').first()).toHaveAttribute('href', note);
  await expect(page.locator('.project-resources a').last()).toHaveAttribute('href', '/station/');
  expect(errors).toEqual([]);
});

for (const slug of ['driving-detection-evaluation', 'robot-scene-memory']) {
  test('the room directory opens ' + slug + ' and graphics fallback preserves the figure before the first heading', async ({ page, profile }) => {
    const path = '/portfolio/' + slug + '/';
    await page.goto('/portfolio/');
    const menu = await openDirectory(page, 'This room', profile.phone);
    const shortcuts = menu.locator('.study-links');
    const detection = shortcuts.getByRole('link', { name: 'Read detector study' });
    const pilot = shortcuts.getByRole('link', { name: 'Read robot pilot' });
    await expect(detection).toBeVisible(long);
    await expect(pilot).toHaveAttribute('href', '/portfolio/robot-scene-memory/');
    await expectClearTargets(shortcuts.getByRole('link'));
    const study = slug === 'robot-scene-memory' ? pilot : detection;
    if (profile.phone) await study.tap(); else await study.click();
    const figure = page.locator('#reader.open #project-figure');
    await expect(figure).toBeVisible(long);
    await expect(page).toHaveURL(path);
    await figure.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(figure).toBeInViewport();
    await expect(page.locator('#reader .reader-rail a[aria-current]')).toHaveCount(0);
    const missing = async (container: Locator) => {
      await expect(container.locator('details[open] summary')).toHaveText('Clock gone');
      await expect(container.locator('details[open] p')).toBeVisible();
      await expect(container.locator('.shelf-window i')).toBeVisible();
      const frame = await container.locator('.shelf-window img').evaluate((img) => {
        const style = getComputedStyle(img);
        return ['--pan-x', '--pan-y'].map((prop) => style.getPropertyValue(prop).trim());
      });
      expect(frame).toEqual(['50%', '50%']);
    };
    if (study === pilot) {
      const choice = figure.locator('summary', { hasText: 'Clock gone' });
      if (profile.phone) await choice.tap(); else await choice.press('Enter');
      await missing(figure);
    }
    await graphicsFallback(page);
    await expect(page).toHaveURL(path + '?view=read#project-figure');
    if (study === pilot) await missing(page.locator('#page #project-figure'));
    await expect(page.locator('#page #project-figure')).toBeInViewport();
    await page.reload();
    await expect(page.locator('#page #project-figure')).toBeInViewport();
  });
}

type Study = { panel: Locator; activate: (control: Locator) => Promise<void>; phone: boolean; still: boolean };

for (const [slug, action, dialog] of [
  ['robot-scene-memory', 'Find the clock', '#clock-test'],
  ['driving-detection-evaluation', 'Flip the result', '#experiment'],
  ['local-coding-agent-benchmarks', 'Compare runs', '#experiment'],
  ['homelab', 'Boot the lab', '#experiment'],
  ['personal-website', 'Test gravity', '#experiment'],
] as const) {
  test('the project page opens ' + action + ' directly and returns to its model', async ({ page, profile, siteData }) => {
    test.setTimeout(240_000);
    const project = siteData.projects.find((q) => q.slug === slug)!;
    const errors = attachErrorCollector(page);
    const url = '/portfolio/?view=3d&model=' + slug;
    const address = viewPath(project.url, { view: 'read' });
    await page.goto(address);
    const launch = page.locator('.story-entry').getByRole('link', { name: new RegExp(action) });
    await expect(launch).toHaveAttribute('href', url + '&try=1');
    await expect(launch).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#page h1')).toHaveText(project.title);
    await expect(page.locator('#page h1')).toBeInViewport({ ratio: 1 });
    await expect(launch.locator('.study-image')).toHaveCSS('background-image', /\/arrival\/\w+-640\.(avif|webp)/);
    const model = exhibits[slug];
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource')
      .map(r => new URL(r.name))
      .filter(r => /\/arrival\/\w+-640\.(avif|webp)$/.test(r.pathname))
      .map(r => [r.pathname.split('.')[0], r.search]))).toEqual([['/arrival/' + model + '-640', roomVersion(model)]]);
    const previews: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/arrival/' + model + '-view-')) previews.push(path);
    });
    if (profile.phone) await launch.tap(); else await launch.press('Enter');
    const panel = page.locator(dialog);
    await expect(panel).toBeVisible(long);
    await expect(page).toHaveURL(url);
    expect(previews).toHaveLength(1);
    await expect(page.locator('#named > span')).toHaveText(project.title);
    await expect(panel.locator(':focus')).toHaveCount(1);
    if (profile.phone) await panel.getByRole('button', { name: 'Back to model' }).tap(); else await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    const launcher = page.getByRole('button', { name: action, exact: true });
    await expect(launcher).toBeFocused();
    await expect(page.locator('#reader')).toBeHidden();
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource')
      .some((r) => /\/app\/Router-[\w-]+\.js$/.test(new URL(r.name).pathname))), long).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL(address);
    await expect(page.locator('#page h1')).toHaveText(project.title);
    expect(errors).toEqual([]);
  });
}

async function annotations(panel: Locator, selector: string, count: number) {
  const marks = panel.locator(selector);
  await expect(marks).toHaveCount(count, long);
  await expect.poll(() => marks.evaluateAll((nodes) => {
    const view = document.querySelector('#experiment .instrument-view')!.getBoundingClientRect();
    return nodes.filter((node) => {
      const r = node.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        x >= view.left && x <= view.right && y >= view.top && y <= view.bottom;
    }).length;
  }), { message: 'every projected mark is visible over the model and clear of the controls', timeout: 30_000 }).toBe(count);
}

async function visibleTracks(panel: Locator) {
  const image = await panel.page().screenshot({ scale: 'css' });
  const counts = await panel.locator('.rotors path').evaluateAll(async (nodes, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const frame = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(frame.width, frame.height).getContext('2d')!;
    ctx.drawImage(frame, 0, 0);
    const pixels = ctx.getImageData(0, 0, frame.width, frame.height).data;
    return nodes.map((node) => {
      const path = node as SVGPathElement;
      const color = getComputedStyle(path).stroke.match(/\d+/g)!.slice(0, 3).map(Number);
      const length = path.getTotalLength(), projection = path.getScreenCTM()!;
      let hits = 0;
      for (let i = 0; i < 24; i++) {
        const point = path.getPointAtLength(i * length / 24).matrixTransform(projection);
        const offset = 4 * (Math.floor(point.y) * frame.width + Math.floor(point.x));
        if (color.every((value, j) => Math.abs(pixels[offset + j] - value) < 48)) hits++;
      }
      return hits;
    });
  }, image.toString('base64'));
  expect(counts).toHaveLength(2);
  for (const count of counts) expect(count, 'the screenshot shows the colored track around each rotor').toBeGreaterThan(12);
  return image;
}

async function rover({ panel, activate, phone }: Study) {
  const single = panel.getByRole('button', { name: 'Single label' });
  const multi = panel.getByRole('button', { name: 'Multi-label' });
  const scores = panel.getByRole('status').locator('strong');
  const lead = panel.locator('.rover-target strong');
  await expect(multi).toBeFocused();
  if (!phone) {
    await multi.press('ArrowLeft');
    await expect(single).toBeFocused();
    await single.press('ArrowRight');
    await expect(multi).toBeFocused();
  }
  await expect(single).toHaveAttribute('aria-pressed', 'true');
  await expect(scores).toHaveText(['26.20 AP', '26.90 AP']);
  await annotations(panel, '.rover-target, .rover-target strong', 2);
  await expect(lead).toHaveText('−0.70 AP');
  if (phone) await activate(multi); else await multi.press('Enter');
  await expect(single).toHaveAttribute('aria-pressed', 'false');
  await expect(multi).toHaveAttribute('aria-pressed', 'true');
  await expect(scores).toHaveText(['27.80 AP', '26.90 AP']);
  await expect(lead).toHaveText('+0.90 AP');
  await expect(panel.locator('small')).toContainText('Paired 95% interval +1.29 to +1.93');
}

async function compute({ panel, activate }: Study) {
  const select = panel.getByRole('combobox', { name: 'Model and server' });
  const next = panel.getByRole('button', { name: 'Next setup' });
  const row = async (index: number, fixes: number, minutes: number, energy: number, free: number) => {
    await expect(select).toHaveValue(String(index));
    await expect(panel.getByRole('status').locator('dd')).toHaveText([`${fixes} / 18`, `${minutes} min`, `${energy} Wh`]);
    await expect(panel.locator('.fixes i[data-lit="true"]')).toHaveCount(fixes);
    await expect(panel.locator('.gpu-label')).toHaveText(`${free} GiB min free`);
  };
  await expect(next).toBeFocused();
  await expect(select.locator('option')).toHaveCount(7);
  await expect(select.locator('option:checked')).toHaveText('Qwen3.6-35B-A3B · vLLM');
  await annotations(panel, '.gpu-label', 1);
  await row(0, 8, 4.3, 81, 49);
  await activate(next);
  await row(1, 13, 8.7, 140, 40);
  await expect(panel.getByRole('status')).toContainText('+5 fixes at +4.4 min per task');
  await select.selectOption('6');
  await row(6, 12, 18.7, 252, 33);
  await activate(next);
  await row(0, 8, 4.3, 81, 49);
  await activate(panel.getByRole('button', { name: 'Previous setup' }));
  await row(6, 12, 18.7, 252, 33);
  await activate(panel.getByRole('button', { name: 'Most fixes' }));
  await row(1, 13, 8.7, 140, 40);
  await expect(panel.getByRole('status')).toContainText('8.7 vs. 12.1');
  await activate(panel.getByRole('button', { name: 'Most free RAM' }));
  await row(5, 8, 12.6, 404, 64);
  await activate(panel.getByRole('button', { name: 'Fastest' }));
  await row(0, 8, 4.3, 81, 49);
  await expect(panel.locator('.priorities [aria-pressed="true"]')).toHaveText('Fastest');
  await expect(panel.getByRole('link', { name: 'Why SSH froze' })).toHaveAttribute('href', '/blog/dgx-spark-unified-memory-oom-hardening/');
}

async function cloud({ panel, activate }: Study) {
  const rack = panel.getByRole('status');
  const pis = panel.getByRole('button', { name: /3 Pis/ });
  const juju = panel.getByRole('button', { name: /Juju/ });
  const stack = panel.getByRole('button', { name: /OpenStack/ });
  const online = async (count: number) => {
    await expect(panel.locator('strong[aria-live="polite"]')).toHaveText(`${count} / 7 online`);
    await expect(panel.locator('.slot-lights i[data-lit="true"]')).toHaveCount(count);
  };
  await expect(pis).toBeFocused();
  await annotations(panel, '.slot-lights i', 7);
  await online(0);
  await activate(stack);
  await expect(rack).toContainText('Start the three Pis first');
  await online(0);
  await activate(pis);
  await expect(pis).toBeDisabled();
  await expect(juju).toBeFocused();
  await activate(stack);
  await expect(rack).toContainText('Bring up Juju on the Dell first');
  await online(3);
  await activate(juju);
  await expect(stack).toBeFocused();
  await online(4);
  await activate(stack);
  await online(7);
  await expect(panel).toHaveAccessibleName('Cloud online');
  await expect(rack).toContainText('OpenStack and Ceph are up');
  await expect(panel.locator('small')).toContainText('No live servers');
  const rebuild = panel.getByRole('button', { name: 'Rebuild cloud' });
  await expect(rebuild).toBeFocused();
  await activate(rebuild);
  await expect(panel.getByRole('button', { name: 'Juju controller' })).toBeFocused();
  await online(6);
  await expect(rack).toContainText('DHCP');
  await expect(panel.locator('.slot-lights [data-stuck]')).toHaveCount(1);
  await activate(panel.getByRole('button', { name: 'Juju controller' }));
  await expect(rack).toContainText('tagged traffic');
  await online(6);
  await activate(panel.getByRole('button', { name: 'Switch port' }));
  await expect(rebuild).toBeFocused();
  await expect(rack).toContainText('access mode');
  await online(7);
  await expect(panel.getByRole('link', { name: /Why boot failed/ })).toHaveAttribute('href', '/blog/my-homelab/#when-a-machine-sees-dhcp-but-gets-no-address');
  await activate(panel.getByRole('button', { name: /Restart/ }));
  await online(0);
  await expect(pis).toBeEnabled();
  await expect(pis).toBeFocused();
  await expect(panel).toHaveAccessibleName('Start the lab');
}

async function wheel({ panel, activate, phone, still }: Study) {
  const rate = panel.getByRole('slider', { name: 'Spin rate' });
  const gravity = panel.getByRole('status');
  const dots = panel.locator('.rotors circle');
  const positions = () => dots.evaluateAll((nodes) => nodes.map((node) => [node.getAttribute('cx'), node.getAttribute('cy')]));
  const spin = async (rpm: number, g: string, speed: string) => {
    await expect(rate).toHaveAttribute('aria-valuetext', `${rpm.toFixed(2)} revolutions per minute`);
    await expect(gravity.locator('strong')).toHaveText(g + ' g');
    await expect(gravity.locator('span')).toContainText(speed + ' m/s');
  };
  await expect(rate).toBeFocused();
  await annotations(panel, '.rotors path', 2);
  await annotations(panel, '.rotors circle', 2);
  await spin(1, '0.250', '23.5');
  await expect(rate).toHaveAccessibleDescription(/Double the spin rate/);
  await rate.fill('1.95');
  await spin(1.95, '0.952', '45.7');
  await expect(rate).toHaveAccessibleDescription(/4\.8% below 1 g/);
  await rate.fill('1');
  if (phone) {
    const { x, y, width, height } = (await rate.boundingBox())!;
    await swipe(panel.page(), x + 8 + (width - 16) / 2.4, y + height / 2, x + 1);
    await spin(0, '0.000', '0.0');
    await swipe(panel.page(), x + 8, y + height / 2, x + width - 1);
  } else {
    await rate.press('Home');
    await spin(0, '0.000', '0.0');
    await rate.press('End');
  }
  await spin(2.4, '1.443', '56.3');
  await expect(rate).toHaveAccessibleDescription(/44\.3% above 1 g/);
  await activate(panel.getByRole('button', { name: 'Design speed' }));
  await spin(2, '1.002', '46.9');
  await expect(rate).toHaveAccessibleDescription(/Closest to 1 g.+opposite directions/);
  const pause = panel.getByRole('button', { name: 'Pause spin' });
  const start = panel.getByRole('button', { name: 'Resume spin' });
  if (!still) await activate(pause);
  await expect(start).toHaveAttribute('aria-pressed', 'false');
  const stopped = await positions();
  await panel.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await positions()).toEqual(stopped);
  await activate(start);
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(positions).not.toEqual(stopped);
  await activate(panel.getByRole('button', { name: 'Separate rings' }));
  await expect(panel.locator('.rotors')).toBeHidden();
  await expect(panel.getByRole('link', { name: /Rings/ })).toHaveAttribute('href', '/station/#ar-102');
  await activate(panel.getByRole('button', { name: 'Fold wings' }));
  await expect(panel.getByRole('link', { name: /Power/ })).toHaveAttribute('href', '/station/#ar-303');
  await activate(panel.getByRole('button', { name: 'Deploy wings' }));
  await activate(panel.getByRole('button', { name: 'Reassemble' }));
  await expect(panel.locator('.rotors')).toBeVisible();
  await expect(panel.getByRole('link', { name: /Gravity/ })).toHaveAttribute('href', '/station/#ar-301');
}

for (const [slug, rows, columns] of [
  ['local-coding-agent-benchmarks', 7, 5],
  ['driving-detection-evaluation', 3, 3],
] as const) {
  test('the ' + slug + ' table agrees in Markdown, the standard page and the 3D reader', async ({ page, profile, request }) => {
    test.skip(profile.still, 'the table layouts run on the desktop and the phone');
    const errors = attachErrorCollector(page);
    const path = '/portfolio/' + slug + '/';
    const response = await request.get(path + 'index.md');
    expect(response.status()).toBe(200);
    const published = (await response.text()).split('\n').filter((line) => line.startsWith('| ')).slice(2);
    expect(published).toHaveLength(rows);
    for (const view of ['read', '3d'] as const) {
      await page.goto(viewPath(path + '#comparison', { view }));
      const table = page.locator(view === '3d' ? '#reader article' : '#page article').getByRole('table');
      await expect(table).toBeVisible(long);
      await expect(table).toHaveAccessibleName(/\w/);
      await expect(table).toHaveAccessibleDescription(/\w/);
      await expect(table.getByRole('rowheader')).toHaveCount(rows);
      await expect(table.getByRole('columnheader')).toHaveCount(columns);
      const result = await table.evaluate(async (el: HTMLTableElement) => {
        await document.fonts.ready;
        const cells = (row: HTMLTableRowElement) => [...row.cells].map((cell) => {
          const detail = cell.querySelector('span');
          return detail ? cell.firstChild!.textContent + ' · ' + detail.textContent : cell.textContent;
        });
        const box = el.getBoundingClientRect();
        const clipped = [...el.querySelectorAll('th, td')].filter((c) => c.scrollWidth > c.clientWidth + 1);
        return {
          fits: box.left >= 0 && box.right <= innerWidth && !clipped.length,
          rows: [...el.tBodies[0].rows].map((row) => '| ' + cells(row).join(' | ') + ' |'),
        };
      });
      expect(result, view).toEqual({ fits: true, rows: published });
    }
    expect(errors).toEqual([]);
  });
}

const tour = [
  ['rover', 'Flip the result', 'Can one setting change the winner?', rover],
  ['clock', 'Find the clock'],
  ['compute', 'Compare runs', 'Does faster fix more?', compute],
  ['cloud', 'Boot the lab', 'Start the lab', cloud],
  ['wheel', 'Test gravity', 'Can you get close to 1 g?', wheel],
] as const;

test('the numbered tour runs each 3D experiment and links the result to the selected report', async ({ page, siteData, profile }, info) => {
  test.setTimeout(900_000);
  const errors = attachErrorCollector(page);
  const trials: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === 'script' && /\/Trials-[\w-]{8}\.js$/.test(path)) trials.push(path);
  });
  const { phone, still } = profile;
  const activate = (control: Locator) => phone ? control.tap() : control.click();
  const room = viewPath('/portfolio/');
  const exhibits = siteData.content.rooms.projects.exhibits;
  const next = page.getByRole('button', { name: 'Next room stop', exact: true });
  const count = page.locator('#count');
  const name = page.locator('#named > span');
  await page.goto(room);
  await page.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, long);
  const marker = page.locator('.picks [data-pin="name"] .point-name').filter({ hasText: 'Detection' });
  await expect(marker).toBeVisible(long);
  expect(trials, 'no experiment scripts while the room is at rest').toEqual([]);
  for (const [index, [model, label, title, run]] of tour.entries()) {
    await test.step(label, async () => {
      const project = siteData.projects.find((item) => item.slug === exhibits[index])!;
      if (!index) await pressMarker(marker, phone);
      else await activate(next);
      await expect(count).toHaveText(`${index + 1} / 5`);
      await expect(name).toHaveText(project.title);
      const launch = page.getByRole('button', { name: label, exact: true });
      await expect(launch).toBeInViewport({ ratio: .99 });
      if (model === 'clock') {
        await expect(page.locator('.try-study')).toHaveCount(0);
        return;
      }
      const panel = page.locator('#experiment');
      await expect(launch).toHaveAttribute('aria-controls', 'experiment');
      await activate(launch);
      await expect(panel).toHaveAccessibleName(title);
      await expect(panel).toHaveAttribute('data-model', model);
      expect(await panel.locator('.trial-head p').evaluate(labelContrast)).toBeGreaterThanOrEqual(4.5);
      await expectClearTargets(panel.locator('button, select, input, a'));
      await run({ panel, activate, phone, still });
      await info.attach(model + ' result', { body: await page.screenshot(), contentType: 'image/png' });
      if (model === 'wheel' && phone) {
        const portrait = page.viewportSize()!;
        await page.setViewportSize({ width: portrait.height, height: portrait.width });
        await annotations(panel, '.rotors path', 2);
        await info.attach('Rotor tracks in landscape', { body: await visibleTracks(panel), contentType: 'image/png' });
        await page.setViewportSize(portrait);
        await annotations(panel, '.rotors path', 2);
        await expect(panel.getByRole('slider')).toHaveValue('2');
      }
      if (model === 'rover') {
        if (phone) await activate(panel.getByRole('button', { name: 'Back to model' }));
        else await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
        await expect(launch).toBeFocused();
        await expect(name).toHaveText(project.title);
        await activate(launch);
        await expect(panel.locator('.rover-target strong')).toHaveText('−0.70 AP', long);
        const backdrop = panel.locator('.instrument-window');
        const corner = { position: { x: 12, y: 12 } };
        if (phone) await backdrop.tap(corner); else await backdrop.click(corner);
        await expect(panel).toBeHidden();
        await expect(launch).toBeFocused();
        await activate(launch);
      }
      await activate(panel.getByRole('button', { name: 'Read project' }));
      await expect(panel).toBeHidden();
      await expect(page.locator('#reader article h1')).toHaveText(project.title, long);
      await expect(page).toHaveURL(viewPath(project.url));
      await activate(page.locator('.reader-close'));
      await expect(page.locator('#reader')).toBeHidden(long);
      await expect(page).toHaveURL(room);
      await expect(name).toHaveText(project.title);
    });
  }
  await activate(next);
  await expect(count).toHaveText('1 / 5');
  await expect(name).toHaveText(siteData.projects.find((project) => project.slug === exhibits[0])!.title);
  await expect(page.locator('#ways button[data-to="lobby"]')).toBeHidden();
  await activate(page.getByRole('button', { name: 'Previous room stop', exact: true }));
  await expect(count).toHaveText('5 / 5');
  await expect(name).toHaveText(siteData.projects.find((project) => project.slug === exhibits[4])!.title);
  expect(trials, 'all four studies share one lazy import').toHaveLength(1);
  expect(errors).toEqual([]);
});
