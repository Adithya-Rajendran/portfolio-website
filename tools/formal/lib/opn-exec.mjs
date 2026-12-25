// Symbolic execution for the page opening: lib/sta-exec.mjs with variables that change, loops over elements, templates, dynamic imports and promises.
import { ts } from './source.mjs';
import { op, and } from './logic.mjs';
import { tpl, sameTemplate, unwrap } from './ovl-kit.mjs';
import { decimal } from './ui-components.mjs';
import { machine, solidHosts, host, object, scopeOf, choose, conj, disj, no, strict, truthy, effects, clean, codeOf,
  Bool, UNDEFINED, NULL, MISSING, present } from './sta-exec.mjs';

const K=ts.SyntaxKind;
const unknown=what=>{throw new Error('Unmodelled '+what);};
const nothing=v=>v?.sort==='Text'&&v.kind==='none';
const reference=v=>['Record','Tuple','Function','Host','Object'].includes(v.sort);
const lineOf=n=>n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1;
export const cell=value=>({sort:'Cell',value});
export const Real=code=>({sort:'Real',code:String(code)});
export const each=(name,element,some)=>object(name,{},{open:true,each:{element,some}});

function split(v){
  if(v.sort==='Template')return v.parts;
  if(v.sort==='Text'&&v.kind==='literal')return [v.value];
  return [v];
}
function differs(a,b){
  if(a.sort==='Choice')return choose(a.cond,Bool(differs(a.yes,b)),Bool(differs(a.no,b))).code;
  if(b.sort==='Choice')return choose(b.cond,Bool(differs(a,b.yes)),Bool(differs(a,b.no))).code;
  if(reference(a)&&reference(b))return a===b?'false':'true';
  return no(strict(a,b));
}

