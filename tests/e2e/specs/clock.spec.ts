// Verify that moving the camera reveals the clock and keeps the associated project within reach.
import type { Locator } from '@playwright/test';
import { labelContrast, openDirectory, swipe, viewPath } from '../helpers/browser.ts';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';

const long = { timeout: 120_000 };
test.use({ actionTimeout: process.env.SOFT === '1' ? 120_000 : 45_000 });

async function viewpoint(panel: Locator, at: 0 | 40 | 41 | 60 | 100) {
  const visible = { 0: 0, 40: 31, 41: 33, 60: 73, 100: 100 }[at];
  const slider = panel.getByRole('slider', { name: 'Camera position' });
  await expect(slider).toHaveAttribute('aria-valuetext', `${at}% along the arc, about ${visible}% of the clock visible`, long);
  await expect(slider).toHaveValue(String(at));
  const frame = panel.locator('.tracked');
  await expect(frame).toBeInViewport({ ratio: .99 });
  await expect(frame.locator('strong')).toHaveText(`≈${visible}% visible`);
  await expect(frame).toContainText(at === 0 ? 'Last seen' : 'Clock');
  await expect(panel.getByRole('status')).toContainText(at === 0 ? 'behind the barrier' : 'Only the camera moved');
  await expect.poll(() => panel.evaluate((dialog) => {
    const box = (selector: string) => dialog.querySelector(selector)!.getBoundingClientRect();
    const controls = ['header p', 'header button', 'section'].map(box);
    return ['.tracked', '.tracked > div'].map(box).every((r) =>
      r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
      controls.every((c) => r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom));
  }), { message: 'the frame and visibility label stay clear of all controls', timeout: 30_000 }).toBe(true);
}

