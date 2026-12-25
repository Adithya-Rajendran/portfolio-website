// Engine-to-URL synchronization, model bookmarks, restored picks and study requests.
import assert from 'node:assert/strict';
import { fn, local, call, ts } from '../lib/source.mjs';
import { Flow, expression, outcome } from '../lib/control.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { Theory, and, or, not, eq, ne, ite, implies, between } from '../lib/logic.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { bootFile } from './handoff.mjs';

function syncAddress(source,root){
  const t=new Theory('sync-url','Engine-to-address synchronization and history writes');
  const sync=fn(root,'syncUrl'),room=t.int('displayedRoom'),silent=t.bool('suppressUpdates'),read=t.bool('isReading');
  const linked=t.bool('modelInAddress'),matching=t.bool('offeredMatchesModel'),same=t.bool('samePathQuery');
  const hash=t.bool('sameHash'),offered=t.bool('hasOfferedPath');
  t.assume(between(room,0,6),implies(matching,offered));
  const project=eq(room,2),active=and(ne(room,0),not(silent)),model=and(not(read),project,linked);
  const hashGuard=local(sync,'now').parent.parent.parent.statements.findLast(ts.isIfStatement).elseStatement.thenStatement.statements.at(-1).expression;
  assert.equal(hashGuard.left.getText(),'now.hash');
  const f=new Flow(t,source,sync,'syncUrl',{
    silent:flag(silent),id0:num(room),"'projects'":num(2),read:flag(read),model:flag(false),
    'linkedModel(now.pathname, now.search)':flag(linked),
    "f?.offeredPath !== '/portfolio/' + model + '/'":flag(not(matching)),
    "now.pathname + now.search === url.split('#')[0]":flag(same),'f?.offeredPath':flag(offered),
    'now.hash':num(ite(hash,1,0)),[hashGuard.right.getText()]:num(1),
  });
  f.action=(n,pc,row)=>{
    if(ts.isVariableStatement(n)){
      const first=n.declarationList.declarations[0],key=first.name.getText();
      assert(['id0','f','read','now','model'].includes(key));
      if(key==='model')f.set(key,flag(f.test(first.initializer)),pc);
      row.effect='read '+key;
    }else{
      const e=expression(n);
      if(ts.isCallExpression(e)){
        row.effect=e.getText();
        assert(['go(url, true)','go(url)','saveReading(null)','rememberModel()'].includes(row.effect));
      }else{assert.equal(e.left.getText(),'document.title');row.effect='title';}
      f.emit(row.effect,pc);
    }
    return outcome(pc);
  };
  f.run('control','The proposed URL, current path/query, serialized fragment, model membership and focus metadata are compared by equality class. Calls to go are checked separately as router operations.');
  const replace=f.did('go(url, true)'),push=f.did('go(url)'),settled=and(active,not(model),same),bookmark=and(settled,not(read));
  t.prove('A suppressed or missing room cannot change title or write the address',
    and(eq(f.did('title'),active),implies(not(active),and(not(replace),not(push)))));
  t.prove('A new address pushes only for a changed path or query outside a model link',
    eq(push,and(active,not(model),not(same))));
  t.prove('Replacement clears a mismatched model or changes only the current fragment',
    eq(replace,and(active,ite(model,not(matching),and(same,not(hash))))));
  t.prove('At most one write occurs and push and replacement never coincide',
    and(f.once('go(url, true)'),f.once('go(url)'),not(and(push,replace))));
  t.prove('A settled room without a reader requests either a model bookmark or reading-state cleanup',
    and(eq(f.did('rememberModel()'),and(bookmark,project,offered)),eq(f.did('saveReading(null)'),and(bookmark,not(and(project,offered))))));
  t.cover('A matching model URL can stay untouched even when the proposed path differs',and(active,model,matching,not(same),not(replace),not(push)));
  return t;
}

