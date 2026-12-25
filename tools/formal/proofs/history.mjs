// Symbolic writes to the session entries of the browser, restoration guards and payload ownership.
import assert from 'node:assert/strict';
import { fn, local, ts } from '../lib/source.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { Theory, op, and, or, eq, not, ne, ite, implies } from '../lib/logic.mjs';

export const historyFile = 'src/app/routes/history.ts';
const key = { 'state.arcadiaReader': 'reader', 'state.arcadiaStop': 'stop' };

function writer(tree) {
  const save = fn(tree,'saveReading');
  assert.deepEqual(save.parameters.map(p => p.name.getText()), ['place','stop']);
  const [skip,clone,...actions] = save.body.statements;
  assert(ts.isIfStatement(skip) && ts.isReturnStatement(skip.thenStatement) && !skip.thenStatement.expression && !skip.elseStatement);
  assert.equal(clone.getText(),'const state = { ...history.state };');
  assert.equal(actions.pop().getText(),"history.replaceState(state, '');");
  return (prev,place,stop) => {
    const env = {
      place: num(place), stop: num(stop),
      'history.state?.arcadiaReader': num(prev.reader), 'history.state?.arcadiaStop': num(prev.stop),
    };
    const noWrite = predicate(skip.expression,env);
    const state = { ...prev };
    function apply(branch, taken) {
      assert(ts.isExpressionStatement(branch));
      const n = branch.expression;
      const remove = ts.isDeleteExpression(n);
      assert(remove || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken));
      const field = (remove ? n.expression : n.left).getText();
      assert(Object.hasOwn(key,field),'A write outside the two history slots needs review');
      const k = key[field];
      if (!remove) assert.equal(n.right.getText(), k === 'reader' ? 'place' : 'stop');
      state[k] = ite(taken,remove ? 0 : env[n.right.getText()].code,state[k]);
    }
    for (const a of actions) {
      assert(ts.isIfStatement(a));
      const guard = predicate(a.expression,env);
      apply(a.thenStatement,guard);
      if (a.elseStatement) apply(a.elseStatement,not(guard));
    }
    return { reader: ite(noWrite,prev.reader,state.reader), stop: ite(noWrite,prev.stop,state.stop), noWrite };
  };
}

function reader(tree,name,slot,lookup,env) {
  const f = fn(tree,name);
  assert.deepEqual(f.parameters.map(p => p.name.getText()),[lookup]);
  assert.equal(f.body.statements.length,2);
  assert.equal(f.body.statements[0].getText(),slot);
  const out = f.body.statements[1];
  assert(ts.isReturnStatement(out));
  return lower(out.expression,env).code;
}

export function history(source) {
  const tree = source.tree(historyFile);
  source.record('Reading state transitions',['saveReading','savedReading','savedStop'].map(n=>fn(tree,n)),undefined,'translated');
  const save = writer(tree);
  const t = new Theory('history','History entries and reader restoration');
  for (const name of ['saveReading','savedStop','savedReading'])
    source.account(t,fn(tree,name),name,'body',{notes:'Every write, early return and field test is translated. Structured data is represented by identity and validity predicates.'});
  const value = name => {
    const id = t.int(name);
    t.assume(op('>=',id,0));
    return id;
  };
  const old = { reader: value('oldReader'), stop: value('oldStop') };
  const place = value('newReader'), stop = value('newStop');
  const next = save(old,place,stop);
  const saved = { reader: t.int('writtenReader',next.reader), stop: t.int('writtenStop',next.stop) };
  const again = save(saved,place,stop);
  const nothing = and(eq(place,0),eq(stop,0));
  t.prove('A reader and a room stop never coexist after a write',or(eq(saved.reader,0),eq(saved.stop,0)));
  t.prove('The new reading position replaces any older one',eq(saved.reader,place));
  t.prove('A stop is stored exactly when no reader takes priority',eq(saved.stop,ite(eq(place,0),stop,0)));
  t.prove('An empty request clears both slots',implies(nothing,and(eq(saved.reader,0),eq(saved.stop,0))));
  t.prove('Repeated saves are idempotent',and(eq(saved.reader,again.reader),eq(saved.stop,again.stop)));
  t.prove('Only an already empty clear skips replaceState',eq(next.noWrite,and(nothing,eq(old.reader,0),eq(old.stop,0))));
  t.cover('Conflicting inputs and two stale slots can coincide',and(ne(place,0),ne(stop,0),ne(old.reader,0),ne(old.stop,0)));

  const url = value('requestedURL'), room = value('requestedRoom');
  const savedUrl = value('storedURL'), savedRoom = value('storedRoom'), pick = value('pickString');
  t.assume(ne(url,0),ne(room,0),ne(pick,0));
  const finite = t.bool('finiteTop'), integer = t.bool('integerLink'), string = t.bool('stringPick');
  const read = reader(tree,'savedReading','const place = history.state?.arcadiaReader;','url',{
    'place?.url': num(ite(eq(saved.reader,0),0,savedUrl)), url: num(url),
    'Number.isFinite(place.top)': flag(finite), 'Number.isInteger(place.link)': flag(integer),
    place: num(saved.reader), null: num(0),
  });
  const get = reader(tree,'savedStop','const stop = history.state?.arcadiaStop;','room',{
    'stop?.room': num(ite(eq(saved.stop,0),0,savedRoom)), room: num(room),
    'typeof stop.pick': num(ite(string,1,2)), "'string'": num(1),
    'stop.pick': num(pick), null: num(0),
  });
  t.int('restoredReader',read);
  t.int('restoredPick',get);
  t.prove('Only matching URLs with a finite offset and integer link restore a reader',
    eq('restoredReader',ite(and(eq(url,savedUrl),finite,integer),place,0)));
  t.prove('Only the matching room restores a string pick',
    eq('restoredPick',ite(and(eq(place,0),ne(stop,0),eq(room,savedRoom),string),pick,0)));
  t.cover('A valid reading position can be restored',ne('restoredReader',0));
  t.cover('A valid room stop can be restored',ne('restoredPick',0));
  t.cover('A matching reader with an invalid offset can be rejected',and(eq(url,savedUrl),ne(place,0),not(finite),eq('restoredReader',0)));
  const incoming = reader(tree,'savedReading','const place = history.state?.arcadiaReader;','url',{
    'place?.url':num(ite(eq(old.reader,0),0,savedUrl)),url:num(url),
    'Number.isFinite(place.top)':flag(finite),'Number.isInteger(place.link)':flag(integer),
    place:num(old.reader),null:num(0),
  });
  const oldPick = reader(tree,'savedStop','const stop = history.state?.arcadiaStop;','room',{
    'stop?.room':num(ite(eq(old.stop,0),0,savedRoom)),room:num(room),
    'typeof stop.pick':num(ite(string,1,2)),"'string'":num(1),'stop.pick':num(pick),null:num(0),
  });
  t.prove('Restoration also validates an arbitrary incoming entry before any save',
    and(eq(incoming,ite(and(eq(url,savedUrl),finite,integer),old.reader,0)),
        eq(oldPick,ite(and(ne(old.stop,0),eq(room,savedRoom),string),pick,0))));
  const adapter = fn(tree,'stationHistory');
  assert.equal(adapter.body.statements[0].getText(),'saveReading(null);');
  assert.equal(local(tree,'state').initializer.getText(),'{ ...history.state }');
  return t;
}
