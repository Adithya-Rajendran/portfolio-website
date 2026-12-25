// The page-layer controls around the station: the camera view demo, the offer to read in another room, the stops menu
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { ts, fn, one, all, local, fragment } from '../lib/source.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite } from '../lib/logic.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { createView, domParity, jsxHoles, jsxTags, jsxTag, jsxAttr, importOf, term, text, truth, same, tokens, observe, observeAttrs,
  translation, attrs, kids, describe } from '../lib/ui-components.mjs';

const comp=name=>'src/app/components/'+name+'.tsx';
const STATION='src/app/state/station.ts',CONTENT='src/app/state/content.ts',PAGE='src/app/state/page.ts',TYPES='src/engine/types.ts';
const CONTENT_FILE='public/content.json';
const lineOf=n=>n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1;
const at=(root,line)=>one(root,n=>ts.isArrowFunction(n)&&lineOf(n)===line,'callback at '+line);
const unwrap=e=>{while(ts.isParenthesizedExpression(e))e=e.expression;return e;};
const tagOf=n=>(ts.isJsxElement(n)?n.openingElement:n).tagName.getText();
function returned(m){
  const list=m.body.statements,last=list[list.length-1];
  assert(ts.isReturnStatement(last)&&last.expression,'Expected a final return in '+m.name.text);
  return unwrap(last.expression);
}
const when=(p,x)=>p==='true'?x:implies(p,x);
const flag=b=>b?'true':'false';
const lit=(ctx,s)=>({...text(ctx.lits.code(s),{kind:'literal'}),value:s});
const NULL=text(0,{present:'false',kind:'none',nil:'true'});
const sdk=(ctx,tree,pairs,extra={})=>({...ctx,inputs:new Map(pairs),component:tag=>importOf(tree,tag),...extra});
const sum=xs=>xs.length?xs.reduce((a,b)=>op('+',a,b)):'0';
function attempt(f){try{return f();}catch{return null;}}
const sameText=(a,b)=>a?.sort==='Text'&&b?.sort==='Text'?attempt(()=>same(a,b))??'false':'false';
function scenario(checks,f){try{checks.push(f());}catch{checks.push('false');}}
function pinImports(source,tree,label,digest){
  const decls=tree.statements.filter(n=>ts.isImportDeclaration(n));
  source.review(label,decls,digest);
  return Object.fromEntries(decls.filter(n=>!n.importClause?.isTypeOnly).flatMap(n=>(n.importClause?.namedBindings?.elements??[])
    .filter(s=>!s.isTypeOnly).map(s=>[s.name.text,n.moduleSpecifier.text+'#'+(s.propertyName??s.name).text])));
}
function callOf(expr,env,ctx){
  const e=unwrap(expr);
  if(!ts.isCallExpression(e)||e.questionDotToken)return null;
  const args=attempt(()=>e.arguments.map(a=>term(a,env,ctx)));
  return args&&{callee:e.expression.getText(),args};
}
const calls=(c,callee,n)=>flag(c&&c.callee===callee&&c.args.length===n);
const test=(t,ctx,env)=>e=>attempt(()=>truth(term(e,env,ctx)))??t.bool(ctx.fresh('unmodelledTest'));
const rowsMatch=(rows,xs,ctx)=>Array.isArray(xs)&&xs.length===rows.length?and(...rows.map((r,k)=>observe(r,xs[k],ctx))):'false';
function wrapChild(view,modules,path,name,seen){
  const real=view.load(path)[name];
  modules[path]={[name]:props=>{seen.push(props);return real(props);}};
}
function domDifference(source,path){
  const {dom,universal}=domParity(source,path);
  const lines=code=>code.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('import {'));
  const a=lines(dom),b=lines(universal);
  return {domOnly:a.filter(l=>!b.includes(l)),universalOnly:b.filter(l=>!a.includes(l))};
}
function sameAsDom(source,path){
  assert(domParity(source,path).same,'DOM and universal output differ for '+path);
  return true;
}
const noRef=node=>({...node,attrs:Object.fromEntries(Object.entries(node.attrs).filter(([k])=>k!=='ref'))});
function literalUnion(type){
  assert(ts.isUnionTypeNode(type));
  return type.types.map(x=>{assert(ts.isLiteralTypeNode(x)&&ts.isStringLiteral(x.literal));return x.literal.text;});
}
function sheets(tree,path){
  return tree.statements.filter(n=>ts.isImportDeclaration(n)&&!n.importClause&&n.moduleSpecifier.text.endsWith('.css'))
    .map(n=>posix.normalize(posix.join(posix.dirname(path),n.moduleSpecifier.text)));
}
function styleClasses(source,paths){
  const out=new Set();
  for(const path of paths){
    const css=source.read(path).replace(/\/\*[\s\S]*?\*\//g,'');
    let start=0;
    for(let i=0;i<css.length;i++){
      if(css[i]==='{'){
        const prelude=css.slice(start,i).trim();
        if(!prelude.startsWith('@'))for(const m of prelude.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g))out.add(m[1]);
        start=i+1;
      }
      else if(css[i]==='}'||css[i]===';')start=i+1;
    }
  }
  return [...out].sort();
}
function styled(v,classes,ctx){
  const list=v?attempt(()=>tokens(v,ctx.lits)):null;
  return list?.length?and(...list.map(x=>implies(x.when,or(...classes.map(c=>eq(x.code,ctx.lits.code(c))))))):'false';
}

const RUN='Pinned TypeScript and Solid 2.0.3 compiler output in universal mode, run in a VM with the browser build of solid-js 2.0.3, a recording host renderer and recording @ui-sdk/solid stubs. ';
const SAME='Its component calls, props objects and callbacks are byte-identical to the DOM build output. ';
const HOST='The DOM build differs from the executed universal output only in how host elements are made and wired (templates, className through readShallow, which returns a string unchanged, setAttribute and delegated click handlers that hold the same functions), as the facts list line by line; component calls, props objects, callbacks and inserted expressions are the same text. ';
const STYLE='Class names are checked against the class selectors of the stylesheet that the component imports, read from the pinned CSS; whether the rules apply as intended is outside the model. ';
const CODES='Page strings, objects and functions are identity codes. The code only forwards them, so one execution with distinct sentinels stands for every value. Literals have distinct codes, and absent values carry a presence flag and a null flag. ';
const CALL='The callback is a single call with no branch on its inputs. Its callee text and its translated arguments are the claim, and a replay through the compiled component calls it as the child does. ';
const STATION_STUB='useStation stands for the StationContext value {station, state} that main.tsx provides (proved in sta-context); station methods are opaque effects. ';

