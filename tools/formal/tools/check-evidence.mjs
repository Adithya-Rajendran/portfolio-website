// Dependency-free checks on report contents, source snapshots, reachability links and proof indexes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPackSource, packFile, roomPlan, packFixture } from '../lib/packed.mjs';
import { fromRecordedTable } from '../lib/packed-table.mjs';
import { inhabited } from '../lib/inhabited.mjs';
import { indexView } from '../lib/index-view.mjs';
import { validateIndices } from '../lib/index-certificate.mjs';
import { receiverView } from '../lib/receiver-view.mjs';
import { parseSnapshot } from '../lib/source-view.mjs';
import { checkLexical } from '../lib/lexical-certificate.mjs';
import { validateReceivers } from '../lib/receiver-certificate.mjs';
import { validateCalls } from '../lib/call-certificate.mjs';
import { validateTrace } from '../lib/trace-certificate.mjs';
import { capture,inspector } from '../lib/pin-certificate.mjs';
import { validatePages } from '../lib/page-certificate.mjs';
import { validateInstruments } from '../lib/instrument-certificate.mjs';
import { validateFigures } from '../lib/figure-oracle.mjs';
import { validateMeshes } from '../proofs/meshes.mjs';
import { useView } from '../lib/use-view.mjs';
import { validateUses } from '../lib/use-certificate.mjs';
import { resultView } from '../lib/result-view.mjs';
import { validateResults } from '../lib/result-certificate.mjs';
import { validateExits } from '../lib/exit-certificate.mjs';
import { defaultSite } from '../lib/layout.mjs';

const home=fileURLToPath(new URL('..',import.meta.url));
const digest=data=>createHash('sha256').update(data).digest('hex');
const sanePath=path=>typeof path==='string'&&/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(path);
const unique=values=>assert.equal(values.length,new Set(values).size,'Duplicated entry');
const positive=n=>assert(Number.isSafeInteger(n)&&n>0);
function inputHashes(inputs,identity,coverage,changed={}){
  for(const [name,text] of Object.entries(inputs)){
    assert(sanePath(name),'Unexpected source path');
    assert.equal(typeof text,'string');assert(!text.includes('\r\n'));
  }
  for(const [name,expected] of Object.entries(identity.files))assert.equal(digest(inputs[name]),expected,'Changed source '+name);
  const list=coverage.groups.map(group=>{
    const sha=digest(inputs[group.path]);
    assert.equal(sha,changed[group.path]??group.digest,'Source mismatch for '+group.path);
    return group.path+' '+sha;
  });
  assert.equal(digest(list.join('\n')),identity.inventorySha256);
  assert.equal(coverage.files,identity.production);assert.equal(coverage.total,identity.functions);
  const expected=new Set([...Object.keys(identity.files),...coverage.groups.map(g=>g.path)]);
  assert.deepEqual(new Set(Object.keys(inputs)),expected);
}

function parseTheory(t,script){
  assert.equal(digest(script),t.sha256,'Changed formula in '+t.id);
  const [header,...blocks]=script.split('\n; ');
  assert.equal(blocks.length,t.results.length);
  const goals=new Map();
  for(const [i,result] of t.results.entries()){
    const lines=blocks[i].split('\n');
    const {name,status,kind}=result;
    assert(!goals.has(name));assert.equal(lines[0],status+'  '+name);
    assert.equal(lines[1],'(push 1)');assert.match(lines[2],/^\(assert .+\)$/);
    assert.deepEqual(lines.slice(3,5),['(check-sat)','(pop 1)']);
    assert.deepEqual(lines.slice(5),i===blocks.length-1?['(exit)','']:[]);
    assert(['property','branch','witness','defect','boundary'].includes(kind));
    assert.equal(status,kind==='property'?'unsat':'sat');
    const predicate=lines[2].slice(8,-1);
    if(kind==='property')assert(predicate.startsWith('(not ')&&predicate.endsWith(')'));
    if(['defect','boundary'].includes(kind))assert(result.witness&&typeof result.witness==='object');
    goals.set(name,{...result,predicate,reference:digest(header+'\n'+lines[2]+'\n(check-sat)\n')});
  }
  const domain=goals.get('The input domain is inhabited');
  assert(domain?.predicate==='true'&&domain.status==='sat');
  assert([...goals.values()].some(g=>g.status==='unsat'));
  for(const goal of goals.values()){
    for(const test of goal.premises??[])assert.equal(goals.get(test)?.status,'sat','Missing premise witness for '+goal.name);
  }
  return goals;
}

