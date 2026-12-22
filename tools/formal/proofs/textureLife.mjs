// Visibility gates, per-frame texture work, waiter release and room disposal.
import assert from 'node:assert/strict';
import { method, ts, one } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { Flow, assignment, expression, outcome } from '../lib/control.mjs';
import { flag, num, real, predicate } from '../lib/translate.mjs';
import { textureFile } from './layout.mjs';

export const positive=x=>op('>',x,0);
export function size(t,key){
  const n=t.int(key);
  t.assume(between(n,0,4294967295));
  return n;
}
export function gate(tree,t,source){
  const m=method(tree,'suspended'),hidden=t.bool('hidden'),browse=t.bool('browse'),disposed=t.bool('disposed');
  assert.equal(m.body.statements.length,1);
  const test=m.body.statements[0];
  assert(ts.isReturnStatement(test));
  const suspended=t.bool('suspended',predicate(test.expression,{'document.hidden':flag(hidden),
    "document.documentElement.classList.contains('browse')":flag(browse)}));
  if(source){
    source.account(t,m,'suspended','body',{notes:'Reads document visibility and the browse class at the check.'});
    t.prove('The browser visibility flag and the reading page independently suppress the texture scheduler',
      eq(suspended,or(hidden,browse)));
  }
  return {inputs:{'this.suspended()':flag(suspended),'this.disposed':flag(disposed)},active:not(or(hidden,browse,disposed)),disposed};
}
export function policy(t){
  const target=t.int('lastTarget'),choice=t.int('lastQuality'),actual=t.int('currentTarget'),quality=t.int('currentQuality');
  t.assume(between(target,'(- 1)',2),between(actual,0,2),between(choice,0,4),between(quality,1,4));
  return {inputs:{'this.target':num(target),'this.policy.target':num(actual),'this.choice':num(choice),'getTextureQuality()':num(quality)},
    outdated:not(and(eq(target,actual),eq(choice,quality)))};
}

