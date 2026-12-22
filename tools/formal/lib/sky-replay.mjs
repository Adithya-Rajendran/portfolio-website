// Exhaust the default sky choices over two independent layer sets and compare with a monotone set model.
import assert from 'node:assert/strict';
import { textureSandbox } from './texture-sandbox.mjs';

export async function skyReplay(source){
  const a=textureSandbox(source);
  const stats={cases:0,requests:0,longest:0,failures:0,comparisons:0,snapshots:0};
  const choices=[[0,1,0],[0,1,.02],[0,2,.04]];
  const ids=[0,1,2],present=(bits,k)=>!!(bits&(1<<k));
  for(let bits=0;bits<64;bits++)for(let serial=0;serial<81;serial++){
    const views=Array.from({length:4},(_,i)=>choices[Math.floor(serial/(3**i))%3]);
    const r=a.instance(),layers=[0,1].map(tag=>({tag,u:{value:null},layer:{name:'sky'+tag+'_s',n:3,have:new Set(ids.filter(k=>present(bits,k+3*tag)))}}));
    const expected=layers.map(e=>new Set(e.layer.have)),jobs=[],observed=[];
    r.skyLayers.push(...layers);
    const queued=layers.flatMap(e=>[{entry:e,tail:e.layer.name},...ids.filter(k=>!e.layer.have.has(k)).map(k=>({entry:e,k}))]);
    r.later.push(...queued);
    let round=0;
    while(round<4){
      const [first,last,amount]=views[round];
      const wanted=amount?[first,last]:[first];
      const before=jobs.length;
      for(const [id,have] of expected.entries())for(const k of wanted)if(!have.has(k)){
        have.add(k);jobs.push([id,k]);
      }
      if(jobs.length===before)break;
      round++;
    }
    assert(round<4);
    let tick=0,scheduled=false;
    r.phases.skyAt=()=>views[tick];
    r.needLayer=(e,k)=>{
      observed.push([e.tag,k]);
      const bump=!scheduled;scheduled=true;
      return Promise.resolve().then(()=>{
        e.layer.have.add(k);
        if(bump){tick++;scheduled=false;}
      });
    };
    await r.finish();
    assert.equal(tick,round);assert.deepEqual(observed,jobs);
    assert.equal(r.rechosen,jobs.length);assert.equal(r.coverSky.ok,true);
    assert.equal(r.coverSky.at,views[round]);
    assert.deepEqual(Array.from(r.later,q=>[q.entry.tag,q.k]),queued.filter(q=>q.k==null||!expected[q.entry.tag].has(q.k)).map(q=>[q.entry.tag,q.k]));
    for(const k of ids){
      assert.equal(r.skyIn(k),expected.every(s=>s.has(k)));stats.comparisons++;
    }
    stats.cases++;stats.requests+=jobs.length;stats.longest=Math.max(stats.longest,round);
  }
  for(const stage of ['entry','scheduled','stored']){
    const r=a.instance(),failure=Error(stage);
    r.phases.skyAt=()=>[0,1,0];
    r.skyLayers.push({layer:{have:new Set()}});
    if(stage==='entry')r.pending.push(Promise.reject(failure));
    r.needLayer=async()=>{if(stage==='scheduled')throw failure;r.error=failure;};
    await assert.rejects(r.finish(),e=>e===failure);
    assert.equal(!!r.coverSky,stage==='stored');stats.failures++;
  }
  for(const dev of [false,true]){
    const env=textureSandbox(source,{DEV:dev});
    for(let pred=0;pred<8;pred++)for(let actual=0;actual<8;actual++){
      const r=env.instance(),names=['a','b','c'],textures=new Map();
      for(const [i,name] of names.entries()){
        if(present(pred,i))r.predicted.add(name);
        if(present(actual,i))r.used.add(name);
        const value={disposed:0,dispose(){this.disposed++;}};
        textures.set(name,value);
        const e={u:{value},head:true,stream:{at:i-1},split:i!==0,full:i===2};
        if(i===1)e.layer={n:1,have:new Set([0]),failed:new Set(),whole:false,parts:[1]};
        r.cache.set(name,e);r.blends.set(e,{level:1});
      }
      r.later.push({});r.refinements.push({},{});r.running=4;r.awaitingUpload=1;
      const state=r.state();
      assert.deepEqual([state.queued,state.running,state.split,state.small,state.quality.early],[3,3,2,1,1]);
      assert.deepEqual([...state.quality.resident],[1,1,0]);
      assert.deepEqual(Object.keys(state.layers),['b']);
      if(dev&&pred!==actual)assert.throws(()=>r.check(),/prediction mismatch/);
      else{
        const expected=names.filter(k=>r.predicted.has(k)&&!r.used.has(k));
        assert.deepEqual([...r.check()],expected);
        r.forget([...expected,'absent']);
        for(const [key,entry] of r.cache){
          const dropped=expected.includes(key);
          assert.equal(!!entry.dead,dropped);assert.equal(r.blends.has(entry),!dropped);
          assert.equal(!!entry.stream,!dropped);assert.equal(!!entry.head,!dropped);
          assert.equal(textures.get(key).disposed,Number(dropped));
          if(entry.layer)assert.equal(!!entry.layer.parts,!dropped);
        }
      }
      stats.snapshots++;
    }
  }
  return stats;
}