function coverageRows(cov,inputs,proofs,candidate){
  let total=0,complete=0,accounted=0,ordinal=0,ledger=0;
  const counts=Object.fromEntries(Object.keys(cov.progress).map(key=>[key,0]));
  function links(fn){
    const goals=proofs.get(fn.id);
    assert(goals,'Missing supporting theory '+fn.id);
    if(!fn.ledger)return;
    assert.equal(fn.ledger.length,fn.statements);
    const tests=new Set([...goals.values()].filter(g=>g.status==='sat').map(g=>g.predicate));
    for(const branch of fn.branches){
      if(branch.both)assert(tests.has(branch.yes)&&tests.has(branch.no),'Missing branch witness');
    }
    for(const line of fn.ledger){
      const witness=goals.get(line.reachedBy);
      assert.equal(witness?.status,'sat','Missing statement witness for '+fn.name);
      assert.equal(witness.predicate,line.pc,'Incorrect path for '+fn.name);
      assert(line.line>=fn.line&&line.line<=fn.end);
    }
  }
  for(const group of cov.groups){
    assert.equal(group.moduleIndex,++ordinal);assert.equal(group.functions.length,group.count);
    const numbers=Object.fromEntries(Object.keys(counts).map(key=>[key,0]));
    if(group.whole){complete++;accounted+=group.count;}
    for(const f of group.functions){
      total++;assert.equal(++ordinal,f.owner);
      assert(Object.hasOwn(numbers,f.scope));
      if(group.whole)assert(!['none','sample','guard'].includes(f.scope));
      counts[f.scope]++;numbers[f.scope]++;
      const text=inputs[group.path].slice(f.start,f.stop);
      assert(text.length>0);
      if(f.scope==='none'){assert(!f.id);continue;}
      assert.equal(group.path,f.path);assert.equal(digest(text),f.digest,'Wrong function span for '+f.name);
      links(f);ledger+=f.ledger?.length??0;
    }
    assert.deepEqual(numbers,group.counts);
  }
  for(const fn of candidate?.coverage??[])links(fn);
  assert.equal(cov.required,complete);assert.equal(cov.requiredCount,accounted);assert.equal(total,cov.total);
  assert.deepEqual(counts,cov.progress);
  return ledger;
}

function numbers(theories){
  const claims=theories.flatMap(t=>t.results);
  const kinds=['property','witness','branch','defect','boundary'];
  return Object.fromEntries(kinds.map(k=>[k,claims.filter(g=>g.kind===k).length]));
}

function auditIndexes(read,independent,report,proofs,status){
  const json=(key,sha)=>{const data=read(key);assert.equal(digest(data),sha,'Changed '+key);return JSON.parse(data);};
  const c=json('cvc5.json',independent.cvc5Sha256),e=json('ethos.json',independent.ethosSha256);
  const archiveHash=digest(read('derivations.zip'));
  for(const key of [independent,c,e])assert.equal(key.archiveSha256,archiveHash,'Proof archive changed');
  assert.equal(c.resultsSha256,status.resultsHash);assert.equal(c.version,independent.cvc5);assert.equal(e.checker,independent.checker);
  assert.deepEqual(c.explicitTrustRules,[]);
  assert.equal(c.mutations.length,report.mutations.length);assert.equal(c.mutations.length,independent.mutations);
  for(const [i,m] of c.mutations.entries()){
    const negative=report.mutations[i];
    assert.equal(m.id,negative.id);assert.equal(m.sha256,negative.sha256);
    assert.deepEqual(m.results.map(g=>[g.status,g.name]),[['sat','The input domain is inhabited'],['sat',negative.property]]);
  }
  assert.equal(c.theories.length,report.theories.length);
  assert.equal(c.extra.id,'literal-segment');assert.equal(c.extra.results.length,1);assert.equal(c.extra.results[0].status,'unsat');
  const verdict=new Map(e.results.map(x=>[x.file,x]));
  assert.equal(verdict.size,e.results.length);assert.equal(verdict.size,e.refutations);
  let count=0,steps=0,queries=0;
  for(const [i,t] of [...c.theories,c.extra].entries()){
    const original=report.theories[i];
    if(original){
      assert.equal(t.id,original.id);assert.equal(t.sha256,original.sha256);assert.equal(t.results.length,original.results.length);
      queries+=t.results.length;
    }
    for(const [slot,g] of t.results.entries()){
      const claim=original?.results[slot];
      if(claim){assert.equal(g.name,claim.name);assert.equal(g.status,claim.status);}
      if(g.status==='sat'){assert(!g.file);continue;}
      assert.equal(g.status,'unsat');assert.deepEqual(g.explicitTrustRules,[]);
      const path=t.id+'/'+String(slot+1).padStart(3,'0')+'.cpc';
      assert.equal(g.file,path);positive(g.steps);
      const reply=verdict.get(path);assert.equal(reply?.verdict,'correct','Missing proof '+path);
      if(original)assert.equal(reply.referenceSha256,proofs.get(t.id).get(g.name).reference,'Different reference '+path);
      verdict.delete(path);steps+=g.steps;count++;
    }
  }
  assert.equal(verdict.size,0);
  assert.equal(count,c.derivations);assert.equal(count,independent.proofs);
  assert.equal(count,report.original.property+report.alternate.property+1);
  assert.equal(queries,c.checked);assert.equal(queries,independent.queries);
  assert.equal(steps,c.steps);assert.equal(steps,independent.steps);
  return count;
}

