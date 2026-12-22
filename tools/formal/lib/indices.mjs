// Translation from TypeScript syntax to bracket-index obligations, each with its provenance or the exact assumption it needs.
import assert from 'node:assert/strict';
import { ts, all, method, one } from './source.mjs';
import { compiler } from './call-sites.mjs';
import { conditions, receiverSite } from './receivers.mjs';
import { vectorShapes, flightFile } from './flight-shapes.mjs';
import { validRule, limit, captureCount } from './index-model.mjs';

const peel=n=>ts.isParenthesizedExpression(n)||ts.isNonNullExpression(n)||ts.isAsExpression(n)||
  ts.isTypeAssertionExpression(n)||ts.isSatisfiesExpression(n)?peel(n.expression):n;
const span=n=>[n.getStart(),n.end];
const seq=t=>t.isUnion()?t.types:[t];
const integer=n=>{
  n=peel(n);
  const k=ts.isNumericLiteral(n)?Number(n.text):ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(n.operand)?-Number(n.operand.text):null;
  return Number.isSafeInteger(k)&&Math.abs(k)<=limit?k:null;
};
const kind=(t,check)=>{
  if(check.isTupleType(t))return 'tuple';
  if(check.isArrayType(t))return 'array';
  if(t.flags&ts.TypeFlags.StringLike)return 'string';
  if(t.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown|ts.TypeFlags.Never))return 'unknown';
  const name=t.getSymbol()?.name;
  if(['RegExpExecArray','RegExpMatchArray'].includes(name))return 'capture';
  if(/^(?:(?:Float|Uint|Int|BigInt|BigUint)[0-9]+(?:Clamped)?Array|Buffer)$/.test(name))return 'buffer';
  if(['ArrayLike','TouchList','NodeList','HTMLCollection','HTMLCollectionOf','NodeListOf'].includes(name))return 'collection';
  return 'record';
};

function regexResult(n,resolve){
  if(!ts.isCallExpression(n)||!ts.isPropertyAccessExpression(n.expression))return;
  const name=n.expression.name.text;
  let re=name==='exec'?n.expression.expression:name==='match'?n.arguments[0]:null;
  if(re&&ts.isIdentifier(re))re=resolve(re)?.initializer;
  if(!re||!ts.isRegularExpressionLiteral(re))return;
  const text=re.getText(),captures=captureCount(text);
  if(captures===null||name==='match'&&text.slice(text.lastIndexOf('/')+1).includes('g'))return;
  return {basis:'capture',min:captures+1,origin:span(re)};
}

