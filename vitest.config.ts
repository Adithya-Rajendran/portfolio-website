// Vitest configuration: the unit tests in Node, and the component tests of the page layer in Chromium when the command names the component project.
import solid from '@solidjs/vite-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, type TestProjectInlineConfiguration } from 'vitest/config';

const named = /(^| )--project[ =]component( |$)/.test(process.argv.slice(2).join(' '));

const component: TestProjectInlineConfiguration = {
  cacheDir: process.env.VITE_CACHE_DIR,
  plugins: [solid()],
  optimizeDeps: { exclude: ['@ui-sdk/core'] },
  test: {
    name: 'component',
    include: ['src/**/*.test.tsx'],
    globalSetup: ['src/app/components/article/pages.setup.ts'],
    fileParallelism: false,
    browser: { enabled: true, provider: playwright(), headless: true, instances: [{ browser: 'chromium' }] },
  },
};

export default defineConfig({
  test: {
    projects: [
      { plugins: [solid()], test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts'] } },
      ...(named ? [component] : []),
    ],
  },
});
