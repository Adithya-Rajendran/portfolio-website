// App overlays: the head-up display, the picks mirror, the scroll keys, the route card box and the Contact region.
import assert from 'node:assert/strict';
import { ts, fn, all, local, fragment } from '../lib/source.mjs';
import { Theory, op, and, or, not, eq, ne, implies, ite } from '../lib/logic.mjs';
import { guarded } from '../lib/guarded.mjs';
import { expression, assignment } from '../lib/control.mjs';
import { createView, domParity, text, observe, observeAttrs, translation, attrs, kids, describe, settle, numeral, browserSolid as solid } from '../lib/ui-components.mjs';
import { furnishedRooms } from '../lib/catalog.mjs';
import { at, result, when, bool, NONE, lit, Id, sdk, pinImports, present, truthy, pick, tpl, like, sameTemplate, optional, test, value, node, holes,
  scope, stored, nilOf, shielded, component } from '../lib/ovl-kit.mjs';

export const overlayFiles={hud:'src/app/components/Hud.tsx',picks:'src/app/components/Picks.tsx',keys:'src/app/components/ScrollKeys.tsx',
  card:'src/app/components/RouteCard.tsx',contact:'src/app/contact/region.tsx'};
const files=overlayFiles;

const RUN='Replays run the pinned TypeScript and Solid 2.0.3 compiler output in universal mode in a VM, with the kit browser build of solid-js and a recording host renderer. ';
const SETTLED='Solid contract, shown by the replays: an onSettled callback runs at the first flush after mounting, not during the mount, and the function it returns runs once when the owner is disposed. ';
const CODES='Page strings, objects and functions are identity codes, so one execution with distinct sentinels stands for every value the code only forwards. An absent identity is code 0. ';

const did=(g,k)=>g.calls(k).length?g.did(k):'false';
const once=(g,k)=>g.calls(k).length?g.once(k):'true';
const data=(g,k)=>g.calls(k)[0]?.data??{};
const MISSING={sort:'Missing'};
const kid=(v,i)=>v?.sort==='Node'?v.kids[i]??MISSING:MISSING;
const attr=(v,k)=>v?.sort==='Node'&&v.attrs[k]?v.attrs[k]:MISSING;
const field=(v,k)=>v?.sort==='Record'&&v.fields[k]?v.fields[k]:MISSING;
const flag=v=>v.sort==='Missing'?'false':truthy(v);
const keysOf=v=>v?.sort==='Record'?Object.keys(v.fields).sort().join(' '):v?.sort==='Node'?Object.keys(v.attrs).sort().join(' '):'';
const isNull=v=>v?.sort==='Text'&&v.kind==='none'?v.nil:v?.sort==='Id'?and(eq(v.code,0),v.nil):'false';
const without=(v,name)=>v?.sort!=='Node'?v:{...v,attrs:Object.fromEntries(Object.entries(v.attrs).filter(([k])=>k!==name)),kids:v.kids.map(k=>without(k,name))};

function act(f,n,pc,kinds,env,ctx,hooks){
  const now=()=>scope(f,kinds,env),c={...ctx,calls:hooks};
  const keep=(name,v)=>{
    f.set(name,stored(v,kinds[name]),pc);
    if(kinds[name]==='Id'&&Object.hasOwn(f.vars,name+'.nil'))f.set(name+'.nil',{sort:'Bool',code:nilOf(v)},pc);
  };
  if(ts.isFunctionDeclaration(n))return;
  if(ts.isVariableStatement(n)){
    for(const d of n.declarationList.declarations){
      assert(ts.isIdentifier(d.name)&&Object.hasOwn(kinds,d.name.text),'Unmodelled declaration '+d.getText());
      if(d.initializer)keep(d.name.text,value(d.initializer,now(),c,pc));
    }
    return;
  }
  const e=expression(n);
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken){
    const [lhs,rhs]=assignment(e),v=value(rhs,now(),c,pc);
    if(Object.hasOwn(kinds,lhs))keep(lhs,v);
    else f.emit('write '+lhs,pc,{value:v});
    return;
  }
  value(e,now(),c,pc);
}
const recorder=(f,names)=>Object.fromEntries(names.map(k=>[k,(args,g,_,receiver)=>{f.emit(k,g,{args,receiver});return NONE;}]));

function roomTable(source){
  const tree=source.tree('src/content/locations.ts');
  const {roomCodes}=fragment([local(tree,'roomCodes').parent.parent],['roomCodes']);
  return JSON.parse(JSON.stringify(roomCodes));
}
function shippedContent(source){
  const {rooms,template}=furnishedRooms(source);
  return {brand:JSON.parse(template).brand,rooms};
}
function hudWorld(source,content){
  const S={url:'lobby url sentinel',words:'hint words sentinel'};
  const [room,setRoom]=solid.createSignal({id:null,status:'loading',progress:0,label:''});
  const [focused,setFocused]=solid.createSignal(null);
  const [projection,setProjection]=solid.createSignal(null);
  const [words,setWords]=solid.createSignal(S.words);
  const [turned,setTurned]=solid.createSignal(false);
  const calls=[],urls=[],hints=[],projected=[];
  const w={current:{id:'projects',status:'ready'}};
  const station={room:{get:()=>w.current},focus:(...a)=>calls.push(['focus',a]),setView:(...a)=>calls.push(['setView',a])};
  const state={room,focused};
  const page={content,enter:(...a)=>calls.push(['enter',a]),urlFor:id=>{urls.push(id);return S.url;}};
  const view=createView(source,{modules:{
    'src/app/state/station.ts':{useStation:()=>({station,state})},
    'src/app/state/page.ts':{usePage:()=>page},
    'src/app/components/Directory.tsx':{Directory:component('./Directory.tsx','Directory')},
    'src/app/components/Hero.tsx':{Hero:component('./Hero.tsx','Hero')},
    'src/app/components/Hologram.tsx':{projectionOf:s=>{projected.push(s===state);return projection();}},
    'src/app/components/Hint.tsx':{useHint:shown=>{hints.push(shown);return {words,turned};}},
  }});
  const errors=[],{Hud}=view.load(files.hud);
  const out=shielded(errors,()=>view.mount(()=>Hud()))??{value:undefined,dispose:()=>{}};
  shielded(errors,()=>view.flush());
  const set=(fn,v)=>shielded(errors,()=>{fn(()=>v);view.flush();});
  return {S,w,out,view,calls,urls,hints,projected,errors,
    room:v=>set(setRoom,v),focus:v=>set(setFocused,v),project:v=>set(setProjection,v),words:v=>set(setWords,v),turned:v=>set(setTurned,v)};
}
const kidsOf=x=>x&&typeof x==='object'&&['element','component'].includes(x.kind)?kids(x):[];
const hudNotes='Stubbed site modules: useStation gives the station and its Solid state accessors state.room and state.focused (proved in sta-context and sta-station); usePage gives the page calls and the content; '+
  'useHint(shown) stands for Hint.tsx and returns a string memo words and a Boolean memo turned (proved in sta-hint); projectionOf(state) stands for Hologram.tsx and returns catalogue, station or null; '+
  'Directory and Hero are recording components, whose contract is to show the given hint for the given room. ';

