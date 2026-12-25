// Solid UI components compiled by the pinned compiler, executed against a recording renderer and recording
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Script, createContext } from 'node:vm';
import { transform } from '@solidjs/compiler';
import { parseFragment } from 'parse5';
import { ts, all } from './source.mjs';
import { op, eq, ne, and, or, not, ite } from './logic.mjs';

export const RENDERER='arcadia-renderer';
const nodeRequire=createRequire(import.meta.url);
const solid=nodeRequire(fileURLToPath(new URL('../node_modules/solid-js/dist/solid.js',import.meta.url)));
export { solid as browserSolid };

export function compileTsx(source,path,{generate='universal',moduleName=RENDERER}={}){
  const {outputText,diagnostics}=ts.transpileModule(source.read(path),{fileName:path,reportDiagnostics:true,compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.Preserve,esModuleInterop:true,
  }});
  assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
  const options={filename:path,generate,hydratable:false,dev:false};
  if(generate==='universal')options.moduleName=moduleName;
  return transform(outputText,options).code;
}

function commonJs(code,path){
  const {outputText,diagnostics}=ts.transpileModule(code,{fileName:path,reportDiagnostics:true,compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,
  }});
  assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
  return outputText;
}

export function domParity(source,path){
  const strip=code=>code.split('\n').filter(l=>!/^import \{ [A-Za-z]+ as _\$[A-Za-z]+ \} from "(?:@solidjs\/web|arcadia-renderer)";$/.test(l)).join('\n');
  const dom=compileTsx(source,path,{generate:'dom'}),universal=compileTsx(source,path);
  return {same:strip(dom)===strip(universal),dom,universal};
}

export function settle(value){
  if(typeof value==='function')return settle(value());
  if(Array.isArray(value))return value.flatMap(settle);
  if(value===null||value===undefined||typeof value==='boolean')return [];
  if(value?.kind==='slot')return settle(value.value);
  return [value];
}
export function attrs(node){
  if(node.kind==='element')return {...node.props};
  return Object.fromEntries(Object.keys(node.props).filter(k=>k!=='children').map(k=>[k,node.props[k]]));
}
export function kids(node){
  if(node.kind==='element')return node.children.flatMap(c=>c.kind==='text'?[c.value]:settle(c));
  return settle(node.children);
}
export function describe(x){
  if(typeof x==='function')return '[function]';
  if(Array.isArray(x))return x.map(describe);
  if(x&&typeof x==='object'){
    if(x.kind==='component'||x.kind==='element'){
      const a=Object.fromEntries(Object.entries(attrs(x)).map(([k,v])=>[k,describe(v)]));
      return {[x.kind]:x.kind==='element'?x.tag:x.module.replace('@ui-sdk/solid/','')+'.'+x.name,attrs:a,kids:kids(x).map(describe)};
    }
    if(x.kind==='call')return {call:x.name,args:x.args.map(describe)};
    return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,describe(v)]));
  }
  return x===undefined?'[undefined]':x;
}

function recorder(log,module,name){
  const fake=label=>{
    const f=(...args)=>{const c={kind:'call',module,name:label,args,result:undefined};log.push(c);c.result=fake(label+'()');return c.result;};
    return f;
  };
  if(/^[A-Z]/.test(name))return given=>{
    const node={kind:'component',module,name,props:given,children:undefined};
    log.push(node);
    node.children=given.children;
    return node;
  };
  return fake(name);
}