function cycle(source,tree){
  const t=new Theory('texture-cycle','Offscreen suspension, frame delay and upload budgets','QF_LIRA');
  const view=gate(tree,t,source),settings=policy(t);
  const frame=new Flow(t,source,method(tree,'frame'),'textureFrame',view.inputs);
  frame.action=(n,pc,row)=>{
    assert.equal(expression(n).getText(),'this.policy.frame(dtMs, gpuSamples, scale, tier, excluded)');
    frame.emit('sample',pc);row.effect='sample';return outcome(pc);
  };
  frame.run('control','All frame data are forwarded together. The policy callback completes normally.');
  t.prove('Frame samples are forwarded once exactly when the room is live and visible',and(frame.once('sample'),eq(frame.did('sample'),view.active)));
  const prior=t.bool('wasStreaming'),frames=size(t,'framesBefore'),blends=size(t,'blendsAtCheck');
  const running=size(t,'running'),later=size(t,'later'),refine=size(t,'refinements'),count=size(t,'staged');
  const pendingLater=size(t,'laterAfterPump'),pendingRefine=size(t,'refinementsAfterPump');
  const override=t.real('uploadOverride'),budget=t.real('policyBudget');
  t.assume(op('>',budget,'0.0'));
  const tick=method(tree,'tick');
  const f=new Flow(t,source,tick,'textureTick',{
    ...view.inputs,...settings.inputs,'this.streaming':flag(prior),'this.frames':num(frames),'this.blends.size':num(blends),
    'this.running':num(running),'this.later.length':num(later),'this.refinements.length':num(refine),'this.staged.size':num(count),
    'this.staged.budget':real("0.0"),'this.policy.uploadBytes':real(budget),UPLOAD_BYTES:real(override),out:flag(false),
  });
  f.returned=(e,pc)=>f.set('out',f.read(e),pc);
  f.action=(n,pc,row)=>{
    const e=expression(n),key=e.getText();
    if(ts.isCallExpression(e)){
      assert(['this.resume()','this.streamRest(scene)','this.advanceBlends()','this.plan()','this.staged.pump()','this.next()'].includes(key));
      f.emit(key,pc,{budget:f.get('this.staged.budget'),streaming:f.get('this.streaming')});
      if(key==='this.staged.pump()'){
        f.set('this.later.length',num(pendingLater),pc);f.set('this.refinements.length',num(pendingRefine),pc);
      }
    }else if(ts.isPostfixUnaryExpression(e)){
      assert.equal(key,'this.frames++');
      f.set('this.frames',num(op('+',f.get('this.frames'),1)),pc);
    }else{
      const [name,v]=assignment(e);assert(['this.streaming','this.staged.budget'].includes(name));f.set(name,f.read(v),pc);
    }
    row.effect=key;return outcome(pc);
  };
  const status=f.run('body','Each queue size and policy setting is sampled at its source check, including fresh sizes after pump. Budgets are finite. Scheduling calls complete normally without rewriting frames or streaming.');
  const start=and(view.active,not(prior),positive(frames)),live=and(view.active,or(prior,positive(frames)));
  const busy=or(...[running,later,refine,count].map(positive)),pump=and(live,busy);
  const expected=ite(op('>',override,'0.0'),override,budget);
  t.prove('Inactive frames do no work. Every active frame wakes waiters and advances the counter once',
    and(eq(f.did('this.resume()'),view.active),eq(f.get('this.frames'),op('+',frames,ite(view.active,1,0))),
      implies(not(view.active),not(or(...f.effects.map(e=>e.pc))))));
  t.prove('Only the second or a later active frame can switch on streaming, which stays on',
    and(eq(f.did('this.streamRest(scene)'),start),eq(f.get('this.streaming'),or(start,prior)),
      implies(start,f.calls('this.streamRest(scene)')[0].data.streaming)));
  t.prove('Blending and policy changes are handled before checking for pending work',
    and(eq(f.did('this.advanceBlends()'),and(live,positive(blends))),eq(f.did('this.plan()'),and(live,settings.outdated))));
  assert(f.effects.findIndex(e=>e.name==='this.plan()')<f.effects.findIndex(e=>e.name==='this.staged.pump()'));
  t.prove('A successful tick means exactly one pump with pending work in a live stream',
    and(status.ret,eq(f.get('out'),pump),eq(f.did('this.staged.pump()'),pump),f.once('this.staged.pump()')));
  const atPump=f.calls('this.staged.pump()')[0].data.budget;
  t.prove('Every pump uses the positive override or the policy budget if the override is nonpositive',
    implies(pump,and(eq(atPump,expected),op('>',atPump,'0.0'))));
  t.prove('Dispatch after pumping uses the remaining queues',eq(f.did('this.next()'),and(pump,or(positive(pendingLater),positive(pendingRefine)))));
  t.cover('A first active frame with pending work still defers streaming',and(view.active,not(prior),eq(frames,0),busy,not(f.get('out'))));
  const settled=method(tree,'settled'),packed=t.bool('streamAssets'),assessing=t.bool('assessing');
  assert.equal(settled.body.statements.length,1);assert(ts.isReturnStatement(settled.body.statements[0]));
  const stable=predicate(settled.body.statements[0].expression,{...f.initial,'this.info.tex_stream':flag(packed),'this.policy.assessing':flag(assessing)});
  source.account(t,settled,'settled','body',{notes:'A snapshot of queue counts, policy equality and remaining blends. This predicate alone says nothing about disposal or future tasks.'});
  t.prove('Settlement requires streaming, all four work counters empty, no blends and an up-to-date settled policy for streamed assets',
    eq(stable,and(prior,not(busy),eq(blends,0),or(not(packed),and(not(settings.outdated),not(assessing))))));
  t.cover('Disposal alone does not rule out a true settled result',and(view.disposed,stable));
  const paced=method(tree,'paced'),finite=t.bool('finiteBudget');
  assert.equal(paced.body.statements.length,1);assert(ts.isReturnStatement(paced.body.statements[0]));
  const guarded=predicate(paced.body.statements[0].expression,{'this.streaming':flag(prior),'Number.isFinite(this.staged.budget)':flag(finite)});
  source.account(t,paced,'paced','body',{notes:'JavaScript finiteness is an input predicate, including the initial infinite budget.'});
  t.prove('The paced path is available precisely for a streaming room with a finite upload budget',eq(guarded,and(prior,finite)));
  return t;
}

