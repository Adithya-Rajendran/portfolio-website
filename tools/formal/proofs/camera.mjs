// Screen rays and frame cropping, with finite execution of the room camera inputs.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { fn, local, call, fragment, ts } from '../lib/source.mjs';
import { Theory, and, or, op, eq, implies, between, ite } from '../lib/logic.mjs';
import { real, lower } from '../lib/translate.mjs';
import { roomNames } from './routes.mjs';

export const cameraFile='src/engine/kit/view.ts';
const lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b),z='0.0',u='1.0',m='(- 1.0)';
function component(e,env){
  if(ts.isParenthesizedExpression(e))return component(e.expression,env);
  if(Object.hasOwn(env,e.getText()))return env[e.getText()];
  if(ts.isNumericLiteral(e)&&Number.isInteger(Number(e.text)))return Number(e.text)+'.0';
  if(ts.isPrefixUnaryExpression(e)&&e.operator===ts.SyntaxKind.MinusToken)return op('-',component(e.operand,env));
  assert(ts.isBinaryExpression(e)&&['+','-','*'].includes(e.operatorToken.getText()));
  return op(e.operatorToken.getText(),component(e.left,env),component(e.right,env));
}

export function cameraClaims(source){
  const t=new Theory('camera','Screen-to-ray mapping and aspect-ratio cropping','QF_LIRA');
  const tree=source.tree(cameraFile),aim=fn(tree,'aimRay'),cover=fn(tree,'coverView');
  assert.equal(aim.body.statements.length,2);
  const ray=call(aim,'ray.setFromCamera'),ndc=call(ray,'ndc.set');
  assert.equal(aim.body.statements[0].expression,ray);
  assert.deepEqual([...ray.arguments].map(n=>n.getText()),[ndc.getText(),'camera']);assert.equal(ndc.arguments.length,2);
  assert.equal(aim.body.statements[1].getText(),'return ray;');
  const x=t.real('normalizedX'),y=t.real('normalizedY'),a=t.real('secondX'),b=t.real('secondY');
  const env=(i,j)=>({'x / width':i,'y / height':j});
  const vector=(i,j)=>ndc.arguments.map(arg=>component(arg,env(i,j)));
  const [nx,ny]=vector(x,y),[nextX,nextY]=vector(a,b);
  const inside=and(between(x,z,u),between(y,z,u));
  t.prove('A normalized coordinate pair is inside the viewport exactly when both ray inputs are between −1 and 1 inclusive',
    eq(inside,and(between(nx,m,u),between(ny,m,u))));
  t.prove('Horizontal coordinates are strictly increasing while vertical coordinates invert the screen axis',
    and(eq(lt(x,a),lt(nx,nextX)),eq(lt(y,b),lt(nextY,ny))));
  t.prove('The viewport center maps to the origin and both top-left and bottom-right corners are exact',
    and(...[[z,z,m,u],[u,u,u,m],['0.5','0.5',z,z]].map(([x,y,s,t])=>{
      const [first,second]=vector(x,y);return and(eq(first,s),eq(second,t));
    })));
  t.prove('The affine map has an inverse for every finite normalized coordinate',
    and(eq(op('/',op('+',nx,u),'2.0'),x),eq(op('/',op('-',u,ny),'2.0'),y)));
  source.account(t,aim,'aimRay','body',{notes:'Translates both normalized ray components in real arithmetic after the two observed screen divisions. Nonzero dimensions and normal raycaster behavior are required. No claim about downstream intersections.'});
  assert.equal(cover.body.statements.length,5);
  assert.equal(local(cover,'view').initializer.getText(),'new THREE.PerspectiveCamera().copy(frame, false)');
  assert.equal(local(cover,'ratio').initializer.getText(),'sourceAspect / targetAspect');
  const crop=call(cover,'view.projectionMatrix.premultiply'),scale=call(crop,'new THREE.Matrix4().makeScale');
  assert.equal(crop.arguments.length,1);assert.equal(crop.arguments[0],scale);assert.equal(scale.arguments.length,3);
  assert.equal(cover.body.statements[2].expression,crop);
  assert.equal(cover.body.statements[3].getText(),'view.projectionMatrixInverse.copy(view.projectionMatrix).invert();');
  assert.equal(cover.body.statements[4].getText(),'return view;');
  const ratio=t.real('aspectRatio'),reciprocal=t.real('inverseRatio');
  t.assume(lt(z,ratio),lt(z,reciprocal),implies(lt(ratio,u),le(u,reciprocal)),implies(le(u,ratio),le(reciprocal,u)),
    implies(eq(ratio,u),eq(reciprocal,u)));
  const args=scale.arguments.map(arg=>lower(arg,{ratio:real(ratio),'1 / ratio':real(reciprocal)}).code);
  const [sx,sy,sz]=args;
  t.prove('Cropping never shrinks a projection axis. At least one remains unchanged and depth is preserved',
    and(le(u,sx),le(u,sy),or(eq(sx,u),eq(sy,u)),eq(sz,1)));
  t.prove('A wider source scales horizontally. A narrower source scales vertically',
    and(eq(sx,ite(lt(u,ratio),ratio,u)),eq(sy,ite(lt(ratio,u),reciprocal,u))));
  t.prove('Matching aspect ratios preserve both screen axes',implies(eq(ratio,u),and(eq(sx,u),eq(sy,u))));
  source.account(t,cover,'coverView','control',{notes:'Finite positive aspect ratio and reciprocal with the usual order around one. The scale expression is symbolic. The projection copy, premultiplication and inverse update use the Three.js API contract.'});
  return t;
}

