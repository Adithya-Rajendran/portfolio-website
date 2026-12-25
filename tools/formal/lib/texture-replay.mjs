// Executable comparisons with the original texture scheduler and promise callbacks.
import assert from 'node:assert/strict';
import { one, ts, fragment } from './source.mjs';
import { textureFile } from '../proofs/layout.mjs';

const bits=[false,true];
const later=()=>new Promise(resolve=>setImmediate(resolve));
export async function textureReplay(source) {
  const original=one(source.tree(textureFile),n=>ts.isClassDeclaration(n)&&n.name?.text==='RoomTextures','RoomTextures');
  const dom={hidden:false,documentElement:{classList:{contains:name=>name==='browse'&&browse}}};
  let browse=false,quality='auto';
  const {RoomTextures}=fragment([original],['RoomTextures'],{document:dom,UPLOAD_BYTES:0,getTextureQuality:()=>quality});
  const instance=overrides=>Object.assign(Object.create(RoomTextures.prototype),{
    info:{tex_stream:true},policy:{parallel:1,target:1,uploadBytes:262144,assessing:false},cache:new Map(),
    later:[],refinements:[],staged:{waitingBytes:0,size:0},running:0,awaitingUpload:0,streaming:false,frames:0,
    waiters:[],blends:new Map(),surfaces:[],target:1,choice:quality,disposed:false,compact:false,
  },overrides);
  let planning=0,admission=0,dispatch=0,read=0,waiting=0,ticks=0;
  for(const auto of bits)for(const target of [0,1,2])for(const max of [0,1,2])for(let at=-1;at<=max;at++){
    quality=auto?'auto':'ultra';
    for(let failed=-1;failed<=max;failed++)for(const dead of bits)for(const busy of bits)for(const layers of [0,1,2]){
      const stream={at,failed,sources:[{max}],busy},entry={stream,dead};
      if(layers)entry.layer={have:new Set(layers===2?[1,2]:[1]),n:2};
      const r=instance({cache:new Map([['a',entry]]),refinements:[{detail:'old'}]});r.policy.target=target;
      r.plan();
      const desired=Math.min(target,max),next=Math.min(at+1,desired);
      const accept=!dead&&!busy&&layers!==1&&(desired>at||(!auto&&desired<at))&&next!==failed;
      assert.deepEqual([r.choice,r.target,r.refinements.length],[quality,target,Number(accept)]);
      if(accept){
        assert.equal(r.refinements[0].entry,entry);assert.equal(r.refinements[0].stream,stream);assert.equal(r.refinements[0].detail,next);
      }
      planning++;
    }
  }
  quality='auto';
  for(const compact of bits)for(const size of [0,7,8,9])for(const offset of [-1,0,1]){
    const r=instance({compact,staged:{size,waitingBytes:(compact?3:12)*1024*1024+offset}});
    assert.equal(r.canStage(),size<8&&offset<0);admission++;
  }
  for(const disposed of bits)for(const hidden of bits)for(const mode of bits)for(const previous of bits)for(const count of [0,1,2])for(const reason of ['none','stage','run','later','refine']){
    dom.hidden=hidden;browse=mode;
    const log=[],r=instance({disposed,frames:count,streaming:previous,
      resume:()=>log.push('resume'),streamRest:()=>log.push('start'),next:()=>log.push('next')});
    r.staged.pump=()=>log.push('pump');
    if(reason==='stage')r.staged.size++;
    if(reason==='run')r.running++;
    if(reason==='later')r.later.push({});
    if(reason==='refine')r.refinements.push({});
    const active=!hidden&&!mode&&!disposed,starts=active&&!previous&&count>0,works=active&&(previous||starts)&&reason!=='none';
    assert.equal(r.tick({}),works);
    assert.deepEqual(log,[...(active?['resume']:[]),...(starts?['start']:[]),...(works?['pump']:[]),...(works&&['later','refine'].includes(reason)?['next']:[])]);
    assert.deepEqual([r.frames,r.streaming,r.staged.budget],[count+Number(active),previous||starts,works?262144:undefined]);ticks++;
  }
  dom.hidden=false;browse=false;
  for(const detail of [0,1,2])for(const parallel of [1,2])for(const already of [0,1,2])for(let pending=0;pending<=already;pending++){
    for(const deferred of bits)for(const dead of bits)for(const close of bits){
      const run=[],finish=[];
      const launch=job=>new Promise(ok=>{run.push(job);finish.push(ok);});
      const high={entry:{dead},stream:{busy:false},detail},ordinary={entry:{}},watch=[];
      const r=instance({running:already,awaitingUpload:pending,refinements:[high],later:deferred?[ordinary]:[],
        refine:launch,work:launch,plan(){this.refinements.length=0;watch.push('plan');}});
      r.policy.parallel=parallel;
      const order=detail===0?[high,ordinary]:[ordinary,high];
      const list=order.filter(job=>job===ordinary?deferred:!dead).slice(0,Math.max(0,parallel-(already-pending)));
      r.next();
      assert.deepEqual(run,list);
      assert.equal(high.stream.busy,list.includes(high));assert.equal(r.running,already+list.length);
      r.disposed=close;
      r.next=()=>watch.push('next');
      for(const resolve of finish)resolve();
      await Promise.resolve();await Promise.resolve();
      assert.equal(high.stream.busy,false);assert.equal(r.running,already);
      assert.deepEqual(watch,close?[]:list.flatMap(()=>['plan','next']));dispatch++;
    }
  }
  for(const dead of bits)for(const count of [0,1])for(const fail of bits)for(const close of bits){
    const calls=[];
    const r=instance({disposed:dead,running:1,next(){calls.push(this.awaitingUpload);}});
    r.staged.size=count;
    const task=Promise.withResolvers();
    const out=r.afterDownload(task.promise),registered=!dead&&count>0;
    assert.deepEqual([r.awaitingUpload,out===task.promise,calls],[Number(registered),!registered,registered?[1]:[]]);
    if(close)r.disposed=true;
    if(fail){task.reject(new Error('upload rejected'));await assert.rejects(out,/upload rejected/);}
    else{task.resolve('loaded');assert.equal(await out,'loaded');}
    assert.equal(r.awaitingUpload,0);waiting++;
  }
  for(const hidden of bits)for(const bad of ['none','read','decode'])for(let stale=0;stale<=3;stale++){
    dom.hidden=hidden;
    const log=[];let checks=0;
    const img={dispose(){log.push('dispose');}};
    const r=instance({pause:async()=>{log.push('pause');},async parse(data){
      assert.equal(data,'ktx');log.push('decode');if(bad==='decode')throw new Error('decode');return img;
    }});
    const input={async read(){log.push('read');if(bad==='read')throw new Error('read');return ['ktx'];}};
    const operation=r.readDetail(input,1,()=>++checks===stale);
    const canRead=stale!==1,canDecode=canRead&&bad!=='read'&&stale!==2;
    if((bad==='read'&&canRead)||(bad==='decode'&&canDecode))await assert.rejects(operation,new RegExp(bad));
    else assert.equal(await operation,stale===0?img:undefined);
    const pauses=hidden?['pause']:[];
    assert.deepEqual(log,[...pauses,...(canRead?['read']:[]),...(canRead&&bad!=='read'?pauses:[]),
      ...(canDecode?['decode']:[]),...(canDecode&&bad!=='decode'&&stale===3?['dispose']:[])]);read++;
  }
  dom.hidden=false;
  const order=[],entry={layer:{parts:[1]},head:1,stream:{}};
  const r=instance({cache:new Map([['a',entry]]),abort:{abort:()=>order.push('abort')},staged:{clear:()=>order.push('clear')},
    bundles:{clear:()=>order.push('bundle')},refinements:[{}],later:[{}],surfaces:[{}]});
  const waits=Array.from({length:5},(_,i)=>r.pause().then(()=>order.push(i)));
  r.dispose();await later();
  assert.deepEqual(order,['abort','bundle','clear',0,1,2,3,4]);await Promise.all(waits);
  assert.deepEqual([r.disposed,r.waiters.length,r.refinements.length,r.later.length,r.surfaces.length,entry.head,entry.stream,entry.layer.parts],
    [true,0,0,0,0,null,undefined,null]);
  return {planning,admission,dispatch,read,waiting,ticks,woken:waits.length};
}