function renderer(log){
  const transparent={transparent:true,sync:true},sync={sync:true};
  const place=(list,item,anchor)=>{
    const i=anchor===undefined||anchor===null?-1:list.indexOf(anchor);
    if(i<0)list.push(item);else list.splice(i,0,item);
  };
  const applyRef=(r,element)=>{if(Array.isArray(r))r.flat(Infinity).forEach(f=>f&&f(element));else r(element);};
  const setProp=(node,name,value,prev)=>{node.props[name]=value;node.writes.push([name,value,prev]);return value;};
  return {
    createElement(tag,props){const node={kind:'element',tag,props:{...props},children:[],writes:[]};log.push(node);return node;},
    createTextNode:value=>({kind:'text',value}),
    insertNode(parent,node,anchor){place(parent.children,node,anchor);},
    insert(parent,value,marker){
      const slot={kind:'slot',value:undefined};
      place(parent.children,slot,marker);
      if(typeof value==='function')solid.createRenderEffect(()=>settle(value),v=>{slot.value=v;},transparent);
      else slot.value=settle(value);
      return slot;
    },
    setProp,
    spread(node,sources,skipChildren){
      for(const s of [sources].flat()){
        const p=typeof s==='function'?s():s;
        for(const k of Object.keys(p??{}))if(k!=='children'||!skipChildren)setProp(node,k,p[k],undefined);
      }
    },
    effect:(fn,effectFn)=>solid.createRenderEffect(fn,effectFn,transparent),
    memo:fn=>solid.createMemo(()=>fn(),sync),
    createComponent:solid.createComponent,
    mergeProps:solid.merge,
    applyRef,
    ref(fn,element){const r=solid.untrack(fn);solid.runRefCallback(()=>applyRef(r,element));},
  };
}

export function importOf(file,local){
  for(const stmt of file.statements){
    if(!ts.isImportDeclaration(stmt)||stmt.importClause?.isTypeOnly)continue;
    for(const s of stmt.importClause?.namedBindings?.elements??[])
      if(!s.isTypeOnly&&s.name.text===local)return {module:stmt.moduleSpecifier.text,name:(s.propertyName??s.name).text};
  }
  return undefined;
}

export function createView(source,{modules={},sdk={},globals={}}={}){
  solid.resetErrorHalt();
  const log=[],cache=new Map(),host=renderer(log),stubs=new Map();
  const context=createContext({...globals},{codeGeneration:{strings:false,wasm:false}});
  function stub(spec,from){
    const file=source.tree(from),names=[];
    for(const stmt of file.statements){
      if(!ts.isImportDeclaration(stmt)||stmt.moduleSpecifier.text!==spec||stmt.importClause?.isTypeOnly)continue;
      for(const s of stmt.importClause.namedBindings?.elements??[])if(!s.isTypeOnly)names.push((s.propertyName??s.name).text);
    }
    if(!stubs.has(spec))stubs.set(spec,{});
    const m=stubs.get(spec);
    for(const n of names)if(!Object.hasOwn(m,n))m[n]=sdk[spec]?.[n]??recorder(log,spec,n);
    return m;
  }
  function load(path){
    if(cache.has(path))return cache.get(path).exports;
    if(Object.hasOwn(modules,path))return modules[path];
    if(path.endsWith('.json'))return JSON.parse(source.read(path));
    if(path.endsWith('.css'))return {};
    assert.match(path,/^src\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?)$/,'No loader for '+path);
    const module={exports:{}};cache.set(path,module);
    const code=path.endsWith('x')?compileTsx(source,path):source.read(path);
    const run=new Script('(function(exports,require,module){\n'+commonJs(code,path)+'\n})',{filename:path}).runInContext(context);
    run(module.exports,spec=>{
      if(spec.startsWith('.')){
        const target=posix.normalize(posix.join(posix.dirname(path),spec));
        return Object.hasOwn(modules,target)?modules[target]:load(target);
      }
      if(Object.hasOwn(modules,spec))return modules[spec];
      if(spec==='solid-js')return solid;
      if(spec===RENDERER)return host;
      if(spec.startsWith('@ui-sdk/solid/'))return stub(spec,path);
      throw new Error('No module '+spec+' for '+path);
    },module);
    return module.exports;
  }
  function mount(fn){
    solid.resetErrorHalt();
    let dispose;
    const value=solid.createRoot(d=>{dispose=d;return fn();});
    return {value,dispose};
  }
  return {load,mount,log,flush:()=>solid.flush(),renderer:host,solid};
}

