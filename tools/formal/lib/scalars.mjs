// Exact-real expression lowering for pose and layout functions, with explicit transcendental inputs.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { lower, real } from './translate.mjs';
import { ite, op } from './logic.mjs';

export const z='0.0',u='1.0';
export const add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),mul=(a,b)=>op('*',a,b),div=(a,b)=>op('/',a,b);
export const le=(a,b)=>op('<=',a,b),lt=(a,b)=>op('<',a,b),max=(a,b)=>ite(lt(a,b),b,a),min=(a,b)=>ite(lt(a,b),a,b);
export const neg=a=>op('-',a),abs=a=>ite(lt(a,z),neg(a),a);
export const decimal=n=>{
  assert(Number.isFinite(n));
  if(n<0)return neg(decimal(-n));
  assert(/^\d+(?:\.\d+)?$/.test(String(n)),'Expected an ordinary decimal');
  return String(n)+(Number.isInteger(n)?'.0':'');
};

export function scalar(node,inputs){
  const env={...inputs};
  function visit(n){
    const key=n.getText();
    if(Object.hasOwn(env,key))return;
    if(ts.isNumericLiteral(n)){
      assert(/^\d+(?:\.\d+)?$/.test(n.text));
      env[key]=real(n.text.includes('.')?n.text:n.text+'.0');
      return;
    }
    ts.forEachChild(n,visit);
    function number(x){
      const v=lower(x,env);
      assert.equal(v.sort,'Real','Expected real argument at '+key);
      return v.code;
    }
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken)env[key]=real(neg(number(n.operand)));
    if(!ts.isCallExpression(n))return;
    const name=n.expression.getText();
    if(name==='THREE.MathUtils.clamp'||name==='MathUtils.clamp'){
      assert.equal(n.arguments.length,3);
      const [x,lo,hi]=n.arguments.map(number);
      env[key]=real(max(lo,min(hi,x)));
    }else if(name==='Math.abs'){
      assert.equal(n.arguments.length,1);
      env[key]=real(abs(number(n.arguments[0])));
    }else if(name==='THREE.MathUtils.lerp'||name==='MathUtils.lerp'){
      assert.equal(n.arguments.length,3);
      const [a,b,t]=n.arguments.map(number);
      env[key]=real(add(mul(sub(u,t),a),mul(t,b)));
    }
  }
  visit(node);
  return lower(node,env);
}
export function formula(node,env,sort='Real'){
  const v=scalar(node,env);
  assert.equal(v.sort,sort,'Type mismatch at '+node.getText());
  return v.code;
}
