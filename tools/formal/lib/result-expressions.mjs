// Translation of every explicit return expression, without an annotation or a cast as a source proof.
import assert from 'node:assert/strict';
import { ts,all } from './source.mjs';
import { compiler } from './call-sites.mjs';
import { stableIn,conditions } from './receivers.mjs';
import { UNDEF,NULL,FALSE,TRUE,BOOL,NUM,STR,BIG,SYM,OBJ,FN,ANY,NIL,FALSEY,TRUTH,REFERENCE,valid } from './result-tags.mjs';
import { contract } from './return-policy.mjs';

const literal=n=>ts.isStringLiteralLike(n)?(n.text?128:64):
  ts.isNumericLiteral(n)?(Number(n.text)?32:16):n.kind===ts.SyntaxKind.FalseKeyword?FALSE:
    n.kind===ts.SyntaxKind.TrueKeyword?TRUE:n.kind===ts.SyntaxKind.NullKeyword?NULL:0;
const peel=n=>ts.isParenthesizedExpression(n)||ts.isNonNullExpression(n)||ts.isAsExpression(n)||
  ts.isTypeAssertionExpression(n)||ts.isSatisfiesExpression(n);
const ungroup=n=>peel(n)?ungroup(n.expression):n;
const freeUndefined=(n,check)=>ts.isIdentifier(n)&&n.text==='undefined'&&!check.getSymbolAtLocation(n)?.declarations?.length;
const typeMask={undefined:UNDEF,boolean:BOOL,number:NUM,string:STR,bigint:BIG,symbol:SYM,object:OBJ|NULL,function:FN};
const pos=n=>[n.getStart(),n.end];

function external(type,check,kinds){
  const f=ts.TypeFlags,record=(kind,mask)=>{kinds.add(kind);return mask;};
  if(type.isUnion())return type.types.reduce((a,p)=>a|external(p,check,kinds),0)||ANY;
  for(const name of ['Unknown','Any','Void','Never','TypeParameter','IndexedAccess','Conditional','Substitution','Intersection'])
    if(type.flags&f[name])return record(name,ANY);
  const primitives={Undefined:UNDEF,Null:NULL,BooleanLike:BOOL,StringLike:STR,NumberLike:NUM,BigIntLike:BIG,ESSymbolLike:SYM,NonPrimitive:REFERENCE};
  for(const [name,mask] of Object.entries(primitives))if(type.flags&f[name])return record(name,mask);
  if(type.flags&f.Object){
    if(type.getCallSignatures().length||type.getConstructSignatures().length)return record('Callable or constructible',FN);
    if(check.isTupleType(type))return record('Tuple',OBJ);
    if(check.isArrayType(type))return record('Array',OBJ);
    return record('Structural type',ANY&~NIL);
  }
  return record('Unresolved',ANY);
}

function gate(n,check,d){
  n=ungroup(n);
  const parse=m=>gate(m,check,d);
  const same=m=>ts.isIdentifier(ungroup(m))&&check.getSymbolAtLocation(ungroup(m))?.valueDeclaration===d;
  if(same(n))return 'x';
  if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken)return ['not',parse(n.operand)];
  if(ts.isBinaryExpression(n)){
    const op=n.operatorToken.getText();
    if(['||','&&','??'].includes(op))return [op,parse(n.left),parse(n.right)];
    if(['===','!==','==','!='].includes(op)){
      const strict=op.length===3;
      for(const [a,b] of [[ungroup(n.left),ungroup(n.right)],[ungroup(n.right),ungroup(n.left)]]){
        let test=0;
        if(ts.isTypeOfExpression(a)&&same(a.expression)&&ts.isStringLiteralLike(b)&&Object.hasOwn(typeMask,b.text))
          test=typeMask[b.text];
        if(same(a)){
          if(b.kind===ts.SyntaxKind.NullKeyword)test=strict?NULL:NIL;
          if(freeUndefined(b,check)||ts.isVoidExpression(b))test=strict?UNDEF:NIL;
          if(strict&&[TRUE,FALSE].includes(literal(b)))test=literal(b);
        }
        if(test)return ['has','x',op.startsWith('!')?ANY^test:test];
      }
    }
  }
  return ANY;
}

