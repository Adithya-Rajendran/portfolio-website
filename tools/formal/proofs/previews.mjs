// Poster cache decisions, image readiness, first article dispatch and pre-engine navigation.
import assert from 'node:assert/strict';
import { ts, fn, call, local, all } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment } from '../lib/control.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { num, flag, predicate } from '../lib/translate.mjs';
import { transitFile } from './ownership.mjs';

function actions(flow,list) {
  let count=0;
  flow.action=(stmt,pc,row)=>{
    const [effect,expected]=list[count++];
    const text=ts.isExpressionStatement(stmt)?stmt.expression.getText():stmt.getText();
    assert.equal(text,expected,flow.name+' / '+effect);
    row.effect=effect;
    flow.emit(effect,pc);
    return outcome(pc);
  };
  return ()=>assert.equal(count,list.length);
}
function cache(source,tree){
  const t=new Theory('posters','Arrival picture cache and image event dispatch');
  const prepare=fn(tree,'prepare'),anticipate=fn(tree,'anticipate'),listen=fn(tree,'listen'),poster=fn(tree,'poster');
  const current=t.int('cachedRoom'),id=t.int('room'),old=t.int('cachedSlug'),slug=t.int('slug');
  const saver=t.bool('dataSaver'),limited=t.bool('networkIs2gOr3g'),slow=t.bool('networkIs2g');
  t.assume(between(id,1,7),between(current,0,6),between(old,0,6),between(slug,0,6),implies(slow,limited));
  const supplied=t.bool('hasId'),allowed=between(id,1,6);
  const a=new Flow(t,source,anticipate,'anticipate',{id:flag(supplied),'navigator.connection?.saveData':flag(saver),
    "/[23]g/.test(navigator.connection?.effectiveType ?? '')":flag(limited)});
  const end=actions(a,[['warm','prepare(id)']]);
  a.run('control','Connection classification and presence are inputs. A prepared ID is validated separately.');end();
  t.prove('Background preview requests require an ID, data saving off and a network outside 2g and 3g',
    eq(a.did('warm'),and(supplied,not(saver),not(limited))));
  const f=new Flow(t,source,prepare,'prepare',{'Object.hasOwn(rooms, id)':flag(allowed),'preview?.dataset.room':num(current),
    'preview.dataset.model':num(old),id:num(id),slug:num(slug),room:num(current),key:num(old)});
  f.action=(n,pc,row)=>{
    const e=expression(n);
    if(ts.isCallExpression(e)){assert.equal(e.getText(),'preview?.replaceChildren()');row.effect='clear existing';}
    else{
      assert.equal(e.getText(),'preview = poster(id, slug)');row.effect='create';
      f.set('room',num(id),pc);f.set('key',num(slug),pc);
    }
    f.emit(row.effect,pc);return outcome(pc);
  };
  f.run('control','A poster records the supplied room. The model slot matches a recognized project exhibit, or is absent for an unselected room. For a new poster the symbolic key denotes the request.');
  const make=and(allowed,or(ne(current,id),ne(old,slug)));
  t.prove('The cache is replaced exactly on a valid room or model mismatch',
    and(eq(f.did('create'),make),eq(f.did('clear existing'),make),f.once('create')));
  t.prove('A valid request matches the previous key or supplies both arguments of a fresh poster',
    implies(allowed,and(eq(f.get('room'),id),eq(f.get('key'),slug))));
  const complete=t.bool('complete'),width=t.bool('naturalWidth'),url=t.bool('hasCurrentSrc'),model=t.bool('isModel');
  const l=new Flow(t,source,listen,'listen',{'image.complete':flag(complete),'image.currentSrc':flag(url),'image.naturalWidth':flag(width)});
  const listeners=actions(l,[['image',"const image = picture.querySelector('img')!;"],['define ready',local(listen,'ready').parent.parent.getText()],
    ['define absent',local(listen,'absent').parent.parent.getText()],['ready','ready()'],['absent','absent()'],
    ['watch load',"image.addEventListener('load', ready, { once: true })"],['watch error',"image.addEventListener('error', absent, { once: true })"]]);
  l.returned=(expr,pc)=>{assert.equal(expr.getText(),'picture');l.emit('out',pc);};
  l.run('control','The picture contains the image created by poster. Readiness is sampled at the call. The browser controls future events.');listeners();
  const resolved=and(complete,url);
  t.prove('A completed picture with a source is classified exclusively by intrinsic width',
    and(eq(l.did('ready'),and(resolved,width)),eq(l.did('absent'),and(resolved,not(width)))));
  t.prove('Unresolved images subscribe to both one-time handlers and every path returns the picture',
    and(eq(l.did('watch load'),not(resolved)),eq(l.did('watch error'),not(resolved)),l.did('out')));
  const ready=local(listen,'ready').initializer,absent=local(listen,'absent').initializer;
  const r=new Flow(t,source,ready,'pictureReady',{'picture.dataset.model':flag(model)});
  const finish=actions(r,[['show',"picture.toggleAttribute('data-ready', true)"],['show model',"image.classList.add('ready')"]]);
  r.run('control','Assumes normal completion of attribute operations.');finish();
  t.prove('The ready callback exposes every picture and marks only model images with the ready class',
    and(r.did('show'),eq(r.did('show model'),model)));
  assert.equal(absent.body.getText(),"picture.toggleAttribute('data-unavailable', true)");
  source.account(t,absent,'pictureAbsent','shape',{notes:'A single missing-picture attribute write.'});
  const n=t.int('sourceCount'),i=t.int('sourcePrefix');
  t.assume(between(i,0,n));
  const p=new Flow(t,source,poster,'poster',{model:flag(model),'navigator.connection?.saveData':flag(saver),
    "/2g/.test(navigator.connection?.effectiveType || '')":flag(slow),saver:flag(false),
    "'sync'":num(1),"'async'":num(2),'image.decoding':num(0),count:num(i),appended:flag(false)});
  const sequence=['const picture = document.createElement(\'picture\');','const { model, sources, fallback } = pictures(id, slug, saver);',
    'picture.dataset.room = id','picture.dataset.model = slug',"picture.append(Object.assign(document.createElement('source'), attrs))",
    "const image = document.createElement('img');","image.alt = ''","image.fetchPriority = 'high'","image.className = 'arrival-model'",
    'picture.append(image)','image.src = fallback'];
  let index=0;
  p.action=(stmt,pc,row)=>{
    if(ts.isForOfStatement(stmt)){
      assert.equal(stmt.expression.getText(),'sources');assert.equal(stmt.initializer.getText(),'const attrs');
      const [body,skip]=p.condition(pc,op('<',i,n),stmt,'next media source');
      const step=p.walk(stmt.statement,body);
      assert.deepEqual(step,outcome(body));row.effect='iterate media sources';return outcome(or(skip,step.next));
    }
    const text=ts.isExpressionStatement(stmt)?stmt.expression.getText():stmt.getText();
    if(ts.isVariableStatement(stmt)&&stmt.declarationList.declarations[0].name.getText()==='saver'){
      p.set('saver',flag(p.test(local(stmt,'saver').initializer)),pc);
    }else if(text.startsWith('image.decoding =')){
      const [key,rhs]=assignment(expression(stmt));p.set(key,p.read(rhs),pc);
    }else{
      assert.equal(text,sequence[index++]);
      if(text.startsWith('picture.append(Object'))p.set('count',num(op('+',p.get('count'),1)),pc);
      if(text==='picture.append(image)')p.set('appended',flag(true),pc);
    }
    row.effect=text;p.emit(text,pc,{inserted:p.get('appended')});return outcome(pc);
  };
  p.returned=(e,pc)=>{assert.equal(e.getText(),'listen(picture)');p.emit('listen',pc);};
  p.run('control','An arbitrary prefix of the finite picture source list is modeled. The picture registry result is an input.');assert.equal(index,sequence.length);
  t.prove('The saver parameter is selected on data saving or a 2g-class connection',eq(p.get('saver'),or(saver,slow)));
  t.prove('Only model pictures receive a model key, a model class and synchronous image decoding',
    and(eq(p.did(sequence[3]),model),eq(p.did(sequence[8]),model),eq(p.get('image.decoding'),ite(model,1,2))));
  t.prove('The media prefix adds one source while any remain and stops at the exact source count',
    and(eq(p.get('count'),ite(op('<',i,n),op('+',i,1),i)),between(p.get('count'),0,n)));
  t.prove('The fallback is assigned after insertion and the new picture enters readiness handling',
    and(p.did(sequence[10]),p.calls(sequence[10])[0].data.inserted,p.did('listen')));
  return t;
}

