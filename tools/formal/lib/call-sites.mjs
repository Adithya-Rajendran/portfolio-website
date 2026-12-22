// TypeScript call resolution over a virtual copy of the exact program under review.
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ts, all, one, local, hash } from './source.mjs';
import { programFiles } from './coverage.mjs';

const home=fileURLToPath(new URL('..',import.meta.url));
const supplement=[
  'src/globals.d.ts','src/engine/types-f4c.d.ts','src/engine/types-f4d.d.ts',
  'station/design.json','blender/inspection.json','blender/studies.json','blender/surveyors.json',
  'public/station/model.json','public/station/drawings.json','public/station/habitat.json',
  'src/engine/room/machines.json','src/flight/frames.json','src/flight/targets.json',
];
export function compiler(source,strictIndex=false){
 const normalize=p=>resolve(p).replaceAll('\\','/');
 const virtual=normalize(join(home,'.arcadia-inputs'));
 const files=new Map(),dirs=new Set([virtual]),paths=new Map();
 for(const [path,text,tree] of [...programFiles(source),...supplement.map(p=>[p,source.read(p)])]){
   const filename=virtual+'/'+path;
   const n=ts.createSourceFile(filename,text,ts.ScriptTarget.Latest,true,path.endsWith('.json')?ts.ScriptKind.JSON:tree?.scriptKind);
   files.set(filename,n);paths.set(n,path);
   for(let d=normalize(dirname(filename));!dirs.has(d);d=normalize(dirname(d))){
     assert(d.startsWith(virtual+'/'));
     dirs.add(d);
   }
 }
 const options={noUncheckedIndexedAccess:strictIndex,resolveJsonModule:true,allowJs:true,checkJs:true,strict:true,noEmit:true,skipLibCheck:true,types:['node'],lib:['lib.esnext.d.ts','lib.dom.d.ts','lib.dom.iterable.d.ts'],
  allowImportingTsExtensions:true,jsxImportSource:'@solidjs/web',jsx:ts.JsxEmit.Preserve,target:ts.ScriptTarget.Latest,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler};
 const packages=[join(home,'node_modules'),realpathSync(join(home,'node_modules'))].map(p=>normalize(p)+'/');
 const own=p=>{const at=normalize(p)+'/';return !at.includes('/node_modules/')||packages.some(folder=>at.startsWith(folder));};
 const h=ts.createCompilerHost(options);
 const host={...h,getCurrentDirectory:()=>home,realpath:p=>files.has(normalize(p))?normalize(p):h.realpath(p),
  fileExists:p=>files.has(normalize(p))||own(p)&&h.fileExists(p),readFile:p=>files.get(normalize(p))?.text??h.readFile(p),directoryExists:p=>dirs.has(normalize(p))||own(p)&&h.directoryExists(p),
  getSourceFile:(p,...args)=>files.get(normalize(p))??h.getSourceFile(p,...args)};
 const program=ts.createProgram([...files.keys()],options,host),check=program.getTypeChecker();
 return {check,paths};
}

const blueprint='src/pages/blueprint.js',machines='src/engine/room/machines.ts';
function tableShape(tree,path,expr,call){
  assert.equal(call.expression.getText(),'V');
  const array=(node,size)=>{
    assert(ts.isArrayLiteralExpression(node));
    assert.equal(node.elements.length,size,'Wrong table arity at '+path+' '+node.getText());
    assert(node.elements.every(n=>!ts.isSpreadElement(n)&&!ts.isOmittedExpression(n)));
    return node.elements;
  };
  const entries=node=>{
    assert(ts.isObjectLiteralExpression(node)&&node.properties.length);
    assert(node.properties.every(ts.isPropertyAssignment));
    return node.properties.map(n=>n.initializer);
  };
  const vector=node=>array(node,3);
  if(path===machines){
    assert.equal(expr.getText(),'tint[id]');
    entries(local(tree,'tint').initializer).forEach(vector);
  }else{
    assert.equal(path,blueprint);
    assert(['r.label','pos','tgt'].includes(expr.getText()));
    const rooms=local(tree,'ROOMS').initializer;
    const pair=node=>array(node,2).forEach(vector);
    for(const r of array(rooms,6)){
      entries(r);
      const prop=name=>one(r,n=>ts.isPropertyAssignment(n)&&n.name.getText()===name,name).initializer;
      vector(prop('label'));pair(prop('view'));
    }
    entries(local(tree,'VIEWS').initializer).forEach(pair);
    assert.deepEqual(all(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='go').map(n=>n.arguments[0].getText()),['VIEWS[mode]','r.view']);
  }
  return 'D3';
}

