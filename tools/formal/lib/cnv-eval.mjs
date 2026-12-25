// Symbolic execution of the canvas helpers in src/engine/kit: every expression of a body is evaluated from its source text.
import assert from 'node:assert/strict';
import { ts } from './source.mjs';
import { op, eq, ne, and, or, not, ite } from './logic.mjs';
import { Flow, outcome, union, none } from './control.mjs';

const K=ts.SyntaxKind;
export const unwrap=e=>{
  while(ts.isParenthesizedExpression(e)||ts.isAsExpression(e)||ts.isNonNullExpression(e)||ts.isSatisfiesExpression(e))e=e.expression;
  return e;
};
export const bool=x=>x?'true':'false';
export const Int=x=>({sort:'Int',code:String(x)}),Real=(x,more={})=>({sort:'Real',code:String(x),...more}),Bool=x=>({sort:'Bool',code:String(x)});
export const Ext=(cls,code)=>({sort:'Ext',cls:String(cls),code}),Id=(x,more={})=>({sort:'Id',code:String(x),...more});
export const Word=(x,more={})=>({sort:'Word',code:String(x),...more}),NONE={sort:'None'},Fn=node=>({sort:'Fn',node});
export const List=(items,present='true')=>({sort:'List',items,present}),Rec=(fields,more={})=>({sort:'Rec',fields,...more});
export function Str(parts,more={}){
  const out=[];
  for(const p of parts){
    if(typeof p==='string'&&typeof out.at(-1)==='string')out[out.length-1]+=p;
    else if(p!=='')out.push(p);
  }
  return {sort:'Str',parts:out,...more};
}
export const atom=(name,more={})=>({atom:name,...more});
export class Words{
  map=new Map();
  code(s){if(!this.map.has(s))this.map.set(s,this.map.size+1);return this.map.get(s);}
  is(v,s){return eq(v.code,this.code(s));}
  in(v,list){return or(...list.map(s=>this.is(v,s)));}
}
const numeral=/^(?:\d+|\(- \d+\))$/;
const literal=v=>v.sort==='Str'&&v.parts.every(p=>typeof p==='string')?v.parts.join(''):undefined;
const isNumber=v=>['Int','Real','Ext','Gap'].includes(v.sort);
const isText=v=>v.sort==='Str'||v.sort==='Word';

export class Run{
  gaps=[];log=[];returns=[];throws=[];
  constructor(t,{env={},calls={},words=new Words(),cells={},wide=[],loop,multiply}={}){
    Object.assign(this,{t,env:{...env},calls,words,cells,wide,loop,multiply});
  }
  emit(name,pc,data={}){const e={name,pc,order:this.log.length,...data};this.log.push(e);return e;}
  events(name){return this.log.filter(e=>e.name===name);}
  when(name){return union(...this.events(name).map(e=>e.pc));}
  before(a,b){const x=this.events(a),y=this.events(b);return bool(x.length&&y.length&&x.every(p=>y.every(q=>p.order<q.order)));}
  gap(node){this.gaps.push(node.getText?.()??String(node));return {sort:'Gap'};}
  complete(){return bool(this.gaps.length===0);}
  fresh(sort,key){
    this.count=(this.count??0)+1;
    return this.t.declare((this.f?.id??'expr_')+key+'_v'+this.count,sort);
  }
  define(sort,key,code){
    if(!code.startsWith('('))return code;
    this.count=(this.count??0)+1;
    return this.t.declare((this.f?.id??'expr_')+key+'_d'+this.count,sort,code);
  }

