// Symbolic statement semantics for the camera proofs: scalar code, Three.js vector chains, aliases of this, inlined methods and explicit contracts.
import assert from 'node:assert/strict';
import { ts, all } from './source.mjs';
import { Flow, outcome } from './control.mjs';
import { op, and, eq, ne, ite, implies, between } from './logic.mjs';
import { real, flag, num, predicate } from './translate.mjs';
import { terms } from './inhabited.mjs';
import { z, u, add, sub, mul, le, lt, neg, scalar } from './scalars.mjs';

const K=ts.SyntaxKind,axes=['x','y','z'];
const bare=n=>{while(ts.isParenthesizedExpression(n)||ts.isNonNullExpression(n))n=n.expression;return n;};
const pathLike=n=>ts.isIdentifier(n)||n.kind===K.ThisKeyword||(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)||ts.isNonNullExpression(n))&&pathLike(n.expression);

const DIGITS=40;
export function exact(n){
  assert(Number.isFinite(n));
  if(n<0)return neg(exact(-n));
  const s=String(n);
  if(/^\d+(?:\.\d+)?$/.test(s))return s.includes('.')?s:s+'.0';
  return n.toFixed(DIGITS).replace(/0+$/,'').replace(/\.$/,'.0');
}
export const pi=exact(Math.PI);

export function numerals(node){
  const env={};
  for(const n of all(node,ts.isNumericLiteral)){
    assert.match(n.getText(),/^(?:\d+(?:\.\d*)?|\.\d+)$/,'Unusual numeric literal');
    const [a,b='']=n.getText().split('.');
    env[n.getText()]=real((a||'0')+'.'+(b||'0'));
  }
  return env;
}

export function expressions(node,keep=()=>false){
  const found=[];
  const visit=n=>{
    if(n!==node&&ts.isFunctionLike(n))return;
    if(ts.isIfStatement(n)){visit(n.thenStatement);if(n.elseStatement)visit(n.elseStatement);return;}
    if(ts.isVariableDeclaration(n)){if(ts.isIdentifier(n.name)&&n.initializer&&!keep(n.initializer))found.push(n.initializer);return;}
    if(ts.isExpressionStatement(n)||ts.isReturnStatement(n)){if(n.expression&&!keep(n.expression))found.push(n.expression);return;}
    ts.forEachChild(n,visit);
  };
  visit(node.body);
  return found;
}

export const eased=(s,c)=>[between(s,z,u),eq(eq(c,z),eq(s,z)),eq(eq(c,u),eq(s,u)),le(s,mul('1.5',c)),le(sub(u,s),mul('1.5',sub(u,c)))];
export const easeNote='smooth01 is replaced by its contract on the unit interval, proved for every input in courier-ease: values in [0, 1], 0 exactly at 0, 1 exactly at 1 and slope at most 1.5 at both ends.';

export class Model {
  count=0;
  alias={};
  effects={};
  calls={};
  literals={};
  arrays={};
  methods={};
  unmodelled=[];
  quotients=new Map();
  angles=[];
  tangents=[];
  lenses=[];
  eases=[];
  ramps=[];
  atoms=new Set();
  constructor(t,prefix,options={}){this.t=t;this.prefix=prefix;Object.assign(this,options);}
  name(base){return this.prefix+base+(++this.count);}
  fresh(base,sort='Real'){return this.t.declare(this.name(base),sort);}
  unknown(text,sort='Real'){
    this.unmodelled.push(text);
    return {sort,code:this.fresh('Unmodelled',sort)};
  }

