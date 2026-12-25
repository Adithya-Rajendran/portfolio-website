// Function inventory with source spans, execution boundaries and closed-module checks.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ts, all, hash, Source } from './source.mjs';
import { indexSummary, validateIndices } from './index-certificate.mjs';
import { receiverSummary, validateReceivers } from './receiver-certificate.mjs';
import { receiverSite } from './receivers.mjs';
import { callSummary, validateCalls } from './call-certificate.mjs';
import { validateUses } from './use-certificate.mjs';
import { resultSummary, validateResults } from './result-certificate.mjs';
import { exitSummary, validateExits } from './exit-certificate.mjs';

export const complete = [
  'src/app/ui/Progress.tsx',
  'src/app/ui/Button.tsx',
  'src/app/ui/ScrollArea.tsx',
  'src/app/ui/Listbox.tsx',
  'src/app/ui/SegmentedControl.tsx',
  'src/app/ui/Toolbar.tsx',
  'src/app/ui/Toast.tsx',
  'src/engine/dev.js',
  'src/content/live.js',
  'src/content/images.ts',
  'src/app/state/content.ts',
  'src/app/state/page.ts',
  'src/app/reader/place.ts',
  'src/app/reader/article.ts',
  'src/app/shell/keys.ts',
  'src/app/shell/opening.ts',
  'src/app/sound/control.ts',
  'src/app/sound/tones.ts',
  'src/engine/gpu-timer.ts',
  'src/engine/first-frame.ts',
  'src/engine/screens.ts',
  'src/engine/room/pointPair.ts',
  'src/engine/room/bands.ts',
  'src/flight/targets.ts',
  'src/flight/pictures.ts',
  'src/pages/site/share.ts',
  'src/engine/room/clock-view.ts',
  'src/engine/room/flyby.ts',
  'src/engine/courier.ts',
  'src/engine/room/courier.ts',
  'src/engine/room/attention.ts',
  'src/engine/inspection-field.ts',
  'src/app/components/Demo.tsx',
  'src/app/components/Offer.tsx',
  'src/app/components/Stops.tsx',
  'src/app/components/StudyButton.tsx',
  'src/app/components/TrialHeader.tsx',
  'src/app/components/Hud.tsx',
  'src/app/components/Picks.tsx',
  'src/app/components/ScrollKeys.tsx',
  'src/app/components/RouteCard.tsx',
  'src/app/contact/region.tsx',
  'src/pages/site/reader-nav.tsx',
  'src/pages/site/article.tsx',
  'src/app/components/article/pages.setup.ts',
  'src/app/reader/views.ts',
  'src/content/experiment-data.ts',
  'src/content/experiments.ts',
  'src/engine/opening/assembly.ts',
  'src/engine/opening/receive.ts',
  'src/engine/temporal.ts',
  'src/engine/room/inspection.ts',
  'src/engine/room/survey.ts',
  'src/pages/asset.js',
  'src/app/state/station.ts',
  'src/app/components/Hint.tsx',
  'src/app/ui/Menu.tsx',
  'src/app/components/Facts.tsx',
  'src/app/components/StationCard.tsx',
  'src/app/components/article/parts.tsx',
  'src/pages/site/approach.tsx',
  'src/pages/site/home.tsx',
  'src/pages/site/arrival.tsx',
  'src/engine/kit/canvas.ts',
  'src/engine/kit/dirty.ts',
  'src/engine/room/instrument.ts',
  'src/engine/room/occlusion.ts',
  'src/engine/room/showcase.ts',
  'src/station/orbit.ts',
  'src/station/surface.ts',
  'src/station/drawings.ts',
  'src/station/main.ts',
  'src/glb.ts',
  'src/station/layoutPins.ts',
  'src/station/figures.ts',
  'src/engine/mirror.ts',
  'src/engine/reflections.ts',
  'src/engine/cube-uv.ts',
  'src/engine/sunlight.ts',
  'src/engine/room/frame.ts',
  'src/engine/ktx2small.js',
  'src/engine/room/textures.ts',
  'src/engine/room/phases.ts',
  'src/flight/camera.ts',
  'src/app/shell/input.ts',
  'src/tap.ts',
  'src/engine/station.ts',
  'src/engine/room/picks.ts',
  'src/engine/programs.ts',
  'src/engine/room/skeleton.ts',
  'src/engine/room/warm.ts',
  'src/engine/governor.ts',
  'src/app/routes/history.ts','src/app/routes/address.ts','src/content/locations.ts',
  'src/content/navigation.ts','src/content/site.js','src/engine/room/model.ts','src/engine/room/uploads.ts',
  'src/engine/room/streaming.ts','src/engine/readable.ts','src/engine/room/progress.ts',
  'src/flight/reading.ts','src/engine/reader-frame.ts','src/flight/transit.ts',
  'src/engine/room/index.ts','src/engine/room/info.ts','src/engine/kit/bounded.ts','src/engine/frame-pacing.ts',
  'src/main.js','src/app/shell/plain.ts','src/app/shell/boot.ts','src/engine/room/visibility.ts','src/engine/room/bundles.ts',
  'src/engine/picking.ts','src/engine/kit/view.ts','src/engine/resolution.ts','src/engine/kit/motion.ts','src/engine/turn.js',
  'src/app/agent/policy.ts','src/app/agent/later.ts','src/app/ui/Agent.tsx','src/content/load.js',
  'src/content/reader.js','src/content/reading-place.ts','src/app/reader/port.ts','src/app/main.tsx',
  'src/app/components/Cover.tsx','src/app/reader/region.tsx','src/app/routes/Router.tsx','src/pages/site/py.ts',
  'src/pages/site/data.ts',
];
const statements = node => {
  let count=0;
  const walk=n=>{
    if(n!==node.body&&ts.isFunctionLike(n)&&!ts.isFunctionDeclaration(n))return;
    if(ts.isStatement(n)&&!ts.isBlock(n))count++;
    if(ts.isFunctionDeclaration(n))return;
    ts.forEachChild(n,walk);
  };
  walk(node.body);
  return count;
};

