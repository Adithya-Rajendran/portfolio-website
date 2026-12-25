// Station preview ownership, synchronous publication, selection, landing and delayed guide setup.
import assert from 'node:assert/strict';
import { fn, local, one, call, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment, effectValue } from '../lib/control.mjs';
import { Theory, and, or, eq, ne, not, between, ite, implies } from '../lib/logic.mjs';
import { num, flag } from '../lib/translate.mjs';
import { transitFile } from './ownership.mjs';

const study="new URLSearchParams(where.search).get('try')";
const lifecycle='Assumes stable DOM lookups, nonthrowing and nonreentrant cleanup, and a successful poster or cached preview for a valid room. Room values 1–6 are registered, 0 is absent and 7 is invalid.';
function select(source,start){
  const t=new Theory('selection','Model choices, study permissions and URL cleanup');
  const select=local(start,'choose').initializer,selected=fn(source.tree(transitFile),'selectedModel');
  const key=t.int('key'),old=t.int('previousChoice'),was=t.bool('studyMode'),project=t.bool('inProjects');
  const initial=t.bool('openedOnModel'),picture=t.bool('hasRoomPicture'),linked=t.bool('currentHasLink'),scene=t.int('sceneModel');
  t.assume(between(key,0,6),between(old,0,6),between(scene,0,6));
  const f=new Flow(t,source,select,'choose',{
    key:num(key),'trip.chosen':num(old),'trip.study':flag(was),id:num(ite(project,2,1)),"'projects'":num(2),
    selected:flag(initial),"deck.querySelector('picture:not([data-model], [data-previous])')":flag(picture),
    'linkedModel(location.pathname, location.search)':flag(linked),'scene.dataset.model':num(scene),scene:num(1),'poster(id, key)':num(2),out:num(0),
  });
  f.action=(stmt,pc,row)=>{
    const mark=name=>{f.emit(name,pc);row.effect=name;};
    if(ts.isVariableStatement(stmt)){assert.equal(stmt.getText(),'const url = new URL(location.href);');mark('copy');}
    else {
      const e=expression(stmt);
      if(ts.isBinaryExpression(e)){
        const [lhs,rhs]=assignment(e);assert(['trip.chosen','trip.study'].includes(lhs));f.set(lhs,f.read(rhs),pc);mark(lhs);
      }else{
        assert(['deck.prepend(poster(id))',"url.searchParams.delete('model')","url.searchParams.delete('try')",'replaceLocation(url)'].includes(e.getText()));
        mark(e.getText());
      }
    }
    return outcome(pc);
  };
  f.returned=(e,pc,row)=>{row.effect='select preview';f.set('out',f.read(e),pc);};
  f.run('control','One guide invocation for its captured trip. Key 0 represents no selection. DOM and URL operations are recorded as requested effects. No assumption that the captured trip is still current.');
  const insert=and(project,eq(key,0),initial,not(picture)),cleanup=and(insert,linked);
  t.prove('Changing a model clears study permission and preserving the choice retains the old setting',
    and(eq(f.get('trip.study'),and(was,eq(old,key))),eq(f.get('trip.chosen'),key)));
  t.prove('Returning to the base room inserts a missing room picture only for an initial project model',
    eq(f.did('deck.prepend(poster(id))'),insert));
  t.prove('Removing model parameters and replacing location require a linked model and the new base picture',
    and(...['copy',"url.searchParams.delete('model')","url.searchParams.delete('try')",'replaceLocation(url)'].map(n=>eq(f.did(n),cleanup))));
  t.prove('Only a selected project yields an image and only a matching scene can be reused',
    eq(f.get('out'),ite(and(project,ne(key,0)),ite(eq(key,scene),1,2),0)));
  const room=t.int('currentRoom'),choice=t.int('chosenModel'),mode=t.bool('currentStudy');
  t.assume(between(room,0,6),between(choice,0,6),implies(eq(room,0),eq(choice,0)));
  const valid=between(choice,1,5);
  const g=new Flow(t,source,selected,'selectedModel',{
    'current?.room':num(room),"'projects'":num(2),'current.chosen':num(choice),model:flag(valid),'current.study':flag(mode),
  });
  g.action=(n,pc,row)=>{assert.equal(n.getText(),'const model = exhibit(current.chosen);');row.effect='lookup';g.emit('lookup',pc);return outcome(pc);};
  g.returned=(e,pc,row)=>{
    assert.equal(effectValue(e,'model').getText(),'model');
    row.effect='return selection';g.emit('model',pc,{study:g.read(effectValue(e,'study')).code});
  };
  g.run('control','The registry membership classes follow the locations proof. Choice 6 represents an unknown slug.');
  const offer=g.calls('model')[0];
  t.prove('Exhibit lookup is restricted to a nonempty choice in Projects',
    eq(g.did('lookup'),and(eq(room,2),ne(choice,0))));
  t.prove('A returned selection requires a real model and preserves the trip study flag',
    and(eq(offer.pc,and(eq(room,2),valid)),implies(offer.pc,eq(offer.data.study,mode))));
  return t;
}

