// Replay every drawing and jump against the real register and inspect selection, dialog and drag effects.
import assert from 'node:assert/strict';
import { fn,fragment,local } from './source.mjs';
import { stationDocument } from './station-document.mjs';
import { sheetRegister } from './sheet-register.mjs';

function install(source,hash,supported){
  const api=stationDocument(source);
  const {document,byId,one}=api;
  const modal=byId('reader'),frame=byId('paper').parentElement;
  const steps=document.querySelectorAll('[data-step]'),adjust=document.querySelectorAll('[data-adjust]');
  const buttons=one('.drawing-list').querySelectorAll('a[data-code]'),links=document.querySelectorAll('[data-jump]');
  const location={hash},addresses=[];
  const replaceLocation=fragment=>{location.hash=fragment;addresses.push(fragment);};
  let resize;
  class ResizeObserver{
    constructor(cb){resize=cb;}
    observe(n){assert.equal(n,frame);}
  }
  const addEventListener=(type,fn)=>document.addEventListener(type,fn);
  if(!supported)modal.showModal=undefined;
  const tree=source.tree('src/station/drawings.ts');
  const {drawings}=fragment([local(tree,'el').parent.parent,fn(tree,'drawings')],['drawings'],{
    ...api,innerHeight:640,ResizeObserver,location,replaceLocation,addEventListener,
  });
  drawings();
  const preview=byId('preview');
  assert.equal(preview.events.has('click'),supported);
  assert.equal(typeof resize==='function',supported);
  assert(!one('.sheet-controls').hidden);
  return {...api,modal,frame,preview,steps,adjust,links,buttons,location,addresses,resize};
}
export function sheetReplay(source){
  const data=sheetRegister(source);
  const {rows}=data;
  let starts=0,selected=0,hashes=0,mods=0,keys=0,thresholds=0;
  function check(h,i){
    const {byId:e,buttons,modal,preview}=h,r=rows[i];
    const active=buttons.flatMap((n,k)=>n.getAttribute('aria-current')==='true'?[k]:[]);
    assert.deepEqual(active,[i]);
    assert.equal(preview.href,r.url);assert.equal(e('draft').src,r.url);assert.equal(e('open-svg').href,r.url);
    assert.equal(e('draft').alt,r.title+'. '+r.detail);
    assert.equal(e('draft-title').textContent,'AR-'+r.code+' · '+r.title);
    assert.equal(e('draft-detail').textContent,r.detail);
    assert.equal(e('drawing-pdf').href,r.path);assert.equal(e('print-sheet').href,r.path+'#page='+r.sheet);
    assert.equal(e('drawing-pdf').querySelector('span').textContent,r.book?'Crew set (PDF)':'Main set (PDF)');
    if(modal.open){
      assert.equal(e('paper').src,r.url);assert.equal(e('paper').alt,e('draft').alt);
      assert.equal(e('reader-title').textContent,'AR-'+r.code);
      assert.equal(e('paper-description').textContent,r.title+' · '+r.detail);
    }
    selected++;
  }
  const address=i=>'#ar-'+rows[i].code;
  for(const enabled of [false,true]){
    for(const [i,hash] of [...rows.map((r,i)=>[i,address(i)]),[1,''],[1,'#ar-999'],[1,'#jump'],[1,'#ar-2']]){
      const h=install(source,hash,enabled);
      check(h,i);assert.equal(h.addresses.length,0);starts++;
    }
  }
  for(const open of [false,true]){
    const h=install(source,'#ar-101',true);
    const {modal,preview,buttons,steps,links,location,addresses,document}=h;
    if(open)preview.emit('click');
    const jump=(i)=>{check(h,i);assert.equal(location.hash,address(i));};
    for(const [i,b] of buttons.entries()){
      b.emit('click');jump(i);
      for(const [j,cmd] of steps.entries()){
        if((j>1)!==open)continue;
        cmd.emit('click');jump((i+(j%2?1:29))%30);
        steps[j^1].emit('click');jump(i);
      }
      const count=addresses.length;
      location.hash=address((i+2)%30);document.emit('hashchange');jump((i+2)%30);
      for(const value of ['#ar-nope','#oops'+rows[i].code,'#ar-'+rows[i].code+'0']){
        location.hash=value;document.emit('hashchange');check(h,(i+2)%30);
      }
      assert.equal(addresses.length,count);hashes+=4;
    }
    for(const [i,j] of links.entries()){j.emit('click');jump(data.targets[i]);}
    for(const n of [buttons[0],links[0],preview])for(let flags=1;flags<32;flags++){
      const count=addresses.length;
      const {event}=n.emit('click',{ctrlKey:!!(flags&1),metaKey:!!(flags&2),shiftKey:!!(flags&4),altKey:!!(flags&8),button:flags>>4});
      assert(!event.prevented);assert.equal(modal.open,open);assert.equal(addresses.length,count);mods++;
    }
  }
  const h=install(source,'',true),{modal,preview,frame,buttons,byId:e,document,adjust}=h;
  const paper=e('paper');
  const scale=()=>parseFloat(paper.style.width)/800;
  preview.emit('click');assert(modal.open);assert.equal(h.focus(),frame);
  function checkZoom(k){
    assert(Math.abs(scale()-k)<1e-9);
    assert.equal(adjust[0].disabled,k<=1);assert.equal(adjust[1].disabled,k>=16);
    assert.equal(frame.hasAttribute('data-large'),k>1);
  }
  for(const k of [1.4,2,2.8,4,5.6,8,11.2,16,16]){adjust[1].emit('click');checkZoom(k);}
  for(const k of [11.2,8,5.6,4,2.8,2,1.4,1,1]){adjust[0].emit('click');checkZoom(k);}
  for(const key of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','=','+','-','0','a']){
    for(let bits=0;bits<16;bits++)for(const enlarged of [false,true]){
      buttons[1].emit('click');if(enlarged)adjust[1].emit('click');
      const {event}=modal.emit('keydown',{key,altKey:!!(bits&1),ctrlKey:!!(bits&2),metaKey:!!(bits&4),shiftKey:!!(bits&8)});
      const responds=!(bits&7)&&key!=='a';
      assert.equal(!!event.prevented,responds);
      const turn=responds&&!enlarged;
      check(h,turn&&key==='ArrowLeft'?0:turn&&key==='ArrowRight'?2:1);
      keys++;
    }
  }
  const point=(id,x,y=80)=>({pointerId:id,clientX:x,clientY:y,target:paper});
  document.hit=paper;
  for(const force of ['pointerup','pointercancel','lostpointercapture']){
    for(const offset of [0,3.99,4,4.01,170])for(const modifier of [true,false]){
      e('fit').emit('click');
      frame.emit('pointerdown',{...point(3,102),ctrlKey:modifier});
      frame.emit('pointermove',point(3,102+offset));
      frame.emit(force,point(3,102+offset));
      checkZoom(!modifier&&force==='pointerup'&&offset<4?3:1);
      assert(!frame.hasAttribute('data-moving'));thresholds++;
    }
  }
  e('fit').emit('click');
  frame.emit('pointerdown',point(4,80));frame.emit('pointerdown',point(9,90));frame.emit('pointermove',point(9,110));
  checkZoom(3);
  frame.emit('pointercancel',point(9,110));assert(frame.hasAttribute('data-moving'));
  frame.emit('lostpointercapture',point(4,80));assert(!frame.hasAttribute('data-moving'));
  frame.emit('wheel',{deltaY:0,clientX:0,clientY:100,deltaMode:0});checkZoom(3);
  h.resize();checkZoom(3);
  modal.querySelector('.close').emit('click');assert(!modal.open);
  h.preview.emit('click');
  frame.emit('pointerdown',point(6,100));frame.emit('pointercancel',point(6,100));document.hit=frame;
  frame.taps[0]({target:frame,clientX:50,clientY:60});assert(!modal.open);
  return {starts,selected,hashes,mods,keys,thresholds,jumps:data.targets.length,assemblies:data.parts.length};
}
