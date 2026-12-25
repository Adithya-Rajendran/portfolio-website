// Reproduction of an exception at room.update and its cancellation interleavings.
import assert from 'node:assert/strict';
import { factory, replay } from './play.mjs';

const traceOf = run => Array.from(run.trace,event => Array.from(event));

export async function challenge(source,rooms,repaired) {
  const create = factory(source,rooms,true);
  const path = ['projects','loaded','comms','warmed'];
  const steps = repaired ? [...path,'loaded','warmed'] : path;
  const cancelled = await replay(create,steps,true);
  const trace = traceOf(cancelled);
  const initial = [['start','projects',1],['load','projects',1],['throw','projects',1]];
  const end = cancelled.snapshots.at(-1);
  const afterThrow = cancelled.snapshots[3];
  const live = await replay(create,['projects','loaded','warmed'],true);
  assert.equal(live.snapshots.at(-1).phase,'failed');
  assert.equal(live.snapshots.at(-1).busy,!repaired);
  assert.deepEqual(traceOf(live),[...initial,...(repaired ? [['dispose','projects',1],['reject',null,1]] : []),['fail',null,1]]);
  assert.equal(cancelled.snapshots[2].aborted,true);
  assert.equal(afterThrow.aborted,false);
  assert.equal(afterThrow.owner,'comms');
  assert.equal(afterThrow.shown,null);
  const delayed = factory(source,rooms);
  const interleaving = ['projects','loaded','warmError','comms','acknowledge'];
  const late = await replay(delayed,[...interleaving,...(repaired ? ['loaded','warmed','acknowledge'] : ['acknowledge','acknowledge'])],true);
  if (repaired) {
    assert.deepEqual(trace,[...initial,['dispose','projects',1],['start','comms',2],['load','comms',2],
      ['publish','comms',2],['land','comms',2]]);
    assert.equal(afterThrow.room,null);
    assert.equal(end.busy,false);
    assert.equal(end.phase,'idle');
    assert.equal(end.shown,'comms');
    assert.equal(late.snapshots.at(-1).shown,'comms');
    assert.equal(late.snapshots.at(-1).phase,'idle');
  } else {
    assert.deepEqual(trace,[...initial,['start','comms',2],['land','comms',2],['start','comms',3],
      ['land','comms',3],['start','comms',4]]);
    assert.equal(end.busy,true);
    assert.equal(end.room,'projects');
    assert.equal(end.shown,null);
    assert.equal(late.snapshots.at(-1).busy,true);
    assert.deepEqual(late.snapshots.at(-1),late.snapshots.at(-2));
    assert.deepEqual(Array.from(late.snapshots.at(-1).effects),['land','start']);
  }
  return {
    outcome: repaired ? 'recovered' : 'counterexample',
    trace, activeError:traceOf(live), lateCancellation:traceOf(late),
    published:end.shown, held:end.room, busy:end.busy, destination:end.want,
    cap:3,
  };
}
