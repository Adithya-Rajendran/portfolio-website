// Samples of the running site without instruments in its frame loop
import { chromium } from 'playwright';
import { ROOM_PATH, roomURL } from './roompath.mjs';
import { streamAbort } from './reqfail.mjs';
const base = process.argv[2];
const vulkan = process.env.VULKAN === '1';
const backend = vulkan ? ['--use-gl=angle','--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface'] : ['--use-angle=gl-egl'];
const browser = await chromium.launch({headless:!vulkan,args:[...backend,'--enable-gpu','--ignore-gpu-blocklist']});
try {
  const page = await browser.newPage({viewport:{width:960,height:540},reducedMotion:'no-preference'});
  const errors=[];
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>streamAbort(r) || errors.push(`${r.failure()?.errorText} ${r.url()}`));
  page.on('response',r=>{if(r.status()>=400) errors.push(`${r.status()} ${r.url()}`);});
  const sample = (delivery=false) => page.evaluate(async delivery => {
    const seen=new Map(), moved=new Set(), bent=new Set();
    let frames=0, elapsed=0, opened=false; const start=performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const {scene}=window.__lobby, nodes=new Set();
      scene.traverseVisible(o=>{
        if(!o.geometry || !o.material || !(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.visible)) return;
        for(let n=o;n && n!==scene;n=n.parent) nodes.add(n);
        if(o.isSkinnedMesh) for (const joint of o.skeleton.bones) nodes.add(joint);
      });
      for(const n of nodes){
        const tr=[...n.position,...n.quaternion,...n.scale], morph=[...(n.morphTargetInfluences||[])], prev=seen.get(n);
        if(prev && tr.some((v,i)=>Math.abs(v-prev.tr[i])>1e-7)) moved.add(n);
        if(prev && morph.some((v,i)=>Math.abs(v-prev.morph[i])>1e-7)) {
          bent.add(n);
          if(delivery && !n.isSkinnedMesh) {
            for(let p=n.parent;p;p=p.parent) if(p.name==='Catalogue drone') opened=true;
          }
        }
        seen.set(n,{tr,morph});
      }
      frames++; elapsed=performance.now()-start;
    } while(delivery ? !opened && elapsed<40000 : frames<60 && elapsed<10000);
    if(frames<2 || (delivery && !opened)) throw new Error('Expected multiple frames and, on delivery, an opening page');
    return {frames,elapsedMs:Math.round(elapsed),nodesSeen:seen.size,localTransforms:moved.size,morphing:bent.size};
  },delivery);
  for(const room of Object.keys(ROOM_PATH)){
    const u=new URL(base); u.pathname=ROOM_PATH[room];u.search=new URLSearchParams({shot:'hero',tier:1,scale:.7});
    await page.goto(roomURL(u.href));
    await page.waitForFunction(id=>window.__lobby?.mode().room===id && document.querySelector('#loader.done'),room,{timeout:120000});
    await page.waitForTimeout(600);
    const idle=await sample(); console.log(JSON.stringify({room,phase:'idle',...idle}));
    if(room==='writing'){
      await page.evaluate(()=>{const l=window.__lobby;l.setFocus(l.picks.find(p=>p.options));});
      await page.click('#ways [data-option="1"]');
      console.log(JSON.stringify({room,phase:'request to page opening',...await sample(true)}));
    }
  }
  if(errors.length) throw new Error(errors.join('\n'));
} finally { await browser.close(); }
