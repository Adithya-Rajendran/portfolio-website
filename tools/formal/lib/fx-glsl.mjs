// GLSL statements of executed shader strings, translated to SMT reals component by component with exact constant folding.
import assert from 'node:assert/strict';
import { ts, parse } from './source.mjs';
import { and, or, not, eq, ite, implies, between, op } from './logic.mjs';

const gcd=(a,b)=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b)[a,b]=[b,a%b];return a;};
function rat(n,d=1n){
  assert(d!==0n,'Division by zero in a folded GLSL constant');
  if(d<0n){n=-n;d=-d;}
  const g=gcd(n,d)||1n;
  return {n:n/g,d:d/g};
}
const ratAdd=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d),ratMul=(a,b)=>rat(a.n*b.n,a.d*b.d);
const ratNeg=a=>rat(-a.n,a.d),ratDiv=(a,b)=>rat(a.n*b.d,a.d*b.n);
const ratLess=(a,b)=>a.n*b.d<b.n*a.d;
const ratFloor=a=>{const q=a.n/a.d;return rat(a.n<0n&&q*a.d!==a.n?q-1n:q);};
export function decimalRat(text){
  const m=/^(\d+)(?:\.(\d*))?$/.exec(text);
  assert(m,'Unsupported GLSL number '+text);
  const frac=m[2]??'';
  return rat(BigInt(m[1]+frac),10n**BigInt(frac.length));
}
export function literal(r){
  if(r.n<0n)return op('-',literal(ratNeg(r)));
  if(r.d===1n)return r.n+'.0';
  let d=r.d,twos=0,fives=0;
  while(d%2n===0n){d/=2n;twos++;}
  while(d%5n===0n){d/=5n;fives++;}
  if(d!==1n)return op('/',r.n+'.0',r.d+'.0');
  const digits=Math.max(twos,fives),scaled=r.n*10n**BigInt(digits)/r.d,s=scaled.toString().padStart(digits+1,'0');
  return s.slice(0,-digits)+'.'+s.slice(-digits);
}

const scalarOf=(code,k)=>({kind:'float',code,k});
export const constant=r=>scalarOf(literal(r),r);
export const symbol=code=>scalarOf(code,undefined);
export const vector=(...xs)=>({kind:'vec',items:xs});
export const truth=code=>({kind:'bool',code});
const isConst=x=>x.kind==='float'&&x.k!==undefined;

const plus=(a,b)=>isConst(a)&&isConst(b)?constant(ratAdd(a.k,b.k)):symbol(op('+',a.code,b.code));
const minus=(a,b)=>isConst(a)&&isConst(b)?constant(ratAdd(a.k,ratNeg(b.k))):symbol(op('-',a.code,b.code));
const times=(a,b)=>isConst(a)&&isConst(b)?constant(ratMul(a.k,b.k)):symbol(op('*',a.code,b.code));
const over=(a,b)=>isConst(a)&&isConst(b)?constant(ratDiv(a.k,b.k)):symbol(op('/',a.code,b.code));
const negate=a=>isConst(a)?constant(ratNeg(a.k)):symbol(op('-',a.code));
const less=(a,b,strict=true)=>isConst(a)&&isConst(b)?truth(String(strict?ratLess(a.k,b.k):!ratLess(b.k,a.k))):truth(op(strict?'<':'<=',a.code,b.code));
const pick=(c,a,b)=>c.code==='true'?a:c.code==='false'?b:symbol(ite(c.code,a.code,b.code));
const smaller=(a,b)=>pick(less(b,a),b,a),larger=(a,b)=>pick(less(a,b),b,a);
const one=constant(rat(1n)),zero=constant(rat(0n));

function lift(f,...args){
  const vecs=args.filter(a=>a.kind==='vec');
  assert(args.every(a=>a.kind!=='bool'),'Unexpected Boolean operand');
  if(!vecs.length)return f(...args);
  const n=vecs[0].items.length;
  assert(vecs.every(v=>v.items.length===n),'Mismatched vector sizes');
  return vector(...Array.from({length:n},(_,i)=>f(...args.map(a=>a.kind==='vec'?a.items[i]:a))));
}
const swizzle={x:0,y:1,z:2,w:3,r:0,g:1,b:2,a:3};

