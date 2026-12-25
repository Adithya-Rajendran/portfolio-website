// Symbolic sight-size, prefix extrema and near-plane obligations for room object poses.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ts, all, fn, method, call, one, local, fragment } from '../lib/source.mjs';
import { Theory, op, eq, ne, not, and, or, implies, between, ite } from '../lib/logic.mjs';
import { real, flag, num, lower, predicate } from '../lib/translate.mjs';
import { effectValue } from '../lib/control.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { pickFile } from './sceneData.mjs';

const v=(node,key)=>local(node,key).initializer;
const unwrap=node=>ts.isParenthesizedExpression(node)?unwrap(node.expression):node;
const add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b),div=(a,b)=>op('/',a,b);
const le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b),max=(a,b)=>ite(lt(a,b),b,a),min=(a,b)=>ite(lt(a,b),a,b);
const z='0.0',u='1.0';
const exact='Exact real arithmetic with finite, positive dimensions. Unit camera basis, nonzero horizontal normal and standard Three.js vector operations. Callbacks and opaque geometry constructors return normally. No bound on binary64 rounding.';
const body=(t,s,node,name,notes=exact)=>s.account(t,node,name,'body',{notes});
const object=(tree,name)=>one(fn(tree,name),n=>ts.isObjectLiteralExpression(n)&&n.properties.some(p=>p.name?.getText()==='pose'),'pick literal');
const pose=(tree,name)=>effectValue(object(tree,name),'pose');

export function tabletopClaims(source){
  const t=new Theory('tabletop','Every framed box corner clears the near plane and fits in the chosen reading aperture','QF_NIRA');
  const tree=source.tree(pickFile),root=fn(tree,'tabletop'),step=one(root,ts.isArrowFunction,'corner');
  const page=t.bool('page'),tan=t.real('tanHalfFov'),aspect=t.real('aspect'),near=t.real('near');
  const width=v(root,'halfWidth'),height=v(root,'halfHeight');
  const env={page:flag(page),tan:real(tan),'camera.aspect':real(aspect)};
  const w=t.real('width',lower(width,env).code),h=t.real('height',lower(height,env).code);
  t.assume(lt(z,tan),lt(z,aspect),lt(z,near));
  const posX=t.real('xToWidth'),posY=t.real('yToHeight'),offset=t.real('depthOffset');
  t.assume(le(z,posX),le(z,posY));
  const request=step.body.statements.at(-1).expression,calc=call(step,'Math.max');
  assert.equal(calc.arguments.length,3);
  const [widthTest,heightTest]=calc.arguments.slice(1);
  assert.equal(widthTest.getText(),'Math.abs(offset.dot(right)) / halfWidth');
  assert.equal(heightTest.getText(),'Math.abs(offset.dot(up)) / halfHeight');
  const args={'camera.near':real(near),'offset.dot(direction)':real(offset),[widthTest.getText()]:real(posX),[heightTest.getText()]:real(posY)};
  const distance=t.real('candidate',lower(request,args).code);
  const outer=guarded(t,source,root,'tabletop',{},'target axes aperture distance pose','0da0aa201898632d58f265465d1b4987e7742540665f951ed75f022a863f5552',exact+
    ' Corners are a nonempty array. The maximum is taken over the mapped requirements. Horizontal and vertical ratios are arbitrary nonnegative values.',{holes:[width,height,step]});
  const corner=guarded(t,source,step,'tabletop.corner',{},'offset requirement','d767ad8e119fedd0e221d4ead6bab7c8c74310c39c29e627cd82fe60bdd239cc',exact,{holes:[request]});
  t.prove('All aspect ratios produce a positive aperture using the exact page or model scale',
    and(occurred(outer,'target axes aperture distance pose'),lt(z,w),lt(z,h),
      eq(w,mul(ite(page,'0.81','0.76'),mul(tan,aspect))),eq(h,mul(ite(page,'0.64','0.56'),tan))));
  const available=sub(distance,offset);
  t.prove('Each corner asks for enough depth for both projected axes and eight hundredths beyond the near plane',
    and(occurred(corner,'offset requirement'),le(posX,available),le(posY,available),le(add(near,'0.08'),available),
      or(eq(available,posX),eq(available,posY),eq(available,add(near,'0.08')))));
  const prev=t.real('previousMaximum'),old=t.real('arbitraryEarlierRequirement'),nonempty=t.bool('hasPrefix');
  t.assume(implies(nonempty,le(old,prev)));
  const aggregate=ite(nonempty,max(prev,distance),distance);
  t.prove('The first corner initializes the maximum. Each step retains all earlier bounds and covers the new corner',
    and(implies(not(nonempty),eq(aggregate,distance)),le(distance,aggregate),implies(nonempty,le(old,aggregate)),
      or(eq(aggregate,distance),eq(aggregate,prev))));
  const final=t.real('selectedDistance'),depth=t.real('viewDepth',sub(final,offset));
  t.assume(le(distance,final));
  const x=t.real('absoluteRight',mul(posX,w)),y=t.real('absoluteUp',mul(posY,h));
  t.prove('The final camera depth puts every corner strictly in front of the near plane',
    and(lt(near,depth),le(add(near,'0.08'),depth)));
  t.prove('The projected horizontal coordinate fits the requested fraction of the frame at every positive aspect',
    le(x,mul(depth,w)));
  t.prove('The projected vertical coordinate fits the requested fraction of the frame at every positive aspect',
    le(y,mul(depth,h)));
  t.cover('A narrow portrait frame can be constrained by horizontal extent',and(page,lt(aspect,u),lt(posY,posX),eq(available,posX)));
  t.cover('A model with negligible extent can be constrained by near-plane clearance',and(not(page),eq(available,add(near,'0.08'))));
  return t;
}