function landing(source,node){
  const t=new Theory('landing','Trip consumption and landing metadata');
  const current=t.int('tripRoom'),dest=t.int('destination'),focus=t.bool('hasFocus'),el=t.bool('element');
  const target=t.int('targetValue'),stop=t.int('stopValue'),model=t.int('choice');
  t.assume(between(current,0,6),between(dest,1,6),between(model,0,6));
  const f=new Flow(t,source,node,'land',{current:num(current),room:num(dest),'trip?.room':num(current),null:num(0),undefined:num(0),
    "document.activeElement?.closest('.arrival-pins, .arrival-selection')":flag(focus),'document.activeElement instanceof HTMLElement':flag(el),
    'document.activeElement.dataset.target':num(target),'document.activeElement.dataset.stop':num(stop),'trip.chosen':num(model),
    focus:flag(false),target:num(0),stop:num(0)});
  f.action=(stmt,pc,row)=>{
    if(ts.isVariableStatement(stmt)){
      assert.equal(stmt.declarationList.declarations.length,1);
      const decl=stmt.declarationList.declarations[0],name=decl.name.getText();
      if(name==='trip')assert.equal(decl.initializer.getText(),'current');
      else f.set(name,f.read(decl.initializer),pc);
      row.effect=name;
    }else{
      const e=expression(stmt);
      if(ts.isBinaryExpression(e)){
        const [key,rhs]=assignment(e);assert.equal(key,'current');f.set(key,f.read(rhs),pc);row.effect='consume';
      }else{
        assert(["openingNote('')","trip.clear?.()","document.getElementById('transit')?.setAttribute('aria-hidden', 'true')"].includes(e.getText()));
        row.effect=e.getText();f.emit(row.effect,pc,{current:f.get('current')});
      }
    }
    return outcome(pc);
  };
  f.returned=(e,pc,row)=>{
    if(e.kind===ts.SyntaxKind.NullKeyword){row.effect='no match';f.emit('miss',pc);return;}
    row.effect='landing data';
    f.emit('hit',pc,Object.fromEntries(['chosen','focus','target','stop'].map(k=>[k,f.read(effectValue(e,k)).code])));
  };
  f.run('control','Checks ownership before requesting effects and captures the active element metadata after openingNote. Clear and hide are optional if a callback or element is absent.');
  const hit=eq(current,dest),eligible=and(focus,el),returned=f.calls('hit')[0].data;
  t.prove('Landing on a different or absent trip preserves ownership and returns null',
    and(eq(f.did('hit'),hit),eq(f.did('miss'),not(hit)),eq(f.get('current'),ite(hit,0,current))));
  const actions=f.effects.filter(e=>!['miss','hit'].includes(e.name));assert.equal(actions.length,3);
  t.prove('The owner is released before every landing cleanup and mismatched trips cause no cleanup',
    and(...actions.map(e=>and(eq(e.pc,hit),implies(e.pc,eq(e.data.current,0))))));
  t.prove('A landing returns the trip choice and only exposes target and stop from a focused element',
    implies(hit,and(eq(returned.chosen,model),eq(returned.focus,focus),eq(returned.target,ite(eligible,target,0)),eq(returned.stop,ite(eligible,stop,0)))));
  t.cover('A valid focused landing can preserve both attributes',and(hit,eligible,ne(target,0),ne(stop,0)));
  return t;
}

