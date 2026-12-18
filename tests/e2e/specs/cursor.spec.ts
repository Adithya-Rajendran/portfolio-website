// End-to-end spec for the scene cursor when the camera moves under a pointer that does not move
import { setLabels } from '../helpers/browser.ts';
import { expect, measured as test } from '../fixtures/site.ts';
import { sleep, StationPage } from '../pages/station.ts';

test('cursor: the cursor follows the pick under a still pointer when the view changes', async ({ context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'only a mouse shows a cursor');
  const errs: string[] = [];
  const st = await StationPage.open(context, '/', 'lobby', errs);
  const p = st.page;
  await setLabels(p, false);
  const look = () => p.evaluate(() => ({
    pointed: (window as any).__station.pointed.get() as string | null,
    cursor: (document.getElementById('scene') as HTMLCanvasElement).style.cursor,
  }));
  const ids: string[] = await p.evaluate(() => (window as any).__station.picks.get().map((q: { id: string }) => q.id));
  let seen: { id: string; after: { pointed: string | null; cursor: string } } | null = null;
  for (const id of ids) {
    await p.evaluate(() => (window as any).__station.setView('wide', { now: true }));
    await sleep(400);
    const at = await p.evaluate((i) => {
      const r = (window as any).__station.rectOf(i);
      if (!r) return null;
      const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      return document.elementFromPoint(x, y)?.id === 'scene' ? { x, y } : null;
    }, id);
    if (!at) continue;
    await p.mouse.move(at.x, at.y, { steps: 2 });
    const over = await st.until((i) => (window as any).__station.pointed.get() === i
      && (document.getElementById('scene') as HTMLCanvasElement).style.cursor === 'pointer', id, 5000);
    if (!over) continue;
    await p.evaluate(() => (window as any).__station.setView('close', { now: true }));
    await sleep(800);
    const after = await look();
    if (after.pointed === id) continue;
    seen = { id, after };
    break;
  }
  expect(seen, 'a pick that leaves the still pointer when the view changes').not.toBeNull();
  expect(seen!.after.cursor, `the cursor after the view change (${JSON.stringify(seen)})`).toBe(seen!.after.pointed ? 'pointer' : '');
  expect(errs).toEqual([]);
});
