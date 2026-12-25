// The src/app/ui wrappers around @ui-sdk/solid: props that reach the SDK, callback delegation and rendered children.
import assert from 'node:assert/strict';
import { ts, fn, one, local } from '../lib/source.mjs';
import { Theory, and, or, not, eq, op, implies, between } from '../lib/logic.mjs';
import { guarded } from '../lib/guarded.mjs';
import { effectValue } from '../lib/control.mjs';
import { createView, serverView, serverElements, domParity, jsxHoles, importOf, term, text, truth, same, has, tokens, observe, observeAttrs,
  translation, attrs, kids, describe, decimal, numeral, sdkSource } from '../lib/ui-components.mjs';

const ui=name=>'src/app/ui/'+name+'.tsx';
const lineOf=n=>n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1;
const at=(root,line)=>one(root,n=>ts.isArrowFunction(n)&&lineOf(n)===line,'callback at '+line);
const unwrap=e=>{while(ts.isParenthesizedExpression(e))e=e.expression;return e;};
function returned(m){
  if(!ts.isBlock(m.body))return unwrap(m.body);
  assert.equal(m.body.statements.length,1);
  const [r]=m.body.statements;
  assert(ts.isReturnStatement(r));
  return unwrap(r.expression);
}
const when=(p,x)=>p==='true'?x:implies(p,x);
const lit=(ctx,s)=>({...text(ctx.lits.code(s),{kind:'literal'}),value:s});
const NULL=text(0,{present:'false',kind:'none',nil:'true'});
const sdk=(ctx,tree,pairs,extra={})=>({...ctx,inputs:new Map(pairs),component:tag=>importOf(tree,tag),...extra});
function shape(source,t,n,name,body,notes){
  assert.equal(n.body.getText(),body);
  source.account(t,n,name,'shape',{notes});
}
function pinImports(source,tree,label,digest){
  const decls=tree.statements.filter(n=>ts.isImportDeclaration(n));
  source.review(label,decls,digest);
  return Object.fromEntries(decls.filter(n=>!n.importClause?.isTypeOnly).flatMap(n=>(n.importClause?.namedBindings?.elements??[])
    .filter(s=>!s.isTypeOnly).map(s=>[s.name.text,n.moduleSpecifier.text+'#'+(s.propertyName??s.name).text])));
}
function sameAsDom(source,path){
  assert(domParity(source,path).same,'DOM and universal output differ for '+path);
  return true;
}
function deliver(callback,seen,args){
  const before=seen.length,result=callback(...args);
  return {calls:seen.slice(before),result};
}

const RUN='Pinned TypeScript and Solid 2.0.3 compiler output in universal mode, run in a VM with the browser build of solid-js 2.0.3, a recording host renderer and recording @ui-sdk/solid stubs. ';
const SAME='Its component calls, props objects and callbacks are byte-identical to the DOM build output. ';
const CODES='Page strings, objects and functions are identity codes. The code only forwards them, so one execution with distinct sentinels stands for every value. Literals have distinct codes, String(n) is coded by n, and absent values carry a presence flag and a null flag, so null and undefined stay distinct as they do for === and for the SDK. ';

export function uiProgress(source){
  const path=ui('Progress'),tree=source.tree(path),m=fn(tree,'Progress'),root=returned(m);
  const t=new Theory('ui-progress','Progress fractions announced as a whole percent and carried exactly by the fill style of the SDK progress bar','QF_LIRA');
  const ctx=translation(t);
  const f=t.real('fraction'),cls=t.int('pageClass'),label=t.int('pageLabel'),id=t.int('pageId'),idGiven=t.bool('idGiven');
  const fill=t.int('fillMode'),fillGiven=t.bool('fillGiven');
  t.assume(between(f,'0.0','1.0'));
  const env={'props.class':text(cls),'props.label':text(label),'props.fraction':{sort:'Real',code:f},
    'props.id':text(id,{present:idGiven}),'props.fill':text(fill,{present:fillGiven})};
  const imports=pinImports(source,tree,'Progress imports','e14d8f06f1be2aaee64fdccb1fbe9c7a4cf49ea0538126251b107394344f0b32');
  source.review('Progress bar JSX',[m],'dca7191a536ddc899bc76ad924a508d822569e44f4b0dcdbc956a07dbdc53107',jsxHoles(root));
  source.account(t,m,'Progress','body',{notes:RUN+CODES+'The fraction is a real in [0,1]. Both callers keep it there, which is assumed and not proved here: the reader passes atEnd ? 1 : top / max with top clamped to [0, max], '+
    'and the cover passes the room progress, which is 0, 1 or a RoomProgress percent from 8 to 96 divided by 100. Arithmetic is exact, so IEEE rounding of the product is outside the model. '+
    'SDK contract: value is a number from min to max, 0 to 100 by default as the real SDK server render shows, and aria-label names the bar. The claims are about the style value. '+
    'How it draws depends on CSS: reader.css makes the reader fill a full-width block scaled from its left edge, so scaleX(f) draws f, while cover.css gives the width-mode loading fill a min-width of 2%.'});
  const bar=term(root,env,ctx);
  assert.equal(bar.kids.length,1);
  const [box]=bar.kids,value=bar.attrs.value,style=box.attrs.style;
  assert.equal(box.tag,'i');assert.equal(value.sort,'Int');assert.equal(style.sort,'Choice');
  const span=(record,key,head,tail)=>{
    assert.equal(record.sort,'Record');assert.deepEqual(Object.keys(record.fields),[key]);
    const v=record.fields[key];
    assert.equal(v.sort,'Template');
    assert.deepEqual(v.parts.filter(p=>typeof p==='string'),[head,tail].filter(Boolean));
    const [x]=v.parts.filter(p=>typeof p!=='string');
    assert.equal(v.parts.indexOf(x),head?1:0);assert(['Int','Real'].includes(x.sort));
    return x.sort==='Int'?op('to_real',x.code):x.code;
  };
  const percent=span(style.yes,'width','','%'),scale=span(style.no,'transform','scaleX(',')');
  const hundred=op('*','100.0',f),whole=op('to_real',value.code);
  const wide=and(fillGiven,eq(fill,ctx.lits.code('width')));
  t.prove('The SDK receives the whole percent nearest the fraction, inside its default range 0 to 100',
    and(between(value.code,0,100),op('<=',op('-',hundred,'0.5'),whole),op('<=',whole,op('+',hundred,'0.5'))));
  t.prove('The fill style carries the exact fraction, a width of 100 times the fraction percent in the width mode and scaleX of the fraction otherwise',
    and(eq(style.cond,wide),eq(percent,hundred),eq(scale,f)));
  t.prove('The page class and label reach the SDK root and an optional id reaches the fill element unchanged',
    and(same(bar.attrs.class,text(cls)),same(bar.attrs['aria-label'],text(label)),same(box.attrs.id,text(id,{present:idGiven}))));
  t.goal('A reading position short of the end can already announce 100 percent',and(op('<',f,'1.0'),eq(value.code,100)),'sat','boundary');
  const S={cls:'pageClassSentinel',label:'page label sentinel',id:'pageIdSentinel'};
  const view=createView(source),{Progress}=view.load(path),runs=[];
  const checks=[[0.25,'width',true],[0.625,undefined,false],[0,undefined,true],[1,'width',false],[0.996,'scale',false]].map(([x,mode,withId])=>{
    const props={class:S.cls,label:S.label,fraction:x,...(withId?{id:S.id}:{}),...(mode?{fill:mode}:{})};
    const out=view.mount(()=>Progress(props)).value;
    runs.push({fraction:x,fill:mode??null,id:withId,output:describe(out)});
    const premise=and(eq(f,decimal(x)),withId?idGiven:not(idGiven),mode?and(fillGiven,eq(fill,ctx.lits.code(mode))):not(fillGiven));
    return when(premise,observe(bar,out,sdk(ctx,tree,[[S.cls,cls],[S.label,label],[S.id,id]])));
  });
  t.prove('Compiled executions give the SDK root the translated class, label and value and give the fill element its translated id and style',and(...checks));
  t.facts={domParity:domParity(source,path).same,imports,runs};
  return t;
}

