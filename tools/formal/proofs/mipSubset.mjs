// Mip subset byte ranges, relocation, integer alignment and JavaScript dimension shifts.
import assert from 'node:assert/strict';
import { ts, one, fn, all, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { mipReplay } from '../lib/mip-replay.mjs';
import { effectValue } from '../lib/control.mjs';

export const smallFile='src/engine/ktx2small.js';
const select=source=>fn(source.tree(smallFile),'smallKTX2');
const v=(p,k)=>local(p,k).initializer;
const plus=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b),lt=(a,b)=>op('<',a,b);
const le=(a,b)=>op('<=',a,b);
const max=4294967295;
const write32=m=>all(m,n=>ts.isCallExpression(n)&&n.expression.getText()==='ov.setUint32');
const record=(t,source,node,name,notes)=>source.account(t,node,name,'body',{notes});
const args=o=>Object.fromEntries(Object.entries(o).map(([name,x])=>[name,num(x)]));
const conditions='A 2D KTX2 prefix with a complete 80-byte header and level index, finite safe integer fields and enough metadata bytes. Counts are integers. This proves layout properties for the stated domain, excluding image format validity, content and allocation failures.';

const bv=i=>{assert(Number.isInteger(i)&&i>=0&&i<=max);return '#x'+i.toString(16).padStart(8,'0');};
const word='(_ BitVec 32)';
export function dimensions(source){
  const m=select(source),writes=write32(m);
  const t=new Theory('mip-dim','Exact 32-bit dimension shifts for retained mip levels','QF_BV');
  const drop=t.declare('drop',word),width=t.declare('width',word),height=t.declare('height',word);
  const low=bv(0),one=bv(1);
  t.assume(op('bvult',drop,bv(31)),ne(drop,low),ne(width,low));
  for(const [k,key,x] of [[0,'w',width],[1,'h',height]]){
    t.assume(op('bvult',x,bv(0x80000000)));
    const write=writes[k];
    assert.equal(write.arguments[0].getText(),String(k===0?20:24));assert.equal(write.arguments[2].getText(),'true');
    const value=write.arguments[1];
    const maxExpr=k===0?value:value.whenTrue;
    assert.equal(maxExpr.expression.getText(),'Math.max');assert.equal(maxExpr.arguments.length,2);
    const [floor,shift]=maxExpr.arguments;
    assert(ts.isNumericLiteral(floor));
    assert.equal(shift.left.getText(),key);assert.equal(shift.right.getText(),'drop');
    const opName={'>>':'bvashr','>>>':'bvlshr','<<':'bvshl'}[shift.operatorToken.getText()];
    assert(opName);
    const result=op(opName,x,op('bvand',drop,bv(31)));
    const fixed=bv(Number(floor.text));
    const clamped=ite(op('bvslt',result,fixed),fixed,result);
    if(k===1){assert.equal(value.condition.getText(),'h');assert.equal(value.whenFalse.getText(),'0');}
    const next=k===0?clamped:ite(eq(x,low),low,clamped);
    const expected=op('bvlshr',x,drop);
    const label=k===0?'Width':'Height';
    t.prove(label+' shifts without sign extension and the JavaScript mask leaves a legal shift unchanged',
      eq(result,expected));
    t.prove(label+' is clamped to one for a nonzero dimension and a zero height stays absent',
      eq(next,ite(eq(x,low),low,ite(eq(expected,low),one,expected))));
    t.prove(label+' never grows and is strictly smaller whenever its original exceeds one',
      and(op('bvule',next,x),implies(op('bvugt',x,one),op('bvult',next,x))));
  }
  return t;
}
const widths=[1,8,16];
function aligned(t,value,alignment,key){
  const q=t.int(key+'Ceil');
  const end=ite(eq(alignment,1),q,ite(eq(alignment,8),mul(q,8),mul(q,16)));
  t.assume(lt(sub(end,alignment),value),le(value,end));
  return end;
}
export function alignment(source){
  const m=v(source.tree(smallFile),'align');
  const t=new Theory('mip-align','Least aligned byte for one, eight and sixteen byte boundaries');
  const x=t.int('offset'),a=t.int('alignment'),candidate=t.int('candidate');
  t.assume(between(x,0,max),or(...widths.map(k=>eq(a,k))));
  const expr=m.body;
  assert.equal(expr.left.getText(),'Math.ceil(o / a)');
  assert.equal(expr.right.getText(),'a');assert.equal(expr.operatorToken.getText(),'*');
  const output=aligned(t,x,a,'next');
  const alternative=ite(eq(a,1),candidate,ite(eq(a,8),mul(candidate,8),mul(candidate,16)));
  record(t,source,m,'align','For integer offsets up to 2^32−1 and alignment 1, 8 or 16, division and multiplication by powers of two are exact in binary64. Ceiling is characterized by the two adjacent integer inequalities.');
  t.prove('Padding is nonnegative, strictly below alignment and representable as an exact JavaScript integer',
    and(between(sub(output,x),0,sub(a,1)),le(output,4294967296)));
  t.prove('No earlier aligned byte can serve as a valid start',
    implies(le(x,alternative),le(output,alternative)));
  t.prove('Already aligned inputs do not consume space',
    implies(eq(x,alternative),eq(output,x)));
  return t;
}
function fields(m){
  const arr=all(m,ts.isArrowFunction);
  const loops=all(m,n=>ts.isForStatement(n)||ts.isForOfStatement(n));
  const [index,check,order]=loops;
  const branch=one(m,x=>ts.isIfStatement(x)&&ts.isBlock(x.thenStatement),'SGD branch');
  const writes=write32(m);
  const cursors=all(m,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='+='&&n.left.getText()==='o');
  return {arr,index,check,order,branch,writes,cursors};
}