function translate(tree,check,owners,stable){
  const held=new Set();
  function read(n,role){
    const kinds=new Set();
    const tag=role==='JSX'?ANY:external(check.getTypeAtLocation(n),check,kinds);
    return ['read',valid(tag),role,...pos(n),[...kinds].sort().join(' | ')||'JSX'];
  }
  function variable(n){
    if(freeUndefined(n,check))return UNDEF;
    const d=stable(n);
    if(!d||held.has(d))return read(n,'name');
    if(ts.isFunctionDeclaration(d)||ts.isClassDeclaration(d))
      return ['binding',FN,'function',d.name.getStart(),n.getStart()];
    let head=read(n,ts.isParameter(d)?'parameter':'name');
    if(ts.isVariableDeclaration(d)&&ts.isIdentifier(d.name)&&d.initializer){
      held.add(d);head=value(d.initializer);held.delete(d);
      head=['binding',head,'initializer',d.name.getStart(),n.getStart(),...pos(d.initializer)];
    }
    const guards=[];
    for(const [role,expr] of conditions(n)){
      const g=gate(expr,check,d);
      if(g===ANY||!JSON.stringify(g).includes('"x"'))continue;
      const refs=all(expr,k=>ts.isIdentifier(k)&&check.getSymbolAtLocation(k)?.valueDeclaration===d);
      assert(refs.length);
      guards.push([{true:TRUTH,false:FALSEY,present:ANY^NIL,nil:NIL}[role],g,...pos(expr),refs.map(r=>r.getStart())]);
    }
    if(!guards.length)return head;
    return ['where',head,guards,d.name.getStart(),n.getStart()];
  }
  function value(n){
    if(peel(n))return value(n.expression);
    if(literal(n))return literal(n);
    if(ts.isIdentifier(n))return variable(n);
    if(ts.isVoidExpression(n))return UNDEF;
    if(ts.isDeleteExpression(n))return BOOL;
    if(ts.isTypeOfExpression(n))return 128;
    if(ts.isFunctionExpression(n)||ts.isClassExpression(n)||ts.isArrowFunction(n))return FN;
    if(ts.isArrayLiteralExpression(n)||ts.isObjectLiteralExpression(n)||ts.isRegularExpressionLiteral(n))return OBJ;
    if(ts.isNewExpression(n))return REFERENCE;
    if(ts.isTemplateExpression(n))return n.head.text.length||n.templateSpans.some(s=>s.literal.text.length)?128:STR;
    if(ts.isJsxElement(n)||ts.isJsxFragment(n)||ts.isJsxSelfClosingElement(n))return read(n,'JSX');
    if(ts.isAwaitExpression(n))return read(n,'await');
    if(n.kind===ts.SyntaxKind.ThisKeyword)return read(n,'this');
    if(ts.isCallExpression(n)){
      const d=check.getResolvedSignature(n)?.getDeclaration(),owner=owners.get(d);
      const wrap=!!(d?.asteriskToken||d?.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword));
      const term=owner?['call',owner,wrap,...pos(n)]:read(n,'external call');
      return ts.isOptionalChain(n)?['opt',term]:term;
    }
    if(ts.isElementAccessExpression(n)||ts.isPropertyAccessExpression(n)){
      const term=read(n,ts.isPropertyAccessExpression(n)?'property':'element');
      return ts.isOptionalChain(n)?['opt',term]:term;
    }
    if(ts.isConditionalExpression(n))return ['if',value(n.condition),value(n.whenTrue),value(n.whenFalse)];
    if(ts.isPostfixUnaryExpression(n))return ['unary',value(n.operand)];
    if(ts.isPrefixUnaryExpression(n)){
      if(n.operator===ts.SyntaxKind.ExclamationToken)return ['not',value(n.operand)];
      if(n.operator===ts.SyntaxKind.PlusToken)return NUM;
      return ['unary',value(n.operand)];
    }
    if(ts.isBinaryExpression(n)){
      const op=n.operatorToken.getText();
      if(['===','!==','==','!=','in','instanceof','<','>','<=','>='].includes(op))return BOOL;
      if(op==='='||op===',')return value(n.right);
      if(['||','&&','??','||=','&&=','??='].includes(op))return [op.slice(0,2),value(n.left),value(n.right)];
      if(op==='>>>'||op==='>>>=')return NUM;
      if(['+','-','*','**','/','%','&','|','^','<<','>>'].includes(op.replace(/=$/,'')))
        return [op.startsWith('+')?'+':'math',value(n.left),value(n.right)];
    }
    assert.fail('Unknown result expression '+tree.fileName+' '+ts.SyntaxKind[n.kind]+' '+n.getText().slice(0,120));
  }
  return value;
}

export function resultInventory(source,only){
  const {check,paths}=source.indexCompiler??compiler(source,true);
  const files=[],owners=new Map();
  let index=0;
  for(const [file,path] of paths){
    if(file.isDeclarationFile||path.endsWith('.json'))continue;
    const indexOfFile=++index;
    const bodies=all(file,k=>ts.isFunctionLike(k)&&!!k.body);
    for(const fn of bodies)owners.set(fn,++index);
    if(bodies.length&&(!only||only===path))files.push({file,path,index:indexOfFile,bodies});
  }
  const groups=[];
  for(const {file,path,index,bodies} of files){
    const value=translate(file,check,owners,stableIn(file,check));
    const entries=bodies.map((fn,i)=>{
      const returns=[];
      function add(statement,expr){
        returns.push({site:statement.getStart(),start:expr.getStart(),end:expr.end,
          line:file.getLineAndCharacterOfPosition(expr.getStart()).line+1,value:value(expr)});
      }
      function collect(node){
        if(ts.isFunctionLike(node))return;
        if(ts.isReturnStatement(node)){
          if(node.expression)add(node,node.expression);
        }else ts.forEachChild(node,collect);
      }
      if(ts.isBlock(fn.body))collect(fn.body);
      else add(fn.body,fn.body);
      const kind=fn.asteriskToken?'generator':fn.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)?'async':
        ts.isConstructorDeclaration(fn)?'constructor':'ordinary';
      const owner=owners.get(fn);
      const empty='DBEOMA'.includes(contract[path][i]);
      return {owner,kind,empty,returns};
    });
    assert.equal(entries.length,contract[path].length,'Unexpected result body count at '+path);
    groups.push({path,index,entries});
  }
  return groups;
}
