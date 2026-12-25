// Translation and replay helpers for the app overlay proofs (Hud, Picks, ScrollKeys, RouteCard, ContactRegion).
import assert from 'node:assert/strict';
import { ts, one } from './source.mjs';
import { op, eq, ne, and, or, not, ite, implies } from './logic.mjs';
import { term, text, truth, same, importOf, browserSolid } from './ui-components.mjs';

export const lineOf=n=>n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1;
export const at=(root,line)=>one(root,n=>ts.isArrowFunction(n)&&lineOf(n)===line,'callback at '+line);
export const unwrap=e=>{
  while(ts.isParenthesizedExpression(e)||ts.isAsExpression(e)||ts.isNonNullExpression(e)||ts.isSatisfiesExpression(e))e=e.expression;
  return e;
};
export function result(m){
  if(!ts.isBlock(m.body))return unwrap(m.body);
  const last=m.body.statements.at(-1);
  assert(last&&ts.isReturnStatement(last)&&last.expression,'Expected a final return');
  return unwrap(last.expression);
}
export const when=(p,x)=>p==='true'?x:implies(p,x);
export const bool=x=>x?'true':'false';
export const NONE=text(0,{present:'false',kind:'none',nil:'false'});
export const lit=(ctx,s)=>({...text(ctx.lits.code(s),{kind:'literal'}),value:s});
export const Id=(code,nil='true')=>({sort:'Id',code:String(code),nil:String(nil)});
export const sdk=(ctx,tree,pairs,extra={})=>({...ctx,inputs:new Map(pairs),component:tag=>importOf(tree,tag),...extra});

export function pinImports(source,tree,label,digest){
  const decls=tree.statements.filter(n=>ts.isImportDeclaration(n));
  source.review(label,decls,digest);
  return Object.fromEntries(decls.filter(n=>!n.importClause?.isTypeOnly).flatMap(n=>(n.importClause?.namedBindings?.elements??[])
    .filter(s=>!s.isTypeOnly).map(s=>[s.name.text,n.moduleSpecifier.text+'#'+(s.propertyName??s.name).text])));
}

const K=ts.SyntaxKind;
export function present(v){
  switch(v.sort){
    case 'Id':return ne(v.code,0);
    case 'Text':return v.kind==='none'?'false':v.present;
    case 'Choice':return ite(v.cond,present(v.yes),present(v.no));
    default:return 'true';
  }
}
export function truthy(v){
  switch(v.sort){
    case 'Id':return ne(v.code,0);
    case 'Choice':return ite(v.cond,truthy(v.yes),truthy(v.no));
    case 'Text':case 'Bool':case 'Int':case 'Real':case 'Template':return truth(v);
    default:return 'true';
  }
}
export function equal(a,b){
  if(a.sort==='Id'&&b.sort==='Id')return and(eq(a.code,b.code),or(ne(a.code,0),eq(a.nil,b.nil)));
  if(a.sort==='Id'&&b.sort==='Text'&&b.kind==='none')return and(eq(a.code,0),b.nil==='true'?a.nil:not(a.nil));
  if(b.sort==='Id'&&a.sort==='Text'&&a.kind==='none')return equal(b,a);
  assert(!['Id','Choice','Record','Node','Function','Table','Row','Lines'].includes(a.sort)&&!['Id','Choice','Record','Node','Function','Table','Row','Lines'].includes(b.sort),
    'Unmodelled comparison');
  return same(a,b);
}
export function pick(c,a,b){
  if(c==='true')return a;
  if(c==='false')return b;
  const num=v=>v.sort==='Int'||v.sort==='Real';
  if(a.sort==='Bool'&&b.sort==='Bool')return {sort:'Bool',code:ite(c,a.code,b.code)};
  if(num(a)&&num(b)){
    if(a.sort===b.sort)return {sort:a.sort,code:ite(c,a.code,b.code)};
    const r=v=>v.sort==='Int'?op('to_real',v.code):v.code;
    return {sort:'Real',code:ite(c,r(a),r(b))};
  }
  const idOf=v=>v.sort==='Id'?v:v.sort==='Text'&&v.kind==='none'?Id(0,v.nil):undefined;
  if((a.sort==='Id'||b.sort==='Id')&&idOf(a)&&idOf(b)){
    const x=idOf(a),y=idOf(b);
    return Id(ite(c,x.code,y.code),x.nil===y.nil?x.nil:ite(c,x.nil,y.nil));
  }
  if(a.sort==='Text'&&b.sort==='Text'&&a.kind!=='template'&&b.kind!=='template'){
    const kinds=[a.kind,b.kind].filter(k=>k!=='none');
    const ints=kinds.filter(k=>k==='int').length;
    assert(ints===0||ints===kinds.length,'Integer text mixed with other text');
    const kind=ints?'int':kinds.length?'opaque':'none';
    const na=a.nil??'false',nb=b.nil??'false';
    return {...text(ite(c,a.code,b.code),{present:ite(c,a.present,b.present),kind,nil:na===nb?na:ite(c,na,nb)}),truthy:ite(c,truth(a),truth(b))};
  }
  return {sort:'Choice',cond:c,yes:a,no:b};
}