export function ctlDemo(source){
  const path=comp('Demo'),tree=source.tree(path),m=fn(tree,'Demo'),root=returned(m);
  const change=jsxAttr(jsxTag(root,'SegmentedControl'),'onChange');
  assert(ts.isArrowFunction(change));
  const decl=local(tree,'VIEWS'),table=decl.initializer;
  const viewType=one(source.tree(TYPES),n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='ViewName','type ViewName');
  const names=literalUnion(viewType.type);
  source.record('Camera view names',[viewType],undefined,'translated');
  const t=new Theory('ctl-demo','The page layer demo selects the station camera view among exactly the camera views and asks the station for the view chosen');
  const ctx=translation(t);
  const view=t.int('stationView'),next=t.int('reportedView'),list={sort:'Rows',code:t.int('demoChoices')};
  t.assume(or(...names.map(n=>eq(view,ctx.lits.code(n)))));
  const imports=pinImports(source,tree,'Demo imports','64e1e980819a4c7bcb06a903f1e62d583533b51a331de99f5174e735e2a693c2');
  source.review('Demo choices',[decl.parent.parent],'63b7fb090635308e65b4016f2dd2bdc16931e8814cb3cce01932429f92f28dda',[table]);
  source.review('Demo JSX',[m],'861186d9213e9d0b157be3c622e90b2af32fc446aa4660e34053bf730ed13666',jsxHoles(root));
  source.review('Demo view report',[change],'9e46e1633f90d7f8bb800a378fef16e97a53c1446cdba22c0439dc333db49689',[change.body]);
  const segNote='The real SegmentedControl of src/app/ui is loaded (ui-segmented proves that an SDK item is selected exactly when its value equals the root value and that onChange receives each non-null reported value unchanged), and the props Demo passes to it are recorded by a wrapper. ';
  const css=sheets(tree,path),classes=styleClasses(source,css);
  source.account(t,m,'Demo','body',{notes:RUN+HOST+CODES+STATION_STUB+'state.view() returns a ViewName, the union '+names.join(' | ')+' read from engine/types.ts. '+segNote+'The demo choices are the translated VIEWS literal, reviewed with its type. '+STYLE+'The real SegmentedControl renders its items in the order of the choices, and that order is claimed to be the order in which the ViewName union names the views; the union order has no meaning to TypeScript, so this claim only pins the shipped presentation.'});
  source.account(t,change,'Demo.onChange','body',{notes:RUN+CALL+segNote+'So the reported view is the value of a demo choice. station.setView is opaque; its type takes a ViewName.'});
  const rows=attempt(()=>{assert(ts.isArrayLiteralExpression(table));return table.elements.map(e=>term(e,{},ctx));})??[];
  const ctl=attempt(()=>term(root,{'state.view()':text(view),VIEWS:list},ctx));
  const seg=ctl?.kids?.[0],a=seg?.attrs??{};
  const valueOf=r=>r?.sort==='Record'&&r.fields.value?.sort==='Text'?r.fields.value:null;
  const values=rows.map(valueOf);
  t.prove('Every camera view is offered by exactly one demo choice and every demo choice is a camera view',
    and(eq(sum(values.map(v=>v?ite(sameText(v,text(view)),'1','0'):'0')),'1'),
      ...values.map(v=>v?or(...names.map(n=>sameText(v,lit(ctx,n)))):'false')));
  t.prove('Each demo choice is labelled with its own view name in capitals',
    and(flag(rows.length>0),...rows.map(r=>{
      const v=valueOf(r),l=r?.fields?.label;
      return v?.kind==='literal'?sameText(l,lit(ctx,v.value.toUpperCase())):'false';
    })));
  t.prove('The demo lists its choices in the order in which the ViewName type names the camera views',
    and(flag(values.length===names.length),...values.map((v,k)=>v&&k<names.length?sameText(v,lit(ctx,names[k])):'false')));
  t.prove('The demo section is labelled Page layer demo for assistive technology',
    and(flag(ctl?.tag==='section'),sameText(ctl?.attrs?.['aria-label'],lit(ctx,'Page layer demo'))));
  t.prove('The demo section carries only classes that the stylesheet it imports styles',
    and(flag(css.length>0),styled(ctl?.attrs?.class,classes,ctx)));
  t.prove('The demo section holds one segmented control named Camera view that selects the station view among the demo choices',
    and(flag(ctl?.tag==='section'&&ctl.kids.length===1&&seg?.tag==='SegmentedControl'&&seg.kids.length===0&&a.choices===list),
      sameText(a.label,lit(ctx,'Camera view')),sameText(a.value,text(view))));
  const reported=text(next),sent=callOf(change.body,{view:reported},ctx);
  const offered=or(...values.filter(Boolean).map(v=>sameText(reported,v)));
  t.prove('A reported demo choice asks the station once for exactly that view, which is a camera view',
    and(flag(a.onChange?.node===change),calls(sent,'station.setView',1),sameText(sent?.args?.[0],reported),
      implies(offered,or(...names.map(n=>sameText(reported,lit(ctx,n)))))));
  let shown=names[0];
  const asked=[],station={setView:(...x)=>{asked.push(x);}},state={view:()=>shown};
  const modules={[STATION]:{useStation:()=>({station,state})}};
  const v=createView(source,{modules}),seen=[];
  wrapChild(v,modules,'src/app/ui/SegmentedControl.tsx','SegmentedControl',seen);
  const {Demo}=v.load(path),checks=[],runs=[];
  for(const n of names)scenario(checks,()=>{
    shown=n;
    const b=seen.length,out=v.mount(()=>Demo()).value,props=seen[b],[sdkRoot]=kids(out);
    const ra=attrs(sdkRoot),items=kids(sdkRoot).slice(1);
    const selected=items.filter(x=>attrs(x).value===ra.value).length;
    const page={kind:'component',module:importOf(tree,'SegmentedControl').module,name:'SegmentedControl',props,children:undefined};
    const c=sdk(ctx,tree,[[props?.choices,list.code]]);
    const shape=ctl&&seg?and(observeAttrs(ctl,out,c),observeAttrs(seg,page,c)):'false';
    const requests=[...names,null].map(x=>{const k=asked.length;ra.onValueChange(x,{reason:'press'});return asked.slice(k);});
    runs.push({view:n,output:describe(out),requests});
    return when(eq(view,ctx.lits.code(n)),and(shape,rowsMatch(rows,props?.choices,c),
      flag(seen.length===b+1&&kids(out).length===1&&ra.value===n&&selected===1),
      flag(requests.every((r,k)=>k<names.length?r.length===1&&r[0].length===1&&r[0][0]===names[k]:r.length===0))));
  });
  t.prove('Compiled executions select exactly the station view in the real segmented control and turn each reported choice into one station view request',and(...checks));
  t.facts={domParity:domParity(source,path).same,host:domDifference(source,path),imports,names,
    choices:rows.map(r=>({value:valueOf(r)?.value??null,label:r?.fields?.label?.value??null})),styles:{sheets:css,classes},runs};
  return t;
}