function travel(source,tree){
  const t=new Theory('preview-links','First article status, browser history and travel handoff');
  const note=fn(tree,'openingNote'),door=fn(tree,'throughDoor'),connect=fn(tree,'connectDoors');
  const restore=local(tree,'restorePreview').initializer;
  const exists=t.bool('present'),article=t.bool('matchesArticlePath'),old=t.bool('oldArticle'),matches=t.bool('samePath'),active=t.bool('engineTravel');
  const first=t.bool('isFirstPath');
  t.assume(implies(matches,old));
  const f=new Flow(t,source,note,'openingNote',{deck:flag(exists),article:flag(article),'old?.dataset.path':num(ite(matches,1,0)),path:num(1),travel:flag(active)});
  const isArticle=local(note,'article').initializer;
  assert.equal(isArticle.getText(),'/^\\/(?:portfolio|blog)\\/[^/]+\\/$/.test(path)');
  const list=[['get deck',"const deck = document.getElementById('transit');"],['classify',local(note,'article').parent.parent.getText()],
    ['reading',"deck.toggleAttribute('data-reading', article)"],['get old',"const old = deck.querySelector<HTMLElement>('.opening-article, .first-article');"],
    ['remove','old?.remove()'],['remove','old?.remove()'],['status',"const status = document.createElement('span');"],
    ['class',"status.className = 'opening-article'"],['path','status.dataset.path = path'],['role',"status.role = 'status'"],
    ['text',"status.textContent = path.startsWith('/blog/') ? 'Opening field note…' : 'Opening project…'"],['append','deck.append(status)'],
    ['start',"void import('./reading.ts').then(({ startArticle }) => startArticle(status, path, throughDoor)).catch(() => {})"]];
  const done=actions(f,list);
  f.run('control','Path grammar is a single regular-expression classification. Optional removal is modeled at the call site. Import completion is external.');done();
  const fresh=and(exists,article,not(matches));
  t.prove('Opening status appears exactly for a new article path on an existing deck',
    and(eq(f.did('append'),fresh),eq(f.did('path'),fresh),eq(f.did('reading'),exists)));
  t.prove('A matching article survives, and obsolete content receives at most one removal request',
    and(eq(f.did('remove'),and(exists,or(not(article),not(matches)))),f.once('remove')));
  t.prove('Only a fresh status before travel handoff starts the first article import',eq(f.did('start'),and(fresh,not(active))));
  const d=new Flow(t,source,door,'throughDoor',{travel:flag(active),pathname:num(ite(first,1,2)),FIRST_PATH:num(1),
    [isArticle.getText().replace('(path)','(pathname)')]:flag(article)});
  const dispatch=actions(d,[['link','const { pathname, hash } = link;'],
    ['preload',"void import('../app/reader/views.ts').then(({ viewFor }) => viewFor(pathname)).catch(() => {})"],
    ['query','const query = new URLSearchParams(location.search);'],['delete try',"query.delete('try')"],['delete model',"query.delete('model')"],
    ['build',"const url = pathname + (query.size ? '?' + query : '') + hash;"],['push','stationHistory().set({ value: url, replace: false })'],
    ['watch',"addEventListener('popstate', restorePreview)"],['preview','restorePreview()']]);
  d.returned=(value,pc)=>{assert.equal(value.getText(),'travel(pathname, hash)');d.emit('travel',pc);};
  d.run('control','Links supply an absolute pathname and serialized hash. The URLSearchParams contract and stationHistory operations are checked separately.');dispatch();
  t.prove('Travel handoff and preview history pushes are mutually exclusive and exhaustive',
    and(eq(d.did('travel'),active),eq(d.did('push'),not(active))));
  t.prove('Only a noninitial article with connected travel is prefetched',
    eq(d.did('preload'),and(active,not(first),article)));
  t.prove('Preview navigation requests removal of both model parameters, writes, observes Back and redraws once',
    and(...['delete try','delete model','push','watch','preview'].map(n=>and(eq(d.did(n),not(active)),d.once(n)))));
  const c=new Flow(t,source,connect,'connectDoors');
  const detach=actions(c,[['remove',"removeEventListener('popstate', restorePreview)"],['activate','travel = enter']]);
  c.run('control','Browser event registration uses the same callback identity.');detach();
  const r=new Flow(t,source,restore,'restorePreview');
  const redraw=actions(r,[['transit','transit()'],['note','openingNote(location.pathname)']]);
  r.run('control','Preview restoration is synchronous.');redraw();
  t.prove('Pre-handoff navigation redraws both parts and connecting travel requests removal of the same listener',
    and(implies(d.did('preview'),and(r.did('transit'),r.did('note'))),c.did('remove'),c.did('activate')));
  for(const [parent,name] of [[note,'firstArticle'],[door,'preloadView']]){
    const callbacks=all(parent,ts.isArrowFunction);
    assert.equal(callbacks.length,2);
    for(const [i,n] of callbacks.entries())source.account(t,n,name+(i?'Error':'Loaded'),'shape',
      {notes:i?'The import failure is ignored.':'Direct import continuation with the original path, checked as part of its caller.'});
  }
  const cabin=fn(tree,'cabin'),cmp=call(cabin,'Object.keys(rooms).find').arguments[0];
  const route=t.int('requestedRoute'),room=t.int('registryRoute');
  const match=predicate(cmp.body,{'rooms[key][3]':num(room),route:num(route)});
  t.prove('Cabin matching compares the registry path against the route segment',eq(match,eq(room,route)));
  source.account(t,cmp,'matchCabin','body',{notes:'Equality classes of the route segment and fourth room code. Registry paths are exercised separately.'});
  return t;
}

export function previews(source) {
  const tree=source.tree(transitFile);
  return [cache(source,tree),travel(source,tree)];
}