export function uiButton(source){
  const path=ui('Button'),tree=source.tree(path),m=fn(tree,'Button'),root=returned(m),click=at(m,13);
  const t=new Theory('ui-button','Page buttons forward id, class, children and clicks to the SDK button');
  const ctx=translation(t);
  const id=t.int('pageId'),idGiven=t.bool('idGiven'),cls=t.int('pageClass'),clsGiven=t.bool('classGiven');
  const child=t.int('pageChildren'),childGiven=t.bool('childrenGiven');
  const env={'props.id':text(id,{present:idGiven}),'props.class':text(cls,{present:clsGiven}),'props.children':text(child,{present:childGiven})};
  const imports=pinImports(source,tree,'Button imports','9193cc23e07ceba326af50034d5df7f5fb918bd3c0b49601060b97da8bf099e4');
  source.review('Button JSX',[m],'e2ed03043a230069d699748d4410cd33e5f34bbfb54fe8f1eca3f0ee5eb1d6c3',jsxHoles(root));
  const sdkNote='SDK contract from its documentation: Button calls onClick with the click event and details, and a returned promise keeps the button pending.';
  source.account(t,m,'Button','body',{notes:RUN+SAME+CODES+sdkNote});
  shape(source,t,click,'Button.onClick','props.onClick()',RUN+'Exact delegation without arguments. The replay invokes the handler with an event and details as the SDK does. '+sdkNote);
  const tr=term(root,env,ctx);
  assert.equal(tr.kids.length,1);assert.equal(tr.attrs.onClick.node,click);
  t.prove('The SDK button receives the page id, class and children unchanged',
    and(same(tr.attrs.id,env['props.id']),same(tr.attrs.class,env['props.class']),same(tr.kids[0],env['props.children'])));
  const S={id:'pageIdSentinel',cls:'pageClassSentinel',kids:{sentinel:'page children'}};
  const view=createView(source),{Button}=view.load(path),seen=[],runs=[];
  const onClick=(...args)=>{seen.push(args);return S;};
  const checks=[true,false].map(given=>{
    const out=view.mount(()=>Button(given?{id:S.id,class:S.cls,children:S.kids,onClick}:{onClick})).value;
    const press=deliver(out.props.onClick,seen,[{type:'click'},{source:'pointer'}]);
    assert.deepEqual(press.calls,[[]]);assert.equal(press.result,S);
    runs.push({given,output:describe(out),clicks:press.calls.length});
    const premise=given?and(idGiven,clsGiven,childGiven):and(not(idGiven),not(clsGiven),not(childGiven));
    return when(premise,observe(tr,out,sdk(ctx,tree,[[S.id,id],[S.cls,cls],[S.kids,child]])));
  });
  t.prove('Compiled executions deliver the translated id, class, click handler and children to the SDK button',and(...checks));
  t.facts={domParity:sameAsDom(source,path),imports,runs,click:'one call without arguments, handler result returned'};
  return t;
}