export function ctlOffer(source){
  const path=comp('Offer'),tree=source.tree(path),m=fn(tree,'Offer'),root=returned(m);
  const sayDecl=local(m,'say'),say=sayDecl.initializer,accept=at(m,23);
  const status$=one(source.tree(TYPES),n=>ts.isInterfaceDeclaration(n)&&n.name.text==='RoomStatus','interface RoomStatus').members
    .find(x=>x.name?.getText()==='status');
  const statuses=literalUnion(status$.type);
  source.record('Room status names',[status$],undefined,'translated');
  const content=JSON.parse(source.read(CONTENT_FILE)),reader=content.reader,rooms=Object.keys(content.rooms);
  const spec=['ready','offer','enter'];
  assert(spec.every(k=>typeof reader[k]==='string'));
  const t=new Theory('ctl-offer','The offer to read in another room names the place of the asked room in its reader sentences and accepts once per click');
  const ctx=translation(t);
  const room=t.int('askedRoom'),status=t.int('roomStatus'),other=t.int('unmodelledSentence'),pattern=t.int('patternPlace');
  t.assume(or(...statuses.map(s=>eq(status,ctx.lits.code(s)))));
  const imports=pinImports(source,tree,'Offer imports','2ec1ef90f2beb1628a4fee5357fc59dad29ac79ba7be18370c5e66cdd19eea3b');
  source.review('Offer JSX',[m],'403c9e3c99a414bc3072949c4b96426368c031cd1b84d1d69d9a0ae9510f43c7',[say,...jsxHoles(root)]);
  source.review('Offer accept',[accept],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[accept.body]);
  source.record('Offer place sentence',[sayDecl.parent.parent]);
  const unknown=['elsewhere','constructor','__proto__'],domain=[...rooms,...unknown];
  const contentNote='useContent stands for the ContentContext value: public/content.json, which content/site.js furnish leaves unchanged in reader and in every place (read there, not executed here). ';
  source.account(t,m,'Offer','body',{notes:RUN+HOST+CODES+STATION_STUB+contentNote+'state.room().status is one of '+statuses.join(', ')+' (RoomStatus in engine/types.ts); it is the status of the station room, which boot.ts may not have entered yet when it asks for the offer, so every status is claimed and replayed. '+
    'The real Button of src/app/ui (proved by ui-button) is loaded and the props Offer passes to it are recorded by a wrapper. The two say calls are translated through the table of executed say outputs, which the finite account proves equal to the literal first-mark replacement. '+
    'A replay with a place mark in all three reader sentences shows that both texts pass through say, which the shipped enter sentence, having no mark, cannot show. '+
    'boot.ts asks for the offer of route().id, a key of content.rooms, only while the page is plain during boot (lines 367 to 377). After a lost context the start ends before the second of its two requests, so only a visitor who saves data causes one. main.js starts boot only while html has the station class, which its enter click or the inline script of index.html sets, and before boot asks only window.stationPlain clears that class (the 2D view button of main.js sets browse only after boot and otherwise reloads or replaces the page), for example after a WebGL context loss. '+
    'page.css then hides #app, which holds the offer, because html has neither the station nor the reading class, and no shipped code sets reading. So the sentence without a place for the four shipped rooms without one is rendered but never shown, which the second boundary goal records. These page facts were read for the review and are not modelled.'});
  source.account(t,say,'Offer.say','finite',{notes:'Executes the real say on every room id the offer can name and every reader sentence its two call sites pass, against the shipped public/content.json: the rooms '+rooms.join(', ')+
    ', which are the route ids that boot.ts hands to mounted.offer(route().id) (address.ts takes them from the keys of content.rooms), plus the unknown id elsewhere and the prototype keys constructor and __proto__; and the sentences reader.ready, reader.offer and reader.enter. '+
    'Every other id is no own key of content.rooms, so it reads undefined or an Object.prototype member, none of which has a place, and the translation gives it the executed output of the unknown id. '+
    'String.prototype.replace with a string pattern replaces the first occurrence only and interprets $ patterns in the replacement. No shipped place contains $, and the first boundary goal shows synthetic places with $ patterns that are not inserted literally. '+
    'A synthetic sentence with two place marks, executed for every shipped room, shows that only the first mark is filled; every shipped sentence has at most one mark.'});
  source.account(t,accept,'Offer.onClick','body',{notes:RUN+CALL+'Replayed through the real Button and its SDK stub: one SDK click calls accept once without arguments.'});
  const keys=[...new Set([...spec,...all(root,n=>ts.isPropertyAccessExpression(n)&&n.expression.getText()==='content.reader').map(n=>n.name.text)])]
    .filter(k=>typeof reader[k]==='string');
  const placeOf=r=>Object.hasOwn(content.rooms,r)?content.rooms[r].place??'':'';
  const MARK='{place}';
  const literal=(w,p)=>{const i=w.indexOf(MARK);return i<0?w:w.slice(0,i)+p+w.slice(i+MARK.length);};
  const code=s=>typeof s==='string'?ctx.lits.code(s):t.int(ctx.fresh('unmodelledText'));
  const asked={ask:{room:rooms[0]}},box={rooms:{},reader};
  const api=attempt(()=>fragment([sayDecl.parent.parent],['say'],{content,props:asked}));
  const probe=attempt(()=>fragment([sayDecl.parent.parent],['say'],{content:box,props:{ask:{room:'odd'}}}));
  const outputs=Object.fromEntries(domain.map(r=>[r,Object.fromEntries(keys.map(k=>{asked.ask.room=r;return [k,attempt(()=>api.say(reader[k]))];}))]));
  const out=Object.fromEntries(domain.map(r=>[r,Object.fromEntries(keys.map(k=>[k,code(outputs[r][k])]))]));
  const sayOf=w=>{
    const forRoom=r=>keys.reduceRight((acc,k)=>ite(eq(w,ctx.lits.code(reader[k])),out[r][k],acc),other);
    return rooms.reduceRight((acc,r)=>ite(eq(room,ctx.lits.code(r)),forRoom(r),acc),forRoom(unknown[0]));
  };
  const specOf=k=>rooms.reduceRight((acc,r)=>ite(eq(room,ctx.lits.code(r)),ctx.lits.code(literal(reader[k],placeOf(r))),acc),ctx.lits.code(literal(reader[k],'')));
  const base={'state.room().status':text(status),...Object.fromEntries(keys.map(k=>['content.reader.'+k,lit(ctx,reader[k])]))},env={...base};
  for(const c of all(root,n=>ts.isCallExpression(n)&&n.expression.getText()==='say')){
    const x=attempt(()=>{assert.equal(c.arguments.length,1);const a=term(c.arguments[0],base,ctx);assert.equal(a.sort,'Text');return text(sayOf(a.code));});
    if(x)env[c.getText()]=x;
  }
  const button=attempt(()=>term(root,env,ctx));
  const [small,trail]=button?.kids??[],two=button?.kids?.length===2;
  const smallText=small?.tag==='small'&&small.kids.length===1&&small.kids[0].sort==='Text'?small.kids[0]:null;
  const ready=eq(status,ctx.lits.code('ready'));
  t.prove('The small text of the offer is the ready sentence when the station room is ready and the offer sentence otherwise, with the place of the asked room in its place mark',
    smallText&&two?and(smallText.present,eq(smallText.code,ite(ready,specOf('ready'),specOf('offer')))):'false');
  t.prove('After the small text the offer reads the enter sentence with the place of the asked room',
    trail?.sort==='Text'&&two?and(trail.present,eq(trail.code,specOf('enter'))):'false');
  const press=callOf(accept.body,{},ctx);
  t.prove('The offer is the SDK button stepin, and a click accepts the offer once without arguments',
    and(flag(button?.tag==='Button'&&Object.keys(button.attrs).sort().join()==='id,onClick'&&button.attrs.onClick?.node===accept),
      sameText(button?.attrs?.id,lit(ctx,'stepin')),calls(press,'props.ask.accept',0)));
  t.prove('On every room id and every reader sentence of the offer, say fills the first place mark with the room place, or with nothing for a room without one',
    and(flag(!!api),...domain.flatMap(r=>keys.map(k=>eq(out[r][k],ctx.lits.code(literal(reader[k],placeOf(r))))))));
  t.prove('No place in the shipped content contains a dollar sign, so the replacement inserts each place literally',
    and(...rooms.map(r=>flag(!placeOf(r).includes('$')))));
  const TWICE=MARK+' AND '+MARK;
  const twice=Object.fromEntries(rooms.map(r=>{asked.ask.room=r;return [r,attempt(()=>api.say(TWICE))];}));
  t.prove('A sentence with two place marks gets the place of the asked room in its first mark only',
    and(flag(!!api),...rooms.map(r=>eq(code(twice[r]),ctx.lits.code(literal(TWICE,placeOf(r)))))));
  const odd=['A$&B',"A$'B",'A$$B','A$`B'];
  const dollar=Object.fromEntries(odd.map(p=>{box.rooms.odd={place:p};return [p,attempt(()=>probe.say(reader.offer))];}));
  const dollarCode=Object.fromEntries(odd.map(p=>[p,code(dollar[p])]));
  t.goal('A place with a dollar replacement pattern is not inserted literally',
    or(...odd.map(p=>and(eq(pattern,ctx.lits.code(p)),ne(dollarCode[p],ctx.lits.code(literal(reader.offer,p)))))),'sat','boundary');
  const bare=rooms.filter(r=>!placeOf(r));
  t.goal('An offer for a shipped room without a place renders its small sentence with no place name',
    smallText?and(or(...bare.map(r=>eq(room,ctx.lits.code(r)))),
      eq(smallText.code,ite(ready,ctx.lits.code(literal(reader.ready,'')),ctx.lits.code(literal(reader.offer,''))))):'false','sat','boundary');
  let current=statuses[0],served=content;
  const state={room:()=>({status:current})};
  const modules={[STATION]:{useStation:()=>({station:{},state})},[CONTENT]:{useContent:()=>served}};
  const v=createView(source,{modules}),seen=[];
  wrapChild(v,modules,'src/app/ui/Button.tsx','Button',seen);
  const {Offer}=v.load(path),checks=[],runs=[];
  for(const r of rooms)for(const s of statuses)scenario(checks,()=>{
    current=s;
    const accepted=[],ask={room:r,accept:(...x)=>{accepted.push(x);}};
    const b=seen.length,out=v.mount(()=>Offer({ask})).value,props=seen[b];
    const record={kind:'component',module:importOf(tree,'Button').module,name:'Button',props,children:out.children};
    const shape=button?observe(button,record,sdk(ctx,tree,[])):'false';
    attrs(out).onClick({type:'click'},{source:'pointer'});
    runs.push({room:r,status:s,output:describe(out),accepted:accepted.length});
    return when(and(eq(room,ctx.lits.code(r)),eq(status,ctx.lits.code(s))),
      and(shape,flag(seen.length===b+1&&accepted.length===1&&accepted[0].length===0)));
  });
  t.prove('Compiled executions show the translated sentences for every shipped room and room status and accept once per click',and(...checks));
  const marked={...reader,...Object.fromEntries(spec.map(k=>[k,k.toUpperCase()+' AT '+MARK]))};
  const markedChecks=[],markedRuns=[];
  served={...content,reader:marked};
  for(const r of rooms)for(const s of statuses)scenario(markedChecks,()=>{
    current=s;
    const out=v.mount(()=>Offer({ask:{room:r,accept:()=>{}}})).value,shown=kids(out),[first,rest]=shown;
    const small=first?.kind==='element'&&first.tag==='small'?kids(first):null;
    markedRuns.push({room:r,status:s,small,rest});
    return flag(shown.length===2&&small?.length===1&&small[0]===literal(marked[s==='ready'?'ready':'offer'],placeOf(r))&&rest===literal(marked.enter,placeOf(r)));
  });
  served=content;
  t.prove('Compiled executions with a place mark in every reader sentence fill both texts of the offer with the place of the asked room',and(...markedChecks));
  t.facts={domParity:domParity(source,path).same,host:domDifference(source,path),imports,
    places:Object.fromEntries(rooms.map(r=>[r,content.rooms[r].place??null])),sentences:Object.fromEntries(keys.map(k=>[k,reader[k]])),
    said:outputs,dollar,twoMarks:twice,withoutPlace:bare,runs,marked:{sentences:Object.fromEntries(spec.map(k=>[k,marked[k]])),runs:markedRuns}};
  return t;
}

