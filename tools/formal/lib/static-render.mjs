// Render trusted static templates in memory using the pinned Solid server compiler and read-only dependencies.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { Script, createContext } from 'node:vm';
import { createHash } from 'node:crypto';
import { transform } from '@solidjs/compiler';
import * as web from '@solidjs/web';
import * as solid from 'solid-js';
import { parse } from 'parse5';
import fixture from './page-inputs.json' with {type:'json'};
import { tape } from './return-tape.mjs';
import { programFiles } from './coverage.mjs';
import { ts,hash } from './source.mjs';

const page='src/pages/site/';
const varying=['build.ts','paths.ts','images.ts'].map(name=>page+name);
function inputs(source){
  const files=new Map(),assets={},root='/site/';
  for(const [path,digest] of Object.entries(fixture.files)){
    const data=source.read(path);
    assert.equal(hash(data),digest,'Re-run the website loader and review '+path);
    files.set(root+path,Buffer.from(data));
  }
  for(const dir of ['projects','posts']){
    const disk=Object.keys(source.inventory()).filter(n=>n.startsWith('data/'+dir+'/')&&n.endsWith('.md')).sort();
    assert.deepEqual(disk,fixture.payload[dir].map(p=>'data/'+dir+'/'+p.slug+'.md').sort());
  }
  for(const path of ['public/content.json','station/index.html','index.html','data/assets/files.json']){
    files.set(root+path,Buffer.from(source.read(path)));
  }
  const paths=[];
  for(const base of ['data/assets/images/','data/assets/files/','public/arrival/','public/station/']){
    const names=source.ref?source.git('ls-tree','-r','--name-only',source.ref,'--',base).trim().split('\n'):
      readdirSync(join(source.root,base),{recursive:true,withFileTypes:true}).filter(d=>d.isFile())
        .map(d=>base+join(d.parentPath,d.name).slice(join(source.root,base).length).replaceAll('\\','/')).sort();
    for(const path of names){
      if(base==='public/arrival/'&&!(/-preview\.webp$|\/cards\/[a-f0-9]+\.jpg$/.test(path)))continue;
      if(base==='public/station/'&&/\.(?:json|svg)$/.test(path)){
        files.set(root+path,Buffer.from(source.read(path)));continue;
      }
      paths.push(path);
    }
  }
  source.preloadAssets(paths);
  for(const key of paths){
    const bytes=source.asset(key);
    if(key.startsWith('data/'))assert.equal(createHash('sha1').update(bytes).digest('hex'),posix.basename(key).slice(0,40),key);
    files.set(root+key,bytes);assets[key]=hash(bytes);
  }
  return {files,assets};
}

function host(source){
  const {files,assets}=inputs(source);
  const loaded=[],requests=[];
  const get=p=>{
    if(!files.has(p))throw Object.assign(new Error('Missing file '+p),{code:'ENOENT'});
    return files.get(p);
  };
  const stat=p=>({isFile:()=>true,size:get(p).length});
  const root='/site/';
  const modules={
    'node:crypto':{createHash},'node:path':posix,'@solidjs/web':web,'solid-js':solid,
    'node:fs':{existsSync:p=>files.has(p),statSync:stat,lstatSync:stat,
      readFileSync:(p,enc)=>enc?get(p).toString(enc):get(p),
      mkdtempSync:p=>{assert.equal(p,'/tmp/site-');return '/tmp/site-virtual';},
      rmSync:p=>assert.equal(p,'/tmp/site-virtual')},
    'node:os':{homedir:()=>'/unavailable',tmpdir:()=>'/tmp'},
    'node:url':{fileURLToPath:url=>url.pathname},
    'node:child_process':{spawnSync:(cmd,args)=>{
      assert.equal(cmd,'python3');assert.equal(args[0],'-I');
      assert([8,10].includes(args.length));
      if(args.length===10)assert.deepEqual(Array.from(args.slice(1,3)),['-X','utf8']);
      const [,tool,pk,posts,jk,projects,fk,profile]=args.length===10?[args[0],...args.slice(3)]:args;
      assert.deepEqual([tool,pk,posts,jk,projects,fk,profile],
        [root+'tools/site_data.py','--posts',root+'data/posts','--projects',root+'data/projects','--profile',root+'data/profile.json']);
      loaded.push(tool);
      return {status:0,stdout:JSON.stringify(fixture.payload)};
    }},
  };
  const encode=(path,[w,h],tmp)=>{
    assert.equal(tmp,'/tmp/site-virtual');assert(files.has(path)&&w>0&&h>0);
    requests.push([path.slice(root.length),w,h]);
    return Buffer.alloc(0);
  };
  return {files,assets,modules,encode,loaded,requests};
}

