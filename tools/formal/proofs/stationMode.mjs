// Station tier configuration, resolution changes and recovery shader dispatch.
import assert from 'node:assert/strict';
import { ts, fn, call, local, one } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, not, ite, op, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { assignment, expression, effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { stationFile } from './handoff.mjs';

const normal='Renderer, controller and host calls return normally. Effects are checked at the call boundary. No reentry or unrelated changes to captured state.';
const body=(tree,k)=>local(tree,k).initializer;

const bool=(t,expr,env,name)=>t.bool(name,predicate(expr,env));
const mt=(name,v)=>op('<=',name,v);
const ge=(name,v)=>op('>=',name,v);

export function tierPolicy(source){
  const t=new Theory('tier-policy','Tier selection, mirror samples and effect levels','QF_LIRA');
  const root=source.tree(stationFile),fast=body(root,'detailed'),low=body(root,'economy'),first=body(root,'firstTier');
  const auto=t.bool('automatic'),software=t.bool('software'),mobile=t.bool('mobile'),quality=t.int('qualityTag');
  const tierQuery=t.bool('tierQuery'),tierOn=t.bool('tierNonzero'),msaa=t.bool('msaaNonzero');
  const pin=t.bool('tierPinned'),temporal=t.bool('temporal'),fx=t.bool('effects'),light=t.bool('lighting');
  const old=t.int('previous'),next=t.int('requested'),lighting=t.int('currentLevel');
  t.assume(between(quality,0,2),between(old,'(- 1)',1),between(next,0,1),between(lighting,0,2));
  const env={automatic:flag(auto),software:flag(software),mobile:flag(mobile),quality:num(quality),"'ultra'":num(1),"'economy'":num(2)};
  const detailed=bool(t,fast.body,env,'detailed'),economy=bool(t,low.body,env,'economy');
  const chosen=lower(first.body,{"Q.has('tier')":flag(tierQuery),"num('tier', 0)":flag(tierOn),
    "num('msaa', mobile || software ? 0 : 4)":flag(msaa)}).code;
  t.prove('Detailed and economy resolution are disjoint. Detailed needs automatic hardware on a nonmobile device',
    and(not(and(detailed,economy)),eq(detailed,and(auto,eq(quality,1),not(mobile),not(software))),eq(economy,and(auto,eq(quality,2)))));
  t.prove('The first tier is always zero or one, with an explicit tier taking priority over the sample count',
    and(between(chosen,0,1),eq(eq(chosen,1),ite(tierQuery,tierOn,not(msaa)))));
  for(const [node,name] of [[first,'firstTier'],[fast,'detailed'],[low,'economy']])
    source.account(t,node,name,'body',{notes:'A three-way quality tag distinguishes ultra, economy and all other values. Query results are represented by their numeric truth values.'});
  const controller=fn(root,'controller'),[ret]=controller.body.statements;
  assert.equal(controller.body.statements.length,1);
  assert(ts.isReturnStatement(ret)&&ts.isNewExpression(ret.expression));
  assert.equal(ret.expression.expression.getText(),'Governor');
  const settings=ret.expression.arguments[0];
  const fields={pinned:'PINNED_SCALE',tierPinned:null,tier:'firstTier()',hasGpuTimer:'timer.has',fxPinned:"Q.has('fx')",target:null};
  assert.equal(settings.properties.length,Object.keys(fields).length);
  for(const [k,v] of Object.entries(fields))if(v)assert.equal(effectValue(settings,k).getText(),v);
  const pinned=predicate(effectValue(settings,'tierPinned'),{TIER_PINNED:flag(pin),'economy()':flag(economy)});
  const rate=lower(effectValue(settings,'target'),{'detailed()':flag(detailed)}).code;
  t.prove('Economy pins the tier. Only a detailed controller targets 45 frames per second',
    and(eq(pinned,or(pin,and(auto,eq(quality,2)))),eq(rate,ite(detailed,45,60))));
  source.account(t,controller,'controller','control',{notes:'Checks all six Governor constructor arguments, with the constructor treated as an external effect.'});
  const set=fn(root,'setTier'),level=body(set,'level');
  const convert={t:num(next),'gov.fx':flag(fx),temporal:flag(temporal),"'off'":num(0),"'cheap'":num(1),"'full'":num(2)};
  const selector=t.int('level',lower(level,convert).code);
  const msaaCall=call(set,'post.setMSAA').arguments[0],fxaa=call(set,'post.setFXAA').arguments[0];
  const mirror=assignment(expression(set.body.statements[0].thenStatement.statements[3]))[1];
  const lod=assignment(expression(set.body.statements[0].thenStatement.statements[5]))[1];
  const st=guarded(t,source,set,'setTier',{t:num(next),tier:num(old),lighting:flag(light),'lighting.level':num(lighting),level:num(selector)},
    'assign msaa fxaa mirror dispose lod choose apply','4c8469c9cfc792000fff9499b798e16b7dfdad45cdf89c04b5f7614b19a03f58',normal,{holes:[msaaCall,fxaa,mirror,lod,level]});
  const changed=ne(old,next),expected=ite(eq(next,0),4,0);
  t.prove('A tier change alone resets sampling and disposes of the old mirror target',
    and(occurred(st,'assign msaa fxaa mirror dispose lod',changed),st.once('dispose'),st.did('choose')));
  t.prove('The post and mirror sample counts agree. Temporal AA and FXAA cannot both be enabled',
    and(eq(lower(msaaCall,convert).code,expected),eq(lower(mirror,convert).code,expected),
      eq(predicate(fxaa,convert),and(eq(next,1),not(temporal))),eq(lower(lod,convert).code,ite(eq(next,1),'0.8','0.0'))));
  t.prove('A present lighting controller updates exactly when the requested level differs, even at the same tier',
    and(eq(selector,ite(fx,ite(eq(next,0),2,1),0)),eq(st.did('apply'),and(light,ne(selector,lighting)))));
  return t;
}

export function scaleSetup(source){
  const t=new Theory('scale-setup','Controller and canvas scale decisions','QF_LIRA');
  const tree=source.tree(stationFile);
  const auto=t.bool('automatic'),time=t.bool('temporal'),software=t.bool('software'),busy=t.bool('busy'),room=t.bool('room');
  const pinned=t.bool('pinned'),detailed=t.bool('detailed'),mobile=t.bool('mobile'),hand=t.bool('handheld'),economy=t.bool('economy');
  const tier=t.int('tier'),slow=t.int('slowFrames'),dpr=t.real('deviceRatio'),ask=t.real('askedRatio');
  t.assume(between(tier,0,1),between(slow,0,5),op('>',dpr,'0.0'),op('>',ask,'0.0'));
  const basic={automatic:flag(auto),temporal:flag(time),software:flag(software),room:flag(room),busy:flag(busy),
    'gov.scalePinned':flag(pinned),'detailed()':flag(detailed),mobile:flag(mobile),handheld:flag(hand),'economy()':flag(economy),tier:num(tier)};
  const ratioFn=fn(tree,'pixelRatio'),screen=call(ratioFn,'screenRatio'),args=screen.arguments[3];
  const mobil=effectValue(args,'mobile'),eco=effectValue(args,'economy');
  const ratioResult=ratioFn.body.statements.at(-1).expression;
  const r=guarded(t,source,ratioFn,'pixelRatio',{},'screen return','3b68d82ed6e3359fc3461193dec5e332529d2f3f185f856b86752f3590f1fc18',normal+' A requested device ratio and the display ratio are both positive.',
    {holes:[mobil,eco,ratioResult]});
  const decided=lower(ratioResult,{DPR:real(dpr),"num('dpr', ratio)":real(ask)}).code;
  t.prove('A handheld in detailed mode uses the mobile screen budget. Economy chooses a desktop or handheld cap',
    and(eq(predicate(mobil,basic),or(mobile,and(hand,detailed))),
      eq(lower(eco,{...basic,"'desktop'":num(1),"'handheld'":num(2),undefined:num(0)}).code,ite(economy,ite(hand,2,1),0))));
  t.prove('Pixel ratio cannot exceed the device or requested value',and(r.result.ret,op('>',decided,'0.0'),mt(decided,dpr),mt(decided,ask),or(eq(decided,dpr),eq(decided,ask))));
  const limit=guarded(t,source,fn(tree,'limit'),'limit',{...basic,t:num(tier)},'unit query sample','9ff52712d70441e2cfb77d7d2915c146364125df22ea4c25182da567b9f1a270',normal);
  const extra=and(eq(tier,0),time,detailed);
  t.prove('Only a detailed temporal frame at tier zero may request more than unit sampling',
    and(occurred(limit,'query sample',extra),eq(limit.did('unit'),not(extra))));
  const config=fn(tree,'configureScale'),reduced=body(config,'reduced');
  const set=guarded(t,source,config,'configureScale',basic,'request bounds floor temporal return','5a2038000c6dc00988650583a48f837e0577dc643db3f52c0b913b5f77625bf6',normal,{holes:[reduced]});
  const stressed=lower(reduced,{...basic,'pixelRatio(true)':num(1),ratio:num(0)}).code;
  t.prove('Every controller receives a minimum. Automatic temporal mode alone installs the temporal floor',
    and(occurred(set,'request bounds floor return'),eq(set.did('temporal'),and(auto,time)),eq(stressed,ite(auto,1,0))));
  const apply=fn(tree,'applyScale'),output=assignment(expression(apply.body.statements[3]))[1],rw=body(apply,'rw'),rh=body(apply,'rh');
  const f=guarded(t,source,apply,'applyScale',basic,
    'config max clamp output size base factor reflection pixels samples dimensions main post mirror vector pixelScale','3da8763d0f3a98ed9125d6a7b6526f1192ec2a44e117f3c3ff31cef4d878811c',normal,{holes:[output,rw,rh]});
  const out=lower(output,{...basic,'canvasRatio(ratio, reduced, gov.scale)':num(1),ratio:num(0)}).code;
  t.prove('Scale clamping affects only unpinned frames and only constrained tier uses a reduced canvas ratio',
    and(eq(f.did('clamp'),not(pinned)),eq(out,tier),occurred(f,'config max output')));
  t.prove('Drawing buffer resize is deferred only for a nonbusy software room. Reflection sizes and pixel scale are always applied',
    and(eq(f.did('size'),not(and(software,room,not(busy)))),occurred(f,'base factor reflection pixels samples dimensions main post mirror vector pixelScale')));
  const width=t.int('roundedWidth'),height=t.int('roundedHeight');
  const dimension=(node,input,axis)=>lower(node,{['Math.round('+axis+' * reflected * reflScale)']:num(input)}).code;
  const widthOut=dimension(rw,width,'cw'),heightOut=dimension(rh,height,'ch');
  t.prove('Both reflection dimensions saturate independently at eight pixels',
    and(eq(widthOut,ite(mt(width,8),8,width)),eq(heightOut,ite(mt(height,8),8,height))));
  const delay=body(tree,'delayed');
  const delayed=predicate(delay.body,{...basic,slowFrames:num(slow)});
  t.prove('Software is delayed unconditionally. Hardware delays only after the third slow frame',
    eq(delayed,or(software,ge(slow,3))));
  source.account(t,delay,'delayed','body',{notes:'The slow frame counter is in its clamped range of zero to five.'});
  return t;
}

export function shaderPolicy(source){
  const t=new Theory('shader-setup','Fallback shader scheduling and render-state release');
  const tree=source.tree(stationFile),node=fn(tree,'prepareFallback'),compile=body(node,'compile');
  const lighting=t.bool('lighting'),idle=t.bool('idleSupport'),started=t.bool('started'),lost=t.bool('lost'),fx=t.bool('effects');
  const schedule=guarded(t,source,node,'prepareFallback',{lighting:flag(lighting),"typeof requestIdleCallback === 'function'":flag(idle)},
    'disable callback idle timer','a606545b6ebd3729a5b0c5fa45ffef8a80cc7d5954cdd79a09260da36ce2779c',normal,{holes:[compile]});
  const run=guarded(t,source,compile,'compileFallback',{started:flag(started),'gl.isContextLost()':flag(lost),'gov.fx':flag(fx)},
    'precompile','4e4d0ebe33ac17d394a8768dbd6b1abb1717c897bbc52a5d36936141fbeda999',normal+' Conditions are sampled at invocation, independently of scheduling time.');
  const reject=one(compile.body,ts.isArrowFunction,'shader rejection logger');
  assert.equal(reject.body.getText(),"console.warn('The fallback shader was not built ahead', e)");
  source.account(t,reject,'precompileFailure','shape',{notes:'A rejected precompile reports the error to the console.'});
  t.prove('Only an existing lighting system can schedule one fallback, preferring idle time over the timer',
    and(occurred(schedule,'disable callback',lighting),eq(schedule.did('idle'),and(lighting,idle)),eq(schedule.did('timer'),and(lighting,not(idle)))));
  t.prove('Deferred compilation rechecks station start, context health and effects at callback time',
    eq(run.did('precompile'),and(started,not(lost),fx)));
  const probe=fn(tree,'releaseProbe'),item=probe.body.statements[0].expression;
  assert.equal(probe.body.statements.length,2);assert.equal(item.getText(),'probe?.dispose()');
  const [name,rhs]=assignment(expression(probe.body.statements[1]));assert.equal(name,'probe');
  const exists=t.bool('probe'),after=predicate(rhs,{null:flag(false),probe:flag(exists)});
  t.prove('Releasing a probe twice cannot dispose the same handle twice and leaves no reference',
    and(not(after),not(and(exists,after))));
  source.account(t,probe,'releaseProbe','control',{notes:'The captured probe is nulled after optional disposal. The disposal must return normally without reentry.'});
  return t;
}

export function stationMode(source){
  return [tierPolicy(source),scaleSetup(source),shaderPolicy(source)];
}
