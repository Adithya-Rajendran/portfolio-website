// Verifier rejection tests, concrete source witnesses and recovery patch identity.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { inflateRawSync, deflateRawSync } from 'node:zlib';
import { validatePages } from '../lib/page-certificate.mjs';
import { validateTrace } from '../lib/trace-certificate.mjs';
import { validateFigures, exactFloat, decimalText } from '../lib/figure-oracle.mjs';
import { gzipSync,gunzipSync } from 'node:zlib';
import { checkPackSource } from '../lib/packed.mjs';
import { fromRecordedTable } from '../lib/packed-table.mjs';
import { inspectMesh } from '../lib/mesh-certificate.mjs';
import { lineCertificate } from '../lib/sightlines.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Source, parse, fn, fragment, local, hash } from '../lib/source.mjs';
import { createSolver, Theory, not, eq, implies, and } from '../lib/logic.mjs';
import { inhabited, premises } from '../lib/inhabited.mjs';
import { Flow, outcome } from '../lib/control.mjs';
import { lower } from '../lib/translate.mjs';
import { proposed } from '../lib/candidate.mjs';
import { suite } from '../lib/suite.mjs';
import { mutated } from '../lib/regressions.mjs';
import { coverage, complete, programFiles } from '../lib/coverage.mjs';
import { isolation, lexicalProgram } from '../proofs/isolation.mjs';
import { checkLexical } from '../lib/lexical-certificate.mjs';
import { callbackContracts } from '../lib/activation.mjs';
import { outcomes } from '../lib/exit-sets.mjs';
import { exitClaims } from '../proofs/exits.mjs';
import { validateIndices } from '../lib/index-certificate.mjs';
import { boundTheory, validRule, captureCount } from '../lib/index-model.mjs';
import { validateReceivers } from '../lib/receiver-certificate.mjs';
import { reachable, safeRule, receiverTheory } from '../lib/receiver-model.mjs';
import { transfer, pattern, NIL, TRUTH } from '../lib/result-tags.mjs';
import { validateUses } from '../lib/use-certificate.mjs';
import { resultInventory } from '../lib/result-expressions.mjs';
import { mutatedResult } from '../lib/result-catalog.mjs';
import { validateResults, inferMask } from '../lib/result-certificate.mjs';
import { validateExits } from '../lib/exit-certificate.mjs';
import { handoff, stationFile, bootFile } from '../proofs/handoff.mjs';
import { historyFile } from '../proofs/history.mjs';
import { uploadFile } from '../proofs/uploads.mjs';
import { defaultSite } from '../lib/layout.mjs';

const site=process.env.ARCADIA_SITE??defaultSite;
const source=new Source(site,process.env.ARCADIA_REF);
const solver=await createSolver();
after(()=>solver.close());

test('a forwarded URL and a nullable comparison violate their finite result contracts',()=>{
  const bad=source.fork({
    'src/app/agent/policy.ts':source.read('src/app/agent/policy.ts').replace('leaves(a, base)','target(a, base)'),
    'src/app/components/Trials.tsx':source.read('src/app/components/Trials.tsx').replace('versusFastest(row())','row() ? versusFastest(row()) : null'),
  });
  const groups=resultInventory(bad);
  for(const id of [20,391]){
    const entry=groups.flatMap(g=>g.entries).find(e=>e.owner===id);
    const [term,bound]=mutatedResult(groups,entry,0,1);
    assert(inferMask(term)&~bound,'No disallowed result found for f'+id);
  }
});

