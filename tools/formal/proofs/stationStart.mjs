// The complete station constructor with failure cutoffs, renderer capabilities, readiness and startup adapters.
import assert from 'node:assert/strict';
import { ts, fn, local, one, call, all, fragment } from '../lib/source.mjs';
import { Theory, and, or, op, eq, ite, implies, between, not } from '../lib/logic.mjs';
import { predicate, lower, num, real, flag } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { effectValue } from '../lib/control.mjs';
import { stationFile } from './handoff.mjs';
import { stationApiReplay } from '../lib/station-api-replay.mjs';

const v=(root,k)=>local(root,k).initializer;
const plus=(...args)=>op('+',...args),mul=(...args)=>op('*',...args),sub=(a,b)=>op('-',a,b);
const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b);
const startActions=[
  'quality hints renderer tone debugging counters gl timer savedRoom safeStorage distance camera maxEdge tierPinned automatic software mirror asked temporal post queue useLighting',
  'room firstTier pinned detailed economy controllerDef gov tier setTierDef disable setTier bloomBuild pixelScaleDef pausedStudy renderStart moving steeringDef displayed displayedClock crop outputRatio',
  'sizeOutputDef presentDef pixelRatioDef limitDef configureScaleDef applyScaleDef roomFov quickRead delayed fromCrane resizeDef basePassDef reflectionPassDef mainPassDef drawDef warmDef brightnessDef',
  'series probe releaseProbeDef mouse still observer shot view focus tour pointer titles ids nextId idOf pickOf tourOrder kindOf focusedNowDef focused livePicks labelDef picks pointed gliding viewStore roomState pendingRead readerNow reader contactNow contact',
  'setFocusDef stepDef travelDef visitDef backDef clearanceDef isRoom known warmWait ahead warmer lowPower canWarm warmStepDef nextRoomsDef warmPost warmAheadDef warmState enterDef readAtDef',
  'calm drawn hitAt setCursor callFrames resetModeDef changeQualityDef saveModeDef resumeDef fallback prepareFallbackDef frameDef listen turnApi station result',
].join(' ');

