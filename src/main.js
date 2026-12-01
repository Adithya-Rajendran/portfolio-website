// The entry of the page: the plain page without WebGL 2, or else the station and the page layer that uses it.
import { loadData } from './content/load.js';
import { params } from './engine/dev.js';
import { stayPlain } from './app/shell/plain.ts';

const WEBKIT = /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)|Edg\//.test(navigator.userAgent);

function hasWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { antialias: WEBKIT, alpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!(gl instanceof WebGL2RenderingContext)) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

async function start() {
  const data = loadData();
  data.catch(() => {});
  const layer = import('./app/main.tsx');
  layer.catch(() => {});
  const demo = params().get('ui') === 'demo' ? import('./app/components/Demo.tsx').then((m) => m.Demo) : Promise.resolve(null);
  demo.catch(() => {});
  let shell;
  try { shell = await import('./app/shell/boot.ts'); } catch (e) { return stayPlain('The station code did not load: ' + (e instanceof Error ? e.message : String(e)), 'load'); }
  await shell.boot(data, layer, demo)
    .catch((e) => stayPlain('The station did not start: ' + (e instanceof Error ? e.message : String(e)), 'load'));
}

window.stationStarted = true;
if (document.getElementById('loader')?.dataset.failed) console.warn('The entry started after the page went plain.');
else if (!hasWebGL2()) stayPlain();
else await start();
