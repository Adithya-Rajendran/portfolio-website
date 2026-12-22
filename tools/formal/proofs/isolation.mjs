// Whole-source direct writer analysis with lexical symbol resolution and a finite frame proof.
import assert from 'node:assert/strict';
import { ts, fn, method, local, one, all } from '../lib/source.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { Theory, or, eq, not, implies, between } from '../lib/logic.mjs';
import { bootFile, stationFile } from './handoff.mjs';
import { modelFile, transitFile } from './ownership.mjs';
import { policyFile } from './streaming.mjs';
import { historyFile } from './history.mjs';
import { textureFile } from './layout.mjs';
import { progressFile } from './progress.mjs';
import { uploadFile } from './uploads.mjs';
import { bundleFile } from './bundles.mjs';

const qualifies=n=>ts.isFunctionLike(n)&&!!n.body;
const enclosing=n=>ts.findAncestor(n,qualifies);
const scope=n=>n.name?.getText()??n.parent?.name?.getText()??'callback';

export function lexicalProgram(source) {
  if(source.lexicalProgram)return source.lexicalProgram;
  const inventory=programFiles(source);
  const files=new Map(inventory.map(([path,,tree])=>[path,tree]));
  const options={allowJs:true,noResolve:true,noLib:true,checkJs:true,skipLibCheck:true,
    jsx:ts.JsxEmit.Preserve,target:ts.ScriptTarget.Latest,module:ts.ModuleKind.ESNext};
  const host={...ts.createCompilerHost(options),
    getCurrentDirectory:()=>'',fileExists:p=>files.has(p),readFile:p=>files.get(p)?.text,getSourceFile:p=>files.get(p),
    getCanonicalFileName:p=>p,useCaseSensitiveFileNames:()=>true,
  };
  const program=ts.createProgram([...files.keys()],options,host);
  const checker=program.getTypeChecker();
  assert.equal(program.getSourceFiles().length,files.size);
  const allBodies=inventory.flatMap(([, ,tree])=>[tree,...all(tree,qualifies)]);
  const ids=new Map(allBodies.map((n,i)=>[n,i+1]));
  source.lexicalProgram={inventory,files,checker,allBodies,ids};
  return source.lexicalProgram;
}