export function setupClaims(source){
  const tree=source.tree(stationFile),root=fn(tree,'createStation');
  const t=new Theory('station-setup','Complete construction and initial state of the public station','QF_LIRA');
  const top=k=>one(root,n=>ts.isVariableDeclaration(n)&&n.name.getText()===k&&n.parent.parent.parent===root.body,'top-level '+k).initializer;
  const floated=t.bool('floatTarget'),half=t.bool('halfTarget'),raw=t.bool('softwareDetected'),auto=t.bool('automatic');
  const requested=t.int('requestedEffects'),mobile=t.bool('mobile'),skip=t.bool('skipTemporal'),skipBloom=t.bool('skipBloom');
  const dev=t.bool('development'),shader=t.real('shaderSetting');
  const texture=t.int('textureMax'),buffer=t.int('renderbufferMax');
  t.assume(between(requested,0,4294967295),between(texture,1,2147483647),between(buffer,1,2147483647));
  const env={"gl.getExtension('EXT_color_buffer_float')":flag(floated),"gl.getExtension('EXT_color_buffer_half_float')":flag(half),
    automatic:flag(auto),'softwareRenderer(gl)':flag(raw),'asked.size':num(requested),mobile:flag(mobile),
    "SKIP.has('temporal')":flag(skip),"SKIP.has('bloom')":flag(skipBloom),DEV:flag(dev),"num('shadercheck', 1)":real(shader),
    'renderer.capabilities.maxTextureSize':num(texture),'gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number':num(buffer)};
  const holes=[];
  function bind(name,n){
    holes.push(n);const e=name==='lighting'?flag(predicate(n,env)):lower(n,env);env[name]=e;return e.code;
  }
  bind('FLOAT',top('FLOAT'));
  const hdr=bind('HDR_OK',top('HDR_OK')),sw=bind('software',top('software')),packed=bind('packed',top('packed'));
  const light=bind('lighting',top('lighting').condition),temporal=bind('temporal',top('temporal'));
  const samples=bind('samples',effectValue(top('post').arguments[1],'msaa'));
  const callback=top('queue').arguments[1],display=top('displayed'),build=top('bloomBuild');
  const use=bind('register',callback.condition),displayed=bind('hasDisplay',display.condition);
  const warm=bind('precompile',build.condition),fallback=bind('fallback',top('canPrepareFallback'));
  const distance=bind('distance',call(root,'setDistanceScale').arguments[0]),edge=bind('edge',top('maxEdge'));
  const debugging=bind('checkErrors',one(root,n=>ts.isBinaryExpression(n)&&n.left.getText()==='renderer.debug.checkShaderErrors','shader check flag').right);
  const token={null:num('(- 1)'),"'loading'":num(1),"''":num(0),"'ready'":num(2)};
  const initial=n=>{holes.push(n);return lower(ts.isAsExpression(n)?n.expression:n,token).code;};
  const symbols=['room','active','hidden','busy','warming','W','H','DPR','view','viewTarget','started','raf','nextId'];
  const values=Object.fromEntries(symbols.map(name=>[name,initial(top(name))]));
  const room=top('roomState').arguments[0],focus=top('focus');
  const valueOf=(object,key)=>initial(effectValue(object,key));
  const initialStatus=and(eq(valueOf(room,'id'),'(- 1)'),eq(valueOf(room,'status'),1),eq(valueOf(room,'progress'),0),
    eq(valueOf(room,'label'),0),eq(valueOf(focus,'pick'),'(- 1)'),eq(valueOf(focus,'f'),1));
  const failure=faults(t,'quality renderer gl timer camera mirror asked post queue gov setTier observer titles focused picks reader contact listen station');
  const g=guarded(t,source,root,'createStation',env,startActions,'6804e989c5b93c300b9777f46d139b42a15b721d898c0550b7f06e03e2a2b12a',
    'All outer statements, declarations, renderer and store setup, public surface and successful initial state. Selected constructors and registrations may fail. Nested bodies are separate functions. Registrations do not eagerly call a frame or disposal listener. No cleanup guarantee after construction failure.',{
      holes,step(k,f,n,pc){
        if(ts.isFunctionDeclaration(n))assert.equal(k,n.name.text+'Def');
        return failure.step(k,f,n,pc);
      },
    });
  t.prove('A failed startup stage cannot publish a usable station. Every normal return passes all registrations once',
    and(eq(g.result.ret,failure.clear),eq(g.result.fail,not(failure.clear)),eq(g.did('result'),failure.clear),
      implies(g.result.ret,and(occurred(g,'renderer gl timer camera mirror post queue gov setTier observer titles focused picks reader contact listen station result'),g.once('listen'),g.once('result')))));
  t.prove('A newly returned station is active and idle with an empty focus and loading status, initial dimensions and no animation token',
    implies(g.result.ret,and(initialStatus,eq(values.room,'(- 1)'),values.active,not(values.hidden),not(values.busy),not(values.warming),
      ...['W','H','DPR'].map(k=>eq(values[k],1)),...['view','viewTarget','raf','nextId'].map(k=>eq(values[k],0)),not(values.started))));
  const list=Object.keys(failure.failed);
  t.prove('A failure prefix never executes a later constructor, registration or return',
    and(...list.map((key,i)=>eq(g.did(key),or(failure.clear,le(i+1,failure.at))))));
  const expectedHDR=or(floated,half),software=and(raw,auto),lighting=and(expectedHDR,lt(0,requested));
  t.prove('HDR uses either floating color format, packed rendering requires full float and lighting requires requested effects',
    and(eq(hdr,expectedHDR),eq(packed,and(floated,not(software))),eq(light,lighting),
      eq(distance,ite(expectedHDR,'1.0','0.01')),eq(edge,ite(le(texture,buffer),texture,buffer))));
  t.prove('Software requires automatic mode and renderer detection. It installs the presentation callback, display copy and governor override',
    and(eq(sw,software),eq(use,software),eq(displayed,software),eq(g.did('disable'),and(g.did('tier'),software))));
  t.prove('Temporal sampling needs a full-float hardware target. Initial multisampling is disabled on mobile or software',
    and(eq(temporal,and(floated,not(software),not(skip))),eq(samples,ite(or(mobile,software),0,4))));
  t.prove('Background bloom preparation is confined to software and never coincides with a lighting fallback',
    and(eq(warm,and(software,not(skipBloom))),eq(fallback,and(lighting,auto,not(software))),not(and(warm,fallback))));
  t.prove('Shader error checks can only be enabled in development with a positive setting',eq(debugging,and(dev,lt('0.0',shader))));
  const specification=one(source.tree('src/engine/types.ts'),n=>ts.isInterfaceDeclaration(n)&&n.name.text==='Station','Station interface');
  const offered=top('station').properties.map(p=>p.name.getText());
  const required=specification.members.map(p=>p.name.getText());
  assert.equal(new Set(offered).size,offered.length);
  assert.deepEqual([...required].sort(),[...offered].sort());
  const slot=t.int('interfaceSlot');
  t.assume(between(slot,0,required.length-1));
  const choose=entries=>entries.reduceRight((r,k,i)=>ite(eq(slot,i),k,r),'(- 1)');
  const mapping=required.map(k=>offered.indexOf(k));
  const origin=required.map(k=>required.indexOf(offered[offered.indexOf(k)]));
  t.prove('Each declared station slot resolves to a unique supplied member with the same name after successful startup',
    implies(g.result.ret,and(between(choose(mapping),0,offered.length-1),eq(choose(origin),slot))));
  t.facts={members:required,cutoffs:list.length,statements:g.ledger.length};
  const warn=one(build,ts.isArrowFunction,'bloom rejection');
  const w=guarded(t,source,warn,'reportBloomFailure',{},'warn','7f53662eb3ce5930c9a3a5f5d44262f27e79ca9791a468ad45d0cb65c61be1bd','The console warning returns normally, so the catch callback recovers.');
  const lost=one(call(root,'canvas.addEventListener'),ts.isArrowFunction,'canvas lost event');
  const l=guarded(t,source,lost,'onContextLost',{},'queue timer','2ffc488a9b5ebdab4ea14ab010f6fff0530d4c7d2f9c90145cb979073b4778ba','One delivery of the context-loss event. Both invalidation handlers return normally.');
  t.prove('A bloom rejection completes its handler normally. Context loss invalidates both the queue and timer once per event',
    and(w.result.next,w.did('warn'),w.once('warn'),l.result.next,occurred(l,'queue timer'),l.once('queue'),l.once('timer')));
  return t;
}

