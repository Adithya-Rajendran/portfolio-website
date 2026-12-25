// Source-level consumption of calls that resolve to a concrete website body.
import assert from 'node:assert/strict';
import { ts,all } from './source.mjs';
import { programFiles } from './coverage.mjs';
import { receiverSite } from './receivers.mjs';
import { immutableMap } from './receiver-certificate.mjs';

const wrapper=n=>ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isTypeAssertionExpression(n)||
  ts.isSatisfiesExpression(n)||ts.isNonNullExpression(n);
const key=(path,i)=>path+'@'+i;
const at=n=>[n.getStart(),n.end];
const span=n=>n.getStart()+'@'+n.end;

function context(n,receivers){
  let q=n;
  const through=[];
  while(true){
    const p=q.parent;
    let kind;
    if(wrapper(p)&&q===p.expression)kind='wrap';
    else if(ts.isConditionalExpression(p)&&q!==p.condition)kind=q===p.whenTrue?'yes':'no';
    else if(ts.isBinaryExpression(p)&&q===p.right&&['&&','||','??',','].includes(p.operatorToken.getText()))kind=p.operatorToken.getText();
    else break;
    through.push([kind,...at(p)]);q=p;
  }
  const p=q.parent,data={...(ts.isOptionalChain(n)?{optional:true}:{}),...(through.length?{through}:{}),use:at(p)};
  const role=name=>({...data,role:name});
  if(ts.isExpressionStatement(p)||ts.isVoidExpression(p))return role('unused');
  if(ts.isArrowFunction(p)&&p.body===q||ts.isReturnStatement(p))return role('forward');
  if(p.expression===q&&receiverSite(p)){
    const receiver=receivers.get(span(p));assert(Number.isInteger(receiver));
    return {...role('receiver'),receiver};
  }
  if(ts.isVariableDeclaration(p)&&q===p.initializer){
    if(ts.isIdentifier(p.name))return {...role('assigned'),binding:p.name.getStart()};
    return role(ts.isObjectBindingPattern(p.name)?'object':'array');
  }
  if(ts.isSpreadElement(p)||ts.isYieldExpression(p)&&p.asteriskToken)return role('spread');
  if(ts.isForOfStatement(p)&&p.expression===q)return role('iterate');
  if(ts.isAwaitExpression(p))return role('await');
  if(ts.isCallExpression(p)||ts.isNewExpression(p))return role('argument');
  if(ts.isIfStatement(p)||ts.isConditionalExpression(p)||ts.isWhileStatement(p)||ts.isDoStatement(p)||
    ts.isForStatement(p)&&q===p.condition)return role('test');
  if(ts.isPrefixUnaryExpression(p))return role('unary');
  if(ts.isBinaryExpression(p))return role('binary');
  if(ts.isElementAccessExpression(p))return role('key');
  if(ts.isJsxExpression(p))return role('jsx');
  if(ts.isTemplateSpan(p))return role('template');
  if(ts.isObjectLiteralExpression(p)||ts.isArrayLiteralExpression(p)||ts.isPropertyAssignment(p)||
    ts.isPropertyDeclaration(p)||ts.isSpreadAssignment(p))return role('property');
  if(ts.isParameter(p)||ts.isBindingElement(p))return role('default');
  if(ts.isYieldExpression(p))return role('yield');
  assert.fail('Unknown linked result use '+ts.SyntaxKind[p.kind]+' '+n.getText().slice(0,70));
}

export function useInventory(source,calls=source.callEvidence,access=source.receiverEvidence,ledger=source.lexicalEvidence.tsv){
  const files=programFiles(source),owners=new Map();
  let count=0;
  const mini=files.map(([path,,tree])=>{
    const moduleIndex=++count;
    const functions=all(tree,n=>ts.isFunctionLike(n)&&!!n.body).map(n=>{
      owners.set(key(path,n.getStart()),++count);
      return {owner:count};
    });
    return {path,moduleIndex,functions};
  });
  const {rows,writes}=immutableMap(ledger,mini);
  const groups=[];
  for(const [i,[path,,tree]] of files.entries()){
    const sites=[],ids=new Map(),definitions=new Map();
    const ops=all(tree,receiverSite);
    assert.equal(ops.length,access.groups[i].sites.length);
    for(const [index,op] of ops.entries())ids.set(span(op),index);
    const nodes=all(tree,q=>ts.isCallExpression(q)||ts.isNewExpression(q));
    assert.equal(nodes.length,calls.groups[i].sites.length);
    for(const [index,n] of nodes.entries()){
      const call=calls.groups[i].sites[index],decl=calls.declarations[call.target];
      if(call.kind!=='call'||decl?.kind!=='body')continue;
      const callee=owners.get(key(decl.path,decl.start));
      assert(callee);
      const entry={index,callee,...context(n,ids)};
      if(entry.binding!==undefined&&!entry.through?.some(([op])=>op!=='wrap')){
        assert(!definitions.has(entry.binding));definitions.set(entry.binding,entry);
      }
      sites.push(entry);
    }
    for(const [index,n] of ops.entries()){
      let ref=n.expression;
      while(wrapper(ref))ref=ref.expression;
      if(!ts.isIdentifier(ref))continue;
      const decl=rows.get(key(path,ref.getStart())),entry=definitions.get(decl);
      if(!entry||writes.has(key(path,decl)))continue;
      (entry.references??=[]).push({index,ref:ref.getStart()});
    }
    groups.push({path,sites});
  }
  return groups;
}