export function serverView(source,{modules={},globals={}}={}){
  const cache=new Map(),web=nodeRequire('@solidjs/web');
  const context=createContext({...globals},{codeGeneration:{strings:false,wasm:false}});
  function load(path){
    if(cache.has(path))return cache.get(path).exports;
    if(Object.hasOwn(modules,path))return modules[path];
    if(path.endsWith('.css'))return {};
    assert.match(path,/^src\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?)$/,'No loader for '+path);
    const module={exports:{}};cache.set(path,module);
    const code=path.endsWith('x')?compileTsx(source,path,{generate:'ssr'}):source.read(path);
    const run=new Script('(function(exports,require,module){\n'+commonJs(code,path)+'\n})',{filename:path}).runInContext(context);
    run(module.exports,spec=>{
      if(spec.startsWith('.'))return load(posix.normalize(posix.join(posix.dirname(path),spec)));
      if(Object.hasOwn(modules,spec))return modules[spec];
      if(spec==='solid-js'||spec==='@solidjs/web'||spec.startsWith('@ui-sdk/solid/'))return nodeRequire(spec);
      throw new Error('No module '+spec+' for '+path);
    },module);
    return module.exports;
  }
  return {load,render:fn=>web.renderToString(fn)};
}
export function sdkSource(rel){
  assert.match(rel,/^(?:core|solid)\/[A-Za-z0-9_./-]+\.(?:js|jsx|md)$/);
  return readFileSync(new URL('../node_modules/@ui-sdk/'+rel,import.meta.url),'utf8').replace(/\r\n/g,'\n');
}
export function serverElements(html){
  const out=[];
  const textOf=n=>n.nodeName==='#text'?n.value:(n.childNodes??[]).map(textOf).join('');
  const walk=n=>{
    if(n.tagName)out.push({tag:n.tagName,attrs:Object.fromEntries(n.attrs.map(a=>[a.name,a.value])),text:textOf(n)});
    for(const c of n.childNodes??[])walk(c);
  };
  walk(parseFragment(html));
  return out;
}

export const jsxTags=root=>all(root,n=>ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n));
const opening=el=>ts.isJsxElement(el)?el.openingElement:el;
export function jsxTag(root,name,k=0){
  const found=jsxTags(root).filter(n=>opening(n).tagName.getText()===name);
  assert(found[k],'Missing JSX element '+name);
  return found[k];
}
export function jsxAttrs(el){
  return opening(el).attributes.properties.map(a=>{
    assert(ts.isJsxAttribute(a),'Spread attributes are not modelled');
    const init=a.initializer;
    assert(init,'Boolean shorthand attributes are not modelled');
    return [a.name.getText(),ts.isJsxExpression(init)?init.expression:init];
  });
}
export function jsxAttr(el,name){
  const found=jsxAttrs(el).filter(([n])=>n===name);
  assert.equal(found.length,1,'Expected one attribute '+name);
  return found[0][1];
}
export function jsxKids(el){
  if(!ts.isJsxElement(el))return [];
  return el.children.flatMap(c=>ts.isJsxText(c)?(c.containsOnlyTriviaWhiteSpaces?[]:[c]):
    ts.isJsxExpression(c)?(c.expression?[c.expression]:[]):[c]);
}
export function jsxHoles(el){
  const out=[];
  const visit=n=>{
    for(const [,init] of jsxAttrs(n))out.push(init);
    for(const k of jsxKids(n)){
      if(ts.isJsxElement(k)||ts.isJsxSelfClosingElement(k))visit(k);
      else if(!ts.isJsxText(k))out.push(k);
    }
  };
  visit(el);
  return out;
}

export class Literals {
  codes=new Map();
  constructor(base=1000){this.base=base;}
  code(s){
    assert.equal(typeof s,'string');
    if(!this.codes.has(s))this.codes.set(s,this.base+this.codes.size);
    return String(this.codes.get(s));
  }
}

