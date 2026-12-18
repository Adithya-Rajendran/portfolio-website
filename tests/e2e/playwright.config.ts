// Playwright configuration for the end-to-end specs
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { exclusions, live } from './suite.mjs';
import { GPU_ARGS } from './helpers/browser.ts';

const E2E_DIR = import.meta.dirname;
const ROOT = path.resolve(E2E_DIR, '../..');
const port = process.env.PORT || '8080';
const origin = process.env.ORIGIN || `http://127.0.0.1:${port}`;
const outputDir = process.env.PLAYWRIGHT_OUTPUT_DIR || path.join(ROOT, 'test-results');
const reportDir = process.env.PLAYWRIGHT_HTML_REPORT || path.join(ROOT, 'playwright-report');

const omitted = exclusions(process.env.ARCADIA_QA_PHASE, live);
const ENGINE_SPECS = /.*(holograms|interactions|keyboard|view)\.spec\.ts/;
const DESKTOP_ONLY_SPECS = /.*(errs|endpoints|keyboard|page|plaincheck|plainpage|view)\.spec\.ts/;

export default defineConfig({
  testDir: './specs',
  outputDir,
  testIgnore: omitted,
  timeout: 240_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ['list'],
    [path.join(E2E_DIR, 'reporter.mjs')],
    ['html', { outputFolder: reportDir, open: 'never' }],
  ],
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'smoke-firefox',
      testMatch: ENGINE_SPECS,
      use: {
        browserName: 'firefox',
        launchOptions: process.env.FIREFOX_WEBGL === '1' ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {},
        viewport: { width: 1280, height: 720 },
        headless: !process.env.DISPLAY,
      },
    },
    {
      name: 'smoke-webkit',
      testMatch: ENGINE_SPECS,
      use: {
        browserName: 'webkit',
        viewport: { width: 1280, height: 720 },
      },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
        permissions: ['clipboard-read', 'clipboard-write'],
        launchOptions: { args: GPU_ARGS },
      },
    },
    {
      name: 'phone',
      testIgnore: [DESKTOP_ONLY_SPECS, ...omitted],
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        permissions: ['clipboard-read', 'clipboard-write'],
        launchOptions: { args: GPU_ARGS },
      },
    },
    {
      name: 'reduced',
      testIgnore: [DESKTOP_ONLY_SPECS, ...omitted],
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
        reducedMotion: 'reduce',
        permissions: ['clipboard-read', 'clipboard-write'],
        launchOptions: { args: GPU_ARGS },
      },
    },
  ],
  webServer: process.env.ORIGIN
    ? undefined
    : {
        command: `node "${path.join(E2E_DIR, 'serve.mjs')}"`,
        url: `${origin}/content.json`,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
