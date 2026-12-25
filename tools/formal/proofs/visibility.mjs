// Packed mesh validation, triangle-index grouping and per-pass visibility selection.
import assert from 'node:assert/strict';
import { ts, fn, local, call, fragment, one } from '../lib/source.mjs';
import { Flow, expression, assignment, outcome, union } from '../lib/control.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { Theory, and, eq, not, or, ite, implies, op, between } from '../lib/logic.mjs';

export const visibilityFile='src/engine/room/visibility.ts';
const add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b),lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b);
function decoding(source,root){
  const t=new Theory('boxes','Packed bounds, six-byte records and culling input checks');
  const integer=t.bool('sizeInteger'),aligned=t.bool('triangleAligned'),size=t.int('size'),text=t.bool('stringPayload'),bad=t.bool('atobThrows');
  const blocks=t.int('ceilBlocks'),length=t.int('decodedLength'),prefix=t.int('processedBoxes');
  t.assume(between(prefix,0,blocks),le(0,length));
  const begin=mul(prefix,6),want=mul(blocks,6),more=lt(begin,length);
  const env={'Number.isInteger(size)':flag(integer),size:num(size),'size % 3':flag(not(aligned)),"typeof data !== 'string'":flag(not(text)),
    'bytes.length':num(length),'Math.ceil(count / size)':num(blocks),i:num(begin)};
  const dims=['x','y','z'].map(axis=>{
    const lo=t.int('lo'+axis),hi=t.int('hi'+axis);
    t.assume(between(lo,0,255),between(hi,0,255));
    const a=mul(lo,256),b=mul(add(hi,1),256);
    env['min.'+axis]=num(a);env['max.'+axis]=num(b);
    return {lo,hi,a,b};
  });
  const valid=and(integer,le(3,size),aligned,text),converted=and(valid,not(bad)),matches=eq(length,want);
  const good=and(...dims.map(({lo,hi})=>le(lo,hi)));
  const f=new Flow(t,source,root,'intervals',env);
  f.action=(n,pc,row)=>{
    const mark=name=>{row.effect=name;f.emit(name,pc);};
    if(ts.isForStatement(n)){
      assert.equal(n.initializer.getText(),'let i = 0');assert.equal(n.incrementor.getText(),'i += 6');
      const [body,done]=f.condition(pc,f.test(n.condition),n,'next six-byte record');
      const r=f.walk(n.statement,body);mark('process arbitrary record');
      return outcome(union(r.next,done),r.ret,r.fail);
    }
    if(ts.isFunctionDeclaration(n)){assert.equal(n.name.text,'select');mark('declare selector');return outcome(pc);}
    if(ts.isVariableStatement(n)){
      const key=n.declarationList.declarations[0].name.getText();
      assert(['boxes','bytes','min','max','pool'].includes(key));
      if(key==='min')assert.equal(n.declarationList.declarations[0].initializer.getText(),
        'new THREE.Vector3(bytes.charCodeAt(i), bytes.charCodeAt(i + 1), bytes.charCodeAt(i + 2)).multiplyScalar(256)');
      if(key==='max')assert.equal(n.declarationList.declarations[0].initializer.getText(),
        'new THREE.Vector3(bytes.charCodeAt(i + 3), bytes.charCodeAt(i + 4), bytes.charCodeAt(i + 5)).addScalar(1).multiplyScalar(256)');
      mark(key);return outcome(pc);
    }
    const e=expression(n);
    if(ts.isBinaryExpression(e)){
      assert.equal(e.getText(),'bytes = atob(data)');mark('decode');return f.mayThrow(n,pc,bad,'decode rejection');
    }
    assert.equal(e.getText(),'boxes.push(new THREE.Box3(min, max).expandByScalar(margin))');mark('push');
    return outcome(pc);
  };
  f.returned=(e,pc)=>{assert.equal(e.getText(),'{ ranges, select }');f.emit('continue',pc);};
  f.run('control','One arbitrary record after a valid prefix. Length and ceil block count are the observed safe integers. Divisibility and numeric validity are inputs. Vector construction is componentwise and expansion uses a nonnegative margin. A step reaching the suffix assumes remaining records are valid.');
  const consume=and(converted,matches,more);
  t.prove('Decoding requires a positive triangle-aligned block size and a string',eq(f.did('decode'),valid));
  t.prove('Only a successful decode of the expected length reads a box',eq(f.did('min'),consume));
  t.prove('All six coordinate reads are inside the decoded string and the offset advances by a full record',
    implies(f.did('min'),and(between(begin,0,sub(length,6)),lt(add(begin,5),length),eq(add(begin,6),mul(add(prefix,1),6)))));
  t.prove('A box is emitted exactly when all three quantized intervals have ordered endpoints',
    eq(f.did('push'),and(consume,good)));
  t.prove('Every emitted bound spans at least one quantization cell on each axis',
    implies(f.did('push'),and(...dims.map(({a,b})=>and(between(a,0,65280),between(b,256,65536),le(add(a,256),b))))));
  t.prove('Malformed input or a reversed interval stops before returning a selector',
    eq(f.did('continue'),and(converted,matches,or(not(more),good))));
  t.cover('An empty packed mesh needs no record reads',and(f.did('continue'),eq(blocks,0),eq(length,0)));
  return t;
}