export function engine(t,source){
  const M=machine(t,source),S=solidHosts(M),base={ev:M.ev,prop:M.prop,apply:M.apply};
  const fault=(g,what)=>{if(g!=='false')M.trace.faults.push({when:g,what});};
  M.methods={};
  M.hosts={...S.env,
    createEffect:host('createEffect',(args,g)=>{M.emit('createEffect',g,{args});return UNDEFINED;}),
    onCleanup:host('onCleanup',(args,g)=>{M.emit('onCleanup',g,{args});return UNDEFINED;})};
  M.signals=S.signals;M.first=[];
  const made=M.hosts.createSignal;
  M.hosts.createSignal=host('createSignal',(args,g)=>{const r=made.call(args,g),s=S.signals.at(-1);s.value=M.first.length?M.first.shift():args[0]??UNDEFINED;return r;});
  M.say=(name,result=UNDEFINED)=>host(name,(args,g)=>{M.emit(name,g,{args});return result;});
  M.promise=name=>{
    const p=object(name,{},{open:true});
    p.props.then=host(name+'.then',(args,g)=>{M.emit('then',g,{args,of:p});return p.next??=M.promise(name+'.then()');}); // eslint-disable-line unicorn/no-thenable
    p.props.catch=host(name+'.catch',(args,g)=>{M.emit('catch',g,{args,of:p});return p.caught??=M.promise(name+'.catch()');});
    return p;
  };

  M.prop=(v,name,g)=>{
    if(v.sort==='Choice')return choose(v.cond,M.prop(v.yes,name,conj(g,v.cond)),M.prop(v.no,name,conj(g,no(v.cond))));
    if(v.sort==='Bool')return UNDEFINED;
    if(v.sort==='Text'&&!nothing(v)&&M.methods[name]){fault(conj(g,no(v.present)),name+' of an absent text');return M.methods[name](v);}
    return base.prop(v,name,g);
  };
  M.apply=(f,args,g)=>{
    if(f.sort==='Choice')return choose(f.cond,M.apply(f.yes,args,conj(g,f.cond)),M.apply(f.no,args,conj(g,no(f.cond))));
    if(nothing(f)){fault(g,'call of an absent value');return UNDEFINED;}
    if(f.sort==='Function'&&ts.isBlock(f.node.body)){
      const out={returns:[],ledger:[],branches:[]},local=M.enter(f.node,f.env,args,g);
      const end=block(f.node.body.statements,local,g,out);
      return result(out,end);
    }
    return base.apply(f,args,g);
  };
  M.ev=(expr,env,g)=>{
    const e=unwrap(expr);
    if(ts.isIdentifier(e)&&e.text in env&&env[e.text].sort==='Cell')return env[e.text].value;
    if(ts.isBinaryExpression(e)){
      const k=e.operatorToken.kind;
      if(k===K.EqualsToken){
        if(!ts.isIdentifier(e.left)||!(e.left.text in env)||env[e.left.text].sort!=='Cell')unknown('write to '+e.left.getText());
        const v=M.ev(e.right,env,g),c=env[e.left.text];
        c.value=choose(g,v,c.value);M.emit('assign',g,{variable:e.left.text,cell:c,value:v});
        return v;
      }
      if(k===K.InstanceOfKeyword){
        const v=M.ev(e.left,env,g),name=e.right.getText();
        return v.instance?.[name]===undefined?unknown('instanceof '+name):Bool(v.instance[name]);
      }
      if(k===K.EqualsEqualsEqualsToken||k===K.ExclamationEqualsEqualsToken){
        const other=differs(M.ev(e.left,env,g),M.ev(e.right,env,g));
        return Bool(k===K.EqualsEqualsEqualsToken?no(other):other);
      }
      if(k===K.PlusToken){
        const a=M.ev(e.left,env,g),b=M.ev(e.right,env,g);
        if([a,b].some(v=>v.sort==='Text'||v.sort==='Template'))return tpl(...split(a),...split(b));
        return unknown('sum');
      }
      if(k===K.AsteriskToken){
        const [a,b]=[M.ev(e.left,env,g),M.ev(e.right,env,g)].map(v=>v.sort==='Int'&&/^\d+$/.test(v.code)?Real(decimal(Number(v.code))):v);
        return a.sort==='Real'&&b.sort==='Real'&&[a,b].some(v=>/^\d/.test(v.code))?Real(op('*',a.code,b.code)):unknown('product');
      }
    }
    if(ts.isTemplateExpression(e))return tpl(e.head.text,...e.templateSpans.flatMap(s=>[...split(M.ev(s.expression,env,g)),s.literal.text]));
    if(ts.isNewExpression(e))return M.apply(M.ev(e.expression,env,g),(e.arguments??[]).map(a=>M.ev(a,env,g)),g);
    if(ts.isCallExpression(e)&&e.expression.kind===K.ImportKeyword)return M.apply(env.import??unknown('import'),e.arguments.map(a=>M.ev(a,env,g)),g);
    if(ts.isFunctionExpression(e)&&e.name&&!e.asteriskToken&&!e.modifiers?.length)return {sort:'Function',node:e,env};
    if(ts.isArrayLiteralExpression(e)&&e.elements.length&&!e.elements.some(ts.isSpreadElement)){
      const items=e.elements.map(x=>M.ev(x,env,g));
      if(items.every(reference))return {sort:'Tuple',items};
    }
    if(ts.isJsxFragment(e))return {sort:'Node',tag:'',attrs:{},kids:e.children.flatMap(c=>ts.isJsxText(c)?c.containsOnlyTriviaWhiteSpaces?[]:[M.lit(c.text.trim())]:
      ts.isJsxExpression(c)?c.expression?[M.ev(c.expression,env,g)]:[]:[M.ev(c,env,g)])};
    return base.ev(e,env,g);
  };

  const safely=(f,fallback)=>{
    try{return f();}
    catch(e){M.trace.unmodelled.push(String(e?.message??e).split('\n')[0]);return fallback;}
  };
  const names=n=>ts.isIdentifier(n)?[n.text]:n.elements.flatMap(x=>ts.isOmittedExpression(x)?[]:names(x.name));
  function block(statements,env,pc,out){
    for(const n of statements)pc=walk(n,env,pc,out);
    return pc;
  }
  function walk(n,env,pc,out){
    if(ts.isBlock(n))return block(n.statements,Object.create(env),pc,out);
    out.ledger.push({line:lineOf(n),kind:K[n.kind],pc});
    if(ts.isIfStatement(n)){
      const c=safely(()=>M.test(n.expression,env,pc),MISSING);
      const yes=conj(pc,c===MISSING?'false':c),other=conj(pc,c===MISSING?'true':no(c));
      out.branches.push({line:lineOf(n),kind:'if',yes,no:other,both:true});
      return disj(walk(n.thenStatement,env,yes,out),n.elseStatement?walk(n.elseStatement,env,other,out):other);
    }
    if(ts.isReturnStatement(n)){out.returns.push([pc,n.expression?safely(()=>M.ev(n.expression,env,pc),MISSING):UNDEFINED]);return 'false';}
    if(ts.isForOfStatement(n)&&!n.awaitModifier){
      const list=safely(()=>M.ev(n.expression,env,pc),MISSING),inner=Object.create(env),d=n.initializer.declarations?.[0];
      if(!list.each||!d){M.trace.unmodelled.push('loop over '+n.expression.getText());block([n.statement],inner,'false',out);return pc;}
      safely(()=>M.bind(d.name,list.each.element,inner,pc));
      walk(n.statement,inner,conj(pc,list.each.some),out);
      return pc;
    }
    if(ts.isVariableStatement(n)){
      const fixed=!!(n.declarationList.flags&ts.NodeFlags.Const);
      for(const d of n.declarationList.declarations)safely(()=>{
        const v=d.initializer?safely(()=>M.ev(d.initializer,env,pc),MISSING):fixed?MISSING:UNDEFINED;
        if(v===MISSING)for(const x of names(d.name))env[x]=MISSING;
        else M.bind(d.name,fixed?v:cell(v),env,pc);
      });
      return pc;
    }
    if(ts.isExpressionStatement(n)){safely(()=>M.ev(n.expression,env,pc));return pc;}
    M.trace.unmodelled.push('statement '+K[n.kind]);
    return pc;
  }
  function result(out,end){
    const returns=[...out.returns];
    const last=end==='false'&&returns.length?returns.pop()[1]:UNDEFINED;
    return returns.reduceRight((rest,[pc,v])=>choose(pc,v,rest),last);
  }
  M.exec=(node,name,env,args=[],{digest,notes='',label='Function '+name}={})=>{
    const out={name,value:MISSING,effects:[],faults:[],unmodelled:[],env:{}},outer=M.trace;
    if(!node?.body){out.unmodelled.push('No function '+name);return out;}
    M.trace=out;
    try{
      if(digest===undefined)source.record(label,[node]);
      else source.review(label,[node],digest,[...node.parameters.flatMap(p=>p.initializer?[p.initializer]:[]),node.body]);
      const local=out.env=safely(()=>M.enter(node,env,args,'true'),Object.create(env));
      if(!ts.isBlock(node.body)){
        out.value=safely(()=>M.ev(node.body,local,'true'),MISSING);
        source.account(t,node,name,'body',{notes});
        return out;
      }
      const run={returns:[],ledger:[],branches:[]},end=block(node.body.statements,local,'true',run);
      out.value=result(run,end);
      for(const [i,b] of run.branches.entries())for(const [side,pc] of [['taken',b.yes],['skipped',b.no]])t.path(name+' L'+b.line+' if '+(i+1)+' '+side,pc);
      source.account(t,node,name,'control',{notes,statements:run.ledger.length,branches:run.branches,ledger:run.ledger});
      return out;
    }finally{M.trace=outer;}
  };
  M.call=(f,name,args,options)=>M.exec(f?.sort==='Function'?f.node:undefined,name,f?.env,args,options);
  M.result=(f,args)=>M.probe(()=>M.apply(f,args,'true')).value;
  return M;
}

