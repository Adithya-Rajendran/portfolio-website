// Screen-space outline projection, extremum induction, clipping and acceptance.
import assert from 'node:assert/strict';
import { ts, fn, local, one, call, fragment } from '../lib/source.mjs';
import { Flow, assignment, expression, effectValue, outcome, union } from '../lib/control.mjs';
import { Theory, and, or, eq, op, not, between, implies, ite } from '../lib/logic.mjs';
import { real, lower, predicate, flag } from '../lib/translate.mjs';
import { pickingFile } from './picking.mjs';

const R=a=>typeof a==='number'?a+'.0':a;
const add=(a,b)=>op('+',R(a),R(b)),sub=(a,b)=>op('-',R(a),R(b)),lt=(a,b)=>op('<',R(a),R(b)),le=(a,b)=>op('<=',R(a),R(b));
const ordered=(a,b)=>le(a,b);
function bounds(source,tree){
  const t=new Theory('pick-rectangle','Screen rectangles, near-plane rejection and visibility limits','QF_LIRA');
  const root=fn(tree,'rectOf'),rect=fn(tree,'toRect');
  const x=t.real('pixelX'),y=t.real('pixelY'),z=t.real('cameraZ'),plane=t.real('negativeNear');
  const w=t.real('screenWidth'),h=t.real('screenHeight'),area=t.real('boxArea'),limit=t.real('maxArea');
  const value=key=>lower(local(tree,key).initializer,{});
  const pad=value('PAD'),edge=value('EDGE');
  assert.equal(value('MOST').code,'0.6');
  const before=t.bool('hasPrefix'),empty=t.bool('empty'),laterReject=t.bool('laterRejected');
  const l=t.real('minX'),r=t.real('maxX'),a=t.real('minY'),b=t.real('maxY');
  const pointX=t.real('previousX'),pointY=t.real('previousY');
  t.assume(lt(0,w),lt(0,h),lt(plane,0),ordered(l,r),ordered(a,b),between(pointX,l,r),between(pointY,a,b),
    le(0,limit),implies(empty,not(before)));
  const final=[t.real('finalLeft'),t.real('finalRight'),t.real('finalTop'),t.real('finalBottom')];
  t.assume(ordered(final[0],final[1]),ordered(final[2],final[3]));
  const keys=['x0','x1','y0','y1'];
  const f=new Flow(t,source,root,'projectPick',{
    W:real(w),H:real(h),PAD:pad,EDGE:edge,x0:real(l),x1:real(r),y0:real(a),y1:real(b),
    '_v.z':real(z),'-camera.near':real(plane),x:real(x),y:real(y),
    '(x1 - x0) * (y1 - y0)':real(area),'MOST * W * H':real(limit),
  });
  let pass;
  f.action=(n,pc,row)=>{
    if(ts.isForOfStatement(n)){
      assert.equal(n.initializer.getText(),'const p');assert.equal(n.expression.getText(),'outline(pick)');
      const [visit,zero]=f.condition(pc,not(empty),n,'one arbitrary outline point');
      for(const key of keys)f.set(key,real(ite(before,f.get(key),key[0]==='x'?x:y)),visit);
      const body=f.walk(n.statement,visit);
      const ok=and(visit,le(z,plane));pass=ok;
      const [x0,x1,y0,y1]=keys.map(k=>f.get(k));
      t.prove('A point in front of the near plane ends projection immediately. A point on it proceeds',
        and(eq(body.ret,and(visit,lt(plane,z))),eq(body.next,ok),eq(f.did('project'),ok)));
      t.prove('The first accepted point initializes all extrema to its screen coordinates',
        implies(and(ok,not(before)),and(eq(x0,x),eq(x1,x),eq(y0,y),eq(y1,y))));
      t.prove('Each accepted point extends the bounds to include itself and every previously included point',
        implies(ok,and(between(x,x0,x1),between(y,y0,y1),
          implies(before,and(between(pointX,x0,x1),between(pointY,y0,y1))))));
      t.prove('An extremum can change only to the new coordinate or remain at its previous value',
        implies(and(ok,before),and(or(eq(x0,l),eq(x0,x)),or(eq(x1,r),eq(x1,x)),or(eq(y0,a),eq(y0,y)),or(eq(y1,b),eq(y1,y)))));
      const [stop,continueLoop]=f.condition(body.next,laterReject,n,'remaining points cross the near plane');
      f.emit('null',stop);
      const complete=union(continueLoop,zero);
      for(const [i,key] of keys.entries())f.set(key,real(final[i]),complete);
      row.effect='outline induction';
      return outcome(complete,union(stop,body.ret));
    }
    if(ts.isVariableStatement(n)){
      if(n.declarationList.declarations[0].name.getText()==='x0'){
        assert.equal(n.getText(),'let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;');row.effect='initialize extrema';
      }else{
        assert.equal(n.getText(),'const x = (_v.x + 1) / 2 * W, y = (1 - _v.y) / 2 * H;');row.effect='sample finite projected coordinates';
      }
      return outcome(pc);
    }
    const e=expression(n);
    if(ts.isCallExpression(e)){
      const k=e.getText()==='_v.copy(p).applyMatrix4(camera.matrixWorldInverse)'?'camera':'project';
      if(k==='project')assert.equal(e.getText(),'_v.applyMatrix4(camera.projectionMatrix)');
      f.emit(k,pc);row.effect=k;
    }else{
      const [name,v]=assignment(e);assert(keys.includes(name));f.set(name,f.read(v),pc);row.effect=e.getText();
    }
    return outcome(pc);
  };
  const exclude=root.body.statements.at(-2);
  assert.equal(exclude.expression.right.getText(),'(x1 - x0) * (y1 - y0) > MOST * W * H');
  f.guard=e=>e===exclude.expression?or(empty,f.test(e)):f.test(e);
  f.returned=(e,pc,row)=>{
    if(e.getText()==='null'){f.emit('null',pc);row.effect='reject';}
    else{assert.equal(e.getText(),'toRect(x0, y0, x1 - x0, y1 - y0)');f.emit('rect',pc);row.effect='rectangle';}
  };
  const status=f.run('control','Finite transformed coordinates, positive dimensions and near distance. Induction uses mathematical real extrema over the measured projected points. The final extent is arbitrary and ordered. Products in the 60% comparison are the observed JS values. No GPU, perspective division or binary64 error bound is inferred. An empty outline leaves opposite infinities and fails the minimum-size check.');
  const [x0,x1,y0,y1]=keys.map(k=>f.get(k)),dx=sub(x1,x0),dy=sub(y1,y0),all=and(pass,not(laterReject));
  const accepted=f.did('rect');
  t.prove('A rejected point, empty outline or size rejection returns null and cannot return a rectangle',
    and(status.ret,eq(f.did('null'),not(accepted)),eq(accepted,and(all,le(2,dx),le(2,dy),le(area,limit)))));
  t.prove('Padding expands each extent by six unless constrained by an eight-pixel edge',
    implies(all,and(eq(x0,ite(lt(sub(final[0],6),8),"8.0",sub(final[0],6))),eq(x1,ite(lt(sub(w,8),add(final[1],6)),sub(w,8),add(final[1],6))),
      eq(y0,ite(lt(sub(final[2],6),8),"8.0",sub(final[2],6))),eq(y1,ite(lt(sub(h,8),add(final[3],6)),sub(h,8),add(final[3],6))))));
  assert.equal(rect.body.statements.length,1);assert(ts.isReturnStatement(rect.body.statements[0]));
  const fields=rect.body.statements[0].expression;
  assert.equal(fields.properties.length,8);
  const env={x:real(x0),y:real(y0),width:real(dx),height:real(dy)};
  const get=k=>lower(effectValue(fields,k),env).code;
  source.account(t,rect,'toRect','body',{notes:'Checks all eight returned fields using real arithmetic on the clipped bounds. Floating-point recomposition can round.'});
  t.prove('The rectangle carries its origin, dimensions and recomposed corners in all eight fields',
    and(...Object.entries({x:x0,y:y0,left:x0,top:y0,width:dx,height:dy,right:x1,bottom:y1}).map(([k,v])=>eq(get(k),v))));
  t.prove('Every accepted rectangle lies within the eight-pixel margins and spans at least two pixels in each dimension',
    implies(accepted,and(le(8,get('left')),le(8,get('top')),le(get('right'),sub(w,8)),le(get('bottom'),sub(h,8)),
      le(2,get('width')),le(2,get('height')),le(18,w),le(18,h))));
  t.cover('A two-pixel rectangle can pass both size guards',and(accepted,eq(dx,'2.0'),eq(dy,'2.0'),eq(area,'4.0'),eq(limit,'194.4')));
  return t;
}

