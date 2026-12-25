// Rendering, translation and comparison helpers for the landing page and arrival picture proofs (src/pages/site/home.tsx
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { ts } from './source.mjs';
import { and, or, not, eq } from './logic.mjs';
import { renderModule } from './static-render.mjs';
import { programFiles } from './coverage.mjs';
import { term, text } from './ui-components.mjs';
import { value, truthy, pick, unwrap, like, NONE } from './ovl-kit.mjs';

export const HOME='src/pages/site/home.tsx',ARRIVAL='src/pages/site/arrival.tsx',APPROACH='src/pages/site/approach.tsx';
export const DATA='src/pages/site/data.ts',ARTICLE='src/pages/site/article.tsx';
const inner={[HOME]:['pins','introduction','selected'],[ARRIVAL]:['sources','rooms']};

const sites=new WeakMap();
export function siteView(source){
  if(sites.has(source))return sites.get(source);
  programFiles(source);
  const served=Object.create(source,{read:{value:path=>source.read(path)+(Object.hasOwn(inner,path)?'\nexport { '+inner[path].join(', ')+' };\n':'')}});
  const view=renderModule(served);
  for(const key of Object.keys(view.api.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(key);
  const {html}=view.load(ARTICLE);
  const site={load:view.load,web:view.api.modules['@solidjs/web'],html:f=>{try{return html(f);}catch{return undefined;}}};
  sites.set(source,site);
  return site;
}
export function stubbed(site,changes,run){
  const undo=[];
  try{
    for(const [path,fns] of Object.entries(changes)){
      const target=site.load(path);
      for(const [name,f] of Object.entries(fns)){undo.push([target,name,target[name]]);target[name]=f;}
    }
    return run();
  }finally{for(const [target,name,f] of undo.reverse())target[name]=f;}
}
export function recorder(site,names){
  const calls=[];
  const stand=name=>(...args)=>site.web.ssr(['<x-part data-k="'+(calls.push({name,args})-1)+'"></x-part>']);
  return {calls,fns:Object.fromEntries(names.map(n=>[n,stand(n)]))};
}

export function asDom(parsed){
  const convert=(n,up)=>{
    if(n.nodeName==='#text')return n.value;
    if(!n.tagName)return undefined;
    const node=Object.defineProperty({tag:n.tagName,attrs:Object.fromEntries(n.attrs.map(a=>[a.name,a.value])),kids:[]},'up',{value:up});
    node.kids=(n.content??n).childNodes.map(c=>convert(c,node)).filter(c=>c!==undefined);
    return node;
  };
  const root={tag:'#root',attrs:{},kids:[]};
  root.kids=parsed.childNodes.map(c=>convert(c,root)).filter(c=>c!==undefined);
  return root;
}
export const dom=markup=>markup===undefined?undefined:asDom(parseFragment(markup));
const joined=kids=>{
  const out=[];
  for(const k of kids){
    if(typeof k==='string'&&typeof out.at(-1)==='string')out[out.length-1]+=k;
    else out.push(k);
  }
  return out.filter(k=>k!=='');
};
export const el=(tag,attrs={},...kids)=>({tag,attrs:Object.fromEntries(Object.entries(attrs).filter(([,v])=>v!==undefined&&v!==null&&v!==false)
  .map(([k,v])=>[k,v===true?'':String(v)])),kids:kids.flat().filter(k=>k!==undefined&&k!==null&&k!==false)});
export function sameDom(a,b){
  if(typeof a==='string'||typeof b==='string'||!a||!b)return a===b&&a!==undefined;
  const ka=Object.keys(a.attrs).sort(),kb=Object.keys(b.attrs).sort();
  if(a.tag!==b.tag||ka.join('\n')!==kb.join('\n')||ka.some(k=>a.attrs[k]!==b.attrs[k]))return false;
  const x=joined(a.kids),y=joined(b.kids);
  return x.length===y.length&&x.every((k,i)=>sameDom(k,y[i]));
}
export const shown=n=>n===undefined?'':typeof n==='string'?n:n.kids.map(shown).join('');
export const classesOf=n=>(n?.attrs?.class??'').split(/\s+/).filter(Boolean);
export function elementsOf(root){
  const out=[];
  const walk=n=>{if(typeof n==='string')return;out.push(n);n.kids.forEach(walk);};
  root?.kids.forEach(walk);
  return out;
}
function compound(textual){
  const tests=[];
  let rest=textual;
  const take=(re,f)=>{const m=re.exec(rest);if(!m)return false;rest=rest.slice(m[0].length);tests.push(f(m));return true;};
  while(rest){
    if(!(take(/^[a-z][a-z0-9-]*/,m=>n=>n.tag===m[0])||take(/^\.([\w-]+)/,m=>n=>classesOf(n).includes(m[1]))||take(/^#([\w-]+)/,m=>n=>n.attrs.id===m[1])||
      take(/^\[([\w-]+)(?:="([^"]*)")?\]/,m=>n=>m[1] in n.attrs&&(m[2]===undefined||n.attrs[m[1]]===m[2]))||
      take(/^:not\(\[([\w-]+)\]\)/,m=>n=>!(m[1] in n.attrs))))return ()=>false;
  }
  return n=>tests.every(f=>f(n));
}
export function matches(node,selector){
  return selector.split(',').some(one=>{
    const steps=one.trim().split(/\s+/).map(compound);
    if(!steps.at(-1)(node))return false;
    let at=node.up;
    for(const step of steps.slice(0,-1).reverse()){
      while(at&&!step(at))at=at.up;
      if(!at)return false;
      at=at.up;
    }
    return true;
  });
}
export const select=(root,selector)=>elementsOf(root).filter(n=>matches(n,selector));
export const closest=(node,selector)=>{for(let n=node;n;n=n.up)if(matches(n,selector))return n;return undefined;};

export function polygons(d){
  const words=(d??'').match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g)??[],out=[];
  let x=0,y=0,start=[0,0],command='',i=0;
  while(i<words.length){
    if(/[a-zA-Z]/.test(words[i]))command=words[i++];
    const kind=command.toUpperCase(),relative=command!==kind;
    if(kind==='Z'){[x,y]=start;continue;}
    if(!'MLHV'.includes(kind)||!command||i>=words.length)return [];
    const [n,k]=[Number(words[i]),Number(words[i+1])];
    i+=kind==='M'||kind==='L'?2:1;
    if(kind==='H')x=relative?x+n:n;
    else if(kind==='V')y=relative?y+n:n;
    else{x=relative?x+n:n;y=relative?y+k:k;}
    if(kind==='M'){start=[x,y];out.push([]);command=relative?'l':'L';}
    out.at(-1)?.push([x,y]);
  }
  return out;
}

const T='true',F='false';
export const both=(...xs)=>{const ys=xs.flat().filter(x=>x!==T);return ys.includes(F)?F:ys.length?and(...ys):T;};
export const some=(...xs)=>{const ys=xs.flat().filter(x=>x!==F);return ys.includes(T)?T:ys.length?or(...ys):F;};
const same=(a,b)=>a===b?T:a===T?b:b===T?a:a===F?not(b):b===F?not(a):eq(a,b);
const UNKNOWN={sort:'Unknown'};
const literal=(ctx,s)=>({...text(ctx.lits.code(s),{kind:'literal'}),value:s});
const children=n=>ts.isJsxElement(n)?n.children.flatMap(c=>ts.isJsxText(c)?(c.containsOnlyTriviaWhiteSpaces?[]:[c]):
  ts.isJsxExpression(c)?(c.expression?[c.expression]:[]):[c]):[];
const test=(v,ctx)=>v.sort==='Unknown'?ctx.t.bool(ctx.fresh('unknownTest')):truthy(v);
export function translated(expr,env,ctx){
  const e=unwrap(expr),key=e.getText();
  if(Object.hasOwn(env,key))return env[key];
  if(ts.isJsxElement(e)||ts.isJsxSelfClosingElement(e)){
    const o=ts.isJsxElement(e)?e.openingElement:e,attrs={};
    for(const a of o.attributes.properties){
      if(!ts.isJsxAttribute(a)){attrs['...']=UNKNOWN;continue;}
      const init=a.initializer;
      attrs[a.name.getText()]=!init?{sort:'Bool',code:T}:translated(ts.isJsxExpression(init)?init.expression:init,env,ctx);
    }
    return {sort:'Node',tag:o.tagName.getText(),attrs,kids:children(e).map(k=>ts.isJsxText(k)?term(k,env,ctx):translated(k,env,ctx))};
  }
  if(ts.isConditionalExpression(e))return pick(test(translated(e.condition,env,ctx),ctx),translated(e.whenTrue,env,ctx),translated(e.whenFalse,env,ctx));
  if(ts.isBinaryExpression(e)){
    const k=e.operatorToken.kind,both_=k===ts.SyntaxKind.AmpersandAmpersandToken;
    if(both_||k===ts.SyntaxKind.BarBarToken){
      const a=translated(e.left,env,ctx),b=translated(e.right,env,ctx),c=test(a,ctx);
      return both_?pick(c,b,a):pick(c,a,b);
    }
  }
  if(ts.isCallExpression(e)){
    const f=unwrap(e.expression);
    if(ts.isIdentifier(f)&&ctx.parts.includes(f.text))return {sort:'Part',name:f.text,args:e.arguments.map(a=>translated(a,env,ctx))};
    if(ts.isPropertyAccessExpression(f)&&f.name.text==='map'&&e.arguments.length===1){
      const seq=translated(f.expression,env,ctx);
      if(seq.sort==='Seq')return {sort:'List',seq,fn:unwrap(e.arguments[0])};
    }
    return UNKNOWN;
  }
  try{return value(e,env,ctx);}catch{return UNKNOWN;}
}
const given=(ctx,v)=>typeof v==='string'?literal(ctx,v):v===true?{sort:'Bool',code:T}:v;
export const node=(ctx,tag,attrs={},...kids)=>({sort:'Node',tag,attrs:Object.fromEntries(Object.entries(attrs).map(([k,v])=>[k,given(ctx,v)])),
  kids:kids.flat().map(k=>given(ctx,k))});
export const part=(ctx,name,...args)=>({sort:'Part',name,args:args.map(a=>given(ctx,a))});
export const when=(cond,v)=>({sort:'Choice',cond,yes:v,no:NONE});
export const list=(seq,fn)=>({sort:'List',seq,fn});

export function empty(v){
  switch(v.sort){
    case 'Bool':return T;
    case 'Id':return eq(v.code,0);
    case 'Text':return v.kind==='none'?T:v.kind==='literal'?(v.value===''?T:F):not(truthy(v));
    case 'Choice':return some(both(v.cond,empty(v.yes)),both(not(v.cond),empty(v.no)));
    default:return F;
  }
}
function pieces(kids){
  const out=[];
  for(const p of kids.flatMap(k=>k.sort==='Template'?k.parts:k.sort==='Text'&&k.kind==='literal'?[k.value]:[k])){
    if(typeof p==='string'&&typeof out.at(-1)==='string')out[out.length-1]+=p;
    else out.push(p);
  }
  return out.filter(p=>p!=='');
}
const sameKids=(a,b)=>{
  const x=pieces(a),y=pieces(b);
  return x.length!==y.length?F:both(x.map((p,i)=>typeof p==='string'||typeof y[i]==='string'?(p===y[i]?T:F):sameTree(p,y[i])));
};
const nested=fn=>ts.isIdentifier(fn)?fn.text:fn;
export function sameTree(a,b){
  if(a.sort==='Unknown'||b.sort==='Unknown')return F;
  if(a.sort==='Choice'||b.sort==='Choice'){
    if(a.sort!==b.sort)return F;
    const absent=v=>v.sort==='Text'&&v.kind!=='literal'||v.sort==='Id'||v.sort==='Bool';
    return both(same(a.cond,b.cond),sameTree(a.yes,b.yes),absent(a.no)&&absent(b.no)?or(a.cond,and(empty(a.no),empty(b.no))):sameTree(a.no,b.no));
  }
  if(a.sort==='Node'){
    if(b.sort!=='Node'||a.tag!==b.tag)return F;
    const ka=Object.keys(a.attrs).sort(),kb=Object.keys(b.attrs).sort();
    return ka.join()!==kb.join()?F:both(ka.map(k=>sameTree(a.attrs[k],b.attrs[k])),sameKids(a.kids,b.kids));
  }
  if(a.sort==='Part')return b.sort!=='Part'||a.name!==b.name||a.args.length!==b.args.length?F:both(a.args.map((x,i)=>sameTree(x,b.args[i])));
  if(a.sort==='List')return b.sort==='List'&&a.seq.name===b.seq.name&&nested(a.fn)===nested(b.fn)?T:F;
  if(a.sort==='Seq')return b.sort==='Seq'&&a.name===b.name?T:F;
  if(a.sort==='Bool'&&b.sort==='Bool')return same(a.code,b.code);
  if(['Node','Part','List','Seq'].includes(b.sort))return F;
  try{return like(a,b);}catch{return F;}
}
export function drawn(v,cond=T,around=[]){
  switch(v.sort){
    case 'Node':return [{node:v,cond,around},...v.kids.flatMap(k=>drawn(k,cond,[...around,v]))];
    case 'Part':return [{node:v,cond,around}];
    case 'Choice':return [...drawn(v.yes,both(cond,v.cond),around),...drawn(v.no,both(cond,not(v.cond)),around)];
    default:return [];
  }
}

export function scenario(ctx,pairs){
  const inputs=new Map(),premise=[];
  for(const [v,x] of pairs){
    if(v.sort==='Int'){premise.push(eq(v.code,x));continue;}
    if(x===null||x===undefined){premise.push(v.sort==='Id'?eq(v.code,0):not(v.present));continue;}
    const code=ctx.lits.code(typeof x==='string'?x:ctx.nameOf(x));
    inputs.set(x,code);
    premise.push(eq(v.code,code));
    if(v.sort==='Text'&&v.present!=='true')premise.push(v.present);
    if(v.sort==='Text'&&v.truthy!==undefined&&v.truthy!==v.present)premise.push(x===''?not(v.truthy):v.truthy);
  }
  return {premise:and(...premise),inputs};
}
const partial=(v,s,ctx,next)=>{
  if(typeof v==='string')return s.startsWith(v)?next(s.slice(v.length)):F;
  switch(v.sort){
    case 'Text':{
      if(v.kind==='none')return next(s);
      if(v.kind==='literal')return s.startsWith(v.value)?next(s.slice(v.value.length)):F;
      const hits=[...ctx.inputs].filter(([x])=>typeof x==='string'&&s.startsWith(x)).map(([x,code])=>both(eq(v.code,code),next(s.slice(x.length))));
      return v.present==='true'?some(hits):some(both(not(v.present),next(s)),both(v.present,some(hits)));
    }
    case 'Int':{const m=/^(?:0|-?[1-9]\d*)/.exec(s);return m?both(eq(v.code,Number(m[0])<0?'(- '+-Number(m[0])+')':m[0]),next(s.slice(m[0].length))):F;}
    default:return F;
  }
};
const whole=(parts,s,ctx)=>parts.length?partial(parts[0],s,ctx,rest=>whole(parts.slice(1),rest,ctx)):s===''?T:F;
function attribute(v,s,ctx){
  switch(v.sort){
    case 'Bool':return s===''?v.code:s===undefined?not(v.code):F;
    case 'Choice':return some(both(v.cond,attribute(v.yes,s,ctx)),both(not(v.cond),attribute(v.no,s,ctx)));
    case 'Text':
      if(s===undefined)return v.kind==='none'?T:not(v.present);
      return both(v.kind==='none'?F:v.present,v.kind==='none'?F:whole([v],s,ctx));
    case 'Template':return s===undefined?F:whole(v.parts,s,ctx);
    default:return F;
  }
}
function argument(v,x,ctx){
  if(v.sort==='Text'){
    if(x===undefined||x===null)return both(v.kind==='none'?T:not(v.present),same(v.nil??F,x===null?T:F));
    if(v.kind==='literal')return x===v.value?T:F;
    return v.kind!=='none'&&ctx.inputs.has(x)?both(v.present,eq(v.code,ctx.inputs.get(x))):F;
  }
  if(v.sort==='Id')return x===null||x===undefined?both(eq(v.code,0),same(v.nil,x===null?T:F)):ctx.inputs.has(x)?eq(v.code,ctx.inputs.get(x)):F;
  if(v.sort==='Template')return typeof x==='string'?whole(v.parts,x,ctx):F;
  if(v.sort==='Int')return typeof x==='number'?eq(v.code,x):F;
  if(v.sort==='Seq')return ctx.inputs.has(x)&&ctx.inputs.get(x)===v.name?T:F;
  return F;
}
const resolved=(n,calls)=>typeof n==='string'?n:n.tag==='x-part'?{tag:'x-part',attrs:{call:JSON.stringify(calls[Number(n.attrs['data-k'])])},kids:[]}:
  {tag:n.tag,attrs:n.attrs,kids:n.kids.map(k=>resolved(k,calls))};
export function observed(vs,xs,ctx){
  if(!vs.length)return xs.length?F:T;
  const [v,...rest]=vs;
  switch(v.sort){
    case 'Bool':return observed(rest,xs,ctx);
    case 'Id':return both(eq(v.code,0),observed(rest,xs,ctx));
    case 'Choice':return some(both(v.cond,observed([v.yes,...rest],xs,ctx)),both(not(v.cond),observed([v.no,...rest],xs,ctx)));
    case 'List':return observed([...ctx.items(v),...rest],xs,ctx);
    case 'Template':return observed([...v.parts.map(p=>typeof p==='string'?{sort:'Text',kind:'literal',value:p}:p),...rest],xs,ctx);
    case 'Text':case 'Int':
      if(v.kind==='none'||v.kind==='literal'&&v.value==='')return observed(rest,xs,ctx);
      return partial(v,typeof xs[0]==='string'?xs[0]:'',ctx,s=>observed(rest,typeof xs[0]==='string'?[...(s?[s]:[]),...xs.slice(1)]:xs,ctx));
    case 'Part':{
      const x=xs[0];
      if(!x||typeof x==='string')return F;
      if(x.tag!=='x-part')return both(ctx.inner?.[v.name]&&sameDom(resolved(x,ctx.calls),resolved(ctx.inner[v.name],ctx.calls))?T:F,observed(rest,xs.slice(1),ctx));
      const call=ctx.calls[Number(x.attrs['data-k'])];
      return call.name!==v.name||call.args.length!==v.args.length?F:both(v.args.map((a,i)=>argument(a,call.args[i],ctx)),observed(rest,xs.slice(1),ctx));
    }
    case 'Node':{
      const x=xs[0];
      if(!x||typeof x==='string'||x.tag!==v.tag||Object.keys(x.attrs).some(k=>!Object.hasOwn(v.attrs,k)))return F;
      return both(Object.entries(v.attrs).map(([k,a])=>attribute(a,x.attrs[k],ctx)),observed(v.kids,joined(x.kids),ctx),observed(rest,xs.slice(1),ctx));
    }
    default:return F;
  }
}
export function pinned(source,path,lines){
  const text=source.read(path);
  for(const line of lines)assert(text.includes(line),'Unexpected text in '+path+'  '+line);
  return text;
}
