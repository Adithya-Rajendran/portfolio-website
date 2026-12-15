// Station screen captures and linear projection plates for the path-traced room pictures.
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2];
if (!out) throw new Error('Usage: node blender/panels.mjs <directory>');
await mkdir(out, { recursive: true });
const cameras = {};
const source = process.argv[3];
if (source) {
  for (const file of await readdir(source)) {
    if (!/^[a-z]+\.camera\.json$/.test(file)) continue;
    const info = JSON.parse(await readFile(join(source, file), 'utf8'));
    cameras[info.room] = info;
  }
}
const vite = await createServer({
  configFile: false, cacheDir: 'node_modules/.cache/panels', logLevel: 'error', server: { hmr: false, port: 0 },
  optimizeDeps: { entries: ['blender/displays.js'], noDiscovery: true, include: ['three', 'three/addons/exporters/EXRExporter.js', 'three/addons/exporters/GLTFExporter.js'] },
});
await vite.listen();
try {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ locale: 'en-US', timezoneId: 'UTC' });
    page.on('console', (msg) => { if (msg.type() === 'error') console.error(msg.text()); });
    await page.goto(new URL('/content.json', vite.resolvedUrls.local[0]).href);
    const images = await page.evaluate(async (c) => (await import('/blender/displays.js')).displays(c), cameras);
    for (const [name, data] of Object.entries(images)) {
      if (!/^[\w-]+\.(png|exr|glb)$/.test(name)) throw new Error('Invalid display name');
      const bytes = Buffer.from(data.split(',')[1], 'base64');
      await writeFile(join(out, name), bytes);
      console.log(name, bytes.length);
    }
  } finally {
    await browser.close();
  }
} finally {
  await vite.close();
}