const production=p=>/\.[cm]?[jt]sx?$/.test(p)&&!/\.(test|spec|d)\.[cm]?[jt]sx?$/.test(p);
function catalog(source) {
  if(!source.ref) {
    const root=join(source.root,'src');
    const paths=readdirSync(root,{recursive:true,withFileTypes:true})
      .filter(d=>d.isFile()&&production(d.name))
      .map(d=>'src/'+join(d.parentPath,d.name).slice(root.length+1).replaceAll('\\','/')).sort();
    const allFiles=new Source(source.root,null,source.overrides);
    return paths.map(p=>[p,allFiles.read(p)]);
  }
  const records=source.git('ls-tree','-r',source.ref,'--','src').trim().split('\n')
    .map(line=>line.split('\t')).filter(([,path])=>production(path));
  const ids=records.map(([key])=>key.split(' ')[2]);
  const blobs=execFileSync('git',['-C',source.root,'cat-file','--batch'],{
    input:ids.join('\n')+'\n',maxBuffer:32<<20,env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'},
  });
  let offset=0;
  return records.map(([,path],i)=>{
    const end=blobs.indexOf(10,offset);
    const [id,kind,n]=blobs.toString('utf8',offset,end).split(' ');
    assert.equal(id,ids[i]);assert.equal(kind,'blob');
    const text=Object.hasOwn(source.overrides,path)?source.read(path):
      blobs.toString('utf8',end+1,end+1+Number(n)).replace(/\r\n/g,'\n');
    offset=end+Number(n)+2;
    return [path,text];
  });
}

export function programFiles(source) {
  if(source.programFiles)return source.programFiles;
  source.programFiles=catalog(source).map(([path,text])=>{
    const kind=path.endsWith('.tsx')?ts.ScriptKind.TSX:path.endsWith('.jsx')?ts.ScriptKind.JSX:
      path.endsWith('.js')?ts.ScriptKind.JS:ts.ScriptKind.TS;
    const parsed=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,kind);
    assert.equal(parsed.parseDiagnostics.length,0,'Cannot inventory '+path);
    return [path,text,parsed];
  });
  return source.programFiles;
}

