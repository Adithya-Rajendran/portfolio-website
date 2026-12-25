// The browser build of a Solid module on a small document: the pinned compiler with generate 'dom' and the pinned browser
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Script, createContext } from 'node:vm';
import { parseFragment } from 'parse5';
import { ts } from './source.mjs';
import { compileTsx, browserSolid } from './ui-components.mjs';

const ELEMENT=1,TEXT=3,COMMENT=8,FRAGMENT=11;
const failure=(name,message)=>Object.assign(new Error(name+': '+message),{name});

class Node{
  constructor(type,owner){this.nodeType=type;this.ownerDocument=owner;this.parentNode=null;this.childNodes=[];}
  get isConnected(){return false;}
  get firstChild(){return this.childNodes[0]??null;}
  get lastChild(){return this.childNodes.at(-1)??null;}
  get nextSibling(){const p=this.parentNode;return p?p.childNodes[p.childNodes.indexOf(this)+1]??null:null;}
  get previousSibling(){const p=this.parentNode;return p?p.childNodes[p.childNodes.indexOf(this)-1]??null:null;}
  contains(node){for(let n=node;n;n=n.parentNode)if(n===this)return true;return false;}
  insertBefore(node,child=null){
    if(this.nodeType!==ELEMENT&&this.nodeType!==FRAGMENT)throw failure('HierarchyRequestError','this node has no children');
    if(!(node instanceof Node))throw new TypeError('insertBefore needs a node');
    if(node.contains(this))throw failure('HierarchyRequestError','a node cannot contain itself');
    if(child!==null&&child!==undefined&&child.parentNode!==this)throw failure('NotFoundError','the reference is not a child of this node');
    let next=child??null;
    if(next===node)next=node.nextSibling;
    const nodes=node.nodeType===FRAGMENT?[...node.childNodes]:[node];
    for(const n of nodes){
      if(n.parentNode)n.parentNode.removeChild(n);
      const i=next?this.childNodes.indexOf(next):this.childNodes.length;
      this.childNodes.splice(i,0,n);n.parentNode=this;
    }
    return node;
  }
  appendChild(node){return this.insertBefore(node,null);}
  append(...nodes){for(const n of nodes)this.appendChild(n instanceof Node?n:this.ownerDocument.createTextNode(n));}
  removeChild(node){
    const i=this.childNodes.indexOf(node);
    if(i<0)throw failure('NotFoundError','the node is not a child of this node');
    this.childNodes.splice(i,1);node.parentNode=null;
    return node;
  }
  replaceChild(node,child){
    if(child?.parentNode!==this)throw failure('NotFoundError','the replaced node is not a child of this node');
    if(node===child)return child;
    const next=child.nextSibling===node?node.nextSibling:child.nextSibling;
    this.removeChild(child);this.insertBefore(node,next);
    return child;
  }
  remove(){this.parentNode?.removeChild(this);}
  get textContent(){
    if(this.nodeType===TEXT||this.nodeType===COMMENT)return this.data;
    return this.childNodes.filter(n=>n.nodeType!==COMMENT).map(n=>n.textContent).join('');
  }
  set textContent(value){
    if(this.nodeType===TEXT||this.nodeType===COMMENT){this.data=value;return;}
    for(const n of Array.from(this.childNodes))this.removeChild(n);
    const data=value===null||value===undefined?'':String(value);
    if(data!=='')this.appendChild(this.ownerDocument.createTextNode(data));
  }
  cloneNode(deep=false){
    const copy=this.copy();
    if(deep)for(const n of this.childNodes)copy.appendChild(n.cloneNode(true));
    return copy;
  }
}
class CharacterData extends Node{
  #data;
  constructor(type,owner,data){super(type,owner);this.data=data;}
  get data(){return this.#data;}
  set data(value){this.#data=value===null?'':String(value);}
  get nodeValue(){return this.#data;}
  set nodeValue(value){this.data=value;}
  get nodeName(){return this.nodeType===TEXT?'#text':'#comment';}
  copy(){return new CharacterData(this.nodeType,this.ownerDocument,this.#data);}
}
class Fragment extends Node{
  constructor(owner){super(FRAGMENT,owner);}
  get nodeName(){return '#document-fragment';}
  copy(){return new Fragment(this.ownerDocument);}
}
class Element extends Node{
  constructor(owner,tag){super(ELEMENT,owner);this.localName=tag;this.attributes=new Map();if(tag==='template')this.content=new Fragment(owner);}
  get tagName(){return this.localName.toUpperCase();}
  get nodeName(){return this.tagName;}
  get id(){return this.getAttribute('id')??'';}
  getAttribute(name){return this.attributes.get(String(name).toLowerCase())??null;}
  hasAttribute(name){return this.attributes.has(String(name).toLowerCase());}
  setAttribute(name,value){
    if(!/^[^\s"'<>/=]+$/.test(String(name)))throw failure('InvalidCharacterError','invalid attribute name '+name);
    this.attributes.set(String(name).toLowerCase(),String(value));
  }
  removeAttribute(name){this.attributes.delete(String(name).toLowerCase());}
  set innerHTML(html){
    const target=this.content??this;
    for(const n of Array.from(target.childNodes))target.removeChild(n);
    for(const n of parseFragment(contextOf(this.localName),String(html)).childNodes)target.appendChild(adopt(this.ownerDocument,n));
  }
  copy(){
    const e=new Element(this.ownerDocument,this.localName);
    for(const [k,v] of this.attributes)e.attributes.set(k,v);
    return e;
  }
}
const contextOf=tag=>({nodeName:tag,tagName:tag,attrs:[],namespaceURI:'http://www.w3.org/1999/xhtml',childNodes:[],parentNode:null});
function adopt(owner,n){
  if(n.nodeName==='#text')return new CharacterData(TEXT,owner,n.value);
  if(n.nodeName==='#comment')return new CharacterData(COMMENT,owner,n.data);
  const e=new Element(owner,n.tagName);
  for(const a of n.attrs)e.attributes.set(a.name,a.value);
  for(const c of (n.content??n).childNodes)(e.content??e).appendChild(adopt(owner,c));
  return e;
}
export function createDocument(){
  const document={
    createElement:tag=>new Element(document,String(tag).toLowerCase()),
    createTextNode:data=>new CharacterData(TEXT,document,data),
    createComment:data=>new CharacterData(COMMENT,document,data),
    createDocumentFragment:()=>new Fragment(document),
    importNode:(node,deep=false)=>node.cloneNode(deep),
  };
  return document;
}

const file=rel=>realpathSync(fileURLToPath(new URL('../node_modules/'+rel,import.meta.url)));
const commonJs=new Map();
function compiled(path,text){
  if(!commonJs.has(path)){
    const {outputText,diagnostics}=ts.transpileModule(text,{fileName:path,reportDiagnostics:true,compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,allowJs:true}});
    assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
    commonJs.set(path,outputText);
  }
  return commonJs.get(path);
}
function runtime(context){
  const signals=createRequire(file('solid-js/dist/solid.js'))('@solidjs/signals');
  const run=(rel,resolve)=>{
    const path=file(rel),module={exports:{}};
    new Script('(function(exports,require,module){\n'+compiled(path,readFileSync(path,'utf8'))+'\n})',{filename:rel}).runInContext(context)(module.exports,resolve,module);
    return module.exports;
  };
  const internal=run('solid-js/dist/internal.js',spec=>{
    if(spec==='solid-js')return browserSolid;
    assert.equal(spec,'@solidjs/signals');
    return signals;
  });
  return run('@solidjs/web/dist/web.js',spec=>{
    if(spec==='solid-js')return browserSolid;
    assert.equal(spec,'solid-js/internal');
    return internal;
  });
}

export function domView(source,{modules={}}={}){
  const document=createDocument();
  const context=createContext({document,queueMicrotask},{codeGeneration:{strings:false,wasm:false}});
  const web=runtime(context),cache=new Map();
  function load(path){
    if(cache.has(path))return cache.get(path).exports;
    if(Object.hasOwn(modules,path))return modules[path];
    assert.match(path,/^src\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?)$/,'No loader for '+path);
    const module={exports:{}};cache.set(path,module);
    const code=path.endsWith('x')?compileTsx(source,path,{generate:'dom'}):source.read(path);
    const {outputText,diagnostics}=ts.transpileModule(code,{fileName:path,reportDiagnostics:true,compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}});
    assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
    new Script('(function(exports,require,module){\n'+outputText+'\n})',{filename:path}).runInContext(context)(module.exports,spec=>{
      if(spec.startsWith('.'))return load(posix.normalize(posix.join(posix.dirname(path),spec)));
      if(Object.hasOwn(modules,spec))return modules[spec];
      if(spec==='@solidjs/web')return web;
      if(spec==='solid-js')return browserSolid;
      throw new Error('No module '+spec+' for '+path);
    },module);
    return module.exports;
  }
  function draw(make,read=treesOf){
    browserSolid.resetErrorHalt();
    const root=document.createElement('main');
    let dispose;
    try{
      browserSolid.createRoot(d=>{dispose=d;web.insert(root,make());});
      browserSolid.flush();
      return read(root.childNodes);
    }finally{
      try{dispose?.();browserSolid.flush();}catch{browserSolid.resetErrorHalt();}
    }
  }
  return {load,draw,document,web};
}

const isText=n=>n.nodeType===TEXT||n.nodeName==='#text';
const isComment=n=>n.nodeType===COMMENT||n.nodeName==='#comment';
export function treesOf(nodes){
  const out=[];
  for(const n of nodes){
    if(isComment(n))continue;
    if(isText(n)){
      const data=n.data??n.value;
      if(data==='')continue;
      if(typeof out.at(-1)==='string')out[out.length-1]+=data;else out.push(data);
    }else out.push(treeOf(n));
  }
  return out;
}
export function treeOf(n){
  const pairs=n.attributes instanceof Map?[...n.attributes]:(n.attrs??[]).map(a=>[a.name,a.value]);
  return {tag:n.localName??n.tagName,attrs:Object.fromEntries(pairs.sort(([a],[b])=>a<b?-1:a>b?1:0)),kids:treesOf(n.childNodes??[])};
}
export const htmlTrees=html=>treesOf(parseFragment(html).childNodes);
export const allNodes=nodes=>[...nodes].flatMap(n=>isText(n)||isComment(n)?[]:[n,...allNodes(n.childNodes??[])]);
