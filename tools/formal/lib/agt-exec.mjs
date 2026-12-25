// The interpreter of lib/sta-exec.mjs with templates, constructors, typeof, calls of absent values and text methods, and shape tests of its results.
import { ts, fragment } from './source.mjs';
import { ite, op, eq, not } from './logic.mjs';
import { Flow, outcome } from './control.mjs';
import { truthy as truthyOf, isBoolean as isBooleanOf, machine, host, object, Int, UNDEFINED, choose, conj } from './sta-exec.mjs';
import { unwrap } from './ovl-kit.mjs';

const K=ts.SyntaxKind;
const typeOf=(M,v)=>v.sort==='Choice'?choose(v.cond,typeOf(M,v.yes),typeOf(M,v.no)):M.lit(v.sort==='Host'||v.sort==='Function'?'function':absent(v)&&v.nil!=='true'?'undefined':v.sort==='Text'&&!absent(v)?'string':v.sort==='Bool'?'boolean':'object');
export function reader(t,source,{constructors={}}={}){
  const M=machine(t,source),{ev,prop,apply}=M,fault=(g,what)=>{if(g!=='false')M.trace.faults.push({when:g,what});};
  M.ev=(expr,env,g)=>{
    const e=unwrap(expr);
    if(ts.isTemplateExpression(e)){
      const parts=[e.head.text];
      for(const s of e.templateSpans)parts.push(M.ev(s.expression,env,g),s.literal.text);
      return {sort:'Template',parts:parts.filter(p=>p!=='')};
    }
    if(ts.isNewExpression(e)&&ts.isIdentifier(e.expression)&&Object.hasOwn(constructors,e.expression.text))
      return constructors[e.expression.text]((e.arguments??[]).map(a=>M.ev(a,env,g)),g);
    if(ts.isObjectLiteralExpression(e)&&e.properties.some(ts.isMethodDeclaration)){
      const fields={};
      for(const p of e.properties)fields[p.name.getText()]=ts.isMethodDeclaration(p)?{sort:'Function',node:p,env}:M.ev(p.initializer??p.name,env,g);
      return {sort:'Record',fields};
    }
    if(ts.isBinaryExpression(e)&&e.operatorToken.kind===K.PlusToken){
      const a=M.ev(e.left,env,g),b=M.ev(e.right,env,g);
      return a.sort==='Int'&&b.sort==='Int'?Int(op('+',a.code,b.code)):{sort:'Template',parts:[a,b].flatMap(v=>v.sort==='Template'?v.parts:v.value!==undefined?[v.value]:[v])};
    }
    if(e.kind===K.RegularExpressionLiteral)return {sort:'Object',name:'regex',props:{},given:'true',nil:'true',regex:e.text};
    if(ts.isTypeOfExpression(e))return typeOf(M,M.ev(e.expression,env,g));
    if(ts.isArrayLiteralExpression(e)&&e.elements.length===1&&ts.isSpreadElement(e.elements[0])){
      const v=M.ev(e.elements[0].expression,env,g);
      if(v?.sort==='Object'&&v.listed)return v;
    }
    return ev(expr,env,g);
  };
  M.prop=(v,name,g)=>{
    if(v?.sort==='Choice'){
      const a=M.prop(v.yes,name,conj(g,v.cond)),b=M.prop(v.no,name,conj(g,not(v.cond))),r=choose(v.cond,a,b),methods=a?.methods??b?.methods;
      return methods&&r.sort==='Text'?{...r,methods}:r;
    }
    if(v?.sort==='List'&&v.size==='0'&&['find','map'].includes(name))return host(name,()=>name==='map'?v:UNDEFINED);
    if(v?.sort==='Text'&&v.kind!=='none'&&v.methods&&Object.hasOwn(v.methods,name))return v.methods[name];
    return prop(v,name,g);
  };
  M.apply=(f,args,g)=>{
    if(f?.sort==='Text'&&f.kind==='none'){fault(g,'call of an absent value');return UNDEFINED;}
    return apply(f,args,g);
  };
  const {run,enter}=M,locals=new Map();
  M.enter=(node,env,args,g)=>{const local=enter(node,env,args,g);locals.set(node,local);return local;};
  M.run=(node,...rest)=>{
    const out=run(node,...rest),throws=[];
    const find=n=>{if(ts.isThrowStatement(n))throws.push(n.expression);if(n===node||!ts.isFunctionLike(n))ts.forEachChild(n,find);};
    if(node)find(node);
    const stops=out.faults.filter(f=>f.what==='throw');
    out.thrown=stops.map((f,i)=>{
      const e=throws[i]&&unwrap(throws[i]);
      if(stops.length!==throws.length||!ts.isNewExpression(e)||e.expression.getText()!=='Error'||e.arguments?.length!==1)return {pc:f.when,words:null};
      return {pc:f.when,words:M.probe(()=>M.ev(e.arguments[0],locals.get(node),f.when)).value};
    });
    return out;
  };
  M.throws=out=>out.faults.length?out.faults.length===1?out.faults[0].when:op('or',...out.faults.map(f=>f.when)):'false';
  return M;
}
const code=x=>typeof x==='string'?x:x?'true':'false';
export function traced(t,source,node,name,digest,notes,{guards={},acts,step}){
  const out={unknown:[],order:[],ran:{}},keys=Object.keys(acts);
  out.did=key=>out.ran[key]??'false';
  out.exact=()=>!out.unknown.length&&out.order.join(' ')===keys.join(' ')?'true':'false';
  if(!node){out.unknown.push('no function');return out;}
  source.review('Function '+name,[node],digest,[...node.parameters.flatMap(p=>p.initializer?[p.initializer]:[]),node.body]);
  const f=new Flow(t,source,node,name),note=(text,pc)=>{
    const key=keys.find(k=>acts[k].test(text));
    if(!key){out.unknown.push(text);return undefined;}
    out.order.push(key);out.ran[key]=out.ran[key]?op('or',out.ran[key],pc):pc;
    return key;
  };
  f.guard=e=>{const text=e.getText();if(Object.hasOwn(guards,text))return guards[text];out.unknown.push(text);return 'false';};
  f.action=(n,pc)=>{const key=note(n.getText(),pc);return step?.(key,f,n,pc)??outcome(pc);};
  f.returned=(e,pc)=>{const key=note('return '+e.getText(),pc),r=step?.(key,f,e,pc);return r&&{...r,next:'false',ret:r.next};};
  f.thrown=(e,pc)=>{note('throw '+e.getText(),pc);};
  try{out.end=f.run('control',notes);}catch(e){out.unknown.push(String(e.message));}
  return out;
}
export const shape=(v,test)=>v?.sort==='Choice'?ite(v.cond,shape(v.yes,test),shape(v.no,test)):code(test(v));
const known=f=>v=>{try{return f(v);}catch{return 'false';}};
export const truthy=known(truthyOf),isBoolean=known(isBooleanOf);
export const absent=v=>v?.sort==='Text'&&v.kind==='none';
export const isNull=v=>v?.sort==='Choice'?ite(v.cond,isNull(v.yes),isNull(v.no)):absent(v)&&v.nil==='true'?'true':v?.sort==='Text'?conj(not(v.present),v.nil??'false'):'false';
export const says=(M,s)=>v=>v?.sort==='Text'&&!absent(v)&&conj(v.present,eq(v.code,M.lits.code(s)));
export const template=(v,...parts)=>v?.sort==='Template'&&v.parts.length===parts.length&&conj(...v.parts.map((p,i)=>typeof parts[i]==='function'?typeof p==='string'?'false':shape(p,parts[i]):code(p===parts[i])));
export const length=v=>v?.sort==='Choice'?ite(v.cond,length(v.yes),length(v.no)):v?.sort==='Template'?v.parts.map(p=>typeof p==='string'?String(p.length):length(p)).reduce((a,b)=>op('+',a,b)):v?.size??'(- 1)';
export const slice=(name,size)=>object(name,{length:Int(size),slice:host('slice',([a,b])=>{
  const from=a?.code??'0',to=b?.code??size,end=ite(op('<',to,size),to,size);
  return object(name+' cut',{},{open:true,size:ite(op('<',from,end),op('-',end,from),'0'),from,to});
})},{size});
export const functions=(tree,names,globals={})=>fragment(tree.statements.filter(n=>!ts.isImportDeclaration(n)),names,{URL,...globals});
export const oneOf=(code,codes)=>codes.length?codes.length===1?eq(code,codes[0]):op('or',...codes.map(c=>eq(code,c))):'false';
export const choices=(k,values)=>values.reduceRight((r,v,i)=>r===null?v:ite(eq(k,i),v,r),null)??'false';
