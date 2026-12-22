// Arcadia source verification, independent proof replay and evidence export.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Source, hash, ts } from './lib/source.mjs';
import { checkPackSource, packFile } from './lib/packed.mjs';
import { suite } from './lib/suite.mjs';
import { createSolver } from './lib/logic.mjs';
import { coverage, programFiles } from './lib/coverage.mjs';
import { checkLexical } from './lib/lexical-certificate.mjs';
import { tape } from './lib/return-tape.mjs';
import { traceData,validateTrace } from './lib/trace-certificate.mjs';
import { pageData } from './lib/page-certificate.mjs';
import { indexData } from './lib/index-certificate.mjs';
import { useData } from './lib/use-certificate.mjs';
import { useView } from './lib/use-view.mjs';
import { resultData } from './lib/result-certificate.mjs';
import { receiverData } from './lib/receiver-certificate.mjs';
import { callData } from './lib/call-certificate.mjs';
import { exitData } from './lib/exit-certificate.mjs';
import { indexView } from './lib/index-view.mjs';
import { resultView } from './lib/result-view.mjs';
import { receiverView } from './lib/receiver-view.mjs';
import { sourceViewer } from './lib/source-view.mjs';
import { checkEvidence } from './tools/check-evidence.mjs';
import { regressions } from './lib/regressions.mjs';
import { render } from './lib/report.mjs';
import { defaultSite } from './lib/layout.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
const {values}=parseArgs({options:{
  site:{type:'string'},ref:{type:'string'},compare:{type:'string'},out:{type:'string'},
  python:{type:'string'},audit:{type:'boolean'},baseline:{type:'boolean'},help:{type:'boolean'},
}});
if(values.help){
  console.log([
    'node prove.mjs [--site checkout] [--ref commit] [--compare commit] [--out folder]',
    '               [--audit] [--python executable] [--baseline]',
    'The default reads the working tree in the folder site, or of the repository around this kit. Only use trusted sources.',
    'Use --audit for cvc5 and Ethos. The default exit code is 2 on reproduced findings.',
    'Use --baseline to assert the known counterexamples and issue an evidence report.',
    'Unsupported syntax, a failed property, unknown or missing witnesses always exit 1.',
  ].join('\n'));
  process.exit(0);
}
const folder=resolve(values.out??join(root,'out','run'));
const site=resolve(values.site??defaultSite);
const outside=(base,path)=>{const way=relative(base,path);return /^[.][.](?:[\\/]|$)/.test(way)||isAbsolute(way);};
assert(outside(site,folder)||!outside(join(root,'out'),folder),'Keep the evidence outside the website checkout');
const marker=join(folder,'verification.json');
if(existsSync(folder)&&readdirSync(folder).length){
  assert(existsSync(marker) && JSON.parse(readFileSync(marker,'utf8')).tool==='arcadia-formal',
    'Choose an empty output directory or an existing Arcadia evidence directory');
}
mkdirSync(join(folder,'smt'),{recursive:true});
const write=(name,value)=>writeFileSync(join(folder,name),typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n');
const read=name=>JSON.parse(readFileSync(join(folder,name),'utf8'));
const status=(state,more={})=>write('verification.json',{tool:'arcadia-formal',state,...more});
const rootFiles=['lib/label-measurement.json','lib/page-inputs.json','package.json','pnpm-lock.yaml','prove.mjs','Verify.ps1',...['lib','proofs','tools','candidate','test'].flatMap(dir=>
  existsSync(join(root,dir))?readdirSync(join(root,dir)).filter(f=>/\.(?:mjs|py|patch|txt)$/.test(f)).map(f=>dir+'/'+f):[])];
const code=Object.fromEntries(rootFiles.sort().map(f=>[f,hash(readFileSync(join(root,f),'utf8').replace(/\r\n/g,'\n'))]));
function summary(theories) {
  const all=theories.flatMap(t=>t.results);
  return Object.fromEntries(['property','witness','branch','defect','boundary'].map(k=>[k,all.filter(g=>g.kind===k).length]));
}
function suiteHash(theories) {
  return hash(theories.map(t=>t.id+' '+hash(t.script())).join('\n'));
}
function sourceIdentity(s,cov) {
  return {ref:s.ref??null,mode:s.ref?'commit':'working tree',files:s.inventory(),lexical:s.lexicalEvidence.facts,
    meshDigest:hash(JSON.stringify(s.meshEvidence)+'\n'),production:cov.files,functions:cov.total,exits:s.exitStats,returns:s.resultStats,uses:s.useStats,calls:s.callStats,receivers:s.receiverStats,indices:s.indexStats,inventorySha256:cov.inventorySha256};
}
async function traceReplay(original,theories,current){
  const copy=original.fork({});
  copy.models=original.models;copy.assets=original.assets;copy.programFiles=programFiles(original);
  copy.tracer=tape(copy);
  const observed=await suite(copy);
  assert.equal(suiteHash(observed.theories),suiteHash(theories),'Instrumentation changed the obligations');
  assert.equal(JSON.stringify(current),JSON.stringify(observed.current),'Instrumentation changed transfer outcomes');
  const facts=batch=>JSON.stringify(batch.map(t=>t.facts));
  assert.equal(facts(observed.theories),facts(theories),'Instrumentation changed the facts of an execution');
  const render=original.renderedPages.build.trace;
  assert.deepEqual(render,copy.renderedPages.build.trace);
  return {render,replay:copy.tracer.rows()};
}

async function run() {
  status('running');
  const s=new Source(site,values.ref);
  console.log('Reading '+(s.ref??'the working tree')+' and evaluating source traces');
  const {theories,current,comparison,navigation}=await suite(s);
  const cov=coverage(s,theories), source=sourceIdentity(s,cov);
  console.log('Checking runtime return probes against the uninstrumented suite');
  const observations=await traceReplay(s,theories,current);
  source.observed=validateTrace(observations,s.resultEvidence);
  write('observations.json',traceData(observations));
  const inputs=Object.fromEntries([...s.files,...programFiles(s).map(([path,text])=>[path,text])]);
  checkLexical(s.lexicalEvidence.tsv,source.lexical,cov.groups,inputs);
  write('lexical.tsv',s.lexicalEvidence.tsv);
  write('inspector.png',readFileSync(join(root,'lib/inspector.png')));
  write('pages.json',pageData(s.pageEvidence));
  write('figures.json.gz',s.figureEvidence);
  write('instruments.json.gz',s.indicatorEvidence);
  write('meshes.json',JSON.stringify(s.meshEvidence)+'\n');
  write('indices.json',indexData(s.indexEvidence));
  write('receivers.json',receiverData(s.receiverEvidence));
  write('calls.json',callData(s.callEvidence));
  write('exits.json',exitData(s.exitEvidence));
  write('returns.json',resultData(s.resultEvidence));
  write('uses.json',useData(s.useEvidence));
  const formalDigest=suiteHash(theories);
  let secondary=null,changes={};
  if(values.compare) {
    const other=new Source(site,values.compare);
    const alt=await suite(other), check=coverage(other,alt.theories);
    const altIdentity=sourceIdentity(other,check);
    assert.equal(altIdentity.meshDigest,source.meshDigest,'Changed raw geometry or door poses.');
    checkPackSource(s.read(packFile));checkPackSource(other.read(packFile));
    assert.deepEqual({...altIdentity.files,[packFile]:source.files[packFile]},source.files,
      'Different detailed inputs. Run a separate verification for this revision.');
    assert.equal(suiteHash(alt.theories),formalDigest,'The comparison generates different obligations.');
    assert.deepEqual(JSON.parse(JSON.stringify(alt.current)),JSON.parse(JSON.stringify(current)),'Different concrete replay');
    assert.deepEqual(JSON.parse(JSON.stringify(alt.theories.map(t=>t.facts))),JSON.parse(JSON.stringify(theories.map(t=>t.facts))),'Different source witnesses');
    const changed=check.groups.filter((group,i)=>group.digest!==cov.groups[i].digest).map(g=>({path:g.path,digest:g.digest}));
    assert.deepEqual(check.groups.map(g=>g.path),cov.groups.map(g=>g.path),'Changed file inventory');
    const alternateInputs={...Object.fromEntries(programFiles(other)),[packFile]:other.read(packFile)};
    if(altIdentity.files[packFile]!==source.files[packFile])changed.push({path:packFile,digest:altIdentity.files[packFile]});
    changes=Object.fromEntries(changed.map(g=>[g.path,alternateInputs[g.path]]));
    checkLexical(other.lexicalEvidence.tsv,altIdentity.lexical,check.groups,alternateInputs);
    secondary={...altIdentity,matchingObligations:formalDigest,changed};
    write('comparison-lexical.tsv',other.lexicalEvidence.tsv);
    write('comparison-indices.json',indexData(other.indexEvidence));
    write('comparison-receivers.json',receiverData(other.receiverEvidence));
    write('comparison-calls.json',callData(other.callEvidence));
    write('comparison-exits.json',exitData(other.exitEvidence));
    write('comparison-returns.json',resultData(other.resultEvidence));
    write('comparison-uses.json',useData(other.useEvidence));
    console.log('Matching checked formulas and implementation replay at '+other.ref);
  }
  write('source.html',sourceViewer(inputs,changes,source.ref,secondary?.ref??null));
  const sourceHash=hash(readFileSync(join(folder,'source.html')));
  const z=await createSolver();
  const checked=[];
  let mutations;
  try{
    for(const theory of theories) {
      const script=theory.script();
      const result=await z.check(theory);
      const candidate=!!comparison&&['entry-fixed','recovery'].includes(result.id);
      checked.push({...result,candidate,sha256:hash(script),facts:theory.facts});
      write('smt/'+theory.id+'.smt2',script);
      console.log('Z3',theory.id,result.results.length,'queries');
    }
    mutations=await regressions(s,z,write);
    const claimed=new Set(checked.flatMap(t=>t.results.filter(r=>r.status==='unsat').map(r=>t.id+' '+r.name)));
    for(const row of mutations)assert(claimed.has(row.theory+' '+row.property),'No original property for '+row.title);
    console.log('Defects caught by expected solver counterexamples',mutations.length);
  }finally{z.close();}
  const original=summary(checked.filter(t=>!t.candidate)),alternate=summary(checked.filter(t=>t.candidate));
  assert.equal(original.defect,current.exception.outcome==='counterexample'?13:12);
  assert.equal(original.boundary,78);
  assert.equal(alternate.defect+alternate.boundary,0);
  const report={format:1,source,secondary,formalDigest,code,versions:{node:process.version,typescript:ts.version,z3:z.version},
    original,alternate,current,comparison,navigation,mutations,theories:checked};
  write('results.json',report);
  write('coverage.json',{...cov,bindings:s.bindings});
  const resultsHash=hash(readFileSync(join(folder,'results.json')));
  const coverageHash=hash(readFileSync(join(folder,'coverage.json')));
  let independent=null;
  if(values.audit){
    const exe=values.python??process.env.ARCADIA_PYTHON??(process.platform==='win32'?'python':'python3');
    for(const name of ['check_pack','recheck','verify_cpc']){
      const flags=name==='verify_cpc'?['--record']:[];
      execFileSync(exe,[join(root,'tools',name+'.py'),folder,...flags],{stdio:'inherit',windowsHide:true});
    }
    const c=read('cvc5.json'), e=read('ethos.json');
    assert.equal(c.resultsSha256,resultsHash);
    assert.equal(c.archiveSha256,e.archiveSha256);
    assert.equal(c.derivations,e.refutations);
    assert.equal(c.derivations,original.property+alternate.property+1);
    assert.equal(c.mutations.length,mutations.length);
    assert(e.results.every(g=>g.verdict==='correct'));
    independent={cvc5:c.version,queries:c.checked,mutations:c.mutations.length,proofs:c.derivations,checker:e.checker,steps:c.steps,
      archiveSha256:e.archiveSha256,cvc5Sha256:hash(readFileSync(join(folder,'cvc5.json'))),
      ethosSha256:hash(readFileSync(join(folder,'ethos.json')))};
  }
  write('receivers.html',receiverView(s.receiverEvidence,cov,inputs,report,s.useEvidence));
  write('indices.html',indexView(s.indexEvidence,cov,inputs,report));
  write('returns.html',resultView(s.resultEvidence,cov,inputs,report,observations));
  write('uses.html',useView(s.useEvidence,cov,inputs,report,s.callEvidence,s.receiverEvidence));
  const useHash=hash(readFileSync(join(folder,'uses.html')));
  const returnHash=hash(readFileSync(join(folder,'returns.html')));
  const indexViewHash=hash(readFileSync(join(folder,'indices.html')));
  const receiverHash=hash(readFileSync(join(folder,'receivers.html')));
  const verification={resultsHash,coverageHash,sourceHash,returnHash,useHash,receiverHash,indexViewHash,formalDigest,independent};
  write('index.html',render(report,cov,verification));
  verification.indexHash=hash(readFileSync(join(folder,'index.html')));
  const findings=original.defect+original.boundary;
  status(findings?'counterexamples':'checked',verification);
  checkEvidence(folder,path=>path.startsWith('assets-src/')?s.model(path):s.asset(path));
  console.log('Evidence links, reference ledgers and digests verified.');
  console.log('Website',original.property,'checked claims,',original.witness,'witnesses,',original.branch,'control-path witnesses.');
  console.log('Known findings',original.defect,'operational counterexamples and',original.boundary,'helper boundary cases.');
  if(comparison)console.log('Separate candidate',alternate.property,'checked claims. No patch applied.');
  console.log('Report',join(folder,'index.html'));
  if(findings&&!values.baseline)process.exitCode=2;
}
try{await run();}catch(error){
  status('incomplete',{message:String(error.message).slice(0,3500)});
  write('index.html','<!doctype html><title>Incomplete verification</title><h1>Verification stopped</h1><p>Open verification.json to see the failed check. Earlier evidence in this folder is stale.</p>');
  console.error(String(error.stack).slice(0,4500));
  process.exitCode=1;
}