function facts(tree,check){
  const writes=new Map(),mutated=new Set(),symbol=id=>check.getSymbolAtLocation(id);
  function stable(id){
    if(!ts.isIdentifier(id))return;
    const s=symbol(id),d=s?.valueDeclaration;
    if(!d||d.getSourceFile()!==tree||!ts.isIdentifier(d.name??d)||s.declarations?.length!==1||writes.has(s))return;
    if(ts.isVariableDeclaration(d)&&ts.isVariableDeclarationList(d.parent)&&d.parent.flags&ts.NodeFlags.BlockScoped)return d;
    if(ts.isParameter(d)||ts.isBindingElement(d))return d;
  }
  for(const id of all(tree,ts.isIdentifier)){
    if(ts.isWriteAccess(id)&&!ts.isDeclarationName(id)){
      const s=ts.isShorthandPropertyAssignment(id.parent)?check.getShorthandAssignmentValueSymbol(id.parent):symbol(id);
      if(!writes.has(s))writes.set(s,[]);
      writes.get(s).push(id);
    }
    const p=id.parent;
    if(p.expression===id&&(ts.isElementAccessExpression(p)||ts.isPropertyAccessExpression(p))){
      if(ts.isWriteAccess(p)||ts.isDeleteExpression(p.parent))mutated.add(symbol(id));
      if(ts.isCallExpression(p.parent)&&p.parent.expression===p&&(!ts.isPropertyAccessExpression(p)||
          ['pop','shift','splice','push','unshift','reverse','sort','fill','copyWithin'].includes(p.name.text)))mutated.add(symbol(id));
    }
  }
  function same(a,b){
    a=peel(a);b=peel(b);
    if(ts.isIdentifier(a)&&ts.isIdentifier(b))return !!symbol(a)&&symbol(a)===symbol(b);
    if(a.kind===ts.SyntaxKind.ThisKeyword&&b.kind===a.kind)return true;
    return ts.isPropertyAccessExpression(a)&&ts.isPropertyAccessExpression(b)&&a.name.text===b.name.text&&same(a.expression,b.expression);
  }
  function field(n,depth=0){
    n=peel(n);
    if(depth>4)return;
    if(ts.isArrayLiteralExpression(n)&&n.elements.every(m=>!ts.isSpreadElement(m))){
      return {basis:'literal',min:n.elements.length,origin:span(n)};
    }
    const regex=regexResult(n,stable);
    if(regex)return regex;
    if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)){
      const name=n.expression.name.text,[sep,limit]=n.arguments;
      if(name==='split'&&sep&&ts.isStringLiteralLike(sep)&&sep.text.length>0&&(!limit||integer(limit)>0)&&
         n.arguments.length<=2&&seq(check.getNonNullableType(check.getTypeAtLocation(n.expression.expression))).every(t=>t.flags&ts.TypeFlags.StringLike))
        return {basis:'split',min:1,origin:span(n)};
      if(name==='map'){
        const input=field(n.expression.expression,depth+1);
        if(input&&['literal','split','allocation'].includes(input.basis))return {...input,basis:'allocation'};
      }
    }
    if(ts.isNewExpression(n)&&ts.isIdentifier(n.expression)&&/^(Array|(?:Uint|Int|Float)\d+(?:Clamped)?Array)$/.test(n.expression.text)
      &&n.arguments?.length===1&&integer(n.arguments[0])!==null&&integer(n.arguments[0])>=0&&
      symbol(n.expression)?.valueDeclaration?.getSourceFile().isDeclarationFile)
      return {basis:'allocation',min:integer(n.arguments[0]),origin:span(n)};
    const d=stable(n);
    if(d&&ts.isVariableDeclaration(d)&&d.initializer&&!mutated.has(symbol(n))){
      const rule=field(d.initializer,depth+1);
      if(rule)return {...rule,basis:rule.basis==='literal'?'allocation':rule.basis};
    }
  }
  const len=(n,base)=>ts.isPropertyAccessExpression(peel(n))&&peel(n).name.text==='length'&&same(peel(n).expression,base);
  function consequence(n,yes,base){
    n=peel(n);
    if(len(n,base))return yes?1:0;
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken)return consequence(n.operand,!yes,base);
    if(!ts.isBinaryExpression(n))return 0;
    const key=n.operatorToken.getText();
    if((key==='&&'&&yes)||(key==='||'&&!yes))return Math.max(consequence(n.left,yes,base),consequence(n.right,yes,base));
    if(!len(n.left,base))return 0;
    const number=integer(n.right);
    if(number===null)return 0;
    if(['===','==','!==','!='].includes(key)){
      const match=yes===(key[0]!=='!');
      return match?number:number===0?1:0;
    }
    if(yes&&key==='>'||!yes&&key==='<=')return number+1;
    if(yes&&key==='>='||!yes&&key==='<')return number;
    return 0;
  }

  function term(n,base){
    n=peel(n);
    if(len(n,base))return ['distinct',0];
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken)return ['!',term(n.operand,base)];
    if(ts.isBinaryExpression(n)){
      const op=n.operatorToken.getText();
      if(op==='&&'||op==='||')return [op,term(n.left,base),term(n.right,base)];
      const m=integer(n.right);
      if(m!==null&&len(n.left,base)){
        if(['!==','!=','===','=='].includes(op))return [op.startsWith('!')?'distinct':'=',m];
        if(['<','<=','>','>='].includes(op))return [op,m];
      }
    }
    return '?';
  }
  function guarded(n,base){
    let winner;
    for(const [role,expression] of conditions(n)){
      if(role!=='true'&&role!=='false')continue;
      const size=consequence(expression,role==='true',base);
      if(size>0&&size<=limit&&size>(winner?.min??0))winner={basis:'guard',min:size,origin:span(expression),positive:role==='true',term:term(expression,base)};
      const test=peel(expression);
      if(role==='true'&&ts.isBinaryExpression(test)&&test.operatorToken.getText()==='='&&same(test.left,base)&&ts.isIdentifier(base)){
        const recognised=regexResult(peel(test.right),stable);
        if(recognised){
          const refs=writes.get(symbol(base))??[];
          const between=refs.some(id=>id.getStart()>test.end&&id.getStart()<n.getStart());
          if(!between)return {...recognised,assignment:span(test)};
        }
      }
    }
    return winner;
  }
  function offset(index,base){
    index=peel(index);
    if(base(index))return 0;
    if(!ts.isBinaryExpression(index)||!base(peel(index.left)))return;
    const constant=integer(index.right),operator=index.operatorToken.getText();
    if(constant!==null&&['+','-'].includes(operator))return operator==='+'?constant:-constant;
  }
  function loopRule(n,base){
    for(let p=n.parent;p&&!ts.isFunctionLike(p);p=p.parent){
      if(!ts.isForStatement(p)||!p.initializer||!p.condition||!p.incrementor||
        !ts.isVariableDeclarationList(p.initializer)||p.statement.getStart()>n.getStart()||
        p.initializer.declarations.length!==1||!(p.initializer.flags&ts.NodeFlags.Let))continue;
      const decl=p.initializer.declarations[0];
      if(!ts.isIdentifier(decl.name)||!decl.initializer)continue;
      const start=integer(decl.initializer);
      const id=symbol(decl.name),match=k=>ts.isIdentifier(k)&&symbol(k)===id;
      const arg=offset(n.argumentExpression,match);
      const guard=peel(p.condition);
      if(start===null||arg===undefined||!ts.isBinaryExpression(guard))continue;
      const comp=guard.operatorToken.getText();
      if(!['<','<='].includes(comp))continue;
      const left=offset(guard.left,match),right=offset(guard.right,k=>len(k,base));
      if(left===undefined||right===undefined)continue;
      const inc=p.incrementor,refs=writes.get(id);
      if(!refs||refs.length!==1||refs[0].parent!==inc)continue;
      let delta;
      if((ts.isPrefixUnaryExpression(inc)||ts.isPostfixUnaryExpression(inc))&&inc.operator===ts.SyntaxKind.PlusPlusToken&&match(inc.operand))delta=1;
      else if(ts.isBinaryExpression(inc)&&inc.operatorToken.getText()==='+='&&match(inc.left))delta=integer(inc.right);
      if(!delta)continue;
      return {basis:'loop',origin:span(guard),head:[...span(p.initializer),...span(inc)],rule:['loop',start,delta,left-right+Number(comp==='<'),arg]};
    }
  }
  return {field,guarded,loopRule,tail:(arg,base)=>offset(arg,k=>len(k,base))};
}

