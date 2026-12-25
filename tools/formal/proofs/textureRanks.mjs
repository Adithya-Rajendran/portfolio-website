// View, focus and queue priority across arbitrary finite prefixes of meshes, uniforms and surfaces.
import assert from 'node:assert/strict';
import { ts, all, one, method, local } from '../lib/source.mjs';
import { Theory, and, or, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';

import { rankReplay } from '../lib/rank-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});

const note='Intersection tests are arbitrary booleans, independent of camera arithmetic. The first shader material of a mesh is inspected. Normal Three.js updates. Bounding-sphere copies are conditional on a non-null computed sphere.';
const assign=(m,key)=>one(m,n=>ts.isBinaryExpression(n)&&n.left.getText()===key&&['=','??='].includes(n.operatorToken.getText()),key+' write');
const shape=(s,t,n,name,expected)=>{assert.equal(n.body.getText(),expected);s.account(t,n,name,'shape',{notes:note});};
const minus=n=>'(- '+n+')';

export function viewPriorities(source){
  const m=method(source.tree(textureFile),'viewRanks'),[byU,view,visit,intersect]=arrows(m);
  const t=new Theory('texture-views','Camera ranks, eligible materials and registration of streamed uniforms');
  const mesh=t.bool('mesh'),shader=t.bool('shader'),instance=t.bool('instanced'),ball=t.bool('instanceSphere');
  const geom=t.bool('existingSphere'),computed=t.bool('computedSphere'),lookup=t.bool('uniformMatch'),stream=t.bool('stream');
  const uniform=t.bool('hasUniform'),prior=t.bool('priorMatch'),first=t.bool('close'),second=t.bool('far');
  const parent=guarded(t,source,m,'viewRanks',{},'info index view views traverse','05f58ae76fe00611c3c4bee378d99802d43e10f3631ba1236de76cdb0c6ec267',note,{holes:[view.body,visit.body]});
  shape(source,t,byU,'viewRanks.key','[e.u, e]');shape(source,t,intersect,'viewRanks.test','f.intersectsSphere(ball)');
  const build=guarded(t,source,view,'viewRanks.camera',{},'position aim update frustum','220691e80bb74fea72bc314b577c87fa5b2712b3b84bc2153584373b09d091ed',note);
  t.prove('Traversal follows both frustum constructions using a cloned camera and world updates',
    and(occurred(parent,'index view views traverse'),occurred(build,'position aim update frustum')));
  const rank=v(visit,'rank'),edit=assign(visit,'e.rank').right;
  const vars={'o instanceof THREE.Mesh':flag(mesh),'material instanceof THREE.ShaderMaterial':flag(shader),
    'o instanceof THREE.InstancedMesh':flag(instance),'o.boundingSphere':flag(ball),'o.geometry.boundingSphere':flag(geom),
    e:flag(lookup),'e.stream':flag(stream),'maps.length':flag(prior)};
  const g=guarded(t,source,visit,'viewRanks.visit',vars,
    'material instance instanceCopy compute copy world transform level maps uniforms find rank append register','2260407423ac41d32b779064c50b50bdb434363f4f533a2c97c695026d2d8434',note,
    {holes:[rank,edit],step(k,f,n,pc){
      if(k==='compute')f.set('o.geometry.boundingSphere',flag(computed),pc);
      if(k==='uniforms')return iteration(f,n,pc,uniform,'next uniform');
      if(k==='append')f.set('maps.length',flag(true),pc);
    }});
  const surface=and(mesh,shader),eligible=and(surface,uniform,lookup);
  t.prove('Only shader meshes participate. Instance and ordinary sphere preparation are mutually exclusive',
    and(eq(g.did('material'),mesh),occurred(g,'world transform level maps',surface),
      eq(g.did('instance'),and(surface,instance)),eq(g.did('compute'),and(surface,not(instance),not(geom))),
      eq(g.did('instanceCopy'),and(surface,instance,ball)),eq(g.did('copy'),and(surface,not(instance),or(geom,computed)))));
  const next=and(eligible,stream);
  t.prove('Only matching uniforms are ranked. A streamed match contributes a map and preserves earlier matches',
    and(eq(g.did('rank'),eligible),eq(g.did('append'),next),eq(g.did('register'),and(surface,or(prior,next)))));
  const before=t.int('previousRank'),defined=t.bool('rankKnown');
  t.assume(between(before,0,2));
  const id=ite(first,0,ite(second,1,minus(1))),score=lower(rank,{r:num(id)}).code;
  const base=edit.arguments[0];assert.equal(base.operatorToken.getText(),'??');assert.equal(base.left.getText(),'e.rank');
  const old=ite(defined,before,lower(base.right,{}).code);
  const reduced=lower(edit,{[base.getText()]:num(old),rank:num(score)}).code;
  t.prove('Rank zero is the close view, one the other view alone and two outside both',
    eq(score,ite(first,0,ite(second,1,2))));
  t.prove('The minimum view rank remains in range, never rises and includes the new surface',
    implies(g.did('rank'),and(between(reduced,0,2),eq(reduced,ite(and(defined,lt(before,score)),before,score)))));
  return t;
}
export function focusPriorities(source){
  const m=method(source.tree(textureFile),'focusRanks');
  const t=new Theory('texture-focus-ranks','Current view minimum and explicit exhibit overlays');
  const cached=t.bool('cached'),surface=t.bool('surface'),inside=t.bool('visible'),center=t.bool('onAxis'),map=t.bool('map');
  const exhibit=t.bool('exhibit'),base=t.bool('base'),finish=t.bool('detail');
  const older=t.int('old'),defined=t.bool('previous');
  t.assume(between(older,minus(2),2));
  const score=v(m,'rank'),main=assign(m,'map.focus').right,extra=assign(m,'detail.focus').right;
  const combine=one(m,n=>ts.isCallExpression(n)&&n.expression.getText()==='Math.min','focus minimum');
  const loops={entries:cached,surfaces:surface,maps:map};
  const vars={'view.intersectsSphere(bounds)':flag(inside),'this.exhibit':flag(exhibit),map:flag(base),detail:flag(finish)};
  const g=guarded(t,source,m,'focusRanks',vars,
    'camera origin direction transform entries reset surfaces score maps raise pick detail base overlay','d9fc1ce0a16673da993c654f3b51674b3569d62988e73e9940bd5a05aa510c0e',note,
    {holes:[score,combine,main,extra],step(k,f,n,pc){if(loops[k])return iteration(f,n,pc,loops[k],k+' item');}});
  const visible=and(surface,inside),hit=and(visible,map);
  t.prove('Each cached entry resets from its view rank. A surface can raise priority only in the active frustum',
    and(eq(g.did('reset'),cached),occurred(g,'score maps',visible),eq(g.did('raise'),hit)));
  const signed=x=>lower(x,{'sight.intersectsSphere(bounds)':flag(center),...Object.fromEntries([1,2,3,4].map(k=>['-'+k,num(minus(k))]))}).code;
  const value=signed(score),prior=combine.arguments[0];
  assert.equal(prior.operatorToken.getText(),'??');assert.equal(prior.left.getText(),'e.focus');
  const old=ite(defined,older,lower(prior.right,{}).code);
  const update=lower(combine,{[prior.getText()]:num(old),rank:num(value)}).code;
  t.prove('The focus minimum is minus two on the center ray and otherwise minus one unless already centered',
    implies(hit,and(eq(value,ite(center,minus(2),minus(1))),eq(update,ite(or(center,and(defined,eq(older,minus(2)))),minus(2),minus(1))))));
  t.prove('An exhibit overrides matching base and detail independently and both outrank any view score',
    and(occurred(g,'pick detail',exhibit),eq(g.did('base'),and(exhibit,base)),eq(g.did('overlay'),and(exhibit,finish)),
      eq(signed(main),minus(4)),eq(signed(extra),minus(3)),lt(signed(main),signed(extra)),lt(signed(extra),update)));
  return t;
}
export function queuePriorities(source){
  const m=method(source.tree(textureFile),'streamRest'),[compare]=arrows(m);
  const t=new Theory('texture-sort','Nullish priority inheritance and total order of delayed work','QF_LIRA');
  const has=t.bool('hasJobRank'),own=t.real('jobRank'),known=t.bool('hasEntryRank'),level=t.real('entryRank'),job=t.bool('job');
  const a=t.real('a'),b=t.real('b'),c=t.real('c');
  const patch=assign(m,'job.rank'),rhs=patch.right;
  assert.equal(patch.operatorToken.getText(),'??=');
  const g=guarded(t,source,m,'streamRest',{},'views jobs rank sort plan','9c0912625818471b21b7a9aefce8f56df4df8c79e3f9a0c2e2ba0f38188b8bd5',
    'Ordinary stable array sort and finite ranks with no NaN. A nullish rank has the default two. Exact real comparisons.',
    {holes:[rhs,compare.body],step(k,f,node,pc){if(k==='jobs')return iteration(f,node,pc,job,'next job');}});
  const prior=(node,name,defined,value)=>{
    assert.equal(node.left.getText(),name+'.rank');assert.equal(node.operatorToken.getText(),'??');
    return ite(defined,value,op('to_real',lower(node.right,{}).code));
  };
  const rank=ite(has,own,prior(rhs,'job.entry',known,level));
  t.prove('An explicit job rank, including zero, survives. Otherwise the entry rank or two is used before sort',
    and(occurred(g,'views jobs sort plan'),eq(g.did('rank'),job),implies(job,eq(rank,ite(has,own,ite(known,level,'2.0'))))));
  const left=compare.body.left.expression,right=compare.body.right.expression;
  const compareFn=(x,y,xa='true',yb='true')=>lower(compare.body,{
    [left.getText()]:real(prior(left,'a',xa,x)),[right.getText()]:real(prior(right,'b',yb,y))}).code;
  body(source,t,compare,'streamRest.compare','All finite actual ranks. Exact real comparison of differences.');
  const x=ite(has,a,'2.0'),y=ite(known,b,'2.0'),res=compareFn(a,b,has,known);
  t.prove('Comparator sign agrees with the inherited ranks, including equality and missing rank fallback',
    and(eq(lt(res,'0.0'),lt(x,y)),eq(eq(res,'0.0'),eq(x,y)),eq(lt('0.0',res),lt(y,x))));
  t.prove('Comparator is antisymmetric and its strict ordering is transitive',
    and(eq(compareFn(a,b),op('-',compareFn(b,a))),
      implies(and(lt(compareFn(a,b),'0.0'),lt(compareFn(b,c),'0.0')),lt(compareFn(a,c),'0.0'))));
  return t;
}
export function textureRanks(source){
  const f=focusPriorities(source);
  f.facts=rankReplay(source);
  return [viewPriorities(source),f,queuePriorities(source)];
}