test('return tags include native arithmetic and logical results for every pair of value classes',()=>{
  const groups=[[undefined],[null],[false],[true],[0,-0,NaN],[1,-2,Infinity,Number.MIN_VALUE],[''],['0','hi'],
    [0n],[1n,-2n],[Symbol()], [{},[],{valueOf:()=>2n},new Date(0)], [()=>0,Number]];
  const classify=x=>x===undefined?0:x===null?1:typeof x==='boolean'?(x?3:2):typeof x==='number'?(x?5:4):
    typeof x==='string'?(x?7:6):typeof x==='bigint'?(x?9:8):typeof x==='symbol'?10:typeof x==='function'?12:11;
  const operations=[
    ['&&',(x,y)=>x&&y],['||',(x,y)=>x||y],['??',(x,y)=>x??y],['+',(x,y)=>x+y],['math',(x,y)=>x-y],
    ['math',(x,y)=>x/y],['math',(x,y)=>x*y],['math',(x,y)=>x|y],['math',(x,y)=>x<<y],
  ];
  let normal=0,abrupt=0;
  for(const [i,left] of groups.entries())for(const [j,right] of groups.entries())for(const [op,action] of operations){
    const term=[op,1<<i,1<<j],mask=transfer(term);
    assert.equal(inferMask(term),mask);
    for(const x of left)for(const y of right){
      assert.equal(classify(x),i);assert.equal(classify(y),j);
      let result;
      try{result=action(x,y);}catch(e){assert(e instanceof TypeError||e instanceof RangeError);abrupt++;continue;}
      assert(mask&(1<<classify(result)),'Normal result missing for '+[i,op,j].join(' '));normal++;
    }
  }
  assert(normal>3000&&abrupt>100);
  for(let i=1;i<=8191;i++){
    const expr=['where',i,[[TRUTH,['has','x',NIL]]]];
    assert.equal(transfer(expr),i&NIL);
    assert.equal(inferMask(expr),i&NIL);
  }
  assert.throws(()=>pattern(['where',NIL,[[TRUTH,'x']]],0,new Map()),/Uninhabited/);
  assert.throws(()=>transfer(['missing',1]),/Unknown result rule/);
});

test('bounds distinguish aligned loops, actual length tests and unresolved minimum lengths',async()=>{
  assert.equal(captureCount(String.raw`/[(](?:x)(?<size>.+?)(?=a)(?<!\()(\))/u`),2);
  assert.equal(captureCount('/(x)/v'),null);
  const proved=[
    ['guard',false,['||','?',['!', ['distinct',0]]],'fixed',0,0],
    ['guard',true,['&&',['>',2],'?'],'tail',3],['block',0,4,1,3,4],
    ['fixed',1,0,0],['probe',0],['suffix',3],
  ];
  assert(proved.every(validRule));
  const t=boundTheory(proved);inhabited([t],[]);
  await solver.check(t);
  assert.equal(t.goals.filter(g=>g.name.endsWith('can miss')).length,2);
  for(const bad of [
    ['guard',true,['||',['>',2],'?'],'fixed',2,2],
    ['guard',false,['&&','?',['distinct',1]],'tail',1],
    ['fixed',1,0,1],['loop',0,2,1,1],['block',0,4,1,4,4],
  ]){
    assert(!validRule(bad));
    await assert.rejects(solver.check(boundTheory([bad])),e=>e.status==='sat'&&e.expected==='unsat');
  }
  assert(!validRule(['guard',true,['<',0],'fixed',0,0]));
});

test('a null optional base skips argument evaluation. Grouping breaks the chain and must leave an open obligation',async()=>{
  let calls=0;
  const arg=()=>{calls++;return 1;};
  for(const v of [undefined,null]){
    assert.equal(v?.method(arg()).label,undefined);
    assert.throws(()=>{const grouped=v?.method(arg());return grouped.label;},TypeError);
  }
  assert.equal(calls,0);
  assert(safeRule([1,'x',[]]));
  assert(safeRule([0,'x',[['true',['optional','x']]]]));
  assert(!safeRule([0,['end',['optional','x']],[]]));
  assert(!safeRule([2,['optional','x'],[]]));
  assert(!safeRule([0,'x',[['true','x'],['false','x']]]));
  assert.deepEqual(reachable([0,'x',[['false',['test','x','1100']]]]),[[2,2],[3,3]]);
  const bad=receiverTheory([[0,'x',[['false','x']]]]);
  await assert.rejects(solver.check(bad),{nameOfGoal:'Receiver pattern 0 has a present base whenever the operation executes',status:'sat'});
});