  key(text){
    text=text.replaceAll('?.','.').replaceAll('!','');
    const at=text.search(/[.[]/),head=at<0?text:text.slice(0,at),rest=at<0?'':text.slice(at);
    return Object.hasOwn(this.alias,head)?this.key(this.alias[head]+rest):text;
  }
  tracked(f,name){return Object.hasOwn(f.vars,name+'.x');}
  components(f,name){return axes.map(c=>f.vars[name+'.'+c].code);}

  cases(code){
    if(/^[A-Za-z]\w*$/.test(code)){
      const line=this.t.lines.find(l=>l.startsWith('(define-fun '+code+' () Real (ite '));
      return line?terms(terms(line)[4]).slice(1):null;
    }
    return code.startsWith('(ite ')?terms(code).slice(1):null;
  }
  split(codes,build){
    for(let i=0;i<codes.length;i++){
      const found=this.cases(codes[i]);
      if(found)return ite(found[0],...[1,2].map(j=>this.split(codes.map((c,k)=>k===i?found[j]:c),build)));
    }
    return build(...codes);
  }
  times(a,b){return this.split([a,b],mul);}
  mix(a,b,k){return this.split([a,b,k],(a,b,k)=>add(mul(sub(u,k),a),mul(k,b)));}
  sign(...pairs){for(const [a,b] of pairs)this.t.assume(implies(and(le(z,a),le(z,b)),le(z,mul(a,b))));}
  positive(...pairs){for(const [a,b] of pairs)this.t.assume(implies(and(lt(z,a),lt(z,b)),lt(z,mul(a,b))));}
  scaled(...rows){for(const [a,b,c] of rows)this.t.assume(implies(eq(a,b),eq(mul(a,c),mul(b,c))));}

  quotient(a,b){
    const key=a+' / '+b;
    if(!this.quotients.has(key)){
      const q=this.fresh('Quotient');
      this.t.assume(implies(lt(z,b),eq(mul(q,b),a)));
      this.quotients.set(key,q);
    }
    return this.quotients.get(key);
  }
  angle(code){
    let row=this.angles.find(r=>r.code===code);
    if(!row){
      row={code,sin:this.fresh('Sine'),cos:this.fresh('Cosine')};
      this.t.assume(between(row.sin,neg(u),u),between(row.cos,neg(u),u));
      for(const other of this.angles)this.t.assume(implies(eq(code,other.code),and(eq(row.sin,other.sin),eq(row.cos,other.cos))));
      this.angles.push(row);
    }
    return row;
  }
  atan2(a,b){
    const row=this.angles.find(r=>r.sin===a&&r.cos===b);
    if(row){
      const value=this.fresh('Turn'),whole=this.fresh('WholeTurns');
      this.t.assume(between(value,neg(pi),pi),eq(value,add(row.code,whole)));
      this.turn={value,whole};
      return value;
    }
    const value=this.fresh('Angle'),tangent=this.fresh('Tangent');
    this.t.assume(implies(lt(z,b),eq(mul(tangent,b),a)));
    this.tangents.push({value,tangent});
    return value;
  }
  degrees(x){
    const value=this.fresh('Lens'),half=this.fresh('HalfTangent');
    for(const a of this.tangents)this.t.assume(implies(eq(x,mul('2.0',a.value)),eq(half,a.tangent)));
    this.lenses.push({value,half});
    return value;
  }
  root(x){
    const q=this.fresh('Root');
    this.t.assume(implies(le(z,x),and(le(z,q),eq(mul(q,q),x))));
    return q;
  }
  ease(x){
    const s=this.fresh('Eased');
    this.t.assume(implies(between(x,z,u),and(...eased(s,x))));
    this.eases.push({at:x,value:s});
    return s;
  }
  ramp(x,lo,hi){
    const s=this.fresh('Ramp');
    this.ramps.push(s);
    this.t.assume(between(s,z,u),implies(lt(lo,hi),and(eq(le(x,lo),eq(s,z)),eq(le(hi,x),eq(s,u)))));
    return s;
  }

  scope(node,f){
    const scope=numerals(node);
    const number=n=>{const v=scalar(n,scope);assert.equal(v.sort,'Real','Expected a real at '+n.getText());return v.code;};
    const visit=n=>{
      const text=n.getText();
      if(Object.hasOwn(scope,text)||ts.isFunctionLike(n)||ts.isObjectLiteralExpression(n))return;
      if(n.kind===K.NullKeyword||text==='undefined'){scope[text]=num(0);return;}
      if(pathLike(n)){
        const key=this.key(text);
        scope[text]=Object.hasOwn(f.vars,key)?f.vars[key]:this.unknown(text);
        return;
      }
      if(ts.isBinaryExpression(n)&&/^[!=]==$/.test(n.operatorToken.getText())){
        const [a,b]=[bare(n.left),bare(n.right)],empty=x=>x.kind===K.NullKeyword||x.getText()==='undefined';
        const literal=empty(b)||ts.isStringLiteral(b)?b:empty(a)||ts.isStringLiteral(a)?a:null,other=literal===b?a:b;
        const v=literal&&pathLike(other)?f.vars[this.key(other.getText())]:null;
        const code=v&&(empty(literal)?v.absent:v.strings?.[literal.text]??(v.strings?'false':undefined));
        if(code!==undefined&&code!==null){scope[text]=flag(n.operatorToken.getText()==='==='?code:op('not',code));return;}
      }
      if(ts.isNewExpression(n)){
        const name='new '+n.expression.getText();
        scope[text]=Object.hasOwn(this.calls,name)?this.calls[name](n.arguments??[],x=>{visit(x);return scalar(x,scope);},f):this.unknown(text,'Int');
        return;
      }
      if(ts.isCallExpression(n)){
        const callee=this.key(n.expression.getText());
        if(Object.hasOwn(this.calls,callee)){scope[text]=this.calls[callee](n.arguments,x=>{visit(x);return scalar(x,scope);},f);return;}
        const known={'Math.sin':x=>this.angle(x).sin,'Math.cos':x=>this.angle(x).cos,'Math.sqrt':x=>this.root(x),smooth01:x=>this.ease(x),
          'Math.atan2':(a,b)=>this.atan2(a,b),'MathUtils.radToDeg':x=>this.degrees(x),'MathUtils.degToRad':x=>mul(x,exact(Math.PI/180)),
          'MathUtils.smoothstep':(x,a,b)=>this.ramp(x,a,b),'MathUtils.lerp':(a,b,k)=>this.mix(a,b,k)};
        const plain=/^(?:Math\.(?:abs|min|max)|MathUtils\.clamp)$/.test(callee);
        if(!plain&&!Object.hasOwn(known,callee)){scope[text]=this.unknown(text);return;}
        n.arguments.forEach(visit);
        scope[text]=plain?scalar(n,scope):real(known[callee](...[...n.arguments].map(number)));
        return;
      }
      ts.forEachChild(n,visit);
      if(ts.isPrefixUnaryExpression(n)&&n.operator===K.MinusToken)scope[text]=scalar(n,scope);
      if(ts.isBinaryExpression(n)){
        const kind=n.operatorToken.kind;
        if(kind===K.AsteriskToken)scope[text]=real(this.times(number(n.left),number(n.right)));
        if(kind===K.SlashToken&&!ts.isNumericLiteral(bare(n.right)))scope[text]=real(this.quotient(number(n.left),number(n.right)));
        if(kind===K.AsteriskAsteriskToken){
          const power=Number(n.right.getText()),x=number(n.left);
          scope[text]=[2,3].includes(power)?real(Array(power-1).fill(x).reduce((a,b)=>mul(a,b),x)):this.unknown(text);
        }
        if(kind===K.QuestionQuestionToken){
          const a=scope[n.left.getText()]??scalar(n.left,scope),b=scalar(n.right,scope);
          assert.equal(a.sort,b.sort,'Mixed nullish default '+text);
          scope[text]={sort:a.sort,code:ite(a.present??'true',a.code,b.code)};
        }
      }
    };
    visit(node);
    return scope;
  }
  value(node,f){return scalar(node,this.scope(node,f));}
  number(node,f){const v=this.value(node,f);assert.equal(v.sort,'Real','Expected a real at '+node.getText());return v.code;}
  truth(node,f){return predicate(node,this.scope(node,f));}

  isVector(node,f){
    const n=bare(node);
    if(ts.isNewExpression(n))return n.expression.getText()==='Vector3';
    if(pathLike(n))return this.tracked(f,this.key(n.getText()));
    return ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&this.isVector(n.expression.expression,f);
  }
  vector(node,f,pc){
    const n=bare(node),number=x=>this.number(x,f);
    if(pathLike(n)){
      const name=this.key(n.getText());
      if(this.tracked(f,name))return {name,value:this.components(f,name)};
      return {name:null,value:axes.map(()=>this.unknown(n.getText()).code)};
    }
    if(ts.isNewExpression(n))return {name:null,value:n.arguments?.length?[...n.arguments].map(number):[z,z,z]};
    assert(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression),'Unmodelled vector expression '+n.getText());
    const target=this.vector(n.expression.expression,f,pc),method=n.expression.name.text,args=n.arguments,old=target.value;
    const other=()=>this.vector(args[0],f,pc).value;
    const list=()=>{
      const text=this.key(args[0].getText()),call=bare(args[0]);
      if(Object.hasOwn(this.arrays,text))return this.arrays[text];
      const callee=ts.isCallExpression(call)?this.key(call.expression.getText()):'';
      if(Object.hasOwn(this.arrays,callee))return this.arrays[callee](...[...call.arguments].map(number));
      return axes.map(()=>this.unknown(text).code);
    };
    const rules={copy:()=>other(),fromArray:()=>list(),add:()=>other().map((v,i)=>add(old[i],v)),sub:()=>other().map((v,i)=>sub(old[i],v)),
      lerp:()=>{const v=other(),k=number(args[1]);return v.map((x,i)=>add(old[i],mul(sub(x,old[i]),k)));},set:()=>[...args].map(number),clone:()=>old};
    const custom=Object.hasOwn(this.methods,method)?this.methods[method]:null;
    const next=custom?custom(args,old,f,pc):Object.hasOwn(rules,method)?rules[method]():axes.map(()=>this.unknown(n.getText()).code);
    assert.equal(next.length,3);
    if(method==='clone'||!target.name)return {name:null,value:next};
    axes.forEach((c,i)=>f.set(target.name+'.'+c,real(next[i]),pc));
    return {name:target.name,value:this.components(f,target.name)};
  }

