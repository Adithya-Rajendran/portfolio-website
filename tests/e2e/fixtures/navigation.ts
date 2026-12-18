// Room transitions, focus and cancelled preview checks.
import { expect, test, type Page } from '@playwright/test';
import { attachErrorCollector, checkBytes } from './events.ts';

export function navigation(page: Page, owner: string, path: RegExp, kind: 'image' | 'fetch') {
  let leaving = false;
  const observations: Promise<{ file: string; room?: string; focus?: string }>[] = [];
  const errors = attachErrorCollector(page, [], (request) => {
    const url = new URL(request.url());
    if (!leaving || request.resourceType() !== kind || url.origin !== new URL(page.url()).origin || !path.test(url.pathname)) return false;
    observations.push(page.evaluate((file) => ({
      file, room: window.__lobby?.mode()?.room,
      focus: document.activeElement?.closest<HTMLElement>('nav [data-room]')?.dataset.room,
    }), url.pathname).catch((error) => {
      errors.push('cancelled request state: ' + error.message);
      return { file: url.pathname };
    }));
    return true;
  });
  return {
    leave() { leaving = true; },
    async verify(destination: string) {
      leaving = false;
      await expect.poll(() => page.evaluate(() => window.__lobby?.mode()?.room)).toBe(destination);
      for (const { file, room, focus } of await Promise.all(observations)) {
        if (kind === 'image') expect(focus, 'the cancelled preview still has focus').not.toBe(owner);
        else expect(destination).not.toBe(owner);
        const response = await page.request.get(file);
        expect(response.status(), file).toBe(200);
        checkBytes(file, await response.body());
        if (kind === 'image') await page.evaluate(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
        }, file);
        test.info().annotations.push({ type: 'qa:verified-cancellation', description: JSON.stringify({ owner, room, focus, destination, file }) });
      }
      expect(errors).toEqual([]);
    },
  };
}