export const text=(code,{present='true',truthy,kind='opaque',nil='false'}={})=>
  ({sort:'Text',code:String(code),present:String(present),truthy,kind,nil:String(nil)});
const none=nil=>text(0,{present:'false',kind:'none',nil});
const nilOf=v=>v.nil??'false';
const conj=(...xs)=>{const ys=xs.filter(x=>x!=='true');return ys.includes('false')?'false':and(...ys);};
const iff=(a,b)=>a===b?'true':a==='true'?b:b==='true'?a:a==='false'?not(b):b==='false'?not(a):eq(a,b);
const numeral=n=>{assert(Number.isFinite(n));return n<0?op('-',numeral(-n)):String(n);};
const decimal=n=>{
  assert(Number.isFinite(n));
  if(n<0)return op('-',decimal(-n));
  const s=String(n);
  assert.match(s,/^\d+(?:\.\d+)?$/,'Unsupported number '+s);
  return s.includes('.')?s:s+'.0';
};
export { numeral, decimal };
const promote=v=>v.sort!=='Int'?v:{sort:'Real',code:/^\d+$/.test(v.code)?v.code+'.0':op('to_real',v.code)};
export { promote };
function numbers(a,b){
  assert(['Int','Real'].includes(a.sort)&&['Int','Real'].includes(b.sort),'Non-numeric operands');
  return a.sort===b.sort?[a,b]:[promote(a),promote(b)];
}

export function truth(v){
  switch(v.sort){
    case 'Bool':return v.code;
    case 'Int':return ne(v.code,0);
    case 'Real':return ne(v.code,'0.0');
    case 'Text':
      if(v.kind==='none')return 'false';
      if(v.kind==='literal')return v.value===''?'false':'true';
      if(v.kind==='int')return v.present;
      return v.truthy??v.present;
    case 'Template':
      assert(v.parts.some(p=>typeof p==='string'&&p!==''),'Template truth needs fixed text');
      return 'true';
    case 'Choice':return ite(v.cond,truth(v.yes),truth(v.no));
    default:return 'true';
  }
}
export function same(a,b){
  if(a.sort==='Text'&&b.sort==='Text'){
    const nil=iff(nilOf(a),nilOf(b));
    if(a.kind==='none'||b.kind==='none')return conj(and(not(a.present),not(b.present)),nil);
    assert.equal(a.kind==='int',b.kind==='int','Integer text compared with other text');
    return conj(and(eq(a.present,b.present),or(not(a.present),eq(a.code,b.code))),nil==='true'?'true':or(a.present,nil));
  }
  if(a.sort==='Bool'&&b.sort==='Bool')return eq(a.code,b.code);
  const [x,y]=numbers(a,b);
  return eq(x.code,y.code);
}
function choose(cond,yes,no){
  if(['Int','Real','Bool'].includes(yes.sort)&&['Int','Real','Bool'].includes(no.sort)){
    if(yes.sort==='Bool'||no.sort==='Bool'){
      assert.equal(yes.sort,no.sort);
      return {sort:'Bool',code:ite(cond,yes.code,no.code)};
    }
    const [a,b]=numbers(yes,no);
    return {sort:a.sort,code:ite(cond,a.code,b.code)};
  }
  if(yes.sort==='Text'&&no.sort==='Text'&&yes.kind!=='template'&&no.kind!=='template'){
    const kinds=[yes.kind,no.kind].filter(k=>k!=='none');
    const ints=kinds.filter(k=>k==='int').length;
    assert(ints===0||ints===kinds.length,'Integer text mixed with other text');
    const kind=ints?'int':kinds.length?'opaque':'none';
    const nil=nilOf(yes)===nilOf(no)?nilOf(yes):ite(cond,nilOf(yes),nilOf(no));
    return {...text(ite(cond,yes.code,no.code),{present:ite(cond,yes.present,no.present),kind,nil}),truthy:ite(cond,truth(yes),truth(no))};
  }
  return {sort:'Choice',cond,yes,no};
}

