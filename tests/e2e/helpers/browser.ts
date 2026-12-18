// Browser launch flags, entry scripts and station routes for the end-to-end checks.
import { expect, type Locator, type Page } from '@playwright/test';
import { live } from '../suite.mjs';

const software = process.env.SOFT === '1';

export const ENTRY = ['index', 'plain'];

export async function graphicsFallback(page: Page) {
  await expect(page.locator('#leave')).toBeHidden();
  await page.locator('#scene').dispatchEvent('webglcontextlost');
}

export const GPU_ARGS = software
  ? ['--disable-gpu-compositing', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : process.env.VULKAN === '1'
    ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface']
    : [process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];

export function viewPath(path: string, { pin = false, animation = false, view = '3d' }: { pin?: boolean; animation?: boolean; view?: '3d' | 'read' | 'default' } = {}): string {
  const [address, fragment] = path.split('#', 2);
  const [pathname, search] = address.split('?', 2);
  const query = new URLSearchParams(search);
  if (view !== 'default') query.set('view', view);
  if (live) {
    for (const key of ['shot', 'rollat', 'dpr', 'scale', 'tier', 'fx', 'roll']) query.delete(key);
  } else if (animation) {
    query.set('scale', software ? '0.5' : '1');
    query.set('dpr', '1');
  }
  if (pin && !live) {
    query.set('shot', 'hero');
    query.set('rollat', '20');
  }
  return pathname + (query.size ? '?' + query : '') + (fragment ? '#' + fragment : '');
}

export async function expectClearTargets(points: Locator) {
  expect(await points.count(), 'the view offers named targets').toBeGreaterThan(0);
  const errors = await points.evaluateAll((nodes) => {
    const boxes = nodes.map((e) => e.getBoundingClientRect());
    const failures: string[] = [];
    nodes.forEach((node, i) => {
      const r = boxes[i];
      const label = node.textContent?.trim();
      if (r.width < 24 || r.height < 24 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
        failures.push(label + ' outside the viewport or too small at ' + [r.x, r.y, r.width, r.height].map(Math.round).join(', '));
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || hit.closest('a,button') !== node.closest('a,button')) failures.push(label + ' has an obstructed hit target');
      if (boxes.slice(0, i).some((other) => r.bottom > other.top && r.top < other.bottom && r.right > other.left && r.left < other.right))
        failures.push(label + ' overlaps another label');
    });
    return failures;
  });
  expect(errors).toEqual([]);
}

export async function expectArrival(detail: Locator, image: string, label: string, title: string) {
  const opening = title.match(/^[A-Za-z]+(?: [A-Za-z]+){2}/)?.[0] ?? label;
  await expect(detail.locator('.arrival-subject')).toBeInViewport();
  await expect(detail.locator('.arrival-subject')).toContainText(new RegExp(`\\b(?:${label}|${opening})\\b`, 'i'));
  const model = detail.locator('.arrival-model.ready');
  await expect(model).toHaveCSS('opacity', '1');
  const source = await model.evaluate((el: HTMLImageElement) => el.naturalWidth > 0 ? new URL(el.currentSrc).pathname : '');
  expect(source).toMatch(new RegExp(`^/arrival/${image}(?:-view-(?:phone|pad|book|wide))?-[1-9][0-9]*\\.(?:webp|avif)$`));
  return source;
}

export async function expectReadAction(page: Page, phone: boolean) {
  const read = page.locator('#inspectbar #enter');
  await expect(read).toBeVisible();
  await expect(read).toBeEnabled();
  await expect(read).toHaveAccessibleName(/^Read\b/i);
  await expect(read).toBeInViewport({ ratio: .99 });
  await expect.poll(() => read.evaluate((button, size) => {
    const r = button.getBoundingClientRect();
    const target = (window as any).__lobby.picks.find((p: { reads: boolean }) => p.reads);
    return {
      readable: window.__station?.focused.get()?.canRead,
      floating: target.live() || target.mesh.parent.visible,
      room: r.height >= size && r.width >= size,
      clear: [.2, .5, .8].every((u) => button.contains(document.elementFromPoint(r.left + u * r.width, r.top + r.height / 2))),
    };
  }, phone ? 40 : 24), { message: 'the named Read button is clear and has no duplicate floating target' })
    .toEqual({ readable: true, floating: false, room: true, clear: true });
}

export async function swipe(page: Page, x: number, y: number, end: number | { x: number; y: number }, held?: () => Promise<void>) {
  const touch = await page.context().newCDPSession(page);
  const target = typeof end === 'number' ? { x: end, y } : end;
  const point = (at: number) => [{
    x: x + (target.x - x) * at,
    y: y + (target.y - y) * Math.max(0, (3 * at - 1) / 2),
  }];
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
    await held?.();
    for (const at of [1 / 3, 2 / 3, 1])
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(at) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await touch.detach();
  }
}

