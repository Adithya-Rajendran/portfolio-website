// Texture replacement, level-of-detail transitions and time to completion.
import assert from 'node:assert/strict';
import { ts, one, method, local, call } from '../lib/source.mjs';
import { Theory, and, eq, op, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { z,u,formula,mul,add,sub,le,min } from '../lib/scalars.mjs';
import { blendReplay } from '../lib/blend-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b);
const v=(node,k)=>local(node,k).initializer;

const exact='Normal texture ownership with distinct old and new resources. Clock values, level biases and smoothstep use exact real arithmetic. WebGL binding, setters and disposal complete normally.';

export function installClaims(source){
  const node=method(source.tree(textureFile),'install');
  const t=new Theory('texture-install','Texture replacement and blending across interrupted changes in resolution','QF_LIRA');
  const before=t.bool('oldCompressed'),current=t.bool('newCompressed'),filter=t.bool('trilinear'),array=t.bool('isArray');
  const bias=t.bool('hasBias'),exists=t.bool('stored'),pending=t.bool('ongoing');
  const a=t.real('oldCount'),b=t.real('newCount'),prev=t.real('priorLevel');
  t.assume(between(a,'1.0','32.0'),between(b,'1.0','32.0'),between(prev,z,sub(a,u)),implies(pending,before));
  const remainder=v(node,'remaining');
  assert.equal(remainder.operatorToken.getText(),'??');assert.equal(remainder.left.getText(),'this.blends.get(entry)?.level');
  const retained=ite(pending,prev,formula(remainder.right,{}));
  const from=v(node,'from'),h=v(node,'handle'),textureTarget=v(node,'target');
  const delta=formula(from,{'texture.mipmaps.length':real(b),'old.mipmaps.length':real(a),remaining:real(retained)});
  const handle=predicate(h,{from:real(delta),'this.handle(texture)':flag(exists)});
  const env={'entry.u.lodBias':flag(bias),'old instanceof THREE.CompressedTexture':flag(before),
    'texture instanceof THREE.CompressedTexture':flag(current),'texture.minFilter === THREE.LinearMipmapLinearFilter':flag(filter),handle:flag(handle)};
  const g=guarded(t,source,node,'textures.install',env,'old remaining remove reset from handle target blend lod register replace release','e6acee7491cbba81ffaec3278c0e773a1d452aa27980f369cfceff20684d58bb',exact,
    {holes:[remainder,from,h,textureTarget]});
  const target=lower(textureTarget,{'entry.layer':flag(array),TEXTURE_2D:num(3553),TEXTURE_2D_ARRAY:num(35866)}).code;
  assert.equal(Number(v(source.tree(textureFile),'TEXTURE_2D').text),3553);
  assert.equal(Number(v(source.tree(textureFile),'TEXTURE_2D_ARRAY').text),35866);
  const eligible=and(before,current,filter),additional=add(sub(b,a),ite(pending,prev,z));
  const start=and(eligible,exists,lt(z,additional));
  t.prove('Every install forgets the previous blend, resets any bias and replaces the texture before optional release',
    and(occurred(g,'old remaining remove replace release'),eq(g.did('reset'),bias)));
  t.prove('Unfinished level bias carries over into the mip difference but cannot exceed the new maximum level',
    and(eq(delta,additional),le(delta,sub(b,u))));
  t.prove('Blend registration requires trilinear compressed textures, storage and positive detail gain',
    and(occurred(g,'from handle',eligible),occurred(g,'target blend lod register',start)));
  t.prove('The new clamp uses the matching array or single-image target and preserves the effective level at handoff',
    implies(start,and(eq(target,ite(array,35866,3553)),lt(z,delta),le(delta,sub(b,u)),eq(sub(b,delta),sub(a,retained)))));
  t.cover('A new upload can interrupt a nonzero blend without changing the mip count',and(start,pending,eq(a,b),lt(z,prev)));
  return t;
}
export function lodClaims(source){
  const m=method(source.tree(textureFile),'setLod');
  const t=new Theory('texture-lod','Hardware minimum level and optional material bias','QF_LIRA');
  const target=t.int('target'),handle=t.int('handle'),level=t.real('level'),bias=t.bool('hasBias');
  const bind=call(m,'this.renderer.state.bindTexture').arguments,set=call(m,'gl.texParameterf').arguments;
  const assign=m.body.statements[3].thenStatement.expression.right;
  assert.equal(bind.length,2);assert.equal(set.length,3);assert.equal(set[1].getText(),'gl.TEXTURE_MIN_LOD');
  const g=guarded(t,source,m,'textures.setLod',{'entry.u.lodBias':flag(bias)},'context bind set bias','aa6b923fbd60ec076c8650ae42559a3c165eb8172b4c938a09cfa27a778cc389',exact,
    {holes:[...bind,...set,assign]});
  const vars={target:num(target),handle:num(handle),level:real(level)};
  t.prove('The bound handle receives the exact requested level on the same texture target',
    and(occurred(g,'bind set'),eq(lower(bind[0],vars).code,target),eq(lower(bind[1],vars).code,handle),
      eq(lower(set[0],vars).code,target),eq(lower(set[2],vars).code,level)));
  t.prove('An available material bias follows the hardware limit',and(eq(g.did('bias'),bias),eq(lower(assign,vars).code,level)));
  return t;
}

export function advanceClaims(source){
  const m=method(source.tree(textureFile),'advanceBlends');
  const t=new Theory('texture-advance','Monotone time, capped catch-up and exact blend deadline','QF_NIRA');
  const visit=t.bool('member'),old=t.real('lastTime'),now=t.real('now'),elapsed=t.real('elapsed');
  const start=t.real('from'),ratio=t.real('progressFraction'),curve=t.real('smooth');
  const loop=one(m,ts.isForOfStatement,'blend loop'),dt=v(m,'dt'),progress=v(m,'progress'),clamp=progress.arguments[1];
  const increase=loop.statement.statements[3].expression,assign=loop.statement.statements[5].expression.right;
  assert.equal(increase.operatorToken.getText(),'+=');assert.equal(increase.left.getText(),'blend.elapsed');
  assert.equal(clamp.operatorToken.getText(),'/');assert.equal(clamp.left.getText(),'blend.elapsed');
  const env={now:real(now),'blend.last':real(old),'blend.from':real(start)};
  const difference=formula(dt,env),duration=formula(clamp.right,env);
  const gain=formula(increase.right,{dt:real(difference)});
  const p=formula(progress,{[clamp.getText()]:real(ratio)});
  const smooth=call(assign,'THREE.MathUtils.smoothstep');
  assert.equal(smooth.getText(),'THREE.MathUtils.smoothstep(progress, 0, 1)');
  const level=formula(assign,{...env,[smooth.getText()]:real(curve)});
  const limit=add('220.0',mul('140.0',start));
  t.assume(lt(z,start),le(start,'31.0'),le(z,elapsed),lt(elapsed,limit),le(z,ratio),between(curve,z,u));
  const step=and(visit,lt(old,now)),updated=add(elapsed,ite(step,gain,z));
  const test={dt:real(difference),progress:real(p)};
  const g=guarded(t,source,m,'textures.advanceBlends',test,'now loop delta last increment progress level apply remove','ed5e6fc67723d2ece18ae08899f91786c8a1bd7aa087dfd2ecb5e3a4bab25e9b',
    exact+' One live entry, elapsed below its duration and a nonnegative normalized progress quotient. A separate positive-denominator lemma relates this quotient to the clock. The smoothstep contract comes from the cubic easing proof.',
    {holes:[dt,progress,increase.right,assign],step(key,f,n,pc){if(key==='loop')return iteration(f,n,pc,visit,'entry');}});
  t.prove('Only an advancing clock changes the last time or applies a new level',
    and(eq(g.did('delta'),visit),occurred(g,'last increment progress level apply',step)));
  t.prove('Time advances by the lesser of the positive clock difference and 50 milliseconds',
    implies(step,and(lt(elapsed,updated),le(updated,add(elapsed,'50.0')),eq(gain,min(sub(now,old),'50.0')))));
  t.prove('The duration is 220 plus 140 milliseconds per starting level and lies in the finite permitted interval',
    and(eq(duration,limit),between(duration,'220.0','4560.0')));
  t.prove('The capped quotient stays in the unit interval. Removal requires a reached deadline and an active step',
    and(between(p,z,u),eq(g.did('remove'),and(step,le(u,ratio)))));
  t.prove('For any positive duration the real quotient reaches one exactly when elapsed time reaches the duration',
    implies(eq(mul(duration,ratio),updated),eq(le(u,ratio),le(duration,updated))));
  t.prove('The new level remains bounded and ends at zero for a complete easing result',
    and(between(level,z,start),implies(eq(curve,u),eq(level,z))));
  const before=t.real('priorCurve');
  t.prove('Any ordered pair of eased progress values gives levels in reverse order',
    implies(between(before,z,curve),le(level,mul(start,sub(u,before)))));
  return t;
}
export function textureBlend(source){
  const t=installClaims(source);t.facts=blendReplay(source);
  return [t,lodClaims(source),advanceClaims(source)];
}
