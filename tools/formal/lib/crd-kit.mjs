// Helpers of the card proofs (Menu, Facts, StationCard).
import assert from 'node:assert/strict';
import { join, posix } from 'node:path';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Script, createContext } from 'node:vm';
import { transform } from '@solidjs/compiler';
import { parseFragment } from 'parse5';
import { ts, parse, fragment } from './source.mjs';
import { and, or, not, eq, op } from './logic.mjs';
import { expression, assignment } from './control.mjs';
import { RENDERER, browserSolid, compileTsx, sdkSource, kids } from './ui-components.mjs';
import { value, stored, nilOf, scope, unwrap, NONE } from './ovl-kit.mjs';

const nodeRequire=createRequire(import.meta.url);
export const bool=x=>x?'true':'false';
export function attempt(f){try{return f();}catch{return null;}}

export function styleFiles(source){
  const names=source.ref?source.git('ls-tree','-r','--name-only',source.ref,'--','src/').trim().split('\n'):
    readdirSync(join(source.root,'src'),{recursive:true}).map(f=>'src/'+f.replaceAll('\\','/'));
  return names.filter(f=>f.endsWith('.css')).sort();
}
export function sheetsOf(tree,path){
  return tree.statements.filter(n=>ts.isImportDeclaration(n)&&!n.importClause&&n.moduleSpecifier.text.endsWith('.css'))
    .map(n=>posix.normalize(posix.join(posix.dirname(path),n.moduleSpecifier.text)));
}
function split(text,separator){
  const out=[];let depth=0,quote='',start=0;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quote){if(c===quote)quote='';continue;}
    if(c==='"'||c==="'")quote=c;
    else if(c==='('||c==='[')depth++;
    else if(c===')'||c===']')depth--;
    else if(c===separator&&!depth){out.push(text.slice(start,i));start=i+1;}
  }
  out.push(text.slice(start));
  return out.map(s=>s.trim());
}
export function styleRules(source,path){
  const file=source.read(path),rules=[];
  const css=(path.endsWith('.html')?[...file.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n'):file).replace(/\/\*[\s\S]*?\*\//g,'');
  let i=0;
  function head(){
    let depth=0,quote='';const start=i;
    for(;i<css.length;i++){
      const c=css[i];
      if(quote){if(c===quote)quote='';continue;}
      if(c==='"'||c==="'")quote=c;
      else if(c==='(')depth++;
      else if(c===')')depth--;
      else if(!depth&&(c===';'||c==='{'||c==='}'))break;
    }
    return css.slice(start,i).trim();
  }
  function block(parents,at,live){
    const decls=[];
    if(parents&&live)for(const selector of parents)rules.push({selector,decls,at});
    while(i<css.length){
      const text=head(),end=css[i++];
      if(end==='{'){
        if(text.startsWith('@')){
          const nested=/^@(?:media|supports|container|layer|scope|starting-style)\b/.test(text);
          block(nested?parents:null,[...at,text],live&&nested);
        }else{
          const list=split(text,',').filter(Boolean).flatMap(s=>!parents?[s]:s.includes('&')?[s.replaceAll('&',':is('+parents.join(',')+')')]:
            [':is('+parents.join(',')+') '+s]);
          block(list,at,live);
        }
        continue;
      }
      const colon=text.indexOf(':');
      if(text&&!text.startsWith('@')&&colon>0)decls.push([text.slice(0,colon).trim(),text.slice(colon+1).trim()]);
      if(end==='}'||end===undefined)return;
    }
  }
  block(null,[],true);
  return rules;
}
export const scriptWords=files=>new Set(files.flatMap(file=>{
  const out=[];
  const visit=n=>{if(ts.isStringLiteralLike(n)&&!ts.isJsxAttribute(n.parent))out.push(...n.text.split(/\s+/));ts.forEachChild(n,visit);};
  visit(file);
  return out;
}));
export const styled=rules=>{
  const out=new Set();
  for(const r of rules)for(const m of r.selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g))out.add(m[1]);
  return out;
};

const NAME=/^(?:\\.|[-_a-zA-Z0-9\u0080-\uffff])+/;
const readers=new Map();
function readSelector(text){
  if(readers.has(text))return readers.get(text);
  const parsed=split(text,',').map(s=>{
    const steps=[];let rest=s.trim(),combinator='';
    while(rest){
      const parts=[];
      while(rest&&!/^[\s>+~]/.test(rest)){
        const c=rest[0];
        if(c==='*'){parts.push({kind:'any'});rest=rest.slice(1);continue;}
        if(c==='.'||c==='#'){
          const m=NAME.exec(rest.slice(1));assert(m,'Unreadable selector '+text);
          parts.push({kind:c==='.'?'class':'id',name:m[0]});rest=rest.slice(1+m[0].length);continue;
        }
        if(c==='['){
          const end=rest.indexOf(']'),m=/^\[\s*([-\w]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))\s*)?\]$/.exec(rest.slice(0,end+1));
          assert(m,'Unreadable attribute selector '+text);
          parts.push({kind:'attr',name:m[1].toLowerCase(),op:m[2]??'',value:m[3]??m[4]??m[5]??''});rest=rest.slice(end+1);continue;
        }
        if(c===':'){
          const m=/^(::?)([-\w]+)/.exec(rest);assert(m,'Unreadable selector '+text);
          rest=rest.slice(m[0].length);
          let args='';
          if(rest[0]==='('){
            let depth=0,k=0;
            for(;k<rest.length;k++){if(rest[k]==='(')depth++;else if(rest[k]===')'&&!--depth)break;}
            args=rest.slice(1,k);rest=rest.slice(k+1);
          }
          parts.push({kind:m[1]==='::'?'element':'pseudo',name:m[2].toLowerCase(),args});continue;
        }
        const m=NAME.exec(rest);assert(m,'Unreadable selector '+text);
        parts.push({kind:'type',name:m[0].toLowerCase()});rest=rest.slice(m[0].length);
      }
      steps.push({combinator,parts});
      const next=/^\s*([>+~]?)\s*/.exec(rest);
      combinator=next[1]||' ';rest=rest.slice(next[0].length);
    }
    return steps;
  });
  readers.set(text,parsed);
  return parsed;
}
const present=v=>v!==undefined&&v!==null&&v!==false;
export function attribute(node,name){
  const key=Object.keys(node.props).find(k=>k.toLowerCase()===name);
  const v=key===undefined?undefined:node.props[key];
  if(name==='class'&&v&&typeof v==='object')return Object.keys(v).filter(k=>v[k]).join(' ');
  return present(v)?v===true?'':String(v):null;
}
const words=node=>(attribute(node,'class')??'').split(/\s+/).filter(Boolean);
function simple(p,node){
  switch(p.kind){
    case 'any':return true;
    case 'type':return node.tag===p.name;
    case 'class':return words(node).includes(p.name);
    case 'id':return attribute(node,'id')===p.name;
    case 'attr':{
      const v=attribute(node,p.name);
      if(v===null)return false;
      return p.op===''||(p.op==='='?v===p.value:p.op==='~='?v.split(/\s+/).includes(p.value):p.op==='^='?!!p.value&&v.startsWith(p.value):
        p.op==='$='?!!p.value&&v.endsWith(p.value):p.op==='*='?!!p.value&&v.includes(p.value):v===p.value||v.startsWith(p.value+'-'));
    }
    default:return undefined;
  }
}
const elementsIn=node=>kids(node).filter(k=>k?.kind==='element');
export const childElements=elementsIn;
export function descendants(node){return elementsIn(node).flatMap(k=>[k,...descendants(k)]);}
export function chain(root,node){
  if(root===node)return [root];
  for(const k of elementsIn(root)){const c=chain(k,node);if(c)return [root,...c];}
  return null;
}
function nth(args,place){
  const m=/^\s*(?:(even|odd)|([+-]?\d*)n\s*(?:([+-])\s*(\d+))?|([+-]?\d+))\s*$/.exec(args);
  assert(m,'Unsupported position '+args);
  let a,b;
  if(m[1]){a=2;b=m[1]==='odd'?1:0;}
  else if(m[5]!==undefined){a=0;b=Number(m[5]);}
  else{a=m[2]===''||m[2]==='+'?1:m[2]==='-'?-1:Number(m[2]);b=m[4]?Number(m[3]+m[4]):0;}
  return a===0?place===b:(place-b)/a>=0&&Number.isInteger((place-b)/a);
}
function compound(parts,path){
  const node=path.at(-1);
  return parts.every(p=>{
    const s=simple(p,node);
    if(s!==undefined)return s;
    assert.equal(p.kind,'pseudo','Unsupported pseudo-element '+p.name);
    const any=()=>readSelector(p.args).some(steps=>complex(steps,path));
    switch(p.name){
      case 'is':case 'where':return any();
      case 'not':return !any();
      case 'disabled':return attribute(node,'disabled')!==null;
      case 'enabled':return ['button','input','select','textarea'].includes(node.tag)&&attribute(node,'disabled')===null;
      case 'nth-child':return path.length>1&&nth(p.args,elementsIn(path.at(-2)).indexOf(node)+1);
      default:throw new Error('Unsupported pseudo-class '+p.name);
    }
  });
}
function complex(steps,path){
  const [last,rest]=[steps.at(-1),steps.slice(0,-1)];
  if(!compound(last.parts,path))return false;
  if(!rest.length)return true;
  if(last.combinator==='>')return path.length>1&&complex(rest,path.slice(0,-1));
  assert.equal(last.combinator,' ','Unsupported combinator '+last.combinator);
  for(let n=path.length-1;n>0;n--)if(complex(rest,path.slice(0,n)))return true;
  return false;
}
export function matches(root,node,text){
  const path=chain(root,node);
  assert(path,'The element is not in the tree');
  return readSelector(text).some(steps=>complex(steps,path));
}
export const select=(root,text)=>descendants(root).filter(n=>matches(root,n,text));
export function mayMatch(path,text,open=()=>false){
  const known=(p,node)=>(p.kind==='attr'&&open(node,p.name))||(p.kind==='class'&&!simple(p,node)&&open(node,'class',p.name))?undefined:simple(p,node);
  const passes=(p,n)=>{
    const node=path[n],s=known(p,node);
    if(s!==undefined)return s;
    if(p.kind==='pseudo'&&(p.name==='is'||p.name==='where'))return readSelector(p.args).some(steps=>ends(steps,n));
    if(p.kind==='pseudo'&&p.name==='not')return !readSelector(p.args).some(steps=>steps.length===1&&steps[0].parts.every(x=>known(x,node)===true));
    if(p.kind==='element'&&p.name.startsWith('view-transition'))return n===0;
    return true;
  };
  const ends=(steps,n)=>{
    const last=steps.at(-1),rest=steps.slice(0,-1);
    if(!last.parts.every(p=>passes(p,n)))return false;
    if(!rest.length)return true;
    if(last.combinator==='>')return n>0&&ends(rest,n-1);
    if(last.combinator===' ')return path.slice(0,n).some((_,k)=>ends(rest,k));
    return true;
  };
  return readSelector(text).some(steps=>ends(steps,path.length-1));
}
export function selectorTerm(text,el,lits){
  const attr=name=>{assert(Object.hasOwn(el.attrs,name),'Unmodelled attribute '+name);return el.attrs[name];};
  const list=s=>or(...readSelector(s).map(steps=>{
    assert.equal(steps.length,1,'Only single compounds are modelled');
    return and(...steps[0].parts.map(p=>{
      if(p.kind==='any')return 'true';
      if(p.kind==='type')return eq(el.tag,lits.code('<'+p.name+'>'));
      if(p.kind==='attr'&&p.op==='')return attr(p.name).has;
      if(p.kind==='attr'&&p.op==='=')return and(attr(p.name).has,eq(attr(p.name).code,lits.code(p.value)));
      if(p.kind==='pseudo'&&p.name==='not')return not(list(p.args));
      if(p.kind==='pseudo'&&(p.name==='is'||p.name==='where'))return list(p.args);
      throw new Error('Unmodelled selector '+text);
    }));
  }));
  return list(text);
}

