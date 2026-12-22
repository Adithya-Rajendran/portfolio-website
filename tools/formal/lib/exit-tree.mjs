// Source-indexed statement trees for normal, exception, loop and cleanup exits.
import assert from 'node:assert/strict';
import { ts, all, one, local } from './source.mjs';
import { lexicalProgram } from '../proofs/isolation.mjs';

function switchDomains(files){
  const definitions=files.get('src/app/components/article/types.ts');
  const aliases=new Map(definitions.statements.filter(ts.isTypeAliasDeclaration).map(n=>[n.name.text,n.type]));
  function tags(node){
    if(ts.isTypeReferenceNode(node))return tags(aliases.get(node.typeName.getText()));
    if(ts.isUnionTypeNode(node))return node.types.flatMap(tags);
    if(ts.isParenthesizedTypeNode(node))return tags(node.type);
    if(ts.isIntersectionTypeNode(node))return tags(node.types[0]);
    const type=ts.isTupleTypeNode(node)?node.elements[0]:node.members.find(member=>member.name?.getText()==='kind').type;
    assert(ts.isLiteralTypeNode(type)&&ts.isStringLiteral(type.literal));
    return [type.literal.text];
  }
  const modelSource=files.get('src/content/experiment-data.ts');
  const model=one(modelSource,n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='Model','exhibit model');
  assert.equal(model.type.getText(),"typeof exhibits[keyof typeof exhibits] | 'station'");
  const exhibits=local(files.get('src/content/locations.ts'),'exhibits').initializer;
  assert(ts.isAsExpression(exhibits)&&ts.isObjectLiteralExpression(exhibits.expression));
  const models=exhibits.expression.properties.map(entry=>{
    assert(ts.isPropertyAssignment(entry)&&ts.isStringLiteral(entry.initializer));
    return entry.initializer.text;
  });
  const lookup=new Map([['viewPath','View'],['articleText','View'],['projectPart','ProjectPart'],['part','Part'],['block','Block']]);
  return (node,fn)=>{
    const path=fn.getSourceFile().fileName;
    if(path===modelSource.fileName&&fn.name?.text==='experimentData'){
      assert.equal(fn.parameters[0].getText(),'model: Model');
      assert.equal(node.expression.getText(),'model');
      assert.equal(fn.body.statements[0],node);
      return {type:'Model',values:[...models,'station']};
    }
    if(path!=='src/pages/site/reading.ts')return;
    if(ts.isArrowFunction(fn)){
      assert.equal(ts.findAncestor(fn,ts.isFunctionDeclaration).name.text,'inline');
      assert.equal(ts.findAncestor(fn,ts.isFunctionDeclaration).parameters[0].getText(),'nodes: Inline[]');
      assert.equal(fn.parent.expression.getText(),'nodes.map');
      assert.equal(fn.parameters[0].getText(),'node');
      assert.equal(node.expression.getText(),'node[0]');
      return {type:'Inline',values:tags(aliases.get('Inline'))};
    }
    const type=lookup.get(fn.name?.text);
    assert(type&&fn.parameters[0].type.getText()===type);
    assert.equal(node.expression.getText(),fn.parameters[0].name.getText()+'.kind');
    let values=tags(aliases.get(type));
    if(type==='ProjectPart'){
      assert.equal(fn.body.statements[0].getText(),"if (p.kind === 'blocks') return join(p.blocks.map(block));");
      assert.equal(fn.body.statements[1].getText(),"const title = '## ' + line(p.title);");
      assert.equal(fn.body.statements[2],node);
      assert(values.includes('blocks'));
      values=values.filter(x=>x!=='blocks');
    }
    return {type,values};
  };
}