test('a touching or intersecting triangle cannot certify a clear segment',()=>{
  const tri=[{position:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]}];
  for(const height of [-1,0,1/128])assert.throws(()=>{
    lineCertificate([[0.25,0.25,1],[0.25,0.25,height]],tri);
  },/No verified separating plane/);
  assert.equal(lineCertificate([[0.25,0.25,1],[0.25,0.25,1/128+Number.EPSILON]],tri).triangles,1);
});

test('a contradiction fails the inhabited-domain check',async()=>{
  const t=new Theory('empty','Invalid preconditions');
  const x=t.bool('x');
  t.assume(x,not(x));
  t.prove('vacuous',x);
  await assert.rejects(solver.check(t),{nameOfGoal:'The input domain is inhabited',status:'unsat',expected:'sat'});
});

test('a false theorem must yield a countermodel for the exact claim',async()=>{
  const t=new Theory('false','False claim');
  const n=t.int('n');
  t.prove('always zero',eq(n,0));
  await assert.rejects(solver.check(t),{nameOfGoal:'always zero',status:'sat',expected:'unsat'});
});

test('an impossible local premise fails even when the input domain is inhabited',async()=>{
  const t=new Theory('local','Unreachable branch');
  const gate=t.bool('gate');
  t.prove('local implication',implies(gate,implies(not(gate),'false')));
  inhabited([t],[]);
  await assert.rejects(solver.check(t),{nameOfGoal:'Premise 2 for local implication',status:'unsat',expected:'sat'});
  const quoted='(= stringSymbol "some (quoted) ""text""")';
  assert.deepEqual(premises(and(implies(quoted,'true'),implies('a',implies('b','c')))),[quoted,'a','(and a b)']);
});

test('an unexecuted statement produces an unsatisfied path witness',async()=>{
  const t=new Theory('unreachable','Unreachable side effect');
  const x=t.bool('x');
  t.prove('preservation',eq(x,x));
  inhabited([t],[{id:t.id,name:'hidden',ledger:[{line:2,pc:and(x,not(x))}]}]);
  await assert.rejects(solver.check(t),e=>e.status==='unsat'&&e.nameOfGoal.startsWith('hidden L2'));
});

test('empty theories, unsupported code and invalid SMT are rejected',async()=>{
  const t=new Theory('no-proof','Only examples');
  await assert.rejects(solver.check(t),/Empty proof/);
  t.prove('free symbol','undefinedSymbol');
  await assert.rejects(solver.check(t),/undefinedSymbol|unknown constant/);
  const tree=parse('example.ts','const x = f(a++);');
  assert.throws(()=>lower(local(tree,'x').initializer,{}),/Unmodelled/);
  assert.throws(()=>parse('bad.ts','function broken('),/Invalid TypeScript/);
});

test('a missing statement in a custom loop handler cannot be silently skipped',()=>{
  const tree=parse('example.ts','function run() { while (pending) { work(); } }');
  const f=new Flow(new Theory('loop','Partial traversal'),new Source(site),fn(tree,'run'),'run');
  f.action=(_node,pc)=>outcome(pc);
  assert.throws(()=>f.run(),/Unprocessed statements/);
});

test('a new external side effect requires review',()=>{
  const changed=mutated(source,stationFile,'known.add(id); room.scene.userData.warm','known.add(id); unexpectedEffect(); room.scene.userData.warm');
  assert.throws(()=>handoff(changed),/changed outside/);
});

test('whole-source frame analysis rejects a writer added inside the wrong function',async()=>{
  const changed=mutated(source,bootFile,'if (started) reconcile();','inflight = null; if (started) reconcile();');
  assert.equal(programFiles(changed).find(([path])=>path===bootFile)[1],changed.read(bootFile));
  const t=isolation(changed);
  await assert.rejects(solver.check(t),e=>e.status==='sat'&&e.nameOfGoal.includes('inflight'));
});

test('an emitter cannot call its subscriber while the handle is uninitialized',()=>{
  const changed=mutated(source,'src/engine/readable.ts','fns.add(fn);','fns.add(fn); fn(undefined!);');
  assert.throws(()=>callbackContracts(lexicalProgram(changed).files),e=>e.code==='ERR_ASSERTION'&&e.actual.includes('fn(undefined!)'));
});

