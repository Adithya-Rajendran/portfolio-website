// Direct array updates and disjoint storage of uncompressed mip data.
import assert from 'node:assert/strict';
import { ts, all, method, local, call } from '../lib/source.mjs';
import { Theory, and, or, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, real, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { effectValue } from '../lib/control.mjs';
import { arrayReplay } from '../lib/array-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const body=(source,t,n,name,notes)=>source.account(t,n,name,'body',{notes});
const max=4294967295;

const raw='Ordinary non-shared arrays. The layer slot is in range and fresh. Existing completed and failed slots are disjoint. Texture images across layers have equal mip counts, dimensions and per-level byte counts.';
const shape=(s,t,n,name,code,note)=>{
  assert.equal(n.body.getText(),code);
  s.account(t,n,name,'shape',{notes:note});
};

export function directLayers(source){
  const m=method(source.tree(textureFile),'putLayer');
  const [mipData,wrap,sub,partData,merge]=arrows(m);
  const t=new Theory('texture-array-put','Layer completion and conditional retention of CPU data');
  const disposed=t.bool('disposed'),retired=t.bool('retired'),present=t.bool('resident'),whole=t.bool('rgba');
  const init=t.bool('initFails'),next=t.bool('mipNext'),n=t.int('layers'),have=t.int('have'),failed=t.int('failed');
  t.assume(between(n,1,max),between(have,0,n),between(failed,0,n),lt(plus(have,failed),n));
  const env={'this.disposed':flag(disposed),'entry.dead':flag(retired),'layer.have.has(k)':flag(present),
    'layer.whole':flag(whole),'layer.have.size':num(plus(have,1)),'layer.failed.size':num(failed),'layer.n':num(n)};
  const g=guarded(t,source,m,'textures.putLayer',env,
    'layer choose data wrap update parts save merge ready changed init count unready clear loop drop have free settle','1d0f938d50ca0c021a56868cbc2778c10591c1f07f019961b145263019e6722d',
    raw+' For the fresh path the have and failed counts are read after insertion. An initialization exception propagates. Other effects complete normally.',
    {holes:[mipData,wrap,partData,merge],step(key,f,n,pc){
      if(key==='loop')return iteration(f,n,pc,next,'selected mip');
      if(key==='init')return f.mayThrow(n,pc,init,'initialization');
    }});
  const live=not(or(disposed,retired,present)),ok=and(live,not(init));
  t.prove('A closed room, dead entry or already present layer cannot write or initialize an array image',
    and(occurred(g,'choose ready changed init',live),eq(g.result.fail,and(live,init))));
  t.prove('Compressed layers use a single-layer update. Only the uncompressed branch retains individual parts and merges them',
    and(occurred(g,'data wrap update',and(live,not(whole))),occurred(g,'parts save merge',and(live,whole))));
  t.prove('Only successful initialization counts the layer, clears update state, drops each mip and resettles',
    and(occurred(g,'count unready clear have settle',ok),eq(g.did('drop'),and(ok,next))));
  t.prove('The last outstanding image releases the partial array and an earlier image preserves it',
    eq(g.did('free'),and(ok,eq(plus(plus(have,failed),1),n))));
  for(const [label,node] of [['source',mipData],['retain',partData]])shape(source,t,node,'textures.putLayer.'+label,'m.data','Maps each mip to its data reference in index order.');
  const wrapper=guarded(t,source,wrap,'textures.putLayer.mipDescriptor',{},'set','de41ede1e3c736dbc0695ab7f355f069f773a6e2cbc63f6e2932ffc60c9bdc1b',raw,{holes:[sub]});
  const mip=t.int('mipIndex'),count=t.int('mipCount');
  t.assume(between(count,1,max),between(mip,0,op('-',count,1)));
  assert(ts.isElementAccessExpression(sub.body));assert.equal(sub.body.expression.getText(),'data');
  const id=lower(sub.body.argumentExpression,{i:num(mip)}).code;
  source.review('The shim returns the exact buffer for the selected mip',[sub],'d617610d9ab336e5cf1f6517fc7a7bc831f3ea4032d89a10ab6884bacd914ef9',[sub.body.argumentExpression]);
  body(source,t,sub,'textures.putLayer.subarray',raw+' The replacement subarray function selects data by mip.');
  t.prove('Under equal mip counts the compressed subarray callback always selects the matching source level',
    and(occurred(wrapper,'set'),eq(id,mip),between(id,0,op('-',count,1))));
  return t;
}

export function mergedBytes(source){
  const m=method(source.tree(textureFile),'putLayer'),[,,,,merge,copy]=arrows(m);
  const t=new Theory('texture-layer-bytes','A present RGBA layer occupies an exact, nonoverlapping slice of the merged byte array','QF_NIA');
  const j=t.int('slot'),k=t.int('otherSlot'),n=t.int('layers'),size=t.int('bytesPerLayer'),i=t.int('level'),levels=t.int('levels');
  const present=t.bool('present');
  const a=v(merge,'all'),length=a.arguments[0],write=call(copy,'all.set');
  assert.equal(a.expression.getText(),'Uint8Array');assert.equal(a.arguments.length,1);
  const g=guarded(t,source,merge,'textures.putLayer.merge',{},'size each publish','dc64f0d0ac6b49889f9e422b8d7069961557504f3b356974a18e26d2d75ffe66',
    raw+' The mathematical integer result must fit a byte view. Missing parts are skipped by the per-layer callback.',
    {holes:[length,copy]});
  t.assume(between(n,1,max),between(j,0,op('-',n,1)),between(k,0,op('-',n,1)),between(size,1,max),
    between(levels,1,max),between(i,0,op('-',levels,1)),op('<=',op('*',n,size),max));
  assert.equal(copy.body.right,write);assert.equal(copy.body.operatorToken.getText(),'&&');
  assert.equal(write.arguments.length,2);assert.equal(write.arguments[0].expression.getText(),'p');
  const execute=predicate(copy.body.left,{p:flag(present)});
  const level=lower(write.arguments[0].argumentExpression,{i:num(i)}).code;
  const env={'layer.n':num(n),size:num(size)};
  const capacity=lower(length,env).code;
  const offset=j=>lower(write.arguments[1],{...env,j:num(j)}).code,end=j=>plus(offset(j),size);
  source.review('RGBA data placement',[copy],'975de7c7bf32dbca154086ae6356af914bf9f392e5edd7a6178a3a44cd279bc8',[copy.body.left,write.arguments[0].argumentExpression,write.arguments[1]]);
  body(source,t,copy,'textures.putLayer.copy',raw+' Check every index, byte range and alignment in the combined typed array.');
  t.prove('An existing part writes its own mip index and nothing is copied for a missing part',
    and(occurred(g,'size each publish'),eq(execute,present),eq(i,level),between(level,0,op('-',levels,1))));
  t.prove('Every copied slice fits the allocation including its exclusive endpoint',
    and(eq(capacity,op('*',n,size)),eq(offset(j),op('*',size,j)),op('<=',0,offset(j)),lt(offset(j),end(j)),op('<=',end(j),capacity),op('<=',capacity,max)));
  t.prove('Two different layer slots ordered by index cannot overwrite each other',
    implies(lt(j,k),op('<=',end(j),offset(k))));
  t.prove('The first starts at zero, successive slices touch exactly and the last ends at capacity',
    and(eq(offset(0),0),eq(offset(plus(j,1)),end(j)),eq(end(op('-',n,1)),capacity)));
  return t;
}

export function layerSetup(source){
  const m=method(source.tree(textureFile),'layered'),[copy,empty]=arrows(m);
  const t=new Theory('texture-array-create','Layer count, array format and sampler settings of new compressed arrays','QF_LIRA');
  const layerCount=t.int('layers'),width=t.int('width'),height=t.int('height'),map=t.bool('panorama'),level=t.bool('hasNextLevel');
  const format=t.int('format'),rgba=t.int('rgba'),aniso=t.real('aniso'),cap=t.real('cap');
  t.assume(...[width,height,layerCount].map(x=>between(x,1,max)),between(aniso,'1.0','65536.0'),between(cap,'1.0','65536.0'));
  const args=v(m,'t').arguments;assert.equal(args.length,6);
  const props=m.body.statements[2].expression.arguments[1];
  const filter=effectValue(props,'anisotropy'),whole=m.body.statements[6].expression.right;
  const g=guarded(t,source,m,'textures.layered',{'entry.panorama':flag(map)},
    'create loop drop options repeat shim format whole assign result','a1f3648e64acd6e6d9c8ddd2209fd0bb5a4084c7815bdf818a0ee486ad52fa60',raw,
    {holes:[copy,empty,...args.slice(1,5),filter,whole],step(key,f,n,pc){if(key==='loop')return iteration(f,n,pc,level,'visited mip');}});
  const env={'lt.image.width':num(width),'lt.image.height':num(height),'entry.layer.n':num(layerCount),'lt.format':num(format),
    'entry.aniso':real(aniso),'this.maxAniso':real(cap),format:num(format),'THREE.RGBAFormat':num(rgba)};
  t.prove('The new texture uses the source width, height, layer count and format in constructor order',
    and(...args.slice(1,5).map((arg,i)=>eq(lower(arg,env).code,[width,height,layerCount,format][i]))));
  t.prove('Every visited reference is dropped and only RGBA sets the whole-image flag',
    and(eq(g.did('drop'),level),eq(predicate(whole,env),eq(format,rgba)),occurred(g,'assign result')));
  const limit=lower(filter,env).code;
  t.prove('Array textures inherit panorama wrapping and the lesser of requested and supported anisotropy',
    and(eq(g.did('repeat'),map),eq(limit,ite(lt(aniso,cap),aniso,cap)),between(limit,'1.0',cap)));
  shape(source,t,copy,'textures.layered.copy','({ width, height, data })','One descriptor per source mip before clearing data references.');
  shape(source,t,empty,'textures.layered.clear','{}','Empty callback overrides automatic layer-update clearing. The caller performs explicit cleanup.');
  return t;
}
export async function textureLayers(source){
  const t=directLayers(source);
  t.facts=await arrayReplay(source);
  return [t,mergedBytes(source),layerSetup(source)];
}