function bodyTree(fn,domain,ids){
  if(fn.asteriskToken)assert.equal(fn.type?.getText(),'Generator<Node>');
  const seen=new Set();
  const record=(n,op,parts=[],extra={})=>{
    assert(!seen.has(n),'Statement visited twice');
    seen.add(n);
    return {op,start:n.getStart(),end:n.end,...extra,...(parts.length?{parts}:{})};
  };
  function statement(n){
    if(ts.isBlock(n))return record(n,'block',n.statements.map(statement));
    if(ts.isEmptyStatement(n)||ts.isTypeAliasDeclaration(n)||ts.isInterfaceDeclaration(n)||ts.isFunctionDeclaration(n))return record(n,'pass');
    if(ts.isExpressionStatement(n)&&n.getText()==='this.doc.error(this.at(i), msg);'&&fn.getSourceFile().fileName==='src/pages/site/markdown.ts'){
      assert.equal(fn.parent.name.text,'InlineParser');
      const field=fn.parent.members.find(m=>m.name?.text==='doc');
      assert.equal(field.type.getText(),'Doc');
      const doc=one(fn.getSourceFile(),m=>ts.isClassDeclaration(m)&&m.name.text==='Doc','Doc class');
      const error=one(doc,m=>ts.isMethodDeclaration(m)&&m.name.text==='error','Doc.error');
      assert.equal(error.type.getText(),'never');
      return record(n,'never',[],{callee:ids.get(error)});
    }
    if(ts.isExpressionStatement(n)||ts.isVariableStatement(n)||ts.isClassDeclaration(n))return record(n,'evaluate');
    if(ts.isReturnStatement(n))return record(n,n.expression?'value':'bare');
    if(ts.isThrowStatement(n))return record(n,'throw');
    if(ts.isBreakStatement(n)||ts.isContinueStatement(n)){
      assert(!n.label,'Labeled control transfer requires a new rule');
      return record(n,ts.isBreakStatement(n)?'break':'continue');
    }
    if(ts.isIfStatement(n))return record(n,'if',[statement(n.thenStatement),...n.elseStatement?[statement(n.elseStatement)]:[]]);
    if(ts.isTryStatement(n)){
      const parts=[statement(n.tryBlock)];
      if(n.catchClause)parts.push(statement(n.catchClause.block));
      if(n.finallyBlock)parts.push(statement(n.finallyBlock));
      return record(n,n.finallyBlock?(n.catchClause?'catch-finally':'finally'):'catch',parts);
    }
    if(ts.isForStatement(n))return record(n,n.condition?'for':'forever',[statement(n.statement)]);
    if(ts.isForOfStatement(n))return record(n,'for-of',[statement(n.statement)]);
    if(ts.isWhileStatement(n))return record(n,'while',[statement(n.statement)]);
    if(ts.isDoStatement(n))return record(n,'do',[statement(n.statement)]);
    if(ts.isSwitchStatement(n)){
      const choices=n.caseBlock.clauses;
      const parts=choices.map(c=>{
        if(ts.isDefaultClause(c))return record(c,'default',c.statements.map(statement));
        assert(ts.isStringLiteral(c.expression)||ts.isNumericLiteral(c.expression));
        return record(c,'case',c.statements.map(statement),{tag:c.expression.text});
      });
      const declared=domain(n,fn);
      assert(parts.length>0);
      return record(n,'switch',parts,declared?{declared}:{});
    }
    assert.fail('Unsupported statement in '+fn.getSourceFile().fileName+' '+ts.SyntaxKind[n.kind]);
  }
  const root=ts.isBlock(fn.body)?statement(fn.body):record(fn.body,'expression');
  const expected=new Set();
  function walk(n){
    if(ts.isStatement(n)||ts.isBlock(n)||ts.isCaseOrDefaultClause(n))expected.add(n);
    if(ts.isFunctionLike(n))return;
    ts.forEachChild(n,walk);
  }
  if(ts.isBlock(fn.body))walk(fn.body);
  else expected.add(fn.body);
  assert.equal(expected.size,seen.size,'Wrong number of direct statements in '+fn.getSourceFile().fileName);
  for(const node of expected)assert(seen.has(node),'Skipped statement in '+fn.getSourceFile().fileName);
  return root;
}

export function exitTrees(source,only){
  const {inventory,files,ids}=lexicalProgram(source);
  const domain=switchDomains(files);
  const records=[];
  for(const [path,,tree] of inventory){
    if(only&&path!==only)continue;
    const functions=all(tree,n=>ts.isFunctionLike(n)&&!!n.body);
    const entries=functions.map(fn=>({
      owner:ids.get(fn),generator:!!fn.asteriskToken,line:tree.getLineAndCharacterOfPosition(fn.getStart()).line+1,
      name:fn.name?.getText()??fn.parent.name?.getText()??'callback',
      start:fn.getStart(),end:fn.end,returnType:fn.type?.getText()??null,tree:bodyTree(fn,domain,ids),
    }));
    if(entries.length)records.push({path,index:ids.get(tree),entries});
  }
  return records;
}
