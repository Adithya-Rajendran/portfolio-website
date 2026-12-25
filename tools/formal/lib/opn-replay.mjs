// Replay worlds for the page opening: promises under control, page elements with events, the pinned router, the mounted page and the whole start of the shell.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { posix } from 'node:path';
import { ts, fn, all, parse, method, fragment } from './source.mjs';
import { createView, kids, browserSolid as solid } from './ui-components.mjs';
import { shielded } from './ovl-kit.mjs';
import { selector, below, plain, textOf, limited } from './sta-replay.mjs';

const BEFORE=/^(?:view|originalPath|detail|search)$/;

export function turns(){
  const tasks=[],made=[],unhandled=[];
  class Later{
    constructor(run){
      this.state='pending';this.waiting=[];this.handled=false;made.push(this);
      const settle=(state,value)=>{
        if(this.state!=='pending')return;
        this.state=state;this.value=value;
        for(const f of this.waiting.splice(0))tasks.push(f);
      };
      let decided=false;
      const reject=e=>{if(!decided){decided=true;settle('rejected',e);}};
      const resolve=v=>{
        if(decided)return;
        decided=true;
        if(v&&typeof v.then==='function')tasks.push(()=>v.then(x=>settle('fulfilled',x),e=>settle('rejected',e)));
        else settle('fulfilled',v);
      };
      try{run(resolve,reject);}catch(e){reject(e);}
    }
    then(ok,fail){ // eslint-disable-line unicorn/no-thenable
      this.handled=true;
      return new Later((yes,no)=>{
        const go=()=>{
          const f=this.state==='fulfilled'?ok:fail;
          if(typeof f!=='function')return this.state==='fulfilled'?yes(this.value):no(this.value);
          try{yes(f(this.value));}catch(e){no(e);}
        };
        if(this.state==='pending')this.waiting.push(go);else tasks.push(go);
      });
    }
    catch(fail){return this.then(undefined,fail);}
    static resolve(v){return v instanceof Later?v:new Later(yes=>yes(v));}
    static reject(e){return new Later((_,no)=>no(e));}
    static all(list){return new Later((yes,no)=>{const out=[];let left=list.length;if(!left)yes(out);list.forEach((v,i)=>Later.resolve(v).then(x=>{out[i]=x;if(--left===0)yes(out);},no));});}
  }
  return {Promise:Later,unhandled,run(){
    for(let i=0;tasks.length;i++){if(i>2000)throw new Error('Promises never settle');tasks.shift()();}
    for(const p of made)if(p.state==='rejected'&&!p.handled){p.handled=true;unhandled.push(p.value);}
  }};
}

export class Elem{
  constructor(tag,attrs={},children=[]){
    this.tag=tag;this.attrs=attrs;this.classes=(attrs.class??'').split(' ').filter(Boolean);this.parent=null;this.kids=[];this.listeners=[];this.log=[];
    for(const c of children){c.parent=this;this.kids.push(c);}
  }
  get connected(){return !!this.parent;}
  querySelectorAll(q){return below(this).filter(selector(q));}
  querySelector(q){return this.querySelectorAll(q)[0]??null;}
  removeAttribute(k){this.log.push(k);delete this.attrs[k];}
  remove(){if(this.parent)this.parent.kids.splice(this.parent.kids.indexOf(this),1);this.parent=null;}
  addEventListener(type,f){if(!this.listeners.some(l=>l[0]===type&&l[1]===f))this.listeners.push([type,f]);}
  removeEventListener(type,f){this.listeners=this.listeners.filter(l=>l[0]!==type||l[1]!==f);}
  fire(type,target=this){for(const [k,f] of this.listeners.slice())if(k===type)f({type,target});}
}
export function frames(){
  const w={asked:[],cancelled:[]};
  let id=40;
  w.globals={requestAnimationFrame:f=>{id+=3;w.asked.push([id,f]);return id;},cancelAnimationFrame:n=>{w.cancelled.push(n);w.asked=w.asked.filter(([i])=>i!==n);}};
  w.run=()=>{for(const [,f] of w.asked.splice(0))f(16);};
  return w;
}