function canvasTable(tree,check){
  const node=method(tree,'op'),stmt=one(node,ts.isSwitchStatement,'canvas method selector');
  assert.equal(stmt.expression.getText(),'k');
  assert.equal(node.body.statements[0].getText(),'const n = a.map(Number), lw = this.ctx.lineWidth;');
  const ctx=node.body.statements[0].declarationList.declarations[1].initializer.expression;
  const type=check.getTypeAtLocation(ctx);
  assert.equal(type.getSymbol().name,'CanvasRenderingContext2D');
  const rules=new Map();
  let batch=[];
  for(const entry of stmt.caseBlock.clauses){
    if(!ts.isCaseClause(entry))continue;
    assert(ts.isStringLiteral(entry.expression));
    const name=entry.expression.text;
    const member=check.getPropertyOfType(type,name);
    const signatures=check.getTypeOfSymbolAtLocation(member,ctx).getCallSignatures();
    const minima=signatures.map(s=>{
      const d=s.getDeclaration();
      assert(/lib\.dom(?:\.iterable)?\.d\.ts$/.test(d.getSourceFile().fileName),d.getSourceFile().fileName);
      let required=0;
      for(const [i,param] of d.parameters.entries()){
        if(!param.questionToken&&!param.dotDotDotToken&&!param.initializer)required=i+1;
      }
      return required;
    });
    assert(minima.length>0);
    batch.push([name,Math.min(...minima)]);
    if(!entry.statements.length)continue;
    for(const n of all(entry,ts.isElementAccessExpression)){
      assert(['n','a'].includes(n.expression.getText()));
      rules.set(n,{basis:'canvas',min:Math.min(...batch.map(r=>r[1])),origin:span(entry.expression),methods:batch});
    }
    let last=entry.statements.at(-1);
    if(ts.isBlock(last))last=last.statements.at(-1);
    assert(ts.isBreakStatement(last)||ts.isReturnStatement(last));
    batch=[];
  }
  return rules;
}

