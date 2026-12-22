// Initial phase selection, per-slot dispatch and names used by the texture reader.
import assert from 'node:assert/strict';
import { ts, all, one, method, local, call } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { effectValue } from '../lib/control.mjs';
import { formula, abs, add, mul, z, u, neg } from '../lib/scalars.mjs';
import { textureTable } from '../lib/packed-table.mjs';
import { packedReplay } from '../lib/packed-replay.mjs';
import { roomNames } from './routes.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const notes='A nonempty dense array with valid current phase and candidate indices. Sky interpolation uses the phase contract. A fixed chandelier has one angle per slot. Cosine is a real number in [−1,1].';
const skyTest="name.endsWith('_s')";
const result=m=>m.body.statements.at(-1).expression;
const shape=(s,t,n,name,expected)=>{assert.equal(n.body.getText(),expected);s.account(t,n,name,'shape',{notes});};

export function firstClaims(source){
  const tree=source.tree(textureFile),m=method(tree,'firstLayers');
  const [rotate,map,filter,identity,rank]=arrows(m),[,a]=m.body.statements;
  const t=new Theory('texture-order','Initial phase set and cyclic order around the current phase','QF_LIRA');
  const sky=t.bool('sky'),fixed=t.bool('fixed'),n=t.int('slots'),k=t.int('slot'),i=t.int('primary'),j=t.int('next');
  const offset=t.int('start'),weight=t.real('blend'),cosine=t.real('cosine');
  t.assume(between(n,1,max),...[i,j,k,offset].map(x=>between(x,0,op('-',n,1))),
    between(cosine,neg(u),u),between(weight,z,u),lt(weight,u));
  const list=a.thenStatement.statements.at(-1).expression.elements[0];
  const f=guarded(t,source,m,'firstLayers',{[skyTest]:flag(sky),'CH_FIXED != null':flag(fixed)},
    'init position remember sky fixed chosen rotate','d72b84089d7836285ea0ccd40f5d59e9e61c6f7f6471bce5a11c48243b212870',notes,
    {holes:[list.condition,...arrows(m).map(x=>x.body)]});
  const considerNext=predicate(list.condition,{f:real(weight)});
  t.prove('Sky uses two indices exactly for positive blend, regardless of the chandelier setting',
    and(occurred(f,'position remember sky',sky),eq(and(f.did('sky'),considerNext),and(sky,lt(z,weight)))));
  t.prove('Only a non-sky texture follows the fixed-angle filter or the initial fixture angle',
    and(occurred(f,'fixed chosen',and(not(sky),fixed)),eq(f.did('rotate'),and(not(sky),not(fixed)))));
  for(const [node,start,key,name] of [[rotate,i,'i','sky'],[rank,offset,'CH0','chandelier']]){
    assert.equal(node.body.operatorToken.getText(),'%');assert.equal(node.body.right.getText(),'n');
    const value=lower(node.body.left,{k:num(k),[key]:num(start),n:num(n)}).code;
    const wrapped=ite(lt(value,n),value,op('-',value,n));
    body(source,t,node,'firstLayers.'+name+'Rank',notes);
    t.prove('The '+name+' distance requires at most one wrap and has zero only at the initial slot',
      and(between(value,0,op('-',op('*',2,n),1)),between(wrapped,0,op('-',n,1)),eq(eq(wrapped,0),eq(k,start)),
        eq(plus(start,wrapped),ite(lt(k,start),plus(k,n),k))));
  }
  const angle=one(filter,x=>ts.isCallExpression(x)&&x.expression.getText()==='Math.cos','slot cosine');
  assert.equal(angle.getText(),'Math.cos(fixed - CH_AT[k])');
  const epsilon=filter.body.right;assert(ts.isNumericLiteral(epsilon));
  const test=formula(filter.body,{[angle.getText()]:real(cosine),[epsilon.getText()]:real(Number(epsilon.text).toFixed(9))},'Bool');
  const x=lower(map.body,{k:num(k)}).code,y=lower(identity.body,{k:num(k)}).code;
  for(const [node,name] of [[map,'index'],[filter,'filter'],[identity,'fixedRank']])body(source,t,node,'firstLayers.'+name,notes);
  t.prove('The fixed list preserves natural indices and priority, including slot zero',and(eq(x,k),eq(y,k)));
  t.prove('Only fixed chandelier contributions above one millionth in absolute value are initially requested',
    eq(test,lt('0.000001',abs(add(u,mul('2.0',cosine))))));
  return t;
}

