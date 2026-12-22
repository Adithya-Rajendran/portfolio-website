// A small symbolic interpreter for the functions of the station state and of the hint.
import { ts } from './source.mjs';
import { op, and, or, not, eq, ne, ite } from './logic.mjs';
import { Flow, outcome } from './control.mjs';
import { Literals, text } from './ui-components.mjs';
import { present as presentText, truthy as truthyText, equal, pick, unwrap } from './ovl-kit.mjs';

const K=ts.SyntaxKind;
export const UNDEFINED=text(0,{present:'false',kind:'none',nil:'false'});
export const NULL=text(0,{present:'false',kind:'none',nil:'true'});
export const MISSING=Object.freeze({sort:'Missing'});
export const Bool=code=>({sort:'Bool',code:String(code)});
export const Int=code=>({sort:'Int',code:String(code)});
export const Any=code=>({sort:'Any',code:String(code)});
export const special=Object.freeze({NaN:1,plusZero:2,minusZero:3,undefined:4,null:5,false:6,empty:7,bigZero:8});
export const host=(name,call)=>({sort:'Host',name,call});
export const object=(name,props={},more={})=>({sort:'Object',name,props,given:'true',nil:'true',...more});
export const list=(has,size,self='false')=>({sort:'List',has,size:String(size),self:String(self)});

export const conj=(...xs)=>{const ys=[...new Set(xs)].filter(x=>x!=='true');return ys.includes('false')?'false':and(...ys);};
export const disj=(...xs)=>{const ys=[...new Set(xs)].filter(x=>x!=='false');return ys.includes('true')?'true':or(...ys);};
export const no=x=>x==='true'?'false':x==='false'?'true':not(x);
export const iff=(a,b)=>a===b?'true':a==='true'?b:b==='true'?a:a==='false'?no(b):b==='false'?no(a):eq(a,b);
export const either=(c,a,b)=>a===b?a:c==='true'?a:c==='false'?b:ite(c,a,b);

const unmodelled=what=>{throw new Error('Unmodelled '+what);};
const reference=v=>['Record','Tuple','Function','Host','List','Object'].includes(v.sort);
const none=v=>v.sort==='Text'&&v.kind==='none';

export function present(v){
  switch(v.sort){
    case 'Object':return v.given;
    case 'Choice':return either(v.cond,present(v.yes),present(v.no));
    case 'Any':return and(ne(v.code,special.undefined),ne(v.code,special.null));
    case 'Missing':return unmodelled('value');
    default:return reference(v)?'true':presentText(v);
  }
}
export function truthy(v){
  switch(v.sort){
    case 'Object':return v.given;
    case 'Choice':return either(v.cond,truthy(v.yes),truthy(v.no));
    case 'Any':return op('<',special.bigZero,v.code);
    case 'Missing':return unmodelled('value');
    default:return reference(v)?'true':truthyText(v);
  }
}
function isUndefined(v){
  switch(v.sort){
    case 'Object':return conj(no(v.given),no(v.nil));
    case 'Choice':return either(v.cond,isUndefined(v.yes),isUndefined(v.no));
    case 'Any':return eq(v.code,special.undefined);
    case 'Text':return none(v)?no(v.nil):conj(no(v.present),no(v.nil));
    default:return 'false';
  }
}
const defined=v=>v.sort!=='Choice'?v:isUndefined(v.yes)==='true'?defined(v.no):isUndefined(v.no)==='true'?defined(v.yes):v;
export function strict(a,b){
  for(const v of [a,b])if(v.sort==='Missing')unmodelled('comparison');
  if(a.sort==='Choice')return either(a.cond,strict(a.yes,b),strict(a.no,b));
  if(b.sort==='Choice')return either(b.cond,strict(a,b.yes),strict(a,b.no));
  if(a.sort==='Any'&&b.sort==='Any'){
    const zero=v=>or(eq(v.code,special.plusZero),eq(v.code,special.minusZero));
    return or(and(eq(a.code,b.code),ne(a.code,special.NaN)),and(zero(a),zero(b)));
  }
  if(a.sort==='Any'||b.sort==='Any')unmodelled('comparison of an unknown value');
  if(reference(a)&&reference(b)){
    if(a===b)return 'true';
    return [a,b].some(v=>['Object','List'].includes(v.sort))?unmodelled('comparison of two objects'):'false';
  }
  if(reference(a)||reference(b)){
    const [x,y]=reference(a)?[a,b]:[b,a];
    return none(y)&&x.sort==='Object'?conj(no(x.given),iff(x.nil,y.nil)):'false';
  }
  return a.sort===b.sort?equal(a,b):'false';
}
export function choose(c,a,b){
  if(c==='true'||a===b)return a;
  if(c==='false')return b;
  if(a.sort==='List'&&b.sort==='List')return list(x=>either(c,a.has(x),b.has(x)),either(c,a.size,b.size),either(c,a.self,b.self));
  if(a.sort==='Any'&&b.sort==='Any')return Any(either(c,a.code,b.code));
  if([a,b].some(v=>reference(v)||['Missing','Choice','Any'].includes(v.sort)))return {sort:'Choice',cond:c,yes:a,no:b};
  return pick(c,a,b);
}
export const isBoolean=v=>v.sort==='Bool'?'true':v.sort==='Choice'?either(v.cond,isBoolean(v.yes),isBoolean(v.no)):'false';
export const isString=v=>v.sort==='Text'?none(v)?'false':v.present:v.sort==='Choice'?either(v.cond,isString(v.yes),isString(v.no)):'false';
export const codeOf=v=>v?.sort==='Choice'?either(v.cond,codeOf(v.yes),codeOf(v.no)):v&&!none(v)&&['Text','Int','Any'].includes(v.sort)?v.code:'(- 1)';

