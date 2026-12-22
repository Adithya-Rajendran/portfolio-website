// Replay worlds for the station state and the hint: readables that record their use, a clock with intervals, a page
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { ts, parse, all } from './source.mjs';
import { createView, compileTsx, kids, browserSolid as solid } from './ui-components.mjs';
import { shielded } from './ovl-kit.mjs';

export function limited(most=500){
  let made=0;
  return {reset(){made=0;},module:{...solid,createSignal:(...a)=>{if(++made>most)throw new Error('More than '+most+' signals in one run');return solid.createSignal(...a);}}};
}

export function recording(first,log=[]){
  let value=first;
  const fns=new Set();
  return {log,fns,
    get(...a){log.push(a.length?'get with an argument':'get');return value;},
    subscribe(f,...more){log.push(typeof f==='function'&&!more.length?'subscribe':'subscribe badly');fns.add(f);return (...a)=>{log.push(a.length?'off with an argument':'off');fns.delete(f);};},
    put(x){value=x;},
    publish(x){value=x;for(const f of Array.from(fns))f(x);},
  };
}

export function clockwork(start){
  const w={now:start,log:[],timers:new Map()};
  let id=70;
  w.globals={
    Date:{now:(...a)=>{w.log.push(a.length?'now with an argument':'now');return w.now;}},
    setInterval:(f,ms,...more)=>{id+=7;w.timers.set(id,{f,ms,due:w.now+Number(ms)});w.log.push(['set',ms,more.length]);return id;},
    clearInterval:(...a)=>{w.log.push(['clear',a.length===1&&w.timers.has(a[0])]);w.timers.delete(a[0]);},
  };
  w.advance=ms=>{
    const end=w.now+ms;
    for(;;){
      const next=[...w.timers.values()].filter(t=>t.ms>0&&t.due<=end).sort((a,b)=>a.due-b.due)[0];
      if(!next)break;
      w.now=next.due;next.due+=Number(next.ms);next.f();
    }
    w.now=end;
  };
  return w;
}

export function inputs(){
  const w={media:new Set(),asked:[],listeners:[],log:[]};
  const which=f=>{let i=w.known.indexOf(f);if(i<0){w.known.push(f);i=w.known.length-1;}return i;};
  w.known=[];
  w.globals={
    matchMedia:q=>{w.asked.push(q);return {matches:w.media.has(q)};},
    addEventListener:(type,f,...more)=>{w.log.push(['add',type,which(f),...more]);w.listeners.push([type,f]);},
    removeEventListener:(type,f,...more)=>{
      w.log.push(['remove',type,which(f),...more]);
      const i=w.listeners.findIndex(l=>l[0]===type&&l[1]===f);
      if(i>=0)w.listeners.splice(i,1);
    },
    dispatchEvent:e=>{w.fire(e.type,e);return true;},
  };
  w.fire=(type,e)=>{for(const [t,f] of Array.from(w.listeners))if(t===type)f(e);};
  w.reset=(...media)=>{w.media=new Set(media);w.asked=[];w.listeners=[];w.log=[];w.known=[];};
  return w;
}

const words=v=>typeof v==='string'?v.split(/\s+/).filter(Boolean):Array.isArray(v)?v.flatMap(words):
  v&&typeof v==='object'?Object.entries(v).filter(([,on])=>on).flatMap(([k])=>words(k)):[];
export function plain(x,parent=null){
  if(typeof x==='string'||typeof x==='number')return {text:String(x),parent};
  if(x?.kind==='component'){const n={tag:x.name,attrs:{...x.props},classes:[],parent,kids:[]};n.kids=kids(x).map(k=>plain(k,n));return n;}
  const {class:own,...attrs}=x.props,n={tag:x.tag,attrs,classes:words(own),parent,kids:[]};
  n.kids=kids(x).map(k=>plain(k,n));
  return n;
}
export const textOf=n=>n.text??n.kids.map(textOf).join('');
export const below=n=>n.text!==undefined?[]:n.kids.flatMap(k=>k.text!==undefined?[]:[k,...below(k)]);