export function screenClaims(source){
  const tree=source.tree(pickFile),root=fn(tree,'screenPicks');
  const t=new Theory('screen-picks','Screen geometry, normal direction and exclusive terminal or panel dispatch','QF_NIRA');
  const loop=one(root,ts.isForOfStatement,'screens');
  const skip=t.bool('disabled'),has=t.bool('hasMesh'),terminal=t.bool('isTerminal'),dot=t.real('facingDot');
  const disabled=predicate(loop.expression.condition,{'text.screens.inspect':flag(not(skip))});
  assert.equal(loop.expression.whenTrue.getText(),'[]');
  assert.equal(loop.expression.whenFalse.getText(),'screenMeshes');
  const active=and(has,not(disabled));
  const tri=one(v(root,'tri'),ts.isArrowFunction,'triangle index'),subscript=tri.body.argumentExpression;
  const f=guarded(t,source,root,'screenPicks',{'n.dot(middle.clone().sub(c).setY(0))':real(dot),'terminalPick(rp, o)':flag(terminal)},
    'parts loop vertices centre normal flip axis size panel','6264c4004eed79b115af162fb67e729bd9d49a224cdb1b61f594079d131bf9b0',exact+' Each loop step represents an arbitrary existing screen. Indexed triangles use three valid indices among four corners.',{
      holes:[loop.expression.condition,subscript],
      step(key,self,n,pc){if(key==='loop')return iteration(self,n,pc,active,'arbitrary enabled screen');}
    });
  const panel=f.did('panel'),claimed=and(f.did('size'),terminal);
  t.prove('Each enabled screen gets exactly one pick. A disabled list produces none',
    and(occurred(f,'vertices centre normal axis size',and(has,not(skip))),eq(panel,and(active,not(terminal))),
      eq(or(panel,claimed),active),not(and(panel,claimed))));
  const facing=ite(f.did('flip'),op('-',dot),dot);
  t.prove('A back-facing normal is reversed. Already forward and tangent normals are retained',
    implies(active,and(le(z,facing),eq(f.did('flip'),lt(dot,z)),eq(facing,max(dot,op('-',dot))))));
  const index=t.int('trianglePosition'),indexed=t.bool('indexed'),sourceIndex=t.int('encodedIndex');
  t.assume(between(index,0,2),between(sourceIndex,0,3));
  const mapped=lower(subscript,{i:num(index),ix:flag(indexed),'ix.getX(i)':num(sourceIndex)}).code;
  t.prove('The three triangle positions select valid world-space corners with or without an index buffer',
    and(between(mapped,0,3),eq(mapped,ite(indexed,sourceIndex,index))));
  body(t,source,tri,'screen.triangle','Dense four-corner array. Index buffer values are integers from zero to three.');
  const corners=one(v(root,'v'),ts.isArrowFunction,'vertex'),reduce=one(v(root,'c'),ts.isArrowFunction,'sum');
  const vertexList=v(root,'v').expression.expression;
  assert.equal(vertexList.getText(),'[0, 1, 2, 3]');
  assert.equal(tri.parent.expression.expression.getText(),'[0, 1, 2]');
  assert.equal(corners.body.getText(),'V().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)');
  assert.equal(reduce.body.getText(),'a.add(b)');
  const points=[0,1,2,3].map(i=>t.real('axis'+i));
  const lo=points.reduce(min),hi=points.reduce(max),sum=points.reduce(add);
  const weight=lower(v(root,'c').arguments[0],{}).code,centre=mul(sum,weight);
  t.prove('Every coordinate of the four-point mean lies between the projected screen extrema',
    and(between(centre,lo,hi),eq(mul('4.0',centre),sum)));
  body(t,source,reduce,'screen.sum','The vector sum is checked component by component from four arbitrary projected coordinates.');
  const span=v(root,'span');
  const size=lower(span.body,{'Math.max(...v.map(f))':real(hi),'Math.min(...v.map(f))':real(lo)}).code;
  t.prove('Each projected screen span is nonnegative and covers the displacement between every pair of its corners',
    and(le(z,size),eq(size,sub(hi,lo)),...points.flatMap(x=>points.map(y=>le(sub(x,y),size)))));
  body(t,source,span,'screen.span','An arbitrary projected axis and four finite projected corner coordinates.');
  for(const [node,name] of [[corners,'screen.vertex'],[one(v(root,'w'),ts.isArrowFunction,'width'),'screen.width'],[one(v(root,'h'),ts.isArrowFunction,'height'),'screen.height']]){
    source.account(t,node,name,'shape',{notes:'The world transform or dot product is a reviewed library operation. Its scalar result feeds the mean and span proof.'});
  }
  const panelPose=pose(tree,'screenPick'),pos=effectValue(unwrap(panelPose.body),'pos');
  const halfVertical=t.real('heightOverTwoTan'),halfHorizontal=t.real('widthOverTwoTanAspect'),drone=t.bool('droneRoom');
  t.assume(lt(z,halfVertical),lt(z,halfHorizontal));
  const scale=lower(pos.arguments[1],{'h / 2 / rp.tanV()':real(halfVertical),'w / 2 / (rp.tanV() * camera.aspect)':real(halfHorizontal),'rp.k.info.drone':flag(drone)}).code;
  t.prove('The panel camera clears both half-size projection requirements with the room-specific margin',
    and(lt(halfVertical,scale),lt(halfHorizontal,scale),eq(scale,mul(ite(drone,'1.66','1.12'),max(halfVertical,halfHorizontal)))));
  body(t,source,panelPose,'screen.pose',exact+' The distinct height and width divided by the corresponding positive projection denominators are inputs.');
  const library=pose(tree,'terminalPick'),lerp=v(library,'k'),aspect=t.real('cameraAspect');
  t.assume(lt(z,aspect));
  assert.equal(lerp.expression.getText(),'THREE.MathUtils.clamp');
  const [raw,minimum,maximum]=lerp.arguments.map(a=>lower(a,{'camera.aspect':real(aspect)}).code);
  const k=max(minimum,min(op('to_real',maximum),raw));
  const out=library.body.statements.at(-1).expression;
  const eye=lower(effectValue(out,'pos').arguments[1],{k:real(k)}).code;
  const aim=lower(effectValue(out,'tgt').arguments[1],{k:real(k)}).code;
  const g=guarded(t,source,library,'terminal.pose',{},'scale position','dbe745c4d8c93022d16376338b04ac01489048bd139934eeb68a95e6650c543f',exact,{holes:[lerp]});
  t.prove('The terminal eye and target use complementary interpolation weights inside their segments',
    and(occurred(g,'scale position'),between(eye,'0.5',u),between(aim,z,'0.5'),eq(add(eye,aim),u),
      implies(le(aspect,'0.55'),eq(eye,'0.5')),implies(le('1.1',aspect),eq(eye,u))));
  return t;
}

