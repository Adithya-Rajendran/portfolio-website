// A minimal event port over the station HTML, with layout, focus and input delivery from the harness.
import assert from 'node:assert/strict';
import { documents,attr,elements,textContent } from './page-schema.mjs';

export function stationDocument(source){
  const root=documents(source).build.pages.get('/station/').document;
  const index=new Map(),nodes=[],ids=new Map();
  let focused;
  class Element {
    attrs=new Map();
    dataset={};
    style={};
    events=new Map();
    open=false;
    scrollLeft=0;scrollTop=0;
    clientWidth=800;clientHeight=600;
    taps=[];
    classes=new Set();
    classList={toggle:(key,v)=>v?this.classes.add(key):this.classes.delete(key)};
    constructor(raw){
      this.raw=raw;
      this.tag=raw.tagName;
      this.id=attr(raw,'id')??'';
      this.textContent=textContent(raw);
      for(const {name,value} of raw.attrs)this.attrs.set(name,value);
      this.value=this.defaultValue=attr(raw,'value')??'';
      this.href=attr(raw,'href');
      this.src=attr(raw,'src');
      this.alt=attr(raw,'alt');
      for(const key of ['hidden','disabled','checked'])this[key]=this.attrs.has(key);
      for(const [key,val] of this.attrs){
        if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,n)=>n.toUpperCase())]=val;
      }
      this.classes=new Set((attr(raw,'class')??'').split(/\s+/));
      for(const entry of (attr(raw,'style')??'').split(';')){
        const [key,value]=entry.split(':');
        if(key&&value)this.style[key.trim()]=value.trim();
      }
      this.parentElement=index.get(raw.parentNode)??null;
      if(this.id){assert(!ids.has(this.id));ids.set(this.id,this);}
    }
    get valueAsNumber(){return Number(this.value);}
    get options(){return this.querySelectorAll('option');}
    get selectedOptions(){return this.options.filter(o=>o.value===this.value);}
    getAttribute(k){return this.attrs.get(k)??null;}
    hasAttribute(k){return this.attrs.has(k);}
    setAttribute(k,val){this.attrs.set(k,String(val));}
    removeAttribute(k){this.attrs.delete(k);}
    toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);return v;}
    focus(){focused=this;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    setPointerCapture(id){this.captured=id;}
    scrollBy(x,y){this.scrollLeft+=x;this.scrollTop+=y;}
    scrollIntoView(opts){this.scroll=opts;}
    getBoundingClientRect(){
      return this.bounds??{left:0,top:0,width:this.clientWidth,height:this.clientHeight,right:this.clientWidth,bottom:this.clientHeight};
    }
    matches(selector){
      if(selector===':focus-visible')return !!this.focusVisible;
      if(selector.includes(', '))return selector.split(', ').some(q=>this.matches(q));
      if(selector.startsWith('#'))return this.id===selector.slice(1);
      if(selector.startsWith('.'))return this.classes.has(selector.slice(1));
      if(selector.includes('[')){
        const parts=/^([a-z]*?)\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(selector);
        assert(parts,selector);
        const [,type,name,value]=parts;
        return (!type||type===this.tag)&&this.attrs.has(name)&&(value===undefined||this.getAttribute(name)===value);
      }
      assert(/^[a-z]+$/.test(selector),selector);return this.tag===selector;
    }
    querySelectorAll(q){
      this.cache??=new Map();
      if(!this.cache.has(q)){
        const descendants=elements(this.raw,n=>n!==this.raw).map(n=>index.get(n));
        this.cache.set(q,descendants.filter(n=>n.matches(q)));
      }
      return this.cache.get(q);
    }
    querySelector(q){
      const result=this.querySelectorAll(q);
      assert(result.length,'No element for '+q+' in '+this.tag+'#'+this.id);
      return result[0];
    }
    addEventListener(key,fn,options){
      if(!this.events.has(key))this.events.set(key,[]);
      this.events.get(key).push({fn,options});
    }
    emit(type,fields={}){
      const event={type,target:this,button:0,preventDefault(){this.prevented=true;},...fields};
      const callbacks=this.events.get(type)?.filter(e=>!e.options?.signal?.aborted)??[];
      assert.equal(callbacks.length,1,'Missing or duplicate listener '+type+' for '+this.id);
      const result=callbacks[0].fn(event);
      return {event,result};
    }
  }
  class Anchor extends Element{}
  for(const raw of elements(root)){
    const node=raw.tagName==='a'?new Anchor(raw):new Element(raw);
    index.set(raw,node);nodes.push(node);
  }
  const byId=id=>{const n=ids.get(id);assert(n,'Expected an element with id '+id);return n;};
  const document=Object.assign(new Element({tagName:'document',attrs:[],childNodes:root.childNodes}),{
    getElementById:byId,body:nodes.find(n=>n.tag==='body'),elementFromPoint:()=>document.hit,hidden:false,
  });
  const one=q=>{const list=document.querySelectorAll(q);assert.equal(list.length,1,q);return list[0];};
  const onTap=(node,handler)=>{node.taps.push(handler);};
  const openDialog=modal=>modal.showModal();
  return {document,byId,one,nodes,focus:()=>focused,onTap,openDialog,Element,HTMLAnchorElement:Anchor};
}