function remember(source,root){
  const t=new Theory('bookmarks','Selected project, room stop and reader bookmark eligibility');
  const here=t.bool('projectsAddress'),same=t.bool('currentHistoryEntry'),project=t.bool('projectsRoom');
  const reads=t.bool('readerFocused'),offered=t.bool('offeredPath'),different=t.bool('differentFromSaved');
  const m=recordedFlow(t,source,fn(root,'rememberModel'),'rememberModel',{
    "here !== urlFor('projects')":flag(not(here)),'history.get() !== here':flag(not(same)),
    "station.room.get().id !== 'projects'":flag(not(project)),'f?.reads':flag(reads),'f?.offeredPath':flag(offered),
    "f.name !== savedStop('projects')":flag(different),
  },[['focus','const f = station.focused.get();'],['save',"saveReading(null, { room: 'projects', pick: f.name })"]],
  'Checks one request for history storage. Matching address and focus predicates refer to the same synchronous snapshot.');
  t.prove('A model bookmark requires a matching Projects address, current entry and actual Projects room',
    eq(m.did('focus'),and(here,same,project)));
  t.prove('Only a different offered non-reader pick in the current Projects entry is saved',
    eq(m.did('save'),and(here,same,project,not(reads),offered,different)));
  const r=fn(root,'remember'),link=t.bool('projectLink'),named=t.bool('namedPick'),place=t.bool('readingPosition'),room=t.int('room');
  t.assume(between(room,0,6));
  const [data,focus,pick,save]=r.body.statements;assert.equal(r.body.statements.length,4);
  assert.equal(data.getText(),'const place = readerPort.place(link), room = station.reader.get().opening ?? station.room.get().id;');
  assert.equal(focus.getText(),'const f = station.focused.get();');
  const pickValue=predicate(local(pick,'pick').initializer,{
    "link?.matches('.field-study, .project-link')":flag(link),"'projects'":num(2),room:num(room),'f?.offeredPath':flag(offered),'f?.name':flag(named),
  });
  const args=call(save,'saveReading').arguments;
  assert.deepEqual(args.map(n=>[n.whenTrue.getText(),n.whenFalse.getText()]),[
    ['{ ...place, room, source: station.reader.get().source }','place'],['{ room, pick }','undefined']]);
  const env={room:num(room),place:flag(place),pick:flag(pickValue)};
  const enrich=predicate(args[0].condition,env),stop=predicate(args[1].condition,env);
  t.prove('A reading place is augmented only when a room can be attached',
    eq(enrich,and(place,ne(room,0))));
  t.prove('An offered stop requires a named pick, a room and a relevant link or Projects surface',
    eq(stop,and(ne(room,0),named,or(link,and(eq(room,2),offered)))));
  t.cover('A reader position and stop candidate can coexist before saveReading gives priority to the reader',and(enrich,stop));
  source.account(t,r,'remember','body',{notes:'Checks both arguments to saveReading. The resolved opening room or current room, focus and reading position are inputs. Presence means a nonempty selected name.'});
  return t;
}