  assign(f,e,pc){
    const kind=e.operatorToken.kind,key=this.key(e.left.getText()),right=bare(e.right),old=f.vars[key];
    assert(old,'No symbolic value for '+key);
    if(ts.isObjectLiteralExpression(right)){
      assert(Object.hasOwn(this.literals,key)&&kind===K.EqualsToken,'Unmodelled record for '+key);
      f.set(key,this.literals[key](right,f,pc),pc);
      return f.vars[key];
    }
    const chained=ts.isBinaryExpression(right)&&right.operatorToken.kind===K.EqualsToken;
    const v=chained?this.assign(f,right,pc):this.value(e.right,f);
    const next=kind===K.EqualsToken?v.code:kind===K.PlusEqualsToken?add(old.code,v.code):kind===K.MinusEqualsToken?sub(old.code,v.code):
      kind===K.AsteriskEqualsToken?mul(old.code,v.code):kind===K.QuestionQuestionEqualsToken?ite(ne(old.code,0),old.code,v.code):assert.fail('Unsupported assignment '+e.getText());
    f.set(key,{sort:v.sort,code:next},pc);
    return f.vars[key];
  }
  define(f,name,v){
    const id=f.fresh(name),atom=this.atoms.has(name);
    f.vars[name]={sort:v.sort,code:this.t.declare(id,v.sort,atom?undefined:v.code)};
    if(atom)this.t.assume(eq(id,v.code));
  }
  declare(f,d,pc){
    const init=bare(d.initializer);
    if(!ts.isIdentifier(d.name)){
      const array=ts.isArrayBindingPattern(d.name);
      d.name.elements.forEach((e,i)=>{
        if(ts.isOmittedExpression(e))return;
        const key=this.key(init.getText()+(array?'['+i+']':'.'+(e.propertyName??e.name).getText()));
        if(Object.hasOwn(f.vars,key))f.vars[e.name.getText()]=f.vars[key];
        else this.alias[e.name.getText()]=key;
      });
      return;
    }
    const name=d.name.text;
    if(this.isVector(init,f)){
      const v=this.vector(init,f,pc);
      if(v.name)this.alias[name]=v.name;
      else axes.forEach((c,i)=>this.define(f,name+'.'+c,real(v.value[i])));
    }else if(pathLike(init)&&!Object.hasOwn(f.vars,this.key(init.getText())))this.alias[name]=this.key(init.getText());
    else this.define(f,name,this.value(init,f));
  }
  perform(f,n,pc){
    if(ts.isVariableStatement(n)){for(const d of n.declarationList.declarations)this.declare(f,d,pc);return;}
    const e=bare(ts.isExpressionStatement(n)?n.expression:n);
    if(ts.isCallExpression(e)&&Object.hasOwn(this.effects,this.key(e.expression.getText()))){
      this.effects[this.key(e.expression.getText())](e.arguments,f,pc);
      return;
    }
    if(ts.isExpressionStatement(n)){
      if(ts.isBinaryExpression(e))this.assign(f,e,pc);
      else{assert(this.isVector(e,f),'Unmodelled statement '+n.getText());this.vector(e,f,pc);}
      return;
    }
    if(ts.isObjectLiteralExpression(e)){
      assert(Object.hasOwn(this.literals,'result'),'Unmodelled result '+n.getText());
      this.literals.result(e,f,pc);
      return;
    }
    if(this.isVector(e,f)){this.returned=this.vector(e,f,pc);return;}
    if(Object.hasOwn(f.vars,'result'))f.set('result',this.value(e,f),pc);
  }
  options(node,{hooks={},keep}={}){
    this.alias={};
    return {holes:expressions(node,keep),configure:f=>{f.guard=n=>this.truth(n,f);},step:(key,f,n,pc)=>{
      if(Object.hasOwn(hooks,key))hooks[key](f,n,pc);
      else this.perform(f,n,pc);
    }};
  }
  run(source,node,name,state,statements,hooks=[]){
    this.alias={};
    const f=new Flow(this.t,source,node,name,state);
    for(const n of statements){
      const hook=hooks.find(([pattern])=>pattern.test(n.getText()));
      if(hook)hook[1](f,n,'true');else this.perform(f,n,'true');
    }
    return f;
  }
  inline(f,source,node,pc,params={}){
    const g=new Flow(this.t,source,node,f.name+' '+this.prefix+'Inline'+(++this.count),{...f.vars,...params}),saved=this.alias;
    this.alias={};
    g.condition=(at,guard,n,kind)=>Flow.prototype.condition.call(g,at,guard,n,kind,false);
    g.guard=n=>this.truth(n,g);
    g.action=(n,at)=>{this.perform(g,n,at);return outcome(at);};
    g.returned=(n,at)=>{this.perform(g,n,at);};
    g.walk(node.body,pc);
    this.alias=saved;
    for(const key of Object.keys(f.vars))f.vars[key]=g.vars[key];
  }
}
export const vectorState=(name,codes)=>Object.fromEntries(axes.map((c,i)=>[name+'.'+c,real(codes[i])]));
export const yes=flag('true'),no=flag('false');