function compile(input,path,module,jsx=false){
  const {outputText,diagnostics}=ts.transpileModule(input,{fileName:path,reportDiagnostics:true,compilerOptions:{
    target:ts.ScriptTarget.ES2022,module,jsx:ts.JsxEmit.Preserve,esModuleInterop:true,
  }});
  assert.deepEqual(diagnostics.map(d=>d.messageText),[]);
  if(!jsx)return outputText;
  return transform(outputText,{filename:path,generate:'ssr',hydratable:false,dev:false}).code;
}

export function renderModule(source,trace){
  const cache=new Map();
  const api=host(source),raw=new Map(programFiles(source));
  const context=createContext({...trace?.globals,Buffer,Error,process:{env:{},cwd:()=>'/site',platform:'linux'},URL,TextEncoder,TextDecoder},{codeGeneration:{strings:false,wasm:false}});
  const load=path=>{
    if(cache.has(path))return cache.get(path);
    assert(/^(src|public|blender|station)\/[a-zA-Z0-9_./-]+$/.test(path));
    if(path.endsWith('.json'))return JSON.parse(source.read(path));
    const exports={};cache.set(path,exports);
    const jsx=path.endsWith('x');
    const plain=trace?trace.instrument(trace.tree(path)):varying.includes(path)?raw.get(path):source.read(path);
    const input=path===page+'paths.ts'?plain.replace('import.meta.url',JSON.stringify('file:///site/'+path)):plain;
    const code=jsx?compile(input,path,ts.ModuleKind.ESNext,true):input;
    const compiled=compile(code,jsx?path+'.js':path,ts.ModuleKind.CommonJS);
    const run=new Script('(function(exports,require){\n'+compiled+'\n})',{filename:path}).runInContext(context);
    run(exports,name=>{
      if(name.startsWith('.'))return load(posix.join(posix.dirname(path),name));
      assert(Object.hasOwn(api.modules,name),'No host operation '+name+' for '+path);
      return api.modules[name];
    });
    if(path===page+'images.ts')exports.encode=api.encode;
    return exports;
  };
  return {load,cache,api};
}
function render(source,trace){
  const {load,cache,api}=renderModule(source,trace);
  const generator=load(page+'build.ts');
  const {buildExtras}=load(page+'extras.tsx');
  const generated=generator.build('/site/data/posts','/out',null,null,'/site/index.html',()=>{},true);
  assert.equal(api.loaded.length,1);
  const {posts,projects,profile,outputs,warnings}=generated;
  const extras=buildExtras(posts,profile,projects);
  for(const [path,bytes] of extras){
    assert(!outputs.has(path));outputs.set(path,bytes);
  }
  const pages=new Map();
  for(const [path,bytes] of outputs){
    if(!path.endsWith('index.html'))continue;
    const route='/'+path.slice(0,-10),html=bytes.toString('utf8'),errors=[];
    const document=parse(html,{onParseError:e=>errors.push(e.code)});
    const noScript=parse(html,{scriptingEnabled:false,onParseError:e=>errors.push(e.code)});
    const md=outputs.get(path.slice(0,-4)+'md').toString('utf8');
    pages.set(route,{route,html,md,document,noScript,errors,digest:hash(html)});
  }
  return {outputs,pages,profile,posts,projects,warnings,requests:api.requests,files:api.files,assets:api.assets,modules:[...cache.keys()]};
}

export function buildPages(source){
  const clean=render(source),trace=tape(source),observed=render(source,trace);
  assert.deepEqual(observed.modules,clean.modules);
  assert.deepEqual(observed.requests,clean.requests);
  assert.deepEqual([...observed.outputs.keys()],[...clean.outputs.keys()]);
  for(const [name,bytes] of clean.outputs)assert(bytes.equals(observed.outputs.get(name)),'Return probes changed '+name);
  return {...clean,trace:trace.rows()};
}