export function ctlStops(source){
  const path=comp('Stops'),tree=source.tree(path),m=fn(tree,'Stops'),root=returned(m);
  const entry=at(m,18),action=at(m,19),shown=at(m,20);
  const t=new Theory('ctl-stops','The stops menu of a door offers each way at its target, shows a way without a target as not yet open and travels only to a real target');
  const ctx=translation(t);
  const EMPTY=ctx.lits.code('');
  const label=t.int('doorVerb'),to=t.int('wayTarget'),open=t.bool('wayOpen'),wayLabel=t.int('wayLabel');
  const next=t.int('chosenValue'),nextSet=t.bool('chosenNonempty'),list=t.int('menuEntries');
  t.assume(eq(open,ne(to,EMPTY)),eq(nextSet,ne(next,EMPTY)));
  const imports=pinImports(source,tree,'Stops imports','eddb5f0e2148547a300f98987cd7af9aa1a1d258fafbf886b2727da6e2fba2b8');
  source.review('Stops JSX',[m],'776f49d53132c796d483147806760d6de1cbc2d04d5ce51d43d145fcab9a74ff',jsxHoles(root));
  source.review('Stops entry',[entry],'ce1d82270eb7663fcc8f4099b460496e1554b5ec89a5cf7fc160263df617bfc2',[entry.body]);
  source.review('Stops opening report',[shown],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[shown.body]);
  const menuNote='Menu.tsx is replaced by a recording component. Its contract, proved in crd-menu and crd-menu-keys: the trigger shows the label, each entry becomes an SDK menu item with its value, label and disabled flag, the SDK reports the value of an activated item to onAction and never activates a disabled item, and onShown runs once after each completed opening or closing. ';
  source.account(t,m,'Stops','body',{notes:RUN+SAME+CODES+STATION_STUB+menuNote+'The replay uses the ways of every shipped door with two or more ways, built as station.ts focusedNow builds them from the door stops of assets-src/<room>/scene.json (the packed room info is assumed to carry the same stops), because InspectBar renders Stops only then, plus a synthetic way without a target.'});
  source.account(t,entry,'Stops.entry','body',{notes:RUN+SAME+'Translated object literal. way.to is a RoomId or the empty string (Way in engine/types.ts), truthy exactly when not empty; way.label is an opaque string. '+menuNote});
  source.account(t,shown,'Stops.onShown','body',{notes:RUN+SAME+CALL+menuNote});
  const travel=one(action,n=>ts.isCallExpression(n)&&n.expression.getText()==='station.travel','travel call');
  const chosen=text(next,{truthy:nextSet});
  const g=guarded(t,source,action,'Stops.onAction',{},'travel','6a35bd25bda2d330a7d1a27a0677278210e1773a00e7beea5f4c8dacaff04be6',RUN+SAME+menuNote+'So the reported value is the value of an enabled entry, a string. station.travel is opaque.',
    {holes:[...travel.arguments],configure(f){f.guard=test(t,ctx,{to:chosen});}});
  const rec=attempt(()=>term(entry.body,{'way.to':text(to,{truthy:open}),'way.label':text(wayLabel)},ctx));
  const entries=attempt(()=>jsxAttr(root,'entries'));
  const mapped=!!entries&&ts.isCallExpression(entries)&&entries.expression.getText()==='props.ways.map'&&entries.arguments.length===1&&entries.arguments[0]===entry;
  const listValue={sort:'Rows',code:list};
  const menu=attempt(()=>term(root,{'props.label':text(label),...(entries?{[entries.getText()]:listValue}:{})},ctx));
  const ma=menu?.attrs??{},lab=ma.label;
  t.prove('The menu is labelled with the door verb followed by two spaces and the menu mark',
    lab?.sort==='Template'&&lab.parts.length===2&&lab.parts[0]?.sort==='Text'&&lab.parts[1]==='  ▾'?eq(lab.parts[0].code,label):'false');
  t.prove('The menu lists the entry of every way in order and hands its actions and openings to the stop callbacks',
    flag(mapped&&menu?.tag==='Menu'&&menu.kids.length===0&&ma.entries===listValue&&ma.onAction?.node===action&&ma.onShown?.node===shown));
  const f=rec?.sort==='Record'?rec.fields:{};
  t.prove('Each entry carries the target of its way as value and is disabled exactly when that target is empty',
    and(flag(Object.keys(f).sort().join()==='disabled,label,value'),sameText(f.value,text(to,{truthy:open})),
      f.disabled?.sort==='Bool'?eq(f.disabled.code,not(open)):'false'));
  const tail=(x,end)=>x?.sort==='Template'&&x.parts.length===2&&x.parts[0]?.sort==='Text'&&x.parts[1]===end?eq(x.parts[0].code,wayLabel):'false';
  t.prove('An entry of a way with a target shows the way label with an arrow, and an entry without a target shows it as not yet open',
    f.label?.sort==='Choice'?and(eq(f.label.cond,open),tail(f.label.yes,'  →'),tail(f.label.no,'  ·  NOT YET OPEN')):'false');
  const target=attempt(()=>term(travel.arguments[0],{to:chosen},ctx));
  t.prove('A chosen value travels once to exactly that value when it is not empty and does nothing when it is empty',
    and(eq(g.did('travel'),nextSet),g.once('travel'),implies(nextSet,sameText(target,chosen))));
  t.prove('Choosing the entry of a way travels to the target of that way exactly when the way has one, so a disabled entry never travels',
    f.value?.sort==='Text'&&f.disabled?.sort==='Bool'?implies(sameText(chosen,f.value),
      and(eq(g.did('travel'),not(f.disabled.code)),implies(g.did('travel'),sameText(target,f.value)))):'false');
  const report=callOf(shown.body,{},ctx);
  t.prove('Each completed opening or closing of the menu is reported once to the page without arguments',calls(report,'props.onShown',0));
  const doors=[];
  for(const id of Object.keys(JSON.parse(source.read(CONTENT_FILE)).rooms))
    for(const door of JSON.parse(source.read('assets-src/'+id+'/scene.json')).doors??[]){
      const ways=(door.stops??[['ENTER '+door.label,door.to??'']]).map(([l,x])=>({label:l,to:x??''}));
      if(ways.length>1)doors.push({room:id,door:door.label,ways});
    }
  const synthetic={room:null,door:'synthetic closed stop',ways:[{label:'A01  /  ATRIUM',to:'lobby'},{label:'C01  /  ARCHIVE',to:''}]};
  const trips=[],openings=[],station={travel:(...x)=>{trips.push(x);}};
  const Menu=props=>({kind:'component',module:importOf(tree,'Menu').module,name:'Menu',props,children:undefined});
  const v=createView(source,{modules:{[STATION]:{useStation:()=>({station})},'src/app/ui/Menu.tsx':{Menu}}});
  const {Stops}=v.load(path),checks=[],runs=[],S='door verb sentinel';
  for(const d of [...doors,synthetic])scenario(checks,()=>{
    const out=v.mount(()=>Stops({label:S,ways:d.ways,onShown:(...x)=>{openings.push(x);}})).value;
    const p=attrs(out),snapshot={...out,props:p},c=sdk(ctx,tree,[[S,label],[p.entries,list]]);
    const parts=[menu?observeAttrs(menu,snapshot,c):'false',flag(Array.isArray(p.entries)&&p.entries.length===d.ways.length)];
    d.ways.forEach((w,k)=>parts.push(when(and(eq(to,ctx.lits.code(w.to)),eq(wayLabel,ctx.lits.code(w.label))),rec?observe(rec,p.entries?.[k],c):'false')));
    const values=[...new Set([...d.ways.map(w=>w.to),''])];
    const tripsOf=values.map(x=>{const b=trips.length;p.onAction(x);return trips.slice(b);});
    values.forEach((x,k)=>{
      const got=tripsOf[k];
      parts.push(when(eq(next,ctx.lits.code(x)),and(eq(g.did('travel'),flag(got.length===1)),flag(got.every(y=>y.length===1&&y[0]===x)))));
    });
    const b=openings.length;p.onShown();const o=openings.slice(b);
    parts.push(flag(o.length===1&&o[0].length===0));
    runs.push({room:d.room,door:d.door,output:describe(out),travels:tripsOf,openings:o.length});
    return and(...parts);
  });
  t.prove('Compiled executions list every shipped door way and a way without target as translated, travel as translated and report each opening',and(...checks));
  t.facts={domParity:sameAsDom(source,path),imports,doors,runs};
  return t;
}

