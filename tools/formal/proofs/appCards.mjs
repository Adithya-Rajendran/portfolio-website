// The stops menu, the room description and the station card: what each shows, what its keys and clicks do and what the
import assert from 'node:assert/strict';
import { ts, fn, local, one, all, fragment, parse } from '../lib/source.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite } from '../lib/logic.mjs';
import { guarded } from '../lib/guarded.mjs';
import { RENDERER, createView, serverView, serverElements, sdkSource, translation, text, kids, settle, importOf, jsxTags, jsxTag, jsxAttr, jsxKids, decimal } from '../lib/ui-components.mjs';
import { value, test, node, result, unwrap, pick, like, tpl, lit, Id, NONE, pinImports, shielded, component } from '../lib/ovl-kit.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';
import { bool, attempt, both, domBuild, styleFiles, styleRules, styled, sheetsOf, matches, mayMatch, select, chain, hostsAround, staticPath, scriptWords, selectorTerm, attribute, descendants, childElements,
  documentOf, onPage, textOf, sdkMenu, presence, MISSING, kid, attr, field, isNull, keysOf, did, once, data, order, recorder, act, sum, record } from '../lib/crd-kit.mjs';

const MENU='src/app/ui/Menu.tsx',STOPS='src/app/components/Stops.tsx',BAR_TEST='src/app/components/Bar.test.tsx',FACTS='src/app/components/Facts.tsx',CARD='src/app/components/StationCard.tsx';
const BAR='src/app/components/Bar.tsx',INSPECT='src/app/components/InspectBar.tsx',HOLOGRAM='src/app/components/Hologram.tsx';
const STATION='src/app/state/station.ts',PAGE='src/app/state/page.ts',HINT='src/app/components/Hint.tsx',TOOLBAR='src/app/ui/Toolbar.tsx';
const HUD_TEST='src/app/components/Hud.test.tsx',DIRECTORY='src/app/components/Directory.tsx',HUD='src/app/components/Hud.tsx',LIVE='src/content/live.js',DIRECTORY_CSS='src/styles/directory.css';
const POINTS='src/app/components/points.ts',PICKS='src/engine/room/picks.ts',LOCATIONS='src/content/locations.ts',DESIGN='station/design.json',STUDY='public/station/model.json',BAR_CSS='src/styles/bar.css',PLANS='src/pages/site/station.tsx';
const SDK_MENU='@ui-sdk/solid/menu';
const json=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const tagOf=n=>(ts.isJsxElement(n)?n.openingElement:n).tagName.getText();

const RUN='Every replay runs both outputs of the pinned Solid 2.0.3 compiler, the universal one and the DOM one that the site ships, with the browser build of solid-js 2.0.3 in a VM, and both must give the same result. Elements are recorded. The DOM output calls stand-ins for the helpers of @solidjs/web, with the pinned parse5 for its templates. ';
const CODES='Page strings, elements and functions are identity codes and literals have distinct codes, so a value that is changed on its way no longer equals the one passed in. ';
const REAL='The replay runs the pinned @ui-sdk/solid menu, compiled from the JSX that the package ships, with the pinned @ui-sdk/core. Element refs are not delivered to the core, so it takes its path for an environment without a document, which completes each opening and closing at once. Placement, typeahead, pointer grace and the focus moves of the SDK are outside the replay. ';
const PAGE_DOM='The page of the replay is a small document of recorded elements with containment, selectors, boxes, focus and the capture and bubble phases of an event. ';

function stopDoors(source){
  const doors=[];
  for(const room of Object.keys(JSON.parse(source.read('public/content.json')).rooms))
    for(const door of JSON.parse(source.read('assets-src/'+room+'/scene.json')).doors??[]){
      const ways=(door.stops??[['ENTER '+door.label,door.to??'']]).map(([label,to])=>({label,to:to??''}));
      if(ways.length>1)doors.push({room,door:door.label,ways});
    }
  return doors;
}
function menuPage(source,dom,{label='3 STOPS  ▾',entries=[],before=[],after=[],stubs=sdkMenu,others={},make:mounted}={}){
  const errors=[],actions=[],shown=[],doc=documentOf(),globals={document:doc},modules={...others},parts={};
  const view=createView(source,{modules,sdk:{[SDK_MENU]:parts},globals}),host=modules[RENDERER]=onPage(view.renderer,doc);
  Object.assign(parts,stubs(host));
  const make=x=>doc.element(x.tag,x.props,x.children??[],{rects:x.rects??1});
  const page={doc,errors,actions,shown,view,before:before.map(make),after:after.map(make)};
  const out=shielded(errors,()=>{
    const report={onAction:(...x)=>{actions.push(x);},onShown:(...x)=>{shown.push(x);}};
    if(dom)modules[MENU]=domBuild(source,MENU,host,spec=>spec===SDK_MENU?parts:view.load(spec),globals);
    const {Menu}=view.load(MENU);
    return view.mount(()=>mounted?mounted(view,Menu,report):Menu({label,entries,...report}));
  });
  shielded(errors,()=>view.flush());
  page.wrap=settle(out?.value)[0];
  const ways=doc.element('span',{id:'ways'},page.wrap?.kind==='element'?[page.wrap]:[]);
  doc.body.children.push(doc.element('div',{id:'inspectbar',class:'hologram detail'},[...page.before,ways]),...page.after);
  page.trigger=()=>page.wrap?.querySelector('[data-slot=menu-trigger]')??null;
  page.menu=()=>page.wrap?.querySelector('[role=menu]')??null;
  page.items=()=>page.wrap?.querySelectorAll('[role=menuitem]')??[];
  page.send=(target,event,options)=>shielded(errors,()=>{const e=doc.dispatch(target,event,options);view.flush();return e;});
  page.press=target=>page.send(target,{type:'click'});
  page.dispose=()=>shielded(errors,()=>out?.dispose());
  return page;
}
const entriesOf=ways=>ways.map(w=>({value:w.to,label:w.label+(w.to?'  →':'  ·  NOT YET OPEN'),disabled:!w.to}));

export function besideClaims(source){
  const tree=source.tree(MENU),m=fn(tree,'beside'),keep=one(m,n=>ts.isArrowFunction(n),'candidate filter');
  const choice=local(tree,'TABBABLE'),listed=local(m,'all').initializer,back=result(m);
  const t=new Theory('crd-menu-beside','Tab leaves the open stops menu for the nearest shown candidate outside it, on the chosen side of its trigger');
  const ctx=translation(t);
  const step=t.int('step'),wrapper=t.int('wrapper'),size=t.int('listSize');
  t.assume(or(eq(step,1),eq(step,'(- 1)')),op('>=',size,0));
  const names=['disabled','hidden','href','tabindex'];
  const element=name=>{
    const e={name,place:t.int(name+'Place'),tag:t.int(name+'Tag'),boxes:t.int(name+'Boxes'),inside:t.bool(name+'InWrapper'),rank:t.int(name+'Rank'),
      attrs:Object.fromEntries(names.map(k=>[k,{has:t.bool(name+'_'+k),code:t.int(name+'_'+k+'_value')}]))};
    t.assume(op('>=',e.place,1),op('>=',e.boxes,0),op('>=',e.rank,0));
    return e;
  };
  const from=element('trigger'),to=element('result'),other=element('other');
  source.review('Tab candidates of the stops menu',[choice.parent.parent],'efa6acaf59f78cefec8f33415d8a1a4b93fe31267271d20d2dbd26b3d383eaa8',[choice.initializer]);
  source.review('Element beside the stops menu',[m],'22a8e9d3134ce360369b8c9fb924d96f757a25b91228dcfa0a0cba03dbe90e5f',[listed,back]);
  source.review('Candidate filter beside the stops menu',[keep],'3380d38e1556858ee3d527b1a966879eab06304187be55e25741528a9bddc21a',[keep.body]);
  const loose=()=>t.bool(ctx.fresh('unmodelledTest'));
  const kept=x=>{
    const env={el:Id(x.place),from:Id(from.place),inside:Id(wrapper),'el.getClientRects().length':{sort:'Int',code:x.boxes}};
    const calls={'inside.contains':([a])=>({sort:'Bool',code:a?.sort==='Id'&&a.code===x.place?x.inside:loose()})};
    return attempt(()=>test(keep.body,env,{...ctx,calls}))??loose();
  };
  const candidate=x=>attempt(()=>selectorTerm(choice.initializer.text,x,ctx.lits))??loose();
  function members(expr){
    const e=unwrap(expr);
    if(ts.isArrayLiteralExpression(e)&&e.elements.length===1&&ts.isSpreadElement(e.elements[0]))return members(e.elements[0].expression);
    if(ts.isCallExpression(e)&&ts.isPropertyAccessExpression(e.expression)&&e.arguments.length===1){
      const name=e.expression.name.text,base=e.expression.expression;
      if(name==='filter'&&e.arguments[0]===keep){const inner=members(base);return x=>and(inner(x),x.kept);}
      if(name==='querySelectorAll'&&base.getText()==='document'&&e.arguments[0].getText()==='TABBABLE')return x=>x.candidate;
    }
    return ()=>loose();
  }
  const listing=members(listed);
  for(const x of [from,to,other]){
    x.candidate=t.bool(x.name+'IsCandidate',candidate(x));x.kept=t.bool(x.name+'IsKept',kept(x));
    x.member=t.bool(x.name+'IsListed',listing(x));
  }
  for(const a of [from,to,other]){
    t.assume(op('>=',size,op('+',a.rank,ite(a.member,1,0))));
    for(const b of [from,to,other])if(a!==b)t.assume(implies(op('<',a.place,b.place),op('>=',b.rank,op('+',a.rank,ite(a.member,1,0)))));
  }
  for(const [a,b] of [[from,to],[from,other],[to,other]])t.assume(implies(eq(a.place,b.place),and(eq(a.rank,b.rank),eq(a.tag,b.tag),eq(a.boxes,b.boxes),
    eq(a.inside,b.inside),...names.flatMap(k=>[eq(a.attrs[k].has,b.attrs[k].has),eq(a.attrs[k].code,b.attrs[k].code)]))));
  t.assume(op('>=',wrapper,1),ne(wrapper,from.place));
  const access=all(back,n=>ts.isElementAccessExpression(n)&&n.expression.getText()==='all')[0];
  const index=attempt(()=>sum(access.argumentExpression,{from:Id(from.place),inside:Id(wrapper),step:{sort:'Int',code:step}},{...ctx,calls:{
    'all.indexOf':([a])=>({sort:'Int',code:a?.sort==='Id'&&a.code===from.place?ite(from.member,from.rank,'(- 1)'):'(- 1)'}),
  }}));
  const at=index?.sort==='Int'?index.code:t.int('unmodelledIndex');
  const found=t.bool('someElement',and(op('<=',0,at),op('<',at,size)));
  t.assume(implies(found,and(to.member,eq(to.rank,at))));
  const out=attempt(()=>value(back,{[access.getText()]:Id(ite(found,to.place,0),'false'),from:Id(from.place),inside:Id(wrapper)},ctx))??MISSING;
  const got=out.sort==='Id'?ne(out.code,0):'false',code=out.sort==='Id'?out.code:'0';
  const button=x=>eq(x.tag,ctx.lits.code('<button>')),link=x=>eq(x.tag,ctx.lits.code('<a>')),off=x=>eq(x.attrs.tabindex.code,ctx.lits.code('-1'));
  const beyond=x=>ite(eq(step,1),op('>',x.place,from.place),op('<',x.place,from.place));

  const inspect=source.tree(INSPECT),tools=jsxTags(inspect).filter(n=>tagOf(n)==='Tool').map(n=>jsxAttr(n,'id').text);
  const doors=stopDoors(source),rows=entriesOf(doors[0]?.ways??[]);
  const sv=serverView(source),{Toolbar,Tool}=sv.load(TOOLBAR);
  const html=sv.render(()=>Toolbar({label:'tools',get children(){return tools.map(id=>Tool({id,onPress(){},children:id}));}}));
  const bar=serverElements(html).filter(e=>e.tag==='button').map(e=>({tag:e.tag,props:e.attrs}));
  const selected=choice.initializer.text;
  const seen=both(dom=>{
    const page=menuPage(source,dom,{entries:rows,before:bar}),{beside}=fragment([choice.parent.parent,m],['beside'],{document:page.doc});
    const listedNow=()=>attempt(()=>page.doc.querySelectorAll(selected).includes(page.trigger()))===true,closed=page.menu()===null&&listedNow();
    page.press(page.trigger());
    const opened=page.menu()!==null&&listedNow(),left=attempt(()=>beside(page.trigger(),page.wrap,-1)),stop=page.before.find(b=>attribute(b,'tabindex')==='0');
    const out={closed,opened,shiftTab:left?attribute(left,'id'):null,toolbarStop:stop?attribute(stop,'id'):null,outOfOrder:!!left&&left!==stop&&attribute(left,'tabindex')==='-1'&&page.before.includes(left)};
    page.dispose();
    return {...out,errors:page.errors};
  });
  const toolbarFirst=attempt(()=>jsxTag(inspect,'Toolbar').getStart()<jsxTag(inspect,'Dynamic').getStart())===true;

  const small=besideReplay(m,choice);
  source.account(t,keep,'beside filter','body',{notes:'Translated for the trigger, for the returned element and for any third element. getClientRects().length is the number of boxes of an element, zero when it is not displayed, and inside.contains(el) is containment in the wrapper, which includes the wrapper itself. An element without boxes cannot take the focus. An element that is laid out but has visibility hidden or lies in an inert subtree has boxes and would be kept, which this model does not tell apart.'});
  source.account(t,m,'beside','body',{notes:'document.querySelectorAll returns the matching elements in document order, and the selector text is translated by its own grammar: element names, attributes and :not. The rank argument covers a list of any length: an element is identified by its place in document order, its rank is the number of listed elements before it, and all[i] is the listed element of rank i. Inputs, selects and summaries are no candidates of this selector. The page of the last claims holds the toolbar of InspectBar.tsx as the pinned UI SDK renders it on its server path, the compiled menu with the shipped stops of a lobby door, and the pinned UI SDK menu. '+RUN+PAGE_DOM});
  t.prove('The candidates of a page are exactly its enabled buttons without the hidden attribute, its links with a target and its elements with a tab index, all without those whose tab index is -1',
    eq(other.candidate,and(or(and(button(other),not(other.attrs.disabled.has),not(other.attrs.hidden.has)),and(link(other),other.attrs.href.has),other.attrs.tabindex.has),not(and(other.attrs.tabindex.has,off(other))))));
  t.prove('The filter always keeps the trigger and keeps any other candidate exactly when it has a box and lies outside the wrapper',
    and(from.kept,implies(ne(other.place,from.place),eq(other.kept,and(op('>',other.boxes,0),not(other.inside))))));
  t.prove('Beside a listed trigger the result is the nearest listed element on the chosen side, and null exactly when that side has none',
    implies(from.member,and(implies(got,and(eq(code,to.place),to.member,beyond(to))),
      implies(and(other.member,beyond(other)),and(got,ite(eq(step,1),op('<=',code,other.place),op('>=',code,other.place)))),implies(not(got),isNull(out)))));
  t.prove('For any list of candidates the result is a shown candidate outside the wrapper, and never the trigger itself',
    implies(got,and(eq(code,to.place),ne(code,from.place),op('>',to.boxes,0),not(to.inside),to.candidate)));
  t.prove('The trigger that the menu renders is a candidate of the page both while the menu is closed and while it is open, so the search never starts at -1',
    bool(seen.closed&&seen.opened&&!seen.errors.length&&seen.agree));
  t.prove('On every small page the compiled function agrees with a search outward from the trigger',bool(small.pages>0&&small.wrong.length===0));
  t.prove('Tab and Shift with Tab never hand the focus to an element that is kept out of the tab order',implies(got,not(and(to.attrs.tabindex.has,off(to)))));
  t.prove('Shift and Tab hand the focus from the open menu to the tab stop of the toolbar before it',bool(toolbarFirst&&seen.shiftTab!==null&&seen.shiftTab===seen.toolbarStop&&!seen.outOfOrder));
  t.goal('Were the trigger no candidate, Tab would go to the first candidate of the page, even one before the trigger',
    and(not(from.candidate),eq(step,1),got,op('<',to.place,from.place)),'sat','boundary');
  t.facts={selector:selected,toolbar:bar.map(b=>({id:b.props.id,tabindex:b.props.tabindex})),shiftTab:seen.shiftTab,toolbarStop:seen.toolbarStop,doorsWithStops:doors.map(d=>({room:d.room,door:d.door,ways:d.ways.length})),pages:small.pages};
  return t;
}
function besideReplay(m,choice){
  const kinds=[['button',{},1,true],['button',{disabled:true},1,false],['button',{hidden:true},1,false],['button',{},0,false],['a',{href:'/about/'},1,true],
    ['a',{},1,false],['div',{tabindex:'0'},1,true],['div',{tabindex:'-1'},1,false],['p',{},1,false],['div',{tabindex:'0'},0,false],['button',{tabindex:'-1'},1,false],['a',{href:'/about/',tabindex:'-1'},1,false]];
  const lists=n=>n?lists(n-1).flatMap(l=>kinds.map(k=>[...l,k])):[[]];
  const wrong=[];let pages=0,now;
  const {beside}=fragment([choice.parent.parent,m],['beside'],{document:{querySelectorAll:s=>now.querySelectorAll(s)}});
  for(const [left,right] of [[2,1],[1,2]])for(const a of lists(left))for(const b of lists(right)){
    const doc=now=documentOf(),make=([tag,props,rects])=>doc.element(tag,props,[],{rects});
    const before=a.map(make),after=b.map(make),trigger=doc.element('button',{class:'stops',type:'button'});
    const menu=doc.element('div',{role:'menu',tabindex:'0'},[doc.element('button'),doc.element('a',{href:'/'})]);
    const wrap=doc.element('span',{class:'stops-wrap'},[doc.element('a',{href:'/'}),trigger,menu]);
    doc.body.children.push(...before,wrap,...after);
    const outward=(nodes,kindsOf)=>nodes[kindsOf.findIndex(k=>k[3])]??null;
    const want=[outward(after,b),outward([...before].reverse(),[...a].reverse())];
    const got=[1,-1].map(s=>attempt(()=>beside(trigger,wrap,s)));
    pages++;
    if(got[0]!==want[0]||got[1]!==want[1])wrong.push([a,b]);
  }
  return {pages,wrong};
}