function rounding(ctx,name,x){
  const v=promote(x);
  assert.equal(v.sort,'Real');
  const k=ctx.t.int(ctx.fresh(name)),r=op('to_real',k);
  if(name==='round')ctx.t.assume(op('<=',r,op('+',v.code,'0.5')),op('<',op('+',v.code,'0.5'),op('+',r,'1.0')));
  else if(name==='floor')ctx.t.assume(op('<=',r,v.code),op('<',v.code,op('+',r,'1.0')));
  else ctx.t.assume(op('<',op('-',r,'1.0'),v.code),op('<=',v.code,r));
  return {sort:'Int',code:k};
}

export function term(expr,env,ctx){
  const key=expr.getText();
  if(Object.hasOwn(env,key))return env[key];
  if(ts.isParenthesizedExpression(expr)||ts.isAsExpression(expr)||ts.isNonNullExpression(expr)||ts.isSatisfiesExpression(expr))
    return term(expr.expression,env,ctx);
  if(ts.isNumericLiteral(expr)){
    if(Number.isSafeInteger(Number(expr.text)))return {sort:'Int',code:String(Number(expr.text))};
    return {sort:'Real',code:decimal(Number(expr.text))};
  }
  if(ts.isStringLiteral(expr)||ts.isNoSubstitutionTemplateLiteral(expr)){
    return {...text(ctx.lits.code(expr.text),{kind:'literal'}),value:expr.text};
  }
  if(ts.isJsxText(expr)){
    const value=expr.text.split('\n').map((l,i)=>(i?l.trimStart():l)).map((l,i,a)=>(i<a.length-1?l.trimEnd():l)).filter(Boolean).join(' ');
    return {...text(ctx.lits.code(value),{kind:'literal'}),value};
  }
  if(expr.kind===ts.SyntaxKind.NullKeyword)return none('true');
  if(ts.isIdentifier(expr)&&expr.text==='undefined')return none('false');
  if(expr.kind===ts.SyntaxKind.TrueKeyword||expr.kind===ts.SyntaxKind.FalseKeyword)return {sort:'Bool',code:key};
  if(ts.isPrefixUnaryExpression(expr)){
    if(expr.operator===ts.SyntaxKind.ExclamationToken)return {sort:'Bool',code:not(truth(term(expr.operand,env,ctx)))};
    if(expr.operator===ts.SyntaxKind.MinusToken){
      const v=term(expr.operand,env,ctx);
      assert(['Int','Real'].includes(v.sort));
      return {sort:v.sort,code:op('-',v.code)};
    }
  }
  if(ts.isConditionalExpression(expr))
    return choose(truth(term(expr.condition,env,ctx)),term(expr.whenTrue,env,ctx),term(expr.whenFalse,env,ctx));
  if(ts.isBinaryExpression(expr)){
    const o=expr.operatorToken.getText();
    const a=term(expr.left,env,ctx),b=term(expr.right,env,ctx);
    if(o==='&&'||o==='||'){
      assert(a.sort==='Bool'&&b.sort==='Bool','Logical operators are modelled on tests only');
      return {sort:'Bool',code:(o==='&&'?and:or)(a.code,b.code)};
    }
    if(o==='==='||o==='!=='){const s=same(a,b);return {sort:'Bool',code:o==='==='?s:not(s)};}
    const [x,y]=numbers(a,b);
    if(['<','>','<=','>='].includes(o))return {sort:'Bool',code:op(o,x.code,y.code)};
    if(['+','-','*'].includes(o))return {sort:x.sort,code:op(o,x.code,y.code)};
    if(o==='/'){const [p,q]=[promote(x),promote(y)];return {sort:'Real',code:op('/',p.code,q.code)};}
  }
  if(ts.isCallExpression(expr)){
    const name=expr.expression.getText(),args=expr.arguments.map(a=>term(a,env,ctx));
    if(name==='String'&&args.length===1&&args[0].sort==='Int')return text(args[0].code,{kind:'int'});
    if(name==='Number'&&args.length===1&&args[0].sort==='Text'){
      assert(['int','none'].includes(args[0].kind),'Number of non-integer text');
      assert(args[0].present==='true'||nilOf(args[0])==='true','Number of a value that may be undefined is not modelled');
      return {sort:'Int',code:args[0].kind==='none'?'0':ite(args[0].present,args[0].code,0)};
    }
    if(['Math.round','Math.floor','Math.ceil'].includes(name)&&args.length===1)return rounding(ctx,name.slice(5),args[0]);
    if(['Math.min','Math.max'].includes(name)&&args.length)return args.reduce((x,y)=>{
      const [a,b]=numbers(x,y);
      return {sort:a.sort,code:ite(op(name==='Math.min'?'<=':'>=',a.code,b.code),a.code,b.code)};
    });
  }
  if(ts.isTemplateExpression(expr)){
    const parts=[expr.head.text];
    for(const s of expr.templateSpans)parts.push(term(s.expression,env,ctx),s.literal.text);
    return {sort:'Template',parts:parts.filter(p=>p!=='')};
  }
  if(ts.isObjectLiteralExpression(expr))return {sort:'Record',fields:Object.fromEntries(expr.properties.map(p=>{
    assert(ts.isPropertyAssignment(p),'Only plain object properties are modelled');
    return [ts.isStringLiteral(p.name)?p.name.text:p.name.getText(),term(p.initializer,env,ctx)];
  }))};
  if(ts.isJsxElement(expr)||ts.isJsxSelfClosingElement(expr)){
    return {sort:'Node',tag:opening(expr).tagName.getText(),
      attrs:Object.fromEntries(jsxAttrs(expr).map(([n,init])=>[n,term(init,env,ctx)])),
      kids:jsxKids(expr).map(k=>term(k,env,ctx))};
  }
  if(ts.isArrowFunction(expr)||ts.isFunctionExpression(expr))return {sort:'Function',node:expr};
  throw new Error('Unmodelled source expression in '+expr.getSourceFile().fileName+'  '+key);
}

