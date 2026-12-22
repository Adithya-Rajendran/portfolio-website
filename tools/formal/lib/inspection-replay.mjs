// Driver for the registered callbacks of the station document, with both awaited operations under explicit control.
import assert from 'node:assert/strict';
import { fn,ts,fragment,local } from './source.mjs';
import { stationDocument } from './station-document.mjs';
import { documents } from './page-schema.mjs';

const decl=(n,k)=>local(n,k).parent.parent;
const main='src/station/main.ts';

function returnTrips(source){
  const file=source.tree(main);
  const {document,onTap,Element,byId,one}=stationDocument(source);
  const root='https://station.invalid';
  const origin=new URL(root).origin,visited=[];
  const location={origin,assign:url=>visited.push(url)};
  const {returnToRoom}=fragment([decl(file,'el'),decl(source.tree('src/content/locations.ts'),'roomCodes'),
    fn(file,'returnToRoom')],['returnToRoom'],{document,location,onTap,Element,URL});
  byId('guide').bounds={top:10,bottom:100};
  byId('transfer').bounds={left:32,right:302};
  const routes=documents(source).record.routes;
  const valid=new Set(['/','/blog/','/about/','/contact/','/portfolio/','/experience/','/portfolio/personal-website/']);
  for(const path of valid)assert(routes.includes(path));
  const body=document.body;
  let accepted=0,checks=0,gestures=0,navigated=0;
  for(const refer of ['https://elsewhere.invalid',root])for(const path of [...routes,'/missing/',null])for(const query of ['','?view=3d','#article','?view=read']){
    const url=path===null?'':refer+path+query;
    body.taps=[];delete byId('guide').dataset.return;
    document.referrer=url;
    returnToRoom();checks++;
    const eligible=refer===root&&valid.has(path)&&query!=='?view=read';
    assert.equal(body.taps.length,Number(eligible));
    assert.equal('return' in byId('guide').dataset,eligible);
    if(!eligible)continue;
    accepted++;
    const targets=[body,byId('guide'),one('.approach'),one('.mission'),one('.specs'),byId('transfer'),byId('rpm'),null];
    for(const [i,target] of targets.entries())for(const clientX of [31,32,100,301,302,303])for(const clientY of [9,10,11,99,100,101]){
      body.taps[0]({target,clientX,clientY});gestures++;
      const jump=i<5&&(clientX<32||clientX>=302)&&(i!==0||clientY>=10&&clientY<100);
      assert.equal(visited.length,Number(jump));
      if(jump){assert.equal(visited.pop(),url);navigated++;}
    }
  }
  return {checks,accepted,gestures,navigated};
}

function launcher(source,supported=true){
  const file=source.tree(main);
  const api=stationDocument(source),{byId:e,one}=api;
  const dialog=e('inspector'),open=one('[data-inspect]'),close=dialog.querySelector('.close');
  const note=e('progress'),assembly=e('assembly'),toolbar=dialog.querySelector('.viewer-toolbar');
  const observations=[],work=[];
  if(!supported)dialog.showModal=undefined;
  let job;
  function require(name){
    if(job.reject===name)throw Error(name);
    if(name==='../glb.ts')return {readGLB(url,signal){
      assert.equal(url,'/station/arcadia.glb');job.signal=signal;job.fetchStarted.resolve();
      return job.payload.promise;
    }};
    assert.equal(name,'./orbit.ts');
    return {orbit(modal,pick,signal,fail,model){
      const thisJob=work.find(j=>j.signal===signal);
      assert.equal(dialog,modal);assert.equal(assembly,pick);assert.equal(model,thisJob.bytes);
      thisJob.failure=fail;
      thisJob.launched=true;thisJob.viewerStarted.resolve();
      return thisJob.engine.promise;
    }};
  }
  const {inspection}=fragment([decl(file,'el'),fn(file,'inspection')],['inspection'],{...api,AbortController,require,
    console:{warn:message=>observations.push(message)}},'',ts.ModuleKind.CommonJS);
  assert(open.hidden);
  inspection();
  assert.equal(open.hidden,!supported);
  function start(reject){
    job={reject,bytes:{index:work.length},payload:Promise.withResolvers(),engine:Promise.withResolvers(),
      fetchStarted:Promise.withResolvers(),viewerStarted:Promise.withResolvers()};
    work.push(job);
    const started=job;
    started.done=open.emit('click').result;
    assert(dialog.open&&toolbar.hidden&&assembly.disabled&&!note.hidden&&!dialog.hasAttribute('data-ready'));
    assert.equal(assembly.value,'');assert.equal(e('part-plan').href,'#drawings');
    assert.equal(e('part-detail').textContent,assembly.options[0].dataset.story);
    return started;
  }
  function state(){
    return [dialog.open,dialog.hasAttribute('data-ready'),note.hidden,note.textContent,toolbar.hidden,assembly.disabled,
      api.focus()?.id,observations.length];
  }
  return {start,open,close,dialog,observations,state,api,toolbar,assembly,note};
}