export function hostsAround(node){
  const out=[];
  for(let n=node.parent;n;n=n.parent)if(ts.isJsxElement(n)&&/^[a-z]/.test(n.openingElement.tagName.getText())){
    const set=n.openingElement.attributes.properties.filter(a=>ts.isJsxAttribute(a)&&a.initializer),states=new Set();
    for(const a of set)if(a.name.getText()==='class'&&!ts.isStringLiteral(a.initializer)){
      const visit=x=>{
        if(ts.isStringLiteralLike(x))for(const w of x.text.split(/\s+/))states.add(w);
        if(ts.isPropertyAssignment(x)&&ts.isIdentifier(x.name))states.add(x.name.text);
        ts.forEachChild(x,visit);
      };
      visit(a.initializer);
    }
    out.unshift({tag:n.openingElement.tagName.getText(),states,props:Object.fromEntries(set.filter(a=>ts.isStringLiteral(a.initializer)).map(a=>[a.name.getText(),a.initializer.text]))});
  }
  return out;
}
const VOID=new Set(['area','base','br','col','embed','hr','img','input','link','meta','source','track','wbr']);
export function staticPath(html,id){
  const markup=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,''),open=[];
  for(const [,close,name,rest,self] of markup.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g)){
    const tag=name.toLowerCase();
    if(close){open.length=Math.max(0,open.findLastIndex(x=>x.tag===tag));continue;}
    const el={tag,props:Object.fromEntries([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(m=>[m[1].toLowerCase(),m[2]??'']))};
    if(el.props.id===id)return [...open,el];
    if(!self&&!VOID.has(tag))open.push(el);
  }
  return null;
}