export function machine(t,source,lits=new Literals()){
  const M={t,source,lits,trace:null,lit:s=>({...text(lits.code(s),{kind:'literal'}),value:s})};
  const fault=(g,what)=>{if(g!=='false')M.trace.faults.push({when:g,what});};
  M.emit=(name,pc,data={})=>{M.trace.effects.push({name,pc,...data});};

  M.prop=(v,name,g)=>{
    switch(v.sort){
      case 'Choice':return choose(v.cond,M.prop(v.yes,name,conj(g,v.cond)),M.prop(v.no,name,conj(g,no(v.cond))));
      case 'Object':
        fault(conj(g,no(v.given)),v.name+'.'+name);
        if(Object.hasOwn(v.props,name))return v.props[name];
        return v.open?unmodelled('property '+v.name+'.'+name):UNDEFINED;
      case 'Record':return Object.hasOwn(v.fields,name)?v.fields[name]:UNDEFINED;
      case 'List':
        if(name==='length')return Int(v.size);
        if(name==='includes')return host('includes',([x])=>x?.sort==='Text'?Bool(none(x)?'false':conj(x.present,v.has(x.code))):unmodelled('member'));
        return unmodelled('list member '+name);
      case 'Text':if(none(v)){fault(g,'property '+name+' of an absent value');return UNDEFINED;}
    }
    return unmodelled('property '+name+' of a '+v.sort);
  };
  M.index=(v,key,g)=>{
    if(v.sort==='Choice')return choose(v.cond,M.index(v.yes,key,conj(g,v.cond)),M.index(v.no,key,conj(g,no(v.cond))));
    if(none(v)){fault(g,'element of an absent value');return UNDEFINED;}
    if(v.sort!=='Object')unmodelled('element of a '+v.sort);
    fault(conj(g,no(v.given)),v.name+'[]');
    if(v.at)return v.at(key,g);
    if(key.sort!=='Text'||none(key)||v.open)unmodelled('element of '+v.name);
    return Object.entries(v.props).reduce((rest,[name,x])=>choose(eq(key.code,lits.code(name)),x,rest),UNDEFINED);
  };
  M.apply=(f,args,g)=>{
    if(f.sort==='Choice')return choose(f.cond,M.apply(f.yes,args,conj(g,f.cond)),M.apply(f.no,args,conj(g,no(f.cond))));
    if(f.sort==='Host')return f.call(args,g);
    if(f.sort!=='Function')unmodelled('call of a '+f.sort);
    if(ts.isBlock(f.node.body))unmodelled('call of a function with statements');
    return M.ev(f.node.body,M.enter(f.node,f.env,args,g),g);
  };
  M.enter=(node,env,args,g)=>{
    const local=Object.create(env);
    node.parameters.forEach((p,i)=>{
      if(p.dotDotDotToken)unmodelled('rest parameter');
      const given=args[i]??UNDEFINED,gone=p.initializer?isUndefined(given):'false';
      M.bind(p.name,gone==='false'?given:choose(gone,M.ev(p.initializer,local,conj(g,gone)),defined(given)),local,g);
    });
    return local;
  };
  M.bind=(name,v,env,g)=>{
    if(ts.isIdentifier(name)){
      if(Object.hasOwn(env,name.text))unmodelled('second declaration of '+name.text);
      env[name.text]=v;return;
    }
    for(const [i,e] of name.elements.entries()){
      if(ts.isOmittedExpression(e))continue;
      if(e.dotDotDotToken||e.initializer)unmodelled('binding '+e.getText());
      if(ts.isArrayBindingPattern(name)){
        if(v.sort!=='Tuple')unmodelled('array binding of a '+v.sort);
        M.bind(e.name,v.items[i]??UNDEFINED,env,g);
      }else M.bind(e.name,M.prop(v,(e.propertyName??e.name).text,g),env,g);
    }
  };
  const names=n=>ts.isIdentifier(n)?[n.text]:n.elements.flatMap(e=>ts.isOmittedExpression(e)?[]:names(e.name));

  const chained=n=>ts.isOptionalChain(n)&&(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)||ts.isCallExpression(n));
  function link(e,env,g){
    if(!chained(e))return {v:M.ev(e,env,g),has:'true'};
    const base=link(e.expression,env,g),has=e.questionDotToken?conj(base.has,present(base.v)):base.has;
    return {v:step(e,base.v,env,conj(g,has)),has};
  }
  function step(e,base,env,g){
    if(ts.isPropertyAccessExpression(e))return M.prop(base,e.name.text,g);
    if(ts.isElementAccessExpression(e))return M.index(base,M.ev(e.argumentExpression,env,g),g);
    return M.apply(base,e.arguments.map(a=>ts.isSpreadElement(a)?unmodelled('spread argument'):M.ev(a,env,g)),g);
  }
  M.test=(expr,env,g)=>{
    const e=unwrap(expr);
    if(ts.isBinaryExpression(e)){
      const k=e.operatorToken.kind;
      if(k===K.AmpersandAmpersandToken){const a=M.test(e.left,env,g);return conj(a,M.test(e.right,env,conj(g,a)));}
      if(k===K.BarBarToken){const a=M.test(e.left,env,g);return disj(a,M.test(e.right,env,conj(g,no(a))));}
    }
    if(ts.isPrefixUnaryExpression(e)&&e.operator===K.ExclamationToken)return no(M.test(e.operand,env,g));
    return truthy(M.ev(e,env,g));
  };
  M.ev=(expr,env,g)=>{
    const e=unwrap(expr);
    if(ts.isIdentifier(e)){
      if(e.text==='undefined')return UNDEFINED;
      return e.text in env?env[e.text]:unmodelled('name '+e.text);
    }
    if(ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e))return M.lit(e.text);
    if(ts.isNumericLiteral(e))return Number.isSafeInteger(Number(e.text))?Int(Number(e.text)):unmodelled('number '+e.text);
    if(e.kind===K.TrueKeyword||e.kind===K.FalseKeyword)return Bool(e.kind===K.TrueKeyword);
    if(e.kind===K.NullKeyword)return NULL;
    if(ts.isArrowFunction(e)||ts.isFunctionExpression(e))return e.modifiers?.length||e.asteriskToken||e.name?unmodelled('async, generator or named function'):{sort:'Function',node:e,env};
    if(ts.isPropertyAccessExpression(e)||ts.isElementAccessExpression(e)||ts.isCallExpression(e)){
      if(chained(e)){const {v,has}=link(e,env,g);return choose(has,v,UNDEFINED);}
      return step(e,M.ev(e.expression,env,g),env,g);
    }
    if(ts.isConditionalExpression(e)){
      const c=M.test(e.condition,env,g);
      return choose(c,M.ev(e.whenTrue,env,conj(g,c)),M.ev(e.whenFalse,env,conj(g,no(c))));
    }
    if(ts.isPrefixUnaryExpression(e)&&e.operator===K.ExclamationToken)return Bool(no(M.test(e.operand,env,g)));
    if(ts.isBinaryExpression(e)){
      const k=e.operatorToken.kind,a=M.ev(e.left,env,g);
      if(k===K.QuestionQuestionToken){const gone=no(present(a));return choose(gone,M.ev(e.right,env,conj(g,gone)),a);}
      if(k===K.AmpersandAmpersandToken||k===K.BarBarToken){
        const c=truthy(a),both=k===K.AmpersandAmpersandToken,b=M.ev(e.right,env,conj(g,both?c:no(c)));
        if(a.sort==='Bool'&&b.sort==='Bool')return Bool((both?conj:disj)(a.code,b.code));
        return both?choose(c,b,a):choose(c,a,b);
      }
      const b=M.ev(e.right,env,g);
      if(k===K.EqualsEqualsEqualsToken)return Bool(strict(a,b));
      if(k===K.ExclamationEqualsEqualsToken)return Bool(no(strict(a,b)));
      const o=e.operatorToken.getText();
      if(a.sort==='Int'&&b.sort==='Int'){
        if(['+','-'].includes(o)||o==='*'&&[a,b].some(x=>/^\d+$/.test(x.code)))return Int(op(o,a.code,b.code));
        if(['<','>','<=','>='].includes(o))return Bool(op(o,a.code,b.code));
      }
      return unmodelled('operator '+o);
    }
    if(ts.isObjectLiteralExpression(e)){
      const fields={};
      for(const p of e.properties){
        if(ts.isShorthandPropertyAssignment(p))fields[p.name.text]=M.ev(p.name,env,g);
        else if(ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))fields[p.name.text]=M.ev(p.initializer,env,g);
        else unmodelled('property '+p.getText());
      }
      return {sort:'Record',fields};
    }
    if(ts.isArrayLiteralExpression(e)){
      let out=list(()=>'false',0);
      for(const x of e.elements){
        const v=M.ev(ts.isSpreadElement(x)?x.expression:x,env,g),before=out;
        if(ts.isSpreadElement(x)){
          if(v.sort!=='List')unmodelled('spread of a '+v.sort);
          out=list(c=>disj(before.has(c),v.has(c)),before.size==='0'?v.size:op('+',before.size,v.size));
        }else{
          if(v.sort!=='Text'||none(v))unmodelled('list element');
          out=list(c=>disj(before.has(c),conj(v.present,eq(c,v.code))),op('+',before.size,1));
        }
      }
      return out;
    }
    if(ts.isJsxElement(e)||ts.isJsxSelfClosingElement(e))return M.node(e,env,g);
    return unmodelled('expression '+K[e.kind]);
  };
  M.node=(el,env,g)=>{
    const o=ts.isJsxElement(el)?el.openingElement:el,attrs={};
    for(const a of o.attributes.properties){
      if(!ts.isJsxAttribute(a))unmodelled('spread attribute');
      const init=a.initializer;
      attrs[a.name.getText()]=!init?Bool('true'):M.ev(ts.isJsxExpression(init)?init.expression:init,env,g);
    }
    const kids=!ts.isJsxElement(el)?[]:el.children.flatMap(c=>ts.isJsxText(c)?c.containsOnlyTriviaWhiteSpaces?[]:[M.lit(c.text.trim())]:
      ts.isJsxExpression(c)?c.expression?[M.ev(c.expression,env,g)]:[]:[M.ev(c,env,g)]);
    return {sort:'Node',tag:o.tagName.getText(),attrs,kids};
  };

  const safely=(f,fallback)=>{
    try{return f();}
    catch(e){M.trace.unmodelled.push(String(e?.message??e).split('\n')[0]);return fallback;}
  };
  function statement(n,env,g){
    if(ts.isVariableStatement(n)){
      for(const d of n.declarationList.declarations)safely(()=>{
        if(!(n.declarationList.flags&ts.NodeFlags.Const))unmodelled('variable '+d.name.getText());
        const v=safely(()=>M.ev(d.initializer??unmodelled('declaration without a value'),env,g),MISSING);
        if(v===MISSING)for(const x of names(d.name))env[x]??=MISSING;
        else M.bind(d.name,v,env,g);
      });
      return;
    }
    if(ts.isExpressionStatement(n)){safely(()=>M.ev(n.expression,env,g));return;}
    safely(()=>unmodelled('statement '+K[n.kind]));
  }
  const blank=name=>({name,value:MISSING,effects:[],faults:[],unmodelled:[]});
  const bareReturn=n=>ts.isReturnStatement(n)?!n.expression:!ts.isFunctionLike(n)&&!!ts.forEachChild(n,bareReturn);
  M.probe=f=>{
    const out=blank('probe'),outer=M.trace;
    M.trace=out;
    try{out.value=safely(f,MISSING);return out;}
    finally{M.trace=outer;}
  };
  M.run=(node,name,env,args=[],{digest,notes='',label='Function '+name}={})=>{
    const out=blank(name),outer=M.trace;
    if(!node){out.unmodelled.push('No function '+name);return out;}
    M.trace=out;
    try{
      if(digest===undefined)source.record(label,[node]);
      else source.review(label,[node],digest,[...node.parameters.flatMap(p=>p.initializer?[p.initializer]:[]),node.body]);
      const local=safely(()=>M.enter(node,env,args,'true'),Object.create(env));
      if(!ts.isBlock(node.body)){
        out.value=safely(()=>M.ev(node.body,local,'true'),MISSING);
        source.account(t,node,name,'body',{notes});
        return out;
      }
      const f=new Flow(t,source,node,name),returns=[];
      f.guard=(e,pc)=>safely(()=>M.test(e,local,pc),'false');
      f.action=(n,pc)=>{statement(n,local,pc);return outcome(pc);};
      f.returned=(e,pc)=>{returns.push([pc,safely(()=>M.ev(e,local,pc),MISSING)]);};
      f.thrown=(e,pc)=>{fault(pc,'throw');};
      const end=f.run('control',notes);
      const last=end.next==='false'&&returns.length&&!ts.forEachChild(node.body,bareReturn)?returns.pop()[1]:UNDEFINED;
      out.value=returns.reduceRight((rest,[pc,v])=>choose(pc,v,rest),last);
      return out;
    }finally{M.trace=outer;}
  };
  return M;
}

