// Original event listeners on native EventTargets with a deterministic timer queue and controlled DOM state.
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { ts, local, fragment, fn } from './source.mjs';

function send(target,type,data={}){
  const e=new Event(type,{cancelable:true});
  const fields={isPrimary:true,button:0,buttons:1,pointerId:1,pointerType:'mouse',clientX:0,clientY:0,
    altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,
    deltaX:0,deltaY:0,deltaMode:0,timeStamp:0,...data};
  for(const [k,value] of Object.entries(fields))Object.defineProperty(e,k,{value});
  if(data.blocked)e.preventDefault();
  target.dispatchEvent(e);
  return e;
}

function tapCases(api){
  const el=new EventTarget(),ac=new AbortController();
  let count=0,cases=0;
  api.onTap(el,()=>{count++;},ac.signal);
  for(let mask=0;mask<2048;mask++){
    const flag=i=>!!(mask&(1<<i));
    const prior=count;
    send(el,'pointerdown',{isPrimary:!flag(0),button:+flag(1),altKey:flag(2),ctrlKey:flag(3)});
    send(el,'pointermove',{pointerId:flag(4)?2:1,clientX:flag(5)?6.01:6});
    if(flag(6))send(el,'pointercancel');
    send(el,'click',{metaKey:flag(7),shiftKey:flag(8),clientY:flag(9)?6.01:6,blocked:flag(10)});
    send(el,'click');
    assert.equal(count,prior+Number(mask===0));
    cases++;
  }
  ac.abort();
  for(const name of ['click','pointerdown','pointermove','pointercancel'])assert.equal(getEventListeners(el,name).length,0);
  return cases;
}

function setup(source,still){
  const canvas=new EventTarget(),window=new EventTarget(),document=new EventTarget();
  const classes=new Set(),pending=new Map(),events=[];
  const state={x:0,still,usable:true,plain:false,tap:true,captureError:false};
  let serial=0;
  canvas.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)};
  canvas.setPointerCapture=i=>{events.push(['capture',i]);if(state.captureError)throw Error('capture');};
  document.hidden=true;
  const globals={AbortController,document,innerWidth:1440,innerHeight:900,devicePixelRatio:1.5,reducedMotion:()=>still,
    addEventListener:window.addEventListener.bind(window),setTimeout(cb,ms){assert.equal(ms,160);pending.set(++serial,cb);return serial;},
    clearTimeout:k=>pending.delete(k)};
  const sourceNodes=source.tree('src/tap.ts').statements.filter(n=>!ts.isImportDeclaration(n));
  const wire=fn(source.tree('src/app/shell/input.ts'),'wireInput');
  const {wireInput,onTap}=fragment([...sourceNodes,wire],['wireInput','onTap'],globals);
  const log=name=>(...args)=>events.push([name,...args]);
  let notify;
  const focused={subscribe(cb){notify=cb;},get(){return {rotatable:state.rotatable};}};
  const methods=['setHidden','tap','orbit','tilt','resize','pointer','pointerGone'];
  const api=wireInput({focused,...Object.fromEntries(methods.map(k=>[k,log(k)]))},canvas,{tap:()=>state.tap,plain:()=>state.plain});
  const {TURN}=fragment([local(source.tree('src/engine/turn.js'),'TURN').parent.parent],['TURN']);
  const turn={feel:TURN,usable:()=>state.usable,moving:()=>state.moving,grip:()=>100,
    grab:()=>{log('grab')();return state.x;},angle:()=>state.x,drag:x=>{log('drag')(x);state.x=x;},release:log('release'),step:log('step')};
  return {window,document,canvas,api,onTap,notify,state,turn,classes,pending,events,
    event:k=>events.filter(e=>e[0]===k),tick(){for(const [id,fn] of pending){pending.delete(id);fn();}}};
}

