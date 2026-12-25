// Asynchronous replay of the sound switch with scripted audio contexts, feedback module, timers and failures.
import assert from 'node:assert/strict';
import { ts, fn, fragment } from './source.mjs';

export const soundFile='src/app/sound/control.ts';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const events=['toggle','refuse','dispose','timer','resolve','reject','late'];
const modes=['off','starting','on','unavailable'];

export async function soundReplay(source,depth=4){
  const m=fn(source.tree(soundFile),'soundSwitch');
  let w;
  class AudioContext{
    constructor(options,...rest){
      assert.equal(rest.length,0);assert.equal(JSON.stringify(options),'{"latencyHint":"interactive"}');
      if(w.refuse){w.refused++;throw new Error('No audio output');}
      this.closes=0;this.handlers=[];w.contexts.push(this);
    }
    resume(...args){assert.equal(args.length,0);return new Promise((resolve,reject)=>w.resumes.push({resolve,reject}));}
    close(...args){
      assert.equal(args.length,0);this.closes++;
      const audio=this;
      return {catch(handler,...rest){assert.equal(rest.length,0);audio.handlers.push(handler);}};
    }
  }
  const feedback={connect(audio,station,failed,...rest){
    assert.equal(rest.length,0);assert.equal(station,w.station);assert(w.contexts.includes(audio));assert.equal(typeof failed,'function');
    const link={audio,failed,stops:0,threw:w.connect==='throw'};w.links.push(link);
    if(link.threw)throw new Error('Feedback failed');
    if(w.connect==='fail')failed();
    return (...args)=>{assert.equal(args.length,0);link.stops++;};
  }};
  const globals={
    AudioContext,clearTimeout:id=>{w.timers.delete(id);},
    window:{setTimeout(f,ms,...rest){assert.equal(rest.length,0);assert.equal(ms,8000);const id=++w.next;w.timers.set(id,f);return id;}},
    require(path){assert.equal(path,'./feedback.ts');if(w.missing)throw new Error('Module missing');return feedback;},
  };
  const api=fragment([m],['soundSwitch'],globals,'',ts.ModuleKind.CommonJS);
  source.record('Sound switch replay',[m]);
  const counts={runs:0,steps:0,contexts:0,refused:0,closes:0,swallowed:0,links:0,stops:0,shown:Object.fromEntries(modes.map(k=>[k,0]))};
  async function run(missing,connect,sequence){
    w={missing,connect,refuse:false,refused:0,contexts:[],resumes:[],timers:new Map(),next:0,links:[],shows:[],station:{},rejections:0,unmounted:false};
    const sw=api.soundSwitch(w.station,mode=>{assert(modes.includes(mode));w.shows.push(mode);w.unmounted=false;});
    assert.deepEqual(Object.keys(sw),['dispose','toggle']);
    assert.equal(w.shows.length+w.contexts.length,0,'Creating the switch had an effect');
    for(const e of sequence){
      if(e==='toggle'||e==='refuse'){
        w.refuse=e==='refuse';
        const done=sw.toggle();
        w.refuse=false;
        done.then(v=>assert.equal(v,undefined),()=>{w.rejections++;});
      }else if(e==='dispose'){sw.dispose();w.unmounted=true;}
      else if(e==='timer')for(const [id,f] of Array.from(w.timers)){w.timers.delete(id);f();}
      else if(e==='resolve'||e==='reject'){
        const list=w.resumes;w.resumes=[];
        for(const r of list)if(e==='resolve')r.resolve();else r.reject(new Error('Resume refused'));
      }else w.links.at(-1)?.failed();
      await settle();
      counts.steps++;
      assert.equal(w.rejections,0,'A toggle rejected');
      const open=w.contexts.filter(a=>a.closes===0),last=w.shows.at(-1);
      for(const a of w.contexts){
        assert(a.closes<=1,'An audio context closed twice');
        for(const h of a.handlers.splice(0)){assert.equal(h(new Error('Close refused')),undefined);counts.swallowed++;}
      }
      assert(open.length<=1,'Two audio contexts stayed open');
      if(w.unmounted)assert.equal(open.length,0,'Disposal left an open context');
      else if(open.length)assert(['starting','on'].includes(last),'An open context without a live mode after '+sequence.join(' '));
      else assert(last===undefined||['off','unavailable'].includes(last),'A live mode without an open context after '+sequence.join(' '));
      for(const link of w.links){
        assert(link.stops<=1,'Feedback stopped twice');
        assert.equal(link.stops,link.threw||link.audio.closes===0?0:1,'Feedback outlived or preceded its session after '+sequence.join(' '));
      }
      if(last==='on'&&!w.unmounted)assert(w.links.some(l=>l.audio===open[0]&&!l.threw&&l.stops===0),'On without connected feedback after '+sequence.join(' '));
      assert(w.timers.size<=(last==='starting'?1:0),'A failure timer outlived its start after '+sequence.join(' '));
      assert.equal(w.shows.filter(x=>x==='starting').length,w.contexts.length,'Starting does not match the created contexts');
    }
    counts.runs++;counts.contexts+=w.contexts.length;counts.refused+=w.refused;counts.links+=w.links.length;
    counts.closes+=w.contexts.reduce((s,a)=>s+a.closes,0);counts.stops+=w.links.reduce((s,l)=>s+l.stops,0);
    for(const k of w.shows)counts.shown[k]++;
  }
  const word=n=>Array.from({length:depth},(_,i)=>events[Math.floor(n/events.length**i)%events.length]);
  for(const missing of [false,true])for(const connect of ['ok','fail','throw'])
    for(let n=0;n<events.length**depth;n++)await run(missing,connect,word(n));
  for(const k of modes)assert(counts.shown[k]>0,'The replay never showed '+k);
  assert(counts.refused>0&&counts.swallowed>0&&counts.stops>0);
  return {depth,events,...counts};
}