function lifecycle(source,tree){
  const t=new Theory('texture-release','Waiting transfers, cleanup and cache references');
  const waiting=size(t,'waiting'),cached=size(t,'cached'),layer=t.bool('layer'),bundles=t.bool('bundles');
  const pause=method(tree,'pause');
  assert.equal(pause.body.getText(),'{ return new Promise<void>((resume) => { this.waiters.push(resume); }); }');
  const executor=one(pause,ts.isArrowFunction,'pause executor');
  const p=new Flow(t,source,executor,'pauseExecutor',{count:num(waiting)});
  p.action=(n,pc,row)=>{
    assert.equal(expression(n).getText(),'this.waiters.push(resume)');
    p.set('count',num(op('+',p.get('count'),1)),pc);row.effect='append resolver';return outcome(pc);
  };
  p.run('body','Pushing a single resolver into an extensible array succeeds. Promise executors run synchronously.');
  source.account(t,pause,'pause','control',{notes:'The sole constructor call returns the promise whose executor appends a resolver.'});
  t.assume(op('<',waiting,4294967295));
  t.prove('Each pause increases the number of registrations by one',eq(p.get('count'),op('+',waiting,1)));
  const resume=method(tree,'resume');
  const wake=new Flow(t,source,resume,'resumeWaiters',{'this.waiters.length':num(waiting)});
  wake.action=(n,pc,row)=>{
    if(ts.isForOfStatement(n)){
      assert.equal(n.initializer.getText(),'const resolve');assert.equal(n.expression.getText(),'this.waiters.splice(0)');
      wake.emit('drain',pc);wake.set('this.waiters.length',num(0),pc);
      const remaining=t.int('remaining');
      t.assume(between(remaining,0,waiting));
      const [step,end]=wake.condition(pc,positive(remaining),n,'one arbitrary resolver');
      const iteration=wake.walk(n.statement,step);assert.deepEqual(iteration,outcome(step));
      t.prove('Each iteration calls one resolver after detaching the full list and strictly decreases the remaining work',
        implies(step,and(eq(wake.get('this.waiters.length'),0),wake.did('wake'),between(op('-',remaining,1),0,op('-',waiting,1)),
          op('<',op('-',remaining,1),remaining))));
      t.prove('At loop exit no detached registrations remain',implies(end,eq(remaining,0)));
      row.effect='drain waiters';return outcome(pc);
    }
    assert.equal(expression(n).getText(),'resolve()');wake.emit('wake',pc);row.effect='wake';return outcome(pc);
  };
  wake.run('control','A splice takes a snapshot. Every stored resolver returns normally and schedules handlers on a later microtask.');
  t.prove('Resume leaves an empty wait list, detaching only when a waiter exists',
    and(eq(wake.get('this.waiters.length'),0),eq(wake.did('drain'),positive(waiting))));
  const dispose=method(tree,'dispose');
  const d=new Flow(t,source,dispose,'disposeTextures',{'this.disposed':flag(t.bool('disposedBefore')),'e.layer':flag(layer),
    'this.later.length':num(size(t,'later')),'this.refinements.length':num(size(t,'refine')),'this.surfaces.length':num(size(t,'surfaces'))});
  const clear=['this.resume()','this.abort.abort()','this.bundles?.clear()','this.staged.clear()','this.blends.clear()'];
  const cacheKeys=['e.head = null','e.stream = undefined','e.layer.parts = null'];
  let step;
  d.action=(n,pc,row)=>{
    if(ts.isForOfStatement(n)){
      assert.equal(n.initializer.getText(),'const e');assert.equal(n.expression.getText(),'this.cache.values()');
      const index=t.int('visited');
      t.assume(between(index,0,cached));
      const [visit,finish]=d.condition(pc,op('<',index,cached),n,'one arbitrary cached entry');step=visit;
      const out=d.walk(n.statement,visit);t.prove('The cleanup body continues to the next entry in both layer cases',and(eq(out.next,visit),not(or(out.ret,out.stop,out.fail,out.skip))));
      t.prove('Processing a cache entry advances the cleared prefix by one and terminates only at full length',
        and(implies(visit,between(op('+',index,1),1,cached)),eq(finish,eq(index,cached))));
      row.effect='cache sweep';return outcome(pc);
    }
    const e=expression(n),text=e.getText();row.effect=text;
    if(clear.includes(text)||cacheKeys.includes(text)){
      d.emit(text,text==='this.bundles?.clear()'?and(pc,bundles):pc,{disposed:d.get('this.disposed')});
    }else{
      let cursor=e;
      const targets=[];
      while(ts.isBinaryExpression(cursor)){
        const [key,value]=assignment(cursor);targets.push(key);cursor=value;
      }
      assert(targets.length>0);
      for(const k of targets.reverse())d.set(k,d.read(cursor),pc);
    }
    return outcome(pc);
  };
  d.run('control','Cache iteration is stable. Promise resolution, abort, bundle and upload clearing complete without synchronous re-entry. Already running jobs may remain pending.');
  t.prove('Disposal is visible to all cleanup calls, including optional bundle clearing',and(d.get('this.disposed'),
    ...clear.map(key=>and(eq(d.did(key),key==='this.bundles?.clear()'?bundles:'true'),d.once(key),
      implies(d.did(key),d.calls(key)[0].data.disposed)))));
  t.prove('Disposal empties deferred jobs, refinements and surface references',and(...['later','refinements','surfaces'].map(k=>eq(d.get('this.'+k+'.length'),0))));
  t.prove('Every cached entry loses its prefix and stream. Only a layer has its parts cleared',
    and(eq(d.did(cacheKeys[0]),step),eq(d.did(cacheKeys[1]),step),eq(d.did(cacheKeys[2]),and(step,layer))));
  return t;
}

