// Opt-in sound playback in the room, power saving and the matching control in Settings.
import type { Locator } from '@playwright/test';
import { attachErrorCollector, expect, test } from '../fixtures/site.ts';
import { viewPath } from '../helpers/browser.ts';

test('sounds stay off until a visitor opts in, pause when idle, and stop on mute', async ({ page, profile }) => {
  test.setTimeout(225_000);
  const errors = attachErrorCollector(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/^\/app\/feedback-.*\.js$/.test(new URL(request.url()).pathname)) requests.push(request.url());
  });
  await page.addInitScript(() => {
    const root = () => document.documentElement;
    const native = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof native>) {
      const key = this.loop ? 'data-atmospheres' : 'data-played';
      root().setAttribute(key, String(Number(root().getAttribute(key)) + 1));
      return native.apply(this, args);
    };
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        const update = () => root().setAttribute('data-audio', this.state);
        this.addEventListener('statechange', update);
        update();
      }
    };
  });
  const activate = (target: Locator) => profile.phone ? target.tap() : target.press('Enter');
  const pageState = page.locator('html');
  const button = page.locator('.audio-toggle');
  await page.goto(viewPath('/portfolio/'));
  await expect(button).toBeVisible({ timeout: 160_000 });
  await expect(button).toHaveAccessibleName('Station sounds');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(requests).toEqual([]);
  expect(await pageState.getAttribute('data-audio')).toBeNull();
  await activate(button);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(pageState).toHaveAttribute('data-played', '1');
  await expect(pageState).toHaveAttribute('data-atmospheres', '1');
  await expect(pageState).toHaveAttribute('data-audio', 'suspended', { timeout: 12_000 });
  await activate(page.locator('.label-toggle'));
  await expect(pageState).toHaveAttribute('data-played', '2');
  await expect(pageState).toHaveAttribute('data-atmospheres', '2');
  await activate(page.locator('.configure'));
  const setting = page.locator('#directory').getByRole('button', { name: 'Station sounds' });
  await expect(setting).toHaveAttribute('aria-pressed', 'true');
  await activate(setting);
  await expect(pageState).toHaveAttribute('data-audio', 'closed');
  await expect(setting).toHaveAttribute('aria-pressed', 'false');
  await activate(page.getByRole('button', { name: 'Close directory' }));
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await activate(page.locator('.label-toggle'));
  await expect(pageState).toHaveAttribute('data-played', '2');
  await expect(pageState).toHaveAttribute('data-atmospheres', '2');
  expect(requests).toHaveLength(1);
  expect(errors).toEqual([]);
});
