// The entry of the page: the plain page without WebGL 2, or else the station, the legacy shell and the page layer that use it.
import { loadData } from './content/load.js';
import { showFailure, stayPlain } from './legacy-shell/plain.js';
import { anyDrawn, drawn, wantsPage } from './app/regions.ts';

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
  const early = anyDrawn() ? import('./app/main.tsx') : null;
  early?.catch(() => {});
  async function mount(station, ui, page) {
    if (!wantsPage(ui)) return null;
    const [layer, demo] = await Promise.all([early ?? import('./app/main.tsx'), ui === 'demo' ? import('./app/components/Demo.tsx') : null]);
    return layer.mount(document.getElementById('app'), { station, page, demo: demo?.Demo ?? null, content: page.content });
  }
  let shell;
  try { shell = await import('./legacy-shell/shell.js'); } catch (e) { return stayPlain('The station code did not load: ' + (e instanceof Error ? e.message : String(e)), 'load'); }
  await shell.boot({ stayPlain, showFailure }, data, { drawn, mount })
    .catch((e) => stayPlain('The station did not start: ' + (e instanceof Error ? e.message : String(e)), 'load'));
}

if (!hasWebGL2()) stayPlain();
else await start();