const EVENTS={keydown:'onKeyDown',click:'onClick',pointerdown:'onPointerDown'};
export function documentOf(){
  const doc={activeElement:null,focused:[],listeners:[]};
  const listen=node=>(type,fn,options)=>{node.listeners.push({type,fn,capture:options===true||options?.capture===true});};
  doc.adopt=node=>{
    if(node.listeners)return node;
    Object.defineProperties(node,{
      listeners:{value:[]},rects:{value:1,writable:true},ownerDocument:{value:doc},isConnected:{get:()=>!!chain(doc.body,node)},
      addEventListener:{value:listen(node)},
      querySelector:{value:s=>select(node,s)[0]??null},
      querySelectorAll:{value:s=>select(node,s)},
      contains:{value:x=>!!chain(node,x)},
      getClientRects:{value:()=>Array.from({length:node.rects},()=>({}))},
      focus:{value:()=>{doc.activeElement=node;doc.focused.push(node);}},
    });
    return node;
  };
  doc.element=(tag,props={},children=[],{rects=1}={})=>{
    const node=doc.adopt({kind:'element',tag,props:{...props},children:children.map(c=>typeof c==='string'?{kind:'text',value:c}:c),writes:[]});
    node.rects=rects;
    return node;
  };
  doc.body=doc.element('body');
  doc.activeElement=doc.body;
  doc.addEventListener=listen(doc);
  doc.querySelectorAll=s=>select(doc.body,s);
  doc.querySelector=s=>select(doc.body,s)[0]??null;
  doc.dispatch=(target,init,{props=true}={})=>{
    const path=chain(doc.body,target);
    assert(path,'The event target is not on the page');
    const event={altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,button:0,...init,target,currentTarget:null,defaultPrevented:false,stopped:false,
      preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;}};
    const nodes=[doc,...path];
    const run=(node,capture)=>{
      if(event.stopped)return;
      event.currentTarget=node;
      for(const l of node.listeners)if(l.type===event.type&&l.capture===capture)l.fn.call(node,event);
      if(!capture&&props&&node!==doc&&!event.stopped)node.props[EVENTS[event.type]]?.(event);
    };
    for(const n of nodes)run(n,true);
    for(const n of [...nodes].reverse())run(n,false);
    return event;
  };
  return doc;
}
export const onPage=(base,doc)=>({...base,createElement:(tag,props)=>doc.adopt(base.createElement(tag,props))});
export const textOf=node=>kids(node).map(k=>k?.kind==='element'?textOf(k):String(k)).join('');

