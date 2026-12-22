// Detail planning on arbitrary cache entries and cancellation checkpoints during a texture read.
import assert from 'node:assert/strict';
import { method, local, ts, one } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment } from '../lib/control.mjs';
import { Theory, and, or, not, eq, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, lower } from '../lib/translate.mjs';
import { textureFile } from './layout.mjs';
import { size, positive } from './textureLife.mjs';

const minus='(- 1)',lt=(a,b)=>op('<',a,b),add=(a,b)=>op('+',a,b);
function plan(source,tree){
  const t=new Theory('texture-plan','Selecting and ordering texture refinements');
  const root=method(tree,'plan'),current=t.int('current'),target=t.int('target'),max=t.int('max'),failed=t.int('failed');
  const packed=t.bool('packed'),exists=t.bool('streamExists'),busy=t.bool('busy'),dead=t.bool('dead');
  const layer=t.bool('layer'),auto=t.bool('auto'),have=size(t,'present'),needed=size(t,'needed');
  const count=size(t,'count'),index=size(t,'index'),before=size(t,'alreadyEnqueued'),total=size(t,'resultSize');
  t.assume(between(max,0,2),between(target,0,2),between(current,minus,max),between(failed,minus,max),
    op('<=',index,count),op('<=',before,index),op('<=',total,count),implies(not(packed),eq(total,0)));
  const f=new Flow(t,source,root,'planRefinements',{
    'this.policy.target':num(target),'this.target':num(minus),target:num(minus),'this.choice':flag(false),
    'getTextureQuality()':flag(auto),"'auto'":flag(true),'this.info.tex_stream':flag(packed),
    'this.refinements.length':num(size(t,'staleCount')),stream:flag(exists),'stream.busy':flag(busy),'entry.dead':flag(dead),
    layer:flag(layer),'layer.have.size':num(have),'layer.n':num(needed),'stream.sources[0].max':num(max),
    'stream.at':num(current),'stream.failed':num(failed),'-1':num(minus),max:num(0),desired:num(0),detail:num(0),
  });
  let visit,step;
  f.action=(n,pc,row)=>{
    const mark=k=>{f.emit(k,pc);row.effect=k;};
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),'this.cache.values()');assert.equal(n.initializer.getText(),'const entry');
      const [active,done]=f.condition(pc,lt(index,count),n,'arbitrary cache iteration');visit=active;
      t.prove('An enabled plan clears the previous queue before inspecting any entry',implies(pc,eq(f.get('this.refinements.length'),0)));
      f.set('this.refinements.length',num(before),active);
      step=f.walk(n.statement,active);
      const len=f.get('this.refinements.length');
      t.prove('Processing one entry appends at most one item and preserves the prefix length bound',
        implies(active,and(between(len,before,add(before,1)),op('<=',len,add(index,1)),op('<=',add(index,1),count))));
      t.prove('Every active iteration completes or continues and the loop ends at the full cache size',
        and(eq(or(step.next,step.skip),active),not(or(step.fail,step.ret,step.stop)),eq(done,and(packed,eq(index,count)))));
      f.set('this.refinements.length',num(total),pc);row.effect='induction over cache';return outcome(pc);
    }
    if(ts.isVariableStatement(n)){
      assert.equal(n.declarationList.declarations.length,1);
      const decl=n.declarationList.declarations[0],name=decl.name.getText();
      if(name==='{ stream, layer }')assert.equal(decl.initializer.getText(),'entry');
      else if(name==='target'){
        const [key,value]=assignment(decl.initializer);assert.equal(key,'this.target');f.set(key,f.read(value),pc);f.set(name,num(f.get(key)),pc);
      }else{
        assert(['max','desired','detail'].includes(name));f.set(name,f.read(decl.initializer),pc);
      }
      mark(name);return outcome(pc);
    }
    const e=expression(n);
    if(ts.isBinaryExpression(e)){
      const [key,value]=assignment(e);assert(['this.choice','this.refinements.length'].includes(key));
      f.set(key,f.read(value),pc);mark(key);return outcome(pc);
    }
    assert(ts.isCallExpression(e));
    const key=e.expression.getText();mark(key);
    if(key==='this.refinements.push'){
      assert.equal(e.getText(),'this.refinements.push({ entry, stream, detail })');
      f.set('this.refinements.length',num(add(f.get('this.refinements.length'),1)),pc);
    }else if(key==='this.refinements.sort'){
      assert.equal(e.arguments.length,1);assert(ts.isArrowFunction(e.arguments[0]));
    }else assert.equal(e.getText(),'this.focusRanks()');
    return outcome(pc);
  };
  const exit=f.run('control','One arbitrary entry and a prefix count prove the loop bound by induction. The final sort uses an arbitrary output length within that bound. Detail values lie in 0…2. Missing current and failed levels use −1. Focus computation and sorting finish normally.');
  const desired=ite(lt(max,target),max,target),first=eq(current,minus),up=lt(current,desired);
  const eligible=and(exists,not(busy),not(dead),or(not(layer),eq(have,needed)));
  const change=or(up,and(not(auto),lt(desired,current)));
  const chosen=ite(first,0,ite(and(eq(current,0),eq(desired,2)),1,desired));
  const consider=and(visit,eligible,change),enqueued=f.did('this.refinements.push');
  t.prove('Every plan records the current target and quality. Missing stream metadata returns with an empty list',
    and(eq(f.get('this.target'),target),eq(f.get('this.choice'),auto),eq(exit.ret,not(packed)),implies(not(packed),eq(f.get('this.refinements.length'),0))));
  t.prove('Only live idle streams with complete layers and an allowed level change reach selection',
    and(eq(f.did('desired'),and(visit,eligible)),eq(f.did('detail'),consider),eq(step.skip,and(visit,not(and(eligible,change))))));
  t.prove('The target is clamped and an upgrade takes the next available step without skipping a level',
    implies(consider,and(eq(f.get('desired'),desired),eq(f.get('detail'),chosen),between(f.get('detail'),0,max),
      implies(up,eq(f.get('detail'),add(current,1))))));
  t.prove('A previously failed level is excluded even when every other condition permits it',eq(enqueued,and(consider,not(eq(failed,chosen)))));
  t.prove('Automatic mode never queues a downgrade or repeats the current detail',implies(and(enqueued,auto),lt(current,f.get('detail'))));
  t.prove('Only multi-item plans trigger focus ranking and sorting',
    and(eq(f.did('this.focusRanks'),and(packed,op('>=',total,2))),eq(f.did('this.refinements.sort'),f.did('this.focusRanks'))));
  t.cover('An explicit downgrade is possible',and(enqueued,lt(f.get('detail'),current)));
  const compare=one(root,ts.isArrowFunction,'refinement comparator');
  assert.deepEqual(compare.parameters.map(p=>p.name.getText()),['a','b']);
  const expr=compare.body;assert.equal(expr.operatorToken.getText(),'||');
  const left=t.int('leftLevel'),right=t.int('rightLevel'),a=t.int('focusA'),b=t.int('focusB');
  const aa=t.bool('hasFocusA'),bb=t.bool('hasFocusB');
  t.assume(between(left,0,2),between(right,0,2),between(a,'(- 4)',2),between(b,'(- 4)',2));
  function rank(n,key,value,has){
    assert(ts.isParenthesizedExpression(n));const x=n.expression;assert.equal(x.operatorToken.getText(),'??');
    assert.equal(x.left.getText(),key);return ite(has,value,lower(x.right,{}).code);
  }
  assert.equal(expr.right.operatorToken.getText(),'-');
  const level=lower(expr.left,{'a.detail':num(left),'b.detail':num(right)}).code;
  const rankA=rank(expr.right.left,'a.entry.focus',a,aa),rankB=rank(expr.right.right,'b.entry.focus',b,bb);
  const diff=ite(eq(level,0),op('-',rankA,rankB),level);
  const x=ite(aa,a,2),y=ite(bb,b,2);
  t.prove('The comparator orders first by level and then by focus, with missing focus ranked two',
    and(eq(lt(diff,0),or(lt(left,right),and(eq(left,right),lt(x,y)))),eq(eq(diff,0),and(eq(left,right),eq(x,y))),
      eq(positive(diff),or(lt(right,left),and(eq(left,right),lt(y,x))))));
  source.account(t,compare,'compareRefinements','body',{notes:'Focus ranks from −4 to 2 or absent. Verifies the signed result of the comparator. Array sorting itself is a runtime contract.'});
  return t;
}