  real(v){
    switch(v.sort){
      case 'Real':return v.code;
      case 'Int':return numeral.test(v.code)?v.code.replace(/\d+/,n=>n+'.0'):op('to_real',v.code);
      case 'Ext':return v.cls==='0'?v.code:this.define('Real','finite',ite(eq(v.cls,'0'),v.code,this.fresh('Real','unbounded')));
      default:return this.fresh('Real','gap');
    }
  }
  ext(v){return v.sort==='Ext'?v:Ext(0,this.real(v));}
  int(v){return v.sort==='Int'?v.code:this.fresh('Int','gap');}
  finite(v){return v.sort==='Ext'?eq(v.cls,'0'):'true';}
  less(a,b,strict=true){
    const sign=strict?'<':'<=';
    if(a.sort==='Int'&&b.sort==='Int')return op(sign,a.code,b.code);
    if(a.sort!=='Ext'&&b.sort!=='Ext')return op(sign,this.real(a),this.real(b));
    const x=this.ext(a),y=this.ext(b);
    const tie=strict?and(eq(x.cls,'0'),op('<',x.code,y.code)):or(ne(x.cls,'0'),op('<=',x.code,y.code));
    return or(op('<',x.cls,y.cls),and(eq(x.cls,y.cls),tie));
  }
  sum(a,b,sign){
    if(a.sort==='Int'&&b.sort==='Int')return Int(op(sign,a.code,b.code));
    const x=this.ext(a),y=this.ext(b);
    if(x.cls==='0'&&y.cls==='0')return Real(op(sign,x.code,y.code));
    if(y.cls==='0')return Ext(x.cls,op(sign,x.code,y.code));
    if(x.cls==='0')return Ext(sign==='+'?y.cls:op('-',y.cls),op(sign,x.code,y.code));
    return Ext(this.define('Int','side',ite(and(eq(x.cls,'0'),eq(y.cls,'0')),'0',this.fresh('Int','side'))),op(sign,x.code,y.code));
  }
  extreme(a,b,least){
    const first=least?this.less(a,b,false):this.less(b,a,false),v=this.pick(first,a,b);
    return v.sort==='Ext'?Ext(this.define('Int','side',v.cls),this.define('Real','edge',v.code)):{...v,code:this.define(v.sort,'edge',v.code)};
  }
  whole(v,up){
    const x=this.ext(v),k=this.fresh('Int',up?'ceil':'floor'),r=op('to_real',k);
    this.t.assume(up?and(op('<=',x.code,r),op('<',r,op('+',x.code,'1.0'))):and(op('<=',r,x.code),op('<',x.code,op('+',r,'1.0'))));
    return x.cls==='0'?Int(k):Ext(x.cls,r);
  }

