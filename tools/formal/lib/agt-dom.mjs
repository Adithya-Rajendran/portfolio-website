// A small synchronous browser page for the agent replays: nodes, attributes, selectors, events, mutation records, a clock and a window.
import { parseFragment } from 'parse5';
const ELEMENT=1,TEXT=3,COMMENT=8,DOCUMENT=9,FRAGMENT=11;
const VOID=new Set(['button','input','select','textarea','fieldset','option','optgroup']);
const NAME=/^-?[_a-zA-Z\u0080-\uffff][\w\u0080-\uffff-]*/;

function compile(text){
  let i=0;
  const s=text.trim(),fail=()=>{throw new Error('Unknown selector '+text);};
  const eat=re=>{const m=re.exec(s.slice(i));if(!m||m.index)return null;i+=m[0].length;return m;};
  const word=()=>(eat(/^(?:\\.|[\w\u0080-\uffff-])+/)??fail())[0].replace(/\\(.)/g,'$1');
  const compare={'=':(a,b)=>a===b,'~=':(a,b)=>a.split(/\s+/).includes(b),'^=':(a,b)=>b!==''&&a.startsWith(b),'$=':(a,b)=>b!==''&&a.endsWith(b),
    '*=':(a,b)=>b!==''&&a.includes(b),'|=':(a,b)=>a===b||a.startsWith(b+'-')};
  const simple={
    disabled:()=>e=>VOID.has(e.localName)&&(e.hasAttribute('disabled')||!!e.parentElement?.closest('fieldset[disabled]')),
    enabled:()=>e=>VOID.has(e.localName)&&!e.hasAttribute('disabled'),checked:()=>e=>!!e.checked,scope:()=>(e,root)=>e===root,
    empty:()=>e=>!e.childNodes.length,'first-child':()=>e=>!e.previousElementSibling,'last-child':()=>e=>!e.nextElementSibling,
    root:()=>e=>e.parentNode?.nodeType===DOCUMENT,focus:()=>e=>e.ownerDocument.activeElement===e,'focus-visible':()=>e=>e.ownerDocument.activeElement===e,
    modal:()=>()=>false,hover:()=>()=>false,active:()=>()=>false,'popover-open':()=>e=>!!e.popped,open:()=>e=>e.hasAttribute('open'),link:()=>e=>e.hasAttribute('href'),'any-link':()=>e=>e.hasAttribute('href'),
  };
  function compound(){
    const tests=[];let m;
    for(;;){
      if(eat(/^\*/))tests.push(()=>true);
      else if(!tests.length&&(m=eat(NAME))){const tag=m[0].toLowerCase();tests.push(e=>e.localName===tag);}
      else if(eat(/^#/)){const id=word();tests.push(e=>e.id===id);}
      else if(eat(/^\./)){const c=word();tests.push(e=>e.classList.contains(c));}
      else if(eat(/^\[\s*/)){
        const key=word(),o=eat(/^\s*([~^$*|]?=)\s*/);
        if(!o)tests.push(e=>e.hasAttribute(key));
        else{
          const q=eat(/^"((?:\\.|[^"\\])*)"|^'((?:\\.|[^'\\])*)'/),v=q?(q[1]??q[2]).replace(/\\(.)/g,'$1'):word(),fold=eat(/^\s+[iI]/),f=compare[o[1]];
          tests.push(e=>{const a=e.getAttribute(key);return a!==null&&(fold?f(a.toLowerCase(),v.toLowerCase()):f(a,v));});
        }
        if(!eat(/^\s*\]/))fail();
      }
      else if((m=eat(/^:(is|where|not|has)\(\s*/))){
        const kind=m[1],inner=list(kind==='has');if(!eat(/^\s*\)/))fail();
        if(kind==='has')tests.push(e=>inner.some(f=>e.descendants().some(d=>f(d,e))));
        else if(kind==='not')tests.push((e,r)=>!inner.some(f=>f(e,r)));
        else tests.push((e,r)=>inner.some(f=>f(e,r)));
      }
      else if((m=eat(/^::?([a-z-]+)/)))tests.push((simple[m[1]]??fail)());
      else break;
    }
    if(!tests.length)fail();
    return (e,r)=>tests.every(f=>f(e,r));
  }
  function complex(relative){
    const lead=relative?eat(/^\s*([>+~])\s*/)?.[1]:undefined;
    let f=compound(),m;
    if(lead==='>'){const own=f;f=(e,r)=>own(e,r)&&e.parentElement===r;}
    else if(lead)fail();
    while((m=eat(/^\s*([>+~])\s*|^\s+(?=[^),\s])/))){
      const before=f,own=compound(),how=m[1]??' ';
      f=(e,r)=>{
        if(!own(e,r))return false;
        if(how==='>')return !!e.parentElement&&before(e.parentElement,r);
        if(how==='+')return !!e.previousElementSibling&&before(e.previousElementSibling,r);
        if(how==='~'){for(let p=e.previousElementSibling;p;p=p.previousElementSibling)if(before(p,r))return true;return false;}
        for(let p=e.parentElement;p;p=p.parentElement)if(before(p,r))return true;
        return false;
      };
    }
    return f;
  }
  function list(relative=false){const out=[complex(relative)];while(eat(/^\s*,\s*/))out.push(complex(relative));return out;}
  const found=list();
  if(i!==s.length)fail();
  return (e,root)=>found.some(f=>f(e,root));
}
const selectors=new Map();
export const selecting=text=>{if(!selectors.has(text))selectors.set(text,compile(String(text)));return selectors.get(text);};