function studyCallers(source){
  const types=source.tree(TYPES);
  const importers=programFiles(source).filter(([,,file])=>all(file,n=>(ts.isImportDeclaration(n)&&n.moduleSpecifier.text.endsWith('/StudyButton.tsx'))||
    (ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&/StudyButton/.test(n.arguments[0]?.getText()??''))).length>0).map(([p])=>p);
  return importers.map(p=>{
    const file=source.tree(p);
    const uses=jsxTags(file).filter(n=>tagOf(n)==='StudyButton'),dialogs=jsxTags(file).filter(n=>tagOf(n)==='dialog');
    assert.equal(uses.length,1,'Expected one study button in '+p);assert.equal(dialogs.length,1,'Expected one dialog in '+p);
    const id=jsxAttr(dialogs[0],'id'),model=jsxAttr(uses[0],'model');
    assert(ts.isStringLiteral(id));
    if(ts.isStringLiteral(model))return {file:p,models:[model.text],dialog:id.text};
    assert.equal(model.getText(),'props.model');
    const param=ts.findAncestor(uses[0],ts.isFunctionDeclaration).parameters[0]?.type;
    assert(param&&ts.isTypeLiteralNode(param));
    assert.equal(param.members.find(x=>x.name?.getText()==='model')?.type?.getText(),"ExhibitCamera['key']");
    const camera=one(types,n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='ExhibitCamera','type ExhibitCamera');
    return {file:p,models:literalUnion(camera.type.members.find(x=>x.name?.getText()==='key').type),dialog:id.text};
  });
}

