// Shader warm-up, restoration on exceptional exits and cleanup of partially prepared scenes.
import assert from 'node:assert/strict';
import { ts, fn, local, one, all } from '../lib/source.mjs';
import { Theory, and, or, eq, not, op, implies } from '../lib/logic.mjs';
import { flag, num, real, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { outcome } from '../lib/control.mjs';
import { faults, iteration } from '../lib/iteration.mjs';
import { shaderReplay } from '../lib/shader-replay.mjs';

export const warmFile='src/engine/room/warm.ts';
const before='Checks an arbitrary iteration reached after a normally completing prefix. Cleanup, field access, ordinary collections and synchronous helper calls return normally unless listed as rejection points. A pending task need not settle.';
const v=(tree,key)=>local(tree,key).initializer;

export function restoration(source){
  const t=new Theory('restore-target','Render targets and shader uniforms after warm-up');
  const tree=source.tree(warmFile),comp=fn(tree,'compileTo'),copy=fn(tree,'shaderCopy');
  const fail=t.bool('compileFailed'),clone=t.bool('copyFailed');
  const compile=guarded(t,source,comp,'compileTo',{},'prior change program restore','e9ccce439ad2eeac670053ce4344fb982fbdaeb4f38d79ae5981f9fb365814ab',
    'Changing and restoring the render target succeeds. Compilation may throw.',{step(k,f,n,pc){
      if(k==='program')return outcome('false',and(pc,not(fail)),and(pc,fail));
    }});
  const material=guarded(t,source,copy,'shaderCopy',{},'prior clear assign restore','b9ba302d1f5884aaf3dbc0575d9e92726b70b5da4be25cb269ba93fff429b528',
    'Reading and writing the uniforms reference succeeds. Cloning and assigning the shader may throw.',{step(k,f,n,pc){
      if(k==='assign')return outcome('false',and(pc,not(clone)),and(pc,clone));
    }});
  for(const [f,failure,label,op] of [[compile,fail,'render target','change program'],[material,clone,'uniforms','clear assign']]){
    t.prove('The previous '+label+' reference is restored exactly once on normal and exceptional returns',
      and(occurred(f,'prior '+op+' restore'),f.once('restore'),eq(f.result.ret,not(failure)),eq(f.result.fail,failure)));
    t.cover('An exception still reaches restoration of '+label,and(failure,f.did('restore')));
  }
  const stand=v(tree,'standIn');
  const st=guarded(t,source,stand,'standIn',{},'texture mapping size dispose return','6180f4b0750e874a6aebe0709f15f2705d9d699f093bd6f9e62b8b666a9d3fa8',
    'Successful Three.js texture construction, field reads and disposal. Native replay checks the metadata transfer.');
  t.prove('The placeholder snapshots the size and mapping before disposing of the source target and returning a new texture',
    and(occurred(st,'texture mapping size dispose return'),st.once('dispose'),st.result.ret));
  return t;
}

export function linkGate(source){
  const t=new Theory('link-poll','Program linking checks and yield budget','QF_LIRA');
  const tree=source.tree(warmFile),node=fn(tree,'linked'),[outer,inner]=all(node,ts.isWhileStatement);
  const allowed=t.bool('allowed'),allReady=t.bool('allReady'),elapsed=t.real('elapsedMs'),yieldError=t.bool('taskFails');
  const record=one(node,ts.isArrowFunction,'per-material readiness');
  const known=t.bool('hasStatus'),ready=t.bool('ready');
  const output=predicate(record.body,{'(renderer.properties.get(m) as Built).currentProgram?.isReady()':num(
    '(ite hasStatus (ite ready 1 0) 2)'),false:num(0)});
  t.prove('Only an explicit false readiness value blocks a material. A missing program does not block the loop',
    eq(output,or(not(known),ready)));
  source.account(t,record,'programReady','body',{notes:'A driver status is true, false or absent. Missing programs count as ready.'});
  const poll=predicate(outer.expression,{'may()':flag(allowed),[record.parent.getText()]:flag(allReady)});
  const again=predicate(inner.expression,{'performance.now() - t':real(elapsed)});
  const f=guarded(t,source,node,'linked',{},'list poll time inner task','aca52e501d6ef82be6e0167c9f876539802200a8ebad2bbe6ff4c54ff00fb8ff',before+' Permission is sampled between poll windows. No time or scheduling guarantee is assumed.',
    {holes:[outer.expression,inner.expression],step(k,f,n,pc){
      if(k==='poll'||k==='inner')return iteration(f,n,pc,k==='poll'?poll:again,k+' pass');
      if(k==='task')return f.mayThrow(n,pc,yieldError,'channel error');
    }});
  t.prove('Only an allowed, incomplete batch enters a four millisecond yielding window',
    and(eq(f.did('time'),and(allowed,not(allReady))),eq(f.did('task'),and(allowed,not(allReady),op('<',elapsed,'4.0'))),
      eq(f.result.fail,and(f.did('task'),yieldError))));
  const next=v(tree,'nextTask'),children=all(next,ts.isArrowFunction);
  assert.equal(children.length,3);
  assert.equal(next.body.getText(),'new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); })');
  for(const [i,n] of children.entries())source.account(t,n,['nextTask','postTask','finishTask'][i],'shape',{notes:'The message callback closes port one before resolving. Message delivery is a host behavior. The native replay also awaits one actual task.'});
  const blank=one(v(tree,'blank'),ts.isArrowFunction,'blank bake');
  assert.equal(blank.body.getText(),'({ value: null })');
  source.account(t,blank,'blankTexture','shape',{notes:'The shader-only placeholder is an object with a null texture value.'});
  return t;
}

export function quads(source){
  const t=new Theory('warm-quads','Quad compilation and material retirement');
  const tree=source.tree(warmFile),node=fn(tree,'warmQuads'),any=t.bool('hasMaterials');
  const retire=t.bool('retirementIteration'),err=faults(t,'permit link');
  const f=guarded(t,source,node,'warmQuads',{},'geometry loop permit build disable link dispose cleanup retire','a022c1539ba3c70b0200820ed9c4177e82a88ec87d64bf3db8da8b8908213f82',
    before+' Step and compile/link failure are modeled. The cleanup loop ranges over the original array, including unstarted materials.',
    {step(k,f,n,pc){
      if(k==='loop'||k==='cleanup')return iteration(f,n,pc,k==='loop'?any:retire,k+' material');
      return err.step(k,f,n,pc);
    }});
  t.prove('Every selected material must pass a permit before the uncullable quad reaches compilation',
    and(eq(f.did('permit'),any),occurred(f,'build disable link',and(any,not(err.failed.permit)))));
  t.prove('A failed step or compilation still disposes the quad and retires each original material',
    and(eq(f.result.fail,and(any,not(err.clear))),occurred(f,'dispose cleanup'),f.once('dispose'),eq(f.did('retire'),retire)));
  const count=t.int('count'),index=t.int('prefix');
  t.assume(op('>=',index,0),op('<=',index,count),op('<=',count,4294967295));
  t.prove('Each retirement iteration extends a bounded prefix and decreases the remaining count',
    implies(op('<',index,count),and(op('<=',op('+',index,1),count),op('<',op('-',count,op('+',index,1)),op('-',count,index)))));
  return t;
}

export function shaderBuild(source){
  const t=new Theory('warm-build','Shader build selection, timing and material traversal');
  const tree=source.tree(warmFile),node=fn(tree,'warmRoom'),build=v(node,'build'),timed=v(node,'timed');
  const available=t.bool('hasMaterialProperty'),material=t.bool('material'),mesh=t.bool('mesh'),shadow=t.bool('shadowLayer');
  const objects=one(build.body,ts.isArrowFunction,'material predicate');
  const proxy=all(node,ts.isArrowFunction).find(a=>a.body.getText().startsWith('{ if (o instanceof THREE.Mesh'));
  const a=guarded(t,source,objects,'collectMaterials',{"'material' in o":flag(available),'o.material':flag(material)},'add','7cb9cf39d5233fa4e170d380bf3a123f5ca202246bbcc70eb88c2e3cc7e59cc8',before);
  const b=guarded(t,source,proxy,'collectShadowProxies',{'o instanceof THREE.Mesh':flag(mesh),'o.layers.isEnabled(1)':flag(shadow)},'copy','55b000d90a9093fc8b9990b41aa5856d514a507603fcfe377e894d93770001f5',before);
  t.prove('Only objects with a material are collected and only shadow-layer meshes receive proxies',
    and(eq(a.did('add'),and(available,material)),eq(b.did('copy'),and(mesh,shadow))));
  const fail=t.bool('workFailed'),measure=guarded(t,source,timed,'timeWarmPhase',{},'start work record','2c16381df39255aa603d76c552def0f7f34028eb83818c473236ebecfb073c12',
    'Clock reads and recording complete normally. Awaited work may reject.',{step(k,f,n,pc){if(k==='work')return outcome('false',and(pc,not(fail)),and(pc,fail));}});
  t.prove('Each timed operation records one interval including a rejecting operation',and(occurred(measure,'start work record'),measure.once('record'),eq(measure.result.fail,fail)));
  const visit=t.bool('visit'),same=t.bool('sameCount'),err=faults(t,'permit compile link');
  const f=guarded(t,source,build,'buildPrograms',{'(renderer.info.programs?.length ?? 0) === before':flag(same)},
    'list matrix traverse loop permit before compile link mark','3d284fd2910839c79aba8017b4ae9d75b06cec5e60da8c20f29e5a32118c3279',before,{holes:[objects],step(k,f,n,pc){
      if(k==='loop')return iteration(f,n,pc,visit,'visit object');
      return err.step(k,f,n,pc);
    }});
  const compiled=and(visit,not(err.failed.permit)),wait=and(compiled,not(err.failed.compile),not(same));
  t.prove('One build pass updates transforms before traversal. Each compile has permission and only a changed count requests linking',
    and(occurred(f,'list matrix traverse loop'),eq(f.did('compile'),compiled),eq(f.did('link'),wait),eq(f.did('mark'),and(wait,not(err.failed.link)))));
  return t;
}

export function precompileRoom(source){
  const t=new Theory('warm-room','Background room setup, conditional resources and exceptional cleanup');
  const node=fn(source.tree(warmFile),'warmRoom');
  const [timed,parse,dress,things,build,,probeCb,proxy,droneCb,post,retire]=all(node,ts.isArrowFunction);
  const valid=t.bool('validText'),drone=t.bool('drone'),comms=t.bool('comms'),probe=t.bool('probe'),uniforms=t.bool('probeU'),shadow=t.bool('shadow');
  const early='fetch text json first head second parse third painter screens';
  const guardedWork='fourth dress fifth things sixth initial probeStep probeEnv probeReady rebuild shadows droneStep droneEnv droneReady droneBuild post';
  const problem=faults(t,early+' '+guardedWork);
  const effects=[
    'inputs base marks timer bytes fetch text total json first detail head size second parse third scene view look painter screens unload stamp lit init',
    'fourth dress fifth things objects sixth uniforms build initial probeStep probeEnv holdProbe droneProbe commsProbe probeReady rebuild',
    'group proxy add shadows droneStep cube droneEnv holdDrone freeCube retirePmrem setDrone droneReady droneBuild post return',
    'releaseComms releaseScene releaseScreens shadowTexture chart live blank lights disposeEnv',
  ].join(' ');
  const f=guarded(t,source,node,'warmRoom',{'isRoomWords(text)':flag(valid),drone:flag(drone),comms:flag(comms),
    probe:flag(probe),probeU:flag(uniforms),shadow:flag(shadow)},effects,'13cb23cae668dccd028153f2fde5f683f26b6b09ee26e6e15c986a11c67e5597',
    before+' The model covers rejection of each awaited phase, JSON parsing and screen creation. Allocation, synchronous hooks and cleanup succeed. A rejected build stage represents failure anywhere inside its child call.',
    {holes:[timed,build,proxy],configure(f){f.thrown=e=>assert.equal(e.getText(),'new Error('+String.fromCharCode(96)+'${id}: missing room content'+String.fromCharCode(96)+')');},
      step(k,f,n,pc){
        if(k==='lights'){
          const held=or(f.did('holdProbe'),f.did('holdDrone'));
          return iteration(f,n,pc,held,'dispose retained environment');
        }
        return problem.step(k,f,n,pc);
      }});
  const entered=and(valid,not(or(...early.split(' ').map(k=>problem.failed[k]))));
  const fresh=and(or(drone,comms),probe,uniforms);
  const clean='releaseComms releaseScene releaseScreens shadowTexture chart live blank lights';
  t.prove('Invalid room words reject before fetching. A scene fetch and model head read both retain the cancellation signal',
    and(eq(f.did('fetch'),valid),eq(f.did('head'),and(valid,not(or(...['fetch','text','json','first'].map(k=>problem.failed[k])))))));
  t.prove('Every path that enters the protected region runs its scene, screen and lighting cleanup, including a failed final precompile',
    and(occurred(f,clean,entered),f.once('releaseScene'),f.once('releaseScreens'),eq(f.did('fourth'),entered)));
  t.prove('A successful pass rebuilds for an environment only with both probe inputs and a consumer. Shadow and drone passes follow their own availability',
    implies(and(valid,problem.clear),and(eq(f.did('probeEnv'),fresh),eq(f.did('rebuild'),fresh),
      eq(f.did('shadows'),shadow),eq(f.did('droneBuild'),drone),f.did('post'),f.result.ret)));
  t.prove('Only successfully acquired environments are retained for final disposal. A successful drone conversion releases both temporaries',
    and(eq(f.did('disposeEnv'),or(f.did('holdDrone'),f.did('holdProbe'))),
      occurred(f,'holdDrone freeCube retirePmrem setDrone',and(f.did('droneEnv'),not(problem.failed.droneEnv))),
      eq(f.did('holdProbe'),and(f.did('probeEnv'),not(problem.failed.probeEnv)))));
  const failures=guardedWork.split(' ').map(k=>and(f.did(k),problem.failed[k]));
  t.prove('A failed attempted build stage rejects without returning a completed result. Unused failure flags for skipped branches have no effect',
    and(eq(f.result.ret,and(entered,not(or(...failures)))),eq(f.result.fail,not(f.result.ret))));
  t.goal('A failed drone cubemap conversion skips the local cube disposal and PMREM retirement despite scene cleanup',
    and(valid,drone,not(comms),not(probe),not(shadow),problem.failed.droneEnv,f.did('cube'),f.result.fail,
      f.did('releaseScene'),not(f.did('freeCube')),not(f.did('retirePmrem'))),'sat','defect');
  for(const [child,key] of [[parse,'parseShaderModel'],[dress,'dressShaderModel'],[things,'addShaderObjects'],[probeCb,'prepareProbe'],
    [droneCb,'convertDroneEnvironment'],[post,'warmAfter'],[retire,'retireShaderMaterial']]){
    source.account(t,child,key,'shape',{notes:'Checks the original callback and its arguments within the timed stage. The result and rejection paths are modeled by the parent.'});
  }
  return t;
}

export async function shaders(source){
  const root=precompileRoom(source);
  root.facts=await shaderReplay(source);
  return [restoration(source),linkGate(source),quads(source),shaderBuild(source),root];
}
