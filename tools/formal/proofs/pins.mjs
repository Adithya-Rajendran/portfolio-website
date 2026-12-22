// Placement and clearance of the station inspector's projected room labels.
import { readFileSync } from 'node:fs';
import { capture,inspector } from '../lib/pin-certificate.mjs';
import { pinReplay } from '../lib/pin-replay.mjs';
import { documents } from '../lib/page-schema.mjs';
import assert from 'node:assert/strict';
import { ts,all,fn,one,call,hash,local } from '../lib/source.mjs';
import { Theory,eq,or,and,not,implies,between,ite,op,ne } from '../lib/logic.mjs';
import { flag,real,num,lower,predicate } from '../lib/translate.mjs';
import { z,u,add,sub,neg,mul,div,lt,le,min,max,abs,formula } from '../lib/scalars.mjs';
import { effectValue as field } from '../lib/control.mjs';
import { guarded,occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';

export const pinsFile='src/station/layoutPins.ts';
const v=(f,key)=>local(f,key).initializer;
const last=f=>f.body.statements.at(-1).expression;
const reals=o=>Object.fromEntries(Object.entries(o).map(([name,x])=>[name,real(x)]));
const sq=x=>mul(x,x);
const two='2.0',seven='7.0';
const half=x=>div(x,two);
const details='Exact real screen coordinates with positive, fixed label sizes and finite candidates. The guarantee concerns the given boxes. Leader and anchor penalties are preferences.';

function setup(t,m){
  const width=t.real('screenWidth'),height=t.real('screenHeight'),pinWidth=t.real('boxWidth'),pinHeight=t.real('boxHeight');
  const vals={width,height,pinWidth,pinHeight};
  t.assume(le(z,width),le(z,height),lt(z,pinWidth),lt(z,pinHeight));
  for(const d of ['gap','lead','reach','stepX','stepY','left','top','right','bottom']){
    vals[d]=t.real(d,formula(v(m,d),reals(vals)));
  }
  const hasSpace=and(le(vals.left,vals.right),le(vals.top,vals.bottom));
  const fits=(x,y)=>and(le(add(half(pinWidth),seven),x),le(add(half(pinHeight),seven),y),
    le(add(add(x,half(pinWidth)),seven),width),le(add(add(y,half(pinHeight)),seven),height));
  const apart=(x,y,a,b)=>or(le(add(pinWidth,seven),abs(sub(x,a))),le(add(pinHeight,seven),abs(sub(y,b))));
  return {...vals,env:reals(vals),fits,apart,hasSpace};
}
function squareTerms(expr,env,sort='Real'){
  const powers=all(expr,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='**');
  const data={...env};
  for(const p of powers.reverse()){
    assert.equal(p.right.getText(),'2');
    data[p.getText()]=real(sq(formula(p.left,data)));
  }
  return formula(expr,data,sort);
}
const selfGuards=m=>all(m,ts.isIfStatement).filter(stmt=>ts.findAncestor(stmt,ts.isFunctionLike)===m).map(stmt=>stmt.expression);

export function placePins(source){
  const m=fn(source.tree(pinsFile),'layoutPins');
  const t=new Theory('pin-placement','Every accepted column and target is inside the viewport','QF_LRA');
  const geo=setup(t,m);
  const {env,lead,reach,hasSpace,width,height,pinWidth,pinHeight,left,top,right,bottom,fits}=geo;
  const selectors=selfGuards(m);
  assert.equal(selectors.length,5);
  const score=t.bool('positiveScore'),found=t.bool('found'),distance=t.real('distance');
  const px=t.real('column'),py=t.real('row'),x=t.real('roundX'),y=t.real('roundY');
  const p=t.real('squareCost'),s=t.real('bestCost');
  t.assume(le(z,p),le(z,s),le(z,distance));
  const roundX=call(v(m,'tx'),'Math.round'),roundY=call(v(m,'ty'),'Math.round');
  assert.deepEqual([roundX.getText(),roundY.getText()],['Math.round(x + smooth(radius * u, offset?.x))','Math.round(y + smooth(radius * v, offset?.y))']);
  const tx=formula(v(m,'tx'),{...env,[roundX.getText()]:real(x)});
  const ty=formula(v(m,'ty'),{...env,[roundY.getText()]:real(y)});
  const skip=one(selectors[3],n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='**','column pruning term');
  assert.equal(skip.getText(),'(px - tx) ** 2');
  const inputs={...env,px:real(px),py:real(py),tx:real(tx),ty:real(ty),score:real(s),best:flag(found),distance:real(distance),[skip.getText()]:real(p)};
  const keys='metrics steps margins limits seeds start empty collect seedX seedY block loop read radial startDirection peer vector magnitude attenuation adjustX adjustY angle radius targetX targetY startBest inner direct rows columns gridRows test dimensions cells fallback place extendX extendY done';
  const loops={collect:'seed',loop:'anchor',peer:'peer',columns:'column',gridRows:'row'};
  const terms=['gap','lead','reach','stepX','stepY','left','top','right','bottom','tx','ty'].map(k=>v(m,k));
  const f=guarded(t,source,m,'layoutPins',inputs,keys,
        '6a4217c8dd9d1a57a1b091854a2d516ee7bc537381bfb06bf628ccc1dc5afa97',
    details+' Each loop stands for an arbitrary iteration. Transcendental inputs, rounding results, peer displacement, score and whether a best label exists are abstract. The other lemmas check rejection, grid capacity and induction.',{
      holes:terms,
      configure(flow){flow.guard=g=>{
        if(g===selectors[2]){
          assert.equal(g.getText(),'score');return score;
        }
        return predicate(g,flow.env());
      };},
      step(k,f,node,pc){
        if(Object.hasOwn(loops,k))return iteration(f,node,pc,t.bool('has_'+k),loops[k]);
      },
    });
  t.prove('A viewport can hold a label exactly when both dimensions include the box and fourteen pixels of margin',
    and(eq(f.did('empty'),not(hasSpace)),eq(hasSpace,and(le(add(pinWidth,'14.0'),width),le(add(pinHeight,'14.0'),height)))));
  t.prove('For every finite rounded suggestion the initial candidate is clamped to the safe rectangle',
    implies(hasSpace,and(fits(tx,ty),between(tx,left,right),between(ty,top,bottom))));
  t.prove('Every candidate visited in the second search has passed the horizontal clipping test',
    implies(f.did('test'),and(hasSpace,le(add(half(pinWidth),seven),px),le(add(add(px,half(pinWidth)),seven),width))));
  t.prove('Only a nearby peer with positive distance can contribute and the repulsion denominators are positive',
    and(lt(z,reach),lt(z,lead),implies(f.did('attenuation'),and(lt(z,distance),lt(distance,reach),lt(z,max(distance,lead))))));
  t.prove('Each anchor receives an initial candidate. A failed search takes the fallback and never appends a missing value',
    and(eq(f.did('direct'),f.did('read')),eq(f.did('place'),and(f.did('read'),found)),
      eq(f.did('fallback'),and(f.did('read'),not(found))),occurred(f,'extendX extendY',f.did('place'))));
  t.prove('A complete search without fallback returns the placed prefix. No partial prefix is returned along with a grid',
    and(eq(f.did('done'),and(hasSpace,not(f.did('fallback')))),f.result.ret));
  return t;
}

export function pinConsider(source){
  const m=fn(source.tree(pinsFile),'layoutPins'),n=fn(m,'consider');
  const t=new Theory('pin-consider','Acceptance preserves border clearance and separation from every earlier label','QF_LRA');
  const geo=setup(t,m),{env,hasSpace,apart,stepX,stepY,pinHeight,pinWidth,left,right,fits}=geo;
  const px=t.real('column'),py=t.real('row'),a=t.real('otherX'),b=t.real('otherY');
  const old=t.bool('priorListNonempty'),earlier=t.bool('earlierWasBest');
  const base=t.real('base'),first=t.real('withAnchorFees'),last=t.real('withLeaderFees'),score=t.real('incumbentCost');
  const cx=t.real('oldX'),cy=t.real('oldY');
  t.assume(hasSpace,between(px,left,right),le(z,base),le(base,first),le(first,last),le(z,score));
  const [,prune,,,second,blocked,cross,improves]=selfGuards(n);
  assert.deepEqual([prune,second,improves].map(x=>x.getText()),['cost >= score','cost >= score','cost < score']);
  const inputs={...env,...reals({px,py,'p.x':a,'p.y':b,score,cost:base,tx:cx,ty:cy})};
  const checks=new Map([[prune,base],[second,first],[improves,last]]);
  const flags=[t.bool('blocked'),t.bool('crossing')];
  assert.equal(blocked.getText(),'blocked(anchor, candidate, label) || blocked(other, label, candidate)');
  assert.equal(cross.getText().replace(/\s+/g,' '),'side(anchor, candidate, other) * side(anchor, candidate, label) < 0 && side(other, label, anchor) * side(other, label, candidate) < 0');
  const coords=['x','y'].map(k=>field(v(n,'candidate'),k));
  const [x,y]=coords.map(p=>formula(p,inputs));
  const f=guarded(t,source,n,'layoutPins.consider',inputs,'cost placed anchors fee length candidate leaders peer block cross score best','b8ee6783591ae85045b08cee480e71b3f911ab6eb65f5c24ef7b711795f8afe1',
    details+' One arbitrary earlier label represents a universal safety obligation. The initial positive infinity compares greater than any finite cost. Penalty sums are nondecreasing by the score proof.',{
      holes:coords,
      configure(f){
        f.guard=g=>{
          if(g===blocked||g===cross)return flags[+(g===cross)];
          if(checks.has(g))return formula(g,{...inputs,cost:real(checks.get(g))},'Bool');
          return formula(g,inputs,'Bool');
        };
      },
      step(k,f,node,pc){
        if(k==='placed'||k==='leaders'||k==='anchors')return iteration(f,node,pc,k==='placed'?old:t.bool('visit_'+k),k);
      },
    });
  const accept=f.did('best'),spaced=apart(x,y,a,b);
  t.prove('The step size adds exactly seven pixels to each supplied label dimension',
    and(eq(stepX,add(pinWidth,seven)),eq(stepY,add(pinHeight,seven))));
  t.prove('A replacement requires a strict improvement and sets both the score and the new candidate',
    and(eq(accept,f.did('score')),implies(accept,and(lt(last,score),eq(x,px),eq(y,py)))));
  t.prove('Combining the two clipping gates keeps each accepted label inside all four screen margins',
    implies(accept,fits(x,y)));
  t.prove('For any earlier label visited by the rejection loop a replacement has at least seven pixels of separation on at least one axis',
    implies(and(accept,old),spaced));
  const ok=(h,k)=>and(fits(h,k),or(not(old),apart(h,k,a,b)));
  const prior=and(earlier,ok(cx,cy));
  t.prove('An empty search starts without an unsafe label. After any accepted or rejected trial the incumbent is still safe',
    implies(and(or(not(earlier),prior),or(earlier,accept)),ok(ite(accept,x,cx),ite(accept,y,cy))));
  t.prove('The two early cost rejections never discard a strictly cheaper candidate after nonnegative penalties',
    implies(lt(last,score),and(...[prune,second].map(g=>not(formula(g,{...inputs,cost:real(checks.get(g))},'Bool'))))));
  return t;
}

function placementGrid(m){
  const grid=v(m,'grid'),each=grid.arguments[1],assignment=m.body.statements.find(s=>ts.isForOfStatement(s)&&s.initializer.getText()==='const anchor');
  const map=one(assignment,n=>ts.isReturnStatement(n)&&!!n.expression&&ts.findAncestor(n,ts.isFunctionLike)===m,'rectangular fallback').expression;
  const take=map.arguments[0];
  assert.equal(map.expression.getText(),'anchors.slice(0, grid.length).map');
  assert.equal(grid.expression.getText(),'Array.from');assert.equal(grid.arguments.length,2);
  const compare=call(take,'grid.sort').arguments[0],distance=v(take,'distance');
  const size=field(grid.arguments[0],'length');
  assert.equal(size.getText(),'columns * rows');
  assert.equal(call(take,'grid.shift').arguments.length,0);
  return {each,take,distance,compare,size};
}

export function pinGrid(source){
  const m=fn(source.tree(pinsFile),'layoutPins'),{each}=placementGrid(m);
  const t=new Theory('pin-grid','Centered fallback grid and seven-pixel separation for every distinct pair of cells','QF_NRA');
  const {width,height,env,hasSpace,stepX,stepY,left,right,top,bottom,fits,apart}=setup(t,m);
  const i=t.real('i'),j=t.real('j'),p=t.real('p'),q=t.real('q');
  const tailX=t.real('rightCells'),tailY=t.real('lowerCells');
  const columns=add(u,add(i,tailX)),rows=add(u,add(j,tailY));
  t.assume(le(z,i),le(z,j),le(z,tailX),le(z,tailY));
  const size=(node,count,step)=>{
    assert.equal(node.expression.getText(),'Math.floor');assert.equal(node.arguments.length,1);
    const fraction=node.arguments[0];
    assert.equal(fraction.operatorToken.getText(),'/');
    const num=formula(fraction.left,env),den=formula(fraction.right,env);
    assert.equal(den,step);
    return and(le(mul(count,den),num),lt(num,mul(add(count,u),den)));
  };
  const x=v(m,'columns'),y=v(local(m,'columns').parent,'rows');
  const [cx,cy]=['x','y'].map(k=>field(each.body.expression,k));
  const col=one(cx,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='%','grid column');
  assert.equal(col.getText(),'i % columns');
  const row=call(cy,'Math.floor');
  assert.equal(row.getText(),'Math.floor(i / columns)');
  source.review('Centered grid coordinates',[each],'559703665fec4dba8ff3230fdb2b326260c46a970182f350e17180b834d569ce',[cx,cy]);
  source.account(t,each,'layoutPins.cell','body',{notes:details+' The integer proof supplies in-range column and row coordinates. The floor contract is cross-multiplied by a positive pitch.'});
  t.assume(hasSpace,size(x,columns,stepX),size(y,rows,stepY));
  const cell=(i,j)=>{
    const vars={...env,...reals({columns,rows,[col.getText()]:i,[row.getText()]:j})};
    return [formula(cx,vars),formula(cy,vars)];
  };
  const c=sub(columns,u),r=sub(rows,u);
  t.prove('The column and row pitches are positive. The usable viewport contains the full grid',
    and(lt(z,stepX),lt(z,stepY),le(mul(c,stepX),sub(right,left)),le(mul(r,stepY),sub(bottom,top))));
  t.prove('A single cell sits at the midpoint. Opposite corners of every grid are symmetric',
    and(eq(add(cell(z,z)[0],cell(c,r)[0]),width),eq(add(cell(z,z)[1],cell(c,r)[1]),height),
      implies(and(eq(columns,u),eq(rows,u)),and(eq(cell(z,z)[0],half(width)),eq(cell(z,z)[1],half(height))))));
  const here=cell(i,j),there=cell(p,q);
  t.prove('Every in-range grid cell keeps the complete rectangle seven pixels from each viewport edge',
    fits(...here));
  t.prove('The change in either coordinate is exactly the change of index times the pitch',
    and(eq(sub(here[0],there[0]),mul(sub(i,p),stepX)),eq(sub(here[1],there[1]),mul(sub(j,q),stepY))));
  const more=t.real('additionalGap');
  t.assume(le(z,more));
  t.prove('Any other column at least one pitch farther has seven pixels of horizontal separation',
    apart(...here,...cell(add(i,add(u,more)),q)));
  t.prove('Any other row at least one pitch farther has seven pixels of vertical separation',
    apart(...here,...cell(p,add(j,add(u,more)))));
  return t;
}
export function pinSlots(source){
  const m=fn(source.tree(pinsFile),'layoutPins'),{size,take}=placementGrid(m);
  const t=new Theory('pin-slots','Fallback indexing, unique selection and input-order coverage','QF_NIA');
  const C=t.int('columns'),R=t.int('rows'),N=t.int('anchors');
  const total=t.int('gridSize',lower(size,{columns:num(C),rows:num(R)}).code);
  const x=t.int('column'),y=t.int('row'),i=t.int('index');
  const rowMajor=(c,r)=>add(mul(C,r),c);
  const divmod=and(eq(i,rowMajor(x,y)),between(x,0,sub(C,1)));
  const count=ite(le(N,total),N,total);
  t.assume(le(1,C),le(1,R),le(0,N),le(total,4294967295));
  const range=between(i,0,sub(total,1));
  t.prove('The fallback size is positive and equals the product of dimensions',and(lt(0,total),eq(total,mul(C,R))));
  t.prove('Every array index has a row and column inside the grid under the quotient and remainder identities',
    implies(and(range,divmod),between(y,0,sub(R,1))));
  const a=t.int('otherColumn'),b=t.int('otherRow'),k=t.int('otherIndex');
  const other=and(eq(k,rowMajor(a,b)),between(a,0,sub(C,1)),between(b,0,sub(R,1)));
  t.prove('Different array positions force a difference of at least one row or one column',
    implies(and(divmod,range,other,ne(i,k)),or(lt(x,a),lt(a,x),lt(y,b),lt(b,y))));
  const tail=(pos,length)=>sub(sub(length,1),pos),step=(lo,hi)=>sub(sub(hi,lo),1);
  t.prove('Every index admits the nonnegative prefix and suffix representation in the cell proof',
    implies(and(range,divmod),and(le(0,tail(x,C)),eq(C,add(1,add(x,tail(x,C)))),
      le(0,tail(y,R)),eq(R,add(1,add(y,tail(y,R)))))));
  t.prove('Ordering a pair of distinct indices gives one step plus a nonnegative extra distance',
    implies(lt(a,x),and(le(0,step(a,x)),eq(x,add(a,add(1,step(a,x)))))));
  t.prove('Three columns and two rows or two columns and three rows suffice for all six rooms',
    implies(or(and(le(3,C),le(2,R)),and(le(2,C),le(3,R))),le(6,total)));
  const left=t.int('remaining');
  const invariant=and(between(i,0,count),eq(add(left,i),total));
  t.prove('Before the first assignment every cell is unused',and(between(0,0,count),eq(add(total,0),total)));
  t.prove('Sorting permutes the available cells. Removing the first cannot underflow on any assignment',
    implies(and(invariant,lt(i,count)),and(lt(0,left),le(0,sub(left,1)),eq(add(sub(left,1),add(i,1)),total),le(add(i,1),count))));
  t.prove('A fallback labels exactly the available prefix and labels every input if the grid has enough capacity',
    and(eq(eq(count,N),le(N,total)),le(count,N),le(count,total),implies(lt(total,N),eq(count,total))));
  const incumbent=t.int('alreadyPlaced'),next=add(incumbent,1);
  t.prove('The direct search starts with the empty prefix. Each successful append advances exactly one anchor',
    and(between(0,0,N),implies(and(between(incumbent,0,N),lt(incumbent,N)),and(between(next,1,N),lt(incumbent,next)))));
  source.review('Sorted selection of unused cells',[take],'1bb8fb855ba76e2cfe877956f0d70b8ce10cdf6f668b2a3194a76ab729f9adcb',[v(take,'distance').body,call(take,'grid.sort').arguments[0].body]);
  source.account(t,take,'layoutPins.assign','body',{notes:'slice takes the input prefix and map preserves its order. Sorting must be a permutation and shift removes exactly its first cell. Array size and arithmetic must be representable.'});
  return t;
}

export function pinArithmetic(source){
  const file=source.tree(pinsFile),m=fn(file,'layoutPins');
  const t=new Theory('pin-cost','Nonnegative movement, distance and leader penalties','QF_NRA');
  const n=fn(m,'consider');
  const {env,pinWidth,pinHeight,width,height}=setup(t,m);
  const px=t.real('column'),py=t.real('row'),x=add(px,t.real('targetDX')),y=add(py,t.real('targetDY'));
  const tx=add(px,t.real('offsetX')),ty=add(py,t.real('offsetY')),radius=t.real('clearanceRadius');
  const vars={...env,...reals({x,y,px,py,tx,ty,radius})};
  const fees=all(n,e=>ts.isBinaryExpression(e)&&e.operatorToken.getText()==='+=').map(e=>{
    assert.equal(e.left.getText(),'cost');return e.right;
  });
  assert.equal(fees.length,4);
  const cost=v(n,'cost');
  const base=squareTerms(cost,vars),[covered,stretch,block,cross]=fees.map(e=>squareTerms(e,vars));
  const dx=sub(px,tx),dy=sub(py,ty);
  const prior=t.real('priorCost');
  t.prove('The initial score is the squared displacement. A zero score means both coordinates equal the suggestion',
    and(le(z,base),eq(base,add(sq(dx),sq(dy))),eq(eq(base,z),and(eq(px,tx),eq(py,ty)))));
  t.prove('An obscured anchor never improves cost and excess distance has a nonnegative penalty',
    and(eq(covered,add(sq(width),sq(height))),le(prior,add(prior,covered)),le(prior,add(prior,stretch))));
  t.prove('A blocked leader costs four times as much as a proper crossing and either strictly increases cost',
    and(eq(block,mul('4.0',cross)),lt(prior,add(prior,cross)),lt(prior,add(prior,block))));
  const cut=one(n,e=>ts.isIfStatement(e)&&e.expression.getText().includes('stepX'),'hard label veto');
  const overlap=one(n,e=>ts.isIfStatement(e)&&e.expression.getText().includes('px - p.x')&&e!==cut,'hidden target');
  const cx=t.real('anchorX'),cy=t.real('anchorY');
  const hit=formula(overlap.expression,{...vars,...reals({'p.x':cx,'p.y':cy})},'Bool');
  t.prove('A label covering an anchor inside the padded rectangle incurs the viewport penalty',
    eq(hit,and(lt(abs(sub(px,cx)),add(half(pinWidth),seven)),lt(abs(sub(py,cy)),add(half(pinHeight),seven)))));
  source.record('Placement cost terms',[cost,...fees,overlap.expression],undefined,'translated');
  const {distance,compare}=placementGrid(m);
  assert.equal(distance.parameters[0].name.text,'p');
  const metric=(a,b)=>squareTerms(distance.body,reals({'p.x':a,'p.y':b,'a.x':x,'a.y':y}));
  const A=metric(px,py),B=metric(cx,cy);
  assert.deepEqual(all(compare,ts.isCallExpression).map(c=>c.getText()),['distance(p)','distance(q)']);
  const ordering=formula(compare.body,reals({'distance(p)':A,'distance(q)':B}));
  const measured='Finite grid candidates and exact squared distances. The sort contract places the lowest value first.';
  source.review('Grid distance and ordering',[distance,compare],'cde6cf75f8343f196df52ffccb5b7c6e2f5e6316472e9054a56400ff7ab9d9af',[distance.body,compare.body]);
  source.account(t,distance,'layoutPins.distance','body',{notes:measured});
  source.account(t,compare,'layoutPins.compare','body',{notes:measured});
  t.prove('The fallback ranks points by exact squared Euclidean distance to the current anchor',
    and(eq(A,add(sq(sub(px,x)),sq(sub(py,y)))),le(z,A),eq(lt(ordering,z),lt(A,B)),eq(eq(ordering,z),eq(A,B))));
  const smooth=v(file,'smooth');
  assert.equal(smooth.parameters[1].initializer.getText(),'target');
  const smoothValue=(target,prior)=>formula(smooth.body,reals({target,prior}));
  source.review('Motion filter',[smooth],'bee560e3186814c64a2eac44d0a6c57427af5db69bc0d6f1649c2ac4c7950fa2',[smooth.body]);
  source.account(t,smooth,'smooth','body',{notes:details+' A missing prior displacement defaults to the requested value.'});
  t.prove('Smoothing with no history leaves the offset unchanged. With history it moves one fifth of the difference',
    and(eq(smoothValue(x,x),x),eq(sub(smoothValue(x,y),y),mul('0.2',sub(x,y))),between(smoothValue(x,y),min(x,y),max(x,y))));
  return t;
}
export function pinSide(source){
  const file=source.tree(pinsFile),m=fn(file,'layoutPins');
  const t=new Theory('pin-side','Orientation and obstruction checks for a potential leader','QF_NRA');
  const side=v(file,'side'),blocked=fn(m,'blocked');
  const point=key=>[t.real(key+'X'),t.real(key+'Y')];
  const a=point('a'),b=point('b'),p=point('p');
  const {env,pinWidth:w,pinHeight:h}=setup(t,m);
  const values=(a,b,p)=>reals({'a.x':a[0],'a.y':a[1],'b.x':b[0],'b.y':b[1],'p.x':p[0],'p.y':p[1]});
  const area=(a,b,p)=>formula(side.body,values(a,b,p));
  const cross=area(a,b,p);
  source.review('Segment test',[side,blocked],'fd1afbab320a914acd14df27c8f25f3751be5d75a91174e6de430d2e4796ab4f',[side.body,v(blocked,'dx'),v(blocked,'dy'),last(blocked)]);
  source.account(t,side,'side','body',{notes:details+' Signed doubled triangle area determines orientation.'});
  source.account(t,blocked,'layoutPins.blocked','body',{notes:details+' The routine tests projections on the two box axes and the segment normal with strict comparisons. A zero-length segment is never charged.'});
  t.prove('Side is the oriented determinant and reversing the segment reverses its sign',
    and(eq(cross,sub(mul(sub(b[0],a[0]),sub(p[1],a[1])),mul(sub(b[1],a[1]),sub(p[0],a[0])))),
      eq(area(b,a,p),neg(cross)),eq(area(a,b,a),z),eq(area(a,b,b),z)));
  const lambda=t.real('scale'),shifted=p.map((x,i)=>add(x,mul(lambda,sub(b[i],a[i]))));
  t.prove('Moving the test point along the segment direction preserves the side value',eq(area(a,b,shifted),cross));
  const vars={...env,...values(a,b,p),...reals({'center.x':p[0],'center.y':p[1]})};
  const dx=formula(v(blocked,'dx'),vars),dy=formula(v(blocked,'dy'),vars);
  const check=last(blocked);
  assert.equal(call(check,'side').getText(),'side(a, b, center)');
  const veto=formula(check,{...vars,...reals({dx,dy,'side(a, b, center)':cross})},'Bool');
  const projection=(i,n)=>and(lt(sub(p[i],half(n)),max(a[i],b[i])),lt(min(a[i],b[i]),add(p[i],half(n))));
  const alongNormal=lt(mul(two,abs(cross)),add(mul(w,abs(sub(b[1],a[1]))),mul(h,abs(sub(b[0],a[0])))));
  t.prove('The leader test is exactly strict overlap on the two box axes and on the segment normal',
    eq(veto,and(projection(0,w),projection(1,h),alongNormal)));
  t.prove('The strict comparison leaves a zero-length segment unpenalized',
    implies(and(eq(a[0],b[0]),eq(a[1],b[1])),not(veto)));
  return t;
}

export function pinCapacity(source){
  const css=source.read('src/station/viewer.css');
  assert(css.includes('.orbital-stage { position: relative; flex: 1 1 auto; min-height: 148px;'));
  assert(css.includes('.viewer :is(button, select) { min-height: 44px;'));
  const widths=Array.from(css.matchAll(/\.pins button(?::not\(\.icon\))? \{[^}]*?\bmin-width: (\d+)px;/g),m=>Number(m[1])).sort((a,b)=>a-b);
  assert.deepEqual(widths,[48,60,84,128]);
  const m=fn(source.tree(pinsFile),'layoutPins');
  const t=new Theory('pin-capacity','Integer grid capacity for the four CSS label widths','QF_NIA');
  const W=t.int('width'),H=t.int('height'),A=t.int('anchors'),pin=t.int('labelWidth');
  t.assume(between(W,0,32768),between(H,0,32768),between(A,0,6),or(...widths.map(x=>eq(pin,x))));
  const gap=lower(v(m,'gap'),{}).code;
  const vars={pinWidth:num(pin),pinHeight:num(44),gap:num(gap),width:num(W),height:num(H)};
  const pitch=key=>lower(v(m,key),vars).code;
  const step=pitch('stepX'),rise=pitch('stepY');
  const columns=v(m,'columns'),rows=v(local(m,'columns').parent,'rows');
  const floorDivision=(node,key)=>{
    const n=node.arguments[0];
    assert.equal(node.expression.getText(),'Math.floor');assert.equal(n.operatorToken.getText(),'/');
    assert.equal(n.right.getText(),key);
    const top=lower(n.left,vars).code;
    if(key==='stepY')return op('div',top,rise);
    return widths.reduceRight((result,x)=>ite(eq(pin,x),op('div',top,lower(v(m,key),{...vars,pinWidth:num(x)}).code),result),0);
  };
  const C=t.int('columns',floorDivision(columns,'stepX')),R=t.int('rows',floorDivision(rows,'stepY'));
  const room=and(le(add(pin,14),W),le(58,H));
  t.prove('If the first label fits then the row and column counts are both positive',
    implies(room,and(le(1,C),le(1,R))));
  t.prove('Six visible anchors always fit with space for three columns and two rows',
    implies(and(le(add(7,mul(3,step)),W),le(109,H)),and(le(3,C),le(2,R),le(A,6))));
  t.prove('Two columns and three rows also suffice when the stage is at least 160 pixels tall',
    implies(and(le(add(7,mul(2,step)),W),le(160,H)),and(le(2,C),le(3,R))));
  t.prove('Four exact width thresholds suffice for three columns on the 148-pixel minimum stage',
    implies(and(le(148,H),...widths.map((w,i)=>or(ne(pin,w),le([172,208,280,412][i],W)))),and(le(3,C),le(2,R))));
  t.cover('A narrow stage can hold one label but have fewer than six cells',and(room,eq(C,2),eq(R,2),eq(A,6)));
  return t;
}
export function pins(source){
  const url=path=>new URL('../'+path,import.meta.url);
  const data=capture();
  for(const [path,expected] of Object.entries(data.resources)){
    assert(/^(?:three|@fontsource(?:-variable)?)\/[a-zA-Z0-9_/-]+(?:\.[a-zA-Z0-9]+)+$/.test(path));
    assert.equal(hash(readFileSync(url('node_modules/'+path))),expected,path);
  }
  const {record}=documents(source);
  const file=source.tree('src/station/orbit.ts');
  const metrics=all(file,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='='&&['pinWidth','pinHeight'].includes(n.left.getText()));
  assert.deepEqual(metrics.map(n=>n.getText()),['pinWidth = parseFloat(style.minWidth)','pinHeight = parseFloat(style.minHeight)']);
  assert.equal(v(file,'style').getText(),'getComputedStyle(pins[0]!.button)');
  const invoke=call(file,'layoutPins');
  assert.equal(invoke.getText(),'layoutPins(anchors, width, height, pinWidth, pinHeight)');
  source.record('Browser layout and actual pin dimensions',[...metrics,invoke]);
  const width=inspector(data,record,path=>source.read(path),readFileSync(url('lib/inspector.png')),pinReplay(source));
  return [placePins(source),pinConsider(source),pinGrid(source),pinSlots(source),
    pinArithmetic(source),pinSide(source),pinCapacity(source),width];
}
