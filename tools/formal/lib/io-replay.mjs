// Drive the website's loader and retry code against deterministic timers and decoder callbacks.
import assert from 'node:assert/strict';
import { image, textureSandbox } from './texture-sandbox.mjs';

export async function ioReplay(source){
  const history=[],timers=new Map(),drops=[],limits=[];
  let current=[],serial=0,init=0;
  const nav={hardwareConcurrency:4,connection:{}};
  class Loader {
    setTranscoderPath(path){assert.equal(path,'vendor/basis/');return this;}
    setWorkerLimit(size){limits.push(size);return this;}
    detectSupport(r){this.renderer=r;return this;}
    init(){init++;}
  }
  const requests=[];
  let schedule=[],abort;
  const globals={KTX2Loader:Loader,navigator:nav,
    performance:{getEntriesByType:()=>[],getEntriesByName:(_,kind)=>{assert.equal(kind,'resource');if(current instanceof Error)throw current;return current;},now:()=>10},
    smallKTX2(buf,n){drops.push(n);return buf;},
    setTimeout(resume,delay){
      history.push(delay);
      const id=++serial;timers.set(id,resume);
      queueMicrotask(()=>{if(abort)abort();else timers.get(id)?.();});
      return id;
    },
    clearTimeout(id){assert(timers.delete(id));},
    async fetch(url,{signal,priority}){
      assert(!signal.aborted);requests.push({url,priority});
      const op=schedule.shift();
      if(op==='reject')throw new Error('connection');
      return {url,ok:op!=='http',status:429,body:null,async arrayBuffer(){
        if(op==='body')throw new Error('bad body');
        return new Uint8Array([1,2,3,4,5,6,7,8]).buffer;
      }};
    }};
  const kit=textureSandbox(source,globals);
  let origins=0;
  for(const startTime of [9,10,11])for(const decodedBodySize of [7,8,9])for(const transferSize of [-1,0,4]){
    current=[{startTime:10,decodedBodySize:8,transferSize:0},{startTime,decodedBodySize,transferSize}];
    const expected=startTime<10||decodedBodySize!==8||transferSize<0?'unknown':transferSize?'network':'cache';
    assert.equal(kit.transferOrigin('x',8,10),expected);origins++;
  }
  for(current of [[],new Error('no timeline')]){
    assert.equal(kit.transferOrigin('x',8,10),'unknown');origins++;
  }
  current=[{startTime:10,decodedBodySize:8,transferSize:5}];
  for(nav.connection of [undefined,null,0,{},true,'none',{saveData:false},{saveData:true}]){
    assert.equal(kit.saveData(),nav.connection?.saveData===true);
  }
  nav.connection={};
  for(const e of [null,undefined,false,'text',new Error('example'),{message:0},{message:''},{message:null}]){
    assert.equal(kit.why(e),e?.message??e);
  }
  for(const compact of [false,true])for(nav.hardwareConcurrency of [undefined,0,1,2,3,4,6,8,9,16,64]){
    const api=textureSandbox(source,globals);api.state.compact=compact;
    const loader=api.startKTX2(api.renderer);
    assert.equal(loader.renderer,api.renderer);
    const n=Math.max(1,Math.min(compact?3:8,(nav.hardwareConcurrency||4)-1));
    assert.equal(limits.at(-1),n);
    api.state.compact=!compact;
    assert.equal(api.startKTX2({}),loader);
  }
  assert.equal(init,44);assert.equal(limits.length,22);
  let retries=0,failed=0;
  const info={v:97,tex_stream:{map:[17,1,3,0],extra:[17,4,4,0]},tex_mobile:{map:[9,0,2,0]}};
  for(const streaming of [false,true])for(const mode of ['http','reject','body'])for(let n=0;n<=4;n++){
    const r=kit.instance(info),stats=[];
    r.streaming=streaming;r.policy.end=(bytes,_,origin)=>stats.push([bytes,origin]);
    requests.length=history.length=0;schedule=Array(n).fill(mode);
    const delivery=r.fetchBytes('map');
    if(n<4){
      assert.deepEqual([...new Uint8Array(await delivery)],[2,3,4]);
      assert.deepEqual([...new Uint8Array(await r.fetchBytes('extra'))],[5,6,7,8]);
      assert.deepEqual(stats.at(-1),[8,'network']);
    }else{
      await assert.rejects(delivery);
      await assert.rejects(r.fetchBytes('extra'),/Unavailable texture bundle 17/);
      failed++;
    }
    assert.equal(requests.length,Math.min(n+1,4));
    assert.equal(stats.length,requests.length);
    for(const pair of stats.slice(0,n))assert.deepEqual(pair,[0,'unknown']);
    for(const item of requests)assert.deepEqual(item,{url:'assets/lobby/tex/stream-17.ktx2?v=97',priority:streaming?'low':'auto'});
    assert.deepEqual(history,[500,1000,2000].slice(0,n));assert(!timers.size);
    const before=kit.logs.progress.length;r.dispose();r.progress.modelReady();
    assert.equal(kit.logs.progress.length,before);
    retries++;
  }
  for(let n=0;n<3;n++){
    const r=kit.instance();
    schedule=['reject','http','body'];
    abort=()=>{if(history.length===n+1)r.dispose();else [...timers.values()][0]();};
    requests.length=history.length=0;
    await assert.rejects(r.fetchBytes('a'),/room was left/);
    assert.equal(requests.length,n+1);assert(!timers.size);
  }
  abort=null;schedule=[];
  for(kit.state.compact of [true,false]){
    const r=kit.instance({tex_mobile:info.tex_mobile});
    const bytes=await r.fetchBytes('map');
    assert.equal(bytes.byteLength,r.compact?2:8);
    assert.equal(requests.at(-1).url,r.compact?'assets/lobby/tex/mobile-9.bin?v=0':'assets/lobby/tex/map.ktx2?v=0');
    const first=new Error('first');r.fail('a',first);r.fail('b',new Error('last'));
    assert.equal(r.error.cause,first);
  }
  let decodes=0;
  for(const gone of [false,true])for(const drop of [0,1,4])for(const trusted of [true,false])
    for(const mode of ['ok','rgba','throw','reject']){
      let calls=0;
      const r=kit.instance({},{parse(_,ok,no){
        calls++;
        if(mode==='throw')throw new Error('decoder');
        if(mode==='reject')return no(new Error('rejected'));
        ok(image(1,mode==='rgba'));
      }});
      r.policy.rgba=trusted;drops.length=0;
      if(gone)r.dispose();
      const response=r.parse(new ArrayBuffer(8),drop);
      if(gone||mode==='throw'||mode==='reject')await assert.rejects(response);
      else assert((await response).isCompressedTexture);
      assert.equal(r.policy.rgba,trusted||(!gone&&mode==='rgba'));
      assert.deepEqual(drops,!gone&&drop?[drop]:[]);
      assert.equal(calls,gone?0:1);decodes++;
    }
  let prepared=0;
  for(kit.state.early of [false,true])for(const start of [false,true])for(const detail of [0,1,2])for(const len of [1,3]){
    const names=Array.from({length:len},(_,k)=>'phase'+k),index={};
    for(const name of names){
      const head=start?2:0;
      if(start)index[name+'.start']=[0,0,2,3];
      index[name]=[0,head,4-head,detail];
      if(detail)index[name+'.mid']=[0,4,2,detail-1];
      if(detail===2)index[name+'.tail']=[0,6,2,0];
    }
    const bytes=[];
    const r=kit.instance({tex_stream:index},{parse(buf,ok){bytes.push([...new Uint8Array(buf)]);ok(image());}});
    const entry={};r.prepare(entry,names);
    const small=kit.state.early&&len===1&&start;
    assert.equal(!!entry.split,!!(start||detail));
    if(entry.split)assert.equal(entry.stream.at,small?-1:0);
    drops.length=0;
    await Promise.all(names.map((name,k)=>r.loadLayer(entry,name,k)));
    for(const data of bytes)assert.deepEqual(data,small?[1,2]:[1,2,3,4]);
    assert.equal(bytes.length,len);
    assert.deepEqual(drops,small?[3]:detail?Array(len).fill(detail):[]);
    prepared++;
  }
  return {prepared,origins,loaders:limits.length,init,retries,failed,aborts:3,decodes};
}
