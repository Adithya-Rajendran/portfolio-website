// Style sheet rules, CSS lengths, media queries and sizes hints as linear terms over the viewport, for the landing page and
import { and, or, ite, not } from './logic.mjs';
import { add, sub, mul, div, le, max, min } from './scalars.mjs';

export const exact=x=>{
  if(typeof x==='object')return x;
  const m=/^(-?)(\d+)(?:\.(\d+))?$/.exec(String(x));
  if(!m)throw new Error('Expected an ordinary decimal, got '+x);
  return {n:BigInt(m[1]+m[2]+(m[3]??'')),e:(m[3]??'').length};
};
const scaled=(x,e)=>x.n*10n**BigInt(e-x.e);
export const plus=(...xs)=>xs.map(exact).reduce((a,b)=>{const e=Math.max(a.e,b.e);return {n:scaled(a,e)+scaled(b,e),e};});
export const times=(...xs)=>xs.map(exact).reduce((a,b)=>({n:a.n*b.n,e:a.e+b.e}));
export const minus=(a,b)=>plus(a,times(-1,b));
export const dot=(a,b)=>plus(...a.map((x,i)=>times(x,b[i])));
export const numeral=x=>{
  const {n,e}=exact(x),s=String(n<0n?-n:n).padStart(e+1,'0'),t=s.slice(0,s.length-e)+'.'+(s.slice(s.length-e)||'0');
  return n<0n?'(- '+t+')':t;
};

const squeeze=s=>s.trim().replace(/\s+/g,' ');
export function rules(text){
  const css=text.replace(/\/\*[\s\S]*?\*\//g,''),out=[];
  const close=i=>{let depth=1;while(depth){const c=css[++i];if(c==='{')depth++;if(c==='}')depth--;}return i;};
  const read=(from,to,at)=>{
    let start=from;
    for(let i=from;i<to;i++){
      if(css[i]===';')start=i+1;
      if(css[i]!=='{')continue;
      const head=squeeze(css.slice(start,i)),end=close(i);
      if(/^@(?:media|supports)\b/.test(head))read(i+1,end,[...at,head]);
      else if(!head.startsWith('@'))out.push({at,selector:head,each:head.split(/,(?![^(]*\))/).map(s=>s.trim()),
        set:Object.fromEntries(css.slice(i+1,end).split(';').map(squeeze).filter(Boolean)
          .map(d=>[d.slice(0,d.indexOf(':')).trim(),d.slice(d.indexOf(':')+1).trim()]))});
      i=end;start=end+1;
    }
  };
  read(0,css.length,[]);
  return out;
}
const setting=(list,selector,property)=>list.filter(r=>r.each.includes(selector)&&Object.hasOwn(r.set,property));
export const declared=(list,selector,property,at='')=>setting(list,selector,property).filter(r=>r.at.join(' ')===at).at(-1)?.set[property];
export const styled=(list,name)=>list.some(r=>new RegExp('\\.'+name+'(?![\\w-])').test(r.selector));
export const shape=text=>{const m=/^([\d.]+) ?\/ ?([\d.]+)$/.exec(text??'');return m?[real(m[1]),real(m[2])]:undefined;};

const real=s=>{const [a,b='']=s.split('.');return (a||'0')+'.'+(b||'0');};
const percent=s=>{const [a,b='']=s.split('.'),d=a.padStart(3,'0');return d.slice(0,-2)+'.'+d.slice(-2)+b;};
export function length(text,view,vars={}){
  const tokens=(text??'none').match(/var\(--[\w-]+\)|[a-z]+\(|(?:\d+\.?\d*|\.\d+)(?:px|vw|svh|%)?|[-+*/(),]|\S+/g)??[];
  let i=0;
  const factor=()=>{
    const t=tokens[i++];
    let m=/^var\((--[\w-]+)\)$/.exec(t);
    if(m)return Object.hasOwn(vars,m[1])?vars[m[1]]:view.other();
    if(t==='('||t==='calc('){const v=sum();i++;return v;}
    if(t==='clamp('||t==='min('||t==='max('){
      const xs=[sum()];
      while(tokens[i]===','){i++;xs.push(sum());}
      i++;
      return t==='clamp('?max(xs[0],min(xs[1],xs[2])):xs.reduce(t==='min('?min:max);
    }
    m=/^([\d.]+)(px|vw|svh|%)?$/.exec(t??'');
    if(!m)return view.other();
    return !m[2]||m[2]==='px'?real(m[1]):mul(percent(m[1]),view[{vw:'width',svh:'height','%':'base'}[m[2]]]);
  };
  const product=()=>{let v=factor();while(tokens[i]==='*'||tokens[i]==='/'){const f=tokens[i++]==='*'?mul:div;v=f(v,factor());}return v;};
  function sum(){let v=product();while(tokens[i]==='+'||tokens[i]==='-'){const f=tokens[i++]==='+'?add:sub;v=f(v,product());}return v;}
  const v=sum();
  return i===tokens.length?v:view.other();
}
export function track(columns,gap,content,k=0){
  const repeat=/^repeat\((\d+), minmax\(0, 1fr\)\)$/.exec(columns);
  const parts=repeat?Array(Number(repeat[1])).fill('1'):columns.split(' ').map(c=>/^(\d+)fr$/.exec(c)?.[1]);
  const total=parts.reduce((s,p)=>s+Number(p),0),free=parts.length>1?sub(content,mul((parts.length-1)+'.0',gap)):content;
  return parts.length===1?free:div(mul(parts[k]+'.0',free),total+'.0');
}

export function media(text,view){
  if(text===undefined||text==='all')return 'true';
  if(text==='not all')return 'false';
  const query=q=>{
    let m=/^\((max|min)-(width|height): (\d+(?:\.\d+)?)px\)$/.exec(q);
    if(m)return m[1]==='max'?le(view[m[2]],real(m[3])):le(real(m[3]),view[m[2]]);
    m=/^\((max|min)-aspect-ratio: (\d+) ?\/ ?(\d+)\)$/.exec(q);
    if(m){
      const across=mul(m[3]+'.0',view.width),down=mul(m[2]+'.0',view.height);
      return m[1]==='max'?le(across,down):le(down,across);
    }
    return q==='(pointer: coarse)'&&view.coarse?view.coarse:not(le(view.other(),view.other()));
  };
  return or(...text.split(',').map(all=>and(...all.trim().split(' and ').map(query))));
}
export const computed=(list,selector,property,view,vars={})=>setting(list,selector,property).reduce((old,r)=>{
  const on=r.at.map(a=>a.startsWith('@media ')?media(a.slice(7),view):not(le(view.other(),view.other()))),v=length(r.set[property],view,vars);
  return on.length?ite(and(...on),v,old??view.other()):v;
},undefined);
export function hint(text,view){
  const entries=(text??'none').split(/,(?![^(]*\))/).map(s=>s.trim());
  return entries.reduceRight((rest,entry)=>{
    const m=/^(\([^()]*\)(?: and \([^()]*\))*) (.+)$/.exec(entry);
    return m?ite(media(m[1],view),length(m[2],view),rest):length(entry,view);
  },mul('1.0',view.width));
}
