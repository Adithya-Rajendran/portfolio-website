// Finite relational contract for the complete packed-job by loader-mode table.
import assert from 'node:assert/strict';
import { Theory, and, or, eq, not, op, implies, ite, between } from './logic.mjs';

const modes=['normal','still','manual'];
const select=(index,values)=>values.slice(0,-1).reduceRight((rest,x,i)=>ite(eq(index,i),x,rest),values.at(-1));
const sum=(xs,k)=>xs.reduce((a,r)=>a+r[k],0);

export function textureTable({plans,runs,rows}){
  const expected=[],profiles=new Map(),counts=[];
  for(const plan of plans){
    const {name,jobs,layers}=plan;
    const table=Array.from({length:jobs.length},()=>[]);
    for(const live of [true,false])for(const mode of modes){
      const run=runs[expected.length];
      assert.deepEqual([run.name,run.live,run.mode],[name,live,mode]);
      expected.push(run);
      const page=rows.slice(counts.length,counts.length+jobs.length);
      let total=0;
      for(const [k,id] of jobs.entries()){
        const row=page[k];
        assert.deepEqual([row.name,row.live,row.mode,row.id],[name,live,mode,id]);
        assert(Number.isSafeInteger(row.copies)&&row.copies>=0);
        table[k].push(row.copies);counts.push(row.copies);total+=row.copies;
      }
      assert.equal(total,run.complete);
      assert.equal(run.requests,run.initial+run.tails);
      assert(run.predictions>0&&run.calls>=run.used&&run.decodes>=run.complete);
    }
    for(const [i,id] of jobs.entries()){
      const match=id.match(/^(.+_s)([0-9]+)$/);
      if(match)assert.equal(layers[match[1]],6);
      const data={finish:id.endsWith('_f'),slot:match?Number(match[2]):6,observed:table[i]};
      assert(data.slot>=0&&data.slot<=(match?5:6));
      const key=JSON.stringify(data);
      if(!profiles.has(key))profiles.set(key,{...data,jobs:0});
      profiles.get(key).jobs++;
    }
  }
  assert.equal(expected.length,runs.length);assert.equal(counts.length,rows.length);
  const classes=[...profiles.values()];
  const t=new Theory('texture-manifests','All packed jobs across six rooms, three sky settings and both finish choices');
  const live=t.bool('live'),mode=t.int('motion'),p=t.int('jobClass');
  t.assume(between(mode,0,2),between(p,0,classes.length-1));
  const finish=select(p,classes.map(c=>String(c.finish))),slot=select(p,classes.map(c=>c.slot));
  const row=ite(live,mode,op('+',3,mode));
  const copies=t.int('copies',select(p,classes.map(c=>select(row,c.observed))));
  const visible=or(eq(slot,6),eq(mode,2),eq(slot,0),and(eq(mode,0),or(eq(slot,1),eq(slot,5))));
  t.prove('Each selected name is decoded once at full detail. Every other packed name is absent',
    eq(copies,ite(and(visible,or(live,not(finish))),1,0)));
  t.prove('The full phase list with live finishes consumes every job exactly once',
    implies(and(live,eq(mode,2)),eq(copies,1)));
  t.prove('Reduced motion selects only the zero phase of each sky array',
    implies(and(eq(mode,1),between(slot,0,5)),eq(copies,ite(eq(slot,0),1,0))));
  t.prove('No finish-only texture reaches full decode when live reflections are disabled',
    implies(and(not(live),finish),eq(copies,0)));
  const r=t.int('run');t.assume(between(r,0,runs.length-1));
  const field=k=>select(r,runs.map(item=>item[k]));
  const difference=(a,b)=>select(r,runs.map(item=>item[a]-item[b]));
  t.prove('Every predicted sampler is used and all observed material names are covered in each execution',
    and(eq(difference('matched','predictions'),0),eq(difference('matched','used'),0),eq(field('missing'),0)));
  t.prove('Every requested source reaches full detail by settlement for each input',
    eq(difference('complete','requests'),0));
  t.facts={plans,runs,classes,counts,totals:{jobs:sum(classes,'jobs'),rows:counts.length,spans:sum(plans,'spans'),files:sum(plans,'streams'),
    probeSlices:sum(plans,'probeSlices'),...Object.fromEntries(['predictions','calls','initial','tails','requests','bundles','complete','decodes','surfaces'].map(k=>[k,sum(runs,k)]))}};
  return t;
}

export function fromRecordedTable(facts){
  const {plans,runs,counts}=facts,rows=[];
  for(const {name,jobs} of plans)for(const live of [true,false])for(const mode of modes)
    for(const id of jobs)rows.push({name,live,mode,id,copies:counts[rows.length]});
  const claim=textureTable({plans,runs,rows});
  assert.deepEqual(claim.facts,facts);
  return claim;
}