export function bookMarkerIssue({ width, height }: { width: number; height: number }): string | null {
  const { room, camera } = window.__station!.debug;
  const book = room?.terminal?.enterTarget?.();
  const marker = room?.scene.getObjectByName('ReadGlyph');
  if (!book || !marker?.visible) return 'The delivered book or reading marker is missing';
  if (innerWidth !== width || innerHeight !== height || Math.abs(camera.aspect - width / height) > .01) return 'Camera has not resized';
  const spine = camera.position.clone().set(0, .026, 0).applyMatrix4(book.matrixWorld).project(camera);
  const point = marker.getWorldPosition(camera.position.clone()).project(camera);
  const dx = Math.abs(point.x - spine.x) * width / 2, dy = Math.abs(point.y - spine.y) * height / 2;
  if (!(dx <= 6 && dy <= .07 * height)) return 'Reading marker off the spine by ' + Math.round(dx) + ' x ' + Math.round(dy) + ' px';
  const x = (1 + point.x) * width / 2, y = (1 - point.y) * height / 2;
  for (const left of [x - 21, x, x + 21]) {
    for (const top of [y - 21, y, y + 21]) {
      const target = document.elementFromPoint(left, top);
      if (target?.id !== 'scene') return 'Reading marker covered by ' + (target?.id || target?.localName || 'viewport edge');
    }
  }
  return null;
}

export function labelContrast(element: Element) {
  const style = getComputedStyle(element);
  const parse = (color: string) => color.match(/[\d.]+/g)!.map(Number);
  const ink = parse(style.color);
  const [r, g, b, alpha = 1] = parse(style.backgroundColor);
  const luminance = (rgb: number[]) => {
    const [red, green, blue] = rgb.map((value) => {
      const c = value / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126 * red + .7152 * green + .0722 * blue;
  };
  const fg = luminance(ink);
  const [min, max] = [0, 255].map(base => luminance([r, g, b].map(value => value * alpha + base * (1 - alpha))));
  const bg = Math.min(max, Math.max(min, fg));
  return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
}

export async function markerCenter(target: Locator) {
  await target.waitFor({ state: 'visible' });
  return target.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (!el.contains(document.elementFromPoint(x, y)))
      throw new Error('The marker is covered at its center: ' + el.closest('button,a')?.getAttribute('aria-label'));
    return { x, y };
  });
}

export async function pressMarker(target: Locator, touch = false) {
  const page = target.page();
  const { x, y } = await markerCenter(target);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

export async function openDirectory(page: Page, section: 'All rooms' | 'This room' | 'Settings' = 'All rooms', touch = false) {
  const menu = page.locator('#directory');
  const press = (control: Locator) => touch ? control.tap() : control.click();
  if (!await menu.isVisible()) await press(page.locator('.room-toggle'));
  const tab = menu.getByRole('tab', { name: section, exact: true });
  await tab.waitFor({ state: 'visible' });
  if (await tab.getAttribute('aria-selected') !== 'true') await press(tab);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  return menu;
}

export async function chooseRoom(page: Page, id: string, touch = false) {
  const menu = await openDirectory(page, 'All rooms', touch);
  const target = menu.locator('a[data-room="' + id + '"]');
  if (touch) await target.tap(); else await target.click();
  await expect(menu).toBeHidden();
}

export async function setLabels(page: Page, show: boolean) {
  const toggle = page.locator('.label-toggle');
  await toggle.waitFor({ state: 'attached' });
  if (await toggle.getAttribute('aria-pressed') !== String(show)) {
    const menu = await openDirectory(page, 'Settings');
    await toggle.click();
    await menu.getByRole('button', { name: 'Close directory' }).click();
  }
  await page.locator(`.label-toggle[aria-pressed="${show}"]`).waitFor({ state: 'attached' });
  await page.locator(show ? 'html:not([data-no-labels])' : 'html[data-no-labels]').waitFor();
  if (!show) await page.locator('.picks [data-pin]').first().waitFor({ state: 'detached' });
}