function ranges(source,tree,root) {
  const t=new Theory('visibility','Conservative, bounded draw ranges for arbitrary visible triangle blocks');
  const select=fn(root,'select');
  const units=t.int('triangleCount'),unitSize=t.int('blockTriangles'),startUnit=t.int('firstTriangle');
  const oldUnit=t.int('lastStartTriangle'),previous=t.int('lastEndTriangle'),n=t.int('rangeCount'),processed=t.int('processedBlocks');
  const visible=t.bool('visible');
  t.assume(le(0,processed),between(n,0,processed),le(1,unitSize),between(startUnit,0,sub(units,1)),
    between(oldUnit,0,previous),le(previous,startUnit),implies(eq(n,0),eq(previous,0)),implies(lt(0,n),lt(oldUnit,previous)));
  const i=mul(3,startUnit),size=mul(3,unitSize),count=mul(3,units),old=mul(3,oldUnit),end=mul(3,previous);
  const join=lower(local(tree,'JOIN').initializer,{}).code;
  const f=new Flow(t,source,select,'select',{
    n:num(n),last:flag(lt(0,n)),i:num(i),size:num(size),count:num(count),'last.start':num(old),'last.count':num(sub(end,old)),
    JOIN:num(join),'frustum.intersectsBox(boxes[j])':flag(visible),'ranges.length':num(0),
  });
  f.action=(node,pc,row)=>{
    if(ts.isForStatement(node)){
      assert.equal(node.initializer.getText(),'let j = 0');assert.equal(node.condition.getText(),'j < boxes.length');assert.equal(node.incrementor.getText(),'j++');
      const step=f.walk(node.statement,pc);row.effect='one arbitrary block';
      assert.equal(step.stop,'false');return outcome(union(step.next,step.skip),step.ret,step.fail);
    }
    if(ts.isVariableStatement(node)){
      const key=node.declarationList.declarations[0].name.getText();
      if(key==='n')assert.equal(node.getText(),'let n = 0, last: Range | undefined;');
      else assert.equal(node.getText(),'const i = j * size;');
      row.effect=key==='n'?'initialize empty prefix':'index offset';return outcome(pc);
    }
    const [key,rhs]=assignment(expression(node));row.effect=key;f.emit(key,pc);
    if(key==='last'){
      assert.equal(rhs.getText(),'pool[n] ??= { start: 0, count: 0, materialIndex: 0 }');
      f.set(key,flag(true),pc);
    }else if(key==='ranges[n++]'){
      assert.equal(rhs.getText(),'last');f.set('n',num(add(f.get('n'),1)),pc);
    }else{
      assert(['last.start','last.count','ranges.length'].includes(key));
      f.set(key,f.read(rhs),pc);
    }
    return outcome(pc);
  };
  f.run('control','Inductive step for one block with a valid prefix. Offsets and counts are exact triangle indices in the safe range. Source j times size is a supplied aligned block offset below count. The pool has distinct range objects. Frustum intersection results are arbitrary. No claim about the projection or the original geometry.');
  const fresh=and(visible,or(eq(n,0),lt(add(end,6144),i))),extend=and(visible,not(fresh));
  const a=f.get('last.start'),b=add(a,f.get('last.count')),next=f.get('n'),finish=ite(le(add(i,size),count),add(i,size),count);
  t.prove('Only a visible block with no prior range or a gap above 6144 indices starts a new range',
    and(eq(f.did('last'),fresh),eq(f.did('ranges[n++]'),fresh),eq(next,ite(fresh,add(n,1),n))));
  t.prove('Every visible block is completely covered up to the clipped mesh boundary',
    implies(visible,and(le(a,i),eq(b,finish),lt(i,b),le(b,count))));
  t.prove('A new range cannot overlap the previous output interval',
    implies(fresh,and(eq(a,i),le(end,a))));
  t.prove('Extending a range preserves its old prefix and spans only a bounded invisible gap',
    implies(extend,and(eq(a,old),le(end,b),between(sub(i,end),0,6144))));
  t.prove('Skipping an invisible block leaves all range state unchanged',
    implies(not(visible),and(eq(next,n),eq(a,old),eq(b,end),not(f.did('last.count')))));
  const endTri=ite(le(add(startUnit,unitSize),units),add(startUnit,unitSize),units);
  t.prove('Range start and count remain multiples of three and a visible range contains at least one triangle',
    implies(visible,and(eq(a,mul(3,ite(fresh,startUnit,oldUnit))),eq(f.get('last.count'),mul(3,sub(endTri,ite(fresh,startUnit,oldUnit)))),
      le(3,f.get('last.count')))));
  t.prove('At most one output range is created per processed block and stale ranges are truncated',
    and(between(next,0,add(processed,1)),eq(f.get('ranges.length'),next)));
  t.cover('The exact join threshold still permits merging',and(extend,eq(sub(i,end),6144)));
  t.cover('The last visible block can require clipping',and(visible,lt(count,add(i,size))));
  return t;
}

