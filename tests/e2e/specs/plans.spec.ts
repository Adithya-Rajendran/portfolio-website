// Browser checks of the room plans, drawing files and orbital laboratory controls.
import { live } from '../suite.mjs';
import { checkBytes } from '../fixtures/events.ts';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expectClearTargets } from '../helpers/browser.ts';
import { attachErrorCollector, expect, loadJson, ROOM_OF, test } from '../fixtures/site.ts';

type Sheet = { sheet: number; code: string; title: string };
const model = '/station/arcadia.glb';
const packed = model + '.gz';
const render = { timeout: 90_000 };

async function station(page: Page) {
  const models: string[] = [], scripts: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === packed || path === model) models.push(path);
    const bundle = path.match(/^\/app\/(three|orbit|glb|model)-/);
    if (bundle) scripts.push(bundle[1]);
  });
  await page.goto('/station/');
  const open = page.getByRole('button', { name: 'Inspect in 3D' });
  const inspector = page.getByRole('dialog', { name: 'Arcadia Station in 3D' });
  await expect(open).toBeVisible();
  expect(models, 'the plans need no geometry').toEqual([]);
  expect(scripts, 'the plans need no 3D scripts').toEqual([]);
  return { open, inspector, models, scripts };
}

async function drawing(page: Page, id: 'paper' | 'draft', code: string) {
  const image = page.locator('#' + id);
  await expect(image).toHaveAttribute('src', new RegExp('/ar-' + code + '\\.svg$'));
  await expect(image).toBeVisible();
  expect(await image.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    return el.naturalWidth > 0 && el.naturalHeight > 0;
  }), 'the drawing rendered').toBe(true);
}

