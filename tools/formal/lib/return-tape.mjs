// Native body and return-expression observations indexed by original lexical owner and return ordinal.
import assert from 'node:assert/strict';
import { ts,all } from './source.mjs';
import { programFiles } from './coverage.mjs';
import { resultContracts } from './result-policy.mjs';

export function resultTag(x){
  if(x===undefined)return 1;
  if(x===null)return 2;
  switch(typeof x){
    case 'boolean':return x?8:4;
    case 'number':return x?32:16;
    case 'string':return x?128:64;
    case 'bigint':return x?512:256;
    case 'symbol':return 1024;
    case 'object':return 2048;
    case 'function':return 4096;
    default:throw Error('Unexpected return class');
  }
}

const enter='__arcadia_enter__',take='__arcadia_value__';
export function tape(source){
  const index=new Map(),points=new Map();
  let owner=0;
  for(const [path,text,file] of programFiles(source)){
    owner++;
    const list=all(file,n=>ts.isFunctionLike(n)&&!!n.body);
    assert.equal(list.length,resultContracts[path]?.length??0,path);
    assert(!text.includes(enter)&&!text.includes(take));
    const ids=new Map(list.map((n,i)=>[n.getStart(),{owner:++owner,ordinal:i}]));
    index.set(path,{ids,text,file});
  }
  const globals={
    [enter]:id=>{points.get(id).calls++;},
    [take]:(id,site,x)=>{
      const item=points.get(id).slots[site];
      item.calls++;
      item.tags|=resultTag(x);
      return x;
    },
  };
  function instrument(root){
    const file=root.getSourceFile(),path=file.fileName;
    const original=index.get(path);
    assert(original&&original.text===file.text,'Can trace only the original source');
    const edits=new Map();
    const insert=(at,data,outer=false)=>{
      if(!edits.has(at))edits.set(at,[]);
      if(outer)edits.get(at).unshift(data);else edits.get(at).push(data);
    };
    const bodies=all(root,n=>ts.isFunctionLike(n)&&!!n.body);
    for(const node of bodies){
      const {owner:id,ordinal}=original.ids.get(node.getStart());
      const n=resultContracts[path][ordinal].length;
      if(!points.has(id))points.set(id,{id,path,ordinal,calls:0,slots:Array.from({length:n},()=>({calls:0,tags:0}))});
      let step=0;
      function wrap(expr,head=''){
        insert(expr.getStart(),'('+head+take+'('+id+','+(step++)+',(');
        insert(expr.end,')))',true);
      }
      if(ts.isBlock(node.body)){
        const block=node.body;
        assert(!block.statements.some(s=>ts.isExpressionStatement(s)&&ts.isStringLiteral(s.expression)),'Unexpected directive prologue');
        insert(block.getStart()+1,enter+'('+id+');');
        function child(n){
          if(ts.isFunctionLike(n))return;
          if(ts.isReturnStatement(n)&&n.expression)wrap(n.expression);
          ts.forEachChild(n,child);
        }
        child(block);
      }else wrap(node.body,enter+'('+id+'),');
      assert.equal(step,n,'Changed return inventory '+path+' f'+id);
    }
    let out='',cursor=root.getStart();
    for(const [at,items] of Array.from(edits).sort(([a],[b])=>a-b)){
      assert(at>=cursor&&at<=root.end);
      out+=file.text.slice(cursor,at)+items.join('');cursor=at;
    }
    return out+file.text.slice(cursor,root.end);
  }
  return {instrument,globals,tree:path=>index.get(path)?.file,rows:()=>[...points.values()].filter(r=>r.calls).sort((a,b)=>a.id-b.id)};
}