const stringy=v=>v.sort==='Template'||v.sort==='Text';
const partsOf=v=>v.sort==='Template'?v.parts:v.sort==='Text'&&v.kind==='literal'?[v.value]:[v];
function merge(parts){
  const out=[];
  for(const p of parts){
    if(typeof p==='string'&&typeof out.at(-1)==='string')out[out.length-1]+=p;
    else out.push(p);
  }
  return out.filter(p=>p!=='');
}
export const tpl=(...parts)=>({sort:'Template',parts:merge(parts)});
function concat(a,b){
  for(const v of [a,b])assert(['Template','Text','Int','Real'].includes(v.sort),'Unmodelled string concatenation');
  return {sort:'Template',parts:merge([...partsOf(a),...partsOf(b)])};
}
export function like(a,b){
  if(a.sort==='Template'||b.sort==='Template'||(a.sort==='Text'&&a.kind==='literal'&&b.sort==='Text'&&b.kind==='literal'))return sameTemplate(a,b);
  if(a.sort!==b.sort&&!(a.sort==='Text'&&b.sort==='Text'))return 'false';
  if(a.sort==='Int'||a.sort==='Real'||a.sort==='Bool'||a.sort==='Id')return eq(a.code,b.code);
  if(a.sort==='Text')return same(a,b);
  return 'false';
}
export function sameTemplate(a,b){
  const norm=v=>v.sort==='Template'?v.parts:v.sort==='Text'&&v.kind==='literal'?[v.value]:null;
  const pa=norm(a),pb=norm(b);
  if(!pa||!pb||pa.length!==pb.length)return 'false';
  return and(...pa.map((p,i)=>{
    const q=pb[i];
    if(typeof p==='string'||typeof q==='string')return p===q?'true':'false';
    return like(p,q);
  }));
}
export function optional(v){
  if(v.sort==='Int')return {present:'true',code:v.code};
  if(v.sort==='Text'&&v.kind==='none')return {present:'false',code:'0'};
  if(v.sort==='Choice'){
    const y=optional(v.yes),n=optional(v.no);
    return {present:ite(v.cond,y.present,n.present),code:ite(v.cond,y.code,n.code)};
  }
  return {present:'false',code:'0',invalid:true};
}

export function test(expr,env,ctx,guard='true'){
  const e=unwrap(expr);
  if(ts.isBinaryExpression(e)){
    const k=e.operatorToken.kind;
    if(k===K.AmpersandAmpersandToken){const a=test(e.left,env,ctx,guard);return and(a,test(e.right,env,ctx,and(guard,a)));}
    if(k===K.BarBarToken){const a=test(e.left,env,ctx,guard);return or(a,test(e.right,env,ctx,and(guard,not(a))));}
  }
  if(ts.isPrefixUnaryExpression(e)&&e.operator===K.ExclamationToken)return not(test(e.operand,env,ctx,guard));
  return truthy(value(e,env,ctx,guard));
}