function tuple(check,type){
  if(!check.isTupleType(type))return null;
  const flags=type.target.elementFlags;
  assert(flags.every(v=>v===ts.ElementFlags.Required),'Unreviewed variable-length tuple');
  return flags.length;
}
function formal(check,signature,target,n){
  const params=target.parameters.filter(p=>p.name.getText()!=='this');
  const symbols=signature.getParameters();
  assert.equal(params.length,symbols.length);
  return params.map((p,i)=>{
    if(p.dotDotDotToken){
      assert.equal(i,params.length-1);
      const type=check.getTypeOfSymbolAtLocation(symbols[i],n),fixed=tuple(check,type);
      if(fixed!==null)return 'R'.repeat(fixed);
      assert(check.isArrayType(type),'Unreviewed variadic parameter '+p.getText());
      return '*';
    }
    if(params.length===1&&target.getSourceFile().fileName.endsWith('lib.es2015.promise.d.ts')&&
      check.typeToString(check.getTypeOfSymbolAtLocation(symbols[0],n))==='void | PromiseLike<void>')return 'V';
    return p.initializer?'D':p.questionToken?'O':'R';
  }).join('');
}

export function resolveCalls(source){
  const {check,paths}=compiler(source);
  const groups=[],declarations=[],index=new Map(),libraries={},unresolved=[];
  let owner=0;
  for(const [tree,path] of paths){
    if(tree.isDeclarationFile||path.endsWith('.json'))continue;
    const owners=new Map([[tree,++owner]]);
    for(const node of all(tree,n=>ts.isFunctionLike(n)&&!!n.body))owners.set(node,++owner);
    const sites=[];
    for(const n of all(tree,k=>ts.isCallExpression(k)||ts.isNewExpression(k))){
      const signature=check.getResolvedSignature(n),target=signature?.getDeclaration();
      const line=tree.getLineAndCharacterOfPosition(n.getStart()).line+1;
      let key=n.parent;
      while(!owners.has(key))key=key.parent;
      const row={owner:owners.get(key),start:n.getStart(),end:n.end,line,at:n.expression.end,
        kind:ts.isNewExpression(n)?'new':n.expression.kind===ts.SyntaxKind.ImportKeyword?'import':'call'};
      if(!target){
        unresolved.push(path+' '+n.getText());
        sites.push(row);continue;
      }
      const file=target.getSourceFile(),internal=paths.has(file);
      const location=internal?paths.get(file):file.fileName.replaceAll('\\','/').split('/node_modules/').at(-1);
      if(!internal){
        assert.match(location,/^(?:typescript|@types|@solidjs|@ui-sdk|solid-js)\//);
        libraries[location]??=hash(file.text.replace(/\r\n/g,'\n'));
      }
      const flags=formal(check,signature,target,n);
      const id=[location,target.getStart(),flags].join('@');
      if(!index.has(id)){
        index.set(id,declarations.length);
        declarations.push({path:location,start:target.getStart(),end:target.end,flags,
          kind:internal?target.body?'body':'signature':'dependency',sha256:hash(target.getText())});
      }
      row.target=index.get(id);
      row.args=Array.from(n.arguments??[],arg=>{
        if(!ts.isSpreadElement(arg))return '1';
        const count=tuple(check,check.getTypeAtLocation(arg.expression));
        if(count!==null)return 'T'+count;
        return flags.endsWith('*')?'*':tableShape(tree,path,arg.expression,n);
      });
      sites.push(row);
    }
    groups.push({path,sites});
  }
  assert.equal(hash(unresolved.join('|')),'72de17bf5fe537a734312b7b86e5cf98b85c0c2a3402b2ea75a89832c0bdf7a5',
    'The set of calls without a resolved declaration changed. Review them individually.');
  return {groups,declarations,libraries};
}