export function offerClaims(source){
  const tree=source.tree(pickFile),root=fn(tree,'exhibitPick'),among=v(root,'among'),ext=v(among,'ext');
  const t=new Theory('exhibit-frame','Fit of the offered sheet, its min–max scan and the choice between page and whole object','QF_LIRA');
  const reduce=ext.body,step=reduce.arguments[0];
  assert.equal(reduce.expression.getText(),'framed.reduce');
  assert.equal(reduce.arguments[1].getText(),'[Infinity, -Infinity]');
  const x=t.real('value'),earlier=t.real('earlierPoint'),a=t.real('low'),b=t.real('high'),nonempty=t.bool('prefixExists');
  t.assume(between(earlier,a,b));
  const vals={lo:real(a),hi:real(b),'fn(p)':real(x)};
  const [low,high]=step.body.elements.map(el=>lower(el,vals).code);
  const nextLo=ite(nonempty,low,x),nextHi=ite(nonempty,high,x);
  t.prove('After the first finite point the extrema are finite and every extension contains new and old values',
    and(implies(not(nonempty),and(eq(nextLo,x),eq(nextHi,x))),between(x,nextLo,nextHi),
      implies(nonempty,and(between(earlier,nextLo,nextHi),eq(nextLo,min(a,x)),eq(nextHi,max(b,x))))));
  body(t,source,step,'exhibit.extend','Arbitrary finite projection. The ±Infinity identities for the first Math.min and Math.max follow their standard Number semantics.');
  body(t,source,ext,'exhibit.extrema','Dense, nonempty set of corners. The callback returns finite projections.');
  const axes=all(among,n=>ts.isCallExpression(n)&&n.expression.getText()==='ext');
  assert.equal(axes.length,3);
  const keys=['side','depth','height'],expr=['p.dot(side)','p.dot(dh)','p.y'];
  const middle=v(among,'mid');
  const [ax,bx,cx]=[middle.expression.expression.expression.expression.arguments[0],middle.expression.expression.arguments[1],middle.arguments[0]];
  for(const [j,n] of axes.entries()){
    const cb=n.arguments[0];
    assert.equal(cb.body.getText(),expr[j]);
    const prefix=['a','b','y'][j];
    const mid=lower([ax,bx,cx][j],{[prefix+'0']:real(a),[prefix+'1']:real(b)}).code;
    t.prove('The '+keys[j]+' midpoint is centred within its full projected extent',
      and(between(mid,a,b),eq(sub(mid,a),sub(b,mid)),eq(mul('2.0',sub(mid,a)),sub(b,a))));
    source.account(t,cb,'exhibit.'+keys[j],'shape',{notes:'A reviewed projection onto the named axis. Proof of the resulting limits uses arbitrary finite dot products.'});
  }
  const ret=among.body.statements.at(-1).expression,span=effectValue(ret,'span'),sheet=effectValue(ret,'sheet');
  assert.equal(span.expression.getText(),'THREE.MathUtils.clamp');
  const [raw,lowerBound,upperBound]=span.arguments.map(el=>lower(el,{a0:real(a),a1:real(b)}).code);
  const capped=max(lowerBound,min(raw,upperBound));
  const depth0=t.real('depth0'),depth1=t.real('depth1');
  t.assume(le(depth0,depth1));
  const [w,h]=effectValue(sheet,'size').elements.map(n=>lower(n,{a0:real(a),a1:real(b),b0:real(depth0),b1:real(depth1)}).code);
  const f=guarded(t,source,among,'exhibit.among',{},'axes bounds source','2c7ead890382949b1f9c95048542179be0069ea2504691903f1826a5b36a92f3',exact+' A nonempty set of frame corners is required.',{holes:[ext,span,ax,bx,cx]});
  t.prove('The offer width and depth are the projected extents. The reader span lies between 0.6 and 1.2',
    and(occurred(f,'axes bounds source'),eq(w,sub(b,a)),eq(h,sub(depth1,depth0)),le(z,w),le(z,h),
      between(capped,'0.6','1.2'),eq(capped,min('1.2',max('0.6',mul('1.25',w))))));
  const foot=effectValue(ret,'foot');
  assert.equal(foot.body.getText(),'mid');
  body(t,source,foot,'exhibit.centre','Returns the captured vector of the three checked projected midpoints.');
  const size=t.int('bodyCount'),first=t.int('firstReadable'),offered=t.bool('isOffered');
  t.assume(between(size,0,4294967295),le('(- 1)',first),lt(first,size));
  const page=v(root,'page'),candidate=page.whenTrue,match=candidate.arguments[0];
  assert.equal(candidate.expression.getText(),'bodies.findIndex');
  assert.equal(match.body.getText(),'b.reads');
  const index=lower(page,{'bodies.length':num(size),[candidate.getText()]:num(first),'-1':num('(- 1)')}).code;
  const selected=predicate(v(root,'framed').condition,{page:num(index)});
  assert.equal(v(root,'framed').whenTrue.getText(),'boxes[page]');
  assert.equal(v(root,'framed').whenFalse.getText(),'corners');
  const bounds=v(root,'bounds').whenTrue;
  const use=predicate(bounds.body.condition,{'rp.k.reader?.offeredBy()':flag(offered),pick:flag(true)});
  assert.equal(bounds.body.whenTrue.getText(),'framed');
  assert.equal(bounds.body.whenFalse.getText(),'corners');
  const allPoints=mul(8,size),tighter=and(use,selected);
  t.prove('Only multiple bodies with a readable page select an indexed box. That index lies within the array',
    and(eq(selected,and(lt(1,size),le(0,first))),implies(selected,and(eq(index,first),le(0,index),lt(index,size)))));
  t.prove('A smaller eight-corner outline is used only while the same pick offers that page',
    and(eq(tighter,and(offered,lt(1,size),le(0,first))),implies(tighter,lt(8,allPoints)),
      implies(lt(0,size),le(8,ite(tighter,8,allPoints)))));
  body(t,source,match,'exhibit.readable','The findIndex predicate reads a normalized Boolean flag.');
  body(t,source,bounds,'exhibit.bounds','Returns either the framed page or all corners. The caller uses a separate ball for empty bodies.');
  return t;
}