function script(code,file){
  const {outputText,diagnostics}=ts.transpileModule(code,{fileName:file,reportDiagnostics:true,compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}});
  assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
  return new Script('(function(exports,require,module){\n'+outputText+'\n})',{filename:file});
}
const realm=globals=>createContext(globals,{codeGeneration:{strings:false,wasm:false}});
const compiled=new WeakMap();
export function domBuild(source,path,host,load,globals={}){
  if(!compiled.has(source))compiled.set(source,new Map());
  const known=compiled.get(source);
  if(!known.has(path))known.set(path,script(compileTsx(source,path,{generate:'dom'}),path));
  const recorded=n=>{
    if(n.nodeName==='#text')return {kind:'text',value:n.value};
    if(n.nodeName==='#comment')return {kind:'slot',value:undefined};
    const node=host.createElement(n.tagName,Object.fromEntries(n.attrs.map(a=>[a.name,a.value])));
    node.children.push(...n.childNodes.map(recorded));
    for(const c of node.children)Object.defineProperty(c,'nextSibling',{get:()=>node.children[node.children.indexOf(c)+1]??null});
    Object.defineProperty(node,'firstChild',{get:()=>node.children[0]??null});
    for(const [event,prop] of Object.entries(EVENTS))Object.defineProperty(node,'_$$'+event,{set(f){host.setProp(node,prop,f);}});
    return node;
  };
  const web={template:html=>()=>recorded(parseFragment(html).childNodes[0]),insert:host.insert,createComponent:host.createComponent,memo:host.memo,effect:host.effect,ref:host.ref,
    setAttribute(node,name,v){if(v===null||v===undefined||v===false)delete node.props[name];else host.setProp(node,name,v===true?'':String(v));},
    addEvent(node,event,f){host.setProp(node,EVENTS[event],f);},getOwner:()=>null,claimElement:node=>node,delegateEvents(){}};
  const module={exports:{}};
  known.get(path).runInContext(realm({...globals}))(module.exports,spec=>spec==='solid-js'?browserSolid:spec==='@solidjs/web'?web:
    load(spec.startsWith('.')?posix.normalize(posix.join(posix.dirname(path),spec)):spec),module);
  return module.exports;
}
export const both=f=>{const [a,b]=[false,true].map(dom=>f(dom));return {...a,agree:JSON.stringify(a)===JSON.stringify(b)};};