export function mipFlow(source){
  const m=select(source),{arr,index,branch,writes}=fields(m);
  const t=new Theory('mip-subset','Complete header and index rewrite with rejection before output');
  const n=t.int('levels'),drop=t.int('drop'),i=t.int('inputIndex'),size=t.int('prefixBytes');
  const offset=t.int('offset'),length=t.int('length'),prefix=t.bool('checkLevel'),place=t.bool('pendingOffset');
  const scheme=t.int('compression'),sgd=t.int('globalBytes'),kvd=t.int('keyBytes');
  t.assume(between(n,1,31),between(drop,'(- 1)',32),between(i,0,n),between(size,plus(80,mul(24,n)),max),
    ...[offset,length,sgd,kvd].map(x=>between(x,0,max)),between(scheme,0,3));
  const keep=lower(v(m,'keep'),args({n,drop})).code;
  const vars=args({n,drop,i,'l.offset':offset,'l.length':length,'src.length':size,scheme,'sgd.length':sgd,'kvd.length':kvd});
  const read=predicate(index.condition,vars);
  const names='view readers header keep index push validate meta global unit trim base descriptors tail swap cursor dfd dfdLen kvd kvdLen sgd sgdLen step at order align remember advance allocate copy width height count dfdField dfdSize kvdField kvdSize sgdField sgdSize write storeDfd storeKvd storeSgd result';
  const enter={index:read,validate:prefix,order:place};
  const output=call(m,'levels.push').arguments[0];
  const holes=[v(m,'keep'),index.condition,output,...arr.map(x=>x.body),v(m,'o'),v(m,'step'),
    ...['per','from','to'].map(k=>v(branch,k)),v(branch,'out').arguments[0],
    ...writes.slice(0,3).map(x=>x.arguments[1]),v(m,'kvdAt')];
  const g=guarded(t,source,m,'smallKTX2',vars,names,'cb1039684c1a517cda9d7dcb639ee9949a43df8539e1c6ba48bd0c35bd54ca38',conditions+' One arbitrary finite loop step in each pass. For validation choose an offending level, if one exists. Nonempty SGD after trimming retains at least its fixed header. Additional claims prove the byte spans and output cursor.',
    {holes,configure(f){f.thrown=()=>{};},step(k,f,node,pc){if(enter[k])return iteration(f,node,pc,enter[k],k+' item');}});
  const valid=and(lt(0,drop),lt(drop,n)),short=and(prefix,lt(size,plus(offset,length)));
  const writing=and(valid,not(short));
  t.prove('Invalid drop counts fail before collecting the index, while valid counts leave a positive proper suffix',
    and(occurred(g,'keep index validate',valid),implies(valid,and(eq(plus(keep,drop),n),between(keep,1,sub(n,1))))));
  t.prove('Each selected level must fit the supplied prefix before any output can be returned',
    and(eq(g.result.fail,not(writing)),eq(g.result.ret,writing),occurred(g,'meta global cursor allocate copy result',writing)));
  t.prove('Global descriptor removal runs only on a nonempty BasisLZ global block with valid levels',
    occurred(g,'unit trim base descriptors tail swap',and(writing,eq(scheme,1),lt(0,sgd))));
  t.prove('All revised header fields and all three metadata stores execute together',
    and(occurred(g,'dfd dfdLen kvd kvdLen sgd sgdLen width height count dfdField dfdSize kvdField kvdSize sgdField sgdSize write storeDfd',writing),
      occurred(g,'storeKvd storeSgd',writing)));
  const iterator=index.initializer.declarations[0];
  assert.equal(iterator.name.getText(),'i');assert.equal(iterator.initializer.getText(),'drop');assert.equal(index.incrementor.getText(),'i++');
  const active=and(valid,le(drop,i),read);
  t.prove('Reading the level index has exactly n minus drop steps, with a decreasing remaining suffix',
    and(eq(g.did('push'),and(valid,lt(i,n))),implies(active,and(between(sub(i,drop),0,sub(keep,1)),
      eq(sub(n,plus(i,1)),sub(sub(n,i),1)),lt(0,sub(n,i))))));
  t.prove('Every chosen placement records its offset and advances before the final allocation',
    occurred(g,'align remember advance',and(writing,place)));
  const field=lower(writes[2].arguments[1],args({keep})).code;
  t.prove('The stored level count agrees with the final index length and fits its unsigned field',
    implies(valid,and(eq(field,sub(n,drop)),between(field,1,max))));
  return t;
}
export function mipIndex(source){
  const m=select(source),{arr}=fields(m);
  const t=new Theory('mip-entries','Complete little-endian input reads and rewritten level-index entries');
  const n=t.int('levelCount'),drop=t.int('drop'),i=t.int('keptIndex');
  const count=sub(n,drop),k=plus(i,drop);
  t.assume(between(n,2,31),between(drop,1,sub(n,1)),between(i,0,sub(count,1)));
  const [u32,u64,map,order,writer]=arr;
  assert.equal(u32.body.getText(),'dv.getUint32(o, true)');assert.equal(u64.body.getText(),'Number(dv.getBigUint64(o, true))');
  record(t,source,u32,'smallKTX2.u32',conditions);
  record(t,source,u64,'smallKTX2.u64',conditions+' 64-bit values read through Number are safe integers.');
  const fixed=all(m,x=>ts.isCallExpression(x)&&['u32','u64'].includes(x.expression.getText())&&ts.isNumericLiteral(x.arguments[0]));
  const spans=fixed.map(call=>{
    const bytes=call.expression.getText()==='u32'?4:8;
    const at=lower(call.arguments[0],{}).code;
    return between(at,0,80-bytes);
  });
  assert.equal(fixed.length,16);
  t.prove('Each fixed scalar read fits entirely in the 80-byte header',and(...spans));
  const fieldsIn=call(m,'levels.push').arguments[0];
  const reads=['offset','length','raw'].map(name=>effectValue(fieldsIn,name));
  assert(reads.every(x=>x.expression.getText()==='u64'&&x.arguments.length===1));
  const input=reads.map(x=>lower(x.arguments[0],args({i:k})).code);
  const header=plus(80,mul(24,n)),end=plus(80,mul(24,count));
  const entry=(row,index,limit)=>and(eq(row[0],plus(80,mul(24,index))),eq(row[1],plus(row[0],8)),eq(row[2],plus(row[1],8)),
    le(80,row[0]),le(plus(row[2],8),limit));
  t.prove('Input entry i plus drop has three adjacent uint64 fields inside the original level directory',
    entry(input,k,header));
  const at=t.int('newOffset'),length=t.int('levelLength'),start=t.int('oldOffset');
  const size=t.int('outputLength'),before=t.int('prefixLength');
  t.assume(between(before,header,max),between(size,end,max),between(start,header,before),between(at,end,size),
    between(length,0,sub(before,start)),le(plus(at,length),size));
  const writes64=all(writer,x=>ts.isCallExpression(x)&&x.expression.getText()==='ov.setBigUint64');
  assert.equal(writes64.length,3);
  const dest=writes64.map(x=>lower(x.arguments[0],{i:num(i)}).code);
  const subarray=call(writer,'src.subarray');
  const copy=call(writer,'out.set');
  const range=args({'l.offset':start,'l.length':length,'at[i]':at});
  const [a,b,c]=[...subarray.arguments,copy.arguments[1]].map(x=>lower(x,range).code);
  const w=guarded(t,source,writer,'smallKTX2.writeLevel',{},'offset length uncompressed copy','ba17dd3652098b22d982701f5454ad253b0c0f91c582bb1ce1656fadd845ce20',conditions,
    {holes:[...writes64.map(x=>x.arguments[0]),...subarray.arguments,copy.arguments[1]]});
  t.prove('The new level index preserves length and raw length with the address of the relocated data',
    and(occurred(w,'offset length uncompressed copy'),entry(dest,i,end),
      ...dest.map((x,r)=>eq(plus(x,mul(24,drop)),input[r]))));
  t.prove('The retained subarray has the exact declared size, without clipping or overlapping the output directory',
    and(eq(a,start),eq(b,plus(start,length)),eq(c,at),between(a,header,b),le(b,before),le(end,c),le(plus(c,sub(b,a)),size)));
  const byte=t.int('relativeByte');
  t.prove('Every retained payload byte maps to the same relative position in the new buffer',
    implies(between(byte,0,sub(length,1)),and(between(plus(a,byte),start,sub(b,1)),
      between(plus(c,byte),at,sub(size,1)),eq(sub(plus(c,byte),c),sub(plus(a,byte),a)))));
  const mapped=lower(map.body,args({i})).code;
  const left=t.int('left'),right=t.int('right');
  t.assume(between(left,0,max),between(right,0,max));
  const delta=lower(order.body,args({'levels[a].offset':left,'levels[b].offset':right})).code;
  for(const [node,name] of [[map,'levelId'],[order,'order']])record(t,source,node,'smallKTX2.'+name,conditions+' Array sorting permutes a dense list and preserves ties.');
  t.prove('The ordering list enumerates each original identifier. Sorting follows increasing source offsets',
    and(eq(mapped,i),eq(lt(delta,0),lt(left,right)),eq(eq(delta,0),eq(left,right)),eq(lt(0,delta),lt(right,left))));
  return t;
}
export function metadata(source){
  const m=select(source),{writes,cursors,order}=fields(m);
  const t=new Theory('mip-layout','No overlap or truncation across level directory, metadata and payloads');
  const keep=t.int('keep'),desc=t.int('formatBytes'),key=t.int('keyBytes'),global=t.int('globalBytes');
  const old=t.int('cursor'),size=t.int('length'),scheme=t.int('scheme');
  t.assume(between(keep,1,30),...[desc,key,global,old,size].map(x=>between(x,0,max)),between(scheme,0,3));
  const initial=lower(v(m,'o'),args({keep})).code;
  const next=(which,addr,name,value)=>{
    const update=cursors[which].right;
    return plus(addr,lower(update,args({[name]:value})).code);
  };
  const d=lower(v(m,'dfdAt'),args({o:initial})).code;
  const afterD=next(0,initial,'dfd.length',desc);
  const kv=lower(v(m,'kvdAt'),args({o:afterD,'kvd.length':key})).code;
  const afterK=next(1,afterD,'kvd.length',key);
  const sgd=v(m,'sgdAt');
  assert.equal(sgd.whenTrue.getText(),'(o = align(o, 8))');
  assert.equal(sgd.whenFalse.getText(),'0');
  const pad=aligned(t,afterK,8,'meta');
  const present=predicate(sgd.condition,args({'sgd.length':global}));
  const at=ite(present,pad,0),cursor=ite(present,pad,afterK);
  const end=next(2,cursor,'sgd.length',global);
  const fixed=plus(80,mul(24,keep));
  const fits=le(plus(plus(plus(fixed,desc),key),plus(7,global)),max);

  t.prove('The 80-byte header and exactly keep 24-byte entries precede the descriptor and key data',
    and(eq(initial,fixed),eq(d,fixed),eq(afterD,plus(fixed,desc)),eq(afterK,plus(afterD,key)),
      eq(kv,ite(eq(key,0),0,afterD))));
  t.prove('Nonempty global metadata starts on the next eight-byte boundary, adding at most seven bytes',
    and(eq(present,lt(0,global)),eq(at,ite(eq(global,0),0,pad)),eq(end,plus(cursor,global)),between(sub(cursor,afterK),0,7)));
  t.prove('The descriptor ends inside the output metadata prefix',le(plus(d,desc),end));
  t.prove('Every key data copy fits the allocated prefix, including the empty case',le(plus(kv,key),end));
  t.prove('Every global data copy fits the allocated prefix, including the empty case',le(plus(at,global),end));
  t.prove('An empty optional block has offset zero',and(implies(eq(key,0),eq(kv,0)),implies(eq(global,0),eq(at,0))));
  t.prove('All metadata offsets are within the prefix even if optional data is absent',
    and(between(kv,0,end),between(d,80,end),between(at,0,end)));
  t.prove('Representable prefix length with seven padding bytes',implies(fits,le(end,max)));
  const headers=[...writes.slice(3),...all(m,x=>ts.isCallExpression(x)&&x.expression.getText()==='ov.setBigUint64'&&ts.isNumericLiteral(x.arguments[0]))];
  const pos=[48,52,56,60,64,72];assert.equal(headers.length,pos.length);
  const variables=args({dfdAt:d,'dfd.length':desc,kvdAt:kv,'kvd.length':key,sgdAt:at,'sgd.length':global});
  const vals=headers.map((write,i)=>{
    assert.equal(write.arguments[0].getText(),String(pos[i]));assert.equal(write.arguments[2].getText(),'true');
    let arg=write.arguments[1];
    if(i>=4){assert.equal(arg.expression.getText(),'BigInt');arg=arg.arguments[0];}
    return lower(arg,variables).code;
  });
  t.prove('All six stored metadata words encode the new offset and size of the corresponding block',
    and(...[d,desc,kv,key,at,global].map((x,i)=>eq(vals[i],x))));
  const step=lower(v(m,'step'),args({scheme})).code;
  const align=call(order,'align');
  assert.equal(align.getText(),'align(o, step)');
  const start=aligned(t,old,step,'level');
  const after=next(3,start,'levels[i].length',size);
  t.prove('A compressed payload uses byte alignment, otherwise sixteen. The cursor moves by the payload and at most fifteen padding bytes',
    and(eq(step,ite(eq(scheme,0),16,1)),le(old,start),eq(after,plus(start,size)),
      between(sub(after,plus(old,size)),0,15)));
  const prev=t.int('earlierEnd');
  t.prove('Each insertion preserves the disjoint prefix and any earlier payload ending at or before the cursor',
    implies(and(le(end,old),between(prev,end,old),le(plus(plus(old,15),size),max)),
      and(le(prev,start),le(end,start),between(after,old,max))));
  const total=t.int('allRetainedLengths'),remaining=t.int('lengthsLeft'),slots=t.int('slotsLeft');
  t.assume(between(remaining,size,max),between(total,remaining,max),between(slots,1,keep));
  const budget=(p,s,k)=>plus(plus(p,s),mul(15,k));
  const cap=le(budget(end,total,keep),max);
  t.prove('One padding allowance per level bounds allocation by induction for any processing order',
    implies(and(cap,le(budget(old,remaining,slots),budget(end,total,keep))),
      and(le(budget(after,sub(remaining,size),sub(slots,1)),budget(old,remaining,slots)),le(after,max))));
  return t;
}
export function descriptors(source){
  const m=select(source),{branch}=fields(m);
  const t=new Theory('mip-basis','2D BasisLZ header and descriptor removal with complete trailing data','QF_NIA');
  const n=t.int('levels'),drop=t.int('removed'),faces=t.int('faces'),layers=t.int('layers'),bytes=t.int('globalSize');
  t.assume(between(n,2,31),between(drop,1,sub(n,1)),or(eq(faces,1),eq(faces,6)),between(layers,1,max));
  const size=lower(v(branch,'per'),args({faces,layers,depth:1})).code;
  const per=t.int('descriptorStride');
  t.assume(between(per,20,max));
  const terms=args({n,drop,per,'sgd.length':bytes});
  const start=lower(v(branch,'from'),terms).code,finish=lower(v(branch,'to'),terms).code;
  const env={...terms,from:num(start),to:num(finish)};
  const selected=lower(v(branch,'out').arguments[0],env).code;
  const declared=plus(20,mul(n,per));
  t.assume(between(bytes,declared,max));
  t.prove('The computed descriptor stride is twenty bytes per image for 2D layers and cubemaps',
    and(eq(size,mul(20,mul(layers,faces))),le(20,size)));
  t.prove('The omitted prefix is exactly one descriptor group per dropped level. Both new cut points are in range',
    and(eq(start,plus(20,mul(drop,per))),eq(finish,declared),between(start,20,finish),le(finish,bytes)));
  t.prove('The compact buffer keeps the fixed header, remaining descriptor groups and the entire trailer',
    and(eq(selected,plus(plus(20,mul(sub(n,drop),per)),sub(bytes,declared))),between(selected,20,bytes)));
  const copies=all(branch,x=>ts.isCallExpression(x)&&x.expression.getText()==='out.set').map(node=>{
    const [slice,at]=node.arguments;
    assert.equal(slice.expression.getText(),'sgd.subarray');
    const [first,last]=slice.arguments;
    const input=lower(first,env).code,end=last?lower(last,env).code:bytes;
    const dest=at?lower(at,env).code:0;
    return {input,end,dest,after:plus(dest,sub(end,input))};
  });
  assert.equal(copies.length,3);
  const [header,kept,tail]=copies;
  t.prove('The fixed header, suffix of descriptors and trailing bytes land contiguously in source order',
    and(eq(header.input,0),eq(header.end,20),eq(header.dest,0),eq(kept.input,start),eq(kept.end,finish),
      eq(kept.dest,header.after),eq(tail.input,finish),eq(tail.end,bytes),eq(tail.dest,kept.after),eq(tail.after,selected)));
  const at=t.int('outputByte');
  const old=ite(lt(at,20),at,plus(at,sub(start,20)));
  t.prove('Every relocated byte comes from a valid input position outside the omitted interval',
    implies(between(at,0,sub(selected,1)),and(between(old,0,sub(bytes,1)),or(lt(old,20),le(start,old)))));
  return t;
}
export function mipSubset(source){
  const flow=mipFlow(source);
  flow.facts=mipReplay(source,smallFile);
  return [flow,dimensions(source),alignment(source),mipIndex(source),metadata(source),descriptors(source)];
}