  textOf(v){
    if(v.sort==='Str')return v.parts;
    if(v.sort==='Word')return [atom('word',{code:v.code})];
    if(v.sort==='Int'||v.sort==='Real')return [atom('number',{code:v.code})];
    return [atom('unknown',{code:this.gaps.length})];
  }
  name(v){
    if(v.sort==='Word')return v.code;
    const s=literal(v);
    return s===undefined?undefined:String(this.words.code(s));
  }
  truthy(v){
    if(v.truthy!==undefined)return v.truthy;
    switch(v.sort){
      case 'Bool':return v.code;
      case 'Int':return ne(v.code,0);
      case 'Real':return ne(v.code,'0.0');
      case 'Ext':return or(ne(v.cls,0),ne(v.code,'0.0'));
      case 'Id':return ne(v.code,0);
      case 'Word':return ne(v.code,this.words.code(''));
      case 'List':return v.present;
      case 'Str':{const s=literal(v);return s===undefined?this.fresh('Bool','text'):bool(s!=='');}
      case 'None':return 'false';
      case 'Choice':return ite(v.cond,this.truthy(v.yes),this.truthy(v.no));
      case 'Gap':return this.fresh('Bool','gap');
      default:return 'true';
    }
  }
  nullish(v){
    if(v.nullish!==undefined)return v.nullish;
    return v.sort==='None'?'true':v.sort==='Id'?eq(v.code,0):v.sort==='List'?not(v.present):v.sort==='Gap'?this.fresh('Bool','gap'):'false';
  }
  equal(a,b){
    if(a.sort==='None'||b.sort==='None')return this.nullish(a.sort==='None'?b:a);
    if(isText(a)&&isText(b)){
      const x=this.name(a),y=this.name(b);
      if(x!==undefined&&y!==undefined)return eq(x,y);
      const parts=this.sameText(a,b);
      return parts==='true'?parts:or(parts,this.fresh('Bool','text'));
    }
    if(a.sort==='Id'&&b.sort==='Id')return eq(a.code,b.code);
    if(a.sort==='Bool'&&b.sort==='Bool')return eq(a.code,b.code);
    if(isNumber(a)&&isNumber(b))return and(this.less(a,b,false),this.less(b,a,false));
    this.gap('a comparison of '+a.sort+' and '+b.sort);
    return this.fresh('Bool','gap');
  }
  identical(a,b,node){
    if(a.sort!=='None'&&b.sort!=='None')return this.equal(a,b);
    if([a,b].some(v=>this.nullish(v)==='false'))return 'false';
    this.gap(node);
    return this.fresh('Bool','gap');
  }
  sameText(a,b){
    const x=this.textOf(a),y=this.textOf(b);
    if(x.length!==y.length)return 'false';
    return and(...x.map((p,i)=>{
      const q=y[i];
      if(typeof p==='string'||typeof q==='string')return bool(p===q);
      return p.atom!==q.atom?'false':p.code===undefined&&q.code===undefined?'true':eq(p.code,q.code);
    }));
  }
  pick(c,a,b){
    if(c==='true')return a;
    if(c==='false')return b;
    if(a.sort===b.sort&&['Int','Real','Bool','Id'].includes(a.sort)&&a.truthy===undefined&&b.truthy===undefined)return {sort:a.sort,code:ite(c,a.code,b.code)};
    if(isNumber(a)&&isNumber(b)){
      if(a.sort==='Ext'||b.sort==='Ext'){
        const x=this.ext(a),y=this.ext(b);
        return Ext(x.cls===y.cls?x.cls:ite(c,x.cls,y.cls),ite(c,x.code,y.code));
      }
      return Real(ite(c,this.real(a),this.real(b)));
    }
    if(isText(a)&&isText(b)){
      const x=this.name(a),y=this.name(b);
      if(x!==undefined&&y!==undefined)return Word(ite(c,x,y));
    }
    if(a.sort==='List'&&b.sort==='List'&&a.items.length===b.items.length&&a.present===b.present)
      return List(a.items.map((x,i)=>this.pick(c,x,b.items[i])),a.present);
    if(a.sort==='Id'&&b.sort==='None')return Id(ite(c,a.code,0));
    if(a.sort==='None'&&b.sort==='Id')return Id(ite(c,0,b.code));
    return {sort:'Choice',cond:c,yes:a,no:b};
  }
  test(expr,guard='true'){
    const e=unwrap(expr);
    if(ts.isBinaryExpression(e)){
      const k=e.operatorToken.kind;
      if(k===K.AmpersandAmpersandToken){const a=this.test(e.left,guard);return and(a,this.test(e.right,and(guard,a)));}
      if(k===K.BarBarToken){const a=this.test(e.left,guard);return or(a,this.test(e.right,and(guard,not(a))));}
    }
    if(ts.isPrefixUnaryExpression(e)&&e.operator===K.ExclamationToken)return not(this.test(e.operand,guard));
    return this.truthy(this.value(e,guard));
  }