let compiled;
const routerFile=new URL('../node_modules/@solidjs/router/dist/index.js',import.meta.url);
export const routerVersion=()=>JSON.parse(readFileSync(new URL('../package.json',routerFile),'utf8')).version;
export function routerPackage({origin='http://station.test',path='/'}={}){
  compiled??=new Script('(function(exports,require){\n'+ts.transpileModule(readFileSync(routerFile,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText+'\n})',{filename:'router.js'});
  const page={listeners:[],delegated:[],errors:[],claims:0};
  class Node{}
  const document={baseURI:origin+path,addEventListener:(k,f)=>page.listeners.push([k,f]),removeEventListener:(k,f)=>{page.listeners=page.listeners.filter(l=>l[0]!==k||l[1]!==f);}};
  const location={origin,href:origin+path};
  const web={isServer:false,hasServerLinkState:()=>false,registerElementClaim:()=>{page.claims++;return ()=>{page.claims--;};},setLinkClaim(){},delegateEvents:e=>page.delegated.push(...e),dispatchAsInteraction:(_,f)=>f(),
    getRequestEvent:()=>undefined,hasFlashCookie:()=>false,isServerFunction:()=>false,createComponent:solid.createComponent,memo:f=>solid.createMemo(()=>f(),{sync:true})};
  const context=createContext({URL,URLSearchParams,document,window:{location,document,scrollTo(){}},location,Node,console:{error:(...a)=>page.errors.push(a.join(' ')),warn:(...a)=>page.errors.push(a.join(' '))},
    setTimeout:f=>f(),clearTimeout(){},setInterval:()=>0,clearInterval(){},queueMicrotask,Promise,Error},{codeGeneration:{strings:false,wasm:false}});
  const exports={};
  compiled.runInContext(context)(exports,spec=>{
    if(spec==='solid-js')return solid;
    if(spec==='@solidjs/web')return web;
    assert.equal(spec,'@solidjs/web/server-functions');
    return {subscribeFlightData:()=>()=>{}};
  });
  page.link=(href,attrs={})=>{
    const a=Object.assign(new Node(),{nodeName:'A',href:new URL(href,document.baseURI).href,target:attrs.target??'',hasAttribute:k=>Object.hasOwn(attrs,k),getAttribute:k=>attrs[k]??null});
    const event={button:0,metaKey:false,altKey:false,ctrlKey:false,shiftKey:false,defaultPrevented:false,composedPath:()=>[a],target:a,preventDefault(){this.defaultPrevented=true;}};
    for(const [k,f] of page.listeners.slice())if(k==='click')f(event);
    return event.defaultPrevented;
  };
  return {router:exports,page};
}

export const Dynamic=props=>solid.createMemo(()=>{const C=props.component;return C?solid.untrack(()=>C(props)):undefined;},{sync:true});

const WORDS='  The $& <b>3D</b> station did not LOAD. ';
export function opened(source,{broken={},room={},reader={},saveData=false,reading=false,page=true,agent=true,address='/blog/a-post/?q=1#part',throwing,shell}={}){
  const errors=[],log=[],clock=turns(),anim=frames(),step=f=>shielded(errors,f),limit=limited(4000),idle=[],w={broken:{...broken}};
  const files={'src/app/ui/Progress.tsx':'progress','src/app/components/Offer.tsx':'offer','src/app/reader/Reader.tsx':'reader','src/app/reader/views.ts':'views','src/app/ui/Agent.tsx':'agent','src/app/routes/Router.tsx':'router'};
  let view,made,kept;
  const pack=()=>made??=routerPackage({path:address}),past=()=>kept??=pack().router.memoryHistory(address);
  const element=(tag,props,...children)=>{const n=view.renderer.createElement(tag,props);for(const c of children)view.renderer.insert(n,c,null);return n;};
  const parts={
    progress:{Progress:p=>element('div',{class:'ui bar',role:'progressbar'},()=>p.label)},
    offer:{Offer:p=>element('button',{id:'stepin',onClick:()=>p.ask.accept()},()=>p.ask.room)},
    reader:{Reader:()=>element('div',{id:'reader',class:'frame'})},
    views:{viewFor:path=>{log.push('view '+path);return w.broken.article?clock.Promise.reject(new TypeError('no article')):clock.Promise.resolve({});}},
    agent:{start:()=>{log.push('agent start');return ()=>log.push('agent stop');}},
  };
  const old={failed:undefined,removed:0,remove(){this.removed++;log.push('old loader removed '+(tree()&&find('loader',true)?'after':'before'));}};
  const document=shell?Object.assign(shell.document,{getElementById:id=>shell.elements[id]??(id==='page'?null:find(id))}):{documentElement:{classList:{contains:c=>c==='reading'&&reading}},getElementById:id=>find(id),querySelector:()=>null,querySelectorAll:()=>[]};
  const modules={
    'solid-js':limit.module,
    '@solidjs/web':{Dynamic,render(ui,root){
      const m=view.mount(()=>{const body=view.renderer.createElement('main');view.renderer.insert(body,ui());return body;});
      root.push(m.value);w.root=m.value;return ()=>{m.dispose();w.root=undefined;};
    }},
    'src/app/components/Hud.tsx':{Hud:()=>element('hud')},'src/app/components/Bar.tsx':{Bar:()=>element('bar')},
    'src/app/components/Picks.tsx':{Picks:p=>{w.mirror=p.mirror;return element('picks');},quietMarks:()=>'quiet'},'src/app/contact/region.tsx':{ContactRegion:()=>element('contact')},
  };
  let real;
  for(const [path,name] of Object.entries(files))Object.defineProperty(modules,path,{enumerable:true,get(){
    log.push('import '+name);
    if(w.broken[name])throw new TypeError('no '+name);
    if(name!=='router')return parts[name];
    if(throwing)return {addressRouter:throwing};
    return real??=createView(source,{modules:{'solid-js':solid,'@solidjs/router':pack().router},globals}).load(path);
  }});
  const globals={Promise:clock.Promise,Error,document,URL,URLSearchParams,navigator:{connection:{saveData}},location:{pathname:'/first/'},setInterval:()=>1,clearInterval(){},Date:{now:()=>0},...anim.globals,getComputedStyle:()=>({visibility:'hidden'}),
    requestIdleCallback:f=>idle.push(f),console:{warn:(...a)=>log.push('warn '+a.join(' ')),error:(...a)=>log.push('error '+a.join(' '))}};
  view=createView(source,{modules,globals});
  const {store}=view.load('src/engine/readable.ts'),main=view.load('src/app/main.tsx');
  const values=Object.fromEntries(['focused','picks','pointed','gliding','wideAtRest','hintTurnDone','contact','view'].map(k=>[k,store(null)]));
  values.room=store({id:null,status:'loading',progress:.25,label:'  Lighting $& the LAMPS ',...room});values.reader=store({state:'closed',url:null,...reader});
  const ticks=new Set(),station={...values,onFrame:f=>{ticks.add(f);return ()=>ticks.delete(f);},setActive:on=>log.push('active '+on)};
  const tree=()=>w.root&&plain(w.root);
  const node=id=>{const t=tree();return t&&below(t).find(n=>n.attrs.id===id);};
  function find(id,mounted=false){
    if(id==='page')return page?{}:null;
    const n=node(id);
    if(!mounted&&id==='loader'&&!old.removed)return Object.assign(old,{dataset:{get failed(){return old.failed;},set failed(v){old.failed=v;}}});
    return n?{dataset:{get failed(){return n.attrs['data-failed'];},set failed(v){raw(id).props['data-failed']=v;}},n}:null;
  }
  const bootTree=source.tree('src/app/shell/boot.ts'),holder={layer:null};
  const boot=fragment([fn(bootTree,'fail')],['fail','state'],{document,window:{stationPlain:why=>log.push('plain '+why)},console:{error:(...a)=>log.push('error '+a.join(' '))},holder,
    cancelEntry:()=>log.push('cancel'),readerPort:{finishJump(){}},keepPassage(){},st:station,failureWords:()=>WORDS,showFailure:()=>log.push('show failure'),coverFailure:()=>log.push('cover failure')},
    'let failed=false;const state=()=>failed;let layer={fail:m=>holder.layer.fail(m)};');
  const heard=[];
  const sink={attach:f=>{log.push('router attached');w.write=f;},arrived:a=>{heard.push(a);}};
  const content={agent:{enabled:agent},reader:{label:' What is READ '},rooms:{}};
  const mounted=holder.layer=shell?null:step(()=>main.mount([],{station,page:{content,fail:boot.fail},demo:null,content,addresses:sink,get history(){return past();}}));
  const settle=()=>{for(let i=0;i<4;i++){step(()=>view.flush());step(()=>clock.run());step(()=>view.flush());}for(const e of clock.unhandled.splice(0)){log.push('unhandled '+(e?.message??e));if(!shell)boot.fail('ERROR: '+(e?.message??e));}step(()=>view.flush());};
  const look=()=>{
    const one=id=>node(id),l=one('loader'),t=tree();
    return {loader:!!l,done:!!l?.classes.includes('done'),failed:l?.attrs['data-failed'],hidden:l?.attrs['aria-hidden'],words:one('what')&&textOf(one('what')),offer:!!one('stepin'),
      bar:t?below(t).filter(n=>n.classes.includes('bar')).map(n=>n.classes.includes('ui')?'ui':n.attrs.role??'empty').join():'',reader:one('reader')?.classes.includes('frame')?'frame':one('reader')?'host':'none',order:t?t.kids.map(k=>k.attrs?.id??k.tag).join(' '):''};
  };
  const raw=(id,x=w.root)=>{if(!x||typeof x!=='object')return undefined;if(x.props?.id===id)return x;for(const k of kids(x)){const n=raw(id,k);if(n)return n;}return undefined;};
  return Object.assign(w,{view,document,globals,clock,step,mount:options=>holder.layer=main.mount([],options),errors,log,mounted,raw,Promise:clock.Promise,values,station,settle,look,heard,boot,old,
    first(){settle();return look();},
    frame(){step(()=>{for(const f of Array.from(ticks))f(0);});settle();},
    idle(){step(()=>{for(const f of idle.splice(0))f();});settle();},
    set(name,v){step(()=>values[name].set(v));settle();},
    call(f){const v=step(f);settle();return v;},
    click(){const n=node('stepin');step(()=>n?.attrs.onClick?.());settle();},
    end(){step(()=>mounted?.dispose());settle();},ticks,anim});
}
const run=(text,globals)=>new Script(ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2015,module:ts.ModuleKind.None}}).outputText).runInContext(createContext(globals));
const listed=(tree,names)=>tree.statements.filter(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>names.test(d.name.getText()))).map(n=>n.getText()).join('\n');
export function inlineScript(source){
  const html=source.read('index.html'),start=html.indexOf('<script>')+8;
  return parse('index.html',html.slice(start,html.indexOf('</script>',start))).statements[0];
}

