// A page, a promise queue and a module runner for synchronous replays of the code that every visit loads first.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { Script, createContext } from 'node:vm';
import { ts } from './source.mjs';
import { selector } from './sta-replay.mjs';

const AFTER=['th','en'].join('');
export function promises(limit=20000){
  const jobs=[],open=new Set(),unhandled=[];
  const step=(run,value,done,fail)=>jobs.push(()=>{let x;try{x=run(value);}catch(e){fail(e);return;}done(x);});
  class Later{
    #state='pending';#value;#waiting=[];#handled=false;
    constructor(executor){
      let used=false;
      const settle=(state,value)=>{
        this.#state=state;this.#value=value;
        if(state==='rejected'&&!this.#handled)open.add(this);
        for(const f of this.#waiting.splice(0))f();
      };
      const reject=e=>{if(used)return;used=true;settle('rejected',e);};
      const resolve=x=>{
        if(used)return;used=true;
        if(x===this){settle('rejected',new TypeError('A promise cannot resolve to itself'));return;}
        let then;
        try{then=x!==null&&(typeof x==='object'||typeof x==='function')?x.then:undefined;}catch(e){settle('rejected',e);return;}
        if(typeof then!=='function'){settle('fulfilled',x);return;}
        jobs.push(()=>{
          let once=false;
          const first=f=>v=>{if(once)return;once=true;f(v);};
          const inner=v=>{used=false;resolve(v);},outer=e=>{used=false;reject(e);};
          try{then.call(x,first(inner),first(outer));}catch(e){first(outer)(e);}
        });
      };
      try{executor(resolve,reject);}catch(e){reject(e);}
    }
    [AFTER](yes,no){
      this.#handled=true;open.delete(this);
      return new Later((done,fail)=>{
        const go=()=>{
          if(this.#state==='fulfilled')step(typeof yes==='function'?yes:v=>v,this.#value,done,fail);
          else step(typeof no==='function'?no:e=>{throw e;},this.#value,done,fail);
        };
        if(this.#state==='pending')this.#waiting.push(go);else go();
      });
    }
    catch(no){return this.then(undefined,no);}
    finally(f){return this.then(v=>Later.resolve(f()).then(()=>v),e=>Later.resolve(f()).then(()=>{throw e;}));}
    peek(){return {state:this.#state,value:this.#value};}
    static resolve(x){return x instanceof Later?x:new Later(done=>done(x));}
    static reject(e){return new Later((_,fail)=>fail(e));}
    static all(list){
      return new Later((done,fail)=>{
        const out=[],items=[...list];
        let left=items.length;
        if(!left){done(out);return;}
        items.forEach((x,i)=>{let once=false;Later.resolve(x).then(v=>{if(once)return;once=true;out[i]=v;if(--left===0)done(out);},fail);});
      });
    }
  }
  function run(){
    for(let n=0;jobs.length;n++){if(n>limit)throw new Error('The promise queue does not end');jobs.shift()();}
    for(const p of open)unhandled.push(p.peek().value);
    open.clear();
  }
  function deferred(){let done,fail;const promise=new Later((a,b)=>{done=a;fail=b;});return {promise,done,fail};}
  return {Later,run,deferred,unhandled};
}

const chosen=new Map();
const match=(node,text)=>{
  if(text===':focus-visible')return node.page.ring&&node.page.active===node;
  if(!chosen.has(text))chosen.set(text,selector(text));
  return chosen.get(text)(node);
};
class Target{
  constructor(page){this.page=page;this.listeners=[];}
  addEventListener(type,run,options,...more){
    const o=typeof options==='boolean'?{capture:options}:{...options};
    this.page.log.push(['listen',this.label??'',type,{capture:!!o.capture,once:!!o.once,passive:!!o.passive,signal:!!o.signal},...more]);
    this.listeners.push({type,run,o});
  }
  removeEventListener(type,run){this.listeners=this.listeners.filter(l=>l.type!==type||l.run!==run);}
}
class Node extends Target{}
class Text extends Node{constructor(page,text){super(page);this.text=text;this.parent=null;}}
class Element extends Node{
  constructor(page,tag,attrs,kids){super(page);this.tag=tag;this.attrs=attrs;this.parent=null;this.kids=[];for(const k of kids)this.add(k);}
  add(k){k.parent=this;this.kids.push(k);}
  get label(){return this.attrs.id?'#'+this.attrs.id:this.tag;}
  get classes(){return (this.attrs.class??'').split(/\s+/).filter(Boolean);}
  get id(){return this.attrs.id??'';}
  get parentElement(){return this.parent;}
  get classList(){return {contains:c=>this.classes.includes(c)};}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return Object.hasOwn(this.attrs,k);}
  matches(text){return match(this,text);}
  closest(text){for(let n=this;n instanceof Element;n=n.parent)if(n.matches(text))return n;return null;}
  contains(n){for(;n;n=n.parent)if(n===this)return true;return false;}
  all(){return this.kids.flatMap(k=>k instanceof Element?[k,...k.all()]:[]);}
  querySelectorAll(text){return this.all().filter(n=>n.matches(text));}
  querySelector(text){return this.querySelectorAll(text)[0]??null;}
  remove(){this.page.log.push(['remove',this.label]);const at=this.parent?.kids.indexOf(this)??-1;if(at>=0)this.parent.kids.splice(at,1);this.parent=null;}
  focus(...options){this.page.log.push(['focus',this,...options]);this.page.active=this;}
  getBoundingClientRect(){const {top,height}=this.page.place(this);return {top,height,bottom:top+height};}
  getClientRects(){return this.page.hidden(this)?[]:[this.getBoundingClientRect()];}
  get textContent(){return this.kids.map(k=>k.text??k.textContent).join('');}
}
class HTMLElement extends Element{
  get hidden(){return this.hasAttribute('hidden');}
  set hidden(on){if(on)this.attrs.hidden='';else delete this.attrs.hidden;}
}
class HTMLButtonElement extends HTMLElement{}
class HTMLDetailsElement extends HTMLElement{
  get open(){return this.hasAttribute('open');}
  set open(on){this.page.log.push(['open',this.label,!!on]);if(on)this.attrs.open='';else delete this.attrs.open;}
}
class HTMLAnchorElement extends HTMLElement{
  get url(){return new URL(this.attrs.href,this.page.base);}
  get href(){return this.url.href;}
  get origin(){return this.url.origin;}
  get pathname(){return this.url.pathname;}
  get hash(){return this.url.hash;}
  get target(){return this.attrs.target??'';}
  get search(){return this.url.search;}
  set search(text){this.page.log.push(['search',this,text]);const u=this.url;u.search=text;this.attrs.href=u.href;}
}
const kinds={a:HTMLAnchorElement,button:HTMLButtonElement,details:HTMLDetailsElement};
const plain=x=>x===null||x===undefined?x:JSON.parse(JSON.stringify(x));

export class Store{
  constructor(values={},faults=[]){this.values={...values};this.faults=new Set(faults);this.log=[];}
  try(kind){if(this.faults.has(kind))throw new Error('Storage refuses '+kind);}
  getItem(k,...more){this.log.push(['get',k,...more]);this.try('get');return this.values[k]??null;}
  setItem(k,v,...more){this.log.push(['set',k,v,...more]);this.try('set');this.values[k]=String(v);}
  removeItem(k,...more){this.log.push(['remove',k,...more]);this.try('remove');delete this.values[k];}
}

export function page({address='https://station.test/',base='/',state=null,navigation='navigate',ready='complete',height=800,html={},local=new Store(),session=new Store(),
  now=1000,observer=true,queue=promises(),modelContext}={}){
  const w={log:[],active:null,ring:false,frames:[],timers:[],warnings:[],localStorage:local,sessionStorage:session,now,scroll:0,limit:Infinity,queue,observers:[],at:()=>({top:0,height:0}),hidden:()=>false,snap:y=>y,ready};
  const url=new URL(address);
  w.url=url;w.base=new URL(base,url).href;
  w.place=node=>{const {top,height}=w.at(node);return {top:top-w.scroll,height};};
  const el=(tag,attrs={},...kids)=>new (kinds[tag]??HTMLElement)(w,tag,{...attrs},kids.map(k=>typeof k==='string'?new Text(w,k):k));
  const body=el('body'),root=el('html',html,body);
  w.active=body;w.body=body;w.root=root;w.el=el;
  w.set=(...nodes)=>{body.kids=[];for(const n of nodes)body.add(n);return nodes[0];};
  const document=new Target(w);
  Object.assign(document,{label:'document',documentElement:root,body,
    querySelector:text=>root.querySelector(text),querySelectorAll:text=>root.querySelectorAll(text),getElementById:id=>[root,...root.all()].find(n=>n.id===id)??null,
    fonts:{ready:queue.Later.resolve(null)}});
  Object.defineProperty(document,'activeElement',{get:()=>w.active});
  Object.defineProperty(document,'readyState',{get:()=>w.ready});
  if(modelContext!==undefined)document.modelContext=modelContext;
  w.document=document;
  const window=new Target(w);window.label='window';w.window=window;
  const location={get href(){return url.href;},get pathname(){return url.pathname;},get search(){return url.search;},get hash(){return url.hash;},get origin(){return url.origin;}};
  w.location=location;
  const history={state:plain(state),replaceState(next,title,to,...more){w.log.push(['replaceState',plain(next),title,to===undefined?undefined:String(to),...more]);history.state=plain(next);if(to!==undefined&&to!==null)url.href=new URL(String(to),w.base).href;}};
  w.history=history;
  const scrollBy=(...args)=>{w.log.push(['scrollBy',...args.map(plain)]);w.scroll=w.snap(Math.max(0,Math.min(w.limit,w.scroll+args[0].top)));};
  class IntersectionObserver{
    constructor(run,options){this.run=run;this.options=options;this.seen=[];this.live=true;w.observers.push(this);}
    observe(n,...more){w.log.push(['observe',n,...more]);this.seen.push(n);}
    unobserve(n){w.log.push(['unobserve',n]);this.seen=this.seen.filter(x=>x!==n);}
    disconnect(){w.log.push(['disconnect']);this.live=false;this.seen=[];}
  }
  const globals={document,location,history,Node,Element,HTMLElement,HTMLAnchorElement,HTMLButtonElement,HTMLDetailsElement,URL,URLSearchParams,AbortController,Promise:queue.Later,
    addEventListener:(...a)=>window.addEventListener(...a),innerHeight:height,scrollBy,performance:{getEntriesByType:kind=>kind==='navigation'&&navigation?[{type:navigation}]:[]},
    requestAnimationFrame:f=>{w.frames.push(f);return w.frames.length;},setTimeout:(f,ms)=>{w.timers.push({run:f,ms,due:w.now+ms});return w.timers.length;},
    Date:{now:()=>w.now},console:{warn:(...a)=>w.warnings.push(a)}};
  if(observer)globals.IntersectionObserver=IntersectionObserver;
  for(const name of ['localStorage','sessionStorage'])Object.defineProperty(globals,name,{enumerable:true,get(){w[name].try('open');return w[name];}});
  globals.window=globals;
  w.globals=globals;
  w.fire=(type,target,data={})=>{
    const event={type,target,defaultPrevented:false,button:0,detail:0,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...data,
      preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;}};
    const path=[];
    if(target!==window){for(let n=target;n;n=n.parent)path.push(n);path.push(document);}
    path.push(window);
    const visit=(node,capture)=>{
      if(event.stopped)return;
      for(const l of node.listeners.slice()){
        if(l.type!==type||(node!==target&&!!l.o.capture!==capture)||l.o.signal?.aborted||!node.listeners.includes(l))continue;
        if(l.o.once)node.listeners=node.listeners.filter(x=>x!==l);
        event.currentTarget=node;l.run.call(node,event);
      }
    };
    for(const node of [...path].reverse())if(node!==target)visit(node,true);
    visit(target,true);
    for(const node of path)if(node!==target)visit(node,false);
    return event;
  };
  w.frame=()=>{for(const f of w.frames.splice(0))f(w.now);};
  w.pass=ms=>{w.now+=ms;for(const t of w.timers.filter(t=>t.due<=w.now))t.run();w.timers=w.timers.filter(t=>t.due>w.now);};
  w.of=(...names)=>w.log.filter(([k])=>names.includes(k));
  return w;
}

const builds=new WeakMap();
function build(source,path){
  if(!builds.has(source))builds.set(source,new Map());
  const made=builds.get(source);
  if(!made.has(path)){
    const tree=source.tree(path),text=source.tracer?source.tracer.instrument(source.tracer.tree(path)):tree.getFullText();
    const {outputText,diagnostics}=ts.transpileModule(text,{fileName:path,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2016,module:ts.ModuleKind.CommonJS,esModuleInterop:true}});
    assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
    const own=new Set(tree.statements.flatMap(n=>n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)?[]:ts.isFunctionDeclaration(n)?[n.name.text]:ts.isVariableStatement(n)?n.declarationList.declarations.map(d=>d.name.getText()):[]));
    made.set(path,new Script('(function(exports,require){"use strict";\n'+outputText+'\nexports.own={'+[...own].map(n=>'get '+n+'(){return '+n+';}').join(',')+'};\n})',{filename:path}));
  }
  return made.get(path);
}
export function realm(source,globals,stubs={}){
  if(source.tracer)Object.defineProperties(globals,Object.getOwnPropertyDescriptors(source.tracer.globals));
  const context=createContext(globals,{codeGeneration:{strings:false,wasm:false}}),cache=new Map();
  function load(path){
    if(Object.hasOwn(stubs,path))return typeof stubs[path]==='function'?stubs[path]():stubs[path];
    if(cache.has(path))return cache.get(path);
    const exports={};cache.set(path,exports);
    build(source,path).runInContext(context)(exports,name=>load(posix.join(posix.dirname(path),name)));
    return exports;
  }
  return {load,context};
}
export const flagged=(t,name,ok)=>t.bool(name,String(!!ok));
export const attempt=f=>{try{return f();}catch(e){return {error:String(e?.message??e)};}};
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const cases=(...lists)=>lists.reduce((rows,list)=>rows.flatMap(r=>list.map(x=>[...r,x])),[[]]);