function mesh(source,tree){
  const root=fn(tree,'roomVisibility'),t=new Theory('mesh','Culling eligibility, depth-copy materials and pass-local selection');
  const flags=['hasPacked','indexed','countMatch','groups','interleaved','u16','normalized','xyz','validIntervals','copyMesh','sameGeometry','arrayMaterial'];
  const [packed,index,same,groups,interleaved,u16,normalized,xyz,visible,copy,shared,array]=flags.map(k=>t.bool(k));
  const earlier=t.bool('previousEligibleMesh'),current=and(packed,index,same,not(groups),interleaved,u16,not(normalized),xyz);
  const env={packed:flag(packed),index:flag(index),'index.count !== packed.count':flag(not(same)),'g.groups.length':flag(groups),
    'p instanceof THREE.InterleavedBufferAttribute':flag(interleaved),'p.array instanceof Uint16Array':flag(u16),'p.normalized':flag(normalized),
    'p.itemSize !== 3':flag(not(xyz)),visible:flag(visible),'copy instanceof THREE.Mesh':flag(copy),'copy.geometry === g':flag(shared),
    'Array.isArray(copy.material)':flag(array),'subset.length':flag(earlier)};
  const f=new Flow(t,source,root,'roomVisibility',env);
  f.action=(n,pc,row)=>{
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),'baked');assert.equal(n.initializer.getText(),'const [mesh, mat]');
      row.effect='one arbitrary candidate';
      const step=f.walk(n.statement,pc);return outcome(union(step.next,step.skip),step.ret,step.fail);
    }
    if(ts.isVariableStatement(n)){
      const key=n.declarationList.declarations[0].name.getText();assert(['subset','g','packed','copy','visible','{ ranges, select }','f'].includes(key));
      row.effect='lookup '+key;f.emit(key,pc);return outcome(pc);
    }
    const e=expression(n);row.effect=ts.isCallExpression(e)?e.expression.getText():e.left.getText();
    assert(['g.groups','mesh.material','copy.material','subset.push','scene.onBeforeRender'].includes(row.effect));
    f.emit(row.effect,pc);
    if(row.effect==='subset.push')f.set('subset.length',flag(true),pc);
    return outcome(pc);
  };
  f.run('control','One arbitrary final candidate with a previously processed subset. Empty input exits before installing a callback. Geometry, packed metadata and material identity are the observed values.');
  const accepted=and(current,visible);
  t.prove('Only a matching ungrouped, indexed, non-normalized interleaved Uint16 position triple reaches validation',
    eq(f.did('visible'),current));
  t.prove('Only candidates with accepted intervals receive new groups, material and a selector',
    and(...['g.groups','mesh.material','subset.push'].map(n=>eq(f.did(n),accepted))));
  t.prove('A depth copy changes material only for shared geometry and a previously scalar material',
    eq(f.did('copy.material'),and(accepted,copy,shared,not(array))));
  t.prove('The pass callback is installed if an earlier or current mesh qualified',
    eq(f.did('scene.onBeforeRender'),or(earlier,accepted)));
  const child=call(root,'mesh.children.find').arguments[0],depth=t.bool('depthCopy');
  t.prove('Only depth-copy meshes are considered as companion candidates',
    eq(predicate(child.body,{'o.userData.depthCopy':flag(depth),'o instanceof THREE.Mesh':flag(copy)}),and(depth,copy)));
  source.account(t,child,'findDepthCopy','body',{notes:'Boolean match against an arbitrary child.'});
  const render=one(root,n=>ts.isArrowFunction(n)&&n.parameters.length===3,'onBeforeRender');
  const [vp,loop]=render.body.statements;
  assert.equal(render.body.statements.length,2);assert.equal(vp.getText(),'vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);');
  assert.equal(loop.expression.getText(),'subset');
  assert.equal(loop.statement.getText(),'{\n      select(f.setFromProjectionMatrix(local.multiplyMatrices(vp, mesh.matrixWorld)));\n    }');
  source.account(t,render,'onBeforeRender','shape',{notes:'Checks matrix multiplication order and selector forwarding per eligible mesh. Matrix correctness is external.'});
  return t;
}