function menuParts(source){
  const tree=source.tree(MENU),m=fn(tree,'Menu'),root=result(m);
  const keys=local(m,'keys').initializer,settled=local(m,'settled').initializer;
  return {tree,m,root,keys,handler:keys.body,settled};
}
function callsOf(arrow,env,ctx,names,results={}){
  const seen=[];
  const calls=Object.fromEntries(names.map(k=>[k,(args,when,_,receiver)=>{seen.push({name:k,args,when,receiver});return results[k]?.(args)??NONE;}]));
  return attempt(()=>{value(arrow.body,env,{...ctx,calls});return seen;})??[];
}
const CLOSING=['Escape','ArrowLeft','ArrowRight','Tab'];

export function keyClaims(source){
  const {keys,handler,settled}=menuParts(source);
  const t=new Theory('crd-menu-keys','The keys that close the open stops menu, the focus they set, and what each completed opening or closing does');
  const ctx=translation(t);
  const key=t.int('key'),shift=t.bool('shiftKey'),open=t.bool('menuOpen'),has=t.bool('triggerExists'),own=t.bool('targetInTrigger'),shown=t.bool('shown');
  const [trigger,wrapper,target,near,before,visitor]=['trigger','wrapper','eventTarget','besideResult','rememberedBefore','visitorFocus'].map(k=>t.int(k));
  t.assume(...[trigger,wrapper,target,visitor].map(x=>op('>=',x,1)),op('>=',near,0),op('>=',before,0),ne(near,trigger),ne(wrapper,trigger));
  const loose=()=>t.bool(ctx.fresh('unmodelledTest'));
  const rows=entriesOf([{label:'A02  /  PROJECTS',to:'projects'},{label:'C01  /  ARCHIVE',to:''},{label:'A03  /  WRITING',to:'writing'}]);
  const sample=menuPage(source,false,{entries:rows});
  sample.press(sample.trigger());
  const isTrigger=s=>typeof s==='string'&&!!sample.trigger()&&attempt(()=>sample.wrap.querySelector(s))===sample.trigger();
  source.review('Menu key handler factory',[keys],'cf97b0bb3396bd3369477ca0e6d7467047af7154c50a19bbb5869702c93b8796',[handler]);
  const env={'e.key':text(key),'e.shiftKey':{sort:'Bool',code:shift},'e.target':Id(target),wrap:Id(wrapper)},kinds={trigger:'Id',after:'Id'};
  const hooks=f=>({
    open:()=>({sort:'Bool',code:open}),
    'wrap.querySelector':([s])=>Id(isTrigger(s?.value)?ite(has,trigger,0):t.int(ctx.fresh('otherElement'))),
    'trigger.contains':([x])=>({sort:'Bool',code:x?.code===target?own:loose()}),
    'wrap.contains':()=>({sort:'Bool',code:'true'}),
    ...recorder(f,['beside','e.preventDefault','e.stopPropagation','setOpen','.focus'],{beside:()=>Id(near)}),
  });
  const statements=n=>all(n.body,x=>ts.isExpressionStatement(x)).map(x=>x.expression);
  const f=guarded(t,source,handler,'Menu.keys',{trigger:{sort:'Int',code:'0'},after:{sort:'Int',code:before}},'look back tab prevent stop close focus','8edf050c80c6b291f57b444b13cb767e926c6dbbb0f4dcd4b3a207d4b1185a70',
    'The listener of one wrapper. wrap.querySelector returns the first match, and the selector is evaluated on the menu as the pinned UI SDK renders it. contains is containment of the event target. open() is the state of the menu at the time of the key, and beside is proved in crd-menu-beside. A listener that captures at the document runs before this one, as modality.js of @ui-sdk/core does, which only notes the kind of input. The condition reads no other field of the event, so held modifiers other than Shift change nothing, and with Alt the side arrows are taken over as well while the menu is open. Solid applies the written signal in its next flush, after the handler has finished, so the completion of the closing cannot clear the element before the handler focuses it. focus() of an element that can take the focus moves it at once.',
    {holes:[local(handler,'trigger').initializer,...statements(handler)],
      configure(g){g.guard=(e,pc)=>attempt(()=>test(e,{...env,trigger:Id(g.get('trigger')),after:Id(g.get('after'))},{...ctx,calls:hooks(g)},pc))??loose();},
      step(k,g,n,pc){act(g,n,pc,kinds,env,ctx,hooks(g));}});
  source.account(t,keys,'Menu.keys factory','body',{notes:'Returns the listener of the wrapper that it receives and does nothing else. The review pins this, and crd-menu proves that the wrapper passes itself.'});
  const remembered=f.get('after');
  const s=guarded(t,source,settled,'Menu.settled',{after:{sort:'Int',code:remembered}},'again forget report','7562f8ba3e2c4e611b5afaaa166be55521e359ac17ad1c9a6b008bc0524099d6',
    'The UI SDK calls onOpenChangeComplete once after each completed opening or closing, after any animation (popup.js and create-popup.js of @ui-sdk/core, and the replays of crd-menu). When a key closed the menu the focus is already outside it, and the UI SDK then moves no focus itself ('+sdkLine('core/dist/foundation/popups/popup.js','if (!mode || !hadFocus) {')+'). It does not report a closing that a new opening interrupts, and the next completed opening then forgets the element. The remembered element at the start is the one that keys left, which covers every state, since an element from an earlier closing stays any element.',
    {holes:statements(settled),
      configure(g){g.guard=(e,pc)=>attempt(()=>test(e,{shown:{sort:'Bool',code:shown},after:Id(g.get('after'))},ctx,pc))??loose();},
      step(k,g,n,pc){act(g,n,pc,{after:'Id'},{shown:{sort:'Bool',code:shown}},ctx,{...recorder(g,['.focus']),
        'props.onShown':(args,when)=>{g.emit('props.onShown',when,{args,after:g.get('after')});return NONE;}});}});
  const effects=['e.preventDefault','e.stopPropagation','setOpen','.focus'];
  const strange=(g,names)=>g.effects.some(e=>e.name==='unmodelled'||e.name.startsWith('write ')||(/\.|^set/.test(e.name)&&!names.includes(e.name)));
  const is=k=>eq(key,ctx.lits.code(k)),taken=and(open,has,not(own),or(...CLOSING.map(is)));
  const chosen=ite(and(is('Tab'),ne(near,0)),near,trigger),moved=data(f,'.focus').receiver?.code??'0',again=data(s,'.focus').receiver?.code??'0';
  t.prove('A key closes the menu exactly when the menu is open, the event comes from outside its trigger and the key is Escape, ArrowLeft, ArrowRight or Tab, and any other key passes without an effect',
    and(...effects.flatMap(k=>[eq(did(f,k),taken),once(f,k)]),bool(!strange(f,effects))));
  const written=data(f,'setOpen').args??[];
  t.prove('The default action is prevented first, then the event is stopped, then the menu closes and the focus moves last',
    and(bool(order(f,effects)===effects.join(' ')&&written.length===1),written[0]?.sort==='Bool'?not(written[0].code):'false'));
  t.prove('Escape and the side arrows return the focus to the trigger, and Tab gives it to the element beside the trigger, or to the trigger when there is none, with a plain focus() that scrolls it into view',
    and(implies(taken,eq(moved,chosen)),bool(data(f,'.focus').args?.length===0)));
  const asked=data(f,'beside').args??[];
  t.prove('Tab asks once for the element after the trigger, and with Shift for the one before it, in both cases outside this wrapper',
    and(eq(did(f,'beside'),and(taken,is('Tab'))),once(f,'beside'),bool(asked.length===3),implies(did(f,'beside'),
      and(eq(asked[0]?.code??'0',trigger),eq(asked[1]?.code??'0',wrapper),asked[2]?.sort==='Int'?eq(asked[2].code,ite(shift,'(- 1)',1)):'false'))));
  t.prove('The element that a closing key focused is remembered, and any other key leaves the remembered element alone',eq(remembered,ite(taken,chosen,before)));
  t.prove('A completed closing focuses the remembered element again in the same plain way exactly when there is one, and a completed opening moves no focus',
    and(bool(data(s,'.focus').args?.length===0),eq(did(s,'.focus'),and(not(shown),ne(remembered,0))),once(s,'.focus'),implies(did(s,'.focus'),eq(again,remembered)),bool(!strange(s,['.focus','props.onShown']))));
  t.prove('Each completed opening or closing forgets the element and then reports to the page exactly once, without arguments',
    and(did(s,'props.onShown'),once(s,'props.onShown'),bool(data(s,'props.onShown').args?.length===0),eq(data(s,'props.onShown').after??'1',0),eq(s.get('after'),0)));
  t.prove('The focus of a completion that a key caused goes to the very element that the key focused',implies(and(taken,not(shown)),and(did(s,'.focus'),eq(again,moved))));

  const replay=both(dom=>keyReplay(source,rows,dom)),motion=menuMotion(source,sample),late=both(dom=>lateClosing(source,rows,dom));
  t.prove('With the real UI SDK menu open, each closing key closes it before a handler of the menu or a bubbling listener of the page sees the key, focuses the same element again on completion, reports once, and is forgotten by the next closing',
    bool(replay.closing.length>0&&replay.closing.every(c=>c.ok)&&!replay.errors.length&&replay.agree));
  t.prove('Every other key and every key on the trigger or on a closed menu passes the wrapper untouched',bool(replay.passing.length>0&&replay.passing.every(c=>c.ok)&&!replay.errors.length&&replay.agree));
  t.prove('No style rule and no script of the site can animate the menu or an item of it, and the UI SDK then completes a closing within the call that starts it',
    bool(motion.animated.length===0&&motion.control>0&&motion.scripts.length===0&&motion.atOnce&&motion.waits));
  t.goal('Were a style to animate the closing menu, its completion would take the focus back from an element that the visitor chose meanwhile',
    and(taken,not(shown),ne(visitor,moved),did(s,'.focus'),eq(again,moved),bool(late.stolen&&late.agree)),'sat','boundary');
  t.facts={closing:Object.groupBy(replay.closing.map(c=>c.key+' from the '+c.from+(c.neighbours?'':' without neighbours')+' focuses '+c.focus.join(', ')),s=>s.split(' from ')[0]),passing:replay.passing.length,errors:replay.errors,sheets:motion.sheets,rulesWithMotion:motion.moving,around:motion.path,
    menuRulesWithMotion:motion.animated,triggerRulesWithMotion:motion.control,scriptsThatAnimate:motion.scripts,completion:{withoutAnimation:motion.atOnce,waitsForAnimation:motion.waits},
    lateCompletion:{closedByKey:late.closedByKey,visitorMoved:late.visitorMoved,takenBack:late.stolen}};
  sample.dispose();
  return t;
}
function keyReplay(source,rows,dom){
  const errors=[],closing=[],passing=[];
  const left={tag:'button',props:{id:'left'}},right={tag:'a',props:{id:'right',href:'/'}};
  const ends={Escape:'trigger',ArrowLeft:'trigger',ArrowRight:'trigger',Tab:'right','Shift Tab':'left'};
  const name=(p,x)=>x===p.trigger()?'trigger':x===p.doc.body?'body':attribute(x,'id');
  const keysTried=[...Object.keys(ends),'ArrowUp','ArrowDown','Home','End','Enter',' ','p','escape','F6'];
  for(const neighbours of [true,false])for(const isOpen of [true,false])for(const where of isOpen?['trigger','menu','item']:['trigger'])for(const k of keysTried){
    if(!neighbours&&(!isOpen||where!=='item'))continue;
    const p=menuPage(source,dom,{entries:rows,before:neighbours?[left]:[],after:neighbours?[right]:[]});
    if(isOpen)p.press(p.trigger());
    const seen=[],target=where==='trigger'?p.trigger():where==='menu'?p.menu():p.items()[0];
    p.doc.addEventListener('keydown',e=>{seen.push(e.key);});
    p.doc.activeElement=target;
    const event={type:'keydown',key:k.replace('Shift ',''),shiftKey:k.startsWith('Shift ')},reports=p.shown.length;
    if(isOpen&&where!=='trigger'&&Object.hasOwn(ends,k)){
      const e=p.send(target,event),want=neighbours?ends[k]:'trigger',focused=p.doc.focused.map(x=>name(p,x));
      const once=p.menu()===null&&p.shown.length===reports+1&&same(focused,[want,want])&&name(p,p.doc.activeElement)===want;
      p.press(p.trigger());const reopened=p.menu()!==null;p.press(p.trigger());
      const forgotten=reopened&&p.menu()===null&&p.doc.focused.length===2&&p.shown.length===reports+3;
      closing.push({key:k,from:where,neighbours,focus:focused,ok:!!e&&e.defaultPrevented&&e.stopped&&!seen.length&&once&&forgotten&&!p.actions.length});
    }else{
      const e=p.send(target,event,{props:false});
      passing.push({key:k,from:where,open:isOpen,ok:!!e&&!e.defaultPrevented&&!e.stopped&&same(seen,[event.key])&&!p.doc.focused.length&&p.shown.length===reports&&(p.menu()!==null)===isOpen});
    }
    p.dispose();errors.push(...p.errors);
  }
  return {closing,passing,errors};
}
function around(source,...steps){
  const root=/page\.mount\(document\.getElementById\('([^']+)'\)/.exec(source.read('src/app/shell/boot.ts'))[1];
  return [...staticPath(source.read('index.html'),root),...steps.flatMap(([path,tag,attribute])=>hostsAround(one(source.tree(path),n=>
    (ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n))&&tagOf(n)===tag&&(!attribute||attempt(()=>jsxAttr(n,attribute))!==null),tag+' in '+path)))];
}
function changing(source){
  const scripted=scriptWords(programFiles(source).map(([,,file])=>file));
  return (node,name,word)=>name==='class'?scripted.has(word)||!!node.states?.has(word):name!=='id';
}
const MOTION=/^(?:-webkit-)?(?:transition|animation)(?:-[a-z-]+)?$/;
function menuMotion(source,page){
  const sheets=[...styleFiles(source),'index.html'];
  const rules=sheets.flatMap(f=>styleRules(source,f)).filter(r=>r.decls.some(([k,v])=>MOTION.test(k)&&!/^none\b/.test(v)));
  const files=['components/menu/menu-api','components/menu/menu-parts','foundation/popups/popup','foundation/popups/popup-slots','foundation/popups/popup-features',
    'foundation/popups/popup-elements','foundation/popups/popup-steps','foundation/popups/create-popup','foundation/popups/presentation','foundation/motion/presence'];
  const names=new Set(['style','id','inert','hidden','popover','tabindex',...files.flatMap(f=>[...sdkSource('core/dist/'+f+'.js').matchAll(/"((?:data|aria)-[a-z-]+)"/g)].map(m=>m[1]))]);
  const outer=around(source,['src/app/main.tsx','Bar'],[BAR,'Dynamic','projection'],[INSPECT,'Dynamic','onShown']),above=changing(source);
  const open=(node,name,word)=>outer.includes(node)?above(node,name,word):node!==page.wrap&&names.has(name);
  const path=node=>[...outer,...chain(page.wrap,node)],nodes=[page.menu(),...page.items()].filter(Boolean);
  const animated=rules.filter(r=>nodes.some(n=>mayMatch(path(n),r.selector,open))).map(r=>r.selector);
  const control=page.trigger()?rules.filter(r=>mayMatch(path(page.trigger()),r.selector,open)).length:0;
  const scripts=programFiles(source).filter(([,,file])=>/\.animate\(|startViewTransition\(/.test(file.text)).map(([path])=>path);
  const closing=animations=>{
    const timers=[],node={attributes:new Set(),getAnimations:()=>animations,setAttribute(k){this.attributes.add(k);},removeAttribute(k){this.attributes.delete(k);},
      hasAttribute(k){return this.attributes.has(k);},toggleAttribute(k,on){if(on)this.attributes.add(k);else this.attributes.delete(k);}};
    const style={transitionDuration:'0.2s',transitionDelay:'0s',animationDuration:'0s',animationDelay:'0s',animationIterationCount:'1'};
    let done=0;
    const {animateOut}=presence({getComputedStyle:()=>style,setTimeout:(f,ms)=>timers.push({f,ms}),clearTimeout(){},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
    animateOut(node,()=>{done++;});
    const now=done;
    for(const x of timers)x.f();
    return {now,later:done,timers:timers.map(x=>x.ms)};
  };
  const still=closing([]),moving=closing([{finished:new Promise(()=>{}),effect:{getComputedTiming:()=>({endTime:200,localTime:0})}}]);
  return {sheets:sheets.length,moving:rules.length,path:outer.map(n=>n.tag+(n.props.id?'#'+n.props.id:'')).join(' > '),animated,control,scripts,atOnce:nodes.length===4&&still.now===1&&still.later===1,waits:moving.now===0&&moving.later===1};
}
function lateClosing(source,rows,dom){
  const held={},p=menuPage(source,dom,{entries:rows,after:[{tag:'button',props:{id:'right'}}],stubs(host){
    const plain=(tag,extra)=>given=>{const n=host.createElement(tag,{...extra,class:given.class});host.insert(n,()=>given.children);return n;};
    return {Menu:given=>{held.props=given;return given.children;},MenuTrigger:plain('button',{'data-slot':'menu-trigger'}),MenuContent:plain('div',{role:'menu'}),MenuItem:plain('div',{role:'menuitem'})};
  }});
  const step=f=>shielded(p.errors,()=>{f();p.view.flush();});
  step(()=>held.props.onOpenChange(true));step(()=>held.props.onOpenChangeComplete(true));
  p.send(p.items()[0],{type:'keydown',key:'Escape'});
  const closedByKey=p.doc.activeElement===p.trigger()&&held.props?.open===false,chosen=p.after[0];
  step(()=>chosen.focus());
  const visitorMoved=p.doc.activeElement===chosen;
  step(()=>held.props.onOpenChangeComplete(false));
  const stolen=closedByKey&&visitorMoved&&p.doc.activeElement===p.trigger()&&!p.errors.length;
  p.dispose();
  return {closedByKey,visitorMoved,stolen};
}

function sdkLine(file,needle){
  const lines=sdkSource(file).split('\n'),hits=lines.flatMap((l,i)=>l.includes(needle)?[i+1]:[]);
  assert.equal(hits.length,1,'Expected one line with '+needle+' in '+file);
  return file+' line '+hits[0];
}
function testedStops(source){
  const tree=parse(BAR_TEST,source.read(BAR_TEST));
  const {out}=fragment([parse('stops.ts','const out=[' +[
    one(tree,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='ways'&&ts.isArrayLiteralExpression(n.initializer)&&n.initializer.elements.length===3,'stops of the test').initializer.getText(),
    one(tree,n=>ts.isCallExpression(n)&&n.expression.getText().endsWith('.toEqual')&&n.expression.getText().includes("getAttribute('data-to')"),'data-to list of the test').arguments[0].getText(),
  ].join(',')+'];').statements[0]],['out'],{});
  return {ways:json(out[0]),listed:json(out[1])};
}

export function menuClaims(source){
  const {tree,m,root,keys,settled}=menuParts(source);
  const t=new Theory('crd-menu','The stops menu is one UI SDK menu whose parts, items and reports match its props, and it keeps the contract that ctl-stops assumed');
  const state=one(m,n=>ts.isVariableDeclaration(n)&&ts.isArrayBindingPattern(n.name),'open signal').initializer,after=local(m,'after').initializer;
  const wrapper=jsxAttr(root,'ref'),menuTag=jsxTag(root,'Root'),shownArrow=jsxAttr(menuTag,'onOpenChange'),actionArrow=jsxAttr(menuTag,'onAction');
  const itemArrow=jsxKids(jsxTag(root,'For'))[0];
  const imports=pinImports(source,tree,'Imports of the stops menu','99ca3888df419d6066cc925ac54c391d0bcc1b29bf23f1cbbe31487747c2bae2');
  source.review('Menu component',[m],'92c2353ce292c00e8ae3d07dd96cfb0167f7277c14f730c2a13cf2d89573722c',[state.arguments[0],after,keys,settled,root]);
  const ctx=translation(t);
  const label=t.int('label'),entries=t.int('entries'),open=t.bool('menuOpen'),shown=t.bool('reportedOpen'),chosen=t.int('activatedValue');
  const el=t.int('wrapperElement'),done=t.int('settledFunction'),handler=t.int('handlerOfWrapper'),strange=t.int('handlerOfAnother');
  const entry={value:t.int('entryValue'),label:t.int('entryLabel'),disabled:t.bool('entryDisabled')};
  t.assume(op('>=',el,1),op('>=',done,1),op('>=',handler,1),op('>=',strange,1),ne(handler,strange));
  const env={'props.label':text(label),'props.entries':Id(entries),'open()':{sort:'Bool',code:open},settled:Id(done)};
  const view=attempt(()=>node(root,env,ctx))??MISSING,menu=kid(view,0),trigger=kid(menu,0),content=kid(menu,1),loop=kid(content,0);
  const param=f=>attempt(()=>f.parameters[0].name.getText())??'';
  const is=(x,k,s)=>like(attr(x,k),lit(ctx,s)),only=(x,names)=>bool(x.sort==='Node'&&keysOf(x)===names),parts=(x,tag,n)=>bool(x.sort==='Node'&&x.tag===tag&&x.kids.length===n);
  const listens=callsOf(wrapper,{[param(wrapper)]:Id(el)},ctx,['keys','.addEventListener'],{keys:([x])=>Id(x?.sort==='Id'?ite(eq(x.code,el),handler,strange):strange)});
  const added=listens.filter(c=>c.name==='.addEventListener');
  const sets=callsOf(shownArrow,{[param(shownArrow)]:{sort:'Bool',code:shown}},ctx,['setOpen']);
  const acts=callsOf(actionArrow,{[param(actionArrow)]:text(chosen)},ctx,['props.onAction']);
  const p=param(itemArrow);
  const item=attempt(()=>value(itemArrow.body,{[p+'.value']:text(entry.value),[p+'.label']:text(entry.label),[p+'.disabled']:{sort:'Bool',code:entry.disabled}},ctx))??MISSING;
  const same1=(x,code)=>x?.sort==='Text'&&x.kind==='opaque'?eq(x.code,code):'false',boolOf=x=>x?.sort==='Bool'?x.code:null;
  const css=styleRules(source,BAR_CSS),classes=styled(css);
  const used=[attr(view,'class'),attr(trigger,'class'),attr(content,'class'),attr(item,'class')].map(v=>v.value??'').flatMap(s=>s.split(/\s+/).filter(Boolean));

  source.account(t,wrapper,'Menu wrapper ref','body',{notes:'Solid calls the ref once with the new wrapper element. The listener belongs to that element and goes away with it, and the page keeps no other listener of the menu. The DOM build passes the same function to its ref helper.'});
  source.account(t,shownArrow,'Menu onOpenChange','body',{notes:'The UI SDK reports each change of its state here before it completes the change.'});
  source.account(t,actionArrow,'Menu onAction','body',{notes:'The UI SDK calls onAction(value, {event}) ('+sdkLine('core/dist/components/menu/menu-api.js','runAction: (value, event) => options().onAction?.(value, { event })')+'). The page receives the value alone.'});
  source.account(t,itemArrow,'Menu item callback','body',{notes:'The For of Solid calls it once for each entry object and keeps the order of the list. '+CODES});
  source.account(t,m,'Menu','body',{notes:RUN+CODES+REAL+PAGE_DOM+'keys and settled are proved in crd-menu-keys. The UI SDK ignores a disabled item ('+sdkLine('core/dist/components/menu/menu-parts.js','if (props.disabled || api.isPending(key)) {')+
    '), runs the action of an enabled one and closes ('+sdkLine('core/dist/components/menu/menu-parts.js','const closes = !prevented && props.closeOnSelect !== false;')+') and reports each completed opening and closing once ('+
    sdkLine('core/dist/foundation/popups/create-popup.js','options().onOpenChangeComplete?.(open);')+'). In a browser without the Popover API it puts the content at the end of the body, where the key handler of the wrapper sees no key of the menu.'});
  t.prove('The menu starts closed and has no element to focus',bool(state.expression.getText()==='createSignal'&&state.arguments.length===1&&state.arguments[0].getText()==='false'&&after.getText()==='null'));
  t.prove('The wrapper holds one popover menu of the UI SDK, whose open state is the signal of this component, with the trigger before the content',
    and(parts(view,'span',1),parts(menu,'Root',2),parts(trigger,'MenuTrigger',1),parts(content,'MenuContent',1),only(menu,'onAction onOpenChange onOpenChangeComplete open presentation'),
      bool(['Root','MenuTrigger','MenuContent','MenuItem'].map(n=>imports[n]).join(' ')==='@ui-sdk/solid/menu#Menu @ui-sdk/solid/menu#MenuTrigger @ui-sdk/solid/menu#MenuContent @ui-sdk/solid/menu#MenuItem'),
      is(menu,'presentation','popover'),boolOf(attr(menu,'open'))?eq(boolOf(attr(menu,'open')),open):'false'));
  t.prove('The wrapper listens exactly once, for keydown in the capture phase, with the key handler made for this wrapper',
    and(bool(added.length===1&&added[0].args.length===3&&listens.length===2),eq(added[0]?.receiver?.code??'0',el),like(added[0]?.args[0]??MISSING,lit(ctx,'keydown')),
      eq(added[0]?.args[1]?.code??'0',handler),boolOf(added[0]?.args[2])??'false'));
  t.prove('A reported state goes into the signal, an activated value goes to the page once and alone, and each completed change goes to the function that settles the focus',
    and(bool(sets.length===1&&sets[0].args.length===1&&acts.length===1&&acts[0].args.length===1),boolOf(sets[0]?.args[0])?eq(boolOf(sets[0].args[0]),shown):'false',same1(acts[0]?.args[0],chosen),
      attr(menu,'onOpenChangeComplete').sort==='Id'?eq(attr(menu,'onOpenChangeComplete').code,done):'false'));
  const low=css.some(r=>r.selector==='#inspectbar'&&!r.at.length&&['position','bottom'].every(k=>r.decls.some(([n])=>n===k)));
  const itemHeight=/^(\d+)px$/.exec(css.find(r=>r.selector==='#ways .stop'&&!r.at.length)?.decls.find(([k])=>k==='min-height')?.[1]??'')?.[1]??'0';
  t.prove('The trigger is a plain button with the label of the page, and the content opens above it from its start edge with a gap smaller than one item, since the bar stands at the bottom of the screen',
    and(bool(low),same1(kid(trigger,0),label),is(trigger,'type','button'),only(trigger,'class type'),is(content,'side','top'),is(content,'align','start'),only(content,'align class side sideOffset'),
      attr(content,'sideOffset').sort==='Int'?and(op('>',attr(content,'sideOffset').code,0),op('<',attr(content,'sideOffset').code,itemHeight)):'false'));
  t.prove('Each entry in the order of the list is one item with its own value, label and disabled flag, and data-to repeats the value',
    and(parts(loop,'For',1),only(loop,'each'),attr(loop,'each').sort==='Id'?eq(attr(loop,'each').code,entries):'false',parts(item,'MenuItem',1),only(item,'class data-to disabled value'),
      same1(attr(item,'value'),entry.value),same1(attr(item,'data-to'),entry.value),same1(kid(item,0),entry.label),boolOf(attr(item,'disabled'))?eq(boolOf(attr(item,'disabled')),entry.disabled):'false'));

  const doors=stopDoors(source),tested=testedStops(source),replay=both(dom=>contractReplay(source,[...doors.map(d=>entriesOf(d.ways)),entriesOf(tested.ways),RAW],dom)),travel=both(dom=>travelReplay(source,doors,tested,dom)),live=both(dom=>liveMenu(source,dom));
  t.prove('The classes of the wrapper, the trigger, the menu and its items are four classes that the sheet of the inspect bar styles, each for its own element: no box for the wrapper, the filled button, a column for the menu and items of the height of a finger, of which the disabled ones are dimmed',
    bool(new Set(used).size===4&&used.length===4&&used.every(c=>classes.has(c))&&sheetsOf(source.tree(BAR),BAR).includes(BAR_CSS)&&replay.dressed&&replay.dimmed));
  t.prove('With the real UI SDK the trigger shows the label, the items carry their value, label and disabled flag, an activated item reports its value once and closes the menu, a disabled item does nothing, and the page hears of each completed opening and closing once',
    bool(replay.cases.length>0&&replay.cases.every(c=>c.ok)&&!replay.errors.length&&replay.agree));
  t.prove('Through the compiled Stops.tsx every stop of the shipped doors leads to its own room, and the stops of the browser test give the list that the test expects',
    bool(travel.cases.length>0&&travel.cases.every(c=>c.ok)&&travel.agree));
  t.prove('A new label and a new list reach a menu that is already open',bool(live.ok&&live.agree));
  t.facts={classes:used,doors:doors.map(d=>({room:d.room,door:d.door,ways:d.ways})),contract:replay.cases.map(({ok:_ok,...c})=>c),travel:travel.cases.map(({ok:_ok,...c})=>c),live:live.seen,
    sdk:{disabled:sdkLine('core/dist/components/menu/menu-parts.js','if (props.disabled || api.isPending(key)) {'),action:sdkLine('core/dist/components/menu/menu-api.js','runAction: (value, event) => options().onAction?.(value, { event })'),
      complete:sdkLine('core/dist/foundation/popups/create-popup.js','options().onOpenChangeComplete?.(open);')}};
  return t;
}
const RAW=[{value:' a B ',label:' $& <b>x</b>  ',disabled:false},{value:'shut',label:'Shut',disabled:true},{value:'',label:'Nowhere',disabled:false},{value:'nameless',label:'',disabled:false}];
function contractReplay(source,lists,dom){
  const cases=[],errors=[],css=styleRules(source,BAR_CSS).filter(r=>!r.at.length);let dimmed=true,dressed=true;
  const given=(p,node,...want)=>!!node&&want.every(([k,v])=>css.some(r=>r.decls.some(([a,b])=>a===k&&b===v)&&attempt(()=>matches(p.doc.body,node,r.selector))===true));
  for(const [entries,label] of [...lists.map(l=>[l,' $& '+l.length+' <i>STOPS</i>  ▾']),[RAW,'']]){
    for(const [i,entry] of entries.entries()){
      const p=menuPage(source,dom,{label,entries});
      const closed=p.trigger()?.tag==='button'&&textOf(p.trigger())===label&&p.menu()===null&&p.shown.length===0;
      p.press(p.trigger());
      const items=p.items(),opened=p.menu()!==null&&p.shown.length===1&&!p.actions.length;
      const listed=same(items.map(x=>[attribute(x,'data-to'),textOf(x),attribute(x,'aria-disabled')==='true']),entries.map(e=>[e.value,e.label,e.disabled]));
      dimmed&&=items.every((x,k)=>attempt(()=>matches(p.doc.body,x,'#ways .stop[data-disabled]'))===entries[k].disabled);
      dressed&&=given(p,p.wrap,['display','contents'])&&given(p,p.trigger(),['background','var(--cy)'],['font-weight','650'])&&given(p,p.menu(),['display','flex'],['flex-direction','column'])&&
        !given(p,p.menu(),['display','contents'])&&items.length===entries.length&&items.every(x=>given(p,x,['min-height','44px'],['cursor','pointer']));
      if(items[i])p.press(items[i]);
      const after=entry.disabled?!p.actions.length&&p.menu()!==null&&p.shown.length===1:same(p.actions,[[entry.value]])&&p.menu()===null&&p.shown.length===2;
      cases.push({stop:entry.label,disabled:entry.disabled,reported:p.actions.flat(),completions:p.shown.length,ok:closed&&opened&&listed&&after&&p.shown.every(a=>a.length===0)&&!p.doc.listeners.length});
      p.dispose();errors.push(...p.errors);
    }
  }
  return {cases,errors,dimmed,dressed};
}
function travelReplay(source,doors,tested,dom){
  const cases=[];
  for(const {door,ways,listed} of [...doors,{door:'browser test',ways:tested.ways,listed:tested.listed}])for(const [i,way] of ways.entries()){
    const travelled=[],shown=[];
    const p=menuPage(source,dom,{others:{[STATION]:{useStation:()=>({station:{travel:(...x)=>{travelled.push(x);}}})}},
      make:view=>view.load(STOPS).Stops({label:ways.length+' STOPS',ways,onShown:()=>{shown.push(1);}})});
    p.press(p.trigger());
    const values=p.items().map(x=>attribute(x,'data-to'));
    if(p.items()[i])p.press(p.items()[i]);
    cases.push({door,stop:way.label,travelled:travelled.flat(),ok:textOf(p.trigger()??p.doc.body).includes(ways.length+' STOPS')&&same(values,listed??ways.map(w=>w.to))&&
      same(travelled,way.to?[[way.to]]:[])&&shown.length===(way.to?2:1)&&!p.errors.length});
    p.dispose();
  }
  return {cases};
}
function liveMenu(source,dom){
  let change;
  const p=menuPage(source,dom,{make(view,Menu,report){
    const [label,setLabel]=view.solid.createSignal('2 STOPS'),[entries,setEntries]=view.solid.createSignal(entriesOf([{label:'NORTH',to:'about'},{label:'SOUTH',to:''}]));
    change=()=>{setLabel('3 STOPS');setEntries(entriesOf([{label:'WEST',to:'comms'},{label:'EAST',to:'writing'},{label:'SOUTH',to:''}]));};
    return Menu({get label(){return label();},get entries(){return entries();},...report});
  }});
  const read=()=>({label:p.trigger()?textOf(p.trigger()):null,items:p.items().map(x=>attribute(x,'data-to')+' '+textOf(x))});
  p.press(p.trigger());
  const first=read();
  shielded(p.errors,()=>{change();p.view.flush();});
  const second=read(),open=p.menu()!==null;
  p.dispose();
  const ok=open&&!p.errors.length&&same(first,{label:'2 STOPS',items:['about NORTH  →',' SOUTH  ·  NOT YET OPEN']})&&
    same(second,{label:'3 STOPS',items:['comms WEST  →','writing EAST  →',' SOUTH  ·  NOT YET OPEN']});
  return {ok,seen:[first,second]};
}

export function factsClaims(source){
  const tree=source.tree(FACTS),m=fn(tree,'Facts'),root=result(m);
  const words=local(m,'text').initializer,values=local(m,'values').initializer.arguments[0],facts=local(m,'facts').initializer.arguments[0];
  const chained=(node,name)=>one(node,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text===name,name+' call').arguments[0];
  const keep=chained(facts,'filter'),change=chained(facts,'map');
  const [lines,rows]=jsxTags(root).filter(n=>tagOf(n)==='For').map(n=>jsxKids(n)[0]),piece=chained(lines,'map');
  const t=new Theory('crd-facts','The room description shows the lines and facts of the shown room, with live values and the count of volumes in place of their marks');
  const ctx=translation(t);
  const imports=pinImports(source,tree,'Imports of the room description','93a19d771f0bff7bc4cd806a6e0eb968fc2779b72a3ddb3f39a28f4a954e86ac');
  source.review('Room description component',[m],'629dea0f639923e27a0835ef44fb13c6553ede5479dd8ef51860b5d85a3fa0c5',[words,values,facts,root]);
  const table=createView(source).load(LOCATIONS).roomCodes,study=JSON.parse(source.read(STUDY)).geometry.roomIndex;
  const room=t.int('room'),label=t.int('factLabel'),stated=t.int('factValue'),volumes=t.int('volumes'),count=t.int('lineCount');
  const own=t.int('ownContent'),subs=t.int('ownLines'),listed=t.int('ownFacts'),shownRows=t.int('shownRows'),none=t.int('emptyList'),now=t.int('liveValues'),hint=t.int('hintWords');
  const index=t.int('lineIndex'),half=t.int('pieceHalf'),odd=t.int('pieceOdd'),word=t.int('piece'),filled=t.int('filledPiece');
  const code=s=>ctx.lits.code(s),shown=ne(room,0),deck=id=>study[id]?.id??'';
  t.assume(or(eq(room,0),...Object.keys(study).map(id=>eq(room,code(id)))),op('>=',volumes,0),op('>=',count,0),op('>=',index,0),op('>=',half,0),op('>=',odd,0),op('<=',odd,1),
    ...[own,subs,listed,shownRows,none,now].map(x=>op('>=',x,1)),ne(subs,none),ne(listed,none));
  const at={'props.room':Id(room)};

  const spoken=attempt(()=>value(words.body,{...at,'page.content.rooms[props.room]':Id(own)},ctx))??MISSING;
  const v=guarded(t,source,values,'Facts.values',{},'tick fresh','3e5f16374b7ec9197e3595090302cd8ffb4ca10b36d8f1db61217dc95fea06db',
    'A memo runs again when a signal that it read has changed, so the read of state.now(), the clock of the page, renews the live values at every tick. live() is proved in hostLogic.mjs.',
    {holes:all(values.body,n=>ts.isExpressionStatement(n)||ts.isReturnStatement(n)).map(n=>n.expression),
      step(k,g,n,pc){const hooks=recorder(g,['state.now','live'],{live:()=>Id(now)});if(k==='tick')act(g,n,pc,{},{},ctx,hooks);else g.emit('returns',pc,{value:attempt(()=>value(n,{},{...ctx,calls:hooks},pc))??MISSING});}});
  const lists={'.filter':([f],_g,_n,r)=>({sort:'List',of:r,by:f}),'.map':([f],_g,_n,r)=>({sort:'List',of:r,by:f})};
  const f=guarded(t,source,facts,'Facts.facts',{count:{sort:'Int',code:'0'}},'empty count rows','9d94f371b30ca1ed109a5aad5887457cea2e5275574657dff1a748c58f2352c6',
    'volumesCount is a plain getter of the station, so the count is the one at the time of this run. The memo runs again when the room changes, and station.ts sets its open room before it reports that room as ready, which is when Hud.tsx passes it on. The facts are pairs of a label and a value.',
    {holes:all(facts.body,n=>ts.isReturnStatement(n)||ts.isVariableDeclaration(n)).map(n=>ts.isReturnStatement(n)?n.expression:n.initializer),
      configure(g){g.guard=(e,pc)=>attempt(()=>test(e,at,ctx,pc))??t.bool(ctx.fresh('unmodelledTest'));},
      step(k,g,n,pc){
        const env={...at,'station.volumesCount':{sort:'Int',code:volumes},'page.content.rooms[props.room].facts':Id(listed),'[]':Id(none)};
        if(k==='count')act(g,n,pc,{count:'Int'},env,ctx,{});
        else g.emit(k+' result',pc,{value:attempt(()=>value(n,env,{...ctx,calls:lists},pc))??MISSING});
      }});
  const pair=a=>attempt(()=>a.parameters[0].name.elements.map(e=>e.name.getText()))??['',''];
  const fact=a=>{const [x,y]=pair(a);return {[x]:text(label),[y]:text(stated)};};
  const kept=attempt(()=>test(keep.body,{...at,...fact(keep),roomCodes:{sort:'Table',rows:table}},ctx))??t.bool('unmodelledFilter');
  const row=attempt(()=>record(change.body,{...fact(change),count:{sort:'Int',code:f.get('count')}},{...ctx,calls:{'.replace':([what,by],_g,_n,of)=>({sort:'Replaced',of,what,by})}}))??MISSING;
  const swapped=field(row,'value'),parts=swapped.sort==='Replaced'&&swapped.by?.sort==='Template'?swapped.by.parts:[];

  const view=attempt(()=>value(root,{...at,'props.hint':text(hint),'text()?.sub.length':pick(shown,{sort:'Int',code:count},NONE),'text()?.sub':pick(shown,Id(subs),NONE),'[]':Id(none),'facts()':Id(shownRows)},ctx))??MISSING;
  const paragraph=kid(view,0),lineList=kid(paragraph,0),rowList=kid(view,1),tip=kid(view,2);
  const name=(a,i)=>attempt(()=>a.parameters[i].name.getText())??'';
  const patterns=Object.fromEntries(all(lines,n=>n.kind===ts.SyntaxKind.RegularExpressionLiteral).map(n=>[n.getText(),{sort:'Pattern',text:n.getText()}]));
  const line=attempt(()=>value(lines.body,{[name(lines,0)]:text(own),[name(lines,1)+'()']:{sort:'Int',code:index},...patterns},{...ctx,calls:{'.split':([by],_g,_n,of)=>({sort:'Split',of,by}),...lists}}))??MISSING;
  const breakOf=kid(line,0),pieces=kid(line,1);
  const fills=[],shownPiece=attempt(()=>value(piece.body,{[name(piece,0)]:text(word),[name(piece,1)+' % 2']:{sort:'Int',code:odd},'values()':Id(now)},{...ctx,calls:{fill:args=>{fills.push({args});return text(filled);}}}))??MISSING;
  const live=shownPiece.sort==='Choice'?shownPiece.yes:MISSING,plain=shownPiece.sort==='Choice'?shownPiece.no:MISSING;
  const factRow=attempt(()=>value(rows.body,{[name(rows,0)+'.label']:text(label),[name(rows,0)+'.value']:text(stated)},ctx))??MISSING;
  const textIs=(x,c)=>x?.sort==='Text'&&x.kind==='opaque'?eq(x.code,c):'false',idIs=(x,c)=>x?.sort==='Id'?eq(x.code,c):'false',node=(x,tag,names,n)=>bool(x?.sort==='Node'&&x.tag===tag&&keysOf(x)===names&&x.kids.length===n);
  const calls=(x,by)=>x?.sort==='Function'&&x.node===by;
  const mark=one(local(source.tree(LIVE),'fill').initializer,n=>n.kind===ts.SyntaxKind.RegularExpressionLiteral,'mark of fill').getText();
  const marks=new RegExp(mark.slice(1,mark.lastIndexOf('/')),'g');

  const OWN='The room of the props is null or one of the six rooms, which is the domain of the type RoomId and of content.rooms. ';
  source.account(t,words,'Facts.text','body',{notes:OWN});
  source.account(t,keep,'Facts row filter','body',{notes:'Translated for any label and value and each of the six rooms, with the executed table of locations.ts (proved in locations.mjs). '+CODES});
  source.account(t,change,'Facts row change','body',{notes:'replace with a string changes the first occurrence, and the inserted text holds no replacement pattern. The replays run it on the values of the content and on made ones.'});
  source.account(t,lines,'Facts line','body',{notes:'split with one capture group gives the text before, between and after the marks at the even places and the names of the marks at the odd places. For passes the line and an accessor of its index.'});
  source.account(t,piece,'Facts piece','body',{notes:'The number j of a piece is 2 * half + odd. fill() is proved in hostLogic.mjs and gives an empty text for a name without a value.'});
  source.account(t,rows,'Facts row','body',{notes:CODES});
  source.account(t,m,'Facts','body',{notes:RUN+OWN+'The replays run the modules live.js and locations.ts and a clock whose time the test sets. Hint.tsx is replaced by a recording component. Its contract is that it shows the words, and the image credit for a room that asks for it (proved in sta-hint-view). The content of the shipped rooms is content.json after furnish() of site.js, which is proved in furnish.mjs.'});

  t.prove('The text is the content of the shown room, and null exactly when no room is shown',spoken.sort==='Id'?and(eq(ne(spoken.code,0),shown),implies(shown,eq(spoken.code,own)),implies(not(shown),isNull(spoken))):'false');
  t.prove('Every run of the live values reads the clock of the page once and returns fresh values',
    and(did(v,'state.now'),once(v,'state.now'),did(v,'live'),once(v,'live'),did(v,'returns'),idIs(data(v,'returns').value,now),bool(!v.effects.some(e=>e.name==='unmodelled'))));
  const empties=data(f,'empty result').value,made=data(f,'rows result').value;
  t.prove('Without a room there is no fact, and with one the rows are the facts of that room, filtered first and then changed',
    and(eq(did(f,'empty result'),not(shown)),idIs(empties,none),eq(did(f,'rows result'),shown),bool(made?.sort==='List'&&calls(made.by,change)&&made.of?.sort==='List'&&calls(made.of.by,keep)),idIs(made?.of?.of,listed)));
  t.prove('A fact is left out exactly when it gives the code of its own room as the deck',
    implies(shown,eq(kept,not(and(eq(label,code('DECK')),or(...Object.keys(study).map(id=>and(eq(room,code(id)),eq(stated,code(deck(id)))))))))));
  t.prove('The label of a fact stays, and its volume mark becomes the count of the station with the singular for one volume and the plural for any other count',
    and(bool(keysOf(row)==='label value'),textIs(field(row,'label'),label),textIs(swapped.of,stated),like(swapped.what??MISSING,lit(ctx,'{count} VOLUMES')),bool(parts.length===2),
      implies(shown,parts[0]?.sort==='Int'?eq(parts[0].code,volumes):'false'),implies(shown,parts[1]?.sort==='Text'?eq(parts[1].code,ite(eq(volumes,1),code(' VOLUME'),code(' VOLUMES'))):'false')));
  t.prove('The paragraph is hidden exactly when no room is shown or the room has no line, and otherwise holds the lines of that room',
    and(node(paragraph,'p','class hidden',1),attr(paragraph,'hidden').sort==='Bool'?eq(attr(paragraph,'hidden').code,or(not(shown),eq(count,0))):'false',node(lineList,'For','each',1),
      idIs(attr(lineList,'each'),ite(shown,subs,none)),bool(calls(kid(lineList,0),lines))));
  t.prove('A line break stands before each line but the first, and a line is split exactly at the marks that fill() replaces',
    and(bool(line.sort==='Node'&&line.tag===''&&line.kids.length===2&&breakOf.sort==='Choice'),breakOf.sort==='Choice'?and(eq(breakOf.cond,op('>',index,0)),node(breakOf.yes,'br','',0),bool(breakOf.no.kind==='none')):'false',
      bool(pieces.sort==='List'&&calls(pieces.by,piece)&&pieces.of?.sort==='Split'&&pieces.of.by?.sort==='Pattern'&&pieces.of.by.text===mark.slice(0,mark.lastIndexOf('/')+1)),textIs(pieces.of?.of,own)));
  t.prove('Each odd piece is the live value of its mark in an element that names the mark, and each even piece is the text of the line',
    and(bool(shownPiece.sort==='Choice'&&fills.length===1&&fills[0].args.length===2),shownPiece.sort==='Choice'?eq(shownPiece.cond,eq(odd,1)):'false',node(live,'span','data-live',1),textIs(attr(live,'data-live'),word),textIs(kid(live,0),filled),
      fills[0]?and(like(fills[0].args[0],tpl('{',text(word),'}')),idIs(fills[0].args[1],now)):'false',textIs(plain,word)));
  t.prove('The footer holds the lines, then one row for each fact as a bold label, a space and the value, and then the hint for the same room and words',
    and(node(view,'footer','class',3),node(rowList,'For','each',1),idIs(attr(rowList,'each'),shownRows),bool(calls(kid(rowList,0),rows)),node(factRow,'div','',3),node(kid(factRow,0),'b','',1),textIs(kid(kid(factRow,0),0),label),
      like(kid(factRow,1),lit(ctx,' ')),textIs(kid(factRow,2),stated),node(tip,'Hint','room words',0),idIs(attr(tip,'room'),room),textIs(attr(tip,'words'),hint),bool(imports.Hint==='./Hint.tsx#Hint'&&imports.fill==='../../content/live.js#fill'&&imports.live==='../../content/live.js#live')));

  const shipped=both(dom=>shippedFacts(source,marks,dom)),lined=both(dom=>madeLines(source,dom)),tested=both(dom=>testedFacts(source,dom)),styles=factStyles(source,attr(paragraph,'class').value,attr(view,'class').value);
  t.prove('In every shipped room the page shows the lines and facts of that room with the volumes of the Library counted, without the deck code of the room and without a raw mark',
    bool(shipped.rooms.length>0&&shipped.rooms.every(r=>r.ok)&&shipped.empty&&shipped.agree));
  t.prove('The orbit, the spin, the deck gravity and the light time among the shipped facts are those of the station design',bool(shipped.figures.length>0&&shipped.figures.every(x=>x.ok)));
  t.prove('Made lines with adjacent, unknown and broken marks, replacement patterns and markup show the expected text, and only a tick of the clock renews the live time',bool(lined.ok&&lined.agree));
  t.prove('The content of the browser test gives the rows that the test expects, with markup as text, and a change of the room changes the lines and the facts',bool(tested.ok&&tested.agree));
  t.prove('The classes and the live marks are styled in the sheet of the directory, and no style rule shows a hidden paragraph',bool(styles.ok));
  t.goal('A fact with a mark other than the volume mark would reach the page with that mark',and(shown,kept,ne(stated,code('{count} VOLUMES')),eq(stated,code('{since} – NOW')),textIs(swapped.of,stated),bool(shipped.raw)),'sat','boundary');
  t.facts={mark,rooms:shipped.rooms.map(({ok:_ok,...r})=>r),figures:shipped.figures.map(({ok:_ok,...x})=>x),withoutTimeline:shipped.rawRows,made:lined.seen,tested:tested.seen,display:styles.display};
  return t;
}
function factsPage(source,dom,{rooms,room=null,volumes=0,hint='',time=0}){
  const errors=[],clock={time},modules={};
  class PageDate extends Date{constructor(...a){if(a.length)super(...a);else super(clock.time);}static now(){return clock.time;}}
  const view=createView(source,{modules,globals:{Date:PageDate}}),[tick,setTick]=view.solid.createSignal(0),[shown,setShown]=view.solid.createSignal(room);
  Object.assign(modules,{[STATION]:{useStation:()=>({station:{volumesCount:volumes},state:{now:()=>tick()}})},[PAGE]:{usePage:()=>({content:{rooms}})},[HINT]:{Hint:component(HINT,'Hint')}});
  const out=shielded(errors,()=>{if(dom)modules[FACTS]=domBuild(source,FACTS,view.renderer,view.load);const {Facts}=view.load(FACTS);return view.mount(()=>Facts({get room(){return shown();},hint}));});
  const flush=()=>shielded(errors,()=>view.flush());
  flush();
  const read=()=>attempt(()=>{
    const footer=settle(out.value)[0],parts=kids(footer),p=parts[0],last=parts.at(-1),inside=descendants(p);
    return {hidden:attribute(p,'hidden')!==null,text:kids(p).map(k=>k.kind==='element'?k.tag==='br'?'\n':textOf(k):String(k)).join(''),live:inside.filter(n=>n.tag==='span').map(n=>[n.props['data-live'],textOf(n)]),
      tags:[...new Set(inside.map(n=>n.tag))],rows:parts.slice(1,-1).map(textOf),hint:[last.name,last.props.room,last.props.words]};
  });
  return {read,errors,later(ms){clock.time+=ms;flush();},tick(){shielded(errors,()=>{setTick(n=>n+1);});flush();},show(id){shielded(errors,()=>{setShown(id);});flush();},dispose:()=>shielded(errors,()=>out?.dispose())};
}
function shippedFacts(source,marks,dom){
  const {rooms,api,input,site,template}=furnishedRooms(source),study=JSON.parse(source.read(STUDY)),design=JSON.parse(source.read(DESIGN));
  const {roomVolumes}=fragment([fn(source.tree(PICKS),'roomVolumes')],['roomVolumes'],{});
  const held=id=>attempt(()=>roomVolumes(JSON.parse(source.read('assets-src/'+id+'/scene.json')),{volumes:rooms[id].volumes,screens:{list:[]}}).volumes.length)??-1;
  const counts=Object.fromEntries(Object.keys(rooms).map(id=>[id,held(id)])),posts=input.posts.length,seen=[];
  for(const [id,room] of [...Object.entries(rooms),['',null]]){
    const p=factsPage(source,dom,{rooms,room:id||null,volumes:counts[id]??0,hint:'words of '+id}),got=p.read();
    const sub=room?.sub??[],facts=(room?.facts??[]).filter(([l,v])=>!(l==='DECK'&&v===study.geometry.roomIndex[id].id));
    const want={hidden:!sub.length,text:sub.join('\n'),live:[],tags:sub.length>1?['br']:[],rows:facts.map(([l,v])=>l+' '+(v==='{count} VOLUMES'?posts+' VOLUME'+(posts===1?'':'S'):v)),hint:['Hint',id||null,'words of '+id]};
    seen.push({room:id||null,lines:sub.length,facts:room?.facts.length??0,rows:got?.rows??null,ok:!p.errors.length&&same(got,want)&&![got.text,...got.rows].some(s=>s.match(marks))});
    p.dispose();
  }
  const row=(id,label)=>seen.find(r=>r.room===id)?.rows?.find(r=>r.startsWith(label+' '))??'';
  const figures=[['lobby','ORBIT',design.orbit.altitudeKm+' KM'],['lobby','SPIN',design.spin.rpm+' RPM'],['lobby','DECK',study.rotation.floorG.toFixed(2)+' G'],['about','BELOW US','EARTH · '+design.orbit.altitudeKm+' KM'],
    ['comms','LIGHT TIME TO NADIR',(design.orbit.altitudeKm/299792.458*1000).toFixed(1)+' MS']].map(([id,label,want])=>({room:id,label,design:want,ok:row(id,label)===label+' '+want}));
  const bare=JSON.parse(template);api.furnish(bare,{...site,profile:{...site.profile,timeline:[]}});
  const p=factsPage(source,dom,{rooms:bare.rooms,room:'experience'}),rawRows=(p.read()?.rows??[]).filter(s=>s.match(marks));
  p.dispose();
  return {rooms:seen.filter(r=>r.room),empty:seen.at(-1).ok&&seen.at(-1).rows.length===0,figures,rawRows,raw:rawRows.length>0};
}
function madeLines(source,dom){
  const T='03:04:05',cases=[['EARTH TIME {utc}','EARTH TIME '+T,['utc']],['{utc}{utc}',T+T,['utc','utc']],['{nobody} HOME',' HOME',['nobody']],['PLAIN','PLAIN',[]],['{ utc } {utc','{ utc } {utc',[]],
    ['$& {utc} $1','$& '+T+' $1',['utc']],['  A  B {utc}  ','  A  B '+T+'  ',['utc']],['<b>x</b>{utc}','<b>x</b>'+T,['utc']],['','',[]]];
  const seen=[];
  for(const list of [...cases.map(c=>[c]),cases,[...cases].reverse()]){
    const p=factsPage(source,dom,{rooms:{lobby:{sub:list.map(c=>c[0]),facts:[]}},room:'lobby',time:Date.UTC(2026,0,2,3,4,5,900)}),first=p.read();
    p.later(1000);const still=p.read();
    p.tick();const later=p.read();
    const want=t=>({text:list.map(c=>c[1].replaceAll(T,t)).join('\n'),live:list.flatMap(c=>c[2].map(k=>[k,k==='utc'?t:'']))});
    const has=(got,t)=>!!got&&got.hidden===false&&same({text:got.text,live:got.live},want(t))&&got.tags.every(x=>x==='br'||x==='span');
    seen.push({lines:list.length,first:first?.text,later:later?.text,ok:!p.errors.length&&has(first,T)&&has(still,T)&&has(later,'03:04:06')});
    p.dispose();
  }
  const counted=[0,1,2,4,10].map(n=>{
    const p=factsPage(source,dom,{rooms:{lobby:{sub:[],facts:[['SHELF','{count} VOLUMES'],['DECK','A01'],['DECK','A02'],['deck','A01'],['VOLUMES','{count}'],['  Odd ','$& <i>x</i> '],['EMPTY',''],['','NAMELESS']]}},room:'lobby',volumes:n}),rows=p.read()?.rows;
    p.dispose();
    return same(rows,['SHELF '+(n===1?'1 VOLUME':n+' VOLUMES'),'DECK A02','deck A01','VOLUMES {count}','  Odd  $& <i>x</i> ','EMPTY ',' NAMELESS'])&&!p.errors.length;
  });
  return {ok:seen.every(s=>s.ok)&&counted.every(Boolean),seen:seen.at(-1)};
}
function testedFacts(source,dom){
  const tree=parse(HUD_TEST,source.read(HUD_TEST));
  const expected=(call,mark)=>one(tree,n=>ts.isCallExpression(n)&&n.expression.getText().endsWith('.'+call)&&n.arguments[0]?.getText().includes(mark),mark+' in the test').arguments[0].getText();
  const {MARKUP,words,want}=fragment([local(tree,'MARKUP').parent.parent,fn(tree,'words'),parse('want.ts','const want=['+[expected('toEqual','SHELF 1 VOLUME'),expected('toBe','SHELF 4 VOLUMES'),expected('toBe',"'STOPS SIX'")].join(',')+'];').statements[0]],
    ['MARKUP','words','want'],{});
  const rooms=json(words().rooms),run=(room,volumes)=>factsPage(source,dom,{rooms,room,volumes,time:Date.UTC(2026,0,2,3,4,5)});
  const single=run('lobby',1),several=run('lobby',4),start=single.read(),many=several.read();
  single.show('experience');const moved=single.read();
  single.show(null);const gone=single.read();
  single.show('lobby');const back=single.read();
  const errors=[...single.errors,...several.errors],empty={hidden:true,text:'',live:[],tags:[],rows:[],hint:['Hint',null,'']};
  single.dispose();several.dispose();
  const ok=!errors.length&&same(start?.rows,json(want[0]))&&many?.rows[1]===want[1]&&start.hidden===false&&start.text.startsWith('EARTH TIME ')&&same(start.live,[['utc','03:04:05']])&&
    same(moved,{...empty,rows:[want[2]],hint:['Hint','experience','']})&&want[2].includes(MARKUP)&&same(gone,empty)&&same(back,start);
  return {ok,seen:{one:start?.rows,four:many?.rows,moved:moved?.rows,gone:gone?.rows}};
}
function factStyles(source,sub,footer){
  const outer=around(source,['src/app/main.tsx','Hud'],[HUD,'Directory'],[DIRECTORY,'Facts']),above=changing(source);
  const path=[...outer,{tag:'footer',props:{class:footer}},{tag:'p',props:{class:sub,hidden:true}}],open=(node,name,word)=>outer.includes(node)&&above(node,name,word);
  const display=[...styleFiles(source).filter(f=>f.startsWith('src/styles/')),'index.html'].flatMap(f=>styleRules(source,f)).filter(r=>r.decls.some(([k])=>k==='display')&&mayMatch(path,r.selector,open)).map(r=>[r.selector,r.decls.find(([k])=>k==='display')[1]]);
  const own=styleRules(source,DIRECTORY_CSS),page=documentOf(),mark=page.element('span',{'data-live':'utc'});
  page.body.children.push(page.element('footer',{class:footer},[page.element('p',{class:sub},[mark])]));
  const coloured=own.filter(r=>r.decls.some(([k])=>k==='color')&&attempt(()=>matches(page.body,mark,r.selector))).length;
  return {display,ok:display.every(([,v])=>v==='none')&&[sub,footer].every(c=>styled(own).has(c))&&coloured>0&&sheetsOf(source.tree(DIRECTORY),DIRECTORY).includes(DIRECTORY_CSS)};
}

function cardPage(source,name,dom,{rooms={},urlFor=id=>'/'+id+'/'}={}){
  const errors=[],entered=[],doc=documentOf(),modules={},view=createView(source,{modules,globals:{document:doc}}),host=onPage(view.renderer,doc);
  Object.assign(modules,{[RENDERER]:host,[PAGE]:{usePage:()=>({content:{rooms},urlFor,enter:(...x)=>{entered.push(x);}})},[HOLOGRAM]:{Hologram:component(HOLOGRAM,'Hologram')}});
  const out=shielded(errors,()=>{if(dom)modules[CARD]=domBuild(source,CARD,host,view.load);const card=view.load(CARD);return view.mount(()=>card[name]());});
  shielded(errors,()=>view.flush());
  const root=settle(out?.value)[0];
  if(root?.kind==='element')doc.body.children.push(root);
  return {errors,entered,doc,root,view,send:(target,event)=>shielded(errors,()=>doc.dispatch(target,event)),dispose:()=>shielded(errors,()=>out?.dispose())};
}
const labelsOf=source=>programFiles(source).filter(([path])=>path.startsWith('src/app/')&&path.endsWith('.tsx')).flatMap(([,,file])=>
  all(file,n=>ts.isJsxAttribute(n)&&n.name.getText()==='aria-label'&&!!n.initializer&&ts.isStringLiteral(n.initializer)).map(n=>n.initializer.text));
function planHeadings(source){
  const tree=parse(PLANS,source.read(PLANS));
  return jsxTags(tree).filter(n=>ts.isJsxElement(n)&&attempt(()=>jsxAttr(n,'class').text)==='eyebrow').flatMap(n=>n.children.filter(ts.isJsxText).map(x=>x.text.trim()));
}
const cardImports=(source,tree)=>pinImports(source,tree,'Imports of the station card','ea98359f118b2eaaf42bc54a49fd8292b863eedd1493e0915eb4f8bb4cd35daa');

export function stationFactsClaims(source){
  const tree=source.tree(CARD),m=fn(tree,'StationFacts'),root=result(m),gravityOf=local(tree,'gravity').initializer;
  const t=new Theory('crd-station-facts','The design parameters beside the station model are the figures of the design, with the floor gravity to two decimals','QF_LRA');
  const ctx=translation(t),imports=cardImports(source,tree);
  const parts=one(tree,n=>ts.isVariableDeclaration(n)&&ts.isObjectBindingPattern(n.name),'parts of the design');
  source.review('Figures of the station card',[parts.parent.parent,gravityOf.parent.parent.parent],'f8df8cdb6fca5bba66d00370c7cb2a630937f9fe6ff3f09a698c1cf28709843f',[gravityOf]);
  source.review('Design parameters of the station card',[m],'b4c0987e2553fdaede59b8aaee210120d2f8beb8a17c884367db2ffa70961774',[root]);
  const n=Object.fromEntries(['altitude','rimOuter','rimInner','radius','rpm','crew','floor','head'].map(k=>[k,t.real(k)]));
  t.assume(...Object.values(n).map(x=>op('>',x,'0.0')));
  const real=code=>({sort:'Real',code});
  const gravity=attempt(()=>value(gravityOf,{'rotation(spin, spin.rpm).floor':real(n.floor),'rotation(spin, spin.rpm).head':real(n.head)},ctx))??MISSING;
  const view=attempt(()=>value(root,{'orbit.altitudeKm':real(n.altitude),'structure.rimOuter':real(n.rimOuter),'structure.rimInner':real(n.rimInner),'spin.radius':real(n.radius),'spin.rpm':real(n.rpm),'habitat.crew':real(n.crew),gravity},
    {...ctx,calls:{'.toFixed':([d],_g,_n,of)=>({sort:'Fixed',of,digits:d?.code}),...Object.fromEntries(['round','floor','ceil','trunc'].map(k=>['Math.'+k,()=>({sort:'Whole'})]))}}))??MISSING;
  const list=kid(view,1),word=s=>({text:s}),num=x=>({number:x});
  const isPart=(x,want)=>want.text!==undefined?like(x,lit(ctx,want.text)):want.fixed!==undefined?(x.sort==='Fixed'&&x.digits===String(want.digits)&&x.of.sort==='Real'?eq(x.of.code,want.fixed):'false'):x.sort==='Real'?eq(x.code,want.number):'false';
  const table=[['Orbit height',[num(n.altitude),word(' km')],true],['Ring diameter',[num(op('*',n.rimOuter,'2.0')),word(' m')],true],['Floor radius',[num(n.radius),word(' m')],false],
    ['Spin rate',[word('±'),num(n.rpm),word(' rpm')],false],['Gravity',[{fixed:n.floor,digits:2},word(' g')],false],['Crew',[num(n.crew)],true]];
  const rowIs=(row,[label,want,detail])=>{const [dt,dd]=[kid(row,0),kid(row,1)];
    return and(bool(row.sort==='Node'&&row.tag==='div'&&row.kids.length===2&&dt.tag==='dt'&&dt.kids.length===1&&dd.tag==='dd'&&dd.kids.length===want.length&&keysOf(dt)+keysOf(dd)===''&&keysOf(row)===(detail?'class':'')),
      detail?like(attr(row,'class'),lit(ctx,'detail')):'true',like(kid(dt,0),lit(ctx,label)),...want.map((w,i)=>isPart(kid(dd,i),w)));};

  const design=JSON.parse(source.read(DESIGN)),study=JSON.parse(source.read(STUDY));
  const marker=one(fn(source.tree(POINTS),'sign'),n=>ts.isIfStatement(n)&&n.expression.getText()==="pick.surface === 'projection'",'name of the marker').thenStatement.expression.text;
  const tested=one(parse(BAR_TEST,source.read(BAR_TEST)),n=>ts.isCallExpression(n)&&n.expression.getText()==="expect(bar().querySelector('.station-data')!.textContent).toContain",'figure of the test').arguments[0].text;
  const seen=both(dom=>{
    const p=cardPage(source,'StationFacts',dom),rows=attempt(()=>select(p.root,'dl > div').map(r=>childElements(r).map(textOf)))??[],styles=cardStyles(source,p);
    p.dispose();
    return {rows,name:p.root?attribute(p.root,'aria-label'):null,...styles,errors:p.errors};
  });
  const shownGravity=Number(/^(\d+\.\d\d) g$/.exec(seen.rows.find(r=>r[0]==='Gravity')?.[1]??'')?.[1]??'99');
  const want=[['Orbit height',study.inputs.orbit.altitudeKm+' km'],['Ring diameter',study.geometry.rimDiameter+' m'],['Floor radius',study.inputs.spin.radius+' m'],['Spin rate','±'+study.rotation.rpm+' rpm'],
    ['Gravity',study.rotation.floorG.toFixed(2)+' g'],['Crew',String(study.inputs.habitat.crew)]];
  const square=t.real('piSquared'),law=t.real('floorByLaw'),{rpm,radius,g0}=design.spin;
  t.assume(op('<','9.8696044',square),op('<',square,'9.8696045'),eq(op('*',decimal(900*g0),law),op('*',decimal(rpm*rpm*radius),square)));

  source.account(t,m,'StationFacts','body',{notes:RUN+'Translated for any design with positive figures. The numbers of the design are not signals, so the list is made once. rotation() is proved in figures.mjs, and its floor is the gravity at the radius of the floor in units of g0. toFixed rounds to the nearest hundredth. '+PAGE_DOM});
  t.prove('For any design the list names the orbit height, twice the outer radius of the ring, the floor radius, the spin rate, the floor gravity to two decimals and the crew, each with its unit',
    and(bool(view.sort==='Node'&&view.tag==='section'&&keysOf(view)==='aria-label class'&&view.kids.length===2&&kid(view,0).tag==='p'&&kid(view,0).kids.length===1&&list.tag==='dl'&&keysOf(list)===''&&list.kids.length===table.length),gravity.sort==='Real'?eq(gravity.code,n.floor):'false',...table.map((r,i)=>rowIs(kid(list,i),r)),
      bool(imports.rotation==='../../station/figures.ts#rotation')));
  t.prove('The shown figures are those that the published model study of the station gives, among them the one that the browser test reads',
    bool(!seen.errors.length&&seen.agree&&same(seen.rows,want)&&study.geometry.rimDiameter===2*design.structure.rimOuter&&seen.rows.some(r=>r[1].includes(tested))));
  t.prove('The shown gravity is within half of its last decimal of the gravity that the spin rate and the floor radius give',and(op('<=',law,decimal(shownGravity+.005)),op('>=',law,decimal(shownGravity-.005))));
  t.prove('The list is a region with the name of the marker that opens it, which no other part of the page has, its hidden heading is not that of the directory, and on a small screen the rows without the detail class fill its columns with the middle one between the two lines',
    bool(seen.ok&&seen.name===marker&&labelsOf(source).filter(x=>x===seen.name).length===1&&!!seen.heading?.trim()&&!planHeadings(source).includes(seen.heading)&&seen.agree));
  t.facts={shown:seen.rows,name:seen.name,small:seen.small,floorG:study.rotation.floorG};
  return t;
}
function cardStyles(source,p){
  const rules=styleRules(source,'src/styles/station-card.css'),small=rules.filter(r=>r.at.some(a=>a==='@media (width < 920px), (height < 625px)'));
  const rows=attempt(()=>select(p.root,'dl > div'))??[],hits=(list,node,key)=>list.filter(r=>r.decls.some(([k])=>k===key)&&attempt(()=>matches(p.doc.body,node,r.selector))===true);
  const left=rows.filter(r=>!hits(small,r,'display').some(x=>x.decls.some(([k,v])=>k==='display'&&v==='none')));
  const lined=left.filter(r=>hits(small,r,'border-inline').length>0),columns=small.flatMap(r=>r.selector==='.station-data dl'?r.decls:[]).find(([k])=>k==='grid-template-columns')?.[1];
  const heading=attempt(()=>select(p.root,'p')[0]),hidden=!!heading&&hits(rules,heading,'display').some(r=>r.decls.some(([k,v])=>k==='display'&&v==='none'));
  const name=r=>textOf(childElements(r)[0]);
  return {small:{left:left.map(name),between:lined.map(name),columns},heading:heading?textOf(heading):null,ok:p.root?.tag==='section'&&hidden&&columns==='repeat('+left.length+', 1fr)'&&left.length===3&&lined.length===1&&lined[0]===left[1]&&
    styled(rules).has(attribute(p.root,'class'))&&sheetsOf(source.tree(CARD),CARD).includes('src/styles/station-card.css')};
}

export function directoryClaims(source){
  const tree=source.tree(CARD),m=fn(tree,'StationDirectory'),root=result(m),go=fn(m,'go');
  const listOf=local(m,'rooms').initializer,given=name=>one(listOf,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text===name,name+' call').arguments[0];
  const keep=given('filter'),ring=given('flatMap');
  const entry=jsxKids(jsxTag(root,'For'))[0],click=jsxAttr(jsxTag(root,'a'),'onClick');
  const t=new Theory('crd-station-directory','The room directory of the station model lists the rooms of both wheels, marks the Atrium as the place of the visitor and enters any other room on a plain click');
  const ctx=translation(t),imports=cardImports(source,tree);
  source.review('Room directory of the station card',[m],'9e9d21793d4df592fac58b34ae858f675e9f3eaf05a33668f1e2df1d773fbcd6',[listOf,go,root]);
  const design=JSON.parse(source.read(DESIGN)),study=JSON.parse(source.read(STUDY)),ids=design.spin.rotors.flatMap(r=>r.locations);
  const table=createView(source).load(LOCATIONS).roomCodes,code=s=>ctx.lits.code(s);
  const id=t.int('room'),owned=t.bool('contentHasRoom'),url=t.int('addressOfRoom'),elsewhere=t.int('otherAddress'),ringRooms=t.int('roomsOfWheel'),listed=t.int('listedRooms'),keyHandler=t.int('navigateItems'),wheels=t.int('wheels');
  const button=t.int('button'),event=t.int('clickEvent'),held=Object.fromEntries(['altKey','ctrlKey','metaKey','shiftKey'].map(k=>[k,t.bool(k)]));
  t.assume(or(...ids.map(k=>eq(id,code(k)))),op('>=',button,0),...[url,elsewhere,ringRooms,listed,keyHandler,wheels,event].map(x=>op('>=',x,1)),ne(url,elsewhere));
  const param=(f,i=0)=>attempt(()=>f.parameters[i].name.getText())??'';
  const idIs=(x,c)=>x?.sort==='Id'?eq(x.code,c):'false',textIs=(x,c)=>x?.sort==='Text'?and(x.present,eq(x.code,c)):'false';
  const chosen=attempt(()=>value(listOf,{'spin.rotors':Id(wheels)},{...ctx,calls:Object.fromEntries(['.flatMap','.filter'].map(k=>[k,([f],_g,_n,r)=>({sort:'List',of:r,by:f,call:k})]))}))??MISSING;
  const ofRing=attempt(()=>value(ring.body,{[param(ring)+'.locations']:Id(ringRooms)},ctx))??MISSING;
  const has=attempt(()=>test(keep.body,{[param(keep)]:Id(id),'page.content.rooms':Id(listed)},{...ctx,calls:{'Object.hasOwn':([o,k])=>({sort:'Bool',code:o?.code===listed&&k?.code===id?owned:t.bool(ctx.fresh('otherOwnership'))})}}))??t.bool('unmodelledFilter');
  const g=guarded(t,source,go,'StationDirectory.go',{},'prevent enter','0a5cab71277762f5b7f0cecae12d77b17b764cc7c02ac557c13379c5b5a1e35b',
    'button is 0 for the primary button and for a click from the keyboard. page.enter(id) enters the room in the page (PageCalls of page.ts). The browser follows the address of the link when the default is not prevented.',
    {holes:all(go.body,n=>ts.isExpressionStatement(n)).map(n=>n.expression),
      configure(f){f.guard=(e,pc)=>attempt(()=>test(e,{'event.button':{sort:'Int',code:button},...Object.fromEntries(Object.entries(held).map(([k,c])=>['event.'+k,{sort:'Bool',code:c}]))},ctx,pc))??t.bool(ctx.fresh('unmodelledTest'));},
      step(k,f,n,pc){act(f,n,pc,{},{id:Id(id)},ctx,recorder(f,['event.preventDefault','page.enter']));}});
  const hooks={'page.urlFor':([x])=>text(x?.sort==='Id'?ite(eq(x.code,id),url,elsewhere):elsewhere)};
  const row=attempt(()=>value(entry.body,{[param(entry)]:{...text(id),nil:'false'},roomCodes:{sort:'Table',rows:table}},{...ctx,calls:{...hooks,'page.urlFor':([x])=>text(x?.sort==='Text'?ite(eq(x.code,id),url,elsewhere):elsewhere)}}))??MISSING;
  const pressed=callsOf(click,{[param(click)]:Id(event),[param(entry)]:Id(id)},ctx,['go']);
  const view=attempt(()=>value(root,{rooms:Id(listed),navigateItems:Id(keyHandler)},ctx))??MISSING;
  const lookup=pickOf=>ids.reduceRight((rest,k)=>ite(eq(id,code(k)),code(pickOf(k)),rest),'0');
  const here=attr(row,'fallback'),link=kid(row,0),plain=and(eq(button,0),...Object.values(held).map(not)),acts=['event.preventDefault','page.enter'];
  const shapeIs=(x,tag,names,n)=>bool(x?.sort==='Node'&&x.tag===tag&&keysOf(x)===names&&x.kids.length===n);
  const named=x=>and(shapeIs(kid(x,0),'b','',1),textIs(kid(kid(x,0),0),lookup(k=>study.geometry.roomIndex[k].id)),textIs(kid(x,1),lookup(k=>table[k][2])));

  source.account(t,ring,'StationDirectory ring','body',{notes:'flatMap joins the lists of the two wheels in the order of the design.'});
  source.account(t,keep,'StationDirectory filter','body',{notes:'Object.hasOwn is membership among the own keys of content.rooms. The list is made once, since the content does not change.'});
  source.account(t,entry,'StationDirectory entry','body',{notes:'Translated for each of the six rooms with the executed table of locations.ts (proved in locations.mjs). Show renders its child when the condition holds and its fallback otherwise. page.urlFor(id) is the address of a room (PageCalls of page.ts). '+CODES});
  source.account(t,click,'StationDirectory onClick','body',{notes:'Passes the event and the room of its own entry to go.'});
  source.account(t,m,'StationDirectory','body',{notes:RUN+PAGE_DOM+'navigateItems is proved in the theory keyboard and moves among the enabled buttons and the links of the element that has the handler. Hologram.tsx is not proved and is replaced by a recording component. Its contract, read from the file: it draws a decorative light, and while a pick of the scene is in focus an arrow key, Home or End moves the focus from the scene to the first or last visible match of entries inside the parent of the light. When Escape closes the projection from an element inside the class hologram, it gives the focus back to the scene. The heading and the name of the region are compared with the station plans and with the literal labels of src/app. The browser tests under tests/e2e also expect the name, but this proof does not read them.'});
  t.prove('The directory takes the rooms of each wheel in the order of the design and keeps exactly those that the content has',
    and(idIs(ofRing,ringRooms),eq(has,owned),bool(chosen.call==='.filter'&&chosen.by?.node===keep&&chosen.of?.call==='.flatMap'&&chosen.of.by?.node===ring),idIs(chosen.of?.of,wheels)));
  t.prove('A click keeps the browser from following the link and then enters the room of its entry exactly when the primary button is used without a modifier key, each once, and any other click is left to the browser',
    and(bool(order(g,acts)===acts.join(' ')),...acts.flatMap(k=>[eq(did(g,k),plain),once(g,k)]),bool(data(g,'page.enter').args?.length===1&&!g.effects.some(e=>e.name==='unmodelled')),idIs(data(g,'page.enter').args?.[0],id),
      bool(pressed.length===1&&pressed[0].args.length===2),idIs(pressed[0]?.args[0],event),idIs(pressed[0]?.args[1],id)));
  t.prove('The Atrium is marked as the current location without a link, and every other room is a link to its own address, each with the code and the name of that room',
    and(shapeIs(row,'Show','fallback when',1),attr(row,'when').sort==='Bool'?eq(attr(row,'when').code,ne(id,code('lobby'))):'false',shapeIs(here,'span','aria-current',3),like(attr(here,'aria-current'),lit(ctx,'location')),named(here),
      shapeIs(kid(here,2),'em','',1),shapeIs(link,'a','href onClick',3),textIs(attr(link,'href'),url),bool(attr(link,'onClick').node===click),named(link),shapeIs(kid(link,2),'span','aria-hidden',1),like(attr(kid(link,2),'aria-hidden'),lit(ctx,'true'))));
  t.prove('The directory is a labelled navigation that holds its heading, the entries and the light, with the arrow keys of navigateItems and the links as the entries of the light',
    and(shapeIs(view,'nav','aria-label class onKeyDown',3),idIs(attr(view,'onKeyDown'),keyHandler),shapeIs(kid(view,0),'p','',1),shapeIs(kid(view,1),'For','each',1),idIs(attr(kid(view,1),'each'),listed),bool(kid(kid(view,1),0).node===entry),
      shapeIs(kid(view,2),'Hologram','edge entries',0),like(attr(kid(view,2),'edge'),lit(ctx,'left')),bool(imports.navigateItems==='../../content/navigation.ts#navigateItems'&&imports.Hologram==='./Hologram.tsx#Hologram')));

  const shipped=both(dom=>directoryReplay(source,table,dom)),subsets=both(dom=>ownedReplay(source,ids,dom)),tested=both(dom=>testedDirectory(source,dom)),place=hereReplay(source);
  t.prove('With the shipped content the directory shows the Atrium and then the stops of the hub lift in the same order, with the same codes, and the first wheel in its own color',bool(shipped.ok&&shipped.agree));
  t.prove('The heading of the directory is the one that the station plans give the same list, its name is that of no other part of the page, and it has the class by which the light knows its panel',bool(shipped.named&&shipped.agree));
  t.prove('For every subset of the rooms the content has, the directory lists exactly those rooms, and an inherited key is no room',bool(subsets.pages>0&&!subsets.wrong&&subsets.agree));
  t.prove('Every click on every link does what the browser test expects of a plain and of a modified click',bool(tested.ok&&tested.agree));
  const projection=fn(source.tree(HOLOGRAM),'projectionOf'),scene=t.int('picksOfRoom'),marked=t.bool('somePickQualifies');
  t.assume(op('>=',scene,1));
  const answers=all(projection,n=>ts.isReturnStatement(n)&&n.expression?.getText()==="'station'"),mentions=all(projection,n=>ts.isStringLiteralLike(n)&&n.text==='station');
  const guards=answers.map(n=>ts.isIfStatement(n.parent)&&n.parent.thenStatement===n?attempt(()=>test(n.parent.expression,{'state.room().id':{...text(id),nil:'false'},'state.picks()':Id(scene)},{...ctx,calls:{'.some':()=>({sort:'Bool',code:marked})}})):null);
  t.prove('The directory is on the page only while the visitor is in the Atrium, so its fixed mark is always true',
    and(bool(place.ok&&answers.length===1&&mentions.length===1),...guards.map(g=>g===null?'false':implies(g,eq(id,code('lobby'))))));
  t.facts={heading:shipped.heading,label:shipped.label,entries:shipped.seen,firstWheel:shipped.first,lift:shipped.lift,subsets:subsets.pages,clicks:tested.clicks,states:place.states,renderedBy:place.users};
  return t;
}
function directoryReplay(source,table,dom){
  const {rooms}=furnishedRooms(source),design=JSON.parse(source.read(DESIGN)),study=JSON.parse(source.read(STUDY)),order=design.spin.rotors.flatMap(r=>r.locations);
  const around=one(source.tree(HOLOGRAM),n=>ts.isCallExpression(n)&&n.expression.getText()==='target.closest','panel of the light').arguments[0].text;
  const p=cardPage(source,'StationDirectory',dom,{rooms,urlFor:id=>rooms[id].path}),entries=attempt(()=>childElements(p.root).slice(1))??[],marks=n=>select(n,'b').map(textOf)[0];
  const seen=entries.map(n=>({tag:n.tag,href:attribute(n,'href'),current:attribute(n,'aria-current'),code:marks(n),text:textOf(n)}));
  const want=order.map(id=>({tag:id==='lobby'?'span':'a',href:id==='lobby'?null:rooms[id].path,current:id==='lobby'?'location':null,code:study.geometry.roomIndex[id].id,
    text:study.geometry.roomIndex[id].id+table[id][2]+(id==='lobby'?'Here':'→')}));
  const lift=stopDoors(source).find(d=>d.ways.length===order.length-1)?.ways??[];
  const css=styleRules(source,'src/styles/station-card.css'),plain=css.filter(r=>!r.at.length&&r.decls.some(([k])=>k==='color'));
  const colour=n=>plain.filter(r=>attempt(()=>matches(p.doc.body,n,r.selector))===true).at(-1)?.decls.find(([k])=>k==='color')[1];
  const first=entries.map(n=>[marks(n),colour(select(n,'b')[0])]),size=design.spin.rotors[0].locations.length,colours=[first.slice(0,size),first.slice(size)].map(l=>new Set(l.map(x=>x[1])));
  const heading=attempt(()=>textOf(childElements(p.root)[0]))??'',label=attribute(p.root,'aria-label');
  const named=planHeadings(source).includes(heading)&&!!label?.trim()&&labelsOf(source).filter(x=>x===label).length===1&&attempt(()=>matches(p.doc.body,p.root,around))===true;
  const links=attempt(()=>select(p.root,'a[href]'))??[],light=kids(p.root??{kind:'element',children:[]}).at(-1);
  const ok=!p.errors.length&&same(seen,want)&&same(lift.map(w=>w.to),order.filter(id=>id!=='lobby'))&&lift.every(w=>{const [c,word]=w.label.split(/\s*\/\s*/);return c===study.geometry.roomIndex[w.to].id&&table[w.to][2].toUpperCase().startsWith(word);})&&
    colours.every(c=>c.size===1)&&![...colours[0]].some(c=>colours[1].has(c))&&light?.kind==='component'&&light.name==='Hologram'&&same(links,select(p.root,light.props.entries))&&links.length===order.length-1&&
    p.root.props.onKeyDown===p.view.load('src/content/navigation.ts').navigateItems&&
    (attribute(p.root,'class')??'').split(' ').every(c=>styled([...css,...styleRules(source,'src/styles/hologram.css')]).has(c));
  p.dispose();
  return {ok,named,heading,label,seen,first,lift:lift.map(w=>w.label)};
}
function ownedReplay(source,order,dom){
  let pages=0,wrong=0;
  for(let bits=0;bits<1<<order.length;bits++){
    const own=order.filter((_,i)=>bits>>i&1),rooms=Object.assign(Object.create({comms:{}}),Object.fromEntries([...own].reverse().map(id=>[id,{}])));
    const p=cardPage(source,'StationDirectory',dom,{rooms}),entries=attempt(()=>childElements(p.root).slice(1).map(n=>n.tag==='a'?attribute(n,'href'):'here'));
    pages++;if(p.errors.length||!same(entries,own.map(id=>id==='lobby'?'here':'/'+id+'/')))wrong++;
    p.dispose();
  }
  return {pages,wrong};
}
function testedDirectory(source,dom){
  const tests=parse(BAR_TEST,source.read(BAR_TEST)),expected=(what,call)=>one(tests,n=>ts.isCallExpression(n)&&n.expression.getText().includes(what)&&n.expression.getText().endsWith('.'+call),what+' in the test').arguments;
  const count=Number(expected("stops.querySelectorAll('a')",'toHaveLength')[0].text),current=expected("stops.querySelector('[aria-current]')",'toContain')[0].text,first=expected("offered.getAttribute('href')",'toBe')[0].text;
  const target=one(tests,n=>ts.isCallExpression(n)&&n.expression.getText()==='expect(page.enter).toHaveBeenCalledWith','room that the test enters').arguments[0].text;
  const rooms=JSON.parse(source.read('public/content.json')).rooms;
  let clicks=0,wrong=0;
  const p=cardPage(source,'StationDirectory',dom,{rooms}),links=attempt(()=>select(p.root,'a'))??[];
  for(const link of links)for(const button of [0,1,2])for(let bits=0;bits<16;bits++){
    const [altKey,ctrlKey,metaKey,shiftKey]=[1,2,4,8].map(b=>!!(bits&b)),before=p.entered.length,e=p.send(select(link,'span')[0]??link,{type:'click',button,altKey,ctrlKey,metaKey,shiftKey});
    const plain=button===0&&bits===0,entered=p.entered.slice(before);
    clicks++;if(!e||e.defaultPrevented!==plain||!same(entered,plain?[[attribute(link,'href').slice(1,-1)]]:[]))wrong++;
  }
  const mark=select(p.root??p.doc.body,'[aria-current]')[0],firstClick=p.entered[0]?.[0];
  const ok=!p.errors.length&&clicks>0&&!wrong&&links.length===count&&!!mark&&textOf(mark).includes(current)&&attribute(links[0],'href')===first&&firstClick===target;
  p.dispose();
  return {ok,clicks};
}
function hereReplay(source){
  const {projectionOf}=fragment([fn(source.tree(HOLOGRAM),'projectionOf')],['projectionOf'],{});
  const rooms=['lobby','projects','writing','about','experience','comms',null],pick=(id,surface)=>({id,surface});
  let states=0,wrong=0,shown=0;
  for(const room of rooms)for(const f of [null,{pick:'a'},{pick:'a',reads:true},{pick:'a',list:true},{pick:'a',reads:true,list:true}])
    for(const picks of [[],[pick('a','projection')],[pick('a','model')],[pick('b','projection')],[pick('b','projection'),pick('a','projection')]]){
      const state={focused:()=>f,room:()=>({id:room}),picks:()=>picks},got=attempt(()=>projectionOf(state));
      states++;if(got==='station'){shown++;if(room!=='lobby')wrong++;}
    }
  const bar=source.tree(BAR),users=programFiles(source).filter(([,,file])=>file.statements.some(s=>ts.isImportDeclaration(s)&&s.moduleSpecifier.text.endsWith('/StationCard.tsx'))).map(([path])=>path);
  const places=jsxTags(bar).filter(n=>tagOf(n)==='StationDirectory'),condition=n=>ts.isJsxElement(n.parent)&&tagOf(n.parent)==='Show'?jsxAttr(n.parent,'when').getText():'';
  const ok=!wrong&&shown>0&&same(users,[BAR])&&places.length===1&&condition(places[0])==='projection()'&&local(bar,'projection').initializer.getText()==="() => panel() === 'station'"&&
    local(bar,'panel').initializer.getText()==='createMemo(() => projectionOf(state))'&&importOf(bar,'projectionOf')?.module==='./Hologram.tsx';
  return {ok,states,users};
}

export function appCards(source){
  return [besideClaims(source),keyClaims(source),menuClaims(source),factsClaims(source),stationFactsClaims(source),directoryClaims(source)];
}