export function ctlStudy(source){
  const path=comp('StudyButton'),tree=source.tree(path),m=fn(tree,'StudyButton'),root=returned(m);
  const settle=at(m,11),frame=at(m,13),cancel=at(m,16),keep=at(m,18),click=at(m,19);
  const labelsDecl=local(source.tree('src/content/locations.ts'),'studyLabels').parent.parent;
  const studyLabels=fragment([labelsDecl],['studyLabels']).studyLabels,models=Object.keys(studyLabels);
  source.record('Study labels',[labelsDecl]);
  const callers=studyCallers(source);
  const t=new Theory('ctl-study','Study buttons control the dialog of their caller, show the study label and start a study that the address asks for once, from a frame after settling');
  const ctx=translation(t);
  const model=t.int('studyModel'),element=t.int('buttonElement'),handle=t.int('frameHandle');
  const has=t.bool('pageTakesStudies'),taken=t.bool('studyTaken'),connected=t.bool('buttonConnected'),open=t.bool('dialogOpen');
  t.assume(or(...models.map(k=>eq(model,ctx.lits.code(k)))));
  const imports=pinImports(source,tree,'Study button imports','8149d635a58ba914051c51fc8426012103e0bb7ab1c7f9d29b5fde27326a2d6a');
  source.review('Study button JSX',[m],'6abe4f0de707a53aae586ca58287f3dba7ce3b2af9c53f15a417bea699e5ba3e',[settle,...jsxHoles(root)]);
  source.review('Study frame cancel',[cancel],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[cancel.body]);
  source.review('Study button click',[click],'db4482f1ea2a7a4f20f108f6e70c5a901187d5c2f1349eed9156cb1c006674a8',[click.body]);
  const callerNote='The callers are the production files that import StudyButton.tsx: '+callers.map(c=>c.file.replace('src/app/components/','')+' passes '+c.models.join(', ')+' and renders dialog '+c.dialog).join('; ')+'. ';
  const pageNote='usePage stands for the page calls that main.tsx provides (PageCalls in state/page.ts), where takeStudy is optional and opaque; boot.ts returns true once for the model that the address asks to try. ';
  source.account(t,m,'StudyButton','body',{notes:RUN+HOST+CODES+pageNote+'The model is a key of studyLabels by its type; the labels are executed from content/locations.ts. '+callerNote+
    'The ref attribute is applied by the renderer rather than recorded as a prop, so the replay checks it through the element that the frame and the click pass. '+STYLE+
    'Decorative SVG geometry is translated and replayed but not claimed.'});
  const settleNote=RUN+pageNote+'Solid 2.0 onSettled runs the callback once after the component settles and runs its returned function when the owner is disposed, as the replay shows with the pinned browser build. page.takeStudy?.(props.model) is truthy exactly when the method exists and returns a truthy result for this model. requestAnimationFrame returns an opaque handle.';
  const request=one(settle,n=>ts.isCallExpression(n)&&n.expression.getText()==='requestAnimationFrame','frame request');
  const cleanup=one(settle,n=>ts.isReturnStatement(n)&&!!n.expression,'cleanup return');
  const g=guarded(t,source,settle,'StudyButton.onSettled',{},'schedule cleanup','320d9125386015f6947d8f99d6eb9058d4362d6c45196a7e37815d50b0042db9',settleNote,
    {holes:[request.arguments[0],cleanup.expression],configure(f){f.guard=test(t,ctx,{'page.takeStudy?.(props.model)':{sort:'Bool',code:and(has,taken)},'page.takeStudy':{sort:'Bool',code:has}});}});
  const start=one(frame,n=>ts.isCallExpression(n)&&n.expression.getText()==='props.start','start call');
  const h=guarded(t,source,frame,'StudyButton.frame',{},'start','b96768e9899bf2048dee6758712694a3c1243d431a4cbedd2f869db970773ded',RUN+'launch.isConnected and document.querySelector(\'dialog[open]\') are opaque tests; by the DOM the query finds an element exactly when an open dialog is in the document. launch is the button element, because the ref is its only assignment.',
    {holes:[...start.arguments],configure(f){f.guard=test(t,ctx,{'launch.isConnected':{sort:'Bool',code:connected},"document.querySelector('dialog[open]')":{sort:'Bool',code:open}});}});
  const store=one(keep,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken,'ref assignment');
  const k=guarded(t,source,keep,'StudyButton.ref',{},'keep','88cf9d9070647a2d6464f13ff8c92d5359437598a716644ed9028029e2fd80f4',RUN+'The renderer calls the ref with the created button element, as the replay shows.',{holes:[store.right]});
  source.account(t,cancel,'StudyButton.cleanup','body',{notes:RUN+CALL+'frame is the handle that requestAnimationFrame returned in the settled callback, pinned by its review.'});
  source.account(t,click,'StudyButton.onClick','body',{notes:RUN+CALL+'launch is the button element, because the ref is its only assignment.'});
  const labels=x=>models.reduceRight((acc,y)=>ite(eq(x,ctx.lits.code(y)),ctx.lits.code(studyLabels[y]),acc),'0');
  const env={'props.model':text(model)};
  for(const e of all(root,n=>ts.isElementAccessExpression(n)&&n.expression.getText()==='studyLabels')){
    const x=attempt(()=>term(e.argumentExpression,{'props.model':text(model)},ctx));
    if(x?.sort==='Text')env[e.getText()]=text(labels(x.code));
  }
  const button=attempt(()=>term(root,env,ctx)),a=button?.attrs??{};
  t.prove('The study button is a dialog opener of type button whose ref keeps the element and whose click starts the study',
    and(flag(button?.tag==='button'&&a.ref?.node===keep&&a.onClick?.node===click),sameText(a.type,lit(ctx,'button')),sameText(a['aria-haspopup'],lit(ctx,'dialog'))));
  t.prove('Every caller of the study button passes models whose button controls the dialog this caller renders, and only the clock button has the clock class',
    and(flag(callers.length>0&&callers.every(c=>c.models.every(x=>models.includes(x)))&&models.every(x=>callers.filter(c=>c.models.includes(x)).length===1)),
      ...callers.flatMap(c=>c.models.map(x=>implies(eq(model,ctx.lits.code(x)),
        and(sameText(a['aria-controls'],lit(ctx,c.dialog)),sameText(a.class,lit(ctx,x==='clock'?'try-clock':'try-study'))))))));
  const css=sheets(tree,path),classes=styleClasses(source,css);
  t.prove('Every class the study button can carry is styled by the stylesheet it imports',
    and(flag(css.length>0),styled(a.class,classes,ctx)));
  const icon=button?.kids?.[0];
  t.prove('The study button icon is hidden from assistive technology',
    and(flag(icon?.tag==='svg'),sameText(icon?.attrs?.['aria-hidden'],lit(ctx,'true'))));
  const kid=button?.kids?.[1];
  t.prove('Every study model shows its own label and different models show different labels',
    and(flag(button?.kids?.length===2&&button.kids[0].tag==='svg'&&new Set(models.map(x=>studyLabels[x])).size===models.length&&
      models.every(x=>typeof studyLabels[x]==='string'&&studyLabels[x].length>0)),kid?.sort==='Text'?and(kid.present,eq(kid.code,labels(model))):'false'));
  t.prove('After settling the button schedules one frame exactly when the page takes the study of its model, and returns a cleanup exactly then',
    and(eq(g.did('schedule'),and(has,taken)),g.once('schedule'),eq(g.did('cleanup'),g.did('schedule'))));
  const opener=attempt(()=>term(start.arguments[0],{launch:{sort:'Ref',code:element}},ctx));
  t.prove('The frame starts the study once with the button exactly when the button is still in the document and no dialog is open',
    and(eq(h.did('start'),and(connected,not(open))),h.once('start'),flag(start.arguments.length===1),opener?.sort==='Ref'?eq(opener.code,element):'false'));
  const stop=callOf(cancel.body,{frame:{sort:'Int',code:handle}},ctx);
  t.prove('Disposing the button cancels exactly the frame it scheduled',
    and(calls(stop,'cancelAnimationFrame',1),stop?.args?.[0]?.sort==='Int'?eq(stop.args[0].code,handle):'false'));
  const kept=attempt(()=>term(store.right,{el:{sort:'Ref',code:element}},ctx));
  const writes=all(m,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.left.getText()==='launch');
  t.prove('The ref keeps the element it receives for the frame and the click',
    and(k.did('keep'),flag(writes.length===1&&writes[0]===store),kept?.sort==='Ref'?eq(kept.code,element):'false'));
  const press=callOf(click.body,{launch:{sort:'Ref',code:element}},ctx);
  t.prove('A click starts the study with the kept button element',
    and(calls(press,'props.start',1),press?.args?.[0]?.sort==='Ref'?eq(press.args[0].code,element):'false'));
  let page={},dialogs=[];
  const frames=[],cancels=[];
  const globals={
    requestAnimationFrame:x=>{frames.push(x);return 9000+frames.length;},
    cancelAnimationFrame:x=>{cancels.push(x);},
    document:{querySelector:s=>s==='dialog[open]'?dialogs.find(d=>d.open)??null:s==='dialog'?dialogs[0]??null:null},
  };
  const v=createView(source,{modules:{[PAGE]:{usePage:()=>page}},globals});
  const {StudyButton}=v.load(path),checks=[],runs=[];
  const drawn=button?noRef(button):null;
  for(const x of models)for(const variant of ['absent','declines','takes'])scenario(checks,()=>{
    const asked=[],starts=[];
    page=variant==='absent'?{}:{takeStudy:(...y)=>{asked.push(y);return variant==='takes';}};
    const f0=frames.length,c0=cancels.length;
    const mounted=v.mount(()=>StudyButton({model:x,start:(...y)=>{starts.push(y);}})),out=mounted.value;
    const quiet=asked.length===0&&frames.length===f0;
    v.flush();
    const scheduled=frames.length-f0,id=9000+f0+1;
    const scene=variant==='absent'?not(has):variant==='declines'?and(has,not(taken)):and(has,taken);
    const parts=[when(eq(model,ctx.lits.code(x)),drawn?observe(drawn,out,sdk(ctx,tree,[])):'false'),flag(quiet),
      when(scene,and(eq(g.did('schedule'),flag(scheduled===1)),flag(scheduled<=1),
        flag(variant==='absent'?asked.length===0:asked.length===1&&asked[0].length===1&&asked[0][0]===x)))];
    const frameRuns=[];
    if(scheduled===1)for(const live of [true,false])for(const set of [[],[{open:false}],[{open:true}]]){
      out.isConnected=live;dialogs=set;
      const b=starts.length;frames[f0]();const got=starts.slice(b);
      parts.push(when(and(eq(connected,flag(live)),eq(open,flag(set.some(d=>d.open)))),
        and(eq(h.did('start'),flag(got.length===1)),flag(got.every(y=>y.length===1&&y[0]===out)))));
      frameRuns.push({connected:live,dialogs:set.map(d=>d.open),starts:got.length});
    }
    const b=starts.length;attrs(out).onClick({type:'click'});const clicked=starts.slice(b);
    parts.push(flag(clicked.length===1&&clicked[0].length===1&&clicked[0][0]===out));
    mounted.dispose();
    const cancelled=cancels.slice(c0);
    parts.push(when(scene,and(eq(g.did('cleanup'),flag(cancelled.length===1)),flag(cancelled.every(y=>y===id)))));
    runs.push({model:x,page:variant,output:describe(out),scheduled,frames:frameRuns,clicks:clicked.length,cancelled});
    return and(...parts);
  });
  t.prove('Compiled executions render the translated button for every model, take the study only after settling, start from the frame only when allowed and cancel on disposal',and(...checks));
  t.facts={domParity:domParity(source,path).same,host:domDifference(source,path),imports,labels:Object.fromEntries(models.map(x=>[x,studyLabels[x]])),callers,runs};
  return t;
}