function installCycles(source,stats){
  for(const still of [false,true]){
    const p=setup(source,still),{window,canvas,document,api,turn,pending,events,classes,event,notify,state}=p;
    if(!still)stats.taps=tapCases(p);
    assert.deepEqual(events,[['setHidden',true]]);
    document.hidden=false;send(document,'visibilitychange');
    assert.deepEqual(events.at(-1),['setHidden',false]);
    api.size();send(window,'resize');
    assert.equal(event('resize').length,2);
    assert.deepEqual(event('resize')[0],['resize',1440,900,1.5]);
    send(window,'deviceorientation',{gamma:0,beta:0});
    send(window,'deviceorientation',{gamma:null,beta:12});
    assert.deepEqual(event('tilt'),[['tilt',0,0]]);
    const types=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','wheel'];
    const counts=()=>types.map(k=>getEventListeners(canvas,k).length),original=counts();
    for(let i=0;i<64;i++){
      const close=api.turning(turn);
      assert.deepEqual(counts(),original.map(x=>x+1));
      assert(classes.has('turns'));
      events.length=0;
      send(canvas,'wheel',{deltaX:80});send(canvas,'wheel',{deltaX:80});
      assert.equal(pending.size,1);
      if(still)assert.deepEqual(event('step'),[['step',1]]);
      else assert.equal(event('drag').length,2);
      send(canvas,'pointerdown');
      close();close();
      assert.deepEqual(counts(),original);
      assert.equal(pending.size,0);assert(!classes.has('turns'));
      send(canvas,'pointermove',{clientX:12});
      assert(!send(canvas,'wheel',{deltaX:120}).defaultPrevented);
      p.tick();assert.equal(event('release').length,0);
      stats.disconnects++;
    }
    for(const end of types.slice(2,5))for(const capture of [false,true])for(const move of [0,6,6.01,23]){
      events.length=0;
      state.rotatable=true;state.captureError=capture;
      notify({rotatable:true});
      assert(classes.has('rotatable'));
      send(canvas,'pointerdown');
      send(canvas,'pointermove',{pointerId:2,clientX:100});
      assert.equal(event('orbit').length,0);
      send(canvas,'pointermove',{clientX:move});
      const drag=move>6;
      assert.equal(event('orbit').length,+drag);
      assert.equal(classes.has('revolving'),drag);
      if(drag)assert.equal(event('orbit')[0][1],-move*(3/900));
      send(canvas,end);
      assert(!classes.has('revolving'));
      send(canvas,'click');
      assert.equal(event('tap').length,0);
      notify(null);
      assert(!classes.has('rotatable'));
      stats.orbits++;
    }
    state.rotatable=false;
  }
}

function drags(source,stats){
  for(const end of ['pointerup','lostpointercapture','pointercancel'])for(const hold of [false,true])for(const cancel of [false,true]){
    const p=setup(source,false),{canvas,api,turn,state,event,events,window}=p;
    const close=api.turning(turn);
    state.moving=hold;state.captureError=cancel;
    for(const step of [0,6,7,30])for(const dy of [0,6,13,30]){
      events.length=0;
      send(canvas,'pointerdown');
      send(canvas,'pointermove',{clientX:step,clientY:dy});
      const accepted=Math.hypot(step,dy)>6&&Math.abs(step)>=Math.abs(dy);
      assert.equal(event('drag').length,+accepted);
      send(window,'deviceorientation',{gamma:2,beta:3});
      assert.equal(event('tilt').length,Number(!accepted));
      send(canvas,end,{pointerId:8});
      if(accepted)assert.equal(event('release').length,0);
      send(canvas,end);
      assert.equal(event('release').length,Number(hold||accepted));
      if(hold||accepted)assert.equal(event('release')[0][1],0);
      send(canvas,'click',{clientX:step,clientY:dy});
      const tap=!hold&&Math.hypot(step,dy)<=6&&end!=='pointercancel';
      assert.equal(event('tap').length,+tap);
      stats.drags++;
    }
    for(const dt of [0,8,9,50,101])for(const age of [0,99,100,101]){
      events.length=0;
      send(canvas,'pointerdown');send(canvas,'pointermove',{clientX:20,timeStamp:12});
      send(canvas,'pointermove',{clientX:45,timeStamp:12+dt});
      send(canvas,end,{timeStamp:12+dt+age});
      const [[,velocity]]=event('release');
      assert(Math.abs(velocity-(dt>8&&age<100 ? .25/(dt/1000):0))<1e-8);
      stats.velocityCases++;
    }
    close();
  }
}

function wheels(source,stats){
  for(const still of [false,true]){
    const p=setup(source,still),{api,canvas,state,turn,event,pending,events}=p;
    for(const dx of [-130,-1,0,1,130])for(const dy of [0,12,-130])for(const mode of [0,1,2])for(let mask=0;mask<8;mask++){
      const close=api.turning(turn);
      const shift=!!(mask&1);state.plain=!!(mask&2);state.usable=!!(mask&4);
      state.x=0;events.length=0;
      const input=(Math.abs(dx)>Math.abs(dy)?dx:shift?dy:0)*[1,33,1440][mode];
      const result=send(canvas,'wheel',{deltaX:dx,deltaY:dy,deltaMode:mode,shiftKey:shift});
      const consume=Boolean(input)&&!state.plain;
      const move=consume&&state.usable;
      assert.equal(result.defaultPrevented,consume);
      assert.equal(pending.size,+move);
      p.tick();
      if(!move)assert.equal(events.length,0);
      else if(still){
        const n=Math.trunc(input/100);
        assert.deepEqual(event('step'),n?[['step',Math.sign(n)]]:[]);
      }else{
        assert.equal(state.x,-input*.005);
        assert.deepEqual(event('release'),[['release',0,-Math.sign(input)*.5]]);
      }
      close();stats.wheels++;
    }
  }
}

export function clientReplay(source){
  const stats={taps:0,disconnects:0,orbits:0,drags:0,velocityCases:0,wheels:0};
  installCycles(source,stats);drags(source,stats);wheels(source,stats);
  return stats;
}