export function cornerClaims(source){
  const tree=source.tree(pickFile),root=fn(tree,'exhibitPick');
  const t=new Theory('exhibit-corners','Coordinate convention, box corner enumeration and centred outlines','QF_NIRA');
  const mapped=one(v(root,'bodies'),ts.isArrowFunction,'body mapping'),item=unwrap(mapped.body);
  const w=t.real('width'),d=t.real('depth'),h=t.real('height');
  t.assume(lt(z,w),lt(z,d),lt(z,h));
  const dims=[w,d,h],input=Object.fromEntries(dims.map((x,k)=>['b.size['+k+']',real(x)]));
  const actual=effectValue(item,'size').elements.map(n=>lower(n,input).code);
  assert.equal(actual.length,3);
  const marks=t.bool('readable');
  const enabled=predicate(effectValue(item,'reads'),{'b.reads':flag(marks)});
  t.prove('The source width, height and depth map to the expected positive scene axes and the reading flag is preserved',
    and(eq(actual[0],w),eq(actual[1],h),eq(actual[2],d),eq(enabled,marks)));
  body(t,source,mapped,'exhibit.body','Positive component sizes. Quaternion rotation is a standard Three.js operation. Axis order and the reading flag are checked.');
  const callbacks=all(v(root,'boxes'),ts.isArrowFunction);
  assert.equal(callbacks.length,4);
  const [box,sx,sy,sz]=callbacks,always=[];
  const points=[];
  function generate(n,axis,env){
    if(axis===3){
      const point=call(n,'V'),scale=n.expression.expression.expression.expression;
      assert.equal(scale.expression.name.text,'multiplyScalar');
      assert.equal(scale.expression.expression,point);
      const factor=lower(scale.arguments[0],{}).code;
      assert.equal(n.expression.name.text,'add');
      assert.equal(n.expression.expression.expression.name.text,'applyQuaternion');
      points.push(point.arguments.map(a=>mul(lower(a,env).code,factor)));
      return;
    }
    assert.equal(n.expression.name.text,axis===2?'map':'flatMap');
    const cb=n.arguments[0];
    assert.equal(cb,callbacks[axis+1]);
    const key=cb.parameters[0].name.text;
    const values=n.expression.expression.elements.map(x=>lower(x,{'-1':num('(- 1)')}).code);
    assert.equal(values.length,2);
    always.push(eq(values[0],'(- 1)'),eq(values[1],1));
    for(const x of values)generate(cb.body,axis+1,{...env,[key]:num(x)});
  }
  generate(box.body,0,Object.fromEntries(actual.map((x,k)=>['b.size['+k+']',real(x)])));
  assert.equal(points.length,8);
  const dims3=[w,h,d];
  t.prove('All eight sign combinations land at the corresponding half extents before rigid transformation',
    and(...always,...points.flatMap((p,i)=>p.map((coord,k)=>eq(mul('2.0',coord),(i&(4>>k))?dims3[k]:op('-',dims3[k]))))));
  t.prove('Every pair of different corners is distinct for positive dimensions',
    and(...points.flatMap((a,i)=>points.slice(i+1).map(b=>or(...a.map((x,j)=>ne(x,b[j])))))));
  t.prove('Each corner has a symmetric partner and the local bounding box is centred at its origin',
    and(...points.slice(0,4).flatMap((a,i)=>a.map((x,j)=>eq(add(x,points[7-i][j]),z)))));
  for(const [j,cb] of [box,sx,sy,sz].entries())body(t,source,cb,['exhibit.corners','corner.x','corner.y','corner.z'][j],
    'All sign combinations are expanded from the literal map and flatMap arrays. The local coordinates are exact. Subsequent quaternion rotation and translation are treated as rigid transforms.');
  const ball=method(tree,'ball'),bounds=ball.body.statements.at(-1).expression,ring=local(tree,'RING');
  const flat=t.bool('isFlat'),r=t.real('radius'),y=t.real('centreHeight');
  t.assume(lt(z,r));
  const outline=one(bounds.body,ts.isArrowFunction,'ring projection'),flatPoints=one(bounds.body,n=>ts.isArrayLiteralExpression(n)&&ts.isSpreadElement(n.elements[0]),'flat outline');
  const high=flatPoints.elements[1].arguments[0];
  const k=guarded(t,source,bounds,'ball.outline',{flat:flag(flat)},'position flat x y square',
    'edc380373eff737c39b8eeda98923e9aa1e7f6ea1fe6744322d23940986c1349',exact,{holes:[high,outline]});
  assert.equal(flatPoints.elements[0].expression.expression.getText(),'RING.map');
  const height=lower(high,{'c.y':real(y),r:real(r)}).code;
  const square=bounds.body.statements.at(-1).expression;
  const corners=square.elements.map(n=>{
    const first=n.expression.expression,dir=call=>call.expression.name.text==='add'?1:call.expression.name.text==='sub'?-1:assert.fail();
    assert.equal(first.arguments[0].getText(),'_x');assert.equal(n.arguments[0].getText(),'_y');
    return [dir(first),dir(n)];
  });
  assert.equal(new Set(corners.map(p=>p.join(','))).size,4);
  const ringCount=Number(effectValue(ring.initializer.arguments[0],'length').text);
  t.prove('A flat outline has twelve ring samples and one raised point. The camera-aligned square has four corners',
    and(occurred(k,'flat',flat),occurred(k,'x y square',not(flat)),eq(ite(k.did('flat'),ringCount+1,corners.length),ite(flat,13,4)),
      eq(mul('4.0',sub(height,y)),r),lt(y,height)));
  assert.equal(outline.body.getText(),'c.clone().addScaledVector(u, r)');
  body(t,source,outline,'ring.offset','Adds one radius times the sampled unit direction. A fresh vector is used for each point.');
  source.account(t,ball,'RoomPicks.ball','shape',{notes:'This factory captures camera, mesh, radius and outline mode. The returned function has a separate symbolic proof.'});
  const v3=local(source.tree('src/engine/kit/index.ts'),'V');
  const {RING}=fragment([v3.parent.parent,ring.parent.parent],['RING'],{THREE});
  const units=1e6;
  const values=Array.from(RING,v=>v.toArray().map(x=>Math.round(x*units)));
  const sampled=t.int('ringIndex'),other=t.int('otherRingIndex');
  t.assume(between(sampled,0,ringCount-1),between(other,0,ringCount-1));
  const integer=n=>n<0?'(- '+(-n)+')':String(n);
  const select=(i,fn)=>values.reduceRight((old,value,k)=>ite(eq(i,k),integer(fn(value,k)),old),0);
  const squared=select(sampled,([x,,z])=>x*x+z*z);
  const axis=(i,j,offset=0)=>select(i,(_,k)=>values[(k+offset)%ringCount][j]);
  t.prove('At millionth precision all clock directions are horizontal, near unit length and have opposite partners',
    and(between(squared,999998000000,1000002000000),eq(axis(sampled,1),0),
      ...[0,2].map(j=>eq(add(axis(sampled,j),axis(sampled,j,6)),0))));
  t.prove('Distinct ring positions retain distinct directions at millionth precision',
    implies(ne(sampled,other),or(...[0,2].map(j=>ne(axis(sampled,j),axis(other,j))))));
  source.account(t,ring.initializer.arguments[1],'RING.sample','finite',{notes:'Every one of the twelve actual trigonometric evaluations is checked at millionth precision.'});
  t.facts={values};
  return t;
}