export function uiScrollArea(source){
  const path=ui('ScrollArea'),tree=source.tree(path),m=fn(tree,'ScrollArea'),root=returned(m),scroll=at(m,17);
  const t=new Theory('ui-scroll-area','Scroll area parts receive their classes, focusability, element refs and scroll notifications');
  const ctx=translation(t);
  const cls=t.int('areaClass'),viewCls=t.int('viewClass'),contentCls=t.int('contentClass'),viewRef=t.int('viewRef'),contentRef=t.int('contentRef');
  const env={'props.class':text(cls),'props.viewClass':text(viewCls),'props.contentClass':text(contentCls),
    'props.viewRef':{sort:'Ref',code:viewRef},'props.contentRef':{sort:'Ref',code:contentRef}};
  const imports=pinImports(source,tree,'Scroll area imports','ed2486063123faee0bd697909d425074d18a87d322c0bfef6b685bb5c0a1668d');
  source.review('Scroll area JSX',[m],'3c4988fcc7385da28e6e8921b7312f0854a3337404f944473f9729eb583b5c5f',jsxHoles(root));
  const sdkNote='SDK contract from its documentation: viewport and content pass ref, class, tabindex and onScroll to their elements.';
  source.account(t,m,'ScrollArea','body',{notes:RUN+SAME+CODES+'A page ref is identified by the element it receives. '+sdkNote});
  shape(source,t,scroll,'ScrollArea.onScroll','props.onScroll()',RUN+'Exact delegation without arguments, so the reader progress handler keeps its default resized = false. '+sdkNote);
  const area=term(root,env,ctx);
  assert.equal(area.kids.length,1);
  const [port]=area.kids;
  assert.equal(port.kids.length,1);assert.equal(port.attrs.onScroll.node,scroll);
  const [content]=port.kids;
  t.prove('Each SDK part receives its own page class and the viewport is keyboard focusable with tabindex 0',
    and(same(area.attrs.class,text(cls)),same(port.attrs.class,text(viewCls)),same(content.attrs.class,text(contentCls)),same(port.attrs.tabindex,lit(ctx,'0'))));
  t.prove('The viewport and content elements are delivered to the page refs of the same name',
    and(eq(port.attrs.ref.code,viewRef),eq(content.attrs.ref.code,contentRef)));
  const S={cls:'areaClassSentinel',view:'viewClassSentinel',content:'contentClassSentinel'};
  const hits=[],seen=[];
  const refs={view:el=>hits.push([viewRef,el]),content:el=>hits.push([contentRef,el])};
  const ref=wrapper=>{
    const el={element:true},before=hits.length;
    wrapper(el);
    const got=hits.slice(before);
    return got.length===1&&got[0][1]===el?got[0][0]:undefined;
  };
  const view=createView(source),{ScrollArea}=view.load(path);
  const out=view.mount(()=>ScrollArea({class:S.cls,viewClass:S.view,contentClass:S.content,viewRef:refs.view,contentRef:refs.content,
    onScroll:(...args)=>{seen.push(args);}})).value;
  const replay=observe(area,out,sdk(ctx,tree,[[S.cls,cls],[S.view,viewCls],[S.content,contentCls]],{ref}));
  const [viewport]=kids(out);
  const moved=deliver(attrs(viewport).onScroll,seen,[{type:'scroll'}]);
  assert.deepEqual(moved.calls,[[]]);assert.equal(moved.result,undefined);
  t.prove('A compiled execution delivers the translated classes, tabindex, refs and scroll handler to the SDK parts',replay);
  t.facts={domParity:sameAsDom(source,path),imports,output:describe(out),scroll:'one call without arguments'};
  return t;
}