function concat(e,env,ctx){
  e=unwrap(e);
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.PlusToken)return [...concat(e.left,env,ctx),...concat(e.right,env,ctx)];
  if(ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e))return [e.text];
  if(ts.isCallExpression(e)&&e.expression.getText()==='CSS.escape'&&e.arguments.length===1)return [{escape:term(e.arguments[0],env,ctx)}];
  return [{raw:term(e,env,ctx)}];
}

export function ctlTrial(source){
  const path=comp('TrialHeader'),tree=source.tree(path),m=fn(tree,'TrialHeader'),root=returned(m);
  const leave=local(m,'leave').initializer,frame=at(m,13);
  const t=new Theory('ctl-trial','Leaving a trial closes it, clears the station focus without travel and returns keyboard focus to the pick that was focused');
  const ctx=translation(t);
  const EMPTY=ctx.lits.code('');
  const focused=t.bool('pickFocused'),pickSet=t.bool('pickNonempty'),pick=t.int('focusedPick'),found=t.bool('pickButtonFound');
  const title=t.int('trialTitle'),close=t.int('pageClose');
  t.assume(eq(pickSet,and(focused,ne(pick,EMPTY))));
  const pickText=text(pick,{present:focused,truthy:pickSet});
  const imports=pinImports(source,tree,'Trial header imports','34d2a112064c6e93207c3d374a629695d7b787e5956958e06fb0b426c22700dc');
  source.review('Trial header JSX',[m],'db1c3de138dcbe538752503029dc0387c822112cacdb8a92196339f8eaa9efda',[leave,...jsxHoles(root)]);
  const keyNote='HologramClose of Hologram.tsx is not proved here and is replaced by a recording component. Assumed contract, read from Hologram.tsx: it renders a button of type button whose aria-label and title are its label and whose click calls props.close() once without arguments. ';
  source.account(t,m,'TrialHeader','body',{notes:RUN+HOST+CODES+STATION_STUB+keyNote+'The static JSX text Project room is pinned by the review. '+STYLE});
  const focusCall=one(leave,n=>ts.isCallExpression(n)&&n.expression.getText()==='station.focus','focus call');
  const request=one(leave,n=>ts.isCallExpression(n)&&n.expression.getText()==='requestAnimationFrame','frame request');
  const order=[];
  const g=guarded(t,source,leave,'TrialHeader.leave',{},'read close focus schedule','9eda539d5ec5b4238d0117fc4ed6f377e6a2e7bd9d82058b340b1d3461195a43',
    RUN+STATION_STUB+'station.focused.get() returns the focused record or null, and the pick of a record is a PickId string (station ids are p and a number, so never empty, but the empty string is modelled). props.close, station.focus and requestAnimationFrame are opaque effects. The statement order is pinned by the review, and a claim ties each effect name, in the order of the walk, to the statement it names; a reordering does not build.',
    {holes:[...focusCall.arguments,request.arguments[0]],configure(f){f.guard=test(t,ctx,{pick:pickText});},step(key,f,n){order.push([key,n.getText()]);}});
  const query=one(frame,n=>ts.isCallExpression(n)&&n.expression.getText()==='document.querySelector','pick query');
  const focus=one(frame,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='focus','focus call');
  const h=guarded(t,source,frame,'TrialHeader.leave.frame',{},'query','a5c6e1576419ab3c9e2ebd2f761bbb421fc056c7437abe38ecef416c06650b23',
    RUN+'document.querySelector returns an element or null, modelled by found, and the optional call focuses only a found element. CSS.escape is the CSSOM escape of the browser and opaque here, so the replay passes a recording stand-in. Assumed contract of ScenePicks.tsx (not proved here): every pick button in the .picks list carries data-pick equal to its pick id, so the escaped selector finds the button of that pick.',
    {holes:[...query.arguments,...focus.arguments],step(key,f,n,pc){if(key==='query')f.emit('focus',and(pc,found));}});
  const env={leave:{sort:'Function',node:leave},'props.title':text(title),'props.close':{sort:'Handler',code:close}};
  const head=attempt(()=>term(root,env,ctx));
  const [back,para,key]=head?.kids??[],b=back?.attrs??{},k=key?.attrs??{};
  t.prove('The back button runs leave and the close key closes the trial with the page close itself',
    and(flag(head?.tag==='header'&&head.kids.length===3&&back?.tag==='button'&&b.onClick?.node===leave&&key?.tag==='HologramClose'),
      k.close?.sort==='Handler'?eq(k.close.code,close):'false'));
  t.prove('The header shows the trial title and names the close key Back to model',
    and(flag(para?.tag==='p'&&para.kids.length===1),sameText(para?.kids?.[0],text(title)),sameText(k.label,lit(ctx,'Back to model'))));
  const icon=back?.kids?.[0];
  t.prove('The back button is a plain button named Project room with the hint Return to the project room and a hidden icon',
    and(sameText(b.type,lit(ctx,'button')),sameText(b['aria-label'],lit(ctx,'Project room')),sameText(b.title,lit(ctx,'Return to the project room')),
      flag(icon?.tag==='svg'),sameText(icon?.attrs?.['aria-hidden'],lit(ctx,'true'))));
  t.prove('The trial header has the role none',sameText(head?.attrs?.role,lit(ctx,'none')));
  const css=sheets(tree,path),classes=styleClasses(source,css);
  t.prove('The trial header and its back button carry only classes that the stylesheet it imports styles',
    and(flag(css.length>0),styled(head?.attrs?.class,classes,ctx),styled(b.class,classes,ctx)));
  const args=attempt(()=>focusCall.arguments.map(x=>term(x,{pick:pickText},ctx)))??[];
  const [cleared,options]=args;
  const named=order.map(([key])=>key).join(' ');
  t.prove('Leaving reads the focused pick, then closes the trial, then clears the station focus, on every path',
    and(occurred(g,'read close focus','true'),flag(named==='read close focus schedule'&&order[0][1]==='const pick = station.focused.get()?.pick;'&&
      order[1][1]==='props.close();'&&order[2][1].startsWith('station.focus(')&&order[3][1].startsWith('requestAnimationFrame('))));
  t.prove('Leaving clears the station focus with null and without travel',
    and(flag(args.length===2),cleared?.sort==='Text'?attempt(()=>same(cleared,NULL))??'false':'false',
      options?.sort==='Record'&&Object.keys(options.fields).join()==='travel'&&options.fields.travel.sort==='Bool'?eq(options.fields.travel.code,'false'):'false'));
  t.prove('Leaving schedules one frame exactly when a nonempty pick was focused',and(eq(g.did('schedule'),pickSet),g.once('schedule')));
  const PREFIX='.picks [data-pick="',SUFFIX='"]';
  const parts=attempt(()=>concat(query.arguments[0],{pick:pickText},ctx));
  t.prove('The frame looks up the button of the focused pick in the picks list by its CSS-escaped id',
    parts?.length===3&&parts[0]===PREFIX&&parts[2]===SUFFIX&&parts[1]?.escape?.sort==='Text'?attempt(()=>same(parts[1].escape,pickText))??'false':'false');
  const opts=attempt(()=>term(focus.arguments[0],{},ctx));
  t.prove('The frame focuses the found button once without scrolling and does nothing when the button is gone',
    and(h.did('query'),eq(h.did('focus'),found),h.once('focus'),flag(focus.arguments.length===1),
      opts?.sort==='Record'&&Object.keys(opts.fields).join()==='preventScroll'&&opts.fields.preventScroll.sort==='Bool'?eq(opts.fields.preventScroll.code,'true'):'false'));
  let current=null,hit=null;
  const log=[],frames=[];
  const station={focused:{get:()=>{log.push(['read']);return current;}},focus:(...x)=>{log.push(['focus',...x]);}};
  const globals={requestAnimationFrame:x=>{log.push(['schedule']);frames.push(x);return frames.length;},
    document:{querySelector:(...x)=>{log.push(['query',...x]);return hit;}},
    CSS:{escape:(...x)=>{log.push(['escape',...x]);return 'escaped '+String(x[0]);}}};
  const Key=props=>({kind:'component',module:importOf(tree,'HologramClose').module,name:'HologramClose',props,children:undefined});
  const v=createView(source,{modules:{[STATION]:{useStation:()=>({station})},'src/app/components/Hologram.tsx':{HologramClose:Key}},globals});
  const {TrialHeader}=v.load(path),checks=[],runs=[],S='trial title sentinel';
  const closeFn=(...x)=>{log.push(['close',...x]);};
  let out;
  scenario(checks,()=>{out=v.mount(()=>TrialHeader({title:S,close:closeFn})).value;return head?observe(head,out,sdk(ctx,tree,[[S,title],[closeFn,close]])):'false';});
  for(const [state,there] of [[null,false],[{pick:'p3'},true],[{pick:'p3'},false],[{pick:''},false]])scenario(checks,()=>{
    current=state;hit=there?{focus:(...x)=>{log.push(['focused',...x]);}}:null;
    log.length=0;
    const f0=frames.length;
    attrs(kids(out)[0]).onClick({type:'click'});
    const first=log.splice(0),scheduled=frames.length-f0;
    const premise=state===null?not(focused):and(focused,eq(pick,ctx.lits.code(state.pick)));
    const parts=[flag(first.length===3+scheduled&&first[0].length===1&&first[0][0]==='read'&&first[1].length===1&&first[1][0]==='close'&&
      first[2][0]==='focus'&&first[2].length===3&&(scheduled===0||first[3].length===1&&first[3][0]==='schedule')),
      cleared&&options?and(observe(cleared,first[2]?.[1],sdk(ctx,tree,[])),observe(options,first[2]?.[2],sdk(ctx,tree,[]))):'false',
      eq(g.did('schedule'),flag(scheduled===1))];
    let second=[];
    if(scheduled===1){
      frames[f0]();second=log.splice(0);
      parts.push(when(eq(found,flag(there)),and(eq(h.did('focus'),flag(second.length===3)),
        flag(second[0]?.[0]==='escape'&&second[0].length===2&&second[0][1]===state.pick&&second[1]?.[0]==='query'&&second[1].length===2&&
          second[1][1]===PREFIX+'escaped '+state.pick+SUFFIX),
        second.length===3?(opts&&second[2][0]==='focused'&&second[2].length===2?observe(opts,second[2][1],sdk(ctx,tree,[])):'false'):'true')));
    }
    runs.push({focused:state,found:there,leave:describe(first),frame:describe(second)});
    return when(premise,and(...parts));
  });
  t.prove('Compiled executions render the translated header and leave in the translated order with the translated frame',and(...checks));
  t.facts={domParity:domParity(source,path).same,host:domDifference(source,path),imports,runs};
  return t;
}

export function appControls(source){
  return [ctlDemo(source),ctlOffer(source),ctlStops(source),ctlStudy(source),ctlTrial(source)];
}