export function cameraApi(source){
  const tree=source.tree(cameraFile);
  return fragment([local(tree,'ndc').parent.parent,local(tree,'tanHalf').parent.parent,fn(tree,'aimRay'),fn(tree,'coverView')],
    ['tanHalf','aimRay','coverView'],{THREE});
}

export function camera(source){
  const t=cameraClaims(source),tree=source.tree(cameraFile),tan=local(tree,'tanHalf');
  assert.equal(tan.initializer.getText(),'(fov: number): number => Math.tan(THREE.MathUtils.degToRad(fov / 2))');
  const api=cameraApi(source);
  const angles=roomNames.map(k=>JSON.parse(source.read('assets-src/'+k+'/scene.json')).fov);
  const measurements=angles.map(api.tanHalf);
  const i=t.int('roomIndex');t.assume(between(i,0,angles.length-1));
  const units=measurements.map(n=>Math.round(n*1e6));assert(units.every(Number.isSafeInteger));
  const sampled=units.reduceRight((r,v,k)=>ite(eq(i,k),v,r),0);
  t.prove('Every configured half-angle tangent stays positive and below one at millionth precision',between(sampled,1,999999));
  source.account(t,tan.initializer,'tanHalf','finite',{notes:'Executes the six scene field-of-view values using the degree conversion x × (π / 180). Values are compared in millionths.'});
  let replay=0;
  for(const w of [1,320,720,1080,1920,8191])for(const h of [1,240,667,1080,2160])for(const x of [0,w/2,w])for(const y of [0,h/2,h]){
    const ray={setFromCamera(pair,camera){assert.equal(camera,1);assert.deepEqual(pair.toArray(),[2*x/w-1,1-2*y/h]);}};
    assert.equal(api.aimRay(ray,1,x,y,w,h),ray);replay++;
  }
  let matrixChecks=0,rays=0,largestError=0;
  const close=(actual,expected)=>{
    const delta=Math.abs(actual-expected);assert(delta<1e-10);largestError=Math.max(largestError,delta);
  };
  for(const angle of angles)for(const aspect of [9/16,1,4/3,16/9,21/9])for(const target of [9/16,1,4/3,16/9,21/9]){
    const frame=new THREE.PerspectiveCamera(angle,aspect,.3,3000);
    frame.position.set(1,2,3);frame.lookAt(3,-2,-7);frame.updateMatrixWorld();
    const before=frame.projectionMatrix.clone(),copy=api.coverView(frame,aspect,target);
    assert(frame.projectionMatrix.equals(before)&&frame!==copy);
    const identity=new THREE.Matrix4().multiplyMatrices(copy.projectionMatrix,copy.projectionMatrixInverse);
    identity.elements.forEach((n,i)=>close(n,i%5?0:1));
    close(copy.projectionMatrix.elements[0]/before.elements[0],Math.max(1,aspect/target));
    close(copy.projectionMatrix.elements[5]/before.elements[5],Math.max(1,target/aspect));
    matrixChecks++;
    for(const x of [0,.25,.5,.75,1])for(const y of [0,.25,.5,.75,1]){
      const {ray}=api.aimRay(new THREE.Raycaster(),copy,x,y,1,1);
      const point=ray.at(3,new THREE.Vector3()).project(copy);
      close(point.x,2*x-1);close(point.y,1-2*y);rays++;
    }
  }
  t.facts={angles,measurements,replay,matrixChecks,rays,largestError,revision:THREE.REVISION};
  return t;
}