export function visited(source,{path='/experience/',hash='',scrolled=false,article=false,broken,dead}={}){
  const log=[],watchers=[],listeners=[],lost=[],shellFile='src/app/shell/boot.ts',content=JSON.parse(source.read('public/content.json'));
  let name='station',entry=null,arrive,refuse,open=false,own=article;
  const html={get className(){return name;},set className(v){name=v;for(const f of watchers)f();},classList:{contains:c=>name.split(' ').includes(c)},hasAttribute:()=>false,removeAttribute(){},toggleAttribute(){}};
  const reasons=['gl','load'].map(why=>({dataset:{why},hidden:why==='load',textContent:' It did not '+why+'. '})),elements={
    transit:Object.assign(new Elem('div',{id:'transit'}),{remove(){elements.transit=null;}}),leave:{hidden:false,remove(){elements.leave=null;}},app:[],scene:{addEventListener:(k,f)=>{if(k==='webglcontextlost')lost.push(f);}},
    nogl:{hidden:true,querySelectorAll:()=>reasons,classList:{add(){}},focus(){}},page:{prepend(n){this.first=n;}}};
  const document={documentElement:html,activeElement:null,body:{classList:{toggle(){}},children:[]},querySelectorAll:()=>[],querySelector:q=>q==='#nogl [data-why="load"]'?reasons[1]:q.startsWith('#page article.post')&&own?{}:null};
  const x=opened(source,{broken,room:{id:null,status:'loading',progress:.2,label:'Lighting'},shell:{document,elements}});
  const location={pathname:path,search:'',hash,origin:'http://station.test',href:'http://station.test'+path+hash,replace:u=>log.push('go '+u),reload:()=>log.push('reload')},window={history:{scrollRestoration:'auto'}};
  const globals={...x.globals,window,location,URL,URLSearchParams,AbortController,HTMLButtonElement:class{},navigator:{},innerHeight:900,scrollY:scrolled?500:0,scrollTo(){},addEventListener:(k,f)=>listeners.push([k,f]),removeEventListener(){},
    MutationObserver:class{constructor(f){this.f=f;}observe(){watchers.push(this.f);}},console:{warn:m=>log.push('warn '+m),error:m=>log.push('error '+m)}};
  const early=inlineScript(source),plainly=all(early,n=>ts.isBinaryExpression(n)&&n.left.getText()==='window.stationPlain')[0];
  run('const html=document.documentElement;'+listed(early,BEFORE)+'\n'+plainly?.getText()+';',globals);
  window.stationStarted=true;globals.stationPlain=window.stationPlain;
  const reads=run('({'+method(source.tree('src/engine/room/picks.ts'),'reads').getText()+'})',{});
  Object.assign(reads,{k:{reader:{},drone:null,volumes:[]}});
  const station=Object.assign(x.station,{debug:{},turn:null,previewRead(){},setView:v=>log.push('view '+v),reads:url=>open&&reads.reads(url),readAt:url=>{log.push('read '+url);return true;},focus(){},back(){},start(){},dispose(){},
    enter:(id,o)=>{log.push('enter '+id);return new x.Promise((ok,no)=>{entry={id,ok,no,signal:o.signal};});}});
  const stubs={
    'src/content/locations.ts':{exhibit(){},linkedModel(){}},'src/content/reading-place.ts':{keepPassage(){}},'src/content/site.js':{furnish(){}},'src/engine/dev.js':{DEV:false,params:()=>new URLSearchParams()},
    'src/flight/transit.ts':{connectDoors(){},land:()=>null,openingNote(){},selectedModel(){},transit(){}},'src/engine/station.ts':{createStation:()=>{if(!dead)return station;log.push('three.js throws');throw new TypeError("Cannot read properties of null (reading 'precision')");}},
    'src/app/reader/port.ts':{readerPort:{setFollow(){},setTitled(){},finishJump(){},scrollTo(){},jump(){},place:()=>null}},'src/app/routes/history.ts':{savedReading:()=>null,savedStop:()=>null,saveReading(){},stationHistory:()=>({get:()=>path+hash,set(){},init:()=>()=>{}})},
    'src/app/shell/input.ts':{wireInput:()=>({size(){},turning(){}})},'src/app/shell/keys.ts':{wireKeys(){}},'src/app/shell/lobby.ts':{exposeLobby(){}},'src/app/shell/opening.ts':{startRoom:()=>log.push('start')}};
  const cache={},context=createContext(globals),load=file=>{
    if(stubs[file])return stubs[file];
    if(cache[file])return cache[file];
    const exports=cache[file]={},text=ts.transpileModule(source.read(file),{compilerOptions:{target:ts.ScriptTarget.ES2015,module:ts.ModuleKind.CommonJS}}).outputText;
    new Script('(function(exports,require){'+text+'\n})',{filename:file}).runInContext(context)(exports,spec=>load(posix.normalize(posix.join(posix.dirname(file),spec))));
    return exports;
  };
  const entryTree=source.tree('src/main.js'),onLoss=all(fn(entryTree,'hasWebGL2'),ts.isArrowFunction)[0];
  lost.push(run(listed(entryTree,/^(?:original|article|hasArticle)$/)+'\n('+onLoss.getText()+')',{...globals,document,stayPlain:load('src/app/shell/plain.ts').stayPlain,readHere:()=>log.push('leave for the reading page')}));
  const layer=new x.Promise((ok,no)=>{refuse=()=>no(new TypeError('no layer'));arrive=()=>ok({mount:(_,options)=>{log.push('mount');return x.mount({...options,station});}});});
  const lose=()=>{for(const f of lost.splice(0))f();};
  if(dead==='script'){x.step(lose);x.settle();}
  x.step(()=>{load(shellFile).boot(x.Promise.resolve([content,{posts:article?[{url:path,title:'T'}]:[],projects:[]}]),layer,x.Promise.resolve(null)).then(()=>log.push('booted'),e=>log.push('stopped '+(e?.message??e)));if(dead==='data')lose();});
  x.settle();
  const did=f=>()=>{x.step(f);x.settle();};
  return {log,errors:x.errors,layer:did(()=>arrive()),noLayer:did(()=>refuse()),take(){own=false;},read:did(()=>x.values.reader.set({state:'scanning',url:'/blog/b/'})),lose:did(lose),
    ready:did(()=>{open=true;x.values.room.set({id:entry.id,status:'ready',progress:1,label:'Lighting'});entry.ok();}),
    broken:did(()=>entry.no(new TypeError('no room data'))),
    look:()=>({mode:name,note:!elements.nogl.hidden&&elements.page.first===elements.nogl&&!reasons[1].hidden&&reasons[0].hidden,mark:document.getElementById('loader')?.dataset.failed??'',lifted:x.look().done,way:!!elements.leave,offer:!!x.look().offer,cancelled:!!entry?.signal?.aborted,trace:log.filter(l=>/^(?:view|read|start|go|leave|stopped)/.test(l)).join()}),
    end(){x.step(()=>x.view.flush());}};
}