function replay(root,join){
  class Vector3 {
    constructor(x,y,z){Object.assign(this,{x,y,z});}
    multiplyScalar(r){for(const k of ['x','y','z'])this[k]*=r;return this;}
    addScalar(r){for(const k of ['x','y','z'])this[k]+=r;return this;}
  }
  class Box3 {constructor(min,max){this.min=min;this.max=max;}expandByScalar(){return this;}}
  const {intervals}=fragment([join.parent.parent,root],['intervals'],{atob,THREE:{Vector3,Box3}});
  let masks=0;
  for(const size of [3,3072,6144,6147,12288])for(let count=0;count<=9;count++){
    const length=count===0?0:(count-1)*size+3;
    const data=Buffer.from(Array.from({length:count},(_,i)=>[i,0,0,i,0,0]).flat()).toString('base64');
    const select=intervals({size,count:length,data},0);
    for(let mask=(1<<count)-1;mask>=0;mask--){
      select.select({intersectsBox:b=>Boolean(mask&(1<<(b.min.x/256)))});
      const expected=[];
      for(let j=0;j<count;j++)if(mask&(1<<j)){
        const a=j*size,b=Math.min(length,a+size),last=expected.at(-1);
        if(last&&a-last[1]<=6144)last[1]=b;else expected.push([a,b]);
      }
      assert.deepEqual(Array.from(select.ranges,r=>[r.start,r.start+r.count]),expected);
      masks++;
    }
  }
  assert.equal(intervals({size:3,count:3,data:'invalid!'},0),undefined);
  assert.equal(intervals({size:3,count:3,data:Buffer.from([1,0,0,0,0,0]).toString('base64')},0),undefined);
  return {masks};
}

export function visibilityClaims(source){
  const tree=source.tree(visibilityFile),root=fn(tree,'intervals');
  return [decoding(source,root),ranges(source,tree,root),mesh(source,tree)];
}

export function visibility(source){
  const tree=source.tree(visibilityFile),theories=visibilityClaims(source);
  theories[1].facts=replay(fn(tree,'intervals'),local(tree,'JOIN'));
  return theories;
}