export function translation(t,lits=new Literals()){
  let n=0;
  return {t,lits,fresh:k=>k+'_'+(++n)};
}

export function tokens(v,lits){
  if(v.sort==='Choice')return [...tokens(v.yes,lits).map(x=>({when:and(v.cond,x.when),code:x.code})),
    ...tokens(v.no,lits).map(x=>({when:and(not(v.cond),x.when),code:x.code}))];
  const word=p=>{
    if(typeof p==='string')return {when:'true',code:lits.code(p)};
    assert(p.sort==='Text'&&['opaque','literal'].includes(p.kind),'Unsupported class token');
    return p.kind==='literal'?{when:'true',code:lits.code(p.value)}:{when:truth(p),code:p.code};
  };
  if(v.sort==='Template'){
    const out=[];let joined=false;
    for(const p of v.parts.flatMap(p=>typeof p==='string'?p.split(/(\s+)/).filter(Boolean):[p])){
      if(typeof p==='string'&&/^\s+$/.test(p)){joined=false;continue;}
      assert(!joined,'Class tokens must be separated by spaces');
      joined=true;out.push(word(p));
    }
    return out;
  }
  assert.equal(v.sort,'Text');
  if(v.kind==='none')return [];
  if(v.kind==='literal')return v.value.split(/\s+/).filter(Boolean).map(word);
  return [word(v)];
}
export const has=(v,code,lits)=>or(...tokens(v,lits).map(x=>and(x.when,eq(x.code,code))));
export const count=(v,lits)=>tokens(v,lits).length;

