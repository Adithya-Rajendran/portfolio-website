// Source-derived guards and initialization facts, in which a compiler type by itself never discharges an obligation.
import assert from 'node:assert/strict';
import { ts, all } from './source.mjs';
import { compiler } from './call-sites.mjs';
import { safeRule } from './receiver-model.mjs';

const peel=n=>ts.isParenthesizedExpression(n)||ts.isNonNullExpression(n)||ts.isAsExpression(n)||
  ts.isTypeAssertionExpression(n)||ts.isSatisfiesExpression(n);
const ungroup=n=>peel(n)?ungroup(n.expression):n;
const brand=n=>ts.isPropertyAccessExpression(n)?'field':ts.isElementAccessExpression(n)?'index':ts.isNewExpression(n)?'construct':'invoke';
export function receiverSite(n){
  if(!(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)||ts.isNewExpression(n)||ts.isCallExpression(n)))return false;
  if(ts.isPartOfTypeNode(n)||ts.findAncestor(n,ts.isTypeQueryNode))return false;
  return n.expression.kind!==ts.SyntaxKind.ImportKeyword&&n.expression.kind!==ts.SyntaxKind.SuperKeyword;
}

export function stableIn(tree,check){
  const writes=new Set();
  for(const id of all(tree,ts.isIdentifier)){
    if(ts.isWriteAccess(id)&&!ts.isDeclarationName(id))writes.add(check.getSymbolAtLocation(id));
    if(ts.isShorthandPropertyAssignment(id.parent)&&ts.isWriteAccess(id))writes.add(check.getShorthandAssignmentValueSymbol(id.parent));
  }
  return id=>{
    const s=check.getSymbolAtLocation(id);
    if(!s||writes.has(s)||s.declarations?.length!==1)return null;
    const d=s.valueDeclaration;
    if(!d||d.getSourceFile()!==tree||d.name?.getText()!==id.getText())return null;
    if(ts.isClassDeclaration(d)||ts.isFunctionDeclaration(d))return d;
    let base=d;
    while(ts.isBindingElement(base))base=base.parent.parent;
    if(ts.isParameter(base))return d;
    if(!ts.isVariableDeclaration(base))return null;
    const list=base.parent;
    if(ts.isCatchClause(list))return d;
    if(!ts.isVariableDeclarationList(list)||!(list.flags&ts.NodeFlags.BlockScoped))return null;
    if((ts.isForInStatement(list.parent)||ts.isForOfStatement(list.parent))&&!(list.flags&ts.NodeFlags.Const))return null;
    return d;
  };
}

function testFor(a,b,operator,read,check){
  const negate=operator.startsWith('!'),strict=operator.length===3;
  a=ungroup(a);b=ungroup(b);
  const absent=ts.isVoidExpression(b)||ts.isIdentifier(b)&&b.text==='undefined'&&!check.getSymbolAtLocation(b)?.declarations?.length;
  let code;
  if(ts.isTypeOfExpression(a)&&ts.isStringLiteralLike(b)){
    code=b.text==='object'?'10??':b.text==='undefined'?'01??':'00??';
    a=a.expression;
  }else if(b.kind===ts.SyntaxKind.NullKeyword||absent){
    code=strict?(absent?'0100':'1000'):'11?0';
  }else if(ts.isStringLiteralLike(b)||ts.isNumericLiteral(b)||b.kind===ts.SyntaxKind.TrueKeyword||b.kind===ts.SyntaxKind.FalseKeyword)code='00??';
  else return;
  if(negate)code=code.replace(/[01]/g,v=>v==='1'?'0':'1');
  return ['test',read(a),code];
}

