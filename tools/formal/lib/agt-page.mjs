// The station page for the agent replays: the site's test station, the page layer of main.tsx or single components, the bridge, WebMCP, and the site's own tests.
import { createWorld } from './agt-world.mjs';

const VITEST='vitest',LIBRARY='@solidjs/testing-library';
export function spy(impl){
  const f=(...a)=>{f.calls.push(a);return f.impl?.(...a);};
  f.calls=[];f.impl=impl;f.mockImplementation=g=>{f.impl=g;return f;};
  return f;
}
const fixture=()=>({[VITEST]:{vi:{fn:spy}}});

export function webMcp(window,reply=()=>window.Promise.resolve()){
  const tools=[];
  window.document.modelContext={registerTool(tool,options){const answer=reply(tool);tools.push({tool,options});options?.signal?.addEventListener('abort',()=>{tools.splice(tools.findIndex(t=>t.tool===tool),1);});return answer;}};
  return tools;
}

export function bridgePage(source,{url='https://station.test/blog/',answer=()=>false,content={rooms:{lobby:{nav:'HOME'},library:{nav:'LIBRARY'}}},mcp=false,reply,start='connect',html='',ask}={}){
  const asked=[],calls=[];
  const w=createWorld(source,{url,confirm:q=>{asked.push(q);return answer(q);},modules:fixture()});
  const tools=mcp?webMcp(w.window,reply?()=>reply(w):()=>w.Promise.resolve()):[];
  if(html)w.step(()=>{const box=w.document.createElement('main');box.innerHTML=html;w.document.body.append(box);});
  const fake=w.load('src/app/test/fake-station.ts')?.fakeStation?.();
  const station=fake?.station??{};
  for(const k of ['focus','read','step','back','choose','travel','setView','setCovered']){
    const f=fake?.[k],old=f?.impl;
    if(f&&k!=='setCovered')f.mockImplementation((...a)=>{calls.push([k,...a]);return old?.(...a);});
  }
  const back=fake?.back;
  back?.mockImplementation(()=>{calls.push(['back']);fake.values.focused.set(null);});
  station.closeReader=()=>{calls.push(['closeReader']);fake.values.reader.set({state:'closed',url:null,title:null,phone:false});};
  station.frameOf=()=>({transform:'none',width:500,height:400,reveal:1});station.setReaderContentReady=()=>{};
  const page={content,enter:(...a)=>{calls.push(['enter',...a]);},readPost:(...a)=>{calls.push(['readPost',...a]);},urlFor:id=>content.rooms[id]?.path??'/'+id+'/',fail:(...a)=>{calls.push(['fail',...a]);}};
  const bridge=()=>w.window.stationAgent;
  const p={w,fake,station,page,calls,asked,tools,bridge,
    open(){p.drop=w.step(()=>{const m=w.load('src/app/ui/Agent.tsx');return ask===undefined?m[start]?.(station,page):m[start]?.(station,page,ask);});w.settle();return p;},
    show(view,html='<section></section>'){
      const web=w.sdk('@solidjs/web'),box=w.document.createElement('div');
      w.step(()=>{box.innerHTML=html;w.document.body.append(box);});
      let host=box;while(host.firstElementChild)host=host.firstElementChild;
      p.hide=w.step(()=>web.render(()=>view(web),host));w.settle();
      return host;
    },
    mount(){
      const app=w.document.createElement('div');app.id='app';w.document.body.append(app);
      p.layer=w.step(()=>w.load('src/app/main.tsx').mount(app,{station,page,demo:null,content,addresses:{attach(){},arrived(){}},history:{get:()=>({value:'/'}),set(){},listen:()=>()=>{}}}));
      w.settle();
      return p;
    },
    set(values){w.step(()=>{for(const [k,v] of Object.entries(values))fake.values[k].set(v);});w.settle(4);},
    snapshot:()=>w.step(()=>bridge()?.snapshot())??[],
    act:(steps,use='page')=>{
      const run=use==='page'?()=>bridge().act({steps}):()=>tools.find(t=>t.tool.name==='act').tool.execute({steps});
      return w.wait(w.outcome(run));
    },
  };
  return p;
}
export const focused=(pick,more={})=>({pick,name:pick,verb:'',aside:false,steady:false,backLabel:'BACK',tour:{index:0,count:1},ways:[],options:null,current:-1,list:false,canRead:false,readLabel:'',typing:false,reads:false,url:null,title:null,...more});
export const exits=log=>log.filter(([k])=>['navigate','submit','open','fetch','clipboard','beacon','reload','history'].includes(k));