export class Glsl {
  count=0;
  constructor(t,prefix,smoothContract){
    this.t=t;
    this.prefix=prefix;
    this.smoothContract=smoothContract;
  }
  fresh(stem){return this.prefix+stem+(++this.count);}
  floor(x){
    if(isConst(x))return constant(ratFloor(x.k));
    const k=this.t.int(this.fresh('Floor')),K=op('to_real',k);
    this.t.assume(op('<=',K,x.code),op('<',x.code,op('+',K,'1.0')));
    return symbol(K);
  }
  smooth(e0,e1,x){
    const c=this.t.real(this.fresh('SmoothRatio'),smaller(larger(over(minus(x,e0),minus(e1,e0)),zero),one).code);
    const s=this.t.real(this.fresh('Smooth'));
    this.t.assume(...this.smoothContract(s,c));
    return symbol(s);
  }
  power(x,y){
    assert(isConst(y)&&!ratLess(y.k,rat(1n)),'Only constant exponents of at least one are modelled');
    const p=this.t.real(this.fresh('Pow')),above=ratLess(rat(1n),y.k);
    this.t.assume(implies(between(x.code,'0.0','1.0'),and(op('<=','0.0',p),op('<=',p,x.code),implies(eq(x.code,'0.0'),eq(p,'0.0')),
      implies(eq(x.code,'1.0'),eq(p,'1.0')),implies(op('<','0.0',x.code),op('<','0.0',p)),
      ...(above?[implies(and(op('<','0.0',x.code),op('<',x.code,'1.0')),op('<',p,x.code))]:[]))));
    return symbol(p);
  }
  call(name,args){
    const ev=args;
    switch(name){
      case 'vec2':case 'vec3':case 'vec4':{
        const n=Number(name.slice(3));
        const flat=ev.flatMap(a=>a.kind==='vec'?a.items:[a]);
        if(flat.length===1)return vector(...Array(n).fill(flat[0]));
        assert.equal(flat.length,n,'Unexpected '+name+' arity');
        return vector(...flat);
      }
      case 'float':assert.equal(ev.length,1);return ev[0];
      case 'mix':{const [x,y,a]=ev;return lift((p,q,r)=>plus(times(p,minus(one,r)),times(q,r)),x,y,a);}
      case 'clamp':{const [x,lo,hi]=ev;return lift((p,l,h)=>smaller(larger(p,l),h),x,lo,hi);}
      case 'min':return lift(smaller,...ev);
      case 'max':return lift(larger,...ev);
      case 'abs':return lift(p=>pick(less(p,zero),negate(p),p),ev[0]);
      case 'floor':return lift(p=>this.floor(p),ev[0]);
      case 'fract':return lift(p=>minus(p,this.floor(p)),ev[0]);
      case 'mod':return lift((p,q)=>minus(p,times(q,this.floor(over(p,q)))),ev[0],ev[1]);
      case 'step':return lift((e,p)=>pick(less(p,e),zero,one),ev[0],ev[1]);
      case 'smoothstep':return lift((a,b,p)=>this.smooth(a,b,p),...ev);
      case 'pow':return lift((p,q)=>this.power(p,q),ev[0],ev[1]);
      default:throw new Error('Unmodelled GLSL call '+name);
    }
  }
  value(node,env){
    const text=node.getText();
    if(Object.hasOwn(env,text))return env[text];
    if(ts.isParenthesizedExpression(node))return this.value(node.expression,env);
    if(ts.isNumericLiteral(node))return constant(decimalRat(node.text));
    if(ts.isPrefixUnaryExpression(node)){
      if(node.operator===ts.SyntaxKind.MinusToken)return lift(negate,this.value(node.operand,env));
      if(node.operator===ts.SyntaxKind.ExclamationToken)return truth(not(this.test(node.operand,env)));
    }
    if(ts.isPropertyAccessExpression(node)){
      const base=this.value(node.expression,env),field=node.name.text;
      assert.equal(base.kind,'vec','Swizzle of a scalar '+text);
      const items=[...field].map(c=>{assert(Object.hasOwn(swizzle,c),'Unknown swizzle '+text);return base.items[swizzle[c]];});
      return items.length===1?items[0]:vector(...items);
    }
    if(ts.isConditionalExpression(node)){
      const c=truth(this.test(node.condition,env)),a=this.value(node.whenTrue,env),b=this.value(node.whenFalse,env);
      if(a.kind==='bool'||b.kind==='bool')return truth(ite(c.code,this.test(node.whenTrue,env),this.test(node.whenFalse,env)));
      return lift((p,q)=>pick(c,p,q),a,b);
    }
    if(ts.isBinaryExpression(node)){
      const K=ts.SyntaxKind,kind=node.operatorToken.kind;
      if(kind===K.AmpersandAmpersandToken||kind===K.BarBarToken)return truth(this.test(node,env));
      const a=this.value(node.left,env),b=this.value(node.right,env);
      if(kind===K.PlusToken)return lift(plus,a,b);
      if(kind===K.MinusToken)return lift(minus,a,b);
      if(kind===K.AsteriskToken)return lift(times,a,b);
      if(kind===K.SlashToken)return lift(over,a,b);
      assert(a.kind==='float'&&b.kind==='float','Only scalar comparisons are modelled: '+text);
      if(kind===K.LessThanToken)return less(a,b);
      if(kind===K.LessThanEqualsToken)return less(a,b,false);
      if(kind===K.GreaterThanToken)return less(b,a);
      if(kind===K.GreaterThanEqualsToken)return less(b,a,false);
      if(kind===K.EqualsEqualsToken)return truth(eq(a.code,b.code));
      if(kind===K.ExclamationEqualsToken)return truth(not(eq(a.code,b.code)));
    }
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression))return this.call(node.expression.text,node.arguments.map(a=>this.value(a,env)));
    throw new Error('Unmodelled GLSL expression '+text);
  }
  test(node,env){
    if(ts.isParenthesizedExpression(node))return this.test(node.expression,env);
    if(ts.isBinaryExpression(node)){
      const kind=node.operatorToken.kind;
      if(kind===ts.SyntaxKind.AmpersandAmpersandToken)return and(this.test(node.left,env),this.test(node.right,env));
      if(kind===ts.SyntaxKind.BarBarToken)return or(this.test(node.left,env),this.test(node.right,env));
    }
    const v=this.value(node,env);
    assert.equal(v.kind,'bool','Expected a GLSL condition '+node.getText());
    return v.code;
  }
}

const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function statement(shader,name){
  const typed=new RegExp('(?:^|[;{}])\\s*(?:float|vec2|vec3|vec4|bool) ([^;{}]*?\\b'+escape(name)+' = [^;{}]*);','g');
  const plain=new RegExp('(?:^|[;{}])\\s*'+escape(name)+' (=|\\+=|-=|\\*=) ([^;{}]*);','g');
  const declared=[...shader.matchAll(typed)],assigned=[...shader.matchAll(plain)];
  assert.equal(declared.length+assigned.length,1,'Expected one statement for '+name);
  const key='shader-'+name.replace(/[^A-Za-z0-9]/g,'_')+'.ts';
  if(declared.length){
    const list=parse(key,'const '+declared[0][1]+';').statements[0].declarationList.declarations;
    const found=list.filter(d=>d.name.getText()===name);
    assert.equal(found.length,1);
    return {operator:'=',node:found[0].initializer};
  }
  const [,operator,expr]=assigned[0];
  return {operator,node:parse(key,'const x = '+expr+';').statements[0].declarationList.declarations[0].initializer};
}