test('a construction-time presentation breaks the registration contract',()=>{
  const changed=mutated(source,'src/engine/frame-pacing.ts','let offscreen = false;','let offscreen = false; if (present) present();');
  assert.throws(()=>callbackContracts(lexicalProgram(changed).files),/present/);
});

test('a finally return fails even if the outer result still satisfies the return convention',async()=>{
  const path='src/engine/room/textures.ts';
  const sourceText='this.policy.end(bytes, performance.now(), origin);';
  const changed=mutated(source,path,sourceText,'return '+sourceText);
  const [theory]=exitClaims(changed,path);
  const entry=changed.exitEvidence[0].entries.find(e=>e.name==='fetchUrl');
  const result=outcomes(entry.tree);
  assert.equal(result.category,'V');
  assert.equal(result.issues.length,1);
  await assert.rejects(solver.check(theory),e=>e.status==='sat'&&e.nameOfGoal===entry.goal);
});

test('switch fallthrough, a consumed break and a rethrow have distinct exits',()=>{
  const op=(op,...parts)=>({op,parts});
  const cases=op('switch',op('case',op('evaluate')),op('default',op('value')));
  assert.equal(outcomes(cases).labels,'rv');
  const loop=op('forever',op('if',op('continue'),op('break')));
  assert.equal(outcomes(loop).labels,'nr');
  const rethrow=op('catch-finally',op('throw'),op('throw'),op('evaluate'));
  assert.equal(outcomes(rethrow).labels,'r');
  assert.deepEqual(outcomes(rethrow).issues,[]);
  assert.throws(()=>outcomes(op('unsupported')),/Unknown exit node/);
});