export function chooseLayers(source){
  const tree=source.tree(textureFile),m=method(tree,'requestLayers'),name=method(tree,'source');
  const t=new Theory('texture-choices','Complete partition of the layer queue and source suffix selection','QF_LIRA');
  const sky=t.bool('sky'),count=t.int('rawCount'),len=t.int('selected'),k=t.int('slot'),remap=t.int('skyIndex');
  const listed=t.bool('first'),d=t.int('distance');
  t.assume(between(count,1,max),between(len,0,count),between(remap,0,op('-',count,1)));
  const countExpr=v(m,'n'),pick=countExpr.whenTrue;
  assert.equal(pick.operatorToken.getText(),'||');assert.equal(pick.left.getText(),'this.phases.skySources.length');
  const vars={[skyTest]:flag(sky),count:num(count),[pick.getText()]:num(ite(eq(len,0),lower(pick.right,{count:num(count)}).code,len))};
  const n=lower(countExpr,vars).code;
  const bound=one(m,ts.isForStatement,'slot loop').condition;
  const test=predicate(bound,{k:num(k),n:num(n)});
  t.assume(between(k,0,n),between(d,0,op('-',n,1)));
  const [sourceKey]=arrows(m);
  const priority=effectValue(call(m,'this.later.push').arguments[0],'rank');
  const g=guarded(t,source,m,'requestLayers',{'first.includes(k)':flag(listed)},'size layer push prepare first loop need distance queue',
    'b1602423e8d150c012926b40359129e37897eec9cd6aa5c51453afb50662cdf1',notes+' Each loop step has index from zero through n at the stopping test. The phase source mapping has no holes.',
    {holes:[countExpr,bound,priority],step(key,f,node,pc){if(key==='loop')return iteration(f,node,pc,test,'next slot');}});
  const effective=ite(and(sky,lt(0,len)),len,count);
  t.prove('Only sky textures with a nonempty selection can shorten the raw list',
    and(eq(n,effective),between(n,1,count),occurred(g,'size layer push prepare first')));
  t.prove('The zero-based scan takes exactly one action on every in-range slot and stops at the upper bound',
    and(eq(g.did('need'),and(lt(k,effective),listed)),occurred(g,'distance queue',and(lt(k,effective),not(listed))),
      eq(test,ne(k,n)),implies(test,lt(op('-',n,plus(k,1)),op('-',n,k)))));
  const key=lower(sourceKey.body.arguments[1],{k:num(k)}).code;
  body(source,t,sourceKey,'requestLayers.source',notes);
  const suffix=result(name).right.expression;
  assert.equal(result(name).left.getText(),'name');assert.equal(result(name).operatorToken.getText(),'+');
  assert.equal(suffix.whenTrue.operatorToken.getText(),'??');assert.equal(suffix.whenTrue.left.getText(),'this.phases.skySources[k]');
  const full=lt(k,len);
  const mapped=lower(suffix,{[skyTest]:flag(sky),k:num(k),
    [suffix.whenTrue.getText()]:num(ite(full,remap,lower(suffix.whenTrue.right,{k:num(k)}).code))}).code;
  const read=guarded(t,source,name,'RoomTextures.source',{},'result','e13a129e6fb99a94f4a0de93111af0cdf216c06828f69e8280ad569a1b49707c',notes,{holes:[suffix]});
  t.prove('Each suffix is an in-bounds raw index and the selected source zero remains valid',
    implies(test,and(read.did('result'),eq(key,k),between(mapped,0,op('-',count,1)),eq(mapped,ite(and(sky,lt(0,len)),remap,k)))));
  const value=formula(priority,{d:real(op('to_real',d))});
  t.prove('Deferred distance one gets priority 1.5, all other deferred values are at least 2.5',
    implies(g.did('queue'),and(eq(eq(value,'1.5'),eq(d,1)),eq(op('>=',value,'2.5'),ne(d,1)),
      eq(value,ite(eq(d,1),'1.5',add('2.5',op('to_real',d)))))));
  return t;
}

export function layerPromise(source){
  const m=method(source.tree(textureFile),'needLayer'),[success,failure,end]=arrows(m);
  const t=new Theory('texture-need','Layer promise registration, failures and completion accounting');
  const notes='Standard then, catch and Promise settlement. A decode or installation can fail. Capturing the first error and updating progress return normally.';
  const register=guarded(t,source,m,'needLayer',{},'task record return','03e1a0967f33e18693f5f0802c95cfbb721db157b34d2e94be9312d142f40b0d',notes,{holes:[failure.body]});
  shape(source,t,success,'needLayer.install','this.putLayer(entry, k, t)');
  shape(source,t,end,'needLayer.complete','this.got()');
  const error=guarded(t,source,failure,'needLayer.reject',{},'fail','49f3afc0109474bd8714bbcf2b6b0a1da05e5a6ca0fab819e42f7eb8b88baf67',notes);
  const decoded=t.bool('prepared'),installed=t.bool('installed'),loaded=and(decoded,installed);
  const count=t.int('remaining');t.assume(between(count,0,op('-',max,1)));
  const tasks=plus(count,ite(register.did('record'),1,0));
  const reject=or(not(decoded),and(decoded,not(installed)));
  const record=and(reject,error.did('fail')),ready=or(loaded,and(reject,error.result.done));
  t.prove('One request appends exactly one pending promise and returns it to the caller',
    and(occurred(register,'task record return'),eq(tasks,plus(count,1))));
  t.prove('A rejection at either point records the error and still reaches the final completion callback',
    and(eq(record,not(loaded)),ready,eq(op('-',tasks,ite(ready,1,0)),count)));
  return t;
}
export async function textureSelection(source){
  const manifest=textureTable(await packedReplay(source,roomNames));
  return [firstClaims(source),chooseLayers(source),layerPromise(source),manifest];
}