export function probeClaims(source){
  const tree=source.tree(stationFile),root=fn(tree,'createStation'),node=fn(root,'brightness');
  const t=new Theory('station-brightness','Bounds on every pixel sampled by the station debug probe','QF_LIRA');
  const n=call(root,'brightness').arguments[0];
  assert.equal(n.getText(),'7');
  const [outer,inner]=all(node,ts.isForStatement),read=call(node,'gl.readPixels');
  const i=t.int('column'),k=t.int('row'),width=t.int('width'),height=t.int('height');
  const r=t.int('red'),g=t.int('green'),b=t.int('blue');
  t.assume(between(i,1,7),between(k,1,7),between(width,1,2147483647),between(height,1,2147483647),
    ...[r,g,b].map(x=>between(x,0,255)));
  const total=plus(mul(6,sub(i,1)),sub(k,1)),sum=t.int('sumBefore');
  t.assume(between(sum,0,mul(total,765)));
  const increment=one(node,a=>ts.isBinaryExpression(a)&&a.operatorToken.getText()==='+=','pixel accumulation').right;
  const env={n:num(7),i:num(i),k:num(k),'px[0]':num(r),'px[1]':num(g),'px[2]':num(b)};
  const f=guarded(t,source,node,'brightness',env,'size reset horizontal vertical sample accumulate mean',
    '112df7763069d67a7f0010c86a1528a4b17938ac3abc0fab6651c521c28fac98','The only call requests a 7 by 7 division and samples the six internal positions in each direction. Width and height are positive signed 32-bit GL dimensions. The read supplies three bytes. Division has error below 1/16 and is exact on integral results.',{
      holes:[outer.condition,inner.condition,increment],
      step(key,f,n,pc){
        if(key==='horizontal'||key==='vertical')return iteration(f,n,pc,f.test(n.condition),key+' sample');
      },
    });
  assert.equal(read.arguments[0].getText(),'(w * i / n) | 0');assert.equal(read.arguments[1].getText(),'(h * k / n) | 0');
  const selected=and(lt(i,7),lt(k,7));
  t.prove('Only the 36 interior samples issue a read and an accumulation with matching coordinates',
    and(occurred(f,'size reset horizontal mean'),eq(f.did('vertical'),lt(i,7)),occurred(f,'sample accumulate',selected),
      implies(f.did('sample'),between(total,0,35))));
  const next=plus(sum,lower(increment,env).code);
  t.prove('Accumulating one RGB sample preserves the byte-sum bound at every interior grid position',
    implies(f.did('accumulate'),and(eq(next,plus(sum,r,g,b)),between(next,sum,mul(plus(total,1),765)),le(next,27540))));
  t.prove('At the last sample the returned mean is finite and lies between black and white',
    implies(and(eq(i,6),eq(k,6)),and(eq(plus(total,1),36),between(next,0,27540),
      between(op('/',op('to_real',next),'108.0'),'0.0','255.0'))));
  const extent=t.int('dimension'),slot=t.int('sampleSlot'),q=t.int('truncated'),rem=t.int('remainder');
  const error=t.real('rounding');
  t.assume(between(extent,1,2147483647),between(slot,1,6),between(rem,0,6),between(error,'(- 0.0625)','0.0625'),
    implies(eq(rem,0),eq(error,'0.0')));
  const product=[1,2,3,4,5,6].reduceRight((r,s)=>ite(eq(slot,s),mul(extent,s),r),0);
  t.assume(eq(product,plus(mul(q,7),rem)));
  const result=plus(op('/',op('to_real',product),'7.0'),error);
  t.prove('For either dimension the product is exact and integer truncation selects a pixel inside the buffer',
    and(lt(product,9007199254740991),between(q,0,sub(extent,1)),le(op('to_real',q),result),
      lt(result,op('to_real',plus(q,1))),lt(q,2147483647)));
  t.cover('A one-pixel drawing buffer still admits every internal sample index',and(eq(extent,1),eq(slot,6),eq(q,0)));
  return t;
}

