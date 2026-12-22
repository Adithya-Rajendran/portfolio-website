// The original asynchronous background scheduler with controllable permit, loading and cancellation events.
import assert from 'node:assert/strict';
import { local, fn, fragment } from './source.mjs';
import { roomNames, contentFile } from '../proofs/routes.mjs';
import { stationFile } from '../proofs/handoff.mjs';

export async function warmReplay(source){
  const tree=source.tree(stationFile),content=JSON.parse(source.read(contentFile));
  const decl=k=>local(tree,k).parent.parent;
  const nodes=[...['lowPower','canWarm','isRoom','warmPost','warmState'].map(decl),
    ...['warmStep','nextRooms','warmAhead'].map(k=>fn(tree,k))];
  const rooms=roomNames.map(id=>({id,info:JSON.parse(source.read('assets-src/'+id+'/scene.json'))}));
  let scenarios=0,attempts=0,checks=0;
  for(const mode of ['normal','disabled','mobile','skip','abort','failure','cancelAtYield','importFailed','wait','lit','superseded','redirect']){
    const known=new Set(),warmLog=[],warmFailed=[],calls=[],after=[];
    const renderer={extensions:{has:key=>key==='KHR_parallel_shader_compile'}};
    const gov={tier:0,scale:1,min:.4};
    let api,tasks=0,waits=0;
    const mod={
      async nextTask(){
        assert(++tasks<100);
        if(mode==='cancelAtYield')api.cancel();
        if(mode==='redirect'&&tasks===1)api.swap(rooms[1]);
      },
      shaderCopy:(a,b)=>({a,b}),
      async warmQuads(_renderer,materials,_target,may,step){
        assert(may());assert.equal(materials.length,1);await step();
      },
      async warmRoom(id,text,args){
        assert(calls.length<8&&text===content.rooms[id]&&args.may());
        assert.deepEqual(Array.from(args.view()),[800,600]);
        calls.push(id);
        if(mode==='superseded'){api.cancel();api.replace();throw new Error('replaced');}
        if(mode==='abort'){api.cancel();throw new Error('cancelled');}
        if(mode==='failure'&&calls.length===1)throw new Error('first failed');
        await args.after?.(true);
        return {id,bytes:10,programs:2,ms:7,marks:[]};
      },
    };
    const lighting=mode==='lit'?{warmSet:()=>({variants:['one','two'],combine:3,defines:[1]})}:null;
    const warmer=async()=>{if(mode==='importFailed')throw new Error('load');return mod;};
    const timer=(callback,ms)=>{assert.equal(ms,1000);assert(++waits<=1);api.show(false);callback();};
    api=fragment(nodes,['warmAhead','warmState','canWarm','cancel:()=>ahead.abort()','replace:()=>{ahead={other:true}}',
      'swap:r=>{room=r}','show:v=>{hidden=!v}','set:(r,b,a,h)=>{room=r;busy=b;active=a;hidden=h}'],{
      known,warmLog,warmFailed,renderer,gov,warmer,content,lighting,post:{precompile:async v=>after.push(v[0])},
      room:rooms[0],mobile:mode==='mobile',busy:false,active:true,hidden:mode!=='wait',saveData:()=>gov.save,
      Q:new Set(mode==='disabled'?[]:['warm']),SKIP:new Set(mode==='skip'?['warm']:[]),AbortController,
      W:800,H:600,maxAniso:8,software:false,mirror:{rt:{}},camera:{},setTimeout:timer,console:{warn(){}},
    },"let ahead=null,warmWait='',wake=null;");
    const pending=api.warmAhead();
    if(mode==='normal')await api.warmAhead();
    await pending;
    const disabled=['disabled','mobile','skip','cancelAtYield','importFailed'].includes(mode);
    assert.equal(calls.length,disabled?0:['abort','superseded'].includes(mode)?1:5,mode);
    assert.equal(new Set(calls).size,calls.length);
    assert(!calls.includes(mode==='redirect'?'projects':'lobby'));
    assert.equal(waits,Number(mode==='wait'));
    const state=api.warmState();
    assert.equal(state.running,mode==='superseded');assert(state.parallel);
    assert.equal(state.failed.length,Number(mode==='failure'));
    assert.equal(known.size,disabled||['abort','superseded'].includes(mode)?0:5);
    assert.equal(state.rooms.length,known.size-state.failed.length);
    assert.equal(state.bytes,10*state.rooms.length);assert.equal(state.programs,2*state.rooms.length);assert.equal(state.ms,7*state.rooms.length);
    assert.deepEqual(Array.from(state.rooms),warmLog.map(w=>w.id));
    for(const [i,w] of state.each.entries())assert(w!==warmLog[i]&&w.id===warmLog[i].id);
    assert.equal(after.length,mode==='lit'?10:0);
    for(let mask=0;mask<64;mask++){
      api.set(mask&1?rooms[0]:null,!!(mask&2),!!(mask&4),!!(mask&8));
      gov.tier=mask&16?1:0;gov.scale=gov.min;gov.save=!!(mask&32);
      assert.equal(api.canWarm(),mask===13);checks++;
    }
    scenarios++;attempts+=calls.length;
  }
  return {scenarios,attempts,checks};
}
