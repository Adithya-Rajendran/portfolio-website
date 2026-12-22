// Loaders for the text, data and Markdown modules of the page generator, and independent references for their results.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { ts, all, fragment } from './source.mjs';
import { lineOf } from './control.mjs';
import { op } from './logic.mjs';
import { lower, num } from './translate.mjs';

export const PY='src/pages/site/py.ts',DATA='src/pages/site/data.ts',MARKDOWN='src/pages/site/markdown.ts',IDS='src/pages/site/ids.ts',PATHS='src/pages/site/paths.ts';
export const IMAGES='src/pages/site/images.ts',ERRORS='src/pages/site/errors.ts',LOCATIONS='src/content/locations.ts';
export const EXPERIMENTS='src/content/experiments.ts',MEMORY='src/content/scene-memory.ts',DIRECTORY='src/app/components/Directory.tsx';
export const ORIGIN='https://station.test';

export const say=f=>{
  try{
    return f()===true?'true':'false';
  }catch{
    return 'false';
  }
};
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const attempt=f=>{
  try{
    return {value:f(),error:null};
  }catch(e){
    return {value:undefined,error:{type:e?.constructor?.name,message:String(e?.message)}};
  }
};
export const every=(list,test)=>{
  for(const x of list)if(!test(x))return false;
  return true;
};
export function bounded(call,limit){
  let left=limit;
  return (...args)=>{
    if(left--<=0)throw new Error('The replay does not end');
    return call(...args);
  };
}
export const countedList=(list,limit=64)=>{
  const get=bounded((_,k)=>list[k],limit);
  return new Proxy(list,{get});
};
export const UNITS=Array.from({length:65536},(_,i)=>i);
export const char=c=>String.fromCharCode(c);

const code=tree=>tree.statements.filter(n=>!ts.isImportDeclaration(n)&&!ts.isExportDeclaration(n)&&!ts.isTypeAliasDeclaration(n));
const names=nodes=>nodes.flatMap(n=>ts.isVariableStatement(n)?n.declarationList.declarations.map(d=>d.name.getText()):
  ts.isFunctionDeclaration(n)||ts.isClassDeclaration(n)?[n.name.text]:[]);
export function moduleOf(source,path,globals={}){
  const nodes=code(source.tree(path));
  source.record('Executed statements of '+path,nodes);
  return fragment(nodes,names(nodes),globals);
}
export const arrows=(tree,line)=>all(tree,n=>ts.isArrowFunction(n)&&lineOf(n)===line).sort((a,b)=>a.getStart()-b.getStart());

export const textModule=source=>moduleOf(source,PY);
export function dataModule(source,site=ORIGIN){
  const {exhibit,modelPath,study}=moduleOf(source,LOCATIONS,{URLSearchParams});
  const {dumps}=textModule(source);
  return moduleOf(source,DATA,{createHash,exhibit,modelPath,study,SITE:site,dumps,Buffer});
}

export const LISTED=[
  {assetId:'aa',extension:'pdf',originalFilename:"Report (final) #1 'é'.pdf"},
  {assetId:'bb',extension:'yaml',originalFilename:'plain.yaml'},
  {assetId:'cc',extension:'pdf',originalFilename:'gone.pdf'},
  {assetId:'dd',extension:'pdf',originalFilename:'up/one.pdf'},
  {assetId:'ee',extension:'pdf',originalFilename:'back\\slash.pdf'},
  {assetId:'ff',extension:'pdf',originalFilename:'.hidden'},
  {assetId:'gg',extension:'pdf',originalFilename:'plain.yaml'},
  {assetId:'hh',extension:'pdf',originalFilename:''},
];
const DISK=['aa.pdf','bb.yaml','dd.pdf','ee.pdf','ff.pdf','gg.pdf','hh.pdf'].map(n=>'/data/assets/files/'+n).concat('/data/projects/homelab.md');
export function readerModule(source,{sizes=[1600,900],reads}={}){
  const text=textModule(source),{pyRound}=moduleOf(source,IMAGES,{process:{env:{}},homedir:()=>'/home',join:posix.join});
  const {ContentError}=moduleOf(source,ERRORS),{RESERVED_PREFIXES}=moduleOf(source,IDS);
  const nodes=code(source.tree(MARKDOWN));
  source.record('Executed statements of '+MARKDOWN,nodes);
  const made=fragment(nodes,['fileNames','isFile','Doc','parseInline'],{
    ...text,ContentError,RESERVED_PREFIXES,pyRound,DATA:'/data',join:posix.join,
    displaySize:()=>[['raw'],sizes,1],imageFile:name=>name==='missing.png'?null:'/data/assets/images/'+name,
    mediaNames:src=>width=>posix.basename(src)+(width===undefined?'':'.'+width+'w')+' &.webp',
    readFileSync:(path,encoding)=>{
      reads?.push([path,encoding]);
      if(path!=='/data/assets/files.json'||encoding!=='utf8')throw new Error('Unexpected read of '+path);
      return JSON.stringify(LISTED);
    },
    statSync:path=>{
      if(path==='/data/folder')return {isFile:()=>false};
      if(!DISK.includes(path))throw new Error('ENOENT');
      return {isFile:()=>true};
    },
  });
  return {...made,...text,ContentError,RESERVED_PREFIXES,pyRound};
}

export function percent(text){
  let out='';
  for(const byte of Buffer.from(text,'utf8')){
    const c=char(byte);
    out+=byte<128&&/[A-Za-z0-9_.~/-]/.test(c)?c:'%'+byte.toString(16).toUpperCase().padStart(2,'0');
  }
  return out;
}
export const codePoints=(a,b)=>Math.sign(Buffer.compare(Buffer.from(a,'utf8'),Buffer.from(b,'utf8')));
export function canonical(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(', ')+']';
  return '{'+Object.keys(value).sort(codePoints).map(k=>JSON.stringify(k)+': '+canonical(value[k])).join(', ')+'}';
}
export const digest8=value=>createHash('sha256').update(canonical(value),'utf8').digest('hex').slice(0,8);

export function strings(alphabet,length){
  const out=[''];
  for(let from=0,n=0;n<length;n++){
    const to=out.length;
    for(;from<to;from++)for(const c of alphabet)out.push(out[from]+c);
  }
  return out;
}
export function low(expr,env){
  if(ts.isPrefixUnaryExpression(expr)&&expr.operator===ts.SyntaxKind.MinusToken&&!Object.hasOwn(env,expr.getText())){
    const v=low(expr.operand,env);
    return {sort:v.sort,code:op('-',v.code)};
  }
  return lower(expr,env);
}
export function halved(t,expr,env,name){
  if(!ts.isBinaryExpression(expr)||expr.operatorToken.kind!==ts.SyntaxKind.GreaterThanGreaterThanToken)return lower(expr,env);
  const v=lower(expr.left,env),k=2**Number(expr.right.getText()),q=t.int(name);
  t.assume(op('<=',op('*',k,q),v.code),op('<',v.code,op('+',op('*',k,q),k)));
  return num(q);
}
