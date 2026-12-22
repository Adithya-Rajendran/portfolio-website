// Pure functions that return JSX or text, translated for every input, and the equality of the values they return.
import { ts, all } from './source.mjs';
import { and, or, not, eq, ite } from './logic.mjs';
import { value, test, pick, NONE, sameTemplate, equal } from './ovl-kit.mjs';
import { text, same } from './ui-components.mjs';

export const OTHER={sort:'Other'};
export const called=(name,...args)=>({sort:'Call',name,args});
export const calls=names=>Object.fromEntries(names.map(n=>[n,args=>called(n,...args)]));
export const rows=(of,each)=>({sort:'Rows',of,each});
export const fnValue=node=>({sort:'Function',node});
export const choice=(cond,yes,no)=>({sort:'Choice',cond,yes,no});
export const int=code=>({sort:'Int',code:String(code)});
export const numbers=list=>({sort:'List',items:list.map(int)});
export const str=(code,opts)=>text(code,opts);
export const el=(tag,attrs={},kids=[])=>({sort:'Node',tag,attrs,kids});

const conj=(...xs)=>{const ys=xs.filter(x=>x!=='true');return ys.includes('false')?'false':ys.length?and(...ys):'true';};
const either=(...xs)=>{const ys=xs.filter(x=>x!=='false');return ys.includes('true')?'true':ys.length?or(...ys):'false';};
const neg=x=>x==='true'?'false':x==='false'?'true':not(x);

export function results(f,env,ctx){
  const out=[],arrays={};
  ctx.others??=0;
  for(const a of all(f.body,ts.isArrayLiteralExpression))
    if(a.elements.length&&a.elements.every(e=>ts.isNumericLiteral(e)&&/^\d+$/.test(e.text)))arrays[a.getText()]=numbers(a.elements.map(e=>Number(e.text)));
  const calc=(e,scope,pc)=>{try{return value(e,scope,ctx,pc);}catch{ctx.others++;return OTHER;}};
  const unknown=()=>{ctx.others++;return ctx.t.bool(ctx.fresh('otherTest'));};
  const decide=(e,scope,pc)=>{try{return test(e,scope,ctx,pc);}catch{return unknown();}};
  function run(statements,pc,scope,breaks){
    let at=pc;
    for(const s of statements){
      if(at==='false')break;
      if(ts.isBlock(s))at=run(s.statements,at,{...scope},breaks);
      else if(ts.isReturnStatement(s)){out.push({when:at,value:s.expression?calc(s.expression,scope,at):NONE,node:s});at='false';}
      else if(ts.isVariableStatement(s)&&(s.declarationList.flags&ts.NodeFlags.Const)&&s.declarationList.declarations.every(d=>ts.isIdentifier(d.name)&&d.initializer))
        for(const d of s.declarationList.declarations)scope[d.name.text]=calc(d.initializer,scope,at);
      else if(ts.isIfStatement(s)){
        const c=decide(s.expression,scope,at);
        const yes=run([s.thenStatement],conj(at,c),{...scope},breaks);
        const no=s.elseStatement?run([s.elseStatement],conj(at,neg(c)),{...scope},breaks):conj(at,neg(c));
        at=either(yes,no);
      }
      else if(ts.isSwitchStatement(s)){
        const d=calc(s.expression,scope,at),clauses=[...s.caseBlock.clauses],hits=new Map(),seen=[],left=[];
        for(const c of clauses)if(ts.isCaseClause(c)){
          let h;
          try{h=equal(d,value(c.expression,scope,ctx,at));}catch{h=unknown();}
          hits.set(c,conj(at,h,...seen.map(neg)));seen.push(h);
        }
        let fall='false';const inner={...scope};
        for(const c of clauses){
          const entry=hits.get(c)??conj(at,...seen.map(neg));
          fall=run(c.statements,either(entry,fall),inner,left);
        }
        at=either(fall,...left,clauses.some(c=>!ts.isCaseClause(c))?'false':conj(at,...seen.map(neg)));
      }
      else if(ts.isBreakStatement(s)&&!s.label&&breaks){breaks.push(at);at='false';}
      else {ctx.others++;out.push({when:at,value:OTHER,node:s});at='false';}
    }
    return at;
  }
  const scope={...arrays,...env};
  if(!ts.isBlock(f.body))out.push({when:'true',value:calc(f.body,scope,'true'),node:f.body});
  else {
    const end=run(f.body.statements,'true',scope,null);
    if(end!=='false')out.push({when:end,value:NONE,node:f.body,end:true});
  }
  return out;
}
export const outcome=list=>list.reduceRight((rest,r)=>pick(r.when,r.value,rest),OTHER);
export const once=list=>and(or(...list.map(r=>r.when)),...list.flatMap((a,i)=>list.slice(i+1).map(b=>not(and(a.when,b.when)))));

const gone=v=>v.sort==='Text'?(v.kind==='none'?'true':neg(v.present)):v.sort==='Id'?eq(v.code,'0'):'false';
export function equalTo(a,b){
  if(!a||!b||a.sort==='Other'||b.sort==='Other')return 'false';
  if(a.sort==='Choice')return ite(a.cond,equalTo(a.yes,b),equalTo(a.no,b));
  if(b.sort==='Choice')return ite(b.cond,equalTo(a,b.yes),equalTo(a,b.no));
  const ga=gone(a),gb=gone(b);
  if(ga==='true'||gb==='true')return conj(ga,gb);
  return ga==='false'&&gb==='false'?alike(a,b):either(conj(ga,gb),conj(neg(ga),neg(gb),alike(a,b)));
}
const alikes=(as,bs)=>as.length===bs.length?conj(...as.map((a,i)=>equalTo(a,bs[i]))):'false';
function alike(a,b){
  if(a.sort==='Template'||b.sort==='Template')return sameTemplate(a,b);
  if(a.sort!==b.sort)return 'false';
  switch(a.sort){
    case 'Text':return (a.kind==='int')===(b.kind==='int')?same({...a,nil:'false'},{...b,nil:'false'}):'false';
    case 'Int':case 'Real':case 'Bool':case 'Id':return eq(a.code,b.code);
    case 'Call':return a.name===b.name?alikes(a.args,b.args):'false';
    case 'List':return alikes(a.items,b.items);
    case 'Rows':return conj(equalTo(a.of,b.of),equalTo(a.each,b.each));
    case 'Function':return a.node===b.node?'true':'false';
    case 'Node':{
      const names=[...new Set([...Object.keys(a.attrs),...Object.keys(b.attrs)])];
      return a.tag===b.tag?conj(...names.map(k=>equalTo(a.attrs[k]??NONE,b.attrs[k]??NONE)),alikes(a.kids,b.kids)):'false';
    }
    default:return 'false';
  }
}
export { NONE };