export const clean=(...outs)=>and(...outs.flatMap(o=>[o.unmodelled.length?'false':'true',...o.faults.map(f=>not(f.when))]));
export const effects=(out,name)=>out.effects.filter(e=>e.name===name);
export const count=(out,name)=>{
  const xs=effects(out,name).map(e=>e.pc==='true'?'1':ite(e.pc,1,0));
  return xs.length===0?'0':xs.length===1?xs[0]:op('+',...xs);
};
export const only=(out,...allowed)=>out.effects.every(e=>allowed.includes(e.name))?'true':'false';

export function solidHosts(M){
  const S={signals:[],memos:[]};
  const plainCall=(name,args)=>{if(args.length!==1)M.trace.unmodelled.push('options of '+name);};
  const reader=(s,name)=>host(name,args=>args.length?unmodelled('argument of an accessor'):s.value===MISSING?unmodelled('read of a '+name):s.value);
  S.env={
    createSignal:host('createSignal',(args,g)=>{
      const s={args,pc:g,value:MISSING};
      s.get=reader(s,'signal');
      s.set=host('setter',(a,pc)=>{M.emit('write',pc,{signal:s,args:a});return MISSING;});
      S.signals.push(s);M.emit('createSignal',g,{signal:s});
      return {sort:'Tuple',items:[s.get,s.set]};
    }),
    createMemo:host('createMemo',(args,g)=>{
      plainCall('createMemo',args);
      const m={args,pc:g,value:MISSING};
      m.get=reader(m,'memo');
      S.memos.push(m);M.emit('createMemo',g,{memo:m});
      return m.get;
    }),
    onSettled:host('onSettled',(args,g)=>{plainCall('onSettled',args);M.emit('onSettled',g,{args});return UNDEFINED;}),
  };
  return S;
}
export const scopeOf=(...parts)=>Object.assign(Object.create(null),...parts);