const plain=x=>x===undefined?'undefined':typeof x==='string'?JSON.stringify(x):typeof x==='object'&&x!==null?x.nodeType?'<'+x.localName+'>':JSON.stringify(x):String(x);
const like=(a,b)=>{
  if(b?.anything)return a!==null&&a!==undefined;
  if(b?.containing)return Array.isArray(a)&&b.containing.every(x=>a.some(y=>like(y,x)));
  if(Object.is(a,b))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=x=>Object.keys(x).filter(k=>x[k]!==undefined).sort();
  return keys(a).join()===keys(b).join()&&keys(a).every(k=>like(a[k],b[k]));
};
const part=(a,b)=>!!a&&typeof a==='object'&&Object.keys(b).every(k=>b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?part(a[k],b[k]):like(a[k],b[k]));
export function siteTests(source,path,{url='https://station.test/',setup=()=>{}}={}){
  const tests=[],after=[],mounted=[];
  const expect=(got,note='')=>{
    const checks=want=>{
      const claim=(ok,what)=>{if(!!ok!==want)throw new Error('Expected '+plain(got)+(want?' ':' not ')+what+(note?' ('+note+')':''));};
      return {toBe:x=>claim(Object.is(got,x),'to be '+plain(x)),toBeTruthy:()=>claim(got,'to be truthy'),toBeUndefined:()=>claim(got===undefined,'to be undefined'),
        toEqual:x=>claim(like(got,x),'to equal '+plain(x)),toMatchObject:x=>claim(part(got,x),'to match '+plain(x)),toContain:x=>claim(got?.includes(x),'to contain '+plain(x)),
        toBeLessThanOrEqual:x=>claim(got<=x,'to be at most '+plain(x)),toHaveBeenCalled:()=>claim(got.calls.length>0,'to have been called'),
        toHaveBeenCalledTimes:n=>claim(got.calls.length===n,'to have '+n+' calls'),toHaveBeenCalledWith:(...a)=>claim(got.calls.some(c=>like(c,a)),'to have been called with '+plain(a))};
    };
    return {...checks(true),not:checks(false)};
  };
  expect.arrayContaining=containing=>({containing});expect.anything=()=>({anything:true});
  const spyOn=(owner,key)=>{const old=owner[key],f=spy((...a)=>old.apply(owner,a));f.mockRestore=()=>{owner[key]=old;};owner[key]=f;return f;};
  const vitest={describe:(_,f)=>f(),it:(title,f)=>tests.push([title,f]),afterEach:f=>after.push(f),expect,vi:{fn:spy,spyOn,
    waitFor:f=>new w.Promise((yes,no)=>{let left=40;const again=()=>{try{f();yes();}catch(e){if(--left)w.window.setTimeout(again,20);else no(e);}};again();})}};
  const w=createWorld(source,{url,modules:{[VITEST]:vitest,[LIBRARY]:{
    render:ui=>{const host=w.document.createElement('div');w.document.body.append(host);mounted.push([w.sdk('@solidjs/web').render(ui,host),host]);},
    cleanup:()=>{for(const [stop,host] of mounted.splice(0)){stop();host.remove();}}},
    '@ui-sdk/core/testing':{settle:()=>new w.Promise(yes=>{w.window.setTimeout(yes,20);})}}});
  setup(w);
  w.load(path);
  const broken=[...w.errors];
  const results=tests.map(([title,f])=>{
    w.errors.length=0;
    const r=w.wait(w.outcome(f),400);
    for(const g of after)w.step(g);
    w.settle();
    const failure=r.state==='done'?w.errors[0]??null:r.state+' '+String(r.value).split('\n')[0];
    return [title,failure];
  });
  return {results,broken};
}