  value(expr,guard='true'){
    const e=unwrap(expr),key=e.getText();
    if(Object.hasOwn(this.env,key)){const v=this.env[key];return v.read?v.read():v;}
    if(ts.isOptionalChain(e))return this.gap(e);
    if(ts.isNumericLiteral(e))return Number.isSafeInteger(Number(e.text))?Int(Number(e.text)):/^\d*\.\d+$/.test(e.text)?Real(e.text.replace(/^\./,'0.')):this.gap(e);
    if(ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e))return Str([e.text]);
    if(e.kind===K.TrueKeyword||e.kind===K.FalseKeyword)return Bool(key);
    if(e.kind===K.NullKeyword||key==='undefined')return NONE;
    if(key==='Infinity')return Ext(1,'0.0');
    if(ts.isArrowFunction(e)||ts.isFunctionExpression(e))return Fn(e);
    if(ts.isTemplateExpression(e))return Str([e.head.text,...e.templateSpans.flatMap(s=>[...this.textOf(this.value(s.expression,guard)),s.literal.text])]);
    if(ts.isArrayLiteralExpression(e))return e.elements.some(x=>ts.isSpreadElement(x)||ts.isOmittedExpression(x))?this.gap(e):List(e.elements.map(x=>this.value(x,guard)));
    if(ts.isObjectLiteralExpression(e)){
      const fields={};
      for(const p of e.properties){
        if(ts.isShorthandPropertyAssignment(p))fields[p.name.text]=this.value(p.name,guard);
        else if(ts.isPropertyAssignment(p))fields[p.name.text??p.name.getText()]=this.value(p.initializer,guard);
        else if(ts.isMethodDeclaration(p))fields[p.name.getText()]=Fn(p);
        else return this.gap(e);
      }
      return Rec(fields);
    }
    if(ts.isTypeOfExpression(e)){const v=this.value(e.expression,guard);return v.type?Word(v.type):this.gap(e);}
    if(ts.isPrefixUnaryExpression(e)){
      if(e.operator===K.ExclamationToken)return Bool(not(this.test(e.operand,guard)));
      if(e.operator===K.PlusPlusToken||e.operator===K.MinusMinusToken)return this.assign(e.operand,()=>null,guard,e.operator===K.PlusPlusToken?'+':'-');
      const v=this.value(e.operand,guard);
      if(e.operator===K.MinusToken&&isNumber(v)&&v.sort!=='Gap')return v.sort==='Ext'?Ext(v.cls==='1'?'(- 1)':op('-',v.cls),op('-',v.code)):{sort:v.sort,code:op('-',v.code)};
      return e.operator===K.PlusToken&&isNumber(v)?v:this.gap(e);
    }
    if(ts.isPostfixUnaryExpression(e))return this.assign(e.operand,()=>null,guard,e.operator===K.PlusPlusToken?'+':'-');
    if(ts.isConditionalExpression(e)){
      const c=this.test(e.condition,guard);
      return this.pick(c,this.value(e.whenTrue,and(guard,c)),this.value(e.whenFalse,and(guard,not(c))));
    }
    if(ts.isBinaryExpression(e))return this.binary(e,guard);
    if(ts.isPropertyAccessExpression(e))return this.member(this.value(e.expression,guard),e.name.text,e);
    if(ts.isElementAccessExpression(e)){
      const base=this.value(e.expression,guard),at=this.value(e.argumentExpression,guard);
      if(base.at)return base.at(at,guard)??this.gap(e);
      if(base.sort==='List'&&at.sort==='Int'&&/^\d+$/.test(at.code))return base.items[at.code]??NONE;
      const s=literal(at);
      return base.sort==='Rec'&&s!==undefined&&Object.hasOwn(base.fields,s)?base.fields[s]:this.gap(e);
    }
    if(ts.isCallExpression(e)||ts.isNewExpression(e))return this.call(e,guard);
    return this.gap(e);
  }
  member(base,name,node){
    if(base.sort==='Rec'&&Object.hasOwn(base.fields,name)){const v=base.fields[name];return v.read?v.read():v;}
    if(name==='length'&&base.length!==undefined)return Int(base.length);
    if(name==='length'&&base.sort==='List')return Int(base.items.length);
    return this.gap(node);
  }
  binary(e,guard){
    const k=e.operatorToken.kind;
    if(k===K.EqualsToken)return this.assign(e.left,()=>this.value(e.right,guard),guard);
    if(k===K.PlusEqualsToken||k===K.MinusEqualsToken)return this.assign(e.left,()=>this.value(e.right,guard),guard,k===K.PlusEqualsToken?'+':'-');
    if(k===K.AmpersandAmpersandToken||k===K.BarBarToken){
      const a=this.value(e.left,guard),ta=this.truthy(a),both=k===K.AmpersandAmpersandToken;
      const b=this.value(e.right,and(guard,both?ta:not(ta)));
      if(a.sort==='Bool'&&b.sort==='Bool')return Bool((both?and:or)(a.code,b.code));
      return both?this.pick(ta,b,a):this.pick(ta,{...a,truthy:undefined},b);
    }
    const a=this.value(e.left,guard);
    if(k===K.QuestionQuestionToken){const gone=this.nullish(a);return this.pick(gone,this.value(e.right,and(guard,gone)),a);}
    const b=this.value(e.right,guard);
    switch(k){
      case K.EqualsEqualsEqualsToken:return Bool(this.identical(a,b,e));
      case K.ExclamationEqualsEqualsToken:return Bool(not(this.identical(a,b,e)));
      case K.EqualsEqualsToken:return Bool(this.equal(a,b));
      case K.ExclamationEqualsToken:return Bool(not(this.equal(a,b)));
      case K.InKeyword:{const s=literal(a);return b.has&&s!==undefined?Bool(b.has(s)):this.gap(e);}
      case K.PlusToken:if(isText(a)||isText(b))return Str([...this.textOf(a),...this.textOf(b)]);
    }
    if(!isNumber(a)||!isNumber(b))return this.gap(e);
    switch(k){
      case K.PlusToken:return this.sum(a,b,'+');
      case K.MinusToken:return this.sum(a,b,'-');
      case K.AsteriskToken:{
        const plain=[a,b].some(v=>/^[\d.]+$/.test(v.code));
        if(!plain&&this.multiply)return this.multiply(a,b,e);
        return a.sort==='Int'&&b.sort==='Int'?Int(op('*',a.code,b.code)):Real(op('*',this.real(a),this.real(b)));
      }
      case K.SlashToken:return Real(op('/',this.real(a),this.real(b)));
      case K.LessThanToken:return Bool(this.less(a,b));
      case K.LessThanEqualsToken:return Bool(this.less(a,b,false));
      case K.GreaterThanToken:return Bool(this.less(b,a));
      case K.GreaterThanEqualsToken:return Bool(this.less(b,a,false));
      default:return this.gap(e);
    }
  }
  assign(target,next,guard,sign){
    const e=unwrap(target),key=e.getText(),cell=Object.hasOwn(this.env,key)&&this.env[key].write?this.env[key]:undefined;
    const base=!cell&&ts.isPropertyAccessExpression(e)?this.value(e.expression,guard):undefined;
    const old=sign?this.value(e,guard):undefined,right=next()??Int(1);
    const v=!sign?right:sign==='+'&&(isText(old)||isText(right))?Str([...this.textOf(old),...this.textOf(right)]):
      isNumber(old)&&isNumber(right)?this.sum(old,right,sign):this.gap(target);
    if(cell)cell.write(v,guard);
    else if(base?.write)base.write(e.name.text,v,guard);
    else this.gap(target);
    return v;
  }
  call(e,guard){
    const f=unwrap(e.expression),made=ts.isNewExpression(e),text=(made?'new ':'')+f.getText();
    let hook=this.calls[text],receiver;
    if(!hook&&!made&&ts.isPropertyAccessExpression(f)&&!Object.hasOwn(MATH,text)){
      receiver=this.value(f.expression,guard);
      hook=this.calls['.'+f.name.text];
    }
    if(!hook&&!made&&!receiver&&!Object.hasOwn(MATH,text)){
      const callee=Object.hasOwn(this.env,text)?this.value(f,guard):undefined;
      if(callee?.sort==='Fn')hook=args=>this.inline(callee.node,args,guard);
    }
    const args=(e.arguments??[]).map(a=>ts.isSpreadElement(a)?this.gap(a):this.value(a,guard));
    if(hook)return hook(args,guard,e,receiver)??NONE;
    if(Object.hasOwn(MATH,text)&&args.length&&args.every(isNumber))return MATH[text](this,args);
    return this.gap(e);
  }
  inline(node,args,guard){
    const outer=this.env;
    this.env={...outer};
    for(const [i,p] of node.parameters.entries())this.env[p.name.getText()]=args[i]??NONE;
    try{
      if(!ts.isBlock(node.body))return this.value(node.body,guard);
      for(const s of node.body.statements){
        if(ts.isExpressionStatement(s))this.value(s.expression,guard);
        else if(ts.isReturnStatement(s))return s.expression?this.value(s.expression,guard):NONE;
        else if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)this.env[d.name.getText()]=this.value(d.initializer,guard);
        else return this.gap(s);
      }
      return NONE;
    }finally{this.env=outer;}
  }
  param(p,given,v){return p.initializer?this.pick(given,v,this.value(p.initializer)):v;}

  variable(key,v){
    const f=this.f,part=(k,sort,code)=>{f.vars[k]={sort,code:this.t.declare(f.fresh(k),sort,code)};};
    if(v.sort==='Ext'){
      part(key,'Real',v.code);part(key+'.side','Int',v.cls);
      return {read:()=>Ext(f.get(key+'.side'),f.get(key)),write:(w,pc)=>{
        const x=this.ext(w);f.set(key,{sort:'Real',code:x.code},pc);f.set(key+'.side',{sort:'Int',code:x.cls},pc);}};
    }
    if(!['Int','Real','Bool','Id'].includes(v.sort))return undefined;
    const sort=v.sort==='Id'?'Int':v.sort;
    part(key,sort,v.code);
    return {read:()=>({sort:v.sort,code:f.get(key)}),write:(w,pc)=>f.set(key,{sort,code:sort==='Real'?this.real(w):sort==='Int'?(w.code??this.fresh('Int','gap')):this.truthy(w)},pc)};
  }
  bind(d,pc,mutable){
    assert(ts.isIdentifier(d.name),'Expected a plain name in a declaration');
    const key=d.name.text;
    assert(!Object.hasOwn(this.env,key),'Name collision at '+key);
    const v=d.initializer?this.value(d.initializer,pc):NONE,own=this.cells[key];
    if(own){own.write(v,pc);this.env[key]=own;return;}
    if(mutable){this.env[key]=this.variable(key,this.wide.includes(key)&&isNumber(v)?this.ext(v):v)??this.gap(d);return;}
    this.env[key]=['Int','Real','Bool'].includes(v.sort)&&v.truthy===undefined?{...v,code:this.define(v.sort,key,v.code)}:v;
  }
  choose(n,pc){
    const f=this.f,on=this.value(n.expression,pc),parts={ret:[],fail:[],skip:[],stop:[]};
    let missed=pc,carry=none;
    for(const [i,c] of n.caseBlock.clauses.entries()){
      let hit=missed;
      if(ts.isCaseClause(c)){
        const same=this.equal(on,this.value(c.expression,missed));
        hit=f.def('case',and(missed,same));
        missed=f.def('other',and(missed,not(same)));
      }else{
        assert.equal(i,n.caseBlock.clauses.length-1,'The default clause must be the last one');
        missed=none;
      }
      const enter=f.def('enter',union(carry,hit));
      if(!c.statements.length){carry=enter;continue;}
      const r=f.sequence(c.statements,enter);
      carry=r.next;
      for(const k of Object.keys(parts))parts[k].push(r[k]);
    }
    const all=k=>union(...parts[k]);
    return outcome(union(carry,missed,all('stop')),all('ret'),all('fail'),all('skip'));
  }
}
const MATH={
  'Math.min':(run,args)=>args.reduce((a,b)=>run.extreme(a,b,true)),
  'Math.max':(run,args)=>args.reduce((a,b)=>run.extreme(a,b,false)),
  'Math.abs':(run,[a])=>a.sort==='Ext'?run.gap('the size of an unbounded number'):{sort:a.sort,code:run.define(a.sort,'size',ite(op('<',a.code,a.sort==='Int'?0:'0.0'),op('-',a.code),a.code))},
  'Math.floor':(run,[a])=>run.whole(a,false),
  'Math.round':(run,[a])=>a.sort==='Int'?a:run.whole(run.sum(a,Real('0.5'),'+'),false),
  'Math.ceil':(run,[a])=>run.whole(a,true),
};