export function checkEvidence(folder,readModel=path=>readFileSync(join(home,'site',path))){
  const read=name=>{assert(sanePath(name));return readFileSync(join(folder,name));};
  const status=JSON.parse(read('verification.json'));
  assert.equal(status.tool,'arcadia-formal');assert(['counterexamples','checked'].includes(status.state),'Incomplete run');
  const bound=(name,key)=>{
    const raw=read(name);
    assert.equal(digest(raw),status[key],'Altered '+name);
    return raw.toString('utf8');
  };
  const r=JSON.parse(bound('results.json','resultsHash')),cov=JSON.parse(bound('coverage.json','coverageHash'));
  bound('index.html','indexHash');
  const {primary,changes,first,second}=parseSnapshot(bound('source.html','sourceHash'));
  assert.equal(first,r.source.ref);assert.equal(second,r.secondary?.ref??null);
  inputHashes(primary,r.source,cov);
  const packed=r.theories.find(row=>row.id==='texture-manifests');
  const replay=fromRecordedTable(packed.facts),plans=replay.facts.plans;
  inhabited([replay],[]);
  assert.equal(digest(replay.script()),packed.sha256,'Texture truth table and formal query disagree');
  assert.deepEqual(plans.map(p=>p.name),['lobby','projects','writing','about','experience','comms']);
  for(const p of plans){
    const {plan}=roomPlan({read:key=>primary[key]},p.name);
    const {files,index,indexDigest}=packFixture(plan);
    assert.deepEqual(p,{...plan,indexDigest,streams:files.length,spans:Object.keys(index).length});
  }
  assert.equal(cov.inventorySha256,r.source.inventorySha256);
  const mesh=read('meshes.json');
  assert.equal(digest(mesh),r.source.meshDigest,'Changed geometry certificate');
  const graph=r.theories.find(t=>t.id==='page-graph');
  const pages=JSON.parse(read('pages.json'));
  const generated=validatePages(pages,primary,key=>key.endsWith('.yaml')?Buffer.from(primary[key]):readModel(key),graph.sha256);
  assert.deepEqual(generated,graph.facts,'Generated route data differs from the page ledger');
  const margins=r.theories.find(t=>t.id==='pin-width');
  const width=inspector(capture(),pages,key=>primary[key],read('inspector.png'),margins.facts.simulation);
  inhabited([width],[]);
  assert.deepEqual(width.facts,margins.facts);
  assert.equal(digest(width.script()),margins.sha256,'Unexpected label margin proof');
  assert.equal(digest(readFileSync(join(home,'lib/inspector.png'))),margins.facts.screenshot);
  const calculator=validateFigures(read('figures.json.gz'));
  assert.deepEqual(calculator,r.theories.find(t=>t.id==='station-load').facts,'Calculator replay disagrees with the exact reference');
  const indicators=validateInstruments(read('instruments.json.gz'),read('figures.json.gz'));
  assert.deepEqual(indicators,r.theories.find(t=>t.id==='instrument-listeners').facts,'Display ledger mismatch');
  const geometry=validateMeshes(JSON.parse(mesh),readModel,r);
  const lexical=checkLexical(read('lexical.tsv').toString('utf8'),r.source.lexical,cov.groups,primary);
  const inputs=new Map(r.theories.filter(t=>t.id.startsWith('exits-')).map(t=>[t.id,t.sha256]));
  const checkBodies=(file,expected,snapshot,comparison=false)=>{
    const body=read(file);
    assert.equal(digest(body),expected.sha256,'Exit certificate digest mismatch');
    const checked=validateExits(JSON.parse(body),cov.groups,snapshot,inputs,comparison);
    assert.deepEqual(checked,expected);
    return checked;
  };
  const checkCalls=(file,expected,snapshot,comparison=false)=>{
    const data=read(file);
    assert.equal(digest(data),expected.sha256,'Call certificate digest mismatch');
    assert.deepEqual(validateCalls(JSON.parse(data),cov.groups,snapshot,r.theories.find(t=>t.id==='calls').sha256,comparison),expected);
  };
  const checkBases=(prefix,expected,snapshot)=>{
    const data=read(prefix+'receivers.json');
    assert.equal(digest(data),expected.sha256,'Receiver certificate digest mismatch');
    if(!prefix){
      const html=bound('receivers.html','receiverHash');
      assert.equal(digest(receiverView(JSON.parse(data),cov,snapshot,r,JSON.parse(read('uses.json')))),digest(html),'Receiver viewer disagrees with the ledger');
    }
    const actual=validateReceivers(JSON.parse(data),cov.groups,snapshot,read(prefix+'lexical.tsv').toString('utf8'),
      r.theories.find(t=>t.id==='receiver-guards').sha256,!!prefix);
    assert.deepEqual(actual,expected);
    const indices=JSON.parse(read(prefix+'indices.json'));
    assert.deepEqual(validateIndices(indices,cov.groups,snapshot,JSON.parse(data),
      r.theories.find(t=>t.id==='index-bounds').sha256,!!prefix),prefix?r.secondary.indices:r.source.indices);
    if(!prefix)assert.equal(digest(indexView(indices,cov,snapshot,r)),digest(bound('indices.html','indexViewHash')),
      'Index viewer differs from the source evidence');
  };
  const observations=JSON.parse(read('observations.json'));
  assert.deepEqual(validateTrace(observations,JSON.parse(read('returns.json'))),r.source.observed,'Invalid execution trace');
  const checkValues=(prefix,expected,snapshot)=>{
    const data=read(prefix+'returns.json');
    assert.equal(digest(data),expected.sha256,'Result certificate digest mismatch');
    const values=JSON.parse(data);
    if(!prefix)assert.equal(digest(resultView(values,cov,snapshot,r,observations)),digest(bound('returns.html','returnHash')),
      'Return viewer differs from the source evidence');
    const hashes=new Map(r.theories.filter(t=>t.id.startsWith('results-')).map(t=>[t.id,t.sha256]));
    const actual=validateResults(values,cov.groups,snapshot,JSON.parse(read(prefix+'exits.json')),
      JSON.parse(read(prefix+'calls.json')),read(prefix+'lexical.tsv').toString('utf8'),hashes);
    assert.deepEqual(actual,expected);
  };
  const checkUses=(prefix,expected,snapshot)=>{
    const data=read(prefix+'uses.json');
    assert.equal(digest(data),expected.sha256,'Result-use certificate digest mismatch');
    const uses=JSON.parse(data),calls=JSON.parse(read(prefix+'calls.json')),bases=JSON.parse(read(prefix+'receivers.json'));
    const actual=validateUses(uses,cov.groups,snapshot,JSON.parse(read(prefix+'returns.json')),
      JSON.parse(read(prefix+'exits.json')),calls,bases,read(prefix+'lexical.tsv').toString('utf8'),
      r.theories.find(t=>t.id==='result-use').sha256);
    assert.deepEqual(actual,expected);
    if(!prefix)assert.equal(digest(useView(uses,cov,snapshot,r,calls,bases)),digest(bound('uses.html','useHash')),
      'Result-use viewer differs from the source evidence');
  };
  checkBases('',r.source.receivers,primary);
  checkCalls('calls.json',r.source.calls,primary);
  const bodies=checkBodies('exits.json',r.source.exits,primary);
  checkValues('',r.source.returns,primary);
  checkUses('',r.source.uses,primary);
  if(r.secondary){
    assert.equal(r.secondary.meshDigest,r.source.meshDigest);
    const delta=Object.fromEntries(r.secondary.changed.map(row=>[row.path,row.digest]));
    assert.deepEqual(Object.keys(delta),Object.keys(changes));
    const alternate={...primary,...changes};
    inputHashes(alternate,r.secondary,cov,delta);
    checkPackSource(alternate[packFile]);
    assert.deepEqual({...r.secondary.files,[packFile]:r.source.files[packFile]},r.source.files);
    checkLexical(read('comparison-lexical.tsv').toString('utf8'),r.secondary.lexical,cov.groups,alternate,false);
    checkBases('comparison-',r.secondary.receivers,alternate);
    checkCalls('comparison-calls.json',r.secondary.calls,alternate,true);
    checkBodies('comparison-exits.json',r.secondary.exits,alternate,true);
    checkValues('comparison-',r.secondary.returns,alternate);
    checkUses('comparison-',r.secondary.uses,alternate);
    assert.equal(r.secondary.matchingObligations,r.formalDigest);
  }else assert.deepEqual(changes,{});
  for(const [name,sha] of Object.entries(r.code)){
    assert(sanePath(name));
    assert.equal(digest(readFileSync(join(home,name),'utf8').replace(/\r\n/g,'\n')),sha,'Changed verifier '+name);
  }
  for(const name of ['prove.mjs','lib/suite.mjs','lib/logic.mjs','tools/verify_cpc.py','tools/recheck.py'])assert(r.code[name]);
  const proofs=new Map();
  unique(r.theories.map(t=>t.id));
  for(const t of r.theories){
    assert.match(t.id,/^[a-z0-9-]+$/);
    proofs.set(t.id,parseTheory(t,read('smt/'+t.id+'.smt2').toString('utf8')));
  }
  const formalDigest=digest(r.theories.map(t=>t.id+' '+t.sha256).join('\n'));
  assert.equal(formalDigest,r.formalDigest);assert.equal(formalDigest,status.formalDigest);
  const ledger=coverageRows(cov,primary,proofs,r.comparison);
  assert.deepEqual(numbers(r.theories.filter(t=>!t.candidate)),r.original);
  assert.deepEqual(numbers(r.theories.filter(t=>t.candidate)),r.alternate);
  assert.equal(status.state,r.original.defect+r.original.boundary?'counterexamples':'checked');
  unique(r.mutations.map(m=>m.title));
  for(const [idx,m] of r.mutations.entries()){
    assert.equal(proofs.get(m.theory)?.get(m.property)?.status,'unsat');assert.equal(m.status,'sat');
    assert.equal(primary[m.path].split(m.before).length,2);assert.notEqual(m.before,m.after);
    assert.equal(m.id,'mutation-'+String(idx+1).padStart(3,'0'));
    const checked=read('smt/'+m.id+'.smt2').toString('utf8');
    assert.equal(digest(checked),m.sha256);
    assert.deepEqual(checked.split('\n; ').slice(1).map(chunk=>chunk.split('\n')[0]),['sat  The input domain is inhabited','sat  '+m.property]);
  }
  const derivations=status.independent?auditIndexes(read,status.independent,r,proofs,status):0;
  return {state:status.state,website:r.original.property,alternative:r.alternate.property,derivations,
    ...geometry,generatedPages:generated.pages,calculatorSettings:calculator.settings,functions:cov.total,references:lexical.references,resolvedCalls:r.source.calls.resolved,protectedReceivers:r.source.receivers.checked,indexed:r.source.indices.sites,statements:ledger,exitStatements:bodies.statements,mutations:r.mutations.length};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const site=resolve(process.argv[3]??defaultSite);
  console.log('Evidence integrity checked',checkEvidence(resolve(process.argv[2]??join(home,'out','review')),path=>readFileSync(join(site,path))));
}