test('the Object memory camera reveals the clock, resets, and opens the real experiment', async ({ page, siteData, profile, request }, info) => {
  test.setTimeout(480_000);
  const errors = attachErrorCollector(page);
  const project = siteData.projects.find((p) => p.slug === 'robot-scene-memory')!;
  const { cover } = await (await request.get(project.url + 'article.json')).json();
  const photoRequests: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === cover.img.src) photoRequests.push(r.url());
  });
  const room = viewPath('/portfolio/');
  await page.goto(room);
  await page.waitForFunction(() => window.__lobby?.ready() === 1 && !!document.querySelector('#loader.done'), undefined, long);
  const activate = (button: Locator) => profile.phone ? button.tap() : button.click();
  const snapshot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  await openDirectory(page, 'This room', profile.phone);
  await activate(page.locator('#directory [data-object]').filter({ hasText: 'Object memory' }));
  const find = page.getByRole('button', { name: 'Find the clock' });
  const panel = page.getByRole('dialog', { name: 'Is the clock gone?' });
  await expect(page.locator('#named > span')).toHaveText(project.title);
  await expect(find).toHaveAttribute('aria-controls', 'clock-test');
  await activate(find);
  await expect(panel.getByRole('banner')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Project room' })).toBeVisible();
  await expect(panel).toHaveAccessibleDescription(/illustration.*12-image pilot used one fixed view/i);
  const move = panel.getByRole('button', { name: /Move camera/ });
  await expect(move).toBeFocused();
  await viewpoint(panel, 0);
  const thumb = panel.locator('.clock-thumb');
  await expect(thumb).toBeVisible();
  await expect(thumb).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await thumb.evaluate((img: HTMLImageElement) => img.decode());
  await snapshot('Clock behind the barrier');
  const start: number[] = await page.evaluate(() => window.__lobby.camera.position.toArray());
  const distance = () => page.evaluate(([x, y, z]) => {
    const p = window.__lobby.camera.position;
    return Math.hypot(p.x - x, p.y - y, p.z - z);
  }, start);
  await activate(move);
  await viewpoint(panel, 100);
  expect(await distance()).toBeGreaterThan(.1);
  await expect(panel.getByRole('button', { name: 'Read the pilot' })).toBeVisible();
  const reset = panel.getByRole('button', { name: /Reset view/ });
  if (!profile.phone) {
    await reset.hover();
    const contrast = await reset.evaluate(labelContrast);
    expect(contrast, 'reset label contrast under the pointer').toBeGreaterThanOrEqual(4.5);
  }
  await snapshot('Clock in view');
  const study = page.locator('#clock-test');
  expect(photoRequests, 'the camera demo uses the preview alone').toEqual([]);
  await activate(study.locator('.see-evidence'));
  await expect(study).toHaveAccessibleName('What did the detector miss?');
  await expect(study.locator('[data-study="photos"]')).toBeFocused();
  if (!profile.phone) {
    await page.keyboard.press('ArrowRight');
    await expect(study.locator('[data-study="twin"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(study.locator('[data-study="photos"]')).toBeFocused();
  }
  const photo = study.locator('.shelf-shot img');
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute('src', cover.img.src);
  const size = await photo.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(size).toEqual([cover.img.width, cover.img.height]);
  expect(photoRequests).toHaveLength(1);
  await expect(study.locator('.decision-data h3')).toHaveText('Missed');
  await activate(study.locator('.revise-decision'));
  await expect(study.locator('.decision-data h3')).toHaveText('Present');
  await activate(study.locator('[data-case="2"]'));
  await expect(study.locator('.decision-data h3')).toHaveText('Removed');
  await activate(study.locator('.revise-decision'));
  await expect(study.locator('.decision-data h3')).toHaveText('Hidden');
  await activate(study.locator('.next-case'));
  await expect(study).toHaveAccessibleName('Would you erase the box?');
  await expect(study.locator('.twin-shot img')).toBeVisible();
  await expect(study.locator('.decision-data h3')).toHaveText('Box visible');
  for (const [state, answer] of [['hidden', 'False deletion'], ['removed', 'Correct removal']]) {
    await activate(study.locator('[data-scene="' + state + '"]'));
    await expect(study.locator('.decision-data h3')).toHaveText(answer);
    await expect(study.locator('.decision-data span')).toContainText('answered “removed”');
  }
  await activate(study.locator('.next-case'));
  const counts = study.locator('.case-counts strong');
  await expect(counts).toHaveText(['12 / 96 kept', '66 / 96 removed']);
  await activate(study.locator('[data-filter]'));
  await expect(counts).toHaveText(['0 / 96 kept', '51 / 96 removed']);
  await activate(study.locator('[data-replication]'));
  await expect(counts).toHaveText(['2 / 64 kept', '35 / 64 removed']);
  await expect(study.locator('.case-answer')).toContainText('prevented 4 false deletions but missed 9 more');
  await expect(study.getByRole('link', { name: /Read the field note/ })).toHaveAttribute('href', '/blog/hidden-or-gone/');
  if (profile.phone) await activate(study.locator('.case-tabs > button').first());
  else await page.keyboard.press('Escape');
  await expect(study.locator('.see-evidence')).toBeFocused();
  await viewpoint(panel, 100);
  await activate(reset);
  await viewpoint(panel, 0);
  expect(await distance()).toBeLessThan(.01);
  const slider = panel.getByRole('slider');
  if (profile.phone) {
    const { x, y, width, height } = (await slider.boundingBox())!;
    await swipe(page, x + 8, y + height / 2, x + width - 1);
  } else {
    for (let i = 0; i < 4; i++) await slider.press('PageUp');
    await viewpoint(panel, 40);
    await slider.press('ArrowRight');
    await viewpoint(panel, 41);
    await slider.press('Home');
    await viewpoint(panel, 0);
    for (let i = 0; i < 6; i++) await slider.press('PageUp');
    for (const [width, height] of [[702, 540], [550, 423], [profile.width, profile.height]]) {
      await test.step(`Clock in ${width} × ${height}`, async () => {
        await page.setViewportSize({ width, height });
        await viewpoint(panel, 60);
      });
    }
    await slider.press('End');
  }
  await viewpoint(panel, 100);
  if (profile.phone) {
    for (const [width, height] of [[320, 568], [568, 320], [profile.height, profile.width]]) {
      await test.step(`Clock in ${width} × ${height}`, async () => {
        await page.setViewportSize({ width, height });
        await viewpoint(panel, 100);
      });
    }
    await snapshot('Clock in landscape');
    await panel.getByRole('button', { name: 'Back to model' }).tap();
    await page.setViewportSize({ width: profile.width, height: profile.height });
  } else await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(find).toBeFocused();
  await expect(page.locator('#named > span')).toHaveText(project.title);
  await expect(page).toHaveURL(room);
  if (profile.phone) await find.tap();
  else await find.press('Enter');
  await viewpoint(panel, 0);
  await activate(panel.getByRole('button', { name: 'Read project' }));
  await expect(panel).toBeHidden();
  await expect(page.locator('#reader article h1')).toHaveText(project.title, long);
  await expect(page).toHaveURL(viewPath(project.url));
  await expect(page.locator('#reader .post-body')).toContainText('I took one reference photo and 12 test photos.');
  const photos = page.locator('#reader.open .shelf-photos');
  await expect(photos).toBeVisible();
  const controls = photos.locator('summary');
  await expect(controls).toHaveText(['All visible', 'Cup hidden', 'Mug hidden', 'Clock gone']);
  await expect(photos.locator('details[open] summary')).toHaveText('All visible');
  for (const i of [1, 2, 3, 0]) {
    if (profile.phone) await controls.nth(i).tap();
    else await controls.nth(i).press('Enter');
    await expect(photos.locator('details[open]')).toHaveCount(1);
    await expect(photos.locator('details').nth(i)).toHaveAttribute('open', '');
    await expect(photos.locator('details[open] p')).toBeVisible();
    await expect(photos.locator('.shelf-window i')).toBeVisible({ visible: i !== 0 });
    await expect(page).toHaveURL(viewPath(project.url));
  }
  expect(errors).toEqual([]);
});

test.describe('shelf photos on the standard page', () => {
  test.use({ javaScriptEnabled: false });
  test('the four views switch without scripts or a change in the position of the caption', async ({ page, profile }) => {
    await page.goto('/portfolio/robot-scene-memory/');
    const photos = page.locator('#page .shelf-photos');
    const options = photos.locator('summary');
    const caption = photos.locator('figcaption');
    await photos.scrollIntoViewIfNeeded();
    await photos.locator('.shelf-window img').evaluate(async (image: HTMLImageElement) => {
      await Promise.all([image.decode(), document.fonts.ready]);
    });
    const offset = () => caption.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const original = await offset();
    for (const i of [1, 2, 3, 0, -1]) {
      const choice = options.nth(Math.max(0, i));
      if (profile.phone) await choice.tap();
      else await choice.press('Enter');
      await expect(photos.locator('.shelf-switch p:visible')).toHaveCount(1);
      await expect(photos.locator('details:not([open]) > p:visible')).toHaveCount(0);
      const open = photos.locator('details[open]');
      if (i >= 0) {
        await expect(open).toHaveCount(1);
        await expect(photos.locator('details').nth(i)).toHaveAttribute('open', '');
      } else {
        await expect(open).toHaveCount(0);
        await expect(photos.locator('.shelf-switch > p')).toBeVisible();
      }
      await expect(photos.locator('.shelf-window i')).toBeVisible({ visible: i > 0 });
      expect(Math.abs(await offset() - original)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});
