// Readers of the texts that decide which picture a browser shows, written from their specifications and not from the site.
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { op, not } from './logic.mjs';

const SPACE=/[\t\n\f\r ]/,SPACES=/[\t\n\f\r ]+/;
export function candidates(text){
  const out=[];let i=0;
  for(;;){
    while(i<text.length&&(SPACE.test(text[i])||text[i]===','))i++;
    if(i>=text.length)return out;
    let url='',rest='';
    while(i<text.length&&!SPACE.test(text[i]))url+=text[i++];
    if(url.endsWith(','))url=url.replace(/,+$/,'');
    else for(let depth=0;i<text.length&&(depth||text[i]!==',');i++){
      if(text[i]==='(')depth++;else if(text[i]===')')depth--;
      rest+=text[i];
    }
    out.push({url,descriptors:rest.split(SPACES).filter(Boolean)});
  }
}
function parts(text,separator){
  const out=[''];let depth=0,quote='';
  for(const c of text){
    if(quote){if(c===quote)quote='';}
    else if(c==='"'||c==="'")quote=c;
    else if(c==='(')depth++;
    else if(c===')')depth--;
    if(c===separator&&!depth&&!quote)out.push('');else out[out.length-1]+=c;
  }
  return out.map(p=>p.trim());
}
const CONDITION='(?:not )?\\([^()]*\\)(?: (?:and|or) \\([^()]*\\))*',LENGTH='[a-z]+\\(.*\\)|\\d+(?:\\.\\d+)?[a-z]+';
const ENTRY=new RegExp('^(?:('+CONDITION+')\\s+)?('+LENGTH+')$');
export const sizesOf=text=>parts(text,',').map(p=>{
  const m=ENTRY.exec(p);
  return m?{media:m[1]??null,length:m[2]}:null;
});
export function mediaTest(text,width){
  if(text===null||text===undefined||text==='all')return 'true';
  if(text==='not all')return 'false';
  const inverse=/^not all and (\(.*\))$/.exec(text);
  if(inverse){const inner=mediaTest(inverse[1],width);return inner&&not(inner);}
  const m=/^\((max|min)-width: (\d+)px\)$/.exec(text);
  return m?op(m[1]==='max'?'<=':'>=',width,m[2]+'.0'):undefined;
}
export function lengthOf(text,width){
  const m=/^(\d+)(px|vw)$/.exec(text);
  if(!m)return undefined;
  return m[2]==='px'?m[1]+'.0':op('/',op('*',m[1]+'.0',width),'100.0');
}
export function declarations(text){
  const out={};
  for(const d of parts(text,';')){const i=d.indexOf(':');if(i>0)out[d.slice(0,i).trim()]=d.slice(i+1).trim();}
  return out;
}
export function rules(css,media=[]){
  const out=[],text=css.replace(/\/\*[\s\S]*?\*\//g,'');
  let start=0,open=0,depth=0,quote='';
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quote){if(c===quote)quote='';}
    else if(c==='"'||c==="'")quote=c;
    else if(c==='{'){if(!depth++)open=i;}
    else if(c==='}'){
      if(--depth)continue;
      const prelude=text.slice(start,open).trim(),body=text.slice(open+1,i);
      if(prelude.startsWith('@media'))out.push(...rules(body,[...media,prelude.slice(6).trim()]));
      else if(!prelude.startsWith('@'))for(const selector of parts(prelude,','))out.push({media,selector:selector.replace(SPACES,' '),decls:declarations(body)});
      start=i+1;
    }else if(c===';'&&!depth)start=i+1;
  }
  return out;
}
export function sheet(source,path){
  const text=source.read(path).replace(/\/\*[\s\S]*?\*\//g,'');
  return [...[...text.matchAll(/@import\s+"([^"]+)"\s*;/g)].flatMap(([,href])=>sheet(source,posix.join(posix.dirname(path),href))),...rules(text)];
}
const PSEUDO=/(\[[^\]]*\])|(^|[\s>+~])?:[a-z-]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?/g;
const attribute=(n,name)=>n.attrs.find(a=>a.name===name)?.value;
function compound(text){
  const [tag]=/^[a-z][\w-]*/i.exec(text)??[],tests=[...text.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([~|^$*]?=)"?([^"\]]*)"?)?\]/g)];
  return n=>(!tag||n.tagName===tag)&&tests.every(([,id,name,key,by,value])=>id?attribute(n,'id')===id:name?(attribute(n,'class')??'').split(/\s+/).includes(name):
    by==='='?attribute(n,key)===value:attribute(n,key)!==undefined);
}
export function mayMatch(selector,node){
  if(selector.includes('::'))return false;
  const bare=selector.replace(PSEUDO,(m,keep,before)=>keep??(before===undefined?'':before+'*')),steps=[];
  let by=' ';
  for(const [,join,part] of bare.matchAll(/\s*([>+~])\s*|((?:\[[^\]]*\]|[^\s>+~[])+)/g)){
    if(join){by=join;continue;}
    steps.push({by,test:compound(part)});by=' ';
  }
  const up=n=>n.parentNode?.tagName?n.parentNode:null;
  const holds=(i,n)=>{
    if(!n||!steps[i].test(n))return false;
    if(i===0||steps[i].by==='+'||steps[i].by==='~')return true;
    if(steps[i].by==='>')return holds(i-1,up(n));
    for(let p=up(n);p;p=up(p))if(holds(i-1,p))return true;
    return false;
  };
  return holds(steps.length-1,node);
}
export function subpaths(d){
  const tokens=String(d).match(/[A-Za-z]|-?(?:\d+(?:\.\d+)?|\.\d+)/g)??[],out=[];
  let x=0,y=0,command='',i=0,path;
  const number=()=>Number(tokens[i++]);
  while(i<tokens.length){
    if(/[A-Za-z]/.test(tokens[i]))command=tokens[i++];
    const relative=command===command.toLowerCase(),kind=command.toUpperCase();
    if(kind==='Z'){path.closed=true;[x,y]=path.points[0];command='';continue;}
    if(!['M','L','H','V'].includes(kind))return null;
    if(kind==='H')x=number()+(relative?x:0);
    else if(kind==='V')y=number()+(relative?y:0);
    else {const a=number(),b=number();x=a+(relative?x:0);y=b+(relative?y:0);}
    if(kind==='M'){path={points:[],closed:false};out.push(path);command=relative?'l':'L';}
    path.points.push([x,y]);
  }
  return out.some(p=>p.points.some(q=>!q.every(Number.isFinite)))?null:out;
}
export function webpSize(bytes){
  if(bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,16)!=='WEBPVP8 ')return null;
  if(bytes.readUIntBE(23,3)!==0x9d012a)return null;
  return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
}
const ARRIVAL='public/arrival/',known=new Map();
export function arrivals(source){
  if(!source.ref)return new Set(readdirSync(join(source.root,ARRIVAL),{recursive:true,withFileTypes:true}).filter(d=>d.isFile())
    .map(d=>ARRIVAL+join(d.parentPath,d.name).slice(join(source.root,ARRIVAL).length).replaceAll('\\','/')));
  if(!known.has(source.ref))known.set(source.ref,new Set(source.git('ls-tree','-r','--name-only',source.ref,'--',ARRIVAL).trim().split('\n')));
  return known.get(source.ref);
}