export function uiListbox(source){
  const path=ui('Listbox'),tree=source.tree(path),m=fn(tree,'Listbox'),root=returned(m);
  const change=at(m,25),item=at(m,28),itemJsx=returned(item);
  const t=new Theory('ui-listbox','Choice lists mirror the current index as the SDK selection and report choices by index');
  const ctx=translation(t);
  const label=t.int('listLabel'),current=t.int('current'),idx=t.int('item');
  const itemLabel=t.int('itemLabel'),itemSub=t.int('itemSub'),subGiven=t.bool('subGiven'),subSet=t.bool('subNonempty');
  const next=t.int('reported'),nextGiven=t.bool('reportedGiven');
  t.assume(op('<=',0,idx),implies(subSet,subGiven));
  const env={'props.label':text(label),'props.current':{sort:'Int',code:current},'props.choices':{sort:'List'}};
  const itemEnv={...env,i:{sort:'Int',code:idx},'choice().label':text(itemLabel),'choice().sub':text(itemSub,{present:subGiven,truthy:subSet})};
  const reported=text(next,{present:nextGiven,kind:'int',nil:'true'}),nextEnv={...env,next:reported};
  const sdkNote='SDK contract from its documentation: value is controlled and null selects nothing, an item is selected exactly when its value equals the root value, onValueChange receives the chosen item value or null, and manual activation moves focus with keys and selects on Space, Enter or press. '+
    'The pinned core treats a value as controlled exactly when it is not undefined (isControlled = current[key] !== void 0 in change.js), so undefined would hand the selection to the SDK. ';
  const imports=pinImports(source,tree,'Listbox imports','8ac54b9827e00bd56b83204608c182f7faec0af4631c485261800452020a0cfd');
  source.review('Listbox JSX',[m],'9f8486824359f1a925c6a12af5926428a885e481ed2681532d2fd40467791e28',jsxHoles(root));
  source.review('Listbox item JSX',[item],'1303ebf50851ad2e9d60d86bf8774a1e1e79c72447d6d9653c86d14b7c0553df',jsxHoles(itemJsx));
  source.account(t,m,'Listbox','body',{notes:RUN+CODES+sdkNote+'For with keyed false passes an item accessor and the numeric index, as the replay shows.'});
  source.account(t,item,'Listbox.item','body',{notes:RUN+CODES+sdkNote+'The index is a natural number. A sub label is truthy exactly when it is a nonempty string.'});
  const arg=one(change,n=>ts.isCallExpression(n)&&n.expression.getText()==='props.onChoose','choice call').arguments[0];
  const g=guarded(t,source,change,'Listbox.onValueChange',{},'choose','08aa5b115c7e16b7e313bca731eedfd5cf610aff31e8d15bd524ffc80db1f188',RUN+sdkNote+'A reported value is the value of a listed item, so Number reads back its index.',
    {holes:[arg],configure(f){f.guard=e=>truth(term(e,nextEnv,ctx));}});
  const box=term(root,env,ctx),entry=term(itemJsx,itemEnv,ctx),chosen=term(arg,nextEnv,ctx);
  assert.equal(box.kids.length,1);assert.equal(box.kids[0].tag,'For');assert.equal(box.kids[0].kids[0].node,item);
  assert.equal(box.attrs.onValueChange.node,change);assert.equal(chosen.sort,'Int');
  const mark=entry.attrs['aria-current'],option=entry.attrs['data-option'],held=box.attrs.value;
  assert.equal(held.sort,'Text');assert.equal(held.kind,'int');
  t.prove('The listbox stays controlled, with the current index as its value when that index is not negative and null otherwise, never undefined',
    and(eq(held.present,op('>=',current,0)),implies(held.present,eq(held.code,current)),implies(not(held.present),held.nil)));
  t.prove('For every item of the list the SDK selects it exactly when the page marks it current, and only the current index is marked',
    and(eq(same(box.attrs.value,entry.attrs.value),mark.present),eq(mark.present,eq(current,idx)),implies(mark.present,eq(mark.code,ctx.lits.code('true')))));
  t.prove('A choice reported by the SDK calls onChoose once with the index of the chosen item, and a cleared selection calls nothing',
    and(eq(g.did('choose'),nextGiven),g.once('choose'),
      implies(same(reported,entry.attrs.value),and(g.did('choose'),eq(chosen.code,idx),eq(chosen.code,option.code)))));
  assert.equal(entry.kids.length,2);
  const [first,second]=entry.kids;
  assert.equal(second.sort,'Choice');assert.equal(second.yes.tag,'small');assert.equal(second.yes.kids.length,1);assert.equal(second.no.kind,'none');
  t.prove('Each item shows its label and adds a small sub label exactly when the choice has a nonempty sub',
    and(same(first,text(itemLabel)),eq(second.cond,subSet),same(second.yes.kids[0],text(itemSub,{present:subGiven}))));
  t.prove('The SDK listbox is named by the page label, keeps the choices and choice classes and uses manual activation',
    and(same(box.attrs['aria-label'],text(label)),same(box.attrs.class,lit(ctx,'choices')),same(box.attrs.activation,lit(ctx,'manual')),
      same(entry.attrs.class,lit(ctx,'choice'))));
  const S={label:'list label sentinel',labels:['first label','second label','third label'],sub:'second sub'};
  const list=[{label:S.labels[0]},{label:S.labels[1],sub:S.sub},{label:S.labels[2],sub:''}];
  const subOf=c=>c.sub===undefined?and(not(subGiven),not(subSet)):c.sub?and(subGiven,subSet):and(subGiven,not(subSet));
  const view=createView(source),{Listbox}=view.load(path),seen=[],runs=[],checks=[];
  for(const [choices,cur] of [[list,1],[list,-1],[list,0],[[],-1],[list,5]]){
    const out=view.mount(()=>Listbox({label:S.label,choices,current:cur,onChoose:(...a)=>{seen.push(a);}})).value;
    const items=kids(out);
    assert.equal(items.length,choices.length);
    const scene=eq(current,numeral(cur));
    checks.push(when(scene,observeAttrs(box,out,sdk(ctx,tree,[[S.label,label]]))));
    items.forEach((x,k)=>{
      const pairs=[[choices[k].label,itemLabel],...(choices[k].sub?[[choices[k].sub,itemSub]]:[])];
      checks.push(when(and(scene,eq(idx,k),subOf(choices[k])),observe(entry,x,sdk(ctx,tree,pairs))));
    });
    if(cur===1)for(const value of [null,'0','2']){
      const r=deliver(attrs(out).onValueChange,seen,[value,{reason:'press'}]);
      assert(r.calls.length<=1);assert.equal(r.result,undefined);
      const called=r.calls.length===1;
      const premise=value===null?not(nextGiven):and(nextGiven,eq(next,value));
      checks.push(when(premise,and(eq(g.did('choose'),String(called)),called?eq(chosen.code,String(r.calls[0][0])):'true')));
      runs.push({choose:value,calls:r.calls});
    }
    runs.push({current:cur,count:choices.length,output:describe(out)});
  }
  t.prove('Compiled executions deliver the translated root, one translated item per choice and the translated choice reports',and(...checks));
  t.facts={domParity:domParity(source,path).same,imports,runs};
  return t;
}

