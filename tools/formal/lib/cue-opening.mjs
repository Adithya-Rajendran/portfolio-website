// Replay of startRoom over every short sequence of frames, view changes, timer expiries and idle callbacks,
import assert from 'node:assert/strict';
import { fn, fragment } from './source.mjs';
import { evaluator } from './cue-eval.mjs';

export const openingFile='src/app/shell/opening.ts';
const events=['frame','wide','close','timer','idle'];
const code={wide:1,close:2};

export function openingReplay(source,t,model,depth=5){
  const m=fn(source.tree(openingFile),'startRoom');
  let w;
  const timers={setTimeout:(f,ms,...rest)=>w.setTimeout(f,ms,rest),clearTimeout:(id,...rest)=>{assert.equal(rest.length,0);w.timers.delete(id);}};
  const variants=[
    [1,fragment([m],['startRoom'],{...timers,requestIdleCallback:(f,options,...rest)=>w.requestIdleCallback(f,options,rest)})],
    [2,fragment([m],['startRoom'],timers)],
  ];
  source.record('Opening replay',[m]);
  const {evaluate}=evaluator(t),s=model.symbols;
  const counts={runs:0,events:0,frames:0,emissions:0,expiries:0,started:0,maxStarts:0,stillWaiting:0};
  function run(idleType,api,start,sequence){
    const later=()=>{w.later++;};
    w={time:0,next:1,timers:new Map(),idles:[],frames:new Set(),subs:new Set(),view:start,idleCalls:0,timerCalls:0,later:0,laterRuns:0,started:0,
      setTimeout(f,ms,rest){
        assert.equal(rest.length,0);assert(Number.isFinite(ms)&&ms>0);
        if(f===later){assert.equal(ms,200);this.timerCalls++;}
        const id=this.next++;this.timers.set(id,{f,at:this.time+ms,ms});return id;
      },
      requestIdleCallback(f,options,rest){
        assert.equal(rest.length,0);assert.equal(f,later);
        assert.deepEqual(Object.entries(options),[['timeout',1500]]);
        this.idleCalls++;this.idles.push(f);
      },
    };
    const station={start(...args){assert.equal(args.length,0);w.started++;},onFrame(f){w.frames.add(f);return ()=>{w.frames.delete(f);};},
      view:{get:()=>w.view,subscribe(f){w.subs.add(f);return ()=>{w.subs.delete(f);};}}};
    api.startRoom(station,later);
    assert.equal(w.started,1);
    const abstract=()=>({r:w.frames.size>0,a:[...w.timers.values()].some(x=>x.ms===4000),s:w.subs.size>0,n:w.idleCalls+w.timerCalls});
    const values=(pre,emitted=1)=>({[s.registered]:pre.r,[s.armed]:pre.a,[s.subscribed]:pre.s,[s.scheduled]:pre.n,
      [s.idleType]:idleType,[s.firstView]:code[w.view],[s.emitted]:emitted});
    const next=(o,vals)=>{const memo=new Map();return Object.fromEntries(['r','a','s','n'].map(k=>[k,evaluate(o[k],vals,memo)]));};
    const label=()=>'after '+[start,idleType===1?'idle':'no-idle',...sequence].join(' ');
    const compare=expected=>{
      assert.deepEqual(abstract(),expected,'The replay left the proved state machine '+label());
      const pick=evaluate(model.idleCallback,values(expected));
      assert.equal(w.idleCalls,pick?expected.n:0,'Unexpected requestIdleCallback use '+label());
      assert.equal(w.timerCalls,pick?0:expected.n,'Unexpected timer fallback '+label());
      assert.equal(w.later,w.laterRuns,'Later ran outside its scheduler '+label());
    };
    compare(next(model.init,values({r:false,a:false,s:false,n:0})));
    for(const e of sequence){
      const pre=abstract();
      let expected=pre;
      counts.events++;
      if(e==='frame'){
        const listeners=Array.from(w.frames);
        if(pre.r){expected=next(model.frame,values(pre));counts.frames++;}
        for(const f of listeners)f(w.time);
      }else if(e==='wide'||e==='close'){
        if(w.view!==e){
          w.view=e;
          const listeners=Array.from(w.subs);
          if(pre.s){expected=next(model.emit,values(pre,code[e]));counts.emissions++;}
          for(const f of listeners)f(e);
        }
      }else if(e==='timer'){
        const due=[...w.timers].sort(([a,x],[b,y])=>x.at-y.at||a-b)[0];
        if(due){
          const [id,{f,at,ms}]=due;
          w.timers.delete(id);w.time=Math.max(w.time,at);
          if(ms===4000){expected=next(model.timer,values(pre));counts.expiries++;}
          if(f===later)w.laterRuns++;
          f();
        }
      }else{
        const list=w.idles;w.idles=[];
        for(const f of list){w.laterRuns++;f({didTimeout:false,timeRemaining:()=>0});}
      }
      compare(expected);
    }
    const end=abstract();
    counts.runs++;counts.maxStarts=Math.max(counts.maxStarts,end.n);
    if(end.n)counts.started++;else if(end.a)counts.stillWaiting++;
  }
  for(const [idleType,api] of variants)for(const start of ['wide','close']){
    const visit=sequence=>{
      run(idleType,api,start,sequence);
      if(sequence.length<depth)for(const e of events)visit([...sequence,e]);
    };
    visit([]);
  }
  return {depth,events,...counts};
}