function focus(source,tree){
  const t=new Theory('texture-focus','Prioritizing visible exhibits');
  const room=t.int('roomType'),key=t.int('key'),old=t.int('groupBefore'),count=size(t,'refinements');
  t.assume(between(room,0,2),between(key,0,3),between(old,0,3));
  const f=new Flow(t,source,method(tree,'focus'),'textureFocus',{
    'this.id':num(room),"'projects'":num(1),"'about'":num(2),key:num(key),"'wheel'":num(1),"'folio'":num(2),
    "'center'":num(1),"'props'":num(3),undefined:num(0),group:num(0),'this.exhibit':num(old),'this.refinements.length':num(count),
  });
  f.action=(n,pc,row)=>{
    if(ts.isVariableStatement(n))assert.equal(n.getText(),'let group: typeof this.exhibit;');
    else if(ts.isCallExpression(expression(n))){assert.equal(expression(n).getText(),'this.plan()');f.emit('plan',pc);}
    else{const [name,v]=assignment(expression(n));f.set(name,f.read(v),pc);f.emit(name,pc);}
    row.effect=n.getText();return outcome(pc);
  };
  f.run('body','Room and key equality classes distinguish Projects, About, wheel, folio, other truthy keys and the empty key. Planning does not rewrite the exhibit.');
  const next=ite(eq(room,1),ite(eq(key,1),1,ite(positive(key),3,0)),ite(and(eq(room,2),eq(key,2)),2,0));
  t.prove('The wheel selects center, other Projects keys select props and only the About folio selects folio',eq(f.get('this.exhibit'),next));
  t.prove('Replanning requires a changed exhibit and at least two refinements',and(eq(f.did('this.exhibit'),not(eq(next,old))),
    eq(f.did('plan'),and(not(eq(next,old)),op('>=',count,2)))));
  return t;
}

export function textureLife(source){
  const tree=source.tree(textureFile);
  return [cycle(source,tree),lifecycle(source,tree),focus(source,tree)];
}
