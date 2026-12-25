// Run the real station module against the in-memory static page with offline local dependencies.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync}from'node:fs';
import {resolve,join}from'node:path';
import {fileURLToPath}from'node:url';
import {gunzipSync}from'node:zlib';
import {chromium}from'playwright';
import {Source,ts,hash}from'../lib/source.mjs';
import {documents}from'../lib/page-schema.mjs';
import { defaultSite } from '../lib/layout.mjs';

const home=fileURLToPath(new URL('../',import.meta.url));
const site=resolve(process.argv.slice(2).find(x=>!x.startsWith('--'))??defaultSite);
const s=new Source(site);
const {build,record}=documents(s);
const recordNew=process.argv.includes('--record');
const origin='https://station.invalid';
const paths=new Map();
const importMap=JSON.stringify({imports:{three:'/vendor/build/three.module.js','three/addons/':'/vendor/examples/jsm/'}});
const content=build.pages.get('/station/').html.replace('<head>','<head><script type="importmap">'+importMap+'</script>');
const body=(text,contentType)=>({body:text,contentType});
paths.set('/station/',body(content,'text/html; charset=utf-8'));
paths.set('/station/arcadia.glb',body(s.asset('public/station/arcadia.glb'),'model/gltf-binary'));
const packed=s.asset('public/station/arcadia.glb.gz');
assert(gunzipSync(packed).equals(s.asset('public/station/arcadia.glb')));
paths.set('/station/arcadia.glb.gz',body(packed,'application/gzip'));
paths.set('/content.json',body(s.read('public/content.json'),'application/json'));
const styles=['src/styles/tokens.css','src/styles/reader-nav.css','src/styles/keys.css','src/station/viewer.css','src/station/guide.css'];
for(const path of styles){
  const stylesheet=s.read(path).replace(/url\("(@fontsource[^"]+\.woff2)"\)/g,(_,font)=>{
    assert(/^@fontsource(?:-variable)?\/[a-z-]+\/files\/[a-z0-9-]+\.woff2$/.test(font));
    paths.set('/'+font,body(readFileSync(join(home,'node_modules',font)),'font/woff2'));
    return 'url("/'+font+'")';
  });
  paths.set('/'+path,body(stylesheet,'text/css'));
}
const modules=['station/main.ts','station/figures.ts','station/orbit.ts','station/surface.ts','station/layoutPins.ts','station/drawings.ts','glb.ts',
  'content/locations.ts','content/navigation.ts','content/reader.js','content/images.ts','content/load.js','content/reading-place.ts','app/routes/history.ts','tap.ts'];
for(const path of modules){
  const result=ts.transpileModule(s.read('src/'+path),{fileName:path,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(result.diagnostics.length,0);
  paths.set('/src/'+path,body(result.outputText,'text/javascript'));
}
const vendor=['build/three.module.js','build/three.core.js','examples/jsm/controls/OrbitControls.js','examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/libs/meshopt_decoder.module.js','examples/jsm/utils/BufferGeometryUtils.js'];
for(const key of vendor)paths.set('/vendor/'+key,body(readFileSync(join(home,'node_modules/three',key)),'text/javascript'));

const channel=process.env.ARCADIA_CHANNEL??'msedge',flags=(process.env.ARCADIA_BROWSER_FLAGS??'').split(' ').filter(Boolean);
const browser=await chromium.launch({channel,headless:true,args:['--disable-background-networking','--disable-sync',...flags]});
try{
  const viewport={width:320,height:568};
  const page=await browser.newPage({viewport,deviceScaleFactor:1,offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  const errors=[],misses=new Set(),requested=new Set();
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,250));});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&paths.has(url.pathname)){
      requested.add(url.pathname);return route.fulfill(paths.get(url.pathname));
    }
    if(['script','stylesheet','font','fetch','xhr'].includes(route.request().resourceType()))misses.add(url.pathname);
    return route.fulfill({status:404,body:''});
  });
  await page.goto(origin+'/station/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  await page.locator('[data-inspect]').click();
  await page.waitForFunction(()=>document.querySelector('#inspector').hasAttribute('data-ready')||document.querySelector('#progress').textContent.includes('unavailable'));
  assert(await page.locator('#inspector').getAttribute('data-ready')!==null,'Inspector unavailable');
  await page.locator('[data-pin="A02"]:visible').waitFor();
  const measurements=await page.evaluate(async()=>{
    await document.fonts.ready;
    const stage=document.querySelector('#orbit-stage').getBoundingClientRect();
    const pins=Array.from(document.querySelectorAll('[data-pin]'),e=>{
      const p=e.getBoundingClientRect();
      return {id:e.dataset.pin,minimum:getComputedStyle(e).minWidth,padding:getComputedStyle(e).paddingLeft,w:p.width,h:p.height,
        x:p.left-stage.left+p.width/2,y:p.top-stage.top+p.height/2,gap:p.left-stage.left};
    });
    return {width:stage.width,height:stage.height,dpr:devicePixelRatio,fonts:[...document.fonts].map(f=>[f.family,f.status]),pins};
  });
  assert.deepEqual(errors,[]);assert.deepEqual([...misses],[]);
  const a02=measurements.pins.find(p=>p.id==='A02');
  console.log(channel,browser.version(),viewport,a02);
  assert.equal(a02.minimum,'48px');assert.equal(a02.x,31);
  assert(a02.gap<7&&a02.w>48);
  const image=await page.screenshot({type:'png',animations:'disabled'});
  const siteFiles=[...styles,...modules.map(k=>'src/'+k),'public/content.json'];
  const inputs=Object.fromEntries(siteFiles.map(p=>[p,hash(s.read(p))]));
  const resources=Object.fromEntries([...requested].filter(p=>/^\/(?:@fontsource|vendor)/.test(p)).sort()
    .map(p=>[p.slice(1).replace(/^vendor\//,'three/'),hash(paths.get(p).body)]));
  assert(Object.keys(resources).filter(path=>path.endsWith('woff2')).length>=2);
  const evidence={channel,browser:browser.version(),viewport,measurements,inputs,resources,
    html:record.html['/station/'].digest,model:record.assets['public/station/arcadia.glb'],compressed:hash(packed),screenshot:hash(image)};
  const file=join(home,'lib/label-measurement.json');
  if(recordNew){
    writeFileSync(file,JSON.stringify(evidence,null,2)+'\n');
    writeFileSync(join(home,'lib/inspector.png'),image);
  }else{
    const {browser:version,channel,screenshot:_screenshot,...known}=JSON.parse(readFileSync(file));
    const {browser:_browser,channel:_channel,screenshot:_picture,...current}=evidence;
    assert.deepEqual(current,known,'Different browser measurements or site inputs');
    console.log('Reproduced the recorded label measurements and inputs from '+channel+' '+version);
  }
}finally{await browser.close();}