export const fn1=v=>v?.sort==='Function'?v:undefined;
export const field=(v,k)=>v?.sort==='Record'?v.fields[k]??MISSING:MISSING;
export const attr=(v,k)=>v?.sort==='Node'?v.attrs[k]??MISSING:MISSING;
export const kid=(v,i)=>v?.sort==='Node'?v.kids[i]??MISSING:MISSING;
export const keysOf=v=>Object.keys((v?.sort==='Record'?v.fields:v?.sort==='Node'?v.attrs:undefined)??{}).sort().join(' ');
export const branch=(v,side)=>v?.sort==='Choice'?v[side]:MISSING;
export const isWord=(v,s)=>v?.sort==='Text'&&v.kind==='literal'&&v.value===s?'true':'false';
export const isNothing=(v,nil)=>nothing(v)&&v.nil===(nil===undefined?v.nil:String(nil))?'true':'false';
export const isBool=(v,want)=>v?.sort==='Bool'?(want==='true'?v.code:want==='false'?no(v.code):op('=',v.code,want)):'false';
export const holds=v=>{try{return truthy(v);}catch{return 'false';}};
export const did=(out,name)=>disj(...effects(out,name).map(e=>e.pc));
export const once=(out,name,when='true')=>{
  const xs=effects(out,name).filter(e=>e.pc!=='false');
  if(!xs.length)return when==='false'?'true':no(when);
  return and(op('=',disj(...xs.map(e=>e.pc)),when),...xs.flatMap((a,i)=>xs.slice(i+1).map(b=>no(conj(a.pc,b.pc)))));
};
export const argsOf=(out,name,i=0)=>effects(out,name)[i]?.args??[];
export const sequence=(out,...hide)=>out.effects.filter(e=>!hide.includes(e.name)).map(e=>e.name).join(' ');
export const sameText=(a,b)=>{
  if(a?.sort==='Choice')return conj(op('=>',a.cond,sameText(a.yes,b)),op('=>',no(a.cond),sameText(a.no,b)));
  if(a?.sort==='Template'||b?.sort==='Template')return a?.sort==='Template'&&b?.sort==='Template'?sameTemplate(a,b):'false';
  return a?.sort==='Text'&&b?.sort==='Text'&&!nothing(a)&&!nothing(b)?and(op('=',a.present,b.present),op('=>',a.present,op('=',a.code,b.code))):'false';
};
export { scopeOf, host, object, choose, conj, disj, no, effects, clean, codeOf, Bool, UNDEFINED, NULL, MISSING, nothing, present };
