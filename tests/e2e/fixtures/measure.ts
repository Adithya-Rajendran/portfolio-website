// Test-only geometry and room clocks for the public browser profile.
import type { BrowserContext } from '@playwright/test';
import { join } from 'node:path';

declare global {
  interface Window {
    __qaGeometry: typeof import('./geometry.ts');
    __qaClock: () => { value: number };
  }
}

async function geometry() {
  const { build } = await import('vite');
  const bundle = await build({
    configFile: false, publicDir: false, logLevel: 'silent',
    build: {
      lib: { entry: join(import.meta.dirname, 'geometry.ts'), formats: ['iife'], name: '__qaGeometry' },
      write: false,
    },
  });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!('output' in output) || output.output.length !== 1 || output.output[0].type !== 'chunk')
    throw new Error('Expected one geometry script');
  return output.output[0].code + '\nglobalThis.__qaGeometry = __qaGeometry;';
}

let script: Promise<string> | undefined;

export async function measure(context: BrowserContext) {
  script ??= geometry();
  await context.addInitScript({ content: await script });
  await context.addInitScript(() => {
    let room: unknown, clock: { value: number } | undefined;
    window.__qaClock = () => {
      const current = window.__station?.debug?.room;
      if (current && current !== room) {
        room = current;
        clock = undefined;
        current.scene.traverse((object: any) => {
          const time = object.material?.uniforms?.uTime;
          if (!clock && typeof time?.value === 'number') clock = time;
        });
      }
      if (!clock) throw new Error('Missing room clock');
      return clock;
    };
  });
}