test('every declared module is complete and readers, cancellation and recovery replay in the actual source',async()=>{
  const s=new Source(site,source.ref);
  const {theories,current,comparison}=await suite(s);
  const inventory=coverage(s,theories);
  assert.equal(s.callStats.sites,s.callStats.resolved+s.callStats.open+s.callStats.imports);
  assert(s.callStats.resolved>13000&&s.callStats.cross>2000);
  assert.equal(s.callStats.tableSpreads,4);
  assert.equal(s.callStats.open,139);
  const ledger=s.callEvidence.groups.find(g=>g.sites.length>1).sites;
  const omittedCall=ledger.pop();
  assert.throws(()=>coverage(s,theories),/Missing or duplicated call sites/);
  ledger.push(omittedCall);
  assert.equal(inventory.required,complete.length);
  const figures=theories.find(t=>t.id==='station-load').facts;
  assert.equal(figures.settings,48924);assert.equal(figures.pass,10610);assert.equal(figures.curvePoints,61);
  assert.equal(figures.roundToZero,4);
  const inaccurate=JSON.parse(gunzipSync(s.figureEvidence));
  inaccurate.loads[0][1]+=.0000001;
  assert.throws(()=>validateFigures(gzipSync(JSON.stringify(inaccurate))),/outside rational interval/);
  const pageFacts=theories.find(t=>t.id==='page-graph').facts;
  assert.equal(pageFacts.direct,208);assert.equal(pageFacts.twoSteps,254);assert.equal(pageFacts.links,528);
  const missing=structuredClone(s.pageEvidence);
  missing.html['/station/'].secondIds=missing.html['/station/'].secondIds.filter(id=>id!=='ar-103');
  assert.throws(()=>validatePages(missing,{...Object.fromEntries(s.files),...Object.fromEntries(s.programFiles)},key=>s.asset(key)),/fallback anchor|deep-equal/);
  const sample={render:s.renderedPages.build.trace,replay:[]};
  assert(validateTrace(sample,s.resultEvidence).functions>=510);
  const wrongTrace=structuredClone(sample);
  const body=wrongTrace.render.find(r=>r.path==='src/station/figures.ts'&&r.ordinal===0);
  body.slots[0].tags|=1;
  assert.throws(()=>validateTrace(wrongTrace,s.resultEvidence),/Observed return outside class/);
  const frame=theories.find(t=>t.id==='isolation').facts;
  assert.equal(frame.bodies,inventory.total);
  assert.equal(frame.files,inventory.files);
  const manifest=theories.find(t=>t.id==='texture-manifests');
  const record=structuredClone(manifest.facts);
  const restored=fromRecordedTable(record);
  inhabited([restored],[]);
  assert.equal(restored.script(),manifest.script());
  assert.equal(record.plans.length,6);
  assert.equal(record.totals.jobs,418);assert.equal(record.totals.rows,2508);
  assert.equal(record.totals.decodes,5216);assert.equal(record.totals.spans,1325);
  record.counts[0]++;
  assert.throws(()=>fromRecordedTable(record));
  assert.throws(()=>checkPackSource(s.read('tools/pack.py').replace("name + '.mid'","name + '.head'")),/Review packer/);
  assert.deepEqual(theories.find(t=>t.id==='texture-split').facts.late,{queued:1,bytes:8,disposed:true,decodedReleases:1});
  assert.equal(theories.find(t=>t.id==='texture-focus-ranks').facts.checks,6000);
  assert.equal(theories.find(t=>t.id==='phase-hold').facts.twoLayerFixture.release,64);
  const feedback=theories.find(t=>t.id==='quality-floor').facts;
  assert.deepEqual([feedback.trace.writes,feedback.trace.stableWrites,feedback.trace.controlWrites],[18,15,0]);
  assert.equal(theories.find(t=>t.id==='door-poses').facts.geometry.focused,63);
  assert.equal(theories.find(t=>t.id==='camera').facts.rays,3750);
  assert.equal(s.meshEvidence.rooms.length,6);
  assert.equal(s.meshEvidence.tests,1802311);
  assert.equal(s.meshEvidence.triangles,1454758);
  const model=s.meshEvidence.rooms[0];
  const bytes=Buffer.from(s.model(model.path)),doors=theories.find(t=>t.id==='door-poses').facts.doors;
  const altered=structuredClone(model);
  const codes=inflateRawSync(Buffer.from(altered.lines[0].codes,'base64'));
  codes[0]=255;
  altered.lines[0].codes=deflateRawSync(codes).toString('base64');
  assert.throws(()=>inspectMesh(model.id,bytes,doors,altered),/separating plane|separator/i);
  const index=model.accessors[model.primitives[0].indices];
  const address=28+model.header+index.start;
  const copy=Buffer.from(bytes);
  copy.fill(255,address,address+index.size);
  assert.throws(()=>inspectMesh(model.id,copy,doors,model),/vertex attributes|deep-equal/);
  const pos=model.accessors[model.primitives[0].attributes.POSITION];
  bytes.writeFloatLE(NaN,28+model.header+pos.start);
  assert.throws(()=>inspectMesh(model.id,bytes,doors,model),/Nonfinite glTF/);
  const exits=s.exitStats;
  assert.equal(exits.functions,inventory.total);
  assert.equal(exits.functions,exits.values+exits.empty+exits.mixed+exits.abrupt);
  assert.equal(exits.generators,1);
  assert.equal(exits.closed,7);
  assert.deepEqual(Array.from(current.replay.effects,v=>Array.from(v)),[
    ['start','projects',1],['dispose','projects',1],['start','projects',2],['publish','projects',2],['land','projects',2],
  ]);
  assert.equal(current.exception.outcome,'counterexample');
  assert.equal(current.exception.held,'projects');
  assert.equal(current.exception.busy,true);
  assert.equal(current.exception.trace.filter(([k])=>k==='land').length,2);
  assert.equal(comparison.exception.outcome,'recovered');
  assert.equal(comparison.exception.published,'comms');
  assert.equal(comparison.exception.busy,false);
  assert.equal(comparison.exception.activeError.at(-1)[0],'fail');
  assert.equal(theories.find(t=>t.id==='same').facts.notifications,0);
  assert.equal(theories.find(t=>t.id==='fractional').facts.reported,487);
  const stale=theories.find(t=>t.id==='assembly').facts;
  assert.deepEqual(stale.updates.slice(-2),[['failed',0.23],['loading',0.83]]);
  assert.equal(stale.disposedScene,0);
  const entry=theories.find(t=>t.id==='entry').facts;
  assert.equal(entry.executions,18816);
  assert.equal(entry.fields.length,14);
  assert.deepEqual(theories.find(t=>t.id==='book-slots').facts.zeroSlot,{property:'-1',stored:'test',length:0});
  assert(theories.find(t=>t.id==='reflection').facts.maxGridError<=2e-15);
  const {tsv,facts}=s.lexicalEvidence;
  const inputs=Object.fromEntries(programFiles(s));
  assert([35334,35325].includes(s.receiverStats.sites));
  assert.equal(s.receiverStats.labels.branch,726);
  assert.equal(s.receiverStats.labels.optional,875);
  assert.equal(s.receiverStats.labels.nullable,208);
  assert.equal(s.receiverStats.owners,1838);
  assert(s.receiverStats.checked>9000);
  assert.equal(s.indexStats.sites,1208);
  assert.equal(s.indexStats.derived,153);assert.equal(s.indexStats.contract,383);
  assert.equal(s.indexStats.minimum,196);
  assert.equal(theories.find(t=>t.id==='texture-array-put').facts.levels,714);
  assert.equal(theories.find(t=>t.id==='texture-rows').facts.bands,1530);
  const refinements=theories.find(t=>t.id==='texture-refine').facts;
  assert.deepEqual([refinements.commits,refinements.worker,refinements.closed,refinements.failures],[15,28,32,71]);
  const flight=theories.find(t=>t.id==='flight-camera').facts;
  assert.equal(flight.projections,17292);
  assert(flight.minDepth>65&&flight.maxError<2e-6);
  const bounds=hash(theories.find(t=>t.id==='index-bounds').script());
  const wrongPosition=structuredClone(s.indexEvidence);
  wrongPosition.groups.flatMap(g=>g.sites).find(r=>r.basis==='loop').key[1]++;
  assert.throws(()=>validateIndices(wrongPosition,inventory.groups,inputs,s.receiverEvidence,bounds));
  const lostBounds=structuredClone(s.indexEvidence);
  lostBounds.groups.find(g=>g.sites.length).sites.pop();
  assert.throws(()=>validateIndices(lostBounds,inventory.groups,inputs,s.receiverEvidence,bounds,true),/Missing indexed receiver/);
  const damagedReceiver=structuredClone(s.receiverEvidence);
  const g=damagedReceiver.groups.find(g=>g.sites.some(r=>r.basis==='branch'));
  g.sites.find(r=>r.basis==='branch').binding++;
  const formula=hash(theories.find(t=>t.id==='receiver-guards').script());
  assert.throws(()=>validateReceivers(damagedReceiver,inventory.groups,inputs,tsv,formula));
  const unsafe={...s.receiverEvidence,rules:s.receiverEvidence.rules.map(r=>r[0]===1?[0,'x',[]]:r)};
  assert.throws(()=>validateReceivers(unsafe,inventory.groups,inputs,tsv,formula),/Unordered|execute on null/);
  assert.equal(theories.find(t=>t.id==='program-evict').facts.transitions,2432);
  assert.equal(theories.find(t=>t.id==='glb-skeleton').facts.rejections,16);
  const rendering=id=>theories.find(t=>t.id===id).facts;
  assert.equal(rendering('mip-subset').valid,2496);
  assert.equal(rendering('mip-subset').payloads,11648);
  assert.equal(rendering('room-frame').operations,2816);
  assert.equal(rendering('room-prepass').attempts,8);
  assert.equal(rendering('sun-cache').calls,24576);
  assert.equal(rendering('cube-atlas').pairs,70275);
  assert.equal(rendering('reflection-features').samples,1020);
  assert.equal(rendering('reflection-probe').unclaimed,4);
  assert.equal(rendering('reflection-chart').dirty,16);
  const mirror=rendering('mirror-state');
  assert.equal(mirror.rooms.reduce((n,r)=>n+r.floors,0),11);
  assert.equal(mirror.checks,4590);assert.equal(mirror.failed,768);
  assert.equal(mirror.views,432);assert.equal(mirror.partial,14);
  const damaged=structuredClone(s.exitEvidence);
  damaged[0].entries[0].tree={...damaged[0].entries[0].tree,op:'bare',parts:[]};
  const hashes=new Map(theories.map(t=>[t.id,hash(t.script())]));
  const uses=s.useStats;
  assert([4912,4913].includes(uses.sites));
  assert.equal(uses.forwarded,95);assert.equal(uses.ignored+uses.forwarded,uses.empty);
  assert.equal(uses.additional,1038);assert.equal(uses.receivers.existing,143);
  assert.deepEqual(uses.variables,{linked:663,contract:80,element:94,existing:94,open:125});
  assert.equal(theories.find(t=>t.id==='links').facts.trials,8064);
  const verifyUse=record=>validateUses(record,inventory.groups,inputs,s.resultEvidence,s.exitEvidence,s.callEvidence,s.receiverEvidence,tsv,hashes.get('result-use'));
  const missingCall=structuredClone(s.useEvidence);
  missingCall.groups.find(g=>g.sites.length).sites.shift();
  assert.throws(()=>verifyUse(missingCall),/Missing or duplicated linked result/);
  const rebound=structuredClone(s.useEvidence);
  const ref=rebound.groups.flatMap(g=>g.sites).find(r=>r.references);
  ref.references[0].ref++;
  assert.throws(()=>verifyUse(rebound));
  const promoted=structuredClone(s.useEvidence);
  promoted.groups.flatMap(g=>g.sites).find(r=>r.grade==='open').grade='linked';
  assert.throws(()=>verifyUse(promoted));
  const results=s.resultStats;
  assert.equal(results.expressions,2748);
  assert.equal(results.functions,inventory.total);assert.equal(results.explicit,2286);
  assert.equal(results.patterns,522);assert.equal(results.callSites,515);
  assert.equal(results.lexical,322);assert.equal(results.conditions,35);
  assert.equal(results.local.bounded,1016);assert.equal(results.linked.bounded,1246);
  assert.equal(results.conditional.bounded,1913);
  assert.equal(results.local.nonNull,894);assert.equal(results.linked.nonNull,1020);
  const verifyResults=ev=>validateResults(ev,inventory.groups,inputs,s.exitEvidence,s.callEvidence,tsv,hashes);
  const lostReturn=structuredClone(s.resultEvidence);
  lostReturn.groups[0].entries[0].returns.pop();
  assert.throws(()=>verifyResults(lostReturn),/Result profile mismatch/);
  const changed=structuredClone(s.resultEvidence);
  const declared=changed.groups.flatMap(g=>g.entries).flatMap(e=>e.returns).find(r=>r.value[0]==='call');
  declared.value[1]++;
  assert.throws(()=>verifyResults(changed),/strictly equal/);
  const dropped=structuredClone(s.resultEvidence);
  const symbolic=dropped.groups.flatMap(g=>g.entries).flatMap(e=>e.returns).find(r=>r.rules[0]>=0&&r.rules[0]!=null);
  symbolic.rules[0]=-1;
  assert.throws(()=>verifyResults(dropped));
  assert.throws(()=>validateExits(damaged,inventory.groups,inputs,hashes),/Exit formula differs|Wrong statement/);
  assert.equal(facts.open,0);
  const verify=ledger=>checkLexical(ledger,{...facts,sha256:hash(ledger)},inventory.groups,inputs);
  assert.equal(verify(tsv).references,facts.references);
  const lines=tsv.split('\n');
  const direct=lines.findIndex(line=>line.includes('\tdirect\t'));
  assert(direct>0);
  const fields=lines[direct].split('\t');
  fields[7]=fields[6];
  assert.throws(()=>verify(lines.with(direct,fields.join('\t')).join('\n')),/Invalid initialization order/);
  const disconnected=lines.filter(line=>!line.includes('\texposure\t')).join('\n');
  assert.throws(()=>verify(disconnected),/Missing callback dependencies/);
  const removed=s.coverage.findIndex(row=>row.path===historyFile&&row.name==='saveReading');
  assert(removed>=0);
  s.coverage.splice(removed,1);
  assert.throws(()=>coverage(s,theories),/Incomplete module/);
});