export function uiSegmented(source){
  const path=ui('SegmentedControl'),tree=source.tree(path),m=fn(tree,'SegmentedControl'),root=returned(m);
  const change=at(m,25),item=at(m,29),itemJsx=returned(item);
  const t=new Theory('ui-segmented','Segmented controls keep their classes, select the page value and report real choices only');
  const ctx=translation(t);
  const label=t.int('controlLabel'),cls=t.int('pageClass'),clsGiven=t.bool('classGiven'),clsSet=t.bool('classNonempty'),value=t.int('pageValue');
  const itemValue=t.int('itemValue'),itemLabel=t.int('itemLabel'),next=t.int('reported'),nextGiven=t.bool('reportedGiven');
  t.assume(implies(clsSet,clsGiven));
  const env={'props.label':text(label),'props.class':text(cls,{present:clsGiven,truthy:clsSet}),'props.value':text(value),'props.choices':{sort:'List'}};
  const itemEnv={'choice.value':text(itemValue),'choice.label':text(itemLabel)};
  const reported=text(next,{present:nextGiven,nil:'true'}),nextEnv={...env,next:reported};
  const sdkNote='SDK contract from its documentation: value is controlled, an item is selected exactly when its value equals the root value, and onValueChange receives the chosen value or null, for example after a form reset. ';
  const imports=pinImports(source,tree,'Segmented control imports','33b1516b51bb66c0aa49115f0a8e72507f3e5ec3450fd3547176caef6c2b15d0');
  source.review('Segmented control JSX',[m],'aa10e2318c52488ae61d6be4d54694e138a37ea542f71c4e6e125bc90e1d534c',jsxHoles(root));
  source.review('Segmented item JSX',[item],'ba7e92cedaba1a7b050d6ba6ba29085fb19e75ce067f9be84abe04f7b678d2a3',jsxHoles(itemJsx));
  source.account(t,m,'SegmentedControl','body',{notes:RUN+SAME+CODES+sdkNote+'A page class is one class token and adds a token exactly when it is a nonempty string.'});
  source.account(t,item,'SegmentedControl.item','body',{notes:RUN+SAME+CODES+sdkNote+'Plain For passes each choice object.'});
  const arg=one(change,n=>ts.isCallExpression(n)&&n.expression.getText()==='props.onChange','change call').arguments[0];
  const g=guarded(t,source,change,'SegmentedControl.onValueChange',{},'change','474863cd75ae0d0f615fdc231e7aa1773d62777d0e8186cf018a1a9240a124d4',RUN+sdkNote+'The type assertion has no runtime effect.',
    {holes:[arg],configure(f){f.guard=e=>truth(term(e,nextEnv,ctx));}});
  const ctl=term(root,env,ctx),entry=term(itemJsx,itemEnv,ctx),sent=term(arg,nextEnv,ctx);
  assert.equal(ctl.kids.length,2);
  const [indicator,list]=ctl.kids;
  assert.equal(list.tag,'For');assert.equal(list.kids[0].node,item);assert.equal(ctl.attrs.onValueChange.node,change);
  assert.equal(indicator.kids.length,0);assert.equal(entry.kids.length,1);
  const base=ctx.lits.code('segmented'),words=tokens(ctl.attrs.class,ctx.lits);
  t.prove('The control always carries the segmented class, adds the page class whenever one is given and no other class, and its parts keep their own classes',
    and(has(ctl.attrs.class,base,ctx.lits),implies(clsSet,has(ctl.attrs.class,cls,ctx.lits)),
      ...words.map(w=>implies(w.when,or(eq(w.code,base),and(clsSet,eq(w.code,cls))))),
      same(indicator.attrs.class,lit(ctx,'segmented-indicator')),same(entry.attrs.class,lit(ctx,'segmented-item'))));
  t.prove('The control is named by the page label and each SDK item carries its choice value and label, so exactly the item with the page value is selected',
    and(same(ctl.attrs['aria-label'],text(label)),same(entry.attrs.value,text(itemValue)),same(entry.kids[0],text(itemLabel)),
      eq(same(ctl.attrs.value,entry.attrs.value),eq(value,itemValue))));
  t.prove('A value reported by the SDK reaches onChange once and unchanged, and a cleared value is ignored',
    and(eq(g.did('change'),nextGiven),g.once('change'),implies(nextGiven,same(sent,reported))));
  const S={label:'control label sentinel',cls:'pageClassSentinel',values:['first view','second view'],labels:['First','Second']};
  const choices=S.values.map((v,k)=>({value:v,label:S.labels[k]}));
  const view=createView(source),{SegmentedControl}=view.load(path),seen=[],runs=[],checks=[];
  for(const klass of [S.cls,undefined,'']){
    const out=view.mount(()=>SegmentedControl({label:S.label,value:S.values[1],choices,onChange:(...a)=>{seen.push(a);},...(klass===undefined?{}:{class:klass})})).value;
    const scene=klass===undefined?not(clsGiven):klass?and(clsGiven,clsSet):and(clsGiven,not(clsSet));
    checks.push(when(scene,observeAttrs(ctl,out,sdk(ctx,tree,[[S.label,label],[S.cls,cls],[S.values[1],value]]))));
    const parts=kids(out);
    assert.equal(parts.length,1+choices.length);
    checks.push(observe(indicator,parts[0],sdk(ctx,tree,[])));
    parts.slice(1).forEach((x,k)=>checks.push(observe(entry,x,sdk(ctx,tree,[[choices[k].value,itemValue],[choices[k].label,itemLabel]]))));
    if(klass===S.cls)for(const v of [null,S.values[0]]){
      const r=deliver(attrs(out).onValueChange,seen,[v,{reason:'press'}]);
      assert(r.calls.length<=1);assert.equal(r.result,undefined);
      const called=r.calls.length===1;
      checks.push(when(v===null?not(nextGiven):nextGiven,and(eq(g.did('change'),String(called)),
        called?observe(sent,r.calls[0][0],sdk(ctx,tree,[[v,next]])):'true')));
      runs.push({change:v,calls:r.calls.length});
    }
    runs.push({class:klass??null,output:describe(out)});
  }
  t.prove('Compiled executions deliver the translated root, indicator, items and value reports',and(...checks));
  t.facts={domParity:sameAsDom(source,path),imports,runs};
  return t;
}