function call(e,env,ctx,guard){
  const f=unwrap(e.expression),calls=ctx.calls??{};
  let g=guard,has='true',receiver,name;
  if(ts.isPropertyAccessExpression(f)){
    name=f.expression.getText()+'.'+f.name.text;
    if(f.questionDotToken){receiver=value(f.expression,env,ctx,guard);has=present(receiver);}
    if(!calls[name]&&calls['.'+f.name.text]){receiver??=value(f.expression,env,ctx,and(guard,has));name='.'+f.name.text;}
  }else name=f.kind===K.ImportKeyword?'import':f.getText();
  if(e.questionDotToken){const callee=value(f,env,ctx,guard);has=and(has,present(callee));}
  g=and(g,has);
  const hook=calls[name];
  if(!hook)return term(e,env,ctx);
  const args=e.arguments.map(a=>value(a,env,ctx,g));
  const r=hook(args,g,e,receiver);
  return has==='true'?r:pick(has,r,NONE);
}

function access(e,env,ctx,guard){
  const base=value(e.expression,env,ctx,guard);
  if(base.sort==='Table')return {sort:'Row',table:base,key:value(e.argumentExpression,env,ctx,guard)};
  if(base.sort==='Row'&&ts.isNumericLiteral(e.argumentExpression)){
    const n=Number(e.argumentExpression.text),rows=base.table.rows,key=base.key;
    const hits=Object.keys(rows).map(r=>[and(present(key),eq(key.code,ctx.lits.code(r))),rows[r][n]]);
    const words=hits.filter(([,s])=>typeof s==='string');
    let code='0';
    for(const [hit,s] of [...words].reverse())code=ite(hit,ctx.lits.code(s),code);
    return {...text(code,{present:or(...words.map(([h])=>h)),nil:'false'}),truthy:or(...words.filter(([,s])=>s!=='').map(([h])=>h))};
  }
  return term(e,env,ctx);
}

export function value(expr,env,ctx,guard='true'){
  const key=expr.getText();
  if(Object.hasOwn(env,key))return env[key];
  const e=expr;
  if(e!==unwrap(e))return value(unwrap(e),env,ctx,guard);
  if(ts.isArrowFunction(e)||ts.isFunctionExpression(e))return {sort:'Function',node:e};
  if(ts.isJsxElement(e)||ts.isJsxSelfClosingElement(e)||ts.isJsxFragment(e))return node(e,env,ctx);
  if(ts.isConditionalExpression(e)){
    const c=test(e.condition,env,ctx,guard);
    return pick(c,value(e.whenTrue,env,ctx,and(guard,c)),value(e.whenFalse,env,ctx,and(guard,not(c))));
  }
  if(ts.isPrefixUnaryExpression(e)&&e.operator===K.ExclamationToken)return {sort:'Bool',code:not(test(e.operand,env,ctx,guard))};
  if(ts.isBinaryExpression(e)){
    const k=e.operatorToken.kind;
    if(k===K.QuestionQuestionToken){
      const a=value(e.left,env,ctx,guard),gone=not(present(a));
      return pick(gone,value(e.right,env,ctx,and(guard,gone)),a);
    }
    if(k===K.AmpersandAmpersandToken||k===K.BarBarToken){
      const a=value(e.left,env,ctx,guard),ta=truthy(a),both=k===K.AmpersandAmpersandToken;
      const b=value(e.right,env,ctx,and(guard,both?ta:not(ta)));
      if(a.sort==='Bool'&&b.sort==='Bool')return {sort:'Bool',code:(both?and:or)(a.code,b.code)};
      return both?pick(ta,b,a):pick(ta,a,b);
    }
    if(k===K.EqualsEqualsEqualsToken||k===K.ExclamationEqualsEqualsToken){
      const s=equal(value(e.left,env,ctx,guard),value(e.right,env,ctx,guard));
      return {sort:'Bool',code:k===K.EqualsEqualsEqualsToken?s:not(s)};
    }
    if(k===K.PlusToken){
      const a=value(e.left,env,ctx,guard),b=value(e.right,env,ctx,guard);
      if(stringy(a)||stringy(b))return concat(a,b);
    }
    return term(e,env,ctx);
  }
  if(ts.isCallExpression(e))return call(e,env,ctx,guard);
  if(ts.isElementAccessExpression(e))return access(e,env,ctx,guard);
  if(ts.isObjectLiteralExpression(e))return {sort:'Record',fields:Object.fromEntries(e.properties.map(p=>{
    assert(ts.isPropertyAssignment(p),'Only plain object properties are modelled');
    return [ts.isStringLiteral(p.name)?p.name.text:p.name.getText(),value(p.initializer,env,ctx,guard)];
  }))};
  if(ts.isTemplateExpression(e)){
    const parts=[e.head.text];
    for(const s of e.templateSpans)parts.push(value(s.expression,env,ctx,guard),s.literal.text);
    return tpl(...parts);
  }
  return term(e,env,ctx);
}