function study(source,root){
  const t=new Theory('study-links','Model study consumption, preview eligibility and restored selections');
  const study=fn(root,'takeStudy'),slug=t.bool('hasModelSlug'),attempt=t.bool('tryOne'),match=t.bool('modelMatches');
  const plain=t.bool('plainMode'),offered=t.bool('offeredPathMatches');
  const f=recordedFlow(t,source,study,'takeStudy',{
    slug:flag(slug),"url.searchParams.get('try') !== '1'":flag(not(attempt)),'exhibit(slug) !== model':flag(not(match)),
    'plain()':flag(plain),"station.focused.get()?.offeredPath !== '/portfolio/' + slug + '/'":flag(not(offered)),
  },[['url','const url = new URL(here, location.origin);'],['slug','const slug = linkedModel(url.pathname, url.search);'],
    ['no','false'],['delete',"url.searchParams.delete('try')"],['replace','go(url.pathname + url.search + url.hash, true)'],['yes','true']],
  'URL and focus are sampled once. Matching means the same exhibit and exact offered path. The writer preserves the computed pathname, query and fragment.');
  const consume=and(slug,attempt,match,not(plain),offered);
  t.prove('Only a matching live model offer consumes the study parameter, replaces once and returns true',
    and(eq(f.did('yes'),consume),eq(f.did('no'),not(consume)),eq(f.did('delete'),consume),eq(f.did('replace'),consume),f.once('replace')));
  const preview=fn(root,'preview'),expr=local(preview,'article').initializer,read=t.bool('readingPath'),known=t.bool('knownTitle');
  assert.equal(preview.body.statements.length,4);assert.equal(expr.whenTrue.getText(),'r.read');assert.equal(expr.whenFalse.getText(),'null');
  const selected=predicate(expr.condition,{'r.read':flag(read),"titles.has(r.read.split('#')[0])":flag(known),'plain()':flag(plain)});
  assert.equal(call(preview,'openingNote').getText(),"openingNote(article?.split('#')[0] ?? '')");
  assert.equal(call(preview,'station.previewRead').getText(),'station.previewRead(r.id, article)');
  assert.equal(preview.body.statements[3].expression.left.getText(),'document.title');
  t.prove('Only a known reader target in station mode can become a preview',eq(selected,and(read,known,not(plain))));
  source.account(t,preview,'preview','control',{notes:'Verifies eligibility and the exact preview arguments. The title text and UI rendering are external.'});
  const model=t.bool('modelLink'),surface=t.bool('isModel'),path=t.bool('matchesPath'),previous=t.bool('hasSavedStop'),name=t.bool('matchesName');
  const pick=call(fn(root,'reconcile'),'station.picks.get().find').arguments[0];
  const eligible=predicate(pick.body,{model:flag(model),"p.surface === 'model'":flag(surface),"p.path === '/portfolio/' + model + '/'":flag(path),
    previous:flag(previous),'p.name === previous':flag(name)});
  t.prove('Reconciliation selects a matching model surface or, without a model, the matching saved stop',
    eq(eligible,ite(model,and(surface,path),and(previous,name))));
  const arrive=fn(root,'enterRoom'),target=call(arrive,'station.picks.get().find').arguments[0];
  const hasKey=t.bool('hasChoiceOrTarget'),alias=t.bool('pathMatchesKey');
  const matches=predicate(target.body,{key:flag(hasKey),'item.name === key':flag(name),"item.path?.split('/')[2] === key":flag(alias),
    'item.name === previous':flag(previous)});
  t.prove('The arrival pick uses a name or URL segment for an explicit key and the prior stop otherwise',
    eq(matches,ite(hasKey,or(name,alias),previous)));
  for(const [node,label] of [[pick,'matchRestoredPick'],[target,'matchArrivalPick']])
    source.account(t,node,label,'body',{notes:'The predicate covers an arbitrary candidate in the source find operation. URL partition and name equality are inputs.'});
  const cb=call(arrive,'requestAnimationFrame').arguments[0];
  const selector=local(cb,'selector').initializer;
  assert.equal(cb.body.statements.length,3);
  const [a,b,c]=[selector,selector.whenFalse,selector.whenFalse.whenFalse];
  const found=t.bool('foundPick'),stop=t.bool('focusedStop'),chosen=t.bool('chosen');
  const selection=lower(a,{'arrival.stop':flag(stop),previous:flag(previous),pick:flag(found),'arrival.chosen':flag(chosen),
    [a.whenTrue.getText()]:num(1),[b.whenTrue.getText()]:num(2),[c.whenTrue.getText()]:num(3),[c.whenFalse.getText()]:num(4)});
  assert.equal(cb.body.statements[2].getText(),'next?.focus({ preventScroll: true });');
  t.prove('Scheduled focus prioritizes a specific stop, then a saved study, an unchosen pick and finally Back',
    eq(selection.code,ite(stop,1,ite(previous,2,ite(and(found,not(chosen)),3,4)))));
  source.account(t,cb,'restoreFocus','control',{notes:'Checks selector priority on animation-frame delivery. DOM availability and validity after a later navigation remain assumptions.'});
  return t;
}

export function sync(source){
  const root=fn(source.tree(bootFile),'boot');
  return [syncAddress(source,root),remember(source,root),study(source,root)];
}