export function uiToolbar(source){
  const path=ui('Toolbar'),tree=source.tree(path),bar=fn(tree,'Toolbar'),tool=fn(tree,'Tool'),press=at(tool,22);
  const barJsx=returned(bar),toolJsx=returned(tool);
  const t=new Theory('ui-toolbar','Toolbars and tools forward labels, ids and children to the SDK toolbar and report presses');
  const ctx=translation(t);
  const barLabel=t.int('toolbarLabel'),barKids=t.int('toolbarChildren'),barKidsGiven=t.bool('toolbarChildrenGiven');
  const toolId=t.int('toolId'),toolLabel=t.int('toolLabel'),toolLabelGiven=t.bool('toolLabelGiven'),toolKids=t.int('toolChildren'),toolKidsGiven=t.bool('toolChildrenGiven');
  const barEnv={'props.label':text(barLabel),'props.children':text(barKids,{present:barKidsGiven})};
  const toolEnv={'props.id':text(toolId),'props.label':text(toolLabel,{present:toolLabelGiven}),'props.children':text(toolKids,{present:toolKidsGiven})};
  const sdkNote='SDK contract from its documentation: Toolbar is a labelled toolbar and ToolbarButton passes native button props to its button.';
  const imports=pinImports(source,tree,'Toolbar imports','87734c6757c24d4565a6bee3125582805d0dd3a3bbdae7fcbf453a8f68e29b7e');
  source.review('Toolbar JSX',[bar],'a5cab0774012b002eebb38821c91727cb837704a6e230499f29a82c598add2cb',jsxHoles(barJsx));
  source.review('Tool JSX',[tool],'7db623b89311095d51a259602a918e3d711bdce27693e47ffb5a58429d5c3a4a',jsxHoles(toolJsx));
  source.account(t,bar,'Toolbar','body',{notes:RUN+SAME+CODES+sdkNote});
  source.account(t,tool,'Tool','body',{notes:RUN+SAME+CODES+sdkNote});
  shape(source,t,press,'Tool.onClick','props.onPress()',RUN+'Exact delegation without arguments. The replay invokes it with an event and details. '+sdkNote);
  const tb=term(barJsx,barEnv,ctx),tl=term(toolJsx,toolEnv,ctx);
  assert.equal(tb.kids.length,1);assert.equal(tl.kids.length,1);assert.equal(tl.attrs.onClick.node,press);
  t.prove('The SDK toolbar carries the tools class, the page label and the page children',
    and(same(tb.attrs.class,lit(ctx,'tools')),same(tb.attrs['aria-label'],text(barLabel)),same(tb.kids[0],barEnv['props.children'])));
  t.prove('Each tool is an SDK toolbar button of type button with the page id, label and children',
    and(same(tl.attrs.type,lit(ctx,'button')),same(tl.attrs.id,text(toolId)),same(tl.attrs['aria-label'],toolEnv['props.label']),same(tl.kids[0],toolEnv['props.children'])));
  const S={bar:'toolbar label sentinel',barKids:{sentinel:'toolbar children'},id:'toolIdSentinel',label:'tool label sentinel',kids:{sentinel:'tool children'}};
  const view=createView(source),{Toolbar,Tool}=view.load(path),seen=[],runs=[];
  const outBar=view.mount(()=>Toolbar({label:S.bar,children:S.barKids})).value;
  const checks=[when(barKidsGiven,observe(tb,outBar,sdk(ctx,tree,[[S.bar,barLabel],[S.barKids,barKids]])))];
  runs.push(describe(outBar));
  for(const full of [true,false]){
    const out=view.mount(()=>Tool({id:S.id,onPress:(...a)=>{seen.push(a);},...(full?{label:S.label,children:S.kids}:{})})).value;
    const r=deliver(attrs(out).onClick,seen,[{type:'click'},{source:'keyboard'}]);
    assert.deepEqual(r.calls,[[]]);
    checks.push(when(full?and(toolLabelGiven,toolKidsGiven):and(not(toolLabelGiven),not(toolKidsGiven)),
      observe(tl,out,sdk(ctx,tree,[[S.id,toolId],[S.label,toolLabel],[S.kids,toolKids]]))));
    runs.push(describe(out));
  }
  t.prove('Compiled executions deliver the translated toolbar and tool props and children to the SDK parts',and(...checks));
  t.facts={domParity:sameAsDom(source,path),imports,runs,press:'one call without arguments'};
  return t;
}

