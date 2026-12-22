// Runtime module graph, source rank certificates and dynamic import boundaries.
import assert from 'node:assert/strict';
import path from 'node:path/posix';
import { ts, all } from '../lib/source.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { Theory, and, or, eq, op, implies, between, not } from '../lib/logic.mjs';

const isAsset=ref=>/\.(?:css|json|webp)(?:\?inline)?$/.test(ref);
const less=(x,y)=>op('<',x,y);
export function imports(source){
  if(source.importTheory)return source.importTheory;
  const files=programFiles(source);
  const ids=new Map(files.map(([name],i)=>[name,i]));
  const external=new Set(),assets=new Set();
  const modules=files.map(([name,,tree])=>{
    const edges=[],delayed=[];
    function add(n,late){
      assert(ts.isStringLiteral(n),'A computed import needs an explicit target model in '+name);
      const spec=n.text;
      if(!spec.startsWith('.')){
        assert(!late&&!spec.startsWith('/')&&!spec.includes('://'));external.add(spec);return;
      }
      const ref=path.join(path.dirname(name),spec);
      if(!late&&isAsset(ref)){assets.add(ref);return;}
      assert(ids.has(ref),'Unknown internal runtime import '+name+' to '+ref);
      (late?delayed:edges).push(ids.get(ref));
    }
    for(const n of tree.statements){
      assert(!ts.isImportEqualsDeclaration(n),'Import-equals requires separate evaluation semantics');
      if(!(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))||!n.moduleSpecifier)continue;
      if(n.isTypeOnly||n.importClause?.isTypeOnly)continue;
      const clause=n.importClause?.namedBindings??n.exportClause;
      if(!n.importClause?.name&&clause?.elements?.length&&clause.elements.every(x=>x.isTypeOnly))continue;
      add(n.moduleSpecifier,false);
    }
    for(const call of all(tree,ts.isCallExpression)){
      if(call.expression.kind===ts.SyntaxKind.ImportKeyword)add(call.arguments[0],true);
      assert(call.expression.getText()!=='require','A CommonJS dependency requires a separate model');
    }
    return {name,edges,delayed,rank:0};
  });
  for(let n=0;n<modules.length;n++){
    let changed=false;
    for(const m of modules){
      const rank=m.edges.length?1+Math.max(...m.edges.map(id=>modules[id].rank)):0;
      if(m.rank!==rank){m.rank=rank;changed=true;}
    }
    if(!changed)break;
  }
  const staticLinks=modules.flatMap(a=>a.edges.map(id=>[a.rank,modules[id].rank]));
  const merged=modules.map(m=>[...m.edges,...m.delayed]);
  const cycleMembers=[];
  for(let i=0;i<modules.length;i++){
    const visited=new Set();
    function ring(k){
      if(visited.has(k))return false;
      visited.add(k);return merged[k].some(ref=>ref===i||ring(ref));
    }
    if(ring(i))cycleMembers.push(i);
  }
  const unique=[...new Map(staticLinks.map(pair=>[pair.join(','),pair])).values()];
  const t=new Theory('imports','Static import acyclicity and evaluation order');
  const importer=t.int('importerRank'),dependency=t.int('dependencyRank'),initial=t.int('initialRank'),count=t.int('edgesSoFar');
  const height=Math.max(...modules.map(m=>m.rank));
  const edge=or(...unique.map(([a,b])=>and(eq(importer,a),eq(dependency,b))));
  const valid=and(between(importer,0,height),between(dependency,0,height));
  t.prove('Every static runtime import in the resolved source graph strictly decreases module rank',implies(edge,and(valid,less(dependency,importer))));
  const invariant=and(between(initial,0,height),between(count,0,initial),between(importer,0,op('-',initial,count)));
  t.prove('Every starting module satisfies the path bound at length zero',
    implies(and(eq(count,0),eq(initial,importer),between(initial,0,height)),invariant));
  t.prove('A static path extension preserves the rank bound and cannot return to its start',
    implies(and(edge,invariant),and(between(op('+',count,1),1,initial),
      between(dependency,0,op('-',initial,op('+',count,1))),not(eq(dependency,initial)))));
  t.prove('No static path can be extended past the maximum rank',
    implies(and(invariant,eq(count,height)),not(edge)));
  t.cover('A source dependency chain starts at the maximum rank',and(edge,eq(importer,height)));
  const modulesByIndex=modules.map((m,i)=>({id:i,...m}));
  t.facts={files:modules.length,static:staticLinks.length,dynamic:modules.reduce((n,m)=>n+m.delayed.length,0),height,
    cycleMembers:cycleMembers.map(id=>modules[id].name),modules:modulesByIndex,external:[...external].sort(),assets:[...assets].sort()};
  source.importTheory=t;
  return t;
}