export function createPage({url='https://station.test/',confirm=()=>false}={}){
  const log=[],watches=[],observers=new Set(),timers=new Map(),raf=new Map();
  let now=0,serial=0,later=f=>f(),report=e=>{throw e;};
  class EventTarget{
    constructor(){this.handlers=[];}
    addEventListener(type,f,options){
      if(!f)return;
      const o=typeof options==='boolean'?{capture:options}:options??{};
      if(o.signal?.aborted||this.handlers.some(h=>h.type===type&&h.f===f&&h.capture===!!o.capture))return;
      const h={type,f,capture:!!o.capture,once:!!o.once};this.handlers.push(h);
      o.signal?.addEventListener('abort',()=>{this.handlers=this.handlers.filter(x=>x!==h);});
    }
    removeEventListener(type,f,options){
      const capture=typeof options==='boolean'?options:!!options?.capture;
      this.handlers=this.handlers.filter(h=>!(h.type===type&&h.f===f&&h.capture===capture));
    }
    fire(e,phase){
      for(const h of this.handlers.slice()){
        if(h.type!==e.type||e.halted||!this.handlers.includes(h)||(phase!=='target'&&h.capture!==(phase==='capture')))continue;
        if(h.once)this.handlers=this.handlers.filter(x=>x!==h);
        e.currentTarget=this;
        try{if(typeof h.f==='function')h.f.call(this,e);else h.f.handleEvent(e);}
        catch(error){report(error);}
      }
    }
    dispatchEvent(e){
      e.target=this;
      const path=[this];
      for(let p=this.parentNode;p;p=p.parentNode)path.push(p);
      if(this!==window&&path.at(-1)===document)path.push(window);
      e.path=path;
      for(const p of [...path].reverse())if(p!==this&&!e.stopped)p.fire(e,'capture');
      if(!e.stopped)this.fire(e,'target');
      if(e.bubbles)for(const p of path.slice(1))if(!e.stopped)p.fire(e,'bubble');
      e.currentTarget=null;
      return !e.defaultPrevented;
    }
  }
  class Event{
    constructor(type,init={}){Object.assign(this,{bubbles:false,cancelable:false,composed:false,detail:0,timeStamp:now,isTrusted:false},init);this.type=type;this.defaultPrevented=false;this.target=null;this.currentTarget=null;}
    preventDefault(){if(this.cancelable)this.defaultPrevented=true;}
    stopPropagation(){this.stopped=true;}
    stopImmediatePropagation(){this.stopped=true;this.halted=true;}
    composedPath(){return this.path??[];}
    getModifierState(){return false;}
  }
  class UIEvent extends Event{}
  class MouseEvent extends UIEvent{constructor(t,i){super(t,{button:0,buttons:0,clientX:0,clientY:0,ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,...i});}}
  class PointerEvent extends MouseEvent{constructor(t,i){super(t,{pointerType:'mouse',pointerId:1,isPrimary:true,...i});}}
  class KeyboardEvent extends UIEvent{constructor(t,i){super(t,{key:'',code:'',ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,...i});}}
  class FocusEvent extends UIEvent{constructor(t,i){super(t,{relatedTarget:null,...i});}}
  class CustomEvent extends Event{}
  const tell=record=>{
    for(const o of observers){
      for(const [root,want] of o.targets){
        if(!(root===record.target||want.subtree&&root.contains(record.target)))continue;
        if(record.type==='childList'?!want.childList:record.type==='characterData'?!want.characterData:
          !(want.attributes??(want.attributeFilter!==undefined||want.attributeOldValue!==undefined))||want.attributeFilter&&!want.attributeFilter.includes(record.attributeName))continue;
        o.records.push(record);
        if(!o.due){o.due=true;later(()=>{o.due=false;const r=o.takeRecords();if(r.length)o.f(r,o);});}
        break;
      }
    }
  };
  class MutationObserver{
    constructor(f){this.f=f;this.targets=[];this.records=[];this.due=false;this.runs=0;}
    observe(target,options){watches.push({observer:this,target,options:JSON.parse(JSON.stringify(options??null))});this.targets=this.targets.filter(([t])=>t!==target);this.targets.push([target,options]);observers.add(this);}
    disconnect(){observers.delete(this);this.targets=[];this.records=[];}
    takeRecords(){return this.records.splice(0);}
  }
  class Idle{constructor(f){this.f=f;}observe(){}unobserve(){}disconnect(){}takeRecords(){return [];}}
  class Node extends EventTarget{
    constructor(type){super();this.nodeType=type;this.parentNode=null;this.childNodes=[];this.ownerDocument=null;}
    get nodeName(){return this.nodeType===ELEMENT?this.tagName:this.nodeType===TEXT?'#text':'#other';}
    get parentElement(){return this.parentNode?.nodeType===ELEMENT?this.parentNode:null;}
    get firstChild(){return this.childNodes[0]??null;}
    get lastChild(){return this.childNodes.at(-1)??null;}
    beside(d){const p=this.parentNode;return p?p.childNodes[p.childNodes.indexOf(this)+d]??null:null;}
    get nextSibling(){return this.beside(1);}
    get previousSibling(){return this.beside(-1);}
    get children(){return this.childNodes.filter(n=>n.nodeType===ELEMENT);}
    get childElementCount(){return this.children.length;}
    get firstElementChild(){return this.children[0]??null;}
    get lastElementChild(){return this.children.at(-1)??null;}
    get nextElementSibling(){let n=this.nextSibling;while(n&&n.nodeType!==ELEMENT)n=n.nextSibling;return n;}
    get previousElementSibling(){let n=this.previousSibling;while(n&&n.nodeType!==ELEMENT)n=n.previousSibling;return n;}
    get isConnected(){return this.getRootNode()===document;}
    getRootNode(){let n=this;while(n.parentNode)n=n.parentNode;return n;}
    hasChildNodes(){return this.childNodes.length>0;}
    contains(o){for(let n=o;n;n=n.parentNode)if(n===this)return true;return false;}
    all(){const out=[this];for(let i=0;i<out.length;i++)if(out[i].childNodes.length)out.splice(i+1,0,...out[i].childNodes);return out;}
    descendants(){const out=[],visit=n=>{for(const c of n.childNodes)if(c.nodeType===ELEMENT){out.push(c);visit(c);}};visit(this);return out;}
    first(f){for(const c of this.childNodes){if(c.nodeType!==ELEMENT)continue;if(f(c))return c;const d=c.first(f);if(d)return d;}return null;}
    insertBefore(node,ref){
      if(node.nodeType===FRAGMENT){for(const c of node.childNodes.slice())this.insertBefore(c,ref);return node;}
      node.parentNode?.removeChild(node);
      const at=ref?this.childNodes.indexOf(ref):this.childNodes.length;
      if(at<0)throw new Error('NotFoundError');
      this.childNodes.splice(at,0,node);node.parentNode=this;
      tell({type:'childList',target:this,addedNodes:[node],removedNodes:[]});
      return node;
    }
    appendChild(node){return this.insertBefore(node,null);}
    removeChild(node){
      const i=this.childNodes.indexOf(node);
      if(i<0)throw new Error('NotFoundError');
      this.childNodes.splice(i,1);node.parentNode=null;
      if(document.focused&&node.contains(document.focused))document.focused=null;
      tell({type:'childList',target:this,addedNodes:[],removedNodes:[node]});
      return node;
    }
    replaceChild(node,old){this.insertBefore(node,old);return this.removeChild(old);}
    append(...xs){for(const x of xs)this.appendChild(toNode(x));}
    prepend(...xs){const first=this.firstChild;for(const x of xs)this.insertBefore(toNode(x),first);}
    replaceChildren(...xs){for(const c of this.childNodes.slice())this.removeChild(c);this.append(...xs);}
    before(...xs){for(const x of xs)this.parentNode.insertBefore(toNode(x),this);}
    after(...xs){const next=this.nextSibling;for(const x of xs)this.parentNode.insertBefore(toNode(x),next);}
    replaceWith(...xs){this.before(...xs);this.remove();}
    remove(){this.parentNode?.removeChild(this);}
    compareDocumentPosition(o){
      if(o===this)return 0;
      if(this.contains(o))return 20;
      if(o.contains(this))return 10;
      const order=this.getRootNode().all();
      return order.indexOf(o)>order.indexOf(this)?4:2;
    }
    get textContent(){return this.nodeType===TEXT?this.data:this.nodeType===COMMENT?'':this.childNodes.map(c=>c.textContent).join('');}
    set textContent(v){
      if(this.nodeType===TEXT||this.nodeType===COMMENT){this.data=String(v);tell({type:'characterData',target:this});return;}
      this.replaceChildren(...(v===''||v===null?[]:[String(v)]));
    }
    querySelectorAll(q){const f=selecting(q);return this.descendants().filter(e=>f(e,this));}
    querySelector(q){const f=selecting(q);return this.first(e=>f(e,this));}
    getElementsByTagName(tag){return this.descendants().filter(e=>tag==='*'||e.localName===tag.toLowerCase());}
    cloneNode(deep){
      const c=this.nodeType===TEXT?new Text(this.data):this.nodeType===COMMENT?new Comment(this.data):this.nodeType===FRAGMENT?new DocumentFragment():make(this.localName);
      c.ownerDocument=document;
      if(this.attrs)for(const [k,v] of this.attrs)c.attrs.set(k,v);
      if(deep)for(const k of this.childNodes){const d=k.cloneNode(true);c.childNodes.push(d);d.parentNode=c;}
      return c;
    }
  }
  Object.assign(Node,{ELEMENT_NODE:ELEMENT,TEXT_NODE:TEXT,COMMENT_NODE:COMMENT,DOCUMENT_NODE:DOCUMENT,DOCUMENT_FRAGMENT_NODE:FRAGMENT,DOCUMENT_POSITION_DISCONNECTED:1,DOCUMENT_POSITION_PRECEDING:2,DOCUMENT_POSITION_FOLLOWING:4,DOCUMENT_POSITION_CONTAINS:8,DOCUMENT_POSITION_CONTAINED_BY:16});
  class CharacterData extends Node{constructor(type,data){super(type);this.data=String(data);}get nodeValue(){return this.data;}set nodeValue(v){this.textContent=v;}}
  class Text extends CharacterData{constructor(d=''){super(TEXT,d);}}
  class Comment extends CharacterData{constructor(d=''){super(COMMENT,d);}}
  class DocumentFragment extends Node{constructor(){super(FRAGMENT);}}
  class ShadowRoot extends DocumentFragment{}
  const toNode=x=>{if(x instanceof Node)return x;const t=new Text(x);t.ownerDocument=document;return t;};
  const styleOf=e=>{
    const read=()=>new Map((e.getAttribute('style')??'').split(';').map(d=>d.trim()).filter(Boolean).map(d=>[d.slice(0,d.indexOf(':')).trim(),d.slice(d.indexOf(':')+1).trim()]));
    const write=m=>e.setAttribute('style',[...m].map(([k,v])=>k+':'+v).join(';'));
    const kebab=k=>k.startsWith('--')?k:k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
    const own={getPropertyValue:k=>read().get(k)??'',getPropertyPriority:()=>'',setProperty(k,v){const m=read();if(v===null||v==='')m.delete(k);else m.set(k,String(v));write(m);},
      removeProperty(k){const m=read(),old=m.get(k)??'';if(m.delete(k))write(m);return old;}};
    return new Proxy(own,{get:(o,k)=>k in o?o[k]:k==='cssText'?e.getAttribute('style')??'':typeof k==='string'?own.getPropertyValue(kebab(k)):undefined,
      set(o,k,v){if(k==='cssText')e.setAttribute('style',String(v));else own.setProperty(kebab(k),v);return true;}});
  };
  const rect=Object.freeze({left:0,top:0,right:10,bottom:10,x:0,y:0,width:10,height:10});
  class Element extends Node{
    constructor(tag){super(ELEMENT);this.localName=tag;this.tagName=tag.toUpperCase();this.namespaceURI='http://www.w3.org/1999/xhtml';this.attrs=new Map();this.scrollTop=0;this.scrollLeft=0;this.ownerDocument=document;}
    get attributes(){return [...this.attrs].map(([name,value])=>({name,value}));}
    getAttribute(k){return this.attrs.get(String(k).toLowerCase())??null;}
    hasAttribute(k){return this.attrs.has(String(k).toLowerCase());}
    getAttributeNames(){return [...this.attrs.keys()];}
    setAttribute(k,v){const name=String(k).toLowerCase();this.attrs.set(name,String(v));tell({type:'attributes',target:this,attributeName:name});}
    setAttributeNS(_,k,v){this.setAttribute(k,v);}
    removeAttribute(k){const name=String(k).toLowerCase();if(this.attrs.delete(name))tell({type:'attributes',target:this,attributeName:name});}
    removeAttributeNS(_,k){this.removeAttribute(k);}
    toggleAttribute(k,on=!this.hasAttribute(k)){if(on)this.setAttribute(k,'');else this.removeAttribute(k);return on;}
    matches(q){return selecting(q)(this,this);}
    closest(q){const f=selecting(q);for(let e=this;e;e=e.parentElement)if(f(e,this))return e;return null;}
    get className(){return this.getAttribute('class')??'';}
    set className(v){this.setAttribute('class',v);}
    get classList(){
      const words=()=>this.className.split(/\s+/).filter(Boolean),put=w=>this.setAttribute('class',[...new Set(w)].join(' '));
      return {contains:c=>words().includes(c),add:(...c)=>put([...words(),...c]),remove:(...c)=>put(words().filter(w=>!c.includes(w))),
        toggle:(c,on=!words().includes(c))=>{put(on?[...words(),c]:words().filter(w=>w!==c));return on;},get length(){return words().length;},[Symbol.iterator]:()=>words()[Symbol.iterator]()};
    }
    get dataset(){
      const key=k=>'data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
      return new Proxy({},{get:(_,k)=>typeof k==='string'?this.getAttribute(key(k))??undefined:undefined,has:(_,k)=>this.hasAttribute(key(k)),
        set:(_,k,v)=>{this.setAttribute(key(k),v);return true;},deleteProperty:(_,k)=>{this.removeAttribute(key(k));return true;}});
    }
    get style(){return this.styled??=styleOf(this);}
    set style(v){this.style.cssText=v;}
    get innerHTML(){return '';}
    set innerHTML(html){
      const build=n=>{
        if(n.nodeName==='#text')return toNode(n.value);
        if(n.nodeName==='#comment'){const c=new Comment(n.data);c.ownerDocument=document;return c;}
        const e=make(n.tagName);
        for(const a of n.attrs)e.attrs.set(a.name,a.value);
        for(const c of (n.content??n).childNodes)(e.content??e).appendChild(build(c));
        return e;
      };
      (this.content??this).replaceChildren(...parseFragment(html).childNodes.map(build));
    }
    getBoundingClientRect(){return rect;}
    getClientRects(){return [rect];}
    checkVisibility(){return !this.closest('[hidden]');}
    getAnimations(){return [];}
    animate(){return {finished:new Promise(()=>{}),cancel(){},finish(){},addEventListener(){}};}
    scrollIntoView(){}
    scrollTo(){}
    hasPointerCapture(){return false;}
    setPointerCapture(){}
    releasePointerCapture(){}
    attachInternals(){return {setFormValue(){},setValidity(){}};}
    get offsetParent(){return this.parentElement;}
  }
  for(const [k,v] of Object.entries({offsetWidth:10,offsetHeight:10,clientWidth:10,clientHeight:10,scrollWidth:10,scrollHeight:10,offsetTop:0,offsetLeft:0,clientTop:0,clientLeft:0}))
    Object.defineProperty(Element.prototype,k,{get:()=>v,configurable:true});
  const text=(...ks)=>{for(const k of ks)Object.defineProperty(Element.prototype,k,{get(){return this.getAttribute(names[k]??k)??'';},set(v){this.setAttribute(names[k]??k,v);},configurable:true});};
  const names={htmlFor:'for',tabIndex:'tabindex'};
  text('id','title','role','slot','name','type','rel','target','lang','dir','placeholder','value','htmlFor');
  for(const k of ['hidden','disabled','inert','readOnly','required','checked','open','multiple'])Object.defineProperty(Element.prototype,k,{get(){return this.hasAttribute(k);},set(v){this.toggleAttribute(k,!!v);},configurable:true});
  for(const k of ['href','action','formAction','src'])Object.defineProperty(Element.prototype,k,{configurable:true,
    get(){const v=this.getAttribute(k);if(v===null)return '';try{return new URL(v,location.href).href;}catch{return v;}},set(v){this.setAttribute(k,v);}});
  class HTMLElement extends Element{
    get tabIndex(){const t=this.getAttribute('tabindex');return t===null?(['button','input','select','textarea'].includes(this.localName)||this.localName==='a'&&this.hasAttribute('href')?0:-1):Number(t);}
    set tabIndex(v){this.setAttribute('tabindex',v);}
    get innerText(){return this.textContent;}
    get isContentEditable(){return false;}
    focus(){
      const was=document.activeElement;
      if(was===this||!this.isConnected||this.tabIndex<0&&!this.hasAttribute('tabindex'))return;
      document.focused=this;
      if(was!==document.body){was.dispatchEvent(new FocusEvent('blur',{relatedTarget:this}));was.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:this}));}
      this.dispatchEvent(new FocusEvent('focus',{relatedTarget:was}));this.dispatchEvent(new FocusEvent('focusin',{bubbles:true,relatedTarget:was}));
    }
    blur(){
      if(document.activeElement!==this)return;
      document.focused=null;
      this.dispatchEvent(new FocusEvent('blur'));this.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
    }
    click(){
      if(this.disabled)return;
      if(this.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,composed:true})))follow(this);
    }
    showPopover(){this.popped=true;}
    hidePopover(){this.popped=false;}
    togglePopover(){this.popped=!this.popped;}
  }
  function follow(el){
    for(let n=el;n;n=n.parentElement){
      if(n.matches('a[href], area[href]')){log.push(['navigate',n.href]);return;}
      if(!n.matches('button, input[type="submit"], input[type="image"]')||/^(?:button|reset)$/i.test(n.getAttribute('type')??''))continue;
      const form=n.hasAttribute('form')?document.getElementById(n.getAttribute('form')):n.closest('form');
      if(!form)continue;
      if(form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))log.push(['submit',new URL(n.getAttribute('formaction')??form.getAttribute('action')??'',location.href).href]);
      return;
    }
  }
  const classes={};
  for(const [name,...tags] of [['Div','div'],['Button','button'],['Input','input'],['Anchor','a'],['Form','form'],['Select','select'],['TextArea','textarea'],['Template','template'],['Label','label'],['Dialog','dialog'],['Span','span'],['Option','option'],['Image','img'],['IFrame','iframe'],['Media','video','audio'],['FieldSet','fieldset'],['LI','li']])
    for(const tag of tags)classes[tag]={name:'HTML'+name+'Element',type:classes[tag]?.type??class extends HTMLElement{}};
  class SVGElement extends Element{focus(){}blur(){}}
  const make=tag=>{const e=new (classes[tag]?.type??HTMLElement)(tag);if(tag==='template')e.content=new DocumentFragment();return e;};
  class Document extends Node{
    constructor(){super(DOCUMENT);this.focused=null;this.visibilityState='visible';this.hidden=false;this.readyState='complete';this.compatMode='CSS1Compat';this.adoptedStyleSheets=[];this.styleSheets=[];}
    get defaultView(){return window;}
    get documentElement(){return this.children[0]??null;}
    get head(){return this.documentElement.children[0];}
    get body(){return this.documentElement.children[1];}
    get activeElement(){return this.focused??this.body;}
    get baseURI(){return new URL(this.querySelector('base[href]')?.getAttribute('href')??'',location.href).href;}
    hasFocus(){return true;}
    getSelection(){return null;}
    createElement(tag){return make(String(tag).toLowerCase());}
    createElementNS(ns,tag){if(!/svg/.test(ns))return make(tag);const e=new SVGElement(tag);e.namespaceURI=ns;return e;}
    createTextNode(d){return toNode(String(d));}
    createComment(d){const c=new Comment(d);c.ownerDocument=this;return c;}
    createDocumentFragment(){const f=new DocumentFragment();f.ownerDocument=this;return f;}
    createEvent(){return new Event('');}
    importNode(n,deep){return n.cloneNode(deep);}
    adoptNode(n){n.remove();return n;}
    getElementById(id){return this.first(e=>e.attrs.get('id')===id);}
    createTreeWalker(root,show=0xFFFFFFFF,filter=null){
      const accept=typeof filter==='function'?filter:filter?.acceptNode?.bind(filter),w={root,currentNode:root,
        nextNode(){
          const visit=(n,skip)=>{
            let next=skip?null:n.firstChild;
            for(let p=n;!next;p=p.parentNode){if(!p||p===root)return null;next=p.nextSibling;}
            return next;
          };
          for(let n=visit(w.currentNode,false);n;){
            const verdict=((show>>>(n.nodeType-1))&1)?accept?accept(n):1:3;
            if(verdict===1){w.currentNode=n;return n;}
            n=visit(n,verdict===2);
          }
          return null;
        }};
      return w;
    }
  }
  const location={href:url,get origin(){return new URL(this.href).origin;},get pathname(){return new URL(this.href).pathname;},get search(){return new URL(this.href).search;},get hash(){return new URL(this.href).hash;},
    get host(){return new URL(this.href).host;},get hostname(){return new URL(this.href).hostname;},get protocol(){return new URL(this.href).protocol;},
    assign:u=>{log.push(['navigate',String(u)]);},replace:u=>{log.push(['navigate',String(u)]);},reload(){log.push(['reload']);}};
  const timer=(f,ms,more,every)=>{const id=++serial;timers.set(id,{f,more,due:now+Math.max(0,Number(ms)||0),every,ms:Math.max(1,Number(ms)||0)});return id;};
  let window=null,document=null,self=null;
  window=new EventTarget();document=new Document();
  for(const k of ['addEventListener','removeEventListener','dispatchEvent'])window[k]=EventTarget.prototype[k].bind(window);
  const past=way=>(...a)=>{log.push(['history',way,...a]);};
  Object.assign(window,{document,location,history:{state:null,length:1,scrollRestoration:'auto',pushState(){},replaceState(){},go:past('go'),back:past('back'),forward:past('forward')},EventTarget,Event,UIEvent,MouseEvent,PointerEvent,KeyboardEvent,FocusEvent,CustomEvent,InputEvent:UIEvent,WheelEvent:MouseEvent,TouchEvent:UIEvent,MutationObserver,ResizeObserver:Idle,IntersectionObserver:Idle,
    Node,CharacterData,Text,Comment,DocumentFragment,ShadowRoot,Element,HTMLElement,SVGElement,Document,...Object.fromEntries(Object.values(classes).map(c=>[c.name,c.type])),
    NodeFilter:{SHOW_ALL:0xFFFFFFFF,SHOW_ELEMENT:1,SHOW_TEXT:4,FILTER_ACCEPT:1,FILTER_REJECT:2,FILTER_SKIP:3},
    AbortController,AbortSignal,URL,URLSearchParams,
    confirm(...a){log.push(['confirm',this===window||this===self,...a]);return confirm(...a);},open(...a){log.push(['open',...a]);return null;},
    navigator:{userAgent:'Replay',platform:'Replay',maxTouchPoints:0,language:'en',languages:['en'],clipboard:{writeText:async t=>{log.push(['clipboard',t]);}},sendBeacon(...a){log.push(['beacon',...a]);return true;}},
    fetch(...a){log.push(['fetch',...a]);return new Promise(()=>{});},
    setTimeout:(f,ms,...more)=>timer(f,ms,more,false),setInterval:(f,ms,...more)=>timer(f,ms,more,true),clearTimeout:id=>{timers.delete(id);},clearInterval:id=>{timers.delete(id);},
    requestAnimationFrame:f=>{const id=++serial;raf.set(id,f);return id;},cancelAnimationFrame:id=>{raf.delete(id);},
    performance:{now:()=>now,mark(){},measure(){},getEntriesByType:()=>[],getEntriesByName:()=>[],clearMarks(){},clearMeasures(){},timeOrigin:0},matchMedia:q=>({matches:false,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}),
    getComputedStyle:e=>new Proxy({getPropertyValue:k=>e.style.getPropertyValue(k)},{get:(o,k)=>o[k]??(k==='visibility'?'visible':k==='display'?e.hidden?'none':'block':k==='opacity'?'1':k==='pointerEvents'?'auto':k==='direction'?'ltr':typeof k==='string'?e.style[k]:undefined)}),
    getSelection:()=>null,scrollX:0,scrollY:0,innerWidth:800,innerHeight:600,devicePixelRatio:1,isSecureContext:true,CSS:{escape:s=>String(s).replace(/[^\w-]/g,c=>'\\'+c),supports:()=>false},
    localStorage:{getItem:()=>null,setItem(){},removeItem(){}},visualViewport:null,console:{log(){},warn:(...a)=>{log.push(['warn',...a.map(String)]);},error:(...a)=>{log.push(['error',...a.map(String)]);},debug(){},info(){}},
    postMessage(){},structuredClone:v=>JSON.parse(JSON.stringify(v))});
  window.window=window.self=window.top=window.parent=window;
  const root=make('html');document.childNodes.push(root);root.parentNode=document;
  root.append(make('head'),make('body'));
  return {window,document,location,log,watches,observers,timers,raf,
    schedule(f){later=f;},
    failing(f){report=f;},
    global(g){self=g;},
    get now(){return now;},
    due(until){const t=[...timers].filter(([,x])=>x.due<=until).sort((a,b)=>a[1].due-b[1].due||a[0]-b[0])[0];if(!t)return null;const [id,x]=t;now=Math.max(now,x.due);if(x.every)x.due+=x.ms;else timers.delete(id);return ()=>x.f(...x.more);},
    frames(){const fs=[...raf.values()];raf.clear();return fs.map(f=>()=>f(now));},
    reach(t){now=Math.max(now,t);}};
}