export function poseClaims(source){
  const tree=source.tree(pickFile),t=new Theory('display-fit','Projection, contact, telescope and exhibit framing constraints','QF_NIRA');
  const station=t.bool('station'),aspect=t.real('aspect'),dist=t.real('minimumRange'),sight=t.real('originalDistance'),fit=t.real('spanOverTanAspect');
  t.assume(lt(z,aspect),lt(z,dist),lt(z,sight),lt(z,fit));
  const root=pose(tree,'holoPick'),narrow=v(root,'narrow'),span=v(root,'span'),far=v(root,'far'),range=v(root,'range');
  const along=v(root,'pos').arguments[1];
  const env={station:flag(station),'camera.aspect':real(aspect),'CAM.distanceTo(c)':real(sight),dist:real(dist)};
  const small=predicate(narrow,env);
  env.narrow=flag(small);
  const width=lower(span,env).code,limit=lower(far,env).code;
  const amount=lower(range,{...env,'span / (rp.tanV() * camera.aspect)':real(fit)}).code;
  const d=lower(along,{far:real(limit),range:real(amount)}).code;
  const g=guarded(t,source,root,'hologram.pose',{},'target lift delta bias narrow span far range eye adjust output',
    'efd172ba42e42e553c7d9a1a7a8cf1925461a79c45079f83f35141a719f37ff2',exact+' Bounds apply to the scalar distance before the optional station frameCamera callback. The span divided by tan and aspect is an arbitrary positive ratio.',{
      holes:[narrow,span,far,range,along]});
  const portrait=lt(aspect,'0.89');
  t.prove('The projection span follows both the narrow threshold and whether this is a station',
    and(occurred(g,'target lift delta bias narrow span far range eye adjust output'),eq(small,portrait),
      eq(width,ite(station,ite(portrait,'1.26','2.55'),ite(portrait,'2.2','3.36')))));
  const minimum=mul(ite(and(portrait,station),'0.86',u),dist);
  t.prove('The projection range covers the field-of-view requirement and the adjusted minimum distance',
    and(le(minimum,amount),le(fit,amount),eq(amount,max(minimum,fit))));
  t.prove('The proposed projection eye stays above zero range and within 95 percent of the original distance',
    and(lt(z,d),le(d,mul('0.95',sight)),lt(d,sight),eq(d,min(amount,mul('0.95',sight)))));
  const contact=pose(tree,'contactPick'),needed=v(contact,'d'),beside=t.bool('beside');
  const x=t.real('widthOverTwoTanAspect'),y=t.real('heightOverTan');
  t.assume(lt(z,x),lt(z,y));
  assert.equal(needed.expression.getText(),'Math.max');
  const [vertical,horizontal]=needed.arguments;
  assert.equal(vertical.left.left.getText(),'h');
  assert.equal(vertical.right.getText(),'rp.tanV()');
  assert.equal(horizontal.left.left.getText(),'w / 2');
  assert.equal(horizontal.right.getText(),'(rp.tanV() * camera.aspect)');
  for(const n of [vertical,horizontal]){
    assert.equal(n.operatorToken.getText(),'/');
    assert.equal(n.left.operatorToken.getText(),'*');
  }
  const sy=lower(vertical.left.right,{beside:flag(beside)}).code,sx=lower(horizontal.left.right,{beside:flag(beside)}).code;
  const separation=max(mul(y,sy),mul(x,sx));
  const f=guarded(t,source,contact,'contact.pose',{},'measure vectors distance result',
    'fd38b5e64e8f562bfe13b592a41123e0b6995f97cf2aeea9af5df8eec768c985',exact+' Positive width divided by twice the horizontal tangent and height divided by the vertical tangent are arbitrary reals.',{holes:[needed]});
  t.prove('The contact camera covers its complete panel with the corresponding side-by-side or standalone margins',
    and(occurred(f,'measure vectors distance result'),lt(x,separation),lt(mul(y,'0.5'),separation),
      eq(separation,max(mul(y,ite(beside,'0.89','0.78')),mul(x,ite(beside,'1.28','1.08'))))));
  const lens=pose(tree,'telescopePick');
  const amountBack=effectValue(unwrap(lens.body),'pos').arguments[1];
  assert(ts.isPrefixUnaryExpression(amountBack)&&amountBack.operator===ts.SyntaxKind.MinusToken);
  const back=op('-',lower(amountBack.operand,{}).code),axis=t.real('axisComponent'),centre=t.real('head');
  t.assume(between(axis,'(- 1.0)',u));
  const delta=sub(add(centre,mul(axis,back)),centre);
  t.prove('The telescope eye is offset backwards along the aim axis by 1.153 in scene coordinates',
    and(eq(delta,mul(axis,'(- 1.153)')),between(delta,'(- 1.153)','1.153')));
  body(t,source,lens,'telescope.pose',exact+' Each component of the normalized aim axis lies in the unit interval around zero.');
  const exhibit=pose(tree,'exhibitPick'),hull=t.bool('hasHull'),inspected=t.bool('inspection');
  const cond=exhibit.body;
  assert.equal(cond.whenTrue.getText(),'tabletop(rp, d, framed, page >= 0)');
  assert.equal(cond.whenFalse.operatorToken.getText(),'??');
  assert.equal(cond.whenFalse.left.getText(),'inspection?.pose()');
  const raw=effectValue(unwrap(cond.whenFalse.right),'pos').arguments[1];
  const projected=t.real('radiusOverNarrowerTan');
  t.assume(lt(z,projected));
  const length=lower(raw,{'f.r / Math.min(rp.tanV(), rp.tanV() * camera.aspect)':real(projected)}).code;
  const choice=ite(predicate(cond.condition,{hull:flag(hull)}),1,ite(inspected,2,3));
  t.prove('The table has priority over inspection. A free-standing fallback covers the narrower projection by 25 percent',
    and(eq(eq(choice,1),hull),eq(eq(choice,2),and(not(hull),inspected)),
      implies(eq(choice,3),and(lt(projected,length),eq(mul('4.0',length),mul('5.0',projected))))));
  body(t,source,exhibit,'exhibit.pose',exact+' Inspection returns a pose if present. Radius over the lesser tangent is an arbitrary positive real.');
  return t;
}