export function coverage(source,theories) {
  const sourcePaths=programFiles(source);
  const receivers=receiverSummary(source.receiverEvidence),indices=indexSummary(source.indexEvidence);
  const lexical=source.lexicalEvidence, calls=callSummary(source.callEvidence);
  assert(lexical&&theories.includes(source.importTheory),'Missing program-wide lexical or module proof');
  const exits=new Map(source.exitEvidence.flatMap(g=>g.entries.map(e=>[e.owner,exitSummary(e)])));
  const results=new Map(source.resultEvidence.groups.flatMap(g=>g.entries.map(e=>[e.owner,resultSummary(e)])));
  const groups=[],progress={body:0,control:0,finite:0,shape:0,guard:0,sample:0,none:0};
  const ids=new Set(theories.map(t=>t.id));
  const indexed=new Map();
  const writes=new Map();
  for(const r of theories.find(t=>t.id==='isolation')?.facts?.writes??[]){
    if(!writes.has(r.id))writes.set(r.id,[]);
    writes.get(r.id).push({key:r.key,line:r.line});
  }
  for (const c of source.coverage) {
    assert(ids.has(c.id),'Unknown theory in coverage');
    const key=c.path+'@'+c.start;
    assert(!indexed.has(key),'Duplicate coverage entry '+key);
    indexed.set(key,c);
  }
  const tally=()=>Object.fromEntries(Object.keys(progress).map(k=>[k,0]));
  let total=0,ordinal=0;
  const catalogHashes=[];
  for(const [path,text,parsed] of sourcePaths) {
    const moduleIndex=++ordinal;
    const table=source.callEvidence.groups[groups.length];
    assert.equal(table.path,path);
    const sites=source.receiverEvidence.groups[groups.length];
    assert.equal(sites.path,path);
    const locations=all(parsed,receiverSite).map(n=>[n.getStart(),n.expression.end,n.end]);
    assert.deepEqual(sites.sites.map(r=>[r.start,r.base,r.end]),locations,'Missing or duplicated receiver in '+path);
    const siteRanges=all(parsed,n=>ts.isCallExpression(n)||ts.isNewExpression(n)).map(n=>[n.getStart(),n.end]);
    assert.deepEqual(table.sites.map(n=>[n.start,n.end]),siteRanges,'Missing or duplicated call sites in '+path);
    const selected=source.files.has(path);
    if(selected)assert.equal(hash(text),hash(source.read(path)),'Source changed mid-run '+path);
    const counts=tally();
    const functions=all(parsed,n=>ts.isFunctionLike(n)&&!!n.body).map(n=>{
      const key=path+'@'+n.getStart();
      const row=indexed.get(key);
      if(row) {
        assert.equal(row.digest,hash(n.getText()),'Unmatched function text '+key);
        indexed.delete(key);
        if (row.ledger) assert.equal(row.statements,statements(n),'Missing top-level control statement '+row.name);
      }
      const line=parsed.getLineAndCharacterOfPosition(n.getStart()).line+1;
      const end=parsed.getLineAndCharacterOfPosition(n.end).line+1;
      const name=row?.name??n.name?.getText()??n.parent.name?.getText()??'callback at '+line;
      const scope=row?.scope??'none';
      assert(Object.hasOwn(progress,scope));
      progress[scope]++;counts[scope]++;total++;
      const owner=++ordinal;
      const direct=writes.get(owner)??[];
      assert(direct.every(w=>w.line>=line&&w.line<=end),'Mismatched syntax inventory for '+path);
      return {...(row??{name,scope,line,end}),owner,start:n.getStart(),stop:n.end,calls:calls[owner],receivers:receivers[owner],indices:indices[owner],exit:exits.get(owner),result:results.get(owner),lexical:lexical.summary[owner],...(direct.length?{direct}:{})};
    });
    const whole=complete.includes(path);
    if(whole) {
      const missing=functions.filter(x=>['none','guard','sample'].includes(x.scope));
      assert.equal(missing.length,0,'Incomplete module '+path+'  '+missing.map(x=>x.name).join(', '));
      assert(functions.length>0);
    }
    const digest=hash(text);
    catalogHashes.push(path+' '+digest);
    groups.push({path,digest,whole,selected,count:functions.length,counts,moduleIndex,calls:calls[moduleIndex],receivers:receivers[moduleIndex],indices:indices[moduleIndex],lexical:lexical.summary[moduleIndex],functions});
  }
  assert.equal(indexed.size,0,'Unmatched function records '+[...indexed.keys()].join(' '));
  assert.equal(ordinal,lexical.summary.length-1);
  for(const path of complete)assert(groups.some(g=>g.path===path&&g.whole),'Missing target module '+path);
  assert.equal(exits.size,total,'Missing function exit proof');
  const proofs=new Map(theories.filter(t=>t.id.startsWith('exits-')).map(t=>[t.id,hash(t.script())]));
  source.receiverStats=validateReceivers(source.receiverEvidence,groups,Object.fromEntries(sourcePaths),lexical.tsv,
    hash(theories.find(t=>t.id==='receiver-guards').script()));
  source.indexStats=validateIndices(source.indexEvidence,groups,Object.fromEntries(sourcePaths),source.receiverEvidence,
    hash(theories.find(t=>t.id==='index-bounds').script()));
  source.callStats=validateCalls(source.callEvidence,groups,{...Object.fromEntries(source.files),...Object.fromEntries(sourcePaths)},hash(theories.find(t=>t.id==='calls').script()));
  source.exitStats=validateExits(source.exitEvidence,groups,Object.fromEntries(sourcePaths),proofs);
  const resultProofs=new Map(theories.filter(t=>t.id.startsWith('results-')).map(t=>[t.id,hash(t.script())]));
  source.resultStats=validateResults(source.resultEvidence,groups,Object.fromEntries(sourcePaths),source.exitEvidence,
    source.callEvidence,lexical.tsv,resultProofs);
  source.useStats=validateUses(source.useEvidence,groups,Object.fromEntries(sourcePaths),source.resultEvidence,source.exitEvidence,
    source.callEvidence,source.receiverEvidence,lexical.tsv,hash(theories.find(t=>t.id==='result-use').script()));
  return {total,progress,groups,files:sourcePaths.length,inventorySha256:hash(catalogHashes.join('\n')),
    required:complete.length,requiredCount:groups.filter(x=>x.whole).reduce((s,x)=>s+x.count,0)};
}