function reading(source,tree){
  const t=new Theory('texture-read','Stale texture reads, rejection and decoded-image release');
  const stage=t.int('disposedAt'),hide1=t.bool('hiddenBeforeRead'),hide2=t.bool('hiddenBeforeDecode');
  t.assume(between(stage,0,4));
  const disposed=i=>op('<=',stage,i);
  const flags=[0,1,2].map(i=>t.bool('stale'+i)),reject=t.bool('readRejected'),parse=t.bool('decodeRejected');
  const f=new Flow(t,source,method(tree,'readDetail'),'readTextureDetail',{
    'this.disposed':flag(disposed(0)),'this.suspended()':flag(hide1),'stale()':flag(flags[0]),
  });
  let pauses=0;
  f.action=(n,pc,row)=>{
    const mark=k=>{row.effect=k;f.emit(k,pc);};
    if(ts.isVariableStatement(n)){
      if(n.getText()==='const data = await source.read(detail);'){
        mark('read');f.set('this.disposed',flag(disposed(1)),pc);f.set('this.suspended()',flag(hide2),pc);
        f.set('stale()',flag(flags[1]),pc);return f.mayThrow(n,pc,reject,'read rejection');
      }
      assert.equal(n.getText(),'const t = await this.parse(...data);');mark('decode');
      f.set('stale()',flag(flags[2]),pc);return f.mayThrow(n,pc,parse,'decode rejection');
    }
    const e=expression(n).getText();
    if(e==='await this.pause()')mark('pause'+(++pauses));
    else{assert.equal(e,'t.dispose()');mark('dispose');}
    return outcome(pc);
  };
  f.returned=(e,pc,row)=>{assert.equal(e.getText(),'t');row.effect='image';f.emit('image',pc);};
  const exit=f.run('control','The caller supplies a fresh staleness predicate at each check. Pause settles normally. Read and decode promises can reject independently. Disposal and suspension may change while waiting.');
  const read=not(flags[0]),loaded=and(read,not(reject)),decode=and(loaded,not(flags[1]));
  const got=and(decode,not(parse)),commit=and(got,not(flags[2]));
  t.prove('Each pause requires a live suspended room and a reached checkpoint',
    and(eq(f.did('pause1'),and(not(disposed(0)),hide1)),eq(f.did('pause2'),and(loaded,not(disposed(1)),hide2))));
  t.prove('Staleness at either early checkpoint blocks subsequent work',and(eq(f.did('read'),read),eq(f.did('decode'),decode)));
  t.prove('Rejection from a started read or decode reaches the caller',eq(exit.fail,or(and(read,reject),and(decode,parse))));
  t.prove('A decoded texture is either returned or disposed exactly once according to the last check',
    and(eq(f.did('image'),commit),eq(f.did('dispose'),and(got,flags[2])),f.once('dispose'),not(and(f.did('dispose'),f.did('image')))));
  const stale=local(method(tree,'refine'),'stale').initializer;
  const gone=t.bool('roomGone'),removed=t.bool('removed'),auto=t.bool('auto'),saver=t.bool('saveData');
  const at=t.int('at'),detail=t.int('detail'),target=t.int('target');
  t.assume(between(at,minus,2),between(detail,0,2),between(target,0,2));
  const g=new Flow(t,source,stale,'isDetailStale',{'this.disposed':flag(gone),'entry.dead':flag(removed),'stream.at':num(at),
    'getTextureQuality()':flag(auto),"'auto'":flag(true),'-1':num(minus),detail:num(detail),'this.policy.target':num(target),
    'this.policy.hints.connection?.saveData':flag(saver),result:flag(false)});
  g.returned=(e,pc)=>g.set('result',g.read(e),pc);
  const all=g.run('body','Automatic mode and data saving are sampled at the call. The initial stream level is −1. A dead entry or disposed room always vetoes the image.');
  const obsolete=ite(auto,or(saver,lt(detail,at)),ite(lt(at,detail),lt(target,detail),lt(detail,target)));
  t.prove('Removed entries and disposed rooms always reject refinements, including the initial one',
    and(all.ret,implies(or(gone,removed),g.get('result'))));
  t.prove('A live first level is allowed. Later changes honor the automatic or explicit quality policy',
    eq(g.get('result'),or(removed,gone,and(not(eq(at,minus)),obsolete))));
  return t;
}

export function texturePlan(source){
  const tree=source.tree(textureFile);
  return [plan(source,tree),reading(source,tree)];
}