export function enteredLost(source,software){
  const tree=source.tree('src/engine/station.ts'),clock=turns(),log=[],errors=[],noop=()=>{},poll={poll:noop},place={copy:noop};
  const text=['warm','enter'].map(n=>fn(tree,n).getText()).join('\n');
  const world={Promise:clock.Promise,performance:{now:()=>0},console:{warn:m=>log.push('warn '+m)},software,gl:{isContextLost:()=>true},content:{rooms:{about:{loading:'x'}}},isRoom:()=>true,queue:{clear:noop},releaseProbe:noop,setFocus:noop,
    roomState:{get:()=>({}),set:s=>log.push(s.status+' '+s.id)},still:true,byId:new Map(),known:new Set(),post:{precompile:noop,setExposure:noop,renderOffscreen:()=>log.push('draw')},setFloors:noop,resetMode:noop,warmState:noop,resize:noop,bounded:()=>clock.Promise.resolve(),
    observer:{clear:noop},timer:{reset:noop},uTime:{value:0},fromCrane:()=>false,focus:{cur:{pos:place,tgt:place}},gliding:poll,smooth:{set:noop},mouse:{set:noop},picks:poll,view$:poll,reader:poll,contact:poll,warmAhead:noop,titles:new Map(),host:{},
    loadRoom:id=>clock.Promise.resolve({id,scene:{userData:{}},picks:[],update:noop,dispose:()=>log.push('dispose')}),camera:{position:place,lookAt:noop,updateMatrixWorld:noop},_look:place,drained:()=>clock.Promise.resolve(),basePass:noop,reflectionPass:()=>log.push('draw'),mainPass:()=>log.push('draw'),present:()=>log.push('draw'),draw:noop,SKIP:new Set(),SHOT:0};
  const enter=shielded(errors,()=>run('let busy=false,room=null,warming=false,ahead=null,lighting=null,crop,pausedStudy,renderTime,renderStart,steeringUntil,moving,steeringFrame,preview,requestedPreview,intro,seen,over,tour,renderer,mirror,maxAniso,clearance,bloomBuild,roomFov,view,viewTarget,t0;\n'+text+'\n;enter',world));
  shielded(errors,()=>enter?.('about',{}).then(()=>log.push('entered'),e=>log.push('rejected '+e?.message)));
  shielded(errors,()=>clock.run());
  return {log,ok:errors.length===0&&log.join()==='loading null,loading null,ready about,entered'};
}
export { WORDS as failureText, kids, textOf, below, plain };