const sentinel=(ctx,x)=>ctx.inputs.has(x)?ctx.inputs.get(x):undefined;
function observeText(v,x,ctx){
  if(x===undefined||x===null)return conj(not(v.present),iff(nilOf(v),x===null?'true':'false'));
  if(v.kind==='int'){
    if(typeof x!=='string'||!/^(?:0|-?[1-9]\d*)$/.test(x))return 'false';
    return and(v.present,eq(v.code,numeral(Number(x))));
  }
  const s=sentinel(ctx,x);
  if(s!==undefined)return and(v.present,eq(v.code,s));
  if(typeof x==='string')return and(v.present,eq(v.code,ctx.lits.code(x)));
  return 'false';
}
function observeTemplate(v,x,ctx){
  if(typeof x!=='string')return 'false';
  let pattern='';
  for(const p of v.parts)pattern+=typeof p==='string'?p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'):'(.*?)';
  const m=new RegExp('^'+pattern+'$').exec(x);
  if(!m)return 'false';
  const spans=v.parts.filter(p=>typeof p!=='string');
  return and(...spans.map((p,i)=>{
    const s=m[i+1];
    if(p.sort==='Int'||p.sort==='Real'){
      const n=Number(s);
      if(s===''||String(n)!==s)return 'false';
      return p.sort==='Int'?(Number.isInteger(n)?eq(p.code,numeral(n)):'false'):eq(p.code,decimal(n));
    }
    if(p.sort==='Text')return observeText(p,s,ctx);
    return 'false';
  }));
}
function absent(v){
  if(v.sort==='Text')return v.kind==='none'?'true':not(v.present);
  if(v.sort==='Choice')return or(and(v.cond,absent(v.yes)),and(not(v.cond),absent(v.no)));
  if(v.sort==='Bool')return 'true';
  return 'false';
}
function align(vs,xs,ctx){
  if(!vs.length)return xs.length?'false':'true';
  const [v,...rest]=vs;
  const skip=absent(v)==='false'?'false':and(absent(v),align(rest,xs,ctx));
  const take=xs.length?and(observe(v,xs[0],ctx),align(rest,xs.slice(1),ctx)):'false';
  return or(skip,take);
}
export function observe(v,x,ctx){
  switch(v.sort){
    case 'Int':return typeof x==='number'&&Number.isInteger(x)?eq(v.code,numeral(x)):'false';
    case 'Real':return typeof x==='number'?eq(v.code,decimal(x)):'false';
    case 'Bool':return typeof x==='boolean'?eq(v.code,String(x)):'false';
    case 'Text':return observeText(v,x,ctx);
    case 'Template':return observeTemplate(v,x,ctx);
    case 'Choice':return or(and(v.cond,observe(v.yes,x,ctx)),and(not(v.cond),observe(v.no,x,ctx)));
    case 'Function':return typeof x==='function'?'true':'false';
    case 'Ref':{
      if(typeof x!=='function')return 'false';
      const hit=ctx.ref(x);
      return hit===undefined?'false':eq(v.code,hit);
    }
    case 'Record':{
      if(!x||typeof x!=='object'||Array.isArray(x))return 'false';
      const keys=Object.keys(v.fields);
      if(Object.keys(x).sort().join()!==[...keys].sort().join())return 'false';
      return and(...keys.map(k=>observe(v.fields[k],x[k],ctx)));
    }
    case 'Node':return and(observeAttrs(v,x,ctx),align(v.kids,kids(x),ctx));
    default:{
      const s=sentinel(ctx,x);
      return s===undefined?'false':eq(v.code,s);
    }
  }
}
export function observeAttrs(v,x,ctx){
  if(!x||typeof x!=='object'||!['component','element'].includes(x.kind))return 'false';
  if(/^[a-z]/.test(v.tag)){if(x.kind!=='element'||x.tag!==v.tag)return 'false';}
  else{
    const c=ctx.component(v.tag);
    if(x.kind!=='component'||x.module!==c.module||x.name!==c.name)return 'false';
  }
  const a=attrs(x),names=Object.keys(v.attrs);
  if(Object.keys(a).some(k=>!names.includes(k)))return 'false';
  return and(...names.map(k=>observe(v.attrs[k],a[k],ctx)));
}