const adapterFile=/^\.\/([a-z-]+\.jsx?)$/,adapters=new Map();
const adapter=file=>{
  if(!adapters.has(file)){
    const text=sdkSource('solid/dist/solid/'+file);
    adapters.set(file,script(file.endsWith('.jsx')?transform(text,{filename:file,generate:'universal',moduleName:RENDERER,hydratable:false,dev:false}).code:text,file));
  }
  return adapters.get(file);
};
export function sdkMenu(host){
  const solid=browserSolid,cache=new Map();
  const context=realm({queueMicrotask});
  const element=(tag,props)=>{
    const node=host.createElement(tag);
    host.effect(()=>Object.fromEntries(Object.keys(props).filter(k=>k!=='children'&&k!=='ref').map(k=>[k,props[k]])),next=>{
      for(const k of Object.keys(node.props))if(!Object.hasOwn(next,k))delete node.props[k];
      for(const [k,v] of Object.entries(next))host.setProp(node,k,v);
    });
    host.insert(node,()=>props.children);
    return node;
  };
  const web={isServer:false,Portal:given=>given.children,dynamic:tag=>props=>element(tag(),props)};
  function load(file){
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    adapter(file).runInContext(context)(module.exports,spec=>{
      const own=adapterFile.exec(spec);
      if(own)return load(own[1]);
      if(spec==='solid-js')return solid;
      if(spec==='@solidjs/web')return web;
      if(spec===RENDERER)return host;
      assert(spec==='@ui-sdk/core'||spec.startsWith('@ui-sdk/core/'),'No module '+spec+' for '+file);
      return nodeRequire(spec);
    },module);
    return module.exports;
  }
  const {Menu,MenuTrigger,MenuContent,MenuItem}=load('menu.jsx');
  return {Menu,MenuTrigger,MenuContent,MenuItem};
}
export function presence(globals){
  const file='core/dist/foundation/motion/presence.js',tree=parse('presence.js',sdkSource(file));
  const body=tree.statements.filter(n=>!ts.isImportDeclaration(n)&&!ts.isExportDeclaration(n));
  const stub=parse('dev-stub.js',sdkSource('core/dist/foundation/kernel/dev-stub.js'));
  const measured=stub.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name.text==='measured');
  assert(measured,'The SDK stub has no measured function');
  return fragment([measured,...body],['animateOut','animateIn','whenFinished'],globals);
}