export function unitClaims(source){
  const tree=source.tree(stationFile),root=fn(tree,'createStation');
  const t=new Theory('station-units','Projection units, model selection and warm-up deadlines','QF_NIRA');
  const tan=t.real('tangent'),scale=t.real('reciprocal'),height=t.real('height'),mirror=t.real('mirror');
  t.assume(lt('0.0',tan),lt('0.0',scale),lt('0.0',height),lt('0.0',mirror));
  const pixel=fn(root,'pixelScale'),den=v(pixel,'f');
  const factor=lower(den,{'tanHalf(camera.fov)':real(tan)}).code;
  const f=guarded(t,source,pixel,'pixelScale',{},'compute reflected main','52d4cfd0dfc3d0716630e624d233c24c2a5dab6bdc574ec8f5050ccfa604a7e0',
    'Positive tangent and buffer heights. Both divisions use the same reciprocal. The symbolic model checks the common factor, linearity and sign, and the native replay checks actual JavaScript division.',{holes:[den]});
  t.prove('The projection denominator is twice the positive tangent. Both pixel densities use the same positive factor',
    and(occurred(f,'compute reflected main'),eq(factor,mul('2.0',tan)),lt('0.0',factor),lt('0.0',mul(height,scale)),
      lt('0.0',mul(mirror,scale)),eq(mul(height,mul(mirror,scale)),mul(mirror,mul(height,scale)))));
  const warm=fn(root,'warm'),finish=v(warm,'finishPass'),stale=v(warm,'stale');
  const pick=one(v(warm,'pose'),ts.isArrowFunction,'requested inspection');
  const stop=t.real('deadline'),now=t.real('now'),gone=t.bool('otherRoom'),lost=t.bool('contextLost');
  const cap=lower(finish.body.arguments[1],{end:real(stop),'performance.now()':real(now)}).code;
  assert.equal(finish.body.expression.getText(),'drained');assert.equal(finish.body.arguments[0].getText(),'gl');
  const skip=predicate(stale.body,{'r !== room':flag(gone),'gl.isContextLost()':flag(lost)});
  t.prove('Warm pass waiting never exceeds five seconds or the remaining time. An expired deadline gives a nonpositive wait',
    and(le(cap,'5000.0'),le(cap,sub(stop,now)),implies(le(stop,now),le(cap,'0.0')),
      implies(between(sub(stop,now),'0.0','5000.0'),eq(cap,sub(stop,now)))));
  t.prove('A different current room or a lost context vetoes subsequent warm passes',eq(skip,or(gone,lost)));
  const requested=t.real('modelId'),available=t.real('inspectionId');
  t.assume(lt('0.0',requested),le('0.0',available));
  const match=predicate(pick.body,{'p.inspection?.key':real(available),model:real(requested)});
  t.prove('The warm preview can select only the requested inspection and ignores a missing key',
    and(eq(match,eq(available,requested)),implies(eq(available,'0.0'),not(match))));
  for(const [node,name] of [[pick,'warmInspection'],[finish,'finishPass'],[stale,'stalePass']]){
    source.account(t,node,name,'body',{notes:'Pure selector with observed clock, current room, context flag and inspection key. Draining accepts the computed timeout. The proof does not bound driver latency.'});
  }
  return t;
}