function term(n,check,subject,depth=0){
  if(depth>16)return '?';
  const read=child=>term(child,check,subject,depth+1);
  if(ts.isIdentifier(n)){
    if(subject&&check.getSymbolAtLocation(n)?.valueDeclaration===subject)return 'x';
    return n.text==='undefined'&&!check.getSymbolAtLocation(n)?.declarations?.length?1:'?';
  }
  if(ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isTypeAssertionExpression(n)||ts.isSatisfiesExpression(n))return ['end',read(n.expression)];
  if(ts.isNonNullExpression(n))return read(n.expression);
  if(ts.isNewExpression(n))return 'p';
  if(ts.isArrayLiteralExpression(n)||ts.isObjectLiteralExpression(n)||ts.isArrowFunction(n)||
    ts.isFunctionExpression(n)||ts.isClassExpression(n)||ts.isRegularExpressionLiteral(n)||ts.isMetaProperty(n))return 3;
  if(ts.isStringLiteralLike(n))return n.text.length?3:2;
  if(ts.isNumericLiteral(n))return Number(n.text)===0?2:3;
  if(n.kind===ts.SyntaxKind.TrueKeyword||ts.isTypeOfExpression(n))return 3;
  if(n.kind===ts.SyntaxKind.FalseKeyword)return 2;
  if(n.kind===ts.SyntaxKind.NullKeyword)return 0;
  if(ts.isVoidExpression(n))return 1;
  if(ts.isTemplateExpression(n)||ts.isPostfixUnaryExpression(n)||ts.isDeleteExpression(n))return 'p';
  if(ts.isPrefixUnaryExpression(n))return n.operator===ts.SyntaxKind.ExclamationToken?['!',read(n.operand)]:'p';
  if(ts.isOptionalChain(n))return [n.questionDotToken?'optional':'continue',read(n.expression)];
  if(ts.isConditionalExpression(n))return ['if',read(n.condition),read(n.whenTrue),read(n.whenFalse)];
  if(ts.isBinaryExpression(n)){
    const op=n.operatorToken.getText(),a=n.left,b=n.right;
    if(['&&','||','??'].includes(op))return [op,read(a),read(b)];
    if(['===','!==','==','!='].includes(op))return testFor(a,b,op,read,check)??testFor(b,a,op,read,check)??'p';
    if(op==='='||op===',')return read(b);
    if(['??=','&&=','||='].includes(op))return '?';
    if(['+','-','*','/','%','**','&','|','^','<<','>>','>>>','instanceof','in','<','>','<=','>='].includes(op))return 'p';
  }
  return '?';
}
function abrupt(s){
  return !!s&&(ts.isThrowStatement(s)||ts.isReturnStatement(s)||ts.isContinueStatement(s)||ts.isBreakStatement(s)
    ||ts.isBlock(s)&&s.statements.some(abrupt)||ts.isIfStatement(s)&&abrupt(s.thenStatement)&&abrupt(s.elseStatement));
}

export function* conditions(n){
  for(let child=n,p=n.parent;p&&!ts.isFunctionLike(p)&&!ts.isClassLike(p);child=p,p=p.parent){
    if(ts.isConditionalExpression(p)&&child!==p.condition)yield [child===p.whenTrue?'true':'false',p.condition];
    if(ts.isIfStatement(p)&&p.expression!==child)yield [p.thenStatement===child?'true':'false',p.expression];
    if(ts.isWhileStatement(p)&&p.statement===child)yield ['true',p.expression];
    if(ts.isForStatement(p)&&p.statement===child&&p.condition)yield ['true',p.condition];
    if(ts.isBinaryExpression(p)&&child===p.right){
      const test=({'&&':'true','||':'false','??':'nil'})[p.operatorToken.getText()];
      if(test)yield [test,p.left];
    }
    if((ts.isCallExpression(p)||ts.isElementAccessExpression(p))&&p.questionDotToken&&p.expression!==child)yield ['present',p.expression];
    if(ts.isBlock(p)||ts.isSourceFile(p)){
      const first=p.statements.indexOf(child);
      for(let i=first-1;i>=0;i--){
        const prev=p.statements[i];
        if(!ts.isIfStatement(prev))continue;
        if(abrupt(prev.thenStatement))yield ['false',prev.expression];
        if(abrupt(prev.elseStatement))yield ['true',prev.expression];
      }
    }
  }
}
function importContract(n,check,paths,resolve){
  if(!ts.isIdentifier(n))return;
  const symbol=check.getSymbolAtLocation(n);
  if(!(symbol?.flags&ts.SymbolFlags.Alias)||symbol.declarations?.length!==1)return;
  const site=symbol.declarations[0];
  const spec=ts.findAncestor(site,ts.isImportDeclaration);
  if(!spec||spec.importClause?.isTypeOnly||site.isTypeOnly)return;
  if(ts.isNamespaceImport(site))return {basis:'namespace',rule:[0,3,[]],binding:site.name.getStart()};
  const d=check.getAliasedSymbol(symbol).valueDeclaration;
  if(!d||!d.name||!ts.isIdentifier(d.name)||d.getSourceFile().isDeclarationFile)return;
  const path=paths.get(d.getSourceFile());
  if(!path?.startsWith('src/')||path.endsWith('.json')||path===paths.get(n.getSourceFile()))return;
  if(resolve(d.getSourceFile())(d.name)!==d)return;
  const origin={basis:'imported',target:path,exported:d.name.getStart(),binding:site.name.getStart()};
  if(ts.isFunctionDeclaration(d)&&d.body||ts.isClassDeclaration(d))return {...origin,rule:[0,3,[]]};
  if(ts.isVariableDeclaration(d)&&d.initializer&&ts.isVariableDeclarationList(d.parent)&&(d.parent.flags&ts.NodeFlags.Const)){
    const rule=[0,term(d.initializer,check,null),[]];
    if(safeRule(rule))return {...origin,rule,origin:[d.initializer.getStart(),d.initializer.end]};
  }
}
function provenance(node,check,stable,paths,resolve){
  const expression=node.expression,bare=ungroup(expression);
  const mode=node.questionDotToken?1:ts.isOptionalChain(node)?2:0;
  if(mode===1)return {basis:'optional',rule:[1,'x',[]]};
  const imported=importContract(bare,check,paths,resolve);
  if(imported)return {...imported,ref:bare.getStart(),name:bare.getText()};
  const d=ts.isIdentifier(bare)&&stable(bare);
  const symbol=d?{ref:bare.getStart(),binding:d.name.getStart(),name:bare.getText()}:{};
  if(d&&(ts.isFunctionDeclaration(d)&&d.body||ts.isClassDeclaration(d)))return {basis:'definition',rule:[mode,3,[]],...symbol};
  let init=expression;
  if(d&&ts.isVariableDeclaration(d)&&ts.isIdentifier(d.name)&&d.initializer)init=d.initializer;
  if(!ts.isIdentifier(init)){
    const shape=term(init,check,null);
    const rule=[mode,shape,[]];
    if(safeRule(rule))return {basis:init===expression?'expression':'initializer',rule,
      ...(init===expression?{}:symbol),origin:[init.getStart(),init.end]};
  }
  if(d){
    const gates=[];
    for(const [role,n] of conditions(node)){
      const constraint=[role,term(n,check,d)];
      if(!JSON.stringify(constraint).includes('"x"'))continue;
      const occurrences=all(n,q=>ts.isIdentifier(q)&&q.getText()===bare.getText()&&check.getSymbolAtLocation(q)?.valueDeclaration===d);
      assert(occurrences.length);
      const entry={constraint,site:[n.getStart(),n.end,occurrences.map(q=>q.getStart())]};
      const make=values=>({basis:'branch',rule:[mode,'x',values.map(g=>g.constraint)],...symbol,guards:values.map(g=>g.site)});
      const single=make([entry]);
      if(safeRule(single.rule))return single;
      for(const g of gates){
        const pair=make([g,entry]);
        if(safeRule(pair.rule))return pair;
      }
      gates.push(entry);
    }
  }
  return null;
}