export function expressions(node){
  const out=[];
  function defaults(p){
    if(p.initializer)out.push(p.initializer);
    if(!ts.isIdentifier(p.name))for(const b of p.name.elements)if(ts.isBindingElement(b))defaults(b);
  }
  for(const p of node.parameters)defaults(p);
  const add=n=>{if(n)out.push(n);};
  function visit(n){
    if(ts.isVariableDeclaration(n))return add(n.initializer);
    if(ts.isExpressionStatement(n)||ts.isThrowStatement(n)||ts.isReturnStatement(n))return add(n.expression);
    if(ts.isIfStatement(n)||ts.isWhileStatement(n)||ts.isForOfStatement(n)||ts.isSwitchStatement(n)||ts.isCaseClause(n))add(n.expression);
    if(ts.isForStatement(n)){
      if(n.initializer)visit(n.initializer);
      add(n.condition);add(n.incrementor);
      return visit(n.statement);
    }
    ts.forEachChild(n,c=>{if(c!==n.expression)visit(c);});
  }
  if(ts.isBlock(node.body))visit(node.body);else out.push(node.body);
  return out;
}

function machine(t,source,node,name,options){
  const run=new Run(t,options),f=run.f=new Flow(t,source,node,name);
  f.guard=(e,pc)=>run.test(e,pc);
  f.returned=(e,pc)=>{run.returns.push({pc,value:run.value(e,pc)});};
  f.thrown=(e,pc)=>{run.throws.push({pc,value:run.value(e,pc)});};
  f.action=(n,pc)=>{
    if(ts.isVariableStatement(n)){
      const mutable=!(n.declarationList.flags&ts.NodeFlags.Const);
      for(const d of n.declarationList.declarations)run.bind(d,pc,mutable);
      return outcome(pc);
    }
    if(ts.isExpressionStatement(n)){run.value(n.expression,pc);return outcome(pc);}
    if(ts.isSwitchStatement(n))return run.choose(n,pc);
    assert(options.loop,'Unmodelled statement in '+name+'  '+n.getText().slice(0,80));
    return options.loop(run,n,pc);
  };
  options.start?.(run);
  return run;
}
export function execute(t,source,node,name,digest,options={}){
  source.review('Statements of '+name,[node],digest,expressions(node));
  const run=machine(t,source,node,name,options);
  run.exit=run.f.run(options.scope??'control',options.notes??'');
  return run;
}
export function follow(t,source,node,name,statements,options={}){
  const run=machine(t,source,node,name,options);
  run.exit=run.f.sequence(statements,'true');
  return run;
}
export function evaluate(t,source,node,name,digest,options={}){
  assert(!ts.isBlock(node.body),'Expected an expression body in '+name);
  source.review('Expression of '+name,[node],digest,expressions(node));
  const run=new Run(t,options);
  options.start?.(run);
  run.result=run.value(node.body);
  source.account(t,node,name,options.scope??'body',{notes:options.notes??''});
  return run;
}