export async function stationStart(source){
  const t=setupClaims(source);
  t.facts.replay=await stationApiReplay(source);
  const root=source.tree(stationFile),sleep=v(root,'sleep'),callback=one(sleep.body,ts.isArrowFunction,'timer executor');
  const jobs=[];
  assert.equal(sleep.body.expression.getText(),'Promise');
  const api=fragment([local(root,'sleep').parent.parent],['sleep'],{setTimeout:(callback,ms)=>jobs.push({callback,ms})});
  const timer=call(fn(root,'createStation'),'sleep').arguments[0];
  assert.equal(timer.getText(),'245');
  let done=false;
  const wait=api.sleep(245).then(()=>{done=true;});
  assert.equal(jobs.length,1);assert.equal(jobs[0].ms,245);assert(!done);
  jobs[0].callback();await wait;assert(done);
  for(const [n,name] of [[sleep,'sleep'],[callback,'sleepTimer']]){
    source.account(t,n,name,'finite',{notes:'The only station call schedules a delay of 245 milliseconds. A controlled timer confirms the promise waits for that callback. No real-time guarantee.'});
  }
  const probe=probeClaims(source),brightness=fn(root,'brightness');
  const gl={RGBA:1,UNSIGNED_BYTE:2};
  const {brightness:sample}=fragment([brightness],['brightness'],{gl});
  let probes=0;
  for(const [w,h] of [[1,1],[2,3],[6,7],[7,7],[1920,1080],[2147483647,2147483647]]){
    gl.drawingBufferWidth=w;gl.drawingBufferHeight=h;
    let sum=0,step=0;
    gl.readPixels=(x,y,width,height,fmt,kind,bytes)=>{
      assert.equal(x,Math.floor(w*(1+Math.floor(step/6))/7));assert.equal(y,Math.floor(h*(1+step%6)/7));
      assert.equal(width*height,1);assert.equal(fmt,gl.RGBA);assert.equal(kind,gl.UNSIGNED_BYTE);
      const pixel=[(x+step)%256,(y+41)%256,(x+y)%256,255];bytes.set(pixel);
      sum+=pixel[0]+pixel[1]+pixel[2];step++;probes++;
    };
    assert.equal(sample(7),sum/108);assert.equal(step,36);
  }
  probe.facts={probes};
  return [t,probe,unitClaims(source)];
}