export function ovlHud(source){
  const path=files.hud,tree=source.tree(path),m=fn(tree,'Hud'),root=result(m);
  const memo=at(m,17),home=local(m,'home').initializer,place=at(m,37),line=at(m,41);
  const t=new Theory('ovl-hud','The head-up display keeps the last ready room, routes its hint, shows the room location and sends home clicks to the lobby');
  const ctx=translation(t),L=s=>ctx.lits.code(s);
  const imports=pinImports(source,tree,'Hud imports','f0189551b1e5b1363a5680137369c9f16ac338a69e4288e6816d43a8af610c9d');
  const codes=roomTable(source),rooms=Object.keys(codes);
  const status=t.int('roomStatus');
  t.assume(or(...['loading','ready','failed'].map(s=>eq(status,L(s)))));
  const ready=eq(status,L('ready'));
  const focus=t.int('focusedPick'),focusGiven=t.bool('focusGiven'),projection=t.int('projection'),projectionGiven=t.bool('projectionGiven');
  const url=t.int('lobbyUrl'),brand=t.int('brand'),shown=t.int('shownRoom'),shownGiven=t.bool('shownGiven');
  const words=t.int('hintWords'),wordsSet=t.bool('hintWordsNonempty'),turned=t.bool('hintTurned');
  const env={'state.room().status':text(status),'state.focused()':text(focus,{present:focusGiven,nil:'true'}),
    'projectionOf(state)':text(projection,{present:projectionGiven,nil:'true'}),'page.content.brand':text(brand),
    'shown()':text(shown,{present:shownGiven,nil:'true'}),'words()':text(words,{truthy:wordsSet}),'turned()':{sort:'Bool',code:turned},
    home:{sort:'Function',node:home}};
  source.review('Hud wiring and JSX',[m],'57ea88586a54de8ee4da2343b94fe6ed0bd107000d711df8a10e98519a9955d1',[memo,home,...holes(root)]);
  source.account(t,m,'Hud','body',{notes:RUN+CODES+hudNotes+'The room status is loading, ready or failed (RoomStatus). The shown memo is a room id or null and never an empty string, so it is truthy exactly when present. '+
    'page.urlFor is an opaque call of the PageCalls contract whose result is the lobby URL code; its argument is translated and recorded. '+
    'The DOM build differs from the universal build in creating host elements from a template, setting the three classes with classList.toggle of the same three tests, as the facts record, and delegating the click to the same handler. '+
    'The memo, the home handler and the location callback are accounted separately.'});
  const urlArgs=[],jsxCtx={...ctx,calls:{'page.urlFor':args=>{urlArgs.push(args);return text(url);}}};
  const hud=node(root,env,jsxCtx),header=kid(hud,0),link=kid(header,0),logo=kid(link,0),show=kid(header,1),dir=kid(hud,1),hero=kid(hud,2),cls=attr(hud,'class');
  t.prove('The controls are hidden exactly while the room is not ready, inspecting exactly while a pick is focused and projecting exactly while a projection is open',
    and(bool(keysOf(cls)==='hidden inspecting projecting'),eq(flag(field(cls,'hidden')),not(ready)),eq(flag(field(cls,'inspecting')),focusGiven),
      eq(flag(field(cls,'projecting')),projectionGiven)));
  t.prove('The controls section keeps its id and name, and its brand link points at the lobby URL, takes clicks with the home handler, is named by the brand and the lobby and shows the decorative logo',
    and(like(attr(hud,'id'),lit(ctx,'hud')),like(attr(hud,'aria-label'),lit(ctx,'Station controls')),like(attr(link,'class'),lit(ctx,'brand')),
      like(attr(link,'href'),text(url)),bool(urlArgs.length===1&&urlArgs[0].length===1),like(urlArgs[0]?.[0]??MISSING,lit(ctx,'lobby')),bool(attr(link,'onClick').node===home),sameTemplate(attr(link,'aria-label'),tpl(text(brand),' · Lobby')),like(attr(link,'title'),lit(ctx,'Lobby')),
      bool(logo.tag==='img'&&keysOf(logo)==='alt height src width'),like(attr(logo,'src'),lit(ctx,'/arcadia.svg')),like(attr(logo,'alt'),lit(ctx,'')),
      like(attr(logo,'width'),lit(ctx,'36')),like(attr(logo,'height'),lit(ctx,'36'))));
  t.prove('The location block is shown exactly while there is a shown room, and the directory and hero get the shown room and the hint, the hero hint being empty once the hint has turned',
    and(eq(flag(attr(show,'when')),shownGiven),bool(show.kids?.length===1&&kid(show,0).node===place),bool(keysOf(dir)==='hint room'&&keysOf(hero)==='hint room'),
      like(attr(dir,'room'),env['shown()']),like(attr(dir,'hint'),env['words()']),like(attr(hero,'room'),env['shown()']),like(attr(hero,'hint'),pick(turned,lit(ctx,''),env['words()']))));

  const roomId=t.int('roomId'),idGiven=t.bool('idGiven'),idSet=t.bool('idNonempty');
  const prev=t.int('previousShown'),prevGiven=t.bool('previousGiven'),prevNull=t.bool('previousNull');
  t.assume(implies(idSet,idGiven));
  const memoEnv={'now.status':text(status),'now.id':text(roomId,{present:idGiven,truthy:idSet,nil:'true'}),prev:text(prev,{present:prevGiven,nil:prevNull})};
  source.review('Hud shown room memo',[memo],'f1d81cec95939c45fd8d1cfadb7a0153de4a80894038ca5c84a559edee1b7b3b',[result(memo)]);
  source.account(t,memo,'Hud.shown','body',{notes:'Solid createMemo calls the callback with undefined first and then with its previous result, as the replay shows. '+
    'state.room() is the current RoomStatus: its id is a string or null and is truthy exactly when it is a nonempty string, and its status is loading, ready or failed. The binding const now = state.room() is reviewed text.'});
  const r=value(result(memo),memoEnv,ctx);
  const fresh=and(ready,idSet),rp=present(r);
  t.prove('The shown room is the room id when the room is ready with an id and otherwise stays the previous shown room',
    and(implies(fresh,and(rp,eq(r.code,roomId))),implies(not(fresh),and(eq(rp,prevGiven),implies(prevGiven,eq(r.code,prev))))));
  t.prove('The shown room is never undefined, so before the first ready room it is null',implies(not(rp),eq(r.nil??'false','true')));

  const prevented=t.bool('defaultPrevented'),button=t.int('button'),alt=t.bool('altKey'),ctrl=t.bool('ctrlKey'),shift=t.bool('shiftKey'),meta=t.bool('metaKey');
  const current=t.int('stationRoom'),currentGiven=t.bool('stationRoomGiven');
  const homeEnv={'event.defaultPrevented':{sort:'Bool',code:prevented},'event.button':{sort:'Int',code:button},'event.altKey':{sort:'Bool',code:alt},
    'event.ctrlKey':{sort:'Bool',code:ctrl},'event.shiftKey':{sort:'Bool',code:shift},'event.metaKey':{sort:'Bool',code:meta},
    'station.room.get().id':text(current,{present:currentGiven,nil:'true'})};
  const homeCalls=['event.preventDefault','station.focus','station.setView','page.enter'];
  const h=guarded(t,source,home,'Hud.home',{},'prevent focus view enter','e87a78f37a4d5c935000c1a20f6fdb68aef2e3a829e88f217b92d5463c2b5f3f',
    'MouseEvent flags are Booleans and button is an integer. station.room.get() returns the current RoomStatus, whose id is a string or null. station.focus, station.setView and page.enter are opaque calls of the Station and PageCalls contracts. '+
    'The universal build passes the handler as onClick of the brand link and the DOM build delegates click events to it.',{
      holes:all(home.body,n=>ts.isExpressionStatement(n)).map(n=>n.expression),
      configure(f){f.guard=(e,pc)=>test(e,homeEnv,ctx,pc);},
      step(key,f,n,pc){act(f,n,pc,{},homeEnv,ctx,recorder(f,homeCalls));}});
  const go=and(not(prevented),eq(button,0),not(alt),not(ctrl),not(shift),not(meta));
  const lobby=and(currentGiven,eq(current,L('lobby')));
  t.prove('A click is taken over and its default prevented once, exactly when it is not already prevented, uses the primary button and has no modifier key',
    and(eq(did(h,'event.preventDefault'),go),once(h,'event.preventDefault')));
  t.prove('A taken click in the lobby clears the focus and widens the view, and anywhere else enters the lobby',
    and(eq(did(h,'station.focus'),and(go,lobby)),eq(did(h,'station.setView'),and(go,lobby)),eq(did(h,'page.enter'),and(go,not(lobby))),
      once(h,'station.focus'),once(h,'station.setView'),once(h,'page.enter')));
  const fargs=data(h,'station.focus').args??[],[fa=MISSING,fo=MISSING]=fargs,[va=MISSING]=data(h,'station.setView').args??[],[ea=MISSING]=data(h,'page.enter').args??[];
  t.prove('The lobby focus is cleared with null and no travel, the view becomes wide and the room entered is the lobby',
    and(bool(fargs.length===2),isNull(fa),bool(keysOf(fo)==='travel'),eq(flag(field(fo,'travel')),'false'),like(va,lit(ctx,'wide')),like(ea,lit(ctx,'lobby'))));

  const room=t.int('locationRoom'),kicker=t.int('kicker'),headline=t.int('headline');
  const roomEnv={...env,'room()':text(room),'page.content.rooms[room()].kicker':text(kicker),'page.content.rooms[room()].headline':{sort:'Lines',code:headline},
    roomCodes:{sort:'Table',rows:codes}};
  const placeJsx=result(place);
  source.review('Hud location JSX',[place],'ac479b265e3aa2a1cc7e2691cf1003f6cc0ccc4aa15a8725552b783b97c1f74c',holes(placeJsx));
  source.account(t,place,'Hud.location','body',{notes:RUN+CODES+'The kicker, the headline list and the brand of the content are identity codes, and roomCodes is the executed table of locations.ts, keyed by room id; '+
    'a key outside the table has no row, and the optional access then gives undefined. The compiler inlines both Show components: the block exists while shown() is truthy, reads shown() where the source reads room(), '+
    'and the inner Show becomes a conditional between the headline and brand spans, as the replay of every room of the shipped content shows.'});
  const loc=value(placeJsx,roomEnv,ctx),kick=kid(loc,0),head=kid(loc,1),inner=kid(head,0),shortSpan=kid(head,1);
  const outside=ne(room,L('lobby'));
  t.prove('The location block shows the kicker of the shown room',
    and(like(attr(loc,'class'),lit(ctx,'location')),like(attr(kick,'class'),lit(ctx,'kicker')),bool(kick.kids?.length===1),like(kid(kick,0),text(kicker))));
  const role=attr(head,'role'),level=optional(attr(head,'aria-level'));
  t.prove('Outside the lobby the location heading is a level one heading, and in the lobby it has neither role nor level',
    and(bool(keysOf(head)==='aria-level role'),eq(present(role),outside),implies(outside,like(role,lit(ctx,'heading'))),bool(!level.invalid),eq(level.present,outside),
      implies(outside,eq(level.code,1))));
  const fallback=attr(inner,'fallback'),headSpan=kid(inner,0),lines=kid(headSpan,0);
  t.prove('Outside the lobby the location shows the headline lines of the shown room through the line callback, and in the lobby the station brand',
    and(bool(inner.tag==='Show'&&inner.kids.length===1),eq(flag(attr(inner,'when')),outside),like(attr(fallback,'id'),lit(ctx,'brand')),like(kid(fallback,0),text(brand)),
      like(attr(headSpan,'class'),lit(ctx,'headline')),bool(lines.tag==='For'&&lines.kids.length===1&&kid(lines,0).node===line),eq(attr(lines,'each').code??'0',headline)));
  const short=kid(shortSpan,0);
  t.prove('The short location is the display name of the shown room in the room codes table, and absent for a room outside the table',
    and(like(attr(shortSpan,'class'),lit(ctx,'short-location')),
      ...rooms.map(k=>implies(eq(room,L(k)),like(short,lit(ctx,codes[k][2])))),implies(and(...rooms.map(k=>ne(room,L(k)))),not(present(short)))));
  assert.equal(line.body.getText(),'line');
  source.account(t,line,'Hud.line','shape',{notes:RUN+'Identity callback of For: each headline line is rendered unchanged. The replay renders a two-line headline as its two lines in order.'});

  const content=shippedContent(source),world=hudWorld(source,content),checks=[],runs={};
  const ctxOf=pairs=>sdk(ctx,tree,pairs);
  const script=[
    {status:'loading',id:null},{status:'ready',id:'lobby'},{status:'loading',id:'projects'},{status:'failed',id:'projects'},
    {status:'ready',id:'projects',focused:{pick:'exhibit sentinel'}},{status:'ready',id:'',projection:'catalogue'},
    {status:'ready',id:'writing',turned:true},{status:'ready',id:null,words:'other hint sentinel'},
  ];
  const roomOf=()=>{const d=kidsOf(world.out.value)[1];return d?.kind==='component'?attrs(d).room:'[missing]';};
  let before=roomOf();
  checks.push(when(and(eq(status,L('loading')),not(idGiven),not(prevGiven),not(prevNull)),observe(r,before,ctxOf([]))));
  runs.memo=[{room:'mounted',shown:before}];
  for(const s of script){
    world.focus(s.focused??null);world.project(s.projection??null);world.turned(!!s.turned);world.words(s.words??world.S.words);
    world.room({id:s.id,status:s.status,progress:1,label:''});
    const shownNow=roomOf();
    const idPremise=s.id===null?not(idGiven):s.id===''?and(idGiven,not(idSet),eq(roomId,L(''))):and(idGiven,idSet,eq(roomId,L(s.id)));
    const prevPremise=before===null?and(not(prevGiven),prevNull):before===undefined?and(not(prevGiven),not(prevNull)):
      typeof before==='string'?and(prevGiven,eq(prev,L(before))):'false';
    checks.push(when(and(eq(status,L(s.status)),idPremise,prevPremise),observe(r,shownNow,ctxOf([]))));
    const klass=world.out.value?.props?.class;
    checks.push(when(and(eq(status,L(s.status)),s.focused?focusGiven:not(focusGiven),s.projection?projectionGiven:not(projectionGiven)),observe(cls,klass,ctxOf([]))));
    const wordsNow=s.words??world.S.words,[,dn,hn]=kidsOf(world.out.value);
    const routed=and(typeof shownNow==='string'?and(shownGiven,eq(shown,L(shownNow))):not(shownGiven),s.turned?turned:not(turned),wordsSet);
    checks.push(when(routed,and(observeAttrs(dir,dn,ctxOf([[wordsNow,words]])),observeAttrs(hero,hn,ctxOf([[wordsNow,words]])))));
    runs.memo.push({room:s,shown:shownNow,class:describe(klass),hero:describe(hn?.kind==='component'?attrs(hn):{})});
    before=shownNow;
  }
  checks.push(bool(world.hints.length===1&&typeof world.hints[0]==='function'&&world.hints[0]()===before));
  const [header0]=kidsOf(world.out.value),[anchor0]=kidsOf(header0),[logo0]=kidsOf(anchor0),asked=[...new Set(world.urls)];
  checks.push(observeAttrs(link,anchor0,ctxOf([[world.S.url,url],[content.brand,brand]])),observe(logo,logo0,ctxOf([])),
    bool(asked.length>0),...asked.map(u=>observe(urlArgs[0]?.[0]??MISSING,u,ctxOf([]))),bool(world.errors.length===0));
  t.prove('Compiled executions keep the translated shown room, classes, brand link and hint routing over a room history, and the hint follows the shown room',and(...checks.splice(0)));
  const MARK={headline:'lines of the shown room'},OTHER={headline:'other lines'};
  const fold=list=>x=>{
    if(x.tag==='span'&&x.props.class==='headline')return [JSON.stringify(kids(x))===JSON.stringify(list)?MARK:OTHER];
  };
  const snapshot=(x,edit)=>{
    if(!x||typeof x!=='object'||x.kind!=='element')return x;
    const own=edit(x);
    return {kind:'element',tag:x.tag,props:{...x.props},children:own??kids(x).map(k=>snapshot(k,edit)),writes:[]};
  };
  const compiled=v=>{
    if(v?.sort==='Choice')return {...v,yes:compiled(v.yes),no:compiled(v.no)};
    if(v?.sort!=='Node')return v;
    if(v.tag==='Show')return {sort:'Choice',cond:flag(attr(v,'when')),yes:compiled(kid(v,0)),no:v.attrs.fallback?compiled(v.attrs.fallback):NONE};
    if(v.tag==='For')return {sort:'Lines',code:attr(v,'each').code??'0'};
    return {...v,kids:v.kids.map(compiled)};
  };
  const block=compiled(loc);runs.location=[];
  const visit=(w,brandText,list)=>{
    for(const [id,item] of list){
      w.room({id,status:'ready',progress:1,label:''});
      const header=kidsOf(w.out.value)[0],found=kidsOf(header)[1];
      const premise=and(eq(room,L(id)),typeof item.kicker==='string'?eq(kicker,L(item.kicker)):'false',eq(brand,L(brandText)));
      checks.push(when(premise,observe(block,snapshot(found,fold(item.headline)),ctxOf([[MARK,headline]]))));
      runs.location.push({room:id,output:describe(found)});
    }
  };
  visit(world,content.brand,Object.entries(content.rooms));
  const extra={brand:'brand sentinel',rooms:{projects:{kicker:'kicker sentinel',headline:['first line','second line']},lobby:{kicker:'lobby kicker sentinel',headline:['unused']}}};
  const other=hudWorld(source,extra);
  visit(other,extra.brand,Object.entries(extra.rooms));
  shielded(other.errors,()=>other.out.dispose());
  checks.push(bool(world.errors.length===0&&other.errors.length===0));
  t.prove('Compiled executions show the translated location block for every room of the shipped content and for a two-line headline',and(...checks.splice(0)));
  const anchor=kidsOf(kidsOf(world.out.value)[0])[0],onClick=anchor?.props?.onClick;
  const events=[{},{defaultPrevented:true},{button:1},{button:2},{altKey:true},{ctrlKey:true},{shiftKey:true},{metaKey:true}];
  runs.home=[];
  for(const id of ['lobby','projects',null])for(const e of events){
    world.w.current={id,status:'ready'};
    const ev={defaultPrevented:false,button:0,altKey:false,ctrlKey:false,shiftKey:false,metaKey:false,...e,prevented:0};
    ev.preventDefault=()=>{ev.prevented++;};
    const start=world.calls.length;
    if(typeof onClick==='function')shielded(world.errors,()=>onClick(ev));
    const got=world.calls.slice(start),call=name=>got.filter(c=>c[0]===name);
    const premise=and(e.defaultPrevented?prevented:not(prevented),eq(button,e.button??0),e.altKey?alt:not(alt),e.ctrlKey?ctrl:not(ctrl),e.shiftKey?shift:not(shift),e.metaKey?meta:not(meta),
      id===null?not(currentGiven):and(currentGiven,eq(current,L(id))));
    const f=call('focus'),v=call('setView'),n=call('enter');
    checks.push(when(premise,and(eq(did(h,'event.preventDefault'),bool(ev.prevented===1)),bool(ev.prevented<=1),eq(did(h,'station.focus'),bool(f.length===1)),
      eq(did(h,'station.setView'),bool(v.length===1)),eq(did(h,'page.enter'),bool(n.length===1)),bool(got.length===f.length+v.length+n.length),
      f.length?and(bool(f[0][1].length===2),observe(fa,f[0][1][0],ctxOf([])),observe(fo,f[0][1][1],ctxOf([]))):'true',
      v.length?observe(va,v[0][1][0],ctxOf([])):'true',n.length?observe(ea,n[0][1][0],ctxOf([])):'true')));
    runs.home.push([id,Object.entries(e).map(([k,x])=>k+'='+x).join(' ')||'plain',ev.prevented,got.map(c=>c[0]).join(' ')]);
  }
  shielded(world.errors,()=>world.out.dispose());
  checks.push(bool(typeof onClick==='function'&&world.errors.length===0));
  t.prove('Compiled executions of brand link clicks make exactly the translated calls with the translated arguments',and(...checks.splice(0)));
  const parity=domParity(source,path),dom=parity.dom,toggleAt=dom.indexOf('classList.toggle(');
  const opened=dom.lastIndexOf('return {',toggleAt),fieldText=opened<0?'':dom.slice(opened,dom.indexOf('}',opened));
  const fields=Object.fromEntries([...fieldText.matchAll(/^\s*([a-z]): (.*?),?$/gm)].map(x=>[x[1],x[2]]));
  const toggles=Object.fromEntries([...dom.matchAll(/([a-z]) !== _p\$\?\.\1 && _el\$\.classList\.toggle\("([a-z]+)", \1\)/g)].map(x=>[x[2],fields[x[1]]]));
  const classObject=(ts.isJsxElement(root)?root.openingElement:root).attributes.properties.find(a=>a.name.getText()==='class')?.initializer?.expression;
  const sourceTests=classObject&&ts.isObjectLiteralExpression(classObject)?Object.fromEntries(classObject.properties.map(x=>[x.name.getText(),x.initializer.getText()])):{};
  const normal=s=>{const q=String(s).replace(/"/g,"'");return q.startsWith('!!(')&&q.endsWith(')')?q.slice(3,-1):q;};
  t.prove('The DOM build toggles exactly the three classes of the translated class object, each on the truth of its source test',
    bool(Object.keys(toggles).join(' ')===Object.keys(sourceTests).join(' ')&&Object.keys(toggles).length===3&&Object.entries(sourceTests).every(([k,v])=>normal(toggles[k])===v)));
  t.facts={domParity:parity.same,domClassToggles:toggles,imports,roomCodes:Object.fromEntries(rooms.map(k=>[k,codes[k][2]])),
    lobbyUrlFor:[...new Set(world.urls)],projectionReadsState:world.projected.every(Boolean),runs};
  return t;
}

function picksRun(source,lockThere){
  const LOCK={element:'lock'},STATION={station:true},STATE=()=>({lock:null,cue:null}),PRIOR=()=>({lock:null,cue:null});
  const log=[];let disposed=0;
  const doc={getElementById:id=>{log.push(['getElementById',id]);return lockThere&&id==='lock'?LOCK:null;}};
  const view=createView(source,{modules:{
    'src/app/state/station.ts':{useStation:()=>({station:STATION})},
    'src/app/components/Things.tsx':{Things:component('./Things.tsx','Things')},
    'src/app/components/marks.ts':{createMarks:(...a)=>{log.push(['createMarks',a[0]===STATION,a[1]===LOCK,a.length]);return {state:STATE,dispose:()=>{disposed++;}};}},
  },globals:{document:doc}});
  const P=view.load(files.picks),mirror={state:PRIOR},errors=[];
  const out=shielded(errors,()=>view.mount(()=>P.Picks({mirror})))??{value:undefined,dispose:()=>{}};
  const mounted={calls:log.length,state:mirror.state};
  shielded(errors,()=>view.flush());
  const settledState=mirror.state,settledLog=[...log];
  shielded(errors,()=>out.dispose());
  const ids=new Map([[STATE,'state of the marks'],[PRIOR,'earlier state'],[P.quietMarks,'quietMarks']]);
  return {P,out,mounted,settledState,settledLog,finalState:mirror.state,disposed:()=>disposed,ids,log,STATE,PRIOR,errors};
}
export function ovlPicks(source){
  const path=files.picks,tree=source.tree(path);
  const quiet=local(tree,'quietMarks').initializer,m=fn(tree,'Picks'),root=result(m),settled=at(m,18),clean=at(m,21);
  const t=new Theory('ovl-picks','Picks mirrors the display marks while the lock element exists and restores the quiet state when it is disposed');
  const ctx=translation(t);
  const imports=pinImports(source,tree,'Picks imports','ebf0fa5c253985960f85d486b85b1626ec26590c0ab9cb3f3a9c87160094f8bc');
  source.review('Quiet marks state',[quiet],'4fcf1c59871f4a70c453eb5f00b23a402fdd4b59bad8bda2db57d9088727bdfa',[quiet.body]);
  source.account(t,quiet,'quietMarks','body',{notes:'An arrow returning an object literal makes a new object on every call, as the replay shows. The declared MarksState type is erased.'});
  const q=value(quiet.body,{},ctx);
  t.prove('quietMarks returns exactly a null lock and a null cue',and(bool(keysOf(q)==='cue lock'),isNull(field(q,'lock')),isNull(field(q,'cue'))));
  source.review('Picks wiring',[m],'abc154ecae297dcb5b21c32e4f3fa335ee2a13ae3063c0d7a5cc900638f9d78b',[settled,root]);
  source.account(t,m,'Picks','body',{notes:RUN+SETTLED+'Things stands for Things.tsx, the picks component, and is a recording component here. useStation gives the station. The settled callback is accounted separately.'});
  const things=node(root,{},ctx);
  t.prove('Picks renders the picks component alone, without props or children',bool(things.tag==='Things'&&keysOf(things)===''&&things.kids.length===0));

  const found=t.bool('lockFound'),lockEl=t.int('lockElement'),made=t.int('createdMarks'),madeState=t.int('marksState'),mirrorObj=t.int('mirror');
  const prior=t.int('priorState'),station=t.int('station'),qm=t.int('quietMarks');
  t.assume(ne(lockEl,0),ne(made,0));
  const kinds={lock:'Id',marks:'Id',mirror:'Id','mirror.state':'Id'};
  const statics={'props.mirror':Id(mirrorObj),station:Id(station),'marks.state':Id(madeState),quietMarks:Id(qm)};
  const [decl,gate,give]=settled.body.statements;
  assert(ts.isVariableStatement(decl)&&ts.isIfStatement(gate)&&ts.isReturnStatement(give));
  let returned;
  const s=guarded(t,source,settled,'Picks.settled',{lock:{sort:'Int',code:'0'},marks:{sort:'Int',code:'0'},mirror:{sort:'Int',code:'0'},'mirror.state':{sort:'Int',code:prior}},
    'setup mirror cleanup','1b4a34cea37bbb93fe2b9d651a5d65c92767cf1a64f75b7e39f8ad9d7e66e15a',
    'document.getElementById returns the element with that id or null, and an element is truthy. createMarks stands for marks.ts: it returns an object, whose state and dispose methods the callbacks use. '+
    'props.mirror is the PicksMirror object of main.tsx; mirror.state is its state field, which starts with an earlier state. quietMarks is the function declared above, an identity code. '+SETTLED,{
      holes:[...decl.declarationList.declarations.map(d=>d.initializer),expression(gate.thenStatement),give.expression],
      configure(f){f.guard=(e,pc)=>test(e,scope(f,kinds,statics),ctx,pc);},
      step(key,f,n,pc){
        if(key==='cleanup'){returned=value(n,scope(f,kinds,statics),ctx,pc);return;}
        act(f,n,pc,kinds,statics,ctx,{
          'document.getElementById':(args,g)=>{f.emit('getElementById',g,{args});return Id(ite(found,lockEl,0));},
          createMarks:(args,g)=>{f.emit('createMarks',g,{args});return Id(made);}});
      }});
  const [ga=MISSING]=data(s,'getElementById').args??[],[cs=MISSING,cl=MISSING]=data(s,'createMarks').args??[];
  t.prove('The display lock is looked up once by its id, and the marks are made once, exactly when it exists, from the station and that element',
    and(eq(did(s,'getElementById'),'true'),once(s,'getElementById'),like(ga,lit(ctx,'lock')),eq(did(s,'createMarks'),found),once(s,'createMarks'),
      implies(found,and(eq(cs.code??'-1',station),eq(cl.code??'-1',lockEl)))));
  t.prove('After settling, the mirror reads the marks state exactly when marks were made and otherwise keeps its earlier state',
    eq(s.get('mirror.state'),ite(found,madeState,prior)));
  t.prove('The settled callback always returns the cleanup function',and(eq(s.result.ret,'true'),bool(returned?.node===clean)));
  const c=guarded(t,source,clean,'Picks.cleanup',{marks:{sort:'Int',code:s.get('marks')},'mirror.state':{sort:'Int',code:s.get('mirror.state')}},
    'dispose restore','6af19a153be665a2d1f83ba6fc88de2e38bcbb0e82483b035b74127c4a9b90d6','The cleanup closes over the marks and mirror of the settled callback, whose model gives their values. marks.dispose stands for the dispose method of marks.ts. '+SETTLED,{
      holes:clean.body.statements.map(n=>expression(n)),
      step(key,f,n,pc){act(f,n,pc,{marks:'Id','mirror.state':'Id'},{quietMarks:Id(qm)},ctx,recorder(f,['marks.dispose']));}});
  t.prove('The cleanup disposes the marks once exactly when they were made and always restores the quiet marks state',
    and(eq(did(c,'marks.dispose'),found),once(c,'marks.dispose'),eq(c.get('mirror.state'),qm)));

  const checks=[],runs=[];
  for(const there of [true,false]){
    const r=picksRun(source,there),code=x=>x===r.STATE?madeState:x===r.PRIOR?prior:x===r.P.quietMarks?qm:'-1';
    const made1=r.settledLog.filter(x=>x[0]==='createMarks'),looked=r.settledLog.filter(x=>x[0]==='getElementById');
    checks.push(when(there?found:not(found),and(eq(did(s,'createMarks'),bool(made1.length===1)),bool(made1.every(x=>x[1]&&x[2]&&x[3]===2)),
      bool(looked.length===1&&looked[0][1]==='lock'&&r.mounted.calls===0&&r.mounted.state===r.PRIOR),eq(s.get('mirror.state'),code(r.settledState)),
      eq(did(c,'marks.dispose'),bool(r.disposed()===1)),bool(r.disposed()<=1),eq(c.get('mirror.state'),code(r.finalState)),bool(r.errors.length===0))));
    checks.push(observe(things,r.out.value,sdk(ctx,tree,[])));
    runs.push({lock:there,calls:r.log.map(x=>x[0]+(x[0]==='getElementById'?' '+x[1]:'')),settled:r.ids.get(r.settledState),disposed:r.disposed(),final:r.ids.get(r.finalState),output:describe(r.out.value)});
  }
  const quietRun=picksRun(source,false),P=quietRun.P,a=P.quietMarks(),b=P.quietMarks();
  checks.push(observe(q,a,sdk(ctx,tree,[])),bool(a!==b&&quietRun.errors.length===0));
  t.prove('Compiled executions with and without the lock element make the translated calls, mirror the translated state and render the picks component',and(...checks));
  t.facts={domParity:domParity(source,path).same,imports,runs,quiet:describe(a),fresh:a!==b};
  return t;
}

function keysRun(source,withList){
  const S={label:'scroll label sentinel'},LIST={list:'list element'},bound=[];let cleaned=0,asked=0;
  const view=createView(source,{modules:{'src/content/scroll.ts':{bindScroll:(...a)=>{bound.push(a);return ()=>{cleaned++;};}}}});
  const {ScrollKeys}=view.load(files.keys),errors=[];
  const out=shielded(errors,()=>view.mount(()=>ScrollKeys({label:S.label,list:()=>{asked++;return withList?LIST:null;}})))??{value:undefined,dispose:()=>{}};
  const early=bound.length+asked;
  shielded(errors,()=>view.flush());
  const [up,down]=kidsOf(out.value),settledBound=[...bound],settledAsked=asked;
  shielded(errors,()=>out.dispose());
  return {S,LIST,out,up,down,early,bound:settledBound,asked:settledAsked,cleaned,after:bound.length,errors};
}
export function ovlScrollKeys(source){
  const path=files.keys,tree=source.tree(path),m=fn(tree,'ScrollKeys'),root=result(m),settled=at(m,8),upRef=at(m,13),downRef=at(m,14);
  const t=new Theory('ovl-scroll-keys','Scroll keys are a labelled group of up and down buttons bound to their list once it exists');
  const ctx=translation(t);
  const imports=pinImports(source,tree,'Scroll keys imports',
        '8ed09be9001ebe80d434432d5c03322e1e772a194538ac3bd7a5d4ab106a928a');
  source.review('Scroll keys JSX',[m],'aec65aefecf73e0b3aad91090049965f2792c644136978105bb683510a0e804f',[settled,...holes(root)]);
  source.account(t,m,'ScrollKeys','body',{notes:RUN+SETTLED+CODES+'The declarations of up and down without initializers are reviewed text. The refs and the settled callback are accounted separately. '+
    'The DOM build creates the same elements from a template, applies the same refs and sets the group label with setAttribute.'});
  const label=t.int('groupLabel');
  const keys=node(root,{'props.label':text(label)},ctx),upKey=kid(keys,0),downKey=kid(keys,1);
  t.prove('The keys form a group named by the page label',
    and(like(attr(keys,'aria-label'),text(label)),like(attr(keys,'role'),lit(ctx,'group')),like(attr(keys,'class'),lit(ctx,'holo-scroll')),bool(keys.kids?.length===2)));
  t.prove('The first key is a plain button labelled to scroll up that delivers itself to the up ref, and the second is labelled to scroll down and delivers itself to the down ref',
    and(...[[upKey,'Scroll up',upRef],[downKey,'Scroll down',downRef]].flatMap(([k,name,ref])=>[bool(k.tag==='button'&&keysOf(k)==='aria-label class ref type'),
      like(attr(k,'type'),lit(ctx,'button')),like(attr(k,'class'),lit(ctx,'holo-key')),like(attr(k,'aria-label'),lit(ctx,name)),bool(attr(k,'ref').node===ref)])));
  const upOld=t.int('upBefore'),downOld=t.int('downBefore'),upEl=t.int('upElement'),downEl=t.int('downElement');
  t.assume(ne(upEl,downEl));
  const refs={};
  for(const [ref,name,el,digest] of [[upRef,'ScrollKeys.upRef',upEl,'6d88dde4975bfc5fdff20ffbd8c51cb6e28f0be58a0b394042a4b4c1ae9a9611'],[downRef,'ScrollKeys.downRef',downEl,'6d88dde4975bfc5fdff20ffbd8c51cb6e28f0be58a0b394042a4b4c1ae9a9611']]){
    refs[name]=guarded(t,source,ref,name,{up:{sort:'Int',code:upOld},down:{sort:'Int',code:downOld}},'capture',digest,
      'A ref callback receives the element it is attached to, once, before the settled callback runs, as the replay shows. The two buttons are distinct elements.',{
        holes:ref.body.statements.map(n=>expression(n)),step(key,f,n,pc){act(f,n,pc,{up:'Id',down:'Id'},{el:Id(el)},ctx,{});}});
  }
  t.prove('The up ref stores its element as the up key and leaves the down key',and(eq(refs['ScrollKeys.upRef'].get('up'),upEl),eq(refs['ScrollKeys.upRef'].get('down'),downOld)));
  t.prove('The down ref stores its element as the down key and leaves the up key',and(eq(refs['ScrollKeys.downRef'].get('down'),downEl),eq(refs['ScrollKeys.downRef'].get('up'),upOld)));
  const got=t.int('listElement'),unbind=t.int('scrollCleanup');
  const kinds={list:'Id',up:'Id',down:'Id'},[read,gate]=settled.body.statements;
  assert(ts.isVariableStatement(read)&&ts.isIfStatement(gate)&&ts.isReturnStatement(gate.thenStatement));
  let returned;
  const s=guarded(t,source,settled,'ScrollKeys.settled',{list:{sort:'Int',code:'0'},up:{sort:'Int',code:upEl},down:{sort:'Int',code:downEl}},'read bind','695a4d38e20876460d7cb3bcc64ca951fe6fcce9b2cb6d8b7e2d61ed45e1b10d',
    'props.list is a getter of the scrolled list element or null, and an element is truthy. bindScroll stands for content/scroll.ts: it wires the keys to the list and returns its cleanup. '+
    'up and down hold the elements their refs delivered. '+SETTLED,{
      holes:[read.declarationList.declarations[0].initializer,gate.thenStatement.expression],
      configure(f){f.guard=(e,pc)=>test(e,scope(f,kinds),ctx,pc);},
      step(key,f,n,pc){
        const hooks={'props.list':(args,g)=>{f.emit('props.list',g,{args});return Id(got);},bindScroll:(args,g)=>{f.emit('bindScroll',g,{args});return Id(unbind);}};
        if(key==='bind'){returned=value(n,scope(f,kinds),{...ctx,calls:hooks},pc);return;}
        act(f,n,pc,kinds,{},ctx,hooks);
      }});
  const [b0=MISSING,b1=MISSING,b2=MISSING]=data(s,'bindScroll').args??[];
  t.prove('Scrolling is bound once, exactly when the list getter returns an element, to that list with the up key and then the down key',
    and(eq(did(s,'props.list'),'true'),once(s,'props.list'),eq(did(s,'bindScroll'),ne(got,0)),once(s,'bindScroll'),eq(b0.code??'-1',got),eq(b1.code??'-1',upEl),eq(b2.code??'-1',downEl)));
  t.prove('The settled callback returns the scroll cleanup when it binds and nothing otherwise',
    and(eq(s.result.ret,ne(got,0)),eq(s.result.next,eq(got,0)),eq(returned?.code??'-1',unbind)));
  const checks=[],runs=[];
  for(const withList of [true,false]){
    const r=keysRun(source,withList),[call]=r.bound;
    checks.push(when(withList?ne(got,0):eq(got,0),and(eq(did(s,'bindScroll'),bool(r.bound.length===1)),bool(r.early===0&&r.asked===1),
      call?bool(call.length===3&&call[0]===r.LIST&&call[1]===r.up&&call[2]===r.down&&r.up!==r.down):'true',bool(r.cleaned===(withList?1:0)&&r.after===r.bound.length),
      bool(r.errors.length===0))));
    checks.push(observe(without(keys,'ref'),r.out.value,sdk(ctx,tree,[[r.S.label,label]])));
    runs.push({list:withList,bound:r.bound.length,cleaned:r.cleaned,output:describe(r.out.value)});
  }
  t.prove('Compiled executions render the translated keys, give the two buttons to bindScroll in order exactly when the list exists and run its cleanup at disposal',and(...checks));
  t.facts={domParity:domParity(source,path).same,imports,runs};
  return t;
}

function cardRun(source,script,journal){
  let card=null,stops=0;const frames=[];
  const station={routeCard:()=>card,onFrame:f=>{frames.push(f);return ()=>{stops++;journal.push(['stop']);};}};
  const modules={'src/app/state/station.ts':{useStation:()=>({station})}};
  const view=createView(source,{modules}),base=view.renderer;
  modules['arcadia-renderer']={...base,createElement(tag,props){
    const n=base.createElement(tag,props),style=n.props.style??{};
    Object.defineProperties(n,{
      hidden:{get:()=>n.props.hidden,set:v=>{journal.push(['hidden',v]);n.props.hidden=v;}},
      firstChild:{get:()=>n.children[0]??null},
      replaceChildren:{value:(...xs)=>{journal.push(['replaceChildren',xs]);n.children=[...xs];}},
      setAttribute:{value:(k,v)=>{journal.push(['setAttribute',k,v]);n.props[k]=v;}},
      style:{value:new Proxy(style,{set:(o,k,v)=>{journal.push(['style',k,v]);o[k]=v;return true;}})},
    });
    return n;
  }};
  const errors=[],{RouteCard}=view.load(files.card);
  const out=shielded(errors,()=>view.mount(()=>RouteCard()))??{value:undefined,dispose:()=>{}};
  const box=out.value&&typeof out.value==='object'?out.value:{kind:'missing',props:{style:{}},children:[],firstChild:null};
  const initial={...box.props,style:{...box.props.style}};
  const steps=[];
  const capture=()=>({last:steps.length?steps.at(-1).card:null,first:box.firstChild,aria:box.props['aria-label'],hidden:box.props.hidden});
  for(const [k,next] of script.entries()){
    card=next;
    const pre=capture(),start=journal.length;
    shielded(errors,()=>{if(k===0)view.flush();else frames[0]?.();});
    steps.push({card:next,pre,ops:journal.slice(start),post:capture()});
  }
  const end=journal.length;
  shielded(errors,()=>out.dispose());
  return {box,initial,steps,frames:frames.length,cleanup:journal.slice(end),stops,errors};
}
const canvas=(name,journal)=>({name,style:new Proxy({},{set:(o,k,v)=>{journal.push(['image',name,k,v]);o[k]=v;return true;}})});
export function ovlRouteCard(source){
  const path=files.card,tree=source.tree(path),m=fn(tree,'RouteCard'),root=result(m);
  const settled=at(m,9),paint=fn(settled,'paint'),clean=at(m,27),ref=at(m,29);
  const t=new Theory('ovl-route-card','The route card box shows the focused card image with its label at the card rectangle and hides without a card');
  const ctx=translation(t),L=s=>ctx.lits.code(s);
  const imports=pinImports(source,tree,'Route card imports','130ace8baed30f0861db07276a0914f2e7df1235944726e02134c3ef55595f07');
  source.review('Route card JSX',[m],'4ed05e36ddf653ea95f5e1d8460bcfbf26cb0da73e957fb656976246d1a4c8ac',[settled,...holes(root)]);
  source.account(t,m,'RouteCard','body',{notes:RUN+SETTLED+'useStation gives the station. The hidden attribute is a Boolean shorthand, reviewed text, so the box starts hidden. '+
    'The DOM build makes the same box from a template with the same id, role, hidden attribute and inline style, and applies the same ref. '+
    'The declaration let box without an initializer is reviewed text. The settled callback and the ref are accounted separately.'});
  const box=node(root,{},ctx),style=attr(box,'style');
  t.prove('The card box is an image element that starts hidden and empty, fixed at the top left corner on layer 1 and transparent to the pointer, and it is delivered to the box ref',
    and(bool(box.tag==='div'&&keysOf(box)==='hidden id ref role style'),like(attr(box,'id'),lit(ctx,'route-card')),like(attr(box,'role'),lit(ctx,'img')),
      eq(attr(box,'hidden').sort==='Bool'?attr(box,'hidden').code:'false','true'),
      bool(keysOf(style)==='left pointer-events position top z-index'),like(field(style,'position'),lit(ctx,'fixed')),like(field(style,'left'),lit(ctx,'0')),
      like(field(style,'top'),lit(ctx,'0')),like(field(style,'z-index'),lit(ctx,'1')),like(field(style,'pointer-events'),lit(ctx,'none')),bool(attr(box,'ref').node===ref),
      bool(box.kids?.length===0)));
  const el=t.int('boxElement'),boxOld=t.int('boxBefore');
  const r=guarded(t,source,ref,'RouteCard.boxRef',{box:{sort:'Int',code:boxOld}},'capture','6d88dde4975bfc5fdff20ffbd8c51cb6e28f0be58a0b394042a4b4c1ae9a9611','The ref receives the box element once, before the settled callback runs.',{
    holes:ref.body.statements.map(n=>expression(n)),step(key,f,n,pc){act(f,n,pc,{box:'Id'},{el:Id(el)},ctx,{});}});
  t.prove('The box ref stores its element as the box',eq(r.get('box'),el));
  const paintFn=t.int('paintFunction'),stopFn=t.int('frameStop');
  const [lastDecl,,firstCall,register,give]=settled.body.statements;
  assert(ts.isVariableStatement(lastDecl)&&ts.isExpressionStatement(firstCall)&&ts.isVariableStatement(register)&&ts.isReturnStatement(give));
  let lastInit,lastInitNull,cleanup;
  const s=guarded(t,source,settled,'RouteCard.settled',{last:{sort:'Int',code:t.int('lastBefore')},'last.nil':{sort:'Bool',code:'false'},stop:{sort:'Int',code:'0'}},
    'init declare first register cleanup','7d4ede19f01ba527cffdc975b597a00af0e427765278dbd878b186c6f152553c',
    'station.onFrame registers a callback for every animation frame and returns the function that stops it (Station contract). paint is the function declared here; its body is accounted separately. '+
    'The declared type of last is reviewed text. last carries a null flag, so its initial value is shown to be null and not undefined. '+SETTLED,{
      holes:[lastDecl.declarationList.declarations[0].initializer,paint,firstCall.expression,register.declarationList.declarations[0].initializer,give.expression],
      step(key,f,n,pc){
        const hooks={paint:(args,g)=>{f.emit('paint',g,{args});return NONE;},'station.onFrame':(args,g)=>{f.emit('onFrame',g,{args});return Id(stopFn);}};
        if(key==='cleanup'){cleanup=value(n,scope(f,{}),ctx,pc);return;}
        act(f,n,pc,{last:'Id',stop:'Id'},{paint:Id(paintFn)},ctx,hooks);
        if(key==='init'){lastInit=f.get('last');lastInitNull=f.get('last.nil');}
      }});
  const [frameArg=MISSING]=data(s,'onFrame').args??[];
  t.prove('The settled callback starts from no card, paints at once, then registers the same paint function for every frame and returns the cleanup',
    and(eq(lastInit??'-1','0'),eq(lastInitNull??'false','true'),eq(did(s,'paint'),'true'),once(s,'paint'),bool((data(s,'paint').args??[1]).length===0),eq(did(s,'onFrame'),'true'),once(s,'onFrame'),
      eq(frameArg.code??'-1',paintFn),eq(s.get('stop'),stopFn),eq(s.result.ret,'true'),bool(cleanup?.node===clean)));
  const last0=t.int('lastCard'),first0=t.int('shownImage'),aria0=t.int('shownLabel'),hidden0=t.bool('boxHidden');
  const hasRoute=t.bool('stationHasRouteCard'),given=t.int('routeCard'),img=t.int('cardImage'),lbl=t.int('cardLabel');
  const rx=t.int('rectX'),ry=t.int('rectY'),rw=t.int('rectWidth'),rh=t.int('rectHeight');
  const lastImage=t.int('lastCardImage'),lastLabel=t.int('lastCardLabel');
  t.assume(implies(ne(given,0),ne(img,0)));
  const kinds={card:'Id',last:'Id','box.hidden':'Bool','box.firstChild':'Id',aria:'Int','image.style.display':'Text','image.style.width':'Text','image.style.height':'Text'};
  const statics={'station.routeCard':Id(ite(hasRoute,1,0)),image:Id(img),label:text(lbl),'rect.x':{sort:'Int',code:rx},'rect.y':{sort:'Int',code:ry},
    'rect.width':{sort:'Int',code:rw},'rect.height':{sort:'Int',code:rh}};
  const unpack=paint.body.statements[4];
  assert.equal(unpack.getText(),'const { image, rect, label } = card;');
  const replace=(f,args,g)=>{f.emit('replaceChildren',g,{args});f.set('box.firstChild',{sort:'Int',code:args.length?stored(args[0],'Id').code:'0'},g);return NONE;};
  const p=guarded(t,source,paint,'RouteCard.paint',{card:{sort:'Int',code:'0'},'card.nil':{sort:'Bool',code:'true'},last:{sort:'Int',code:last0},'last.nil':{sort:'Bool',code:'true'},
    'box.hidden':{sort:'Bool',code:hidden0},
    'box.firstChild':{sort:'Int',code:first0},aria:{sort:'Int',code:aria0},'image.style.display':{sort:'Int',code:t.int('imageDisplay')},
    'image.style.width':{sort:'Int',code:t.int('imageWidth')},'image.style.height':{sort:'Int',code:t.int('imageHeight')}},
    'read remember hide empty unpack display imageWidth imageHeight install label move width height show','190889dbd87826f83b00b3d9af00009323fd38c1b40d8ddec9f7c283f0846a7a',
    'station.routeCard, optional in the Station type, returns the screen copy of the focused route card or null. A card is never mutated: the engine (routemap.ts reveal) makes a new screen object when the rectangle changes, '+
    'so a card equal to the last one has the same image, rectangle and label. The card image is a canvas element, never null. The engine rounds every rectangle value with Math.round, so they are integers; the code only formats them. '+
    'The destructuring of the card is reviewed text, and its fields are the inputs image, rect and label. last is the variable of the settled callback. aria is the aria-label attribute of the box, 0 before any. '+
    'card and last carry a null flag, so === tells null from undefined. An absent last is null: the settled callback starts it at null and every paint stores a card that is null when absent, both proved here. '+
    'The box style writes are effects compared with their expected text; rendering by the browser is outside the model.',{
      holes:[paint.body.statements[0].declarationList.declarations[0].initializer,...all(paint.body,n=>ts.isExpressionStatement(n)).map(n=>n.expression)],
      configure(f){f.guard=(e,pc)=>test(e,scope(f,kinds,statics),ctx,pc);},
      step(key,f,n,pc){
        if(key==='unpack')return;
        act(f,n,pc,kinds,statics,ctx,{
          'station.routeCard':(args,g)=>{f.emit('routeCard',g,{args});return Id(given);},
          'box.replaceChildren':(args,g)=>replace(f,args,g),
          'box.setAttribute':(args,g)=>{
            f.emit('setAttribute',g,{args});
            const [k=MISSING,v=MISSING]=args,isAria=like(k,lit(ctx,'aria-label'));
            if(v.sort==='Text')f.set('aria',{sort:'Int',code:ite(isAria,stored(v,'Text').code,f.get('aria'))},g);
            return NONE;
          }});
      }});
  const C=p.get('card'),F=p.get('box.firstChild'),A=p.get('aria'),H=p.get('box.hidden'),Last=p.get('last');
  const fresh=and(ne(C,0),ne(C,last0));
  const writes=['remember','hide','empty','unpack','display','imageWidth','imageHeight','install','label','move','width','height','show'];
  t.prove('The painted card is the station route card, or null when the station has no route card or returns none, and it becomes the last card',
    and(eq(C,ite(hasRoute,given,0)),implies(eq(C,0),and(p.get('card.nil'),p.get('last.nil'))),eq(did(p,'routeCard'),hasRoute),once(p,'routeCard'),eq(Last,C)));
  t.prove('An unchanged card changes nothing',implies(eq(C,last0),and(...writes.map(k=>not(did(p,k))),eq(F,first0),eq(A,aria0),eq(H,hidden0))));
  const gone=and(eq(C,0),ne(last0,0));
  t.prove('A card that turns null hides and empties the box, which happens only then, and draws nothing else',
    and(eq(did(p,'hide'),gone),eq(did(p,'empty'),gone),implies(gone,and(H,eq(F,0),eq(A,aria0),did(p,'remember'),...writes.slice(3).map(k=>not(did(p,k)))))));
  const styled=['display','imageWidth','imageHeight','install','label'];
  t.prove('A new card installs its image, styled to fill the box, and its label exactly when the image is not already shown',
    and(...styled.map(k=>eq(did(p,k),and(fresh,ne(img,first0)))),
      implies(and(fresh,ne(img,first0)),and(eq(F,img),eq(A,lbl),eq(p.get('image.style.display'),L('block')),eq(p.get('image.style.width'),L('100%')),eq(p.get('image.style.height'),L('100%'))))));
  const writeOf=prop=>p.calls('write box.style.'+prop)[0];
  const placed=[['transform',tpl('translate(',{sort:'Int',code:rx},'px, ',{sort:'Int',code:ry},'px)')],['width',tpl({sort:'Int',code:rw},'px')],['height',tpl({sort:'Int',code:rh},'px')]];
  t.prove('Every new card moves the box to its rectangle with a pixel translate, sets its pixel width and height and shows it',
    and(implies(fresh,not(H)),eq(did(p,'show'),fresh),...placed.map(([prop,want])=>{
      const w=writeOf(prop);
      return w?and(eq(w.pc,fresh),bool(p.calls('write box.style.'+prop).length===1),sameTemplate(w.data.value,want)):'false';
    })));
  const before=and(implies(eq(last0,0),and(hidden0,eq(first0,0))),implies(ne(last0,0),and(not(hidden0),eq(first0,lastImage),eq(aria0,lastLabel))));
  const sameCard=implies(and(ne(C,0),eq(C,last0)),and(eq(img,lastImage),eq(lbl,lastLabel)));
  const sameImage=implies(and(eq(img,first0),ne(first0,0)),eq(lbl,aria0));
  const after=and(implies(eq(C,0),and(H,eq(F,0))),implies(ne(C,0),and(not(H),eq(F,img),eq(A,lbl))),eq(Last,C));
  t.prove('Painting keeps the box showing exactly the last card, hidden and empty without one and otherwise visible with its image and label, while cards keep their fields and a shown image keeps its label',
    implies(and(before,sameCard,sameImage),after));
  t.goal('A new card that reuses the shown image with another label leaves the old label on the box',
    and(before,sameCard,fresh,eq(img,first0),ne(first0,0),ne(lbl,aria0),ne(A,lbl)),'sat','boundary');
  const firstEnd=t.int('imageAtCleanup');
  const z=guarded(t,source,clean,'RouteCard.cleanup',{'box.firstChild':{sort:'Int',code:firstEnd}},'stop empty','6af19a153be665a2d1f83ba6fc88de2e38bcbb0e82483b035b74127c4a9b90d6',
    'stop is the function station.onFrame returned, so calling it ends the frame callbacks. '+SETTLED,{
      holes:clean.body.statements.map(n=>expression(n)),
      step(key,f,n,pc){act(f,n,pc,{'box.firstChild':'Id'},{stop:Id(stopFn)},ctx,{stop:(args,g)=>{f.emit('stopFrames',g,{args});return NONE;},
        'box.replaceChildren':(args,g)=>replace(f,args,g)});}});
  const order=z.effects.filter(e=>['stopFrames','replaceChildren'].includes(e.name)).map(e=>e.name).join(' ');
  t.prove('The cleanup stops the frame callback and then empties the box',and(eq(did(z,'stopFrames'),'true'),once(z,'stopFrames'),eq(z.get('box.firstChild'),'0'),bool(order==='stopFrames replaceChildren')));

  const journal=[],I1=canvas('I1',journal),I2=canvas('I2',journal);
  const card=(image,x,y,width,height,label)=>({image,rect:{x,y,width,height},label});
  const A1=card(I1,12,30,320,180,'Card A'),A2=card(I1,14,31,322,181,'Card A'),B=card(I2,-5,7,300,200,'Card B'),C1=card(I2,0,0,10,20,'Card C'),D=card(I2,1,2,3,4,'Card D');
  const names=new Map([[A1,'A'],[A2,'A moved'],[B,'B'],[C1,'C'],[D,'D reusing the image of C']]);
  const run=cardRun(source,[null,A1,A1,A2,B,null,null,C1,D,D],journal);
  const ids=new Map([[null,0],[A1,1],[A2,2],[B,3],[C1,4],[D,5],[I1,11],[I2,12]]),idOf=x=>ids.get(x)??-1;
  const ariaCode=a=>a===undefined?'0':L(a);
  const checks=[observeAttrs(without(box,'ref'),{kind:'element',tag:'div',props:run.initial},sdk(ctx,tree,[]))];
  const count=(ops,f)=>ops.filter(f).length;
  const rows=[];
  for(const [k,st] of run.steps.entries()){
    const c=st.card,ops=st.ops;
    const premise=and(eq(last0,idOf(st.pre.last)),eq(first0,idOf(st.pre.first)),eq(aria0,ariaCode(st.pre.aria)),st.pre.hidden?hidden0:not(hidden0),hasRoute,eq(given,idOf(c)),
      ...(c?[eq(img,idOf(c.image)),eq(lbl,L(c.label)),eq(rx,numeral(c.rect.x)),eq(ry,numeral(c.rect.y)),eq(rw,numeral(c.rect.width)),eq(rh,numeral(c.rect.height))]:[]));
    const wrote=prop=>ops.filter(o=>o[0]==='style'&&o[1]===prop),imageStyle=prop=>ops.filter(o=>o[0]==='image'&&o[2]===prop);
    const seenWrites=['transform','width','height'].map(prop=>{const w=writeOf(prop),o=wrote(prop);return o.length===1&&w?observe(w.data.value,o[0][2],sdk(ctx,tree,[])):'true';});
    const shown=['display','width','height'].map(prop=>{const o=imageStyle(prop);return o.length===1?eq(p.get('image.style.'+prop),L(o[0][3])):'true';});
    checks.push(when(premise,and(eq(did(p,'hide'),bool(count(ops,o=>o[0]==='hidden'&&o[1]===true)===1)),eq(did(p,'show'),bool(count(ops,o=>o[0]==='hidden'&&o[1]===false)===1)),
      bool(count(ops,o=>o[0]==='hidden')<=1),eq(did(p,'empty'),bool(count(ops,o=>o[0]==='replaceChildren'&&o[1].length===0)===1)),
      eq(did(p,'install'),bool(count(ops,o=>o[0]==='replaceChildren'&&o[1].length===1&&o[1][0]===c?.image)===1)),bool(count(ops,o=>o[0]==='replaceChildren')<=1),
      eq(did(p,'label'),bool(count(ops,o=>o[0]==='setAttribute'&&o[1]==='aria-label')===1)),bool(count(ops,o=>o[0]==='setAttribute')<=1),
      ...['move','width','height'].map((k,i)=>eq(did(p,k),bool(wrote(['transform','width','height'][i]).length===1))),bool(count(ops,o=>o[0]==='style')<=3),
      ...['display','imageWidth','imageHeight'].map((k,i)=>{const o=imageStyle(['display','width','height'][i]);return eq(did(p,k),bool(o.length===1&&o[0][1]===c?.image?.name));}),
      bool(count(ops,o=>o[0]==='image')<=3),...shown,eq(F,idOf(st.post.first)),eq(A,ariaCode(st.post.aria)),eq(H,bool(st.post.hidden===true)),eq(Last,idOf(c)),...seenWrites)));
    rows.push({frame:k,card:c?names.get(c):null,ops:ops.map(o=>o.map(x=>Array.isArray(x)?x.map(y=>y?.name??y).join(','):x?.name??x).join(' ')),
      shownImage:st.post.first?.name??null,label:st.post.aria??null,hidden:st.post.hidden});
  }
  checks.push(bool(run.frames===1&&run.stops===1&&JSON.stringify(run.cleanup.map(o=>o[0]+' '+(o[1]?.length??'')))==='["stop ","replaceChildren 0"]'&&run.box.firstChild===null&&
    run.errors.length===0));
  t.prove('Compiled executions of a scripted card history paint the translated effects and box state in every frame, and the cleanup stops and empties',and(...checks));
  const stale=rows.find(x=>x.card==='D reusing the image of C');
  t.facts={domParity:domParity(source,path).same,imports,frames:rows,cleanup:run.cleanup.map(o=>o[0]),staleLabel:{card:stale?.card,boxLabel:stale?.label,cardLabel:D.label},
    engine:'routemap.ts itinerary() draws one card per stop when the route first expands, and reveal() copies its image and label into each new screen object, so the shipped engine pairs one image with one label'};
  return t;
}

const contactPrefix='The links of Contact did not load: ';
function contactParts(source){
  const path=files.contact,tree=source.tree(path),m=fn(tree,'ContactRegion'),root=result(m),settled=at(m,10);
  const want=local(settled,'want').initializer,load=want.body.statements[2];
  assert(ts.isExpressionStatement(load),'Expected the third statement of want to be the load');
  const then=load.expression;
  assert(ts.isCallExpression(then)&&then.arguments.length===2,'Expected the load to register a success and a failure callback');
  const [ok,fail]=then.arguments,inner=ok.body.arguments?.[0];
  return {path,tree,m,root,settled,want,ok,fail,inner:inner&&ts.isArrowFunction(inner)?inner:undefined};
}
function contactWorld(source,{status='ready',links=1,fail=false}={}){
  const log=[],subs=[];
  const w={room:{id:'comms',status,progress:1,label:''},contact:{open:false,links:Array.from({length:links},(_,i)=>['link '+i,'address '+i])},fail};
  const station={room:{get:()=>w.room,subscribe:f=>{subs.push(f);log.push('subscribe');return ()=>log.push('unsubscribe');}},contact:{get:()=>w.contact}};
  const Contact=component('./Contact.tsx','Contact');
  const modules={'src/app/state/station.ts':{useStation:()=>({station})},'@solidjs/web':{Dynamic:component('@solidjs/web','Dynamic')}};
  Object.defineProperty(modules,'src/app/contact/Contact.tsx',{enumerable:true,get(){
    log.push('import');
    if(w.fail)throw new TypeError('Failed to fetch dynamically imported module');
    return {Contact};
  }});
  const view=createView(source,{modules,globals:{console:{error:(...a)=>log.push('error: '+a.join(' '))},Error}});
  const errors=[],{ContactRegion}=view.load(files.contact);
  const out=shielded(errors,()=>view.mount(()=>ContactRegion()))??{value:undefined,dispose:()=>{}};
  const step=f=>shielded(errors,f);
  return {w,log,subs,view,out,Contact,errors,flush:()=>step(()=>view.flush()),change:()=>step(()=>subs[0]?.()),dispose:()=>step(()=>out.dispose())};
}
export function ovlContact(source){
  const {path,tree,m,root,settled,want,ok,fail,inner}=contactParts(source);
  const t=new Theory('ovl-contact','The Contact region asks for its links once, on the first ready room with links, renders them when they load and logs a failed load');
  const ctx=translation(t),L=s=>ctx.lits.code(s);
  const imports=pinImports(source,tree,'Contact region imports','24d663512dc27332d38637077c9a6ba9d014bdebe1d6708c5d02d89190268dc8');
  const signal=all(m,n=>ts.isCallExpression(n)&&n.expression.getText()==='createSignal')[0];
  source.review('Contact region JSX',[m],'17a58c26bf2735252300068c9fb010853650e46fa30c1e92c66cbf8abb5f5988',[signal.arguments[0],settled,...holes(root)]);
  source.account(t,m,'ContactRegion','body',{notes:RUN+SETTLED+'useStation gives the station. Dynamic stands for @solidjs/web Dynamic, which renders the component it is given, and is a recording component here. '+
    'The signal holds a component function or undefined, and functions are truthy. The settled callback is accounted separately.'});
  const linksCode=t.int('loadedComponent'),linksSet=t.bool('componentLoaded');
  const loaded=text(linksCode,{present:linksSet});
  const initial=value(signal.arguments[0],{},ctx),frag=node(root,{'links()':loaded},ctx),choice=kid(frag,0);
  t.prove('The region starts with nothing loaded and renders Dynamic with the loaded component exactly when one is loaded, and nothing otherwise',
    and(eq(truthy(initial),'false'),bool(frag.tag===''&&frag.kids.length===1&&choice.sort==='Choice'),eq(choice.cond??'false',linksSet),
      bool(choice.yes?.tag==='Dynamic'&&keysOf(choice.yes)==='component'),like(attr(choice.yes,'component'),loaded),eq(choice.no?present(choice.no):'true','false')));
  const wantFn=t.int('wantFunction'),unsub=t.int('unsubscribe');
  const [askedDecl,wantDecl,firstCall,give]=settled.body.statements;
  assert(ts.isVariableStatement(askedDecl)&&ts.isVariableStatement(wantDecl)&&ts.isExpressionStatement(firstCall)&&ts.isReturnStatement(give));
  let askedInit,unsubscribe;
  const s=guarded(t,source,settled,'ContactRegion.settled',{asked:{sort:'Bool',code:t.bool('askedBefore')},want:{sort:'Int',code:'0'}},'init define first subscribe','688656b3f1b9beb9c6007212500218f44571f6e5bae6f03fa209a8b1892a7da6',
    'station.room.subscribe calls its callback on every room status change and returns the unsubscribe function (Readable contract). want is the arrow declared here; its body is accounted separately. '+SETTLED,{
      holes:[askedDecl.declarationList.declarations[0].initializer,want,firstCall.expression,give.expression],
      step(key,f,n,pc){
        const hooks={want:(args,g)=>{f.emit('want',g,{args});return NONE;},'station.room.subscribe':(args,g)=>{f.emit('room.subscribe',g,{args});return Id(unsub);}};
        if(key==='subscribe'){unsubscribe=value(n,scope(f,{asked:'Bool',want:'Id'}),{...ctx,calls:hooks},pc);return;}
        if(key==='define'){f.set('want',{sort:'Int',code:wantFn},pc);return;}
        act(f,n,pc,{asked:'Bool',want:'Id'},{},ctx,hooks);
        if(key==='init')askedInit=f.get('asked');
      }});
  const [sub=MISSING]=data(s,'room.subscribe').args??[];
  t.prove('The settled callback starts unasked, checks once at once, subscribes the same check to room changes and returns the unsubscribe function',
    and(eq(askedInit??'true','false'),eq(did(s,'want'),'true'),once(s,'want'),bool((data(s,'want').args??[1]).length===0),eq(did(s,'room.subscribe'),'true'),
      once(s,'room.subscribe'),eq(sub.code??'-1',wantFn),eq(unsubscribe?.code??'-1',unsub),eq(s.result.ret,'true')));
  const status=t.int('roomStatus'),count=t.int('contactLinks'),asked0=t.bool('asked'),promise=t.int('importPromise'),chained=t.int('thenPromise');
  t.assume(or(...['loading','ready','failed'].map(x=>eq(status,L(x)))),op('<=','0',count));
  const statics={'station.room.get().status':text(status),'station.contact.get().links.length':{sort:'Int',code:count}};
  const [,askStmt,loadStmt]=want.body.statements;
  const w=guarded(t,source,want,'ContactRegion.want',{asked:{sort:'Bool',code:asked0}},'ask load','55dfe768c952bb1af1481cd235c96b9212a6b35294ba86284d2e1e348b09730b',
    'station.room.get() is the current RoomStatus, whose status is loading, ready or failed, and station.contact.get() gives the current ContactInfo, read fresh from the room (station.ts contactNow); its links list has a natural length. '+
    'The engine installs a room before it stores its ready status (station.ts enter), so the check that runs on that change reads the links of the ready room. '+
    'A dynamic import returns a promise, and then registers the two callbacks, which are accounted separately. The import hook records the asked flag at the moment of the call.',{
      holes:[expression(askStmt),expression(loadStmt)],
      configure(f){f.guard=(e,pc)=>test(e,scope(f,{asked:'Bool'},statics),ctx,pc);},
      step(key,f,n,pc){act(f,n,pc,{asked:'Bool'},statics,ctx,{import:(args,g)=>{f.emit('import',g,{args,asked:f.get('asked')});return Id(promise);},
        '.then':(args,g,_,receiver)=>{f.emit('then',g,{args,receiver});return Id(chained);}});}});
  const askNow=and(not(asked0),eq(status,L('ready')),ne(count,0));
  t.prove('The links are loaded exactly when the region has not asked yet, the room is ready and Contact has links',
    and(eq(did(w,'import'),askNow),once(w,'import'),eq(did(w,'then'),askNow),once(w,'then')));
  t.prove('A load sets the asked flag first and the flag never resets, so a mount loads the links at most once',
    and(eq(w.get('asked'),or(asked0,did(w,'import'))),implies(did(w,'import'),not(asked0)),eq(did(w,'ask'),did(w,'load')),
      implies(did(w,'import'),data(w,'import').asked??'false')));
  const [spec=MISSING]=data(w,'import').args??[],th=data(w,'then');
  t.prove('A load imports the Contact module and handles the result with the success callback and the failure callback',
    and(bool((data(w,'import').args??[]).length===1),like(spec,lit(ctx,'./Contact.tsx')),eq(th.receiver?.code??'-1',promise),
      bool(th.args?.length===2&&th.args[0].node===ok&&th.args[1].node===fail)));
  t.goal('A ready room with links after an earlier load, including a failed one, does not load the links again',
    and(asked0,eq(status,L('ready')),ne(count,0),not(did(w,'import'))),'sat','boundary');
  const contact=t.int('contactExport'),isError=t.bool('errorValue'),message=t.int('errorMessage'),shown=t.int('errorString');
  let handed;
  source.review('Contact success callback',[ok],'f7b8c59e19a79deacb6312cfdc26ec8366ffeba76fcc812290e0538f11899487',[ok.body]);
  value(ok.body,{'m.Contact':Id(contact)},{...ctx,calls:{setLinks:args=>{handed=args;return NONE;}}});
  const update=handed?.[0]?.sort==='Function'?handed[0].node:undefined;
  source.account(t,ok,'ContactRegion.loaded','body',{notes:'The callback does not branch on the module, so its single execution with a sentinel module (parametricity) stands for every module. setLinks is the setter of a Solid signal: a function argument is an updater whose result becomes the value. '+
    'The module namespace has the Contact export of Contact.tsx.'});
  let updated=MISSING;
  if(inner){
    source.review('Contact updater',[inner],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[inner.body]);
    source.account(t,inner,'ContactRegion.updater','body',{notes:'Returns the Contact export of the loaded module unchanged; the Solid setter calls it once with the previous value, which it ignores.'});
    if(update===inner)updated=value(inner.body,{'m.Contact':Id(contact)},ctx);
  }
  t.prove('A loaded module hands setLinks one updater, which returns the Contact export, so the signal holds the component itself',
    and(bool(handed?.length===1&&update!==undefined&&update===inner),eq(updated.code??'-1',contact)));
  let logged;
  source.review('Contact failure callback',[fail],'4121665d2d17a3a4290041c2f5f72e90ac84706a2d664565bd3f483f23b9ea4a',[fail.body]);
  value(fail.body,{'e instanceof Error':{sort:'Bool',code:isError},'e.message':text(message),'String(e)':text(shown)},{...ctx,calls:{'console.error':args=>{logged=args;return NONE;}}});
  source.account(t,fail,'ContactRegion.failed','body',{notes:'The callback returns the result of console.error, undefined, and its effect is one console.error call. e.message of an Error is a string, and String(e) converts any other rejection value. '+
    'instanceof is checked against the Error of the page realm; the replays create their rejections in that realm, as a browser does for a failed dynamic import.'});
  t.prove('A failed load logs one error: the fixed prefix followed by the message of an Error, or by String(e) for any other value',
    and(bool(logged?.length===1),sameTemplate(logged?.[0]??MISSING,tpl(contactPrefix,pick(isError,text(message),text(shown))))));
  const checks=[],thrown=[];
  const [links,setLinks]=solid.createSignal(undefined);
  let calls=0;const Contact=()=>{calls++;return 'drawn';};
  const {loaded:okFn}=fragment([ok],['loaded'],{setLinks},'const loaded =');
  shielded(thrown,()=>{okFn({Contact});solid.flush();});
  checks.push(bool(links()===Contact&&calls===0));
  const errors=[];
  const {failed:failFn}=fragment([fail],['failed'],{console:{error:(...a)=>errors.push(a)},Error,String},'const failed =');
  shielded(thrown,()=>failFn(new TypeError('chunk missing')));shielded(thrown,()=>failFn('offline'));
  const errorTemplate=logged?.[0]??MISSING;
  checks.push(bool(errors.length===2&&errors.every(e=>e.length===1)),
    when(isError,observe(errorTemplate,errors[0]?.[0],sdk(ctx,tree,[['chunk missing',message]]))),
    when(not(isError),observe(errorTemplate,errors[1]?.[0],sdk(ctx,tree,[['offline',shown]]))));
  const quiet=contactWorld(source,{status:'loading',links:0});
  quiet.flush();
  const out=settle(quiet.out.value);
  checks.push(bool(out.length===0&&quiet.log.join()==='subscribe'&&quiet.subs.length===1));
  quiet.dispose();
  checks.push(bool(quiet.log.join()==='subscribe,unsubscribe'&&quiet.errors.length===0&&thrown.length===0));
  t.prove('Executions of the success and failure callbacks and a mount before any ready room match the translations',and(...checks));
  t.facts={domParity:domParity(source,path).same,imports,updater:{held:links()===Contact,called:calls},errors,quietMount:quiet.log};
  return t;
}
async function contactReplay(source,t){
  const pause=()=>new Promise(done=>setImmediate(done));
  const shownOf=x=>settle(x.out.value).map(c=>c?.name==='Dynamic'&&attrs(c).component===x.Contact?'Contact':describe(c));
  const scenarios={};
  {
    const x=contactWorld(source);
    x.flush();await pause();x.flush();
    const first=shownOf(x);
    x.change();await pause();x.flush();
    x.dispose();
    scenarios.readyAtMount={shown:first,log:x.log,ok:JSON.stringify(first)==='["Contact"]'&&x.log.join()==='subscribe,import,unsubscribe'&&x.errors.length===0};
  }
  {
    const x=contactWorld(source,{status:'loading'});
    x.flush();await pause();
    const before=shownOf(x);
    x.w.room={...x.w.room,status:'ready'};x.change();await pause();x.flush();
    const after=shownOf(x);x.dispose();
    scenarios.readyLater={before,after,log:x.log,ok:before.length===0&&JSON.stringify(after)==='["Contact"]'&&x.log.join()==='subscribe,import,unsubscribe'&&x.errors.length===0};
  }
  {
    const x=contactWorld(source,{links:0});
    x.flush();await pause();
    const before=shownOf(x);
    x.w.contact={open:true,links:[['link','address']]};x.change();await pause();x.flush();
    const after=shownOf(x);x.dispose();
    scenarios.linksLater={before,after,log:x.log,ok:before.length===0&&JSON.stringify(after)==='["Contact"]'&&x.log.join()==='subscribe,import,unsubscribe'&&x.errors.length===0};
  }
  {
    const x=contactWorld(source,{fail:true});
    x.flush();await pause();x.flush();
    const failed=shownOf(x);
    x.w.fail=false;
    for(const status of ['loading','ready','ready']){x.w.room={...x.w.room,status};x.change();await pause();x.flush();}
    const later=shownOf(x);x.dispose();
    scenarios.failedOnce={failed,later,log:x.log,ok:failed.length===0&&later.length===0&&x.errors.length===0&&
      x.log.join('|')==='subscribe|import|error: '+contactPrefix+'Failed to fetch dynamically imported module|unsubscribe'};
  }
  t.prove('Mounted executions load the links on the first ready room with links, render them through Dynamic, log a failed load once without retrying it and unsubscribe at disposal',
    bool(Object.values(scenarios).every(x=>x.ok)));
  t.facts.mounted=scenarios;
}

export async function appOverlays(source){
  const hud=ovlHud(source),picks=ovlPicks(source),keys=ovlScrollKeys(source),card=ovlRouteCard(source),contact=ovlContact(source);
  await contactReplay(source,contact);
  return [hud,picks,keys,card,contact];
}