function activate(source,root){
  const t=new Theory('transit','Preview replacement, matching selections and guide installation');
  const id=t.int('requestedRoom'),previous=t.int('displayedRoom'),old=t.int('oldChoice'),link=t.int('linkedChoice');
  const deck=t.bool('deckPresent'),reset=t.bool('reset'),exists=t.bool('tripPresent'),before=t.bool('wasStudying'),attempt=t.bool('requestStudy');
  const travel=t.bool('travelInstalled'),page=t.bool('hasArticle'),disabled=t.bool('labelsDisabled');
  const first=eq(previous,0),project=eq(id,2),selected=ite(project,link,0),valid=between(id,1,6);
  const has=t.bool('hasInitialPicture'),initialRoom=t.int('initialRoom'),initialModel=t.int('initialModel');
  const cached=t.bool('alreadyCached'),oldPicture=t.bool('hasEarlierPicture'),bio=t.bool('hasBio');
  t.assume(between(id,1,7),between(previous,0,6),between(old,0,6),between(link,0,5),between(initialRoom,1,6),between(initialModel,0,6),
    implies(not(exists),eq(old,0)));
  const f=new Flow(t,source,root,'transit',{
    id:num(id),"'projects'":num(2),"'lobby'":num(1),undefined:num(0),"'1'":num(1),deck:flag(deck),
    'Object.hasOwn(rooms, id)':flag(valid),'linkedModel(where.pathname, where.search)':num(link),selected:num(0),
    reset:flag(reset),'deck.dataset.room':num(previous),'current?.chosen':num(old),'current.study':flag(before),
    [study]:num(ite(attempt,1,0)),first:flag(false),'label instanceof HTMLAnchorElement':flag(ne(id,1)),
    initial:flag(and(first,has)),'initial.dataset.room':num(initialRoom),'initial.dataset.model':num(initialModel),
    previous:flag(and(not(first),oldPicture)),bio:flag(and(first,eq(id,1),bio)),travel:flag(travel),
    "document.querySelector('#page article.post')":flag(page),"html.hasAttribute('data-no-labels')":flag(disabled),
    owner:flag(exists),choice:num(old),mounted:flag(false),cached:flag(cached),
  });
  const locals=['deck','previous','[number, name]','code','title','label','initial','scene','bio','choose','html'];
  const props=['code.textContent','title.textContent','label.href','label.title','label.className'];
  const calls=['current?.clear','deck.toggleAttribute','deck.removeAttribute','label.setAttribute','label.addEventListener',
    'label.append','prepare','scene.setAttribute','previous.toggleAttribute','previous.removeAttribute','deck.replaceChildren',
    'deck.setAttribute','deck.append','openingNote'];
  let trip;
  f.action=(n,pc,row)=>{
    const mark=(key,data={})=>{row.effect=key;f.emit(key,pc,data);};
    if(ts.isVariableStatement(n)){
      assert.equal(n.declarationList.declarations.length,1);
      const d=n.declarationList.declarations[0],key=d.name.getText(),value=d.initializer;
      mark('bind '+key);
      if(key==='selected'||key==='first')f.set(key,f.read(value),pc);
      else if(key==='trip'){
        assert.equal(effectValue(value,'room').getText(),'id');
        assert.equal(effectValue(value,'chosen').getText(),'selected ?? null');
        trip=f.read(effectValue(value,'study'));
      }else {
        assert(locals.includes(key),'Unexpected preview variable '+key);
        if(key==='label')assert.equal(value.getText(),"document.createElement(id === 'lobby' ? 'div' : 'a')");
        if(key==='scene'){assert.equal(value.getText(),'preview!');mark('scene',{cached:f.get('cached')});}
      }
      return outcome(pc);
    }
    const e=expression(n);
    if(ts.isVoidExpression(e)){
      assert(e.expression.getText().startsWith("import('./guidance.ts').then("));mark('request guide',{mounted:f.get('mounted')});
    }else if(ts.isBinaryExpression(e)){
      const [key,value]=assignment(e);
      if(key==='current.study'||key==='deck.dataset.room'){mark(key);f.set(key,f.read(value),pc);}
      else if(key==='current'){
        assert.equal(value.getText(),'trip');mark('install');f.set('owner',flag(true),pc);
        f.set('choice',f.vars.selected,pc);f.set('current.study',trip,pc);
      }else if(key==='preview'){
        if(value.kind===ts.SyntaxKind.NullKeyword){mark('consume preview');f.set('cached',flag(false),pc);}
        else {assert.equal(value.getText(),'listen(initial)');mark('reuse');f.set('cached',flag(true),pc);}
      }else {assert(props.includes(key));mark(key);}
    }else{
      assert(ts.isCallExpression(e));const name=e.expression.getText();assert(calls.includes(name),name);
      mark(name);
      if(name==='prepare'){assert.equal(e.getText(),'prepare(id, selected)');f.set('cached',flag(true),pc);}
      if(name==='deck.replaceChildren')f.set('mounted',flag(true),pc);
    }
    return outcome(pc);
  };
  f.run('control',lifecycle);
  const eligible=and(deck,valid),same=and(eligible,eq(id,previous),not(reset));
  const keep=and(same,or(eq(selected,0),eq(old,selected))),install=and(eligible,not(keep));
  const modify=and(keep,ne(selected,0));
  t.prove('Invalid destinations, missing decks and retained previews cannot replace the displayed trip',
    and(eq(f.did('install'),install),eq(f.get('owner'),or(exists,install)),eq(f.get('deck.dataset.room'),ite(install,id,previous))));
  t.prove('A retained matching selection updates study mode and a new trip derives it from the linked request',
    and(eq(f.did('current.study'),modify),eq(f.get('current.study'),ite(install,and(ne(selected,0),attempt),ite(modify,attempt,before))),
      eq(f.get('choice'),ite(install,selected,old))));
  t.prove('The optional cleanup statement, cache preparation, consumption and deck replacement accompany each new trip exactly once',
    and(...['current?.clear','prepare','consume preview','deck.replaceChildren'].map(k=>and(eq(f.did(k),install),f.once(k)))));
  t.prove('The preview is ready at scene capture and is then removed from the temporary slot',
    and(eq(f.did('scene'),install),implies(install,f.calls('scene')[0].data.cached),eq(f.get('cached'),and(cached,not(install)))));
  t.prove('A prerendered initial picture is reused only for the same model and destination',
    eq(f.did('reuse'),and(install,first,has,eq(initialRoom,id),eq(initialModel,selected))));
  t.prove('The first-arrival article, biography, previous image and lobby link follow their independent conditions',
    and(eq(f.did('openingNote'),and(install,first,not(travel),page)),eq(f.did('deck.append'),and(install,first,eq(id,1),bio)),
      eq(f.did('previous.toggleAttribute'),and(install,not(first),oldPicture)),eq(f.did('label.addEventListener'),and(install,ne(id,1)))));
  t.prove('Guide loading requires an installed visible preview with labels enabled',
    and(eq(f.did('request guide'),and(install,not(disabled))),implies(f.did('request guide'),f.calls('request guide')[0].data.mounted)));
  t.cover('A forced reset can replace an otherwise identical preview',and(install,reset,eq(id,previous),eq(old,selected)));
  t.cover('Requesting the displayed room without a selection can retain a previous choice',and(keep,ne(old,0),eq(selected,0)));
  return t;
}