function position(check,n){
  const at=integer(n.argumentExpression);
  if(at!==null)return [at,at,'syntax'];
  const type=check.getTypeAtLocation(n.argumentExpression);
  const tsValues=seq(type);
  if(!tsValues.length||!tsValues.every(t=>t.flags&ts.TypeFlags.NumberLiteral&&Number.isSafeInteger(t.value)&&Math.abs(t.value)<=limit))return;
  const indices=tsValues.map(t=>t.value);
  return [Math.min(...indices),Math.max(...indices),'type'];
}

function alignment(n,check){
  const base=peel(n.expression),tree=n.getSourceFile();
  const origin=ts.isPropertyAccessExpression(base)?base.expression:base;
  if(!ts.isIdentifier(origin))return;
  const decl=check.getSymbolAtLocation(origin)?.valueDeclaration;
  if(!decl||!ts.isVariableDeclaration(decl)||!decl.initializer||!(decl.parent.flags&ts.NodeFlags.Const))return;
  const init=decl.initializer;
  if(tree.fileName.endsWith('/engine/first-frame.ts')&&base.getText()==='bytes'&&init.getText()==='new Uint8Array(count * 4)')
    return {group:4,producer:span(init)};
  if(tree.fileName.endsWith('/engine/library.ts')&&base.getText()==='tile.data'&&init.getText()==='g.createImageData(128, 128)')
    return {group:4,producer:span(init)};
  if(tree.fileName.endsWith('/engine/kit/dirty.ts')&&base.getText()==='p'&&init.getText()==='this.pts'){
    const edits=[];
    for(const use of all(tree,m=>ts.isIdentifier(m)&&m.text==='pts')){
      if(ts.isPropertyDeclaration(use.parent)){
        assert.equal(use.parent.initializer.getText(),'[]');
        edits.push([0,...span(use.parent.initializer)]);
        continue;
      }
      const field=use.parent;
      if(field===init)continue;
      assert.equal(field.getText(),'this.pts');
      const expr=field.parent;
      if(ts.isBinaryExpression(expr)){
        assert.equal(expr.getText(),'this.pts = []');
        edits.push([0,...span(expr)]);
        continue;
      }
      assert.equal(expr.getText(),'this.pts.push');
      const call=expr.parent;
      assert(ts.isCallExpression(call)&&call.arguments.every(n=>!ts.isSpreadElement(n)));
      edits.push([call.arguments.length,...span(call)]);
    }
    assert(edits.length===8&&edits.every(([n])=>n%2===0));
    return {group:2,producer:span(init),edits};
  }
}

function blockRule(loop,n,check){
  const a=alignment(n,check);
  if(a)return {...loop,basis:'block',...a,rule:['block',...loop.rule.slice(1),a.group]};
}

export function requiredBound(tree,check,line,baseName,form){
  const n=one(tree,q=>ts.isElementAccessExpression(q)&&q.expression.getText()===baseName&&
    tree.getLineAndCharacterOfPosition(q.getStart()).line+1===line&&
    (!form.key||q.argumentExpression.getText()===form.key),'bracket access');
  const base=peel(n.expression),arg=peel(n.argumentExpression),a=facts(tree,check);
  if(form.mode==='loop'||form.mode==='block'){
    const step=a.loopRule(n,base);
    return form.mode==='loop'?step.rule:blockRule(step,n,check).rule;
  }
  const at=integer(arg);
  if(form.mode==='guard'){
    const test=a.guarded(n,base);
    assert(test?.term);
    return ['guard',test.positive,test.term,'fixed',at,at];
  }
  const input=a.field(base);
  assert.equal(input.basis,form.mode);
  return ['fixed',input.min,at,at];
}