function outline(source,tree){
  const root=fn(tree,'outline');
  const t=new Theory('pick-outline','Object outlines and all eight bounding-box corners');
  const [custom,geometry,init,box,corners]=root.body.statements;
  assert.equal(root.body.statements.length,5);
  assert.equal(custom.thenStatement.getText(),'return pick.bounds();');
  assert.equal(geometry.getText(),'const g = pick.mesh.geometry;');
  assert.equal(init.thenStatement.getText(),'g.computeBoundingBox();');
  assert.equal(box.getText(),'const { min, max } = g.boundingBox!;');
  const callback=one(root,ts.isArrowFunction,'corner callback');
  assert.equal(corners.expression.expression.getText(),'Array.from');
  assert.equal(corners.expression.arguments.length,2);assert.equal(corners.expression.arguments[0].getText(),'{ length: 8 }');
  assert.equal(corners.expression.arguments[1],callback);
  assert.equal(call(callback,'new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4').arguments[0].getText(),'pick.mesh.matrixWorld');
  const has=t.bool('customBounds'),cached=t.bool('boxCached');
  const customPath=predicate(custom.expression,{'pick.bounds':flag(has)});
  const prepare=and(not(customPath),predicate(init.expression,{'g.boundingBox':flag(cached)}));
  t.prove('A custom outline bypasses geometry. Only a missing default box is computed',
    and(eq(customPath,has),eq(prepare,and(not(has),not(cached)))));
  class Vector3{
    constructor(x,y,z){Object.assign(this,{x,y,z});}
    applyMatrix4(matrix){assert.equal(matrix,'world');return this;}
  }
  const {outline}=fragment([root],['outline'],{THREE:{Vector3}});
  const codes=Array.from(outline({mesh:{matrixWorld:'world',geometry:{boundingBox:{min:{x:0,y:0,z:0},max:{x:1,y:1,z:1}}}}}),v=>v.x+2*v.y+4*v.z);
  assert.equal(codes.length,8);
  const i=t.int('index'),j=t.int('otherIndex');
  t.assume(between(i,0,7),between(j,0,7));
  const result=key=>codes.reduceRight((rest,v,n)=>ite(eq(key,n),v,rest),'(- 1)');
  t.prove('Every low or high axis combination is produced exactly once before the world transform',
    and(eq(result(i),i),eq(eq(result(i),result(j)),eq(i,j))));
  source.account(t,root,'outline','control',{notes:'Custom bounds are used verbatim. The fallback constructs points from the bounding box and applies the mesh matrix. Geometry operations complete normally.'});
  source.account(t,callback,'boxCorner','finite',{notes:'All eight indices executed on the unit box. The transform records its argument and preserves the corner for the check.'});
  return t;
}

export function pickBounds(source){
  const tree=source.tree(pickingFile);
  return [outline(source,tree),bounds(source,tree)];
}