export function uiToast(source){
  const path=ui('Toast'),tree=source.tree(path);
  const make=local(tree,'createNotes').initializer,queue=local(tree,'note').initializer;
  const region=fn(tree,'NoteRegion'),regionJsx=returned(region),render=at(region,19),noteJsx=returned(render);
  const t=new Theory('ui-toast','Notes are queued politely for the requested time and shown one at a time in a labelled region');
  const ctx=translation(t);
  const toaster=t.int('toaster'),msg=t.int('message'),ms=t.int('milliseconds'),regionLabel=t.int('regionLabel');
  const sdkNote='SDK contract from its documentation: a toaster is called with a message and options whose duration is in milliseconds and whose priority is polite or assertive. ToastRegion shows at most maxVisible toasts, a null shortcut turns off its F6 key, and an empty ToastTitle shows the toast message. '+
    'The pinned core keeps F6 for an undefined shortcut (shortcut === void 0 ? "F6" : shortcut in toast-api.js), so null and undefined differ there. ';
  const imports=pinImports(source,tree,'Toast imports','4d37bd0e36a1267895666c24ffc7f895106ff2fab8d65c9c32be5195f8ff052e');
  shape(source,t,make,'createNotes','createToaster()',RUN+'Exact delegation without arguments. The replay shows that the SDK toaster is returned unchanged. '+sdkNote);
  const sent=one(queue,n=>ts.isCallExpression(n)&&n.expression.getText()==='notes','toaster call');
  assert.equal(sent.arguments.length,2);
  const [message,options]=sent.arguments,duration=effectValue(options,'duration'),priority=effectValue(options,'priority');
  const g=guarded(t,source,queue,'note',{},'queue','ba2a103a7cfa8efde4a23bdabdefcf624d094a39158631c0f71e915e6c8e9fb5',RUN+CODES+sdkNote,{holes:[message,duration,priority]});
  const env={text:text(msg),ms:{sort:'Int',code:ms}};
  const said=term(message,env,ctx),time=term(duration,env,ctx),tone=term(priority,env,ctx);
  t.prove('A note is queued once on the toaster with its text, for exactly the requested milliseconds and with polite priority',
    and(g.did('queue'),g.once('queue'),same(said,text(msg)),eq(time.code,ms),same(tone,lit(ctx,'polite'))));
  source.review('Note region JSX',[region],'4d385b0a75cdb31cde44137dd98cd66ddf45bfd6ce9a8c3331b0ec5bcc315d70',jsxHoles(regionJsx));
  source.review('Note JSX',[render],'114552d5286844de2e18ff69aaf27d4e7448a677cafc12eed4adc3cd4e8baa87',jsxHoles(noteJsx));
  source.account(t,region,'NoteRegion','body',{notes:RUN+SAME+CODES+sdkNote});
  source.account(t,render,'NoteRegion.note','body',{notes:RUN+SAME+sdkNote+'The region calls this function once for each shown toast.'});
  const area=term(regionJsx,{'props.notes':text(toaster),'props.label':text(regionLabel)},ctx),card=term(noteJsx,{},ctx);
  assert.equal(area.kids.length,1);assert.equal(area.kids[0].node,render);
  assert.equal(card.kids.length,1);
  const [title]=card.kids;
  assert.equal(title.kids.length,0);
  t.prove('The note region is bound to the page toaster and label, shows at most one note at the bottom center with its F6 shortcut turned off by null, and each note shows its text in an empty title',
    and(same(area.attrs.toaster,text(toaster)),same(area.attrs['aria-label'],text(regionLabel)),same(area.attrs.class,lit(ctx,'notes')),
      same(area.attrs.side,lit(ctx,'bottom')),same(area.attrs.align,lit(ctx,'center')),eq(area.attrs.maxVisible.code,1),same(area.attrs.shortcut,NULL),
      same(card.attrs.class,lit(ctx,'note')),same(title.attrs.class,lit(ctx,'note-text'))));
  const view=createView(source),mod=view.load(path);
  const notes=mod.createNotes();
  const made=view.log.filter(x=>x.kind==='call');
  assert.equal(made.length,1);assert.equal(made[0].name,'createToaster');assert.deepEqual(made[0].args,[]);assert.equal(notes,made[0].result);
  const S={text:'note text sentinel',label:'region label sentinel'},calls=[];
  const toast=(...args)=>{calls.push(args);return 'toast id';};
  assert.equal(mod.note(toast,S.text,2500),undefined);
  assert.equal(calls.length,1);assert.equal(calls[0].length,2);
  const checks=[when(eq(ms,2500),and(observe(said,calls[0][0],sdk(ctx,tree,[[S.text,msg]])),
    observe({sort:'Record',fields:{duration:time,priority:tone}},calls[0][1],sdk(ctx,tree,[]))))];
  const out=view.mount(()=>mod.NoteRegion({notes:toast,label:S.label})).value;
  checks.push(observeAttrs(area,out,sdk(ctx,tree,[[toast,toaster],[S.label,regionLabel]])));
  assert.equal(typeof out.children,'function');
  const shown=out.children();
  checks.push(observe(card,shown,sdk(ctx,tree,[])));
  t.prove('Compiled executions queue the translated note and render the translated region and note card',and(...checks));
  t.facts={domParity:sameAsDom(source,path),imports,queued:describe(calls),region:describe(attrs(out)),note:describe(shown)};
  return t;
}