export function isolation(source) {
  const {inventory,files,checker,allBodies,ids}=lexicalProgram(source);
  const boot=fn(files.get(bootFile),'boot'), station=fn(files.get(stationFile),'createStation');
  const history=files.get(historyFile), first=files.get(modelFile), policy=files.get(policyFile), flight=files.get(transitFile);
  const bindings=new Map(),writers=new Map(),permitted=new Map(),details=[];
  const classFields=new Map();
  function define(name,allowed) {
    const indices=allowed.map(n=>ids.get(n));
    assert(indices.every(Number.isInteger));
    permitted.set(name,indices);
    writers.set(name,new Set());
  }
  function track(node,key,allowed) {
    const root=ts.isSourceFile(node)?node:node.body;
    const declarations=root.statements.filter(ts.isVariableStatement).flatMap(v=>[...v.declarationList.declarations]);
    const definitions=declarations.filter(n=>n.name.getText()===key);
    assert.equal(definitions.length,1,'Missing tracked declaration '+key);
    const sym=checker.getSymbolAtLocation(definitions[0].name);
    assert(sym&&!bindings.has(sym));
    bindings.set(sym,key);
    define(key,allowed);
  }
  const enter=fn(station,'enter'),sink=local(boot,'sink'),adapter=fn(history,'stationHistory');
  track(boot,'inflight',[fn(boot,'enterRoom')]);
  track(boot,'here',[fn(boot,'go'),method(sink,'arrived')]);
  const lost=one(boot,n=>ts.isCallExpression(n)&&n.expression.getText()==='canvas.addEventListener','listener for a lost graphics context').arguments[1];
  track(boot,'failed',[boot,lost,fn(boot,'fail')]);
  track(boot,'silent',[fn(boot,'readPost')]);
  track(boot,'started',[boot]);
  track(boot,'write',[sink.initializer.properties.find(p=>p.name.getText()==='attach').initializer]);
  track(station,'busy',[enter]);
  track(station,'warming',[enter]);
  track(station,'room',[enter,method(local(station,'station'),'dispose')]);
  track(flight,'current',[fn(flight,'transit'),fn(flight,'land')]);
  track(first,'first',[fn(first,'primeRoom'),fn(first,'roomFiles')]);
  track(policy,'preference',[fn(policy,'getTextureQuality'),fn(policy,'setTextureQuality')]);
  const progress=one(enter,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='onProgress','progress callback').initializer;
  define('roomState.set',[enter,progress]);
  define('pushState',[method(adapter,'set')]);
  define('replaceState',[fn(history,'saveReading'),fn(history,'replaceLocation'),method(adapter,'set')]);
  function fields(path,owner,members){
    const cls=one(files.get(path),n=>ts.isClassDeclaration(n)&&n.name?.text===owner,owner);
    const labels=new Map();
    for(const [key,methods] of Object.entries(members)){
      const field=one(cls,n=>ts.isPropertyDeclaration(n)&&n.name.getText()===key,'field '+owner+'.'+key);
      const name=owner+'.'+field.name.getText();
      define(name,methods.map(m=>typeof m==='function'?m(cls):method(cls,m)));
      labels.set(key,name);
    }
    classFields.set(cls,labels);
  }
  fields(textureFile,'RoomTextures',{disposed:['dispose'],streaming:['tick'],arrived:['got']});
  fields(progressFile,'RoomProgress',{
    files:['download'],geometry:['modelReady'],decoded:['images'],last:['publish'],
    transferred:[c=>local(method(c,'download'),'report').initializer],
  });
  fields(uploadFile,'UploadQueue',{bytes:['add','pump','clear']});
  const savedPrefix=c=>one(method(c,'extend'),n=>ts.isArrowFunction(n)&&n.parameters[0]?.name.getText()==='bytes','prefix callback');
  fields(bundleFile,'TextureSource',{through:[savedPrefix],prefix:[savedPrefix]});
  function record(key,node) {
    const tree=node.getSourceFile(),holder=enclosing(node)??tree;
    const id=ids.get(holder);
    assert(id,'Writer not found in inventory');
    writers.get(key).add(id);
    details.push({key,id,name:holder===tree?'module':scope(holder),path:tree.fileName,
      line:tree.getLineAndCharacterOfPosition(node.getStart()).line+1});
  }
  let seen=0;
  for(const [, ,tree] of inventory) {
    function walk(n) {
      if(qualifies(n))seen++;
      if(ts.isIdentifier(n)){
        if(ts.isWriteAccess(n)) {
          const key=bindings.get(checker.getSymbolAtLocation(n));
          if(key)record(key,n);
        }
        if(['pushState','replaceState'].includes(n.text))record(n.text,n);
        assert(!['eval','Function'].includes(n.text)||ts.isTypeNode(n.parent),'Dynamic evaluation must be separately reviewed');
      }
      if(ts.isStringLiteralLike(n)&&['pushState','replaceState'].includes(n.text))record(n.text,n);
      if(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)){
        const key=ts.isElementAccessExpression(n)?n.argumentExpression.text:n.name.text;
        const object=n.expression;
        if(object.kind===ts.SyntaxKind.ThisKeyword&&ts.isWriteAccess(n)){
          const property=classFields.get(ts.findAncestor(n,ts.isClassDeclaration))?.get(key);
          if(property)record(property,n);
        }
        if (key==='set'&&ts.isIdentifier(object)&&object.text==='roomState')record('roomState.set',n);
        if (key==='set'&&ts.isPropertyAccessExpression(object)&&object.name.text==='room')record('roomState.set',n);
        if (ts.isIdentifier(object)&&bindings.get(checker.getSymbolAtLocation(object))==='inflight')
          assert(!ts.isWriteAccess(n),'In-place changes to the transfer owner require review');
      }
      ts.forEachChild(n,walk);
    }
    walk(tree);
  }
  assert.equal(seen,allBodies.length-inventory.length);
  const t=new Theory('isolation','Direct writers across production TypeScript and JavaScript');
  const holder=t.int('functionOrModule');
  t.assume(between(holder,1,allBodies.length));
  const effects=[];
  for(const [key,owners] of writers) {
    const allowed=or(...permitted.get(key).map(i=>eq(holder,i)));
    const effect=or(...[...owners].map(i=>eq(holder,i)));
    effects.push(effect);
    assert(owners.size,'No direct writes found for '+key);
    t.prove('Every syntactic write or named reference for '+key+' belongs to its reviewed owner set',implies(effect,allowed));
    t.prove('Every reviewed owner of '+key+' has a matching operation in the source',implies(allowed,effect));
  }
  t.cover('Some functions have no direct writes to the tracked bindings',not(or(...effects)));
  t.facts={files:inventory.length,bodies:seen,keys:writers.size,writes:details,owners:new Set(details.map(d=>d.id)).size,
    allowed:Object.fromEntries(permitted)};
  return t;
}
