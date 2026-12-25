// Compare every raw room's material bindings with predicted names, then stream deterministic mip bytes.
import assert from 'node:assert/strict';
import { ts, fragment, hash } from './source.mjs';
import { roomPlan, packFixture } from './packed.mjs';
import { textureSandbox, image, waitJobs } from './texture-sandbox.mjs';
import { materialKit, readModel, dress } from './material-kit.mjs';

function checkDecode(buffer,jobs,trace){
  const bytes=new Uint8Array(buffer),view=new DataView(buffer);
  const levels=view.getUint32(40,true),drop=13-levels;
  assert(levels>0&&levels<=13);
  assert.equal(view.getUint32(20,true),4096>>drop);
  assert.equal(view.getUint32(24,true),4096>>drop);
  let id;
  for(let i=0;i<levels;i++){
    const at=Number(view.getBigUint64(80+24*i,true));
    assert.equal(view.getBigUint64(88+24*i,true),16n);
    assert(at+16<=bytes.length);
    id??=bytes[at];assert(id>=1&&id<=jobs.length);
    assert.equal(bytes[at],id);assert.equal(bytes[at+1],drop+i);
  }
  trace.push([jobs[id-1],drop]);
  return image(levels,false,id);
}
export async function packedReplay(source,names){
  const kit=materialKit(source);
  const nodes=path=>source.tree(path).statements.filter(n=>!ts.isImportDeclaration(n));
  const mini=nodes('src/engine/ktx2small.js'),{smallKTX2}=fragment(mini,['smallKTX2']);
  const phases=nodes('src/engine/room/phases.ts');
  source.record('Mip subset and phase fixtures',[...mini,...phases]);
  const configs=['normal','still','manual'].map(key=>{
    const q=key==='manual'?{roll:120}:{},uTime={value:26};
    const {Phases}=fragment(phases,['Phases'],{Q:new Set(Object.keys(q)),num:(k,d)=>q[k]??d,reducedMotion:()=>key==='still',uTime});
    return {key,Phases,uTime};
  });
  const plans=[],rows=[],runs=[];
  for(const name of names){
    const {info,plan}=roomPlan(source,name),{files,index,probe,indexDigest}=packFixture(plan);
    const model=await readModel(source,name);
    plans.push({...plan,indexDigest,streams:files.length,spans:Object.keys(index).length});
    info.tex_stream=index;
    for(const live of [true,false])for(const {key,Phases,uTime} of configs){
      const fetches=[],decoded=[];
      const api=textureSandbox(source,{smallKTX2,uTime,B:kit.B,DEV:true,fetch:async url=>{
        assert(url.startsWith('assets/'+name+'/tex/'));
        const file=url.split('/').at(-1).split('.')[0];
        const data=file==='probe_c'?probe:files[Number(file.replace('stream-',''))];
        assert(data,'Unexpected file '+file);fetches.push(file);
        return {ok:true,body:null,url,arrayBuffer:async()=>data.slice().buffer};
      }});
      api.state.early=key!=='normal';
      const r=api.instance(info,{parse(buf,ok){ok(checkDecode(buf,plan.jobs,decoded));}},name);
      r.phases=new Phases(info);
      r.policy.target=2;r.policy.parallel=3;
      r.camera.position.copy(kit.B(info.cam));r.camera.lookAt(kit.B(info.tgt));r.camera.updateMatrixWorld();
      const predicted=api.predictTextures(info,live);
      r.predict(live);
      const consumed=[],tex={bake(k,aniso=4,panorama=false){
        consumed.push([k,aniso,panorama]);return r.bake(k,aniso,panorama);
      }};
      const {scene}=dress(kit,info,tex,live,model.clone(true));
      assert.equal(r.check().length,0);assert.equal(api.logs.errors.length,0);
      assert.equal(r.predicted.size,predicted.length);
      assert.equal(r.cache.size,predicted.length);
      await r.finish();
      assert(!r.error);
      if(r.skyLayers.length)assert(r.coverSky.ok);
      const initial=decoded.length;
      const requested=[];
      for(const [n,e] of r.cache){
        if(!e.layer)requested.push(n);
        else for(let k=0;k<e.layer.n;k++)requested.push(r.source(n,k));
      }
      const initialJobs=r.later.map(({entry,k})=>r.source(entry.layer.name,k));
      assert.deepEqual([...decoded.map(d=>d[0]),...initialJobs].sort(),[...requested].sort());
      const before=api.logs.warnings.length;
      for(let i=0;!r.settled()&&i<300;i++){
        api.state.time+=50;r.tick(scene);await waitJobs();
      }
      if(api.logs.warnings.length>before)throw api.logs.warnings.at(-1)[1];
      assert(r.settled()&&r.running===0&&!r.staged.size,'Stream still busy for '+name+' '+key);
      for(const [id,e] of r.cache){
        if(id==='probe_c')assert(!e.stream);
        else assert(e.stream.at===2&&e.full&&!e.stream.failed);
        if(e.layer)assert.equal(e.layer.n,e.layer.have.size);
      }
      const full=decoded.filter(d=>d[1]===0).map(d=>d[0]);
      assert.deepEqual([...full].sort(),[...requested].sort());
      assert.equal(new Set(fetches).size,fetches.length);
      const used=new Map(consumed.map(x=>[x[0],x]));
      const matched=predicted.filter(([k,a,p])=>used.has(k)&&used.get(k)[1]===a&&used.get(k)[2]===p);
      const missing=predicted.filter(([k])=>!used.has(k));
      const fetched=new Map(full.map(k=>[k,full.filter(x=>x===k).length]));
      assert(full.every(k=>plan.jobs.includes(k)));
      for(const id of plan.jobs)rows.push({name,live,mode:key,id,copies:fetched.get(id)??0});
      const record={name,live,mode:key,predictions:predicted.length,used:used.size,matched:matched.length,missing:missing.length,
        calls:consumed.length,initial,tails:initialJobs.length,requests:requested.length,complete:full.length,
        bundles:fetches.length,decodes:decoded.length,surfaces:r.surfaces.length,
        digest:hash(JSON.stringify([predicted,consumed,requested.sort(),full.sort(),decoded.sort(),fetches.sort()]))};
      runs.push(record);
      r.dispose();
    }
  }
  return {plans,runs,rows};
}