function callbacks(source,root){
  const t=new Theory('preview-input','Preview click interception and guide ownership after import');
  const click=call(root,'label.addEventListener');
  assert.equal(click.arguments[0].text,'click');
  const then=one(root,n=>ts.isArrowFunction(n)&&n.parameters[0]?.name.getText()==='{ guide }','guide continuation');
  const rejected=one(root,n=>ts.isArrowFunction(n)&&!n.parameters.length,'guide rejection');
  assert.equal(rejected.body.getText(),'{}');
  source.account(t,rejected,'ignoreGuideRejection','shape',{notes:'The empty catch callback has no effects.'});
  const state=t.bool('currentTrip'),station=t.bool('station');
  const mods=['defaultPrevented','button','ctrlKey','shiftKey','altKey','metaKey'].map(k=>['event.'+k,t.bool(k)]);
  const allow=not(or(...mods.map(([,v])=>v)));
  for(const [node,name,env,calls,ready] of [
    [then,'installGuide',{trip:num(1),current:num(ite(state,1,0)),"html.classList.contains('station')":flag(station)},
      ['trip.clear = guide(deck, id, choose, selected, throughDoor)'],and(state,station)],
    [click.arguments[1],'lobbyClick',Object.fromEntries(mods.map(([k,v])=>[k,flag(v)])),['event.preventDefault()','throughDoor(label)'],allow],
  ]){
    const f=new Flow(t,source,node,name,env);
    f.action=(n,pc,row)=>{row.effect=expression(n).getText();f.emit(row.effect,pc);return outcome(pc);};
    f.run('control','One event or import completion. External guide and travel calls are assumed to return normally.');
    assert.deepEqual(f.effects.map(e=>e.name),calls);
    t.prove(name+' runs its complete action sequence exactly on eligible events',
      and(...calls.map(k=>and(eq(f.did(k),ready),f.once(k)))));
  }
  return t;
}

export function transit(source){
  const tree=source.tree(transitFile),root=fn(tree,'transit');
  return [activate(source,root),select(source,root),landing(source,fn(tree,'land')),callbacks(source,root)];
}
