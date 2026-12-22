// Body-level postcondition for the shared flight control factory.
import assert from 'node:assert/strict';
import { fn, ts, all, local, fragment } from '../lib/source.mjs';
import { flag, num, lower } from '../lib/translate.mjs';
import { Theory, eq, and, not, implies, between } from '../lib/logic.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';

export const guidanceFile='src/flight/guidance.ts';
export const tags=['a','b','button','div','nav','small','span','strong'];

export function elementResult(source){
  const tree=source.tree(guidanceFile),m=fn(tree,'node');
  const t=new Theory('control-element','Flight control factory preserves the fresh element on normal return');
  const init=local(m,'el').initializer,ret=m.body.statements.at(-1).expression;
  assert.equal(init.getText(),'document.createElement(kind)');
  const word=t.bool('nonempty'),fresh=t.int('fresh'),prior=t.int('previous');
  t.assume(between(fresh,1,4294967295),between(prior,0,4294967295),not(eq(fresh,prior)));
  const f=guarded(t,source,m,'node',{content:flag(word)},'allocate css text return','857a3a545975f237e664dca1c2a508c36c9b06bfa56dbdef6a4254d352a7e6ed',
    'Ordinary HTML document and fresh element identity on a normal createElement return. Class and text setters succeed. An optional string is truthy exactly when nonempty.',
    {holes:[ret]});
  const val=lower(ret,{el:num(fresh),undefined:num(0),null:num(0)}).code;
  t.prove('The element returned on every normal path is the same fresh, present object after the class write',
    and(occurred(f,'allocate css return'),eq(val,fresh),not(eq(val,0)),not(eq(val,prior))));
  t.prove('Exactly the nonempty text inputs set text content, without replacing the element',
    and(eq(f.did('text'),word),implies(f.did('text'),eq(fresh,val))));
  return t;
}

export function domNode(source){
  const t=elementResult(source),tree=source.tree(guidanceFile);
  const calls=all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='node');
  const literals=calls.map(c=>{
    const [first]=c.arguments;assert(ts.isStringLiteral(first));
    return {tag:first.text,line:tree.getLineAndCharacterOfPosition(c.getStart()).line+1};
  });
  assert.deepEqual([...new Set(literals.map(r=>r.tag))].sort(),tags);
  let current,log;
  const document={createElement(tag){
    const obj={tag};
    log.push(tag);
    return current=new Proxy(obj,{set(o,k,v){log.push(k);o[k]=v;return true;}});
  }};
  const {node}=fragment([fn(tree,'node')],['node'],{document});
  let runs=0;
  for(const tag of tags)for(const css of ['','class','one two'])for(const value of [undefined,'','0','word','<em>text</em>']){
    log=[];const old=current;
    const result=node(tag,css,value);
    assert.equal(result,current);assert.notEqual(result,old);
    assert.equal(current.className,css);assert.equal(current.textContent,value||undefined);
    assert.deepEqual(log,[tag,'className',...(value?['textContent']:[])]);
    runs++;
  }
  t.facts={literals,runs};
  return t;
}
