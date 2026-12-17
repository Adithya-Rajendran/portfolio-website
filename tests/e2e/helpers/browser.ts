// Browser launch flags, entry scripts and station routes for the end-to-end checks.
import { expect, type Locator, type Page } from '@playwright/test';

const software = process.env.SOFT === '1';

export const ENTRY = ['index', 'plain'];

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
  if (animation) {
    query.set('scale', software ? '0.5' : '1');
    query.set('dpr', '1');
  }
  if (pin) {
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
        failures.push(label + ' outside the viewport or too small');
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

export async function setLabels(page: Page, show: boolean) {
  const toggle = page.locator('.label-toggle');
  await toggle.waitFor({ state: 'attached' });
  if (await toggle.getAttribute('aria-pressed') !== String(show)) {
    if (await toggle.isVisible()) await toggle.click();
    else {
      await page.getByRole('button', { name: 'Station settings' }).click();
      const menu = page.locator('#directory');
      await menu.getByRole('button', { name: /Object labels/ }).click();
      await menu.getByRole('button', { name: 'Close directory' }).click();
    }
  }
  await page.locator(`.label-toggle[aria-pressed="${show}"]`).waitFor({ state: 'attached' });
  await page.locator(show ? 'html:not([data-no-labels])' : 'html[data-no-labels]').waitFor();
  if (!show) await page.locator('.picks [data-pin]').first().waitFor({ state: 'detached' });
}