const kidsOf=el=>(ts.isJsxElement(el)||ts.isJsxFragment(el))?el.children.flatMap(c=>ts.isJsxText(c)?(c.containsOnlyTriviaWhiteSpaces?[]:[c]):
  ts.isJsxExpression(c)?(c.expression?[c.expression]:[]):[c]):[];
export function node(el,env,ctx){
  el=unwrap(el);
  if(ts.isJsxFragment(el))return {sort:'Node',tag:'',attrs:{},kids:kidsOf(el).map(k=>value(k,env,ctx))};
  const o=ts.isJsxElement(el)?el.openingElement:el,attrs={};
  for(const a of o.attributes.properties){
    assert(ts.isJsxAttribute(a),'Spread attributes are not modelled');
    const init=a.initializer;
    attrs[a.name.getText()]=!init?{sort:'Bool',code:'true'}:value(ts.isJsxExpression(init)?init.expression:init,env,ctx);
  }
  return {sort:'Node',tag:o.tagName.getText(),attrs,kids:kidsOf(el).map(k=>value(k,env,ctx))};
}
export function holes(el){
  const out=[];
  const visit=n=>{
    if(!ts.isJsxFragment(n)){
      const o=ts.isJsxElement(n)?n.openingElement:n;
      for(const a of o.attributes.properties){
        assert(ts.isJsxAttribute(a),'Spread attributes are not modelled');
        if(a.initializer)out.push(ts.isJsxExpression(a.initializer)?a.initializer.expression:a.initializer);
      }
    }
    for(const k of kidsOf(n)){
      if(ts.isJsxElement(k)||ts.isJsxSelfClosingElement(k)||ts.isJsxFragment(k))visit(k);
      else if(!ts.isJsxText(k))out.push(k);
    }
  };
  visit(unwrap(el));
  return out;
}

export function scope(f,kinds,statics={}){
  const env={...statics};
  for(const [k,kind] of Object.entries(kinds)){
    const c=f.vars[k].code;
    env[k]=kind==='Id'?Id(c,Object.hasOwn(f.vars,k+'.nil')?f.vars[k+'.nil'].code:'true'):kind==='Bool'?{sort:'Bool',code:c}:kind==='Text'?text(c):{sort:'Int',code:c};
  }
  return env;
}
export function nilOf(v){
  switch(v.sort){
    case 'Id':return v.nil;
    case 'Text':return v.nil??'false';
    case 'Choice':return ite(v.cond,nilOf(v.yes),nilOf(v.no));
    default:return 'true';
  }
}
export function shielded(errors,f){
  try{return f();}
  catch(e){
    errors.push(String(e?.message??e).split('\n')[0]);
    browserSolid.resetErrorHalt();
    return undefined;
  }
}
export function stored(v,kind){
  if(kind==='Bool'){assert.equal(v.sort,'Bool','Expected a Boolean value');return {sort:'Bool',code:v.code};}
  if(kind==='Id'){
    if(v.sort==='Id')return {sort:'Int',code:v.code};
    if(v.sort==='Text'&&v.kind==='none')return {sort:'Int',code:'0'};
    if(v.sort==='Text')return {sort:'Int',code:ite(v.present,v.code,0)};
    throw new Error('Unmodelled identity '+v.sort);
  }
  if(kind==='Text'){
    if(v.sort==='Text')return {sort:'Int',code:v.kind==='none'?'0':ite(v.present,v.code,0)};
    throw new Error('Unmodelled text '+v.sort);
  }
  assert.equal(v.sort,'Int','Expected a number');
  return {sort:'Int',code:v.code};
}

export const component=(module,name,log=[])=>given=>{
  const n={kind:'component',module,name,props:given,children:undefined};
  log.push(n);n.children=given.children;
  return n;
};
