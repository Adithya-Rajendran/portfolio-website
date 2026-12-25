// Fixed-caster invalidation, shadow kernel normalization and material hooks.
import assert from 'node:assert/strict';
import { ts, parse, all, fn, local } from '../lib/source.mjs';
import { Theory, and, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { sunlightReplay } from '../lib/sunlight-replay.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';

import { z, u, mul, add } from '../lib/scalars.mjs';
export const sunFile='src/engine/sunlight.ts';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const normal='The target may be disposed between draws. No reentrant disposal. Camera and vector operations return normally. Draw may throw. Equality compares renderer identity and direction components.';

export function shadowCache(source){
  const m=fn(source.tree(sunFile),'windowShadowPass'),[dispose,draw]=arrows(m);
  const t=new Theory('sun-cache','Static and moving shadow updates, invalidation and retry after a failed draw');
  const fixed=t.bool('fixed'),owner=t.int('owner'),renderer=t.int('renderer'),same=t.bool('equalDirection'),fault=t.bool('drawError');
  t.assume(op('>=',owner,0),op('>',renderer,0));
  const a=guarded(t,source,m,'windowShadowPass',{fixedCasters:flag(fixed)},'direct clone null subscribe callback',
    'b5def97c1cb6ef5b7af0e6e91286aea386150033af70cfb1c96f7039922fa869',normal,{holes:[draw.body,dispose.body]});
  const d=guarded(t,source,dispose,'windowShadowPass.disposed',{},'invalidate','482ae9121b18db483bd1159f5dc956b519de919d9dbe7aec94787fbc90ff31e7',normal);
  const g=guarded(t,source,draw,'windowShadowPass.draw',{'owner === renderer':flag(eq(owner,renderer)),'direction.equals(sun)':flag(same)},
    'invalidate draw remember own','c52a0aa4db207eb50571830417d1d50e2a1316406ec908e607dc051dc27e064c',normal,
    {step(k,f,n,pc){if(k==='draw')return f.mayThrow(n,pc,fault,'draw failure');}});
  const cached=and(eq(owner,renderer),same),refresh=not(cached);
  t.prove('Moving casters always receive the direct draw function, fixed casters clone direction and subscribe to disposal',
    and(eq(a.did('direct'),not(fixed)),occurred(a,'clone null subscribe callback',fixed)));
  t.prove('Only an exact owner and direction match skips the fixed-caster draw',
    and(occurred(g,'invalidate draw',refresh),occurred(g,'remember own',and(refresh,not(fault))),eq(g.result.fail,and(refresh,fault))));
  const saved=ite(g.did('own'),renderer,ite(g.did('invalidate'),0,owner));
  t.prove('A failed draw leaves no valid owner. Every successful exit makes the current renderer the owner',
    and(eq(saved,ite(g.result.fail,0,renderer)),implies(eq(owner,0),g.did('draw'))));
  const bad=t.bool('lostTarget'),again=t.int('nextRenderer'),equal=t.bool('nextEqual');
  t.assume(lt(0,again));
  const final=ite(and(bad,d.did('invalidate')),0,saved);
  t.prove('After disposal or a thrown draw no renderer can reuse the old result',
    eq(and(eq(final,again),equal),and(not(bad),not(g.result.fail),eq(renderer,again),equal)));
  return t;
}
function glsl(owner,pattern){
  const match=owner.getText().match(pattern);
  assert(match?.[1]);
  const raw=match[1],offset=match.index+match[0].lastIndexOf(raw);
  const text=raw.replace(/\b(\d+)\.(?![0-9])/g,'$1.0').replaceAll('==','===');
  assert(/^[a-z0-9. +*/?:=()-]+$/.test(text));
  const syntax=parse('scalar.ts','const result='+text+';');
  assert.equal(syntax.statements.length,1);
  const start=owner.getStart()+offset;
  const span={getSourceFile:()=>owner.getSourceFile(),getStart:()=>start,end:start+raw.length};
  return {node:v(syntax,'result'),span};
}
export function shadowKernel(source){
  const f=v(source.tree(sunFile),'windowShadow');
  const t=new Theory('sun-kernel','Shadow lookup bounds and energy of the four by four kernel','QF_NIRA');
  const weight=glsl(f,/float w=([^;]+);/),divide=glsl(f,/return (open[^;]+);/);
  const resolution=f.body.templateSpans[2].expression;
  source.review('Shadow kernel, integer clamp and depth lookup',[f],'a7f45758909912d0d713c1e2a13726392f9c50bc850adf58974600113b268858',[weight.span,divide.span,resolution]);
  const n=t.int('inputSize'),px=t.int('tapX'),py=t.int('tapY'),base=t.int('corner');
  const value=lower(resolution,{'Math.floor(size)':num(n)}).code;
  t.assume(between(n,0,2147483644),between(px,0,3),between(py,0,3),between(base,'(- 2)',n));
  const end=op('-',value,1);
  const tap=op('+',base,px);
  const coordinate=ite(lt(tap,0),0,ite(lt(end,tap),end,tap));
  t.prove('The integer resolution is positive and every clamped sample lies inside the texture',
    and(eq(value,ite(eq(n,0),1,n)),between(coordinate,0,end),between(tap,'(- 2)',2147483647)));
  const a=t.real('fractionX'),b=t.real('fractionY');
  t.assume(between(a,z,u),between(b,z,u));
  const sample=(i,j)=>lower(weight.node,{i:num(i),j:num(j),'f.x':real(a),'f.y':real(b),'1.0':real(u)}).code;
  const index=[0,1,2,3];
  const total=op('+',...index.flatMap(i=>index.map(j=>sample(i,j))));
  const w=sample(px,py);
  t.prove('The sixteen weights sum to nine for every subpixel position',eq(total,'9.0'));
  t.prove('Every tap contributes a nonnegative weight of at most one',between(w,z,u));
  const open=t.real('open'),used=t.real('processed'),lit=t.bool('comparison');
  t.assume(between(open,z,used),between(used,z,'9.0'));
  const next=add(open,ite(lit,w,z));
  t.prove('Accumulating a binary comparison preserves zero through processed total weight',
    between(next,z,add(used,w)));
  const output=lower(divide.node,{open:real(open),'9.0':real('9.0')});
  t.prove('After all comparisons visibility is between zero and one, with exact endpoints for full light and shadow',
    implies(eq(used,total),and(between(output.code,z,u),eq(mul(output.code,'9.0'),open))));
  body(source,t,f,'windowShadow','The template emits a fixed four by four loop. Integer coordinates use clamp with a positive representable resolution. Real-valued interpolation and binary depth comparisons exclude floating-point and driver behavior. Resolution is the floor of a nonnegative size before the source clamp.');
  return t;
}
export function sunlightHooks(source){
  const m=fn(source.tree(sunFile),'receiveWindowSun'),[visit,compile,key]=arrows(m);
  const t=new Theory('sun-hooks','Material deduplication and shader hooks on transparent and opaque objects');
  const member=t.bool('materialField'),standard=t.bool('standard'),next=t.bool('nextMaterial'),transparent=t.bool('transparent');
  const condition=v(visit,'m').condition;
  const prepare=guarded(t,source,visit,'receiveWindowSun.visit',{'m instanceof THREE.MeshStandardMaterial':flag(and(standard,predicate(condition,{"'material' in o":flag(member)})))},
    'material add','f6a98847d667b4cdcc7ff077106eca2d729175af5f948816fcbdad08674eb361',normal,{holes:[condition]});
  const notes='Direct material properties that hold a MeshStandardMaterial are considered. Array-valued materials are skipped by the source. Set iteration visits each unique object once. Shader chunk markers are assumed unique, present and not reintroduced by the supplied text.';
  const g=guarded(t,source,m,'receiveWindowSun',{'m.transparent':flag(transparent)},
    'materials traverse loop blend src dst srcAlpha dstAlpha compile key update',
        '75e6082325954c67265c050d4eac2069d4a989141a3b14587593a0066315baac',notes,
    {holes:[visit.body,compile.body],step(k,f,n,pc){if(k==='loop')return iteration(f,n,pc,next,'unique material');}});
  const c=guarded(t,source,compile,'receiveWindowSun.compile',{'m.transparent':flag(transparent)},
    'uniforms lighting depth','e56548065304e24817a4f032136c6d689d1d731943186aab3d886b05e9bc0893',notes);
  source.account(t,key,'receiveWindowSun.programKey','shape',{notes:'Reviewed key includes transparency, depth scale and visibility source.'});
  const prior=t.bool('alreadyPresent'),old=t.int('priorSize');
  t.assume(between(old,0,max),implies(prior,lt(0,old)));
  const size=plus(old,ite(and(prepare.did('add'),not(prior)),1,0));
  t.prove('Only direct standard material fields can be inserted. Repeat visits to the same material cannot grow the set',
    and(eq(prepare.did('add'),and(member,standard)),eq(lt(old,size),and(member,standard,not(prior)))));
  t.prove('Every unique selected material gets both hooks and an update. Only transparent materials get blend settings',
    and(occurred(g,'compile key update',next),occurred(g,'blend src dst srcAlpha dstAlpha',and(next,transparent))));
  t.prove('The compiler injects lighting in both cases and depth output only on an opaque material',
    and(occurred(c,'uniforms lighting'),eq(c.did('depth'),not(transparent))));
  return t;
}
export function sunlight(source){
  const t=shadowCache(source);
  t.facts=sunlightReplay(source,sunFile);
  return [t,shadowKernel(source),sunlightHooks(source)];
}