export const MISSING={sort:'Missing'};
export const kid=(v,i)=>v?.sort==='Node'?v.kids[i]??MISSING:MISSING;
export const attr=(v,k)=>v?.sort==='Node'&&v.attrs[k]?v.attrs[k]:MISSING;
export const field=(v,k)=>v?.sort==='Record'&&v.fields[k]?v.fields[k]:MISSING;
export const isNull=v=>v?.sort==='Text'&&v.kind==='none'?v.nil:v?.sort==='Id'?and(eq(v.code,0),v.nil):'false';
export const keysOf=v=>v?.sort==='Record'?Object.keys(v.fields).sort().join(' '):v?.sort==='Node'?Object.keys(v.attrs).sort().join(' '):'';
export const did=(g,k)=>g.calls(k).length?g.did(k):'false';
export const once=(g,k)=>g.calls(k).length?g.once(k):'true';
export const data=(g,k)=>g.calls(k)[0]?.data??{};
export const order=(g,names)=>g.effects.map(e=>e.name).filter(k=>names.includes(k)).join(' ');
export const recorder=(f,names,result={})=>Object.fromEntries(names.map(k=>[k,(args,g,_,receiver)=>{f.emit(k,g,{args,receiver});return result[k]?.(args,g,receiver)??NONE;}]));
export function act(f,n,pc,kinds,env,ctx,hooks){
  if(attempt(()=>{perform(f,n,pc,kinds,env,ctx,hooks);return true;})!==true)f.emit('unmodelled',pc);
}
function perform(f,n,pc,kinds,env,ctx,hooks){
  const now=()=>scope(f,kinds,env),c={...ctx,calls:hooks};
  const keep=(name,v)=>{
    f.set(name,stored(v,kinds[name]),pc);
    if(kinds[name]==='Id'&&Object.hasOwn(f.vars,name+'.nil'))f.set(name+'.nil',{sort:'Bool',code:nilOf(v)},pc);
  };
  if(ts.isVariableStatement(n)){
    for(const d of n.declarationList.declarations){
      assert(ts.isIdentifier(d.name)&&Object.hasOwn(kinds,d.name.text),'Unmodelled declaration '+d.getText());
      if(d.initializer)keep(d.name.text,value(d.initializer,now(),c,pc));
    }
    return;
  }
  const e=expression(n);
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken){
    const [lhs,rhs]=assignment(e),v=value(rhs,now(),c,pc);
    if(Object.hasOwn(kinds,lhs))keep(lhs,v);else f.emit('write '+lhs,pc,{value:v});
    return;
  }
  value(e,now(),c,pc);
}
export function sum(expr,env,ctx,guard='true'){
  const e=unwrap(expr),k=ts.isBinaryExpression(e)?e.operatorToken.kind:null;
  if(Object.hasOwn(env,e.getText())||(k!==ts.SyntaxKind.PlusToken&&k!==ts.SyntaxKind.MinusToken))return value(e,env,ctx,guard);
  const [a,b]=[e.left,e.right].map(x=>sum(x,env,ctx,guard));
  assert(a.sort==='Int'&&b.sort==='Int','Expected whole numbers in '+e.getText());
  return {sort:'Int',code:op(k===ts.SyntaxKind.PlusToken?'+':'-',a.code,b.code)};
}
export function record(expr,env,ctx,guard='true'){
  const e=unwrap(expr);
  assert(ts.isObjectLiteralExpression(e),'Expected an object literal in '+e.getText());
  return {sort:'Record',fields:Object.fromEntries(e.properties.map(p=>{
    assert(ts.isShorthandPropertyAssignment(p)||ts.isPropertyAssignment(p),'Only plain object properties are modelled');
    return [p.name.getText(),value(ts.isShorthandPropertyAssignment(p)?p.name:p.initializer,env,ctx,guard)];
  }))};
}