async function hold(page: Page, pattern: string) {
  const gate = Promise.withResolvers<void>();
  await page.route(pattern, async (route) => {
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  return gate.resolve;
}

test('without scripts the station links every room, print sheet and drawing to a real file', async ({ browser, baseURL, request, siteData, profile }) => {
  test.skip(profile.still, 'no scripts run in the two layout checks');
  const viewport = { width: profile.width, height: profile.height };
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport, isMobile: profile.phone, hasTouch: profile.phone });
  const page = await context.newPage();
  try {
    await page.goto('/station/');
    await expect(page).toHaveTitle('Arcadia Station — ' + siteData.profile.name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arcadia Station');
    await expect(page.locator('[data-inspect]')).toBeHidden();
    await expect(page.locator('#rpm')).toBeDisabled();
    await expect(page.locator('#files')).toContainText('independent design study');
    for (const path of Object.keys(ROOM_OF)) {
      const entry = page.locator('.manifest li').filter({ has: page.locator(`a[href="${path}?view=3d"]`) });
      await expect(entry).toHaveCount(1);
      await expect(entry.locator(`a[href="${path}?view=read"]`)).toBeVisible();
      await expect(entry.locator('[data-jump]')).toHaveAttribute('href', /^\/station\/drawings\/ar-20[1-6]\.svg$/);
    }
    const targets = page.getByRole('navigation', { name: 'Room plans' }).getByRole('link');
    await expect(targets).toHaveCount(6);
    await expectClearTargets(targets);
    for (let index = 0; index < 6; index++) {
      const sheet = await page.locator('.manifest [data-jump]').nth(index).getAttribute('href');
      await expect(targets.nth(index)).toHaveAttribute('href', sheet!);
    }
    const sheets = await loadJson<Sheet[]>(request, '/station/drawings.json');
    expect(sheets).toHaveLength(19);
    const crew = await loadJson<{ drawings: Sheet[] }>(request, '/station/habitat.json');
    expect(crew.drawings).toHaveLength(11);
    await expect(page.locator('.drawing-list a')).toHaveCount(sheets.length + crew.drawings.length);
    for (const { sheet, code } of [...sheets, ...crew.drawings]) {
      const link = page.locator(`.drawing-list a[data-code="${code}"]`);
      const path = `/station/${code.startsWith('4') ? 'habitat' : 'drawings'}/ar-${code}.svg`;
      await expect(link).toHaveAttribute('href', path);
      await expect(link).toHaveAttribute('data-sheet', String(sheet));
      const drawing = await request.get(path);
      expect(drawing.ok(), path).toBe(true);
      expect(drawing.headers()['content-type']).toContain('image/svg+xml');
      expect(await drawing.text()).toContain('<svg');
    }
    const files = await page.locator('#files [download]').evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')!));
    expect(files).toEqual(expect.arrayContaining(['/station/arcadia-a.pdf', '/station/arcadia-a-cad.zip', '/station/arcadia-a-dxf.zip', model, '/station/model.json', '/station/clearances.json']));
    expect(files).not.toContain(packed);
    for (const path of files) {
      expect(path.startsWith('/station/')).toBe(true);
      const file = await request.get(path, live ? {} : { headers: { Range: 'bytes=0-15' } });
      expect(file.status(), path).toBe(live ? 200 : 206);
      const bytes = await file.body();
      if (live) checkBytes(path, bytes);
      const signature = bytes.subarray(0, 16).toString('ascii');
      const magic = path.endsWith('.pdf') ? '%PDF-' : path.endsWith('.zip') ? 'PK' : path.endsWith('.glb') ? 'glTF' : '{';
      expect(signature.startsWith(magic), path).toBe(true);
    }
  } finally { await context.close(); }
});

test('the station study links a room to its drawing and recalculates gravity and power limits', async ({ page, request }) => {
  const errors = attachErrorCollector(page);
  const sheets = await loadJson<Sheet[]>(request, '/station/drawings.json');
  await page.goto('/station/');
  const rpm = page.getByRole('slider', { name: /Wheel speed/ });
  const nominalGravity = await page.locator('#floor').textContent();
  const nominalBalance = await page.locator('#assessment').textContent();
  await rpm.press('Home');
  await expect(page.locator('#floor')).toHaveText('0.000 g');
  await expect(page.locator('#head')).toHaveText('0.000 g');
  await rpm.press('End');
  expect(parseFloat((await page.locator('#floor').textContent())!)).toBeGreaterThan(parseFloat(nominalGravity!));
  const example = page.locator('.power details').filter({ hasText: 'Test the loss of one solar wing' });
  await example.locator('summary').click();
  await expect(example.locator('li')).toHaveCount(4);
  await page.getByRole('button', { name: 'Reset calculations' }).click();
  const extra = page.locator('#extra');
  await extra.fill('100');
  await page.locator('#wing').check();
  const advice = await page.locator('#assessment').innerText();
  await expect(example).toContainText(advice);
  await expect(example).toContainText('70 kW or less');
  await expect(page.locator('#capacity-power')).toHaveClass(/deficit/);
  await extra.fill('70');
  await expect(page.locator('#capacity-power')).not.toHaveClass(/deficit/);
  await extra.press('ArrowRight');
  await expect(page.locator('#capacity-power')).toHaveClass(/deficit/);
  await extra.press('End');
  await page.getByRole('checkbox', { name: 'Lose a solar wing' }).check();
  await expect(page.locator('#capacity-power')).toHaveClass(/deficit/);
  await expect(page.locator('#assessment')).not.toHaveText(nominalBalance!);
  await page.getByRole('button', { name: 'Reset calculations' }).click();
  await expect(page.locator('#wing')).not.toBeChecked();
  await expect(page.locator('#floor')).toHaveText(nominalGravity!);
  await expect(page.locator('#assessment')).toHaveText(nominalBalance!);
  const projects = page.locator('.manifest li').filter({ hasText: 'Fabrication Bay' });
  const before = await page.evaluate(() => history.length);
  await projects.locator('[data-jump]').click();
  const code = await projects.locator('[data-jump]').getAttribute('data-jump');
  expect(code).toBe('202');
  await expect(page).toHaveURL('/station/#ar-' + code);
  await expect(page.locator('.drawing-list [aria-current="true"]')).toHaveAttribute('data-code', code!);
  await expect(page.locator('#print-sheet')).toHaveAttribute('href', new RegExp('#page=' + sheets.find((s) => s.code === code)!.sheet + '$'));
  await page.locator('#preview').click();
  await expect(page.getByRole('dialog', { name: 'Drawing viewer' })).toBeVisible();
  await drawing(page, 'paper', '202');
  await page.keyboard.press('ArrowRight');
  await drawing(page, 'paper', '203');
  await expect(page).toHaveURL('/station/#ar-203');
  expect(await page.evaluate(() => history.length)).toBe(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('#reader')).toBeHidden();
  await drawing(page, 'draft', '203');
  await page.reload();
  await drawing(page, 'draft', '203');
  expect(errors).toEqual([]);
});

test('the drawing register keeps keyboard focus clear and opens the matching print set', async ({ page }) => {
  await page.goto('/station/#ar-306');
  const sheets = page.locator('.drawing-list a');
  await sheets.last().focus();
  for (let i = await sheets.count() - 1; i >= 0; i--) {
    await expect(sheets.nth(i)).toBeFocused();
    await expect.poll(() => sheets.nth(i).evaluate((link) => {
      const r = link.getBoundingClientRect();
      return [.15, .5, .85].every((y) => link.contains(document.elementFromPoint(r.left + r.width / 2, r.top + y * r.height)));
    })).toBe(true);
    if (i) await page.keyboard.press('Shift+Tab');
  }
  await page.locator('#preview').press('Enter');
  await drawing(page, 'paper', '306');
  await page.keyboard.press('ArrowRight');
  await drawing(page, 'paper', '400');
  await expect(page).toHaveURL('/station/#ar-400');
  await expect(page.locator('#print-sheet')).toHaveAttribute('href', '/station/arcadia-habitat.pdf#page=1');
  await expect(page.locator('#drawing-pdf')).toHaveAttribute('href', '/station/arcadia-habitat.pdf');
  await page.keyboard.press('ArrowLeft');
  await drawing(page, 'paper', '306');
  await expect(page.locator('#print-sheet')).toHaveAttribute('href', '/station/arcadia-a.pdf#page=19');
  await page.keyboard.press('Escape');
  await expect(page.locator('#preview')).toBeFocused();
});

test('the station diagram leads to every room drawing without downloading the 3D assembly', async ({ page, profile }) => {
  const errors = attachErrorCollector(page);
  const { models, scripts } = await station(page);
  const map = page.getByRole('navigation', { name: 'Room plans' });
  const links = map.getByRole('link');
  await expect(links).toHaveCount(6);
  await expectClearTargets(links);
  if (profile.phone) {
    for (const width of [320, 375, profile.width]) {
      await page.setViewportSize({ width, height: profile.height });
      const gap = await links.evaluateAll(targets => Math.min(...targets.map(item => {
        const rect = item.getBoundingClientRect();
        return Math.min(rect.left, innerWidth - rect.right);
      })));
      expect(gap).toBeGreaterThanOrEqual(30);
    }
  }
  await links.first().focus();
  await page.keyboard.press('End');
  await expect(links.last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(links.first()).toBeFocused();
  for (let i = 0; i < 6; i++) {
    const code = String(i + 201);
    const pin = links.nth(i);
    await expect(pin).toHaveAttribute('data-jump', code);
    if (profile.phone) await pin.tap(); else await pin.click();
    await expect(page).toHaveURL('/station/#ar-' + code);
    await expect(page.locator('.drawing-list [aria-current=true]')).toHaveAttribute('data-code', code);
    await expect(page.locator('#preview')).toBeInViewport();
    await drawing(page, 'draft', code);
  }
  expect(models).toEqual([]);
  expect(scripts).toEqual([]);
  expect(errors).toEqual([]);
});

test('the assembly inspector connects A02 to both its 3D room and its plan', async ({ page, profile }) => {
  test.skip(profile.still, 'the inspector has the same controls in reduced motion');
  const errors = attachErrorCollector(page);
  const { open, inspector, models, scripts } = await station(page);
  const release = await hold(page, '**/app/orbit-*.js');
  try {
    if (profile.phone) await open.tap(); else await open.click();
    await expect(inspector).toBeVisible();
    await expect.poll(() => scripts).toContain('orbit');
    await expect.poll(() => models, { message: 'model starts before the renderer finishes' }).toEqual([packed]);
    await expect(inspector).not.toHaveAttribute('data-ready', '');
  } finally { release(); }
  await expect(inspector).toHaveAttribute('data-ready', '', render);
  expect(models).toEqual([packed]);
  expect(scripts).not.toContain('model');
  await expect(page.locator('#model')).toBeFocused();
  const pins = inspector.locator('[data-pin]:visible');
  await expect(pins).toHaveCount(6);
  await expect(pins.locator('b:visible')).toHaveText(['Atrium', 'Projects', 'Writing', 'About', 'Experience', 'Contact']);
  await expectClearTargets(pins);
  expect(await pins.evaluateAll((buttons) => buttons.every((b) => b.getBoundingClientRect().height >= 44))).toBe(true);
  const writing = inspector.getByRole('button', { name: /A03.*Writing.*Library/ });
  if (profile.phone) await writing.tap(); else await writing.click();
  const assembly = inspector.locator('#assembly');
  await expect(assembly).toBeFocused();
  await expect(assembly).toHaveValue('A03');
  await expect(inspector.locator('#part-room')).toHaveAttribute('href', '/blog/?view=3d');
  await expect(inspector.locator('#part-plan')).toHaveAttribute('href', '#ar-203');
  const all = inspector.getByRole('button', { name: 'All rooms' });
  if (profile.phone) await all.tap(); else await all.click();
  await expect(assembly).toHaveValue('');
  await expect(pins).toHaveCount(6);
  await assembly.selectOption('A02');
  await expect(inspector.locator('#part-name')).toContainText('Fabrication Bay');
  await expect(inspector.locator('#part-room')).toHaveAttribute('href', '/portfolio/?view=3d');
  await expect(inspector.locator('#part-plan')).toHaveAttribute('href', /#ar-202$/);
  await inspector.locator('#part-plan').click();
  await expect(inspector).toBeHidden();
  await expect(page.locator('#draft')).toHaveAttribute('src', /ar-202\.svg$/);
  expect(errors).toEqual([]);
});

test.describe('assembly model transport', () => {
  test.beforeEach(({ profile }) => test.skip(profile.name !== 'desktop', 'the file and fallback checks run once'));

  test('the model for the inspector expands to the public GLB download', async ({ request }) => {
    const [raw, compressed] = await Promise.all([request.get(model), request.get(packed)]);
    expect(raw.status()).toBe(200);
    expect(compressed.status()).toBe(200);
    const original = await raw.body(), bytes = await compressed.body();
    expect(bytes.length).toBeLessThan(original.length);
    expect(gunzipSync(bytes).equals(original)).toBe(true);
  });

  test('without DecompressionStream the inspector loads only the public download', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.addInitScript(() => Object.defineProperty(window, 'DecompressionStream', { value: undefined, configurable: true }));
    const { open, inspector, models } = await station(page);
    await open.click();
    await expect(inspector).toHaveAttribute('data-ready', '', render);
    expect(models).toEqual([model]);
    expect(errors).toEqual([]);
  });

  test('the inspector retries once with the public model after a failed or corrupt transfer', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const { open, inspector, models } = await station(page);
    for (const { name, status, body } of [
      { name: 'missing file', status: 404, body: Buffer.from('missing') },
      { name: 'invalid gzip', status: 200, body: Buffer.from('invalid') },
      { name: 'invalid GLB header', status: 200, body: gzipSync(Buffer.alloc(24)) },
    ]) await test.step(name, async () => {
      await page.route('**' + packed, (route) => route.fulfill({ status, body, contentType: 'application/gzip' }), { times: 1 });
      await open.click();
      await expect(inspector).toHaveAttribute('data-ready', '', render);
      expect(models.splice(0)).toEqual([packed, model]);
      await inspector.locator('.close').click();
      await expect(inspector).toBeHidden();
      await expect(page.locator('#inspector')).not.toHaveAttribute('data-ready', '');
    });
    expect(errors).toEqual([]);
  });

  test('closing the inspector cancels its transfer without a raw retry and allows reopening', async ({ page }) => {
    const errors = attachErrorCollector(page);
    const { open, inspector, models } = await station(page);
    const release = await hold(page, '**' + packed);
    try {
      await open.click();
      await expect.poll(() => models).toEqual([packed]);
      await expect(inspector).not.toHaveAttribute('data-ready', '');
      await inspector.locator('.close').click();
      await expect(inspector).toBeHidden();
    } finally { release(); }
    await expect.poll(() => errors).toEqual(['request failed: ' + new URL(packed, page.url()) + ' net::ERR_ABORTED']);
    await open.click();
    await inspector.evaluate((dialog) => dialog.dispatchEvent(new Event('close')));
    await expect(inspector).toHaveAttribute('data-ready', '', render);
    expect(models).toEqual([packed, packed]);
    expect(errors).toHaveLength(1);
  });
});