export function selector(source){
  let i=0;
  const s=source.trim(),peek=re=>{re.lastIndex=i;return re.exec(s);},eat=re=>{const m=peek(re);if(m)i=re.lastIndex;return m;};
  const matchers={
    ':is':list=>n=>list.some(f=>f(n)),':where':list=>n=>list.some(f=>f(n)),':not':list=>n=>!list.some(f=>f(n)),':has':list=>n=>below(n).some(d=>list.some(f=>f(d))),
  };
  function compound(){
    const tests=[];let m;
    for(;;){
      if((m=eat(/\*/y)))tests.push(()=>true);
      else if((m=eat(/[a-z][a-z0-9-]*/y))){const [tag]=m;tests.push(n=>n.tag===tag);}
      else if((m=eat(/#([\w-]+)/y))){const [,id]=m;tests.push(n=>n.attrs.id===id);}
      else if((m=eat(/\.([\w-]+)/y))){const [,c]=m;tests.push(n=>n.classes.includes(c));}
      else if((m=eat(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/y))){const [,k,v]=m;tests.push(n=>v===undefined?n.attrs[k]!==undefined&&n.attrs[k]!==false:String(n.attrs[k])===v);}
      else if((m=eat(/:empty/y)))tests.push(n=>n.kids.every(k=>k.text===''));
      else if((m=eat(/(:is|:where|:not|:has)\(/y))){const [,name]=m,list=group();assert(eat(/\)/y),'Unclosed '+name);tests.push(matchers[name](list));}
      else break;
    }
    assert(tests.length,'Unknown selector '+s.slice(i));
    return n=>tests.every(f=>f(n));
  }
  function complex(){
    eat(/\s*/y);
    let f=compound(),m;
    while((m=eat(/\s*>\s*|\s+(?=[^),\s])/y))){
      const before=f,own=compound(),child=m[0].includes('>');
      f=n=>{
        if(!own(n))return false;
        for(let p=n.parent;p;p=child?null:p.parent)if(before(p))return true;
        return false;
      };
    }
    return f;
  }
  function group(){const list=[complex()];while(eat(/\s*,\s*/y))list.push(complex());eat(/\s*/y);return list;}
  const list=group();
  assert.equal(i,s.length,'Unknown selector '+s.slice(i));
  return n=>list.some(f=>f(n));
}
export function rules(css){
  const text=css.replace(/\/\*[\s\S]*?\*\//g,''),out=[];
  const walk=(from,to,media)=>{
    let i=from;
    while(i<to){
      const open=text.indexOf('{',i);
      if(open<0||open>=to)return;
      let depth=1,j=open+1;
      for(;depth;j++)depth+=text[j]==='{'?1:text[j]==='}'?-1:0;
      const head=text.slice(i,open).trim();
      if(head.startsWith('@')){if(head.startsWith('@media'))walk(open+1,j-1,head);}
      else out.push({media,selectors:head,style:Object.fromEntries(text.slice(open+1,j-1).split(';').map(d=>d.trim()).filter(Boolean).map(d=>[d.slice(0,d.indexOf(':')).trim(),d.slice(d.indexOf(':')+1).trim()]))});
      i=j;
    }
  };
  walk(0,text.length,null);
  return out;
}

class Element{
  constructor(tag,attrs){this.tag=tag;this.attrs=attrs;this.nodes=[];this.log=[];
    const list=()=>words(this.attrs.class??''),own=this;
    this.classList={toggle(token,on){const set=new Set(list());own.log.push([token,on]);if(on)set.add(token);else set.delete(token);own.attrs.class=[...set].join(' ');return !!on;}};
  }
  get firstChild(){return this.nodes[0]??null;}
}
const flat=v=>typeof v==='function'?flat(v()):Array.isArray(v)?v.flatMap(flat):v===null||v===undefined||typeof v==='boolean'?[]:[v];
export function domBuild(source,path,modules={},globals={}){
  const text=compileTsx(source,path,{generate:'dom'}),timed={transparent:true,sync:true},templates=[];
  const web={
    template(html){
      templates.push(html);
      const build=n=>{
        if(n.nodeName==='#text')return n.value;
        const e=new Element(n.tagName,Object.fromEntries(n.attrs.map(a=>[a.name,a.value])));
        e.nodes=n.childNodes.map(build);
        return e;
      };
      return ()=>build(parseFragment(html).childNodes[0]);
    },
    insert(parent,value,marker){
      const slot={slot:[]};
      if(marker===undefined)parent.nodes=[slot];
      else if(marker===null)parent.nodes.push(slot);
      else parent.nodes.splice(parent.nodes.indexOf(marker),0,slot);
      if(typeof value==='function')solid.createRenderEffect(()=>flat(value),v=>{slot.slot=v;},timed);
      else slot.slot=flat(value);
    },
    memo:f=>solid.createMemo(()=>f(),{sync:true}),
    effect:(f,g)=>solid.createRenderEffect(f,g,timed),
  };
  const proxy={read:p=>p===path?text:source.read(p),tree:p=>source.tree(p)};
  const view=createView(proxy,{modules:{...modules,'@solidjs/web':web},globals});
  const tree=(x,parent=null)=>{
    if(!(x instanceof Element))return {text:String(x),parent};
    const {class:own,...attrs}=x.attrs,n={tag:x.tag,attrs,classes:words(own),parent,kids:[]};
    n.kids=x.nodes.flatMap(c=>c?.slot?c.slot:[c]).map(c=>tree(c,n));
    return n;
  };
  return {view,templates,tree};
}
export const sketch=n=>n.text!==undefined?n.text:[n.tag+n.classes.map(c=>'.'+c).join(''),...n.kids.map(sketch)];

class Wait{constructor(run){run(()=>{},e=>{throw e;});}}
export function specs(source,path,text,{modules=()=>({}),globals={}}={}){
  const tests=[],mounted=[],errors=[],limit=limited();
  const proxy={read:p=>p===path?text:source.read(p),tree:p=>source.tree(p)};
  const mock=impl=>{
    const f=(...a)=>{f.calls.push(a);return f.impl?.(...a);};
    f.calls=[];f.impl=impl;f.mockImplementation=g=>{f.impl=g;return f;};
    return f;
  };
  const show=v=>typeof v==='string'?JSON.stringify(v):String(v);
  const expect=got=>{
    const checks=want=>{
      const claim=(ok,what)=>{if(ok!==want)throw new Error('Expected '+show(got)+(want?' ':' not ')+what);};
      return {toBe:x=>claim(Object.is(got,x),'to be '+show(x)),toBeNull:()=>claim(got===null,'to be null'),
        toHaveBeenCalledTimes:n=>claim(got.calls.length===n,'to have '+n+' calls, it has '+got.calls.length)};
    };
    return {...checks(true),not:checks(false)};
  };
  const page=()=>({kids:mounted.map(m=>m.value).flatMap(v=>kids(v)).map(k=>plain(k,null)),classes:[],attrs:{},tag:'body'});
  const element=n=>n&&{textContent:textOf(n),classList:{contains:c=>n.classes.includes(c)},getAttribute:k=>n.attrs[k]??null,querySelector:q=>find(n,q)};
  const find=(root,q)=>element(below(root).find(selector(q))??null);
  const render=ui=>{
    const m=view.mount(()=>{const body=view.renderer.createElement('body');view.renderer.insert(body,ui());return body;});
    mounted.push(m);
    const byId=id=>find(page(),'[data-testid="'+id+'"]')??assert.fail('No element '+id);
    return {getByTestId:byId,unmount:()=>{mounted.splice(mounted.indexOf(m),1);m.dispose();}};
  };
  const vitest={describe:(_,f)=>f(),it:(title,f)=>tests.push([title,f]),expect,
    vi:{fn:mock,spyOn:(o,k)=>(o[k]=mock(o[k].bind(o))),waitFor:f=>f()}};
  const view=createView(proxy,{modules:{vitest,'solid-js':limit.module,'@solidjs/testing-library':{render},'@ui-sdk/core/testing':{settle:()=>view.flush()},...modules(()=>view)},
    globals:{Promise:Wait,setTimeout:f=>{view.flush();f();},setInterval:()=>1,clearInterval:()=>{},
      document:{querySelector:q=>find(page(),q),getElementById:id=>find(page(),'#'+id)},...globals}});
  shielded(errors,()=>view.load(path));
  return {errors,results:tests.map(([title,f])=>{
    const failed=[];
    limit.reset();
    solid.resetErrorHalt();
    shielded(failed,f);
    for(const m of mounted.splice(0))shielded(failed,()=>m.dispose());
    shielded(failed,()=>view.flush());
    return [title,failed[0]??null];
  })};
}
export const synchronous=text=>text.replace(/\basync\s+/g,'').replace(/\bawait\s+/g,'');
export function excerpt(source,path,{names,titles,imports=()=>true,extra=''}){
  const tree=parse(path,source.read(path)),keep=[];
  for(const n of tree.statements){
    if(ts.isImportDeclaration(n)){if(imports(n.moduleSpecifier.text))keep.push(n.getText());}
    else if(ts.isFunctionDeclaration(n)&&names.includes(n.name.text))keep.push(n.getText());
    else if(ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>names.includes(d.name.getText())))keep.push(n.getText());
  }
  const tests=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='it'&&titles.includes(n.arguments[0].text));
  assert.deepEqual(tests.map(n=>n.arguments[0].text),titles,'The tests changed');
  return synchronous([...keep,extra,...tests.map(n=>n.getText()+';')].join('\n'));
}