test('the exact optional patch applies to an isolated copy and agrees with the modeled text',()=>{
  const temp=mkdtempSync(join(tmpdir(),'arcadia-check-'));
  const engine=join(temp,'src','engine'),file=join(temp,stationFile);
  const patch=fileURLToPath(new URL('../candidate/release-on-warm-error.patch',import.meta.url));
  const original=source.read(stationFile);
  const options={cwd:temp,windowsHide:true,env:{...process.env,GIT_CEILING_DIRECTORIES:tmpdir()}};
  try{
    mkdirSync(engine,{recursive:true});
    writeFileSync(file,original);
    execFileSync('git',['apply','--check',patch],options);
    execFileSync('git',['apply',patch],options);
    assert.equal(readFileSync(file,'utf8').replace(/\r\n/g,'\n'),proposed(source).read(stationFile));
    assert.equal(source.read(stationFile),original);
  }finally{
    unlinkSync(file);
    for(const dir of [engine,join(temp,'src'),temp])rmdirSync(dir);
  }
});

test('history adapter preserves unrelated fields and restores only matching data',()=>{
  const h={state:null,replaceState(value){this.state=value;}};
  const api=fragment(['saveReading','savedReading','savedStop'].map(n=>fn(source.tree(historyFile),n)),
    ['saveReading','savedReading','savedStop'],{history:h});
  const place={url:'/blog/post/',top:28,link:2}, stop={room:'writing',pick:'book'};
  for(const priorPlace of [null,place])for(const priorStop of [null,stop]){
    for(const reader of [null,place])for(const target of [null,stop]){
      h.state={unrelated:42,...priorPlace&&{arcadiaReader:priorPlace},...priorStop&&{arcadiaStop:priorStop}};
      api.saveReading(reader,target);
      assert.equal(h.state.unrelated,42);
      assert.equal(api.savedReading(place.url),reader);
      assert.equal(api.savedReading('/different/'),null);
      assert.equal(api.savedStop('writing'),reader?null:target?.pick??null);
      assert.equal(api.savedStop('projects'),null);
    }
  }
});