function serverReplay(source){
  const sv=serverView(source),facts={};
  const css=o=>o===undefined?undefined:Object.entries(o).map(([k,v])=>k+':'+v).join(';');
  const slot=(list,name)=>list.filter(e=>e.attrs['data-slot']===name);
  const pick=(o,keys)=>keys.map(k=>o[k]);
  {
    const stubs=createView(source),P=stubs.load(ui('Progress')),R=sv.load(ui('Progress')),rows=[];
    for(const props of [{class:'bar',label:'Reading',fraction:0.25,id:'fill',fill:'width'},{class:'bar',label:'Reading',fraction:0.625},{class:'bar',label:'Reading',fraction:1,fill:'scale'}]){
      const root=stubs.mount(()=>P.Progress(props)).value,a=attrs(root),[box]=kids(root);
      const [bar,fill,...rest]=serverElements(sv.render(()=>R.Progress(props)));
      assert.equal(rest.length,0);
      assert.deepEqual(pick(bar.attrs,['role','aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext','aria-label','class']),
        ['progressbar','0','100',String(a.value),a.value+'%',a['aria-label'],a.class]);
      assert.deepEqual([fill.tag,fill.attrs.id,fill.attrs.style],['i',box.props.id,css(box.props.style)]);
      rows.push(pick(bar.attrs,['aria-valuenow','aria-valuetext','aria-labelledby']).concat(fill.attrs.style));
    }
    facts['ui-progress']={checked:'role, aria-valuemin, aria-valuemax, aria-valuenow, aria-valuetext, aria-label, class, fill id and style',rows};
  }
  {
    const stubs=createView(source),B=stubs.load(ui('Button')),R=sv.load(ui('Button'));
    const props={id:'go',class:'cta',onClick:()=>{},children:'Go'};
    const a=attrs(stubs.mount(()=>B.Button(props)).value);
    const [button,...rest]=serverElements(sv.render(()=>R.Button(props)));
    assert.equal(rest.length,0);
    assert.deepEqual([button.tag,...pick(button.attrs,['type','id','class']),button.text],['button','button',a.id,a.class,'Go']);
    facts['ui-button']={checked:'native button of type button with id, class and text'};
  }
  {
    const stubs=createView(source),A=stubs.load(ui('ScrollArea')),R=sv.load(ui('ScrollArea'));
    const props={class:'area',viewClass:'view',contentClass:'text',viewRef:()=>{},contentRef:()=>{},onScroll:()=>{}};
    const root=stubs.mount(()=>A.ScrollArea(props)).value,[port]=kids(root),[content]=kids(port);
    const html=serverElements(sv.render(()=>R.ScrollArea(props)));
    const [r]=slot(html,'scroll-area'),[v]=slot(html,'scroll-area-viewport'),[c]=slot(html,'scroll-area-content');
    assert.deepEqual([r.attrs.class,v.attrs.class,v.attrs.tabindex,c.attrs.class],[attrs(root).class,attrs(port).class,attrs(port).tabindex,attrs(content).class]);
    facts['ui-scroll-area']={checked:'part classes and viewport tabindex',tabindex:v.attrs.tabindex};
  }
  {
    const stubs=createView(source),G=stubs.load(ui('SegmentedControl')),R=sv.load(ui('SegmentedControl')),rows=[];
    for(const value of ['a','b','c']){
      const props={label:'Camera view',class:'wide',value,choices:['a','b','c'].map(v=>({value:v,label:v.toUpperCase()})),onChange:()=>{}};
      const root=stubs.mount(()=>G.SegmentedControl(props)).value,a=attrs(root),[indicator,...items]=kids(root);
      const html=serverElements(sv.render(()=>R.SegmentedControl(props)));
      const [group]=slot(html,'segmented-control'),[mark]=slot(html,'segmented-control-indicator'),buttons=slot(html,'segmented-control-item'),inputs=slot(html,'segmented-control-input');
      assert.deepEqual(pick(group.attrs,['role','aria-label','class']),['radiogroup',a['aria-label'],a.class]);
      assert.equal(mark.attrs.class,attrs(indicator).class);
      assert.equal(buttons.length,items.length);assert.equal(inputs.length,items.length);
      items.forEach((x,k)=>{
        const ia=attrs(x);
        assert.deepEqual([buttons[k].attrs.role,buttons[k].attrs['aria-checked'],buttons[k].attrs.class,buttons[k].text,inputs[k].attrs.value],
          ['radio',ia.value===a.value?'true':'false',ia.class,kids(x).join(''),ia.value]);
      });
      rows.push(buttons.map(b=>b.attrs['aria-checked']).join(' '));
    }
    facts['ui-segmented']={checked:'radiogroup name and class, indicator class, item role, class, label and aria-checked exactly for the item with the page value',rows};
  }
  {
    const stubs=createView(source),T=stubs.load(ui('Toolbar')),R=sv.load(ui('Toolbar'));
    const tools=[{id:'back',label:'Back',onPress:()=>{},children:'B'},{id:'next',onPress:()=>{},children:'N'}];
    const a=attrs(stubs.mount(()=>T.Toolbar({label:'Tools',children:'x'})).value);
    const html=serverElements(sv.render(()=>R.Toolbar({label:'Tools',get children(){return tools.map(p=>R.Tool(p));}})));
    const [bar]=slot(html,'toolbar'),buttons=slot(html,'toolbar-button');
    assert.deepEqual(pick(bar.attrs,['role','aria-label','class']),['toolbar',a['aria-label'],a.class]);
    tools.forEach((p,k)=>{
      const ta=attrs(stubs.mount(()=>T.Tool(p)).value);
      assert.deepEqual([...pick(buttons[k].attrs,['type','id','aria-label']),buttons[k].text],[ta.type,ta.id,ta['aria-label'],p.children]);
    });
    facts['ui-toolbar']={checked:'toolbar role, name and class, tool button type, id, optional name and text'};
  }
  return facts;
}

export function uiKit(source){
  const theories=[uiProgress(source),uiButton(source),uiScrollArea(source),uiListbox(source),uiSegmented(source),uiToolbar(source),uiToast(source)];
  const server=serverReplay(source);
  for(const t of theories)t.facts.realSdkServer=server[t.id]??'not loadable on the server: documentation contract and the SDK source rule in sdkSource';
  const rules=source.read('src/styles/reader.css').split('\n').filter(l=>l.startsWith('.reader-progress i {'));
  assert.equal(rules.length,1);
  assert(/display: block;/.test(rules[0])&&/transform-origin: 0 50%;/.test(rules[0])&&!/width:/.test(rules[0]));
  theories[0].facts.fillRule=rules[0];
  const cover=source.read('src/styles/cover.css').split('\n').filter(l=>l.startsWith('#loader .bar i {'));
  assert.equal(cover.length,1);
  assert(/display: block;/.test(cover[0])&&/min-width: 2%;/.test(cover[0]));
  theories[0].facts.coverFillRule=cover[0];
  const rule=(file,line)=>{
    assert(sdkSource(file).split('\n').some(l=>l.trim()===line),'Missing SDK rule in '+file+': '+line);
    return file+': '+line;
  };
  const byId=Object.fromEntries(theories.map(t=>[t.id,t]));
  byId['ui-listbox'].facts.sdkSource=rule('core/dist/foundation/kernel/change.js','const isControlled = current[key] !== void 0;');
  byId['ui-toast'].facts.sdkSource=rule('core/dist/components/toast/toast-api.js','shortcut: options.shortcut === void 0 ? "F6" : options.shortcut,');
  return theories;
}
