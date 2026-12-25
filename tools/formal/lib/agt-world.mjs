// Runs site modules with the pinned UI SDK and Solid browser builds in one VM page whose promises, timers and frames advance only on demand.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script, createContext } from 'node:vm';
import { ts } from './source.mjs';
import { compileTsx } from './ui-components.mjs';
import { createPage } from './agt-dom.mjs';

const modules=realpathSync(fileURLToPath(new URL('../node_modules',import.meta.url))),scripts=new Map(),resolved=new Map(),packages=new Map();
const conditions=['browser','import','default'];
const choose=x=>{
  if(typeof x==='string'||x===null||x===undefined)return x??undefined;
  for(const [k,v] of Object.entries(x))if(conditions.includes(k)){const r=choose(v);if(r)return r;}
  return undefined;
};
function packageAt(dir){
  if(!packages.has(dir)){
    const file=join(dir,'package.json');
    packages.set(dir,existsSync(file)?{dir,json:JSON.parse(readFileSync(file,'utf8'))}:null);
  }
  return packages.get(dir);
}
function owner(file){for(let d=dirname(file);;d=dirname(d)){const p=packageAt(d);if(p?.json.name)return p;if(dirname(d)===d)return null;}}
function resolve(spec,from){
  const key=spec+'\n'+from;
  if(resolved.has(key))return resolved.get(key);
  let file;
  if(spec.startsWith('.'))file=join(dirname(from),spec);
  else if(spec.startsWith('#')){const p=owner(from);file=join(p.dir,choose(p.json.imports[spec]));}
  else{
    const name=spec.split('/').slice(0,spec.startsWith('@')?2:1).join('/'),sub='.'+spec.slice(name.length);
    let dir;
    for(let d=dirname(from);;d=dirname(d)){
      const at=join(d,'node_modules',name);
      if(existsSync(join(at,'package.json'))){dir=realpathSync(at);break;}
      if(dirname(d)===d)throw new Error('No package '+name);
    }
    const {json}=packageAt(dir),table=json.exports;
    const target=table?choose(table[sub]??(sub==='.'?table:undefined)):json.module??json.main;
    assert(target,'No export '+spec);
    file=join(dir,target);
  }
  resolved.set(key,file);
  return file;
}
const commonJs=(code,name)=>ts.transpileModule(code,{fileName:name,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const wrap=(code,name)=>new Script('(function(exports,require,module){\n'+code+'\n})',{filename:name});
function library(file){
  if(!scripts.has(file))scripts.set(file,wrap(commonJs(readFileSync(file,'utf8'),file),file));
  return scripts.get(file);
}
const compiled=new Map();
function site(source,path){
  const text=source.read(path),key=path+'\n'+text;
  if(!compiled.has(key))compiled.set(key,wrap(commonJs(path.endsWith('x')?compileTsx(source,path,{generate:'dom'}):text,path),path));
  return compiled.get(key);
}

export function createWorld(source,{url,confirm,modules:given={},prepare=()=>{},globals={}}={}){
  const page=createPage({url,confirm}),errors=[];
  prepare(page.window);
  Object.assign(page.window,globals);
  const context=createContext(page.window,{codeGeneration:{strings:false,wasm:false},microtaskMode:'afterEvaluate'});
  page.window.agtStep=null;
  page.global(new Script('globalThis').runInContext(context));
  const turn=new Script('agtStep()'),root=join(modules,'..','lib','agt-world.mjs'),cache=new Map();
  const {promise,inside,lost}=new Script(`(()=>{
    const then=Promise.prototype.then,taken=new WeakSet(),open=[];
    Promise.prototype.then=function(a,b){taken.add(this);const p=then.call(this,a,b);then.call(p,undefined,e=>{open.push([p,e]);});return p;};
    return {promise:Promise,inside:f=>(...a)=>f(...a),lost:()=>open.splice(0).filter(([p])=>!taken.has(p)).map(([,e])=>e)};
  })()`).runInContext(context);
  const line=e=>String(e?.message??e).split('\n')[0];
  const tell=(type,more)=>{page.window.dispatchEvent(Object.assign(new page.window.Event(type,{cancelable:true}),more));};
  let telling=false;
  page.failing(error=>{errors.push(line(error));if(telling)return;telling=true;try{tell('error',{error,message:line(error)});}finally{telling=false;}});
  page.window.queueMicrotask=f=>{promise.resolve().then(inside(f)).catch(inside(e=>{errors.push(String(e?.message??e));}));};
  page.schedule(page.window.queueMicrotask);
  function step(f){
    let value;
    page.window.agtStep=()=>{
      try{value=f();}
      catch(e){errors.push(line(e));}
    };
    turn.runInContext(context);
    for(const reason of lost()){errors.push('unhandled '+line(reason));step(()=>tell('unhandledrejection',{reason}));}
    return value;
  }
  const keep=(key,script,require)=>{
    const module={exports:{}};cache.set(key,module);
    script.runInContext(context)(module.exports,require,module);
    return module.exports;
  };
  function lib(spec,from){
    if(Object.hasOwn(given,spec))return given[spec];
    const file=resolve(spec,from);
    if(cache.has(file))return cache.get(file).exports;
    return keep(file,library(file),s=>lib(s,file));
  }
  function load(path){
    if(Object.hasOwn(given,path))return given[path];
    if(cache.has(path))return cache.get(path).exports;
    if(path.endsWith('.css'))return {};
    if(path.endsWith('.json'))return JSON.parse(source.read(path));
    return keep(path,site(source,path),s=>s.startsWith('.')?load(posix.normalize(posix.join(posix.dirname(path),s))):lib(s,root));
  }
  const settle=(rounds=3)=>{
    for(let i=0;i<rounds;i++){
      if(cache.has(resolve('solid-js',root)))step(()=>lib('solid-js',root).flush());
      for(const f of page.frames())step(f);
      step(()=>{});
    }
  };
  const advance=ms=>{
    const end=page.now+ms;
    for(let f=page.due(end);f;f=page.due(end)){step(f);settle(1);}
    page.reach(end);settle(1);
  };
  const outcome=start=>{
    const seen={state:'pending',value:undefined};
    step(()=>{promise.resolve(start()).then(inside(v=>{seen.state='done';seen.value=v;}),inside(e=>{seen.state='failed';seen.value=String(e?.message??e);}));});
    return seen;
  };
  const wait=(seen,most=40)=>{for(let i=0;i<most&&seen.state==='pending';i++){settle(1);advance(20);}return seen;};
  return {page,window:page.window,document:page.document,log:page.log,errors,Promise:promise,inside,step,settle,advance,outcome,wait,
    load:path=>step(()=>load(path)),sdk:spec=>step(()=>lib(spec,root)),inner:(name,file)=>step(()=>lib('./'+file,join(owner(resolve(name,root)).dir,'package.json')))};
}