test('integer texture layouts partition all rows and bytes at partial block boundaries',()=>{
  const {bands}=fragment([fn(source.tree(uploadFile),'bands')],['bands']);
  for(const block of [1,4])for(const height of [1,3,4,5,7,8,9,28,127,512,1025]){
    for(const unit of [1,8,16,3072])for(const budget of [1,unit,unit+1,6*unit,Infinity]){
      const bytes=Math.ceil(height/block)*unit;
      let pos=0,row=0;
      for(const band of bands(height,bytes,budget,block)){
        assert.equal(band.from,pos);assert.equal(band.y,row);
        assert(band.to>pos&&band.rows>0);
        assert(band.to-pos<=Math.max(budget,unit));
        pos=band.to;row+=band.rows;
      }
      assert.equal(pos,bytes);assert.equal(row,height);
    }
  }
  const [unaligned]=bands(28,488,4096);
  assert.equal(new Uint8Array(488).subarray(unaligned.from,unaligned.to).byteLength,487);
});

test('rounding is relative to the actual binary64 input including the smallest positive subnormal',()=>{
  for(const x of [-Number.MIN_VALUE,-1.25,2.55,1.005,2.675,0,3.7,Number.MIN_VALUE,Math.PI,100.125]){
    for(const digits of [0,1,2,3,20,100])assert.equal(decimalText(exactFloat(x),digits),x.toFixed(digits));
  }
  assert.throws(()=>exactFloat(NaN));assert.throws(()=>exactFloat(Infinity));
});

test('storage denial gives null. A host without a storage property violates the successful lookup assumption',()=>{
  const declaration=local(source.tree(stationFile),'safeStorage').parent.parent;
  const read=scope=>fragment([declaration],['safeStorage'],{globalThis:scope}).safeStorage();
  const storage={getItem:()=>null};
  assert.equal(read({localStorage:storage}),storage);
  assert.equal(read({get localStorage(){throw Error('blocked');}}),null);
  assert.equal(read({}),undefined);
});
