// Arcadia link previews for rooms, projects and posts.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { share, sharePaths } from '../src/pages/site/share.ts';

const root = join(import.meta.dirname, '..');
const [out, ...args] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tools/social.mjs OUTPUT_DIRECTORY [--portfolio] [scene=picture ...]');
const portfolio = args[0] === '--portfolio';
if (portfolio) args.shift();
const art = {
  'hidden-or-gone': ['clock', 78, 'Robot perception'],
  'dgx-spark-unified-memory-oom-hardening': ['compute', 78, 'ASUS GX10'],
  'kubernetes-on-the-nvidia-dgx-spark': ['portal', 60, 'MicroK8s'],
  'my-homelab': ['cloud', 78, 'Homelab'],
  'running-gui-apps-in-lxc-containers': ['lobby', 77, 'LXD'],
};
const sources = new Map(args.map((arg) => {
  const split = arg.indexOf('=');
  if (split < 1 || split === arg.length - 1) throw new Error('Expected scene=picture');
  return [arg.slice(0, split), arg.slice(split + 1)];
}));
const site = JSON.parse(execFileSync('python3', ['-I', '-B', join(root, 'tools/site_data.py')], { encoding: 'utf8', maxBuffer: 1 << 26 }));
if (site.error) throw new Error(site.error);
const data = (file, type) => 'data:' + type + ';base64,' + readFileSync(file).toString('base64');
const tokens = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8').replace(/url\("([^"]+)"\)/g,
  (_, font) => 'url(' + data(join(root, 'node_modules', font), 'font/woff2') + ')');
const logo = data(join(root, 'public/arcadia.svg'), 'image/svg+xml');

function card(scene, center) {
  const file = sources.get(scene) ?? join(root, 'public/arrival', scene + '-1440.webp');
  const type = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' }[extname(file)];
  if (!type) throw new Error('Unsupported picture ' + file);
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <style>
      ${tokens}
      body { margin: 0; overflow: hidden; color: var(--fg); background: var(--night); font-family: var(--display); }
      .art { position: absolute; top: 0; left: ${center}%; width: 1120px; height: 630px; object-fit: cover; transform: translateX(-50%); }
      .veil { position: absolute; inset: 0; background:
        linear-gradient(90deg, var(--night) 33%, #050d17f2 44%, #050d17bd 55%, transparent 67%),
        linear-gradient(0deg, #050d1799, transparent 23%, transparent 79%, #050d1788); }
      main { position: relative; margin-left: 64px; height: 630px; width: 640px; display: grid; grid-template-rows: 150px 1fr 150px; align-items: center; }
      header, footer { display: flex; align-items: center; }
      header { gap: 18px; font-size: 36px; letter-spacing: -.045em; font-weight: 600; }
      header img { width: 62px; margin-left: -4px; }
      h1 { margin: 0 0 0 -.04em; width: 640px; font-size: 78px; line-height: 1.015; font-weight: 615; letter-spacing: -.05em; text-wrap: balance; }
      h1 span { color: var(--cy); white-space: nowrap; }
      footer { gap: 20px; font: 500 22px/1.4 var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--cy); }
      footer::before { content: ""; width: 40px; height: 17px; transform: skew(-28deg); margin-left: 4px;
        background: repeating-linear-gradient(90deg, var(--am) 0 5px, transparent 5px 12px); }
      time { color: #c3d7e7; }
      time::before { content: "/"; color: #668799; margin-right: 20px; }
    </style>
    <body>
      <img class="art" src="${data(file, type)}">
      <div class="veil"></div>
      <main>
        <header><img src="${logo}"><span></span></header>
        <h1></h1>
        <footer><span>Field notes</span><time></time></footer>
      </main>
    </body></html>`;
}

async function render(page, post, preview) {
  const [scene, center, accent] = preview
    ? [preview.scene, preview.scene === 'portal' ? 60 : preview.scene === 'wheel' ? 81 : preview.scene === 'sight' ? 75 : 78, preview.accent]
    : art[post.slug] ?? ['writing', 78];
  await page.setContent(card(scene, center));
  await page.evaluate(async ({ title, name, published, mark, tag, section }) => {
    document.querySelector('header span').textContent = name;
    if (tag) document.querySelector('footer span').textContent = tag;
    document.querySelector('time').textContent = section ?? new Date(published).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
    const h = document.querySelector('h1');
    for (const [i, chunk] of title.split(mark).entries()) {
      if (i) h.appendChild(document.createElement('span')).textContent = mark;
      const adjusted = tag ? chunk.replace(/(memory|server)-/g, '$1\u2011').replace(/^A /, 'A\u00a0').replace(', a ', ', a\u00a0') : chunk;
      h.append(adjusted.replaceAll('ASUS GX10 GPU', 'ASUS\u00a0GX10\u00a0GPU'));
    }
    await Promise.all([...document.images].map((img) => img.decode()));
    await document.fonts.ready;
    if ([...document.fonts].some((font) => font.status !== 'loaded')) throw new Error('Check the station fonts');
    for (let size = tag && title.length < 24 ? 98 : 78; size >= 56; size -= 2) {
      h.style.fontSize = size + 'px';
      if (h.scrollHeight <= 330 && h.scrollWidth <= 640) return;
    }
    throw new Error('Title does not fit ' + title);
  }, { title: preview?.title ?? post.title, name: preview?.header ?? site.profile.name, published: post.published, mark: accent,
    tag: preview?.tag, section: preview?.mark });
  const image = await page.screenshot({ type: 'jpeg', quality: 94 });
  const file = preview?.file ?? createHash('sha1').update(image).digest('hex') + '-1200x630.jpg';
  writeFileSync(join(out, file), image);
  console.log(post.slug, file);
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, offline: true });
  if (portfolio) {
    for (const path of sharePaths) await render(page, { slug: path }, share(path, site.profile.name));
    for (const p of site.projects) await render(page, p, share('/portfolio/' + p.slug + '/', site.profile.name, p.title));
  } else for (const post of site.posts) await render(page, post);
} finally {
  await browser.close();
}