export function offsetClaims(source){
  const tree=source.tree(pickFile),t=new Theory('pick-sources','Offered object positions and exact source forwarding','QF_LIRA');
  const origin=t.real('height'),r=t.real('radius'),panel=t.real('panelHeight');
  t.assume(lt(z,r),lt(z,panel));
  const base=v(fn(tree,'exhibitPick'),'lift');
  assert.equal(base.expression.getText(),'THREE.MathUtils.clamp');
  const env={'c.y':real(origin),'at.y':real(origin),'f.r':real(r),h:real(panel)};
  const [raw,lo,hi]=base.arguments.map(el=>lower(el,env).code);
  const lift=max(lo,min(hi,raw));
  env.lift=real(lift);
  for(const [j,kind] of ['screenPick','holoPick','exhibitPick'].entries()){
    const root=fn(tree,kind),literal=one(v(root,'src'),n=>ts.isObjectLiteralExpression(n)&&n.properties.some(p=>p.name?.getText()==='foot'),'offer');
    const foot=effectValue(literal,'foot'),reach=foot.body.expression.expression;
    assert.equal(foot.body.expression.name.text,'setY');
    assert.equal(reach.expression.name.text,'addScaledVector');
    const amount=lower(reach.arguments[1],env).code,level=lower(foot.body.arguments[0],env).code;
    const expected=[sub(origin,div(panel,'2.0')),sub(origin,'0.25'),max('0.75',min('1.25',sub(origin,mul(r,'0.45'))))][j];
    t.prove(kind+' sets its source foot to the intended level with a positive forward offset',
      and(eq(level,expected),lt(z,amount),eq(amount,['0.3','0.6',mul(r,'0.75')][j])));
    body(t,source,foot,kind+'.foot',exact+' Height and forward coefficient are checked before projection.');
    const delayed=call(root,'rp.offers').arguments[1],input=t.int(kind+'Source');
    t.assume(lt(0,input));
    const result=lower(delayed.body,{src:num(input),null:num(0)}).code;
    t.prove(kind+' keeps the captured source and its identity intact when the offer is used',and(eq(result,input),lt(0,result)));
    body(t,source,delayed,kind+'.source','Returns the exact captured source. The offer exists only on the source-present path.');
  }
  t.prove('A freestanding exhibit clamps the reading foot to the allowed range for any radius',between(lift,'0.75','1.25'));
  const upright=v(tree,'upright'),to=method(tree,'toCam'),tan=method(tree,'tanV');
  source.review('Camera projection, upright orientation and horizontal direction adapters',[upright,to,tan],'b5114a5120abcc0b629d01860e6853f18eba332a71383b0bfd406aa70577864d');
  for(const [node,name] of [[upright,'upright'],[to,'RoomPicks.toCam'],[tan,'RoomPicks.tanV']])source.account(t,node,name,'shape',
    {notes:'The library operation or forwarding expression is pinned and exercised on CPU. Its result is an input to the scalar proofs.'});
  return t;
}

export function pickGeometry(source){
  return [tabletopClaims(source),screenClaims(source),offerClaims(source),cornerClaims(source),poseClaims(source),offsetClaims(source)];
}