const reach=async(job,stage)=>{
  await job.fetchStarted.promise;
  if(stage==='engine'){job.payload.resolve(job.bytes);await job.viewerStarted.promise;}
};
const settle=async(job,stage,fail)=>{
  const operation=stage==='engine'?job.engine:job.payload;
  if(fail)operation.reject(Error(stage));
  else operation.resolve(job.bytes);
  return job.done;
};
async function modes(source){
  assert.equal(launcher(source,false).open.events.size,0);
  let schedules=0,rejections=0,late=0;
  const ready=({dialog,api,assembly,note,toolbar})=>{
    assert(dialog.open&&dialog.hasAttribute('data-ready')&&!assembly.disabled&&note.hidden&&!toolbar.hidden);
    assert.equal(api.focus().id,'model');
  };
  const failed=({api,close,note,toolbar,assembly})=>{
    assert.equal(api.focus(),close);
    assert(!note.hidden&&note.textContent.includes('unavailable')&&toolbar.hidden&&assembly.disabled);
  };
  for(const name of ['./orbit.ts','../glb.ts']){
    const s=launcher(source);await s.start(name).done;
    failed(s);assert.equal(s.observations.length,1);rejections++;
  }
  for(const stage of ['fetch','engine'])for(const bad of [false,true]){
    const s=launcher(source),job=s.start();
    await reach(job,stage);
    if(!bad&&stage==='fetch')job.engine.resolve();
    await settle(job,stage,bad);
    if(bad){
      failed(s);assert(job.signal.aborted);assert.equal(s.observations.length,1);rejections++;
    }else{
      ready(s);
      s.dialog.taps[0]({target:s.api.byId('model')});assert(s.dialog.open);
      job.failure();failed(s);assert(job.signal.aborted);
    }
    for(const how of ['button','canvas','plan','background'])for(const order of ['close','reopen','delay-close','replace']){
      const u=launcher(source);
      const old=u.start();await reach(old,stage);
      if(how==='button')u.close.emit('click');
      if(how==='canvas')u.dialog.taps[0]({target:u.api.byId('model')});
      if(how==='plan')u.api.byId('part-plan').emit('click');
      if(how==='background')u.dialog.taps[0]({target:u.dialog});
      assert(!u.dialog.open);
      if(order==='close'||order==='reopen')u.dialog.emit('close');
      let current;
      if(order!=='close'){
        current=u.start();await reach(current,'engine');
        if(order==='delay-close')u.dialog.emit('close');
        await settle(current,'engine',false);ready(u);assert(!current.signal.aborted);
      }
      assert(old.signal.aborted);
      const snapshot=u.state();
      await settle(old,stage,bad);
      if(stage==='fetch')assert(!old.launched);
      if(current){ready(u);late++;}
      assert.deepEqual(u.state(),snapshot);schedules++;
    }
  }
  return {schedules,late,rejections};
}
export async function inspectorReplay(source){
  return {...returnTrips(source),...await modes(source)};
}