function sourceRule(n,check,analyze,canvas,vectors){
  const base=peel(n.expression),arg=peel(n.argumentExpression),type=check.getNonNullableType(check.getTypeAtLocation(n.expression));
  const types=seq(type),choices=[...new Set(types.map(t=>kind(t,check)))];
  const family=choices.length===1?choices[0]:choices.every(k=>['tuple','array','string'].includes(k))?'sequence':'unknown';
  if(family==='record'||family==='unknown')return {family,basis:family};
  if(vectors?.has(n))return {family,...vectors.get(n)};
  const bounds=position(check,n);
  const trail=analyze.tail(arg,base);
  const shape=analyze.field(base),guard=analyze.guarded(n,base);
  const supplied=[shape,guard,canvas?.get(n)].filter(Boolean);
  if(family==='tuple'){
    const lengths=types.map(t=>{
      const flags=t.target.elementFlags;
      const k=flags.findIndex(f=>f!==ts.ElementFlags.Required);
      return k<0?flags.length:k;
    });
    supplied.push({basis:'tuple',min:Math.min(...lengths),lengths:[...new Set(lengths)].sort((a,b)=>a-b)});
  }
  for(const choice of supplied){
    const {min,term,...evidence}=choice;
    let rule=trail!==undefined&&trail<0?['tail',min,-trail]:bounds?['fixed',min,bounds[0],bounds[1]]:null;
    if(rule&&term)rule=['guard',choice.positive,term,rule[0],...rule.slice(2)];
    if(rule&&validRule(rule))return {family,...evidence,rule,...(bounds?.[2]==='type'?{typedIndex:true}:{})};
  }
  const loop=analyze.loopRule(n,base);
  if(loop){
    const aligned=blockRule(loop,n,check);
    if(aligned&&validRule(aligned.rule))return {family,...aligned};
    if(validRule(loop.rule))return {family,...loop};
  }
  if(bounds?.[2]==='syntax'&&bounds[0]>=0&&bounds[0]<limit)return {family,basis:'minimum',rule:['probe',bounds[0]]};
  if(trail<0)return {family,basis:'minimum',rule:['suffix',-trail]};
  return {family,basis:'dynamic'};
}

export function indexInventory(source){
  const {check,paths}=source.indexCompiler??compiler(source,true);
  const groups=[],rules=new Map();
  let owner=0;
  for(const [tree,path] of paths){
    if(tree.isDeclarationFile||path.endsWith('.json'))continue;
    const owners=new Map([[tree,++owner]]);
    for(const n of all(tree,n=>ts.isFunctionLike(n)&&n.body))owners.set(n,++owner);
    const sites=[];
    const uses=all(tree,n=>ts.isElementAccessExpression(n)&&receiverSite(n));
    if(uses.length){
      const analyze=facts(tree,check),vectors=path===flightFile?vectorShapes(source,tree).sites:null;
      const canvas=path==='src/engine/kit/dirty.ts'?canvasTable(tree,check):null;
      for(const n of uses){
        const outer=ts.findAncestor(n.parent,p=>owners.has(p));
        const row={owner:owners.get(outer),start:n.getStart(),base:n.expression.end,end:n.end,
          key:span(n.argumentExpression),line:tree.getLineAndCharacterOfPosition(n.getStart()).line+1,write:ts.isWriteAccess(n),
          ...sourceRule(n,check,analyze,canvas,vectors)};
        if(row.rule){
          const id=JSON.stringify(row.rule);
          rules.set(id,row.rule);row.rule=id;
        }
        sites.push(row);
      }
    }
    groups.push({path,sites});
  }
  const keys=[...rules.keys()].sort();
  const ids=new Map(keys.map((k,i)=>[k,i]));
  for(const {sites} of groups)for(const row of sites)if(row.rule!==undefined)row.rule=ids.get(row.rule);
  delete source.indexCompiler;
  return {groups,rules:keys.map(k=>rules.get(k))};
}