function unresolved(n,check){
  const expr=n.expression;
  for(let e=expr;peel(e);e=e.expression){
    if(ts.isNonNullExpression(e)||ts.isAsExpression(e)||ts.isTypeAssertionExpression(e))return 'asserted';
  }
  if(ungroup(expr).kind===ts.SyntaxKind.ThisKeyword)return 'this';
  const t=check.getTypeAtLocation(expr),parts=t.isUnion()?t.types:[t],f=ts.TypeFlags;
  if(parts.some(x=>x.flags&(f.Any|f.Never|f.Unknown|f.TypeParameter|f.Conditional|f.IndexedAccess)))return 'unknown';
  if(parts.some(x=>x.flags&(f.Null|f.Undefined|f.Void)))return ts.isOptionalChain(n)?'suffix':'nullable';
  return 'typed';
}

export function receiverInventory(source){
  const {check,paths}=source.indexCompiler??=compiler(source,true);
  const groups=[],catalogue=new Map();
  const stableFiles=new Map();
  function resolve(tree){
    if(!stableFiles.has(tree))stableFiles.set(tree,stableIn(tree,check));
    return stableFiles.get(tree);
  }
  let owner=0;
  for(const [tree,path] of paths){
    if(tree.isDeclarationFile||path.endsWith('.json'))continue;
    const stable=resolve(tree);
    const owners=new Map([[tree,++owner]]);
    for(const n of all(tree,n=>ts.isFunctionLike(n)&&!!n.body))owners.set(n,++owner);
    const sites=[];
    for(const n of all(tree,receiverSite)){
      const parent=ts.findAncestor(n.parent,p=>owners.has(p));
      assert(parent);
      const row={owner:owners.get(parent),kind:brand(n),start:n.getStart(),base:n.expression.end,end:n.end,line:tree.getLineAndCharacterOfPosition(n.getStart()).line+1};
      const proof=provenance(n,check,stable,paths,resolve);
      if(proof){
        const {rule,...data}=proof;
        const key=JSON.stringify(rule);
        if(!catalogue.has(key))catalogue.set(key,rule);
        Object.assign(row,data,{rule:key});
      }else row.basis=unresolved(n,check);
      sites.push(row);
    }
    groups.push({path,sites});
  }
  const keys=[...catalogue.keys()].sort();
  const ids=new Map(keys.map((k,i)=>[k,i]));
  for(const g of groups)for(const row of g.sites)if(row.rule!==undefined)row.rule=ids.get(row.rule);
  return {groups,rules:keys.map(k=>catalogue.get(k))};
}

export function requiredRule(tree,check,line,field,chain){
  const [n,...rest]=all(tree,q=>receiverSite(q)&&ts.isPropertyAccessExpression(q)&&
    q.name.text===field&&tree.getLineAndCharacterOfPosition(q.getStart()).line+1===line);
  assert(n&&!rest.length);
  const mode=n.questionDotToken?1:ts.isOptionalChain(n)?2:0;
  if(chain)return [mode,'x',[]];
  const symbol=stableIn(tree,check)(n.expression);
  assert(symbol);
  for(const [role,expression] of conditions(n)){
    const gate=term(expression,check,symbol);
    if(JSON.stringify(gate).includes('"x"'))return [mode,'x',[[role,gate]]];
  }
  return [mode,'x',[]];
}
