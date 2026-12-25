// Article parts and orbital pictures: the joins, inline nodes, lists and blocks that draw every article on the server and in
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { parse as parseHtml } from 'parse5';
import { ts, fn, one, all, local, fragment, parse } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, ite, implies, op, between } from '../lib/logic.mjs';
import { flag, num, lower } from '../lib/translate.mjs';
import { guarded } from '../lib/guarded.mjs';
import { serverView, translation } from '../lib/ui-components.mjs';
import { Id, lit, unwrap, bool, tpl, shielded, pinImports } from '../lib/ovl-kit.mjs';
import { results, outcome, once, equalTo, OTHER, NONE, called, calls, rows, fnValue, choice, int, str, numbers, el } from '../lib/prt-markup.mjs';
import { domView, htmlTrees, allNodes } from '../lib/prt-dom.mjs';
import { candidates, sizesOf, mediaTest, lengthOf, declarations, rules, sheet, mayMatch, subpaths, webpSize, arrivals } from '../lib/prt-pictures.mjs';
import { renderModule } from '../lib/static-render.mjs';
import { elements, attr } from '../lib/page-schema.mjs';
import { programFiles } from '../lib/coverage.mjs';
import fixture from '../lib/page-inputs.json' with {type:'json'};

const PARTS='src/app/components/article/parts.tsx', TYPES='src/app/components/article/types.ts', SAMPLE='src/app/components/article/sample.ts';
const APPROACH='src/pages/site/approach.tsx', PATHS='src/pages/site/paths.ts', MARKDOWN='src/pages/site/markdown.ts', ARTICLE='src/pages/site/article.tsx';
const HOME='src/pages/site/home.tsx', ARRIVAL='src/pages/site/arrival.tsx', STATION='src/pages/site/station.tsx', PAGES='src/pages/site/pages.tsx', MARKDOWN_TESTS='src/pages/site/markdown.test.ts';
const HOME_CSS='src/styles/home.css', PAGE_CSS='src/styles/page.css', GUIDE_CSS='src/station/guide.css';
const D={
  join:'5be04c4b54760dc442e2c3e1696527df6d028e0449d99bb98cc46156492a3f78',joinStep:'a57e118ec19095a701aec6af27dd7cbdce36966190a6a4d9ecdfd96a71a8d009',lines:'aad9853698d1ce7f54e1862a57b32224a6394110696db1d276ec7b48000ba7ba',nested:'6eed4cd6a223e9911fbc50aa596c193a401de4aab3796fb267dac8db4825d841',partsImports:'94b49b9ec24764041879b20c4221f63f8dbff922cfc79246cbb6333ee2ad036a',
  inline:'391670b7414a0cac2a5cb32860ddf81cefdc9c13c5ff9df0140dd4c8f763d954',inlineNode:'28c0b810ef33c9131e14ec2cf70239a630071295c216b517960a0b96c70f58a9',list:'6a071fbb56369ac1e004746b6dc4c63f7377b9af2cdd4e0f786125c2a70b70ee',item:'1e4c69424dc52960f3f857309a0eb62ed43eb08c2b0dd9cb0a62b288cec6f3d5',block:'9cf2b4b25fb8d1de36ca21e1203b2be353abeb44b8fb37eb92b1aae3de72a985',quote:'e0bbe631d19a7f73b3389a1ad8038af69e22ca24ade463d2edf0e0515bf17d34',blocks:'86dcbdb5c798456c0ee014e8c5065c8c63dcefb25880d61d31f450f8cdbee994',
  approachImports:'c45732f5660e8596167f881d75eaddae9b1ce53ab2d90606733873b56f1940d8',source:'4aaa3230fd28ee7ab163823c1fd14fa65df51742d9eb208d60e0bcb164f26843',previewOf:'2a00d19d1de1a573fd3e3aed5b54738f5005c23f6b76b0fa7b5144e711220722',firstFrame:'0b5d394b93546533b6e150f256ea4c7fd83c9a8d9efa51a2cd8c658bbc277c4c',viewOf:'f9afe1de6ab532dffe55d616bf6d101cded3255ebd2dcd1c3af190ddff4d56f0',
};
const flagged=(t,name,x)=>t.bool(name,bool(x));
const key=x=>JSON.stringify(x);
const branchFree=f=>!all(f.body,n=>ts.isIfStatement(n)||ts.isConditionalExpression(n)||ts.isSwitchStatement(n)||ts.isIterationStatement(n,false)||
  ts.isBinaryExpression(n)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind)).length;
const callbackOf=f=>{const found=all(f.body,ts.isArrowFunction);return {cb:found[0],sole:found.length===1};};
const translate=(f,env,ctx)=>{const list=f?results(f,env,ctx):[{when:'true',value:OTHER}];return {list,value:outcome(list)};};

const EACH='ECMA-262: forEach calls its callback once for each index of a dense array, from 0 upwards, with the element and the index, and the callback does not change that array. ';
function joinModel(source){
  const tree=source.tree(PARTS),m=fn(tree,'join'),cb=one(m,ts.isArrowFunction,'join callback');
  const t=new Theory('prt-join','Article joins: one separator between neighbours for every number of parts, and the lines and nested elements made of them');
  const [I,N,L,K,Q,R,PART]=['step','partCount','lengthBefore','position','half','odd','heldPart'].map(k=>t.int(k)),SEP=t.bool('heldSeparator');
  t.assume(op('<=','0',I),op('<',I,N),op('<=','0',L),op('<=','0',K),between(R,0,1),eq(K,op('+',op('*','2',Q),R)));
  const size=i=>ite(eq(i,'0'),'0',op('-',op('*','2',i),'1'));
  const holds=(i,len,sep,part)=>and(eq(len,size(i)),or(op('<=',len,K),and(eq(sep,eq(R,'1')),or(sep,eq(part,Q)))));
  let others=0;
  const unknown=()=>{const n=++others;return {sep:t.bool('otherIsSeparator'+n),part:t.int('otherPart'+n)};};
  const [sepName,partsName]=m.parameters.map(p=>p.name.getText()),[partName,indexName]=cb.parameters.map(p=>p.name.getText());
  const outName=local(m,'out').name.getText();
  const env={...(indexName?{[indexName]:num(I)}:{}),[partsName+'.length']:num(N),[outName+'.length']:num(L),heldSeparator:flag(SEP),heldPart:num(PART)};
  const item=(e,f)=>{
    e=unwrap(e);
    if(e.getText()===sepName)return {sep:'true',part:'0'};
    if(e.getText()===partName)return {sep:'false',part:I};
    if(ts.isElementAccessExpression(e)&&e.expression.getText()===partsName)try{return {sep:'false',part:lower(e.argumentExpression,f.env()).code};}catch{return unknown();}
    return unknown();
  };
  const append=(e,f,pc)=>{
    const c=unwrap(e),known=ts.isCallExpression(c)&&c.expression.getText()===outName+'.push'&&!c.arguments.some(ts.isSpreadElement);
    const put=(v,here,len)=>{
      f.set('heldSeparator',flag(ite(here,v.sep,f.get('heldSeparator'))),pc);f.set('heldPart',num(ite(here,v.part,f.get('heldPart'))),pc);
      f.set(outName+'.length',num(len),pc);
    };
    if(!known){put(unknown(),'true',t.int('otherLength'+(++others)));return;}
    for(const a of c.arguments){const len=f.get(outName+'.length');put(item(a,f),eq(K,len),op('+',len,'1'));}
  };
  const effects=all(cb.body,ts.isExpressionStatement).map(s=>s.expression);
  const f=guarded(t,source,cb,'join callback',env,'separator part',D.joinStep,EACH+
    'The output array is modelled by its length and by the value at one arbitrary position, which is the separator or a part with its index; the claim holds for every position, so it describes the whole array. '+
    'push appends its arguments in order. With the start of join, the claim on one step gives the output for every number of parts by induction on the steps.',{
    holes:[...cb.parameters,...effects],
    configure(f){f.guard=e=>{try{return f.test(e);}catch{return t.bool('otherGuard'+(++others));}};},
    step(key,f,n,pc){append(n.expression,f,pc);}});
  t.prove('Each step keeps the parts so far in order at the even positions and the separator at every odd position between them',
    implies(holds(I,L,SEP,PART),and(f.result.done,holds(op('+',I,'1'),f.get(outName+'.length'),f.get('heldSeparator'),f.get('heldPart')))));
  const [make,walk,give]=m.body.statements,made=local(m,'out').initializer,visit=walk.expression,last=unwrap(give.expression);
  const NEW='1',GIVEN='2',identity=(e,another)=>{
    e=unwrap(e);
    if(ts.isArrayLiteralExpression(e)&&!another)return e.elements.length?{id:NEW,length:t.int('otherLength'+(++others))}:{id:NEW,length:'0'};
    if(e.getText()===partsName)return {id:GIVEN,length:N};
    return {id:t.int('otherArray'+(++others)),length:t.int('otherLength'+(++others))};
  };
  const start=identity(made),end=last.getText()===outName?start:identity(last,true);
  const visits=ts.isCallExpression(visit)&&visit.expression.getText()===partsName+'.forEach'&&visit.arguments.length===1&&unwrap(visit.arguments[0])===cb;
  const g=guarded(t,source,m,'join',{},'create visit return',D.join,EACH+'An array literal makes a new array. The walk is the induction of the callback claim over all parts.',{holes:[made,visit,last]});
  t.prove('join fills one new array, empty before the first part, by one visit of its parts from first to last, and returns that array',
    and(g.result.done,eq(start.id,NEW),eq(start.length,size('0')),bool(visits&&ts.isVariableStatement(make)),eq(end.id,NEW)));
  const run=fragment([m],['join']),sep=new String(' <!-- · --> ');
  const runs=[0,1,2,3,4,5,6].map(n=>{
    const parts=Array.from({length:n},(_,i)=>new String(' <b>part '+i+'</b> ')),copy=[...parts],out=run.join(sep,parts);
    return {n,out:Array.from(out),ok:out!==parts&&run.join(sep,parts)!==out&&parts.length===n&&parts.every((p,i)=>p===copy[i]),index:x=>copy.indexOf(x)};
  });
  const odd=[null,undefined,false,'','x',['a',['b']],0],twice=run.join(sep,[sep,sep]),mixed=Array.from(run.join('\n',odd));
  const kept=mixed.length===2*odd.length-1&&mixed.every((x,k)=>Object.is(x,k%2?'\n':odd[k/2]))&&twice.length===3&&Array.from(twice).every(x=>x===sep);
  t.prove('Executions on up to six parts give the described array in a new array each time, leave the parts unchanged and keep values that draw nothing',
    and(bool(kept&&runs.every(r=>r.ok)),...runs.flatMap(r=>[eq(size(String(r.n)),String(r.out.length)),
      ...r.out.map((x,k)=>{const i=r.index(x);return implies(eq(K,String(k)),holds(String(r.n),String(r.out.length),bool(x===sep),i<0?op('-','1'):String(i)));})])));
  const linesFn=fn(tree,'lines'),nestedFn=fn(tree,'nested'),RESULT={sentinel:'joined'},given=[new String('a'),new String('b'),new String('c')],asked=[];
  source.review('Lines of an article',[linesFn],D.lines,[linesFn.body]);source.review('Nested lines of an article',[nestedFn],D.nested,[nestedFn.body]);
  const stub=fragment([linesFn],['lines'],{join:(...a)=>{asked.push(a);return RESULT;}}),joined=stub.lines(given);
  t.prove('lines returns the join of its parts with one newline between neighbours',
    flagged(t,'linesCall',branchFree(linesFn)&&asked.length===1&&asked[0].length===2&&asked[0][0]==='\n'&&asked[0][1]===given&&joined===RESULT));
  const real=fragment([m,linesFn,nestedFn],['nested']),nestings=[[given,' \t$& Indent '],[[],''],[[given[0]],'  '],[odd,'\n']].map(([kids,indent])=>{
    const opened=[],node={sentinel:'element'},value=real.nested((...a)=>{opened.push(a);return node;},indent,kids),[inside]=opened[0]??[];
    const middle=Array.from(inside?.[1]??[]);
    return value===node&&opened.length===1&&opened[0].length===1&&inside.length===3&&inside[0]==='\n'&&inside[2]==='\n'+indent&&
      middle.length===(kids.length?2*kids.length-1:0)&&middle.every((x,k)=>Object.is(x,k%2?'\n':kids[k/2]));
  });
  t.prove('nested opens its element once, around a newline, its children joined by newlines and a newline with the closing indent, and returns it',
    flagged(t,'nestedCall',branchFree(nestedFn)&&nestings.every(Boolean)));
  const PARAM='The function has one path and only passes its arguments on, so the executions with boxed strings, which notice any copy or change, stand for all arguments. ';
  source.account(t,linesFn,'lines','body',{notes:PARAM+'join is a recording stub here and is proved in this theory.'});
  source.account(t,nestedFn,'nested','body',{notes:PARAM+'The indent is joined to a newline as text. The caller builds the element; Article.tsx, which is not proved, passes one function for each element.'});
  t.facts={executed:runs.map(r=>r.out.length),others};
  return t;
}
export const articleJoins=source=>joinModel(source);

const alias=(tree,name)=>one(tree,n=>ts.isTypeAliasDeclaration(n)&&n.name.text===name,'type '+name).type;
const text=n=>n.getText().replace(/\s+/g,' ');
const word=s=>s.slice(1,-1);
function nodeTypes(source){
  const tree=source.tree(TYPES),inline=alias(tree,'Inline'),block=alias(tree,'Block');
  assert(ts.isUnionTypeNode(inline)&&ts.isUnionTypeNode(block));
  const fields=n=>n.members.map(m=>[m.name.getText()+(m.questionToken?'?':''),text(m.type)]);
  const literal=n=>ts.isParenthesizedTypeNode(n)?literal(n.type):ts.isIntersectionTypeNode(n)?n.types.flatMap(literal):ts.isTypeLiteralNode(n)?fields(n):[['&',text(n)]];
  const types={inline:inline.types.map(n=>n.elements.map(text)),block:block.types.map(literal),list:fields(alias(tree,'ListBlock')),item:fields(alias(tree,'Item')),
    image:fields(alias(tree,'ImageSource')),target:text(alias(tree,'Target'))};
  return {...types,inlineKinds:types.inline.map(k=>word(k[0])),blockKinds:types.block.map(b=>word(b[0][1]))};
}
const MAPPED='An array maps its elements in order, one result each (ECMA-262), and the mapped function reads its first parameter only. ';
const TREES='JSX semantics as documented for Solid 2.0.3: an attribute that is null or undefined is omitted, a child that is null, undefined or false draws nothing, a string child is text and never markup, and an array draws its elements in order. '+
  'prt-draw runs the compiled server and browser builds of this source and compares what they draw with the same description. ';
const MAP=(args,g,n,of)=>args.length===1?rows(of,args[0]):OTHER;

function inlineModel(source){
  const tree=source.tree(PARTS),m=fn(tree,'inline'),{cb,sole}=callbackOf(m);
  const t=new Theory('prt-inline','Inline nodes: the element, the children and the link attributes of every kind of node');
  const types=nodeTypes(source);
  assert.deepEqual(types.inline,[["'text'",'string'],["'code'",'string'],["'strong'",'Inline[]'],["'em'",'Inline[]'],["'link'",'Target','Inline[]']],'Changed inline nodes');
  assert.equal(types.target,'[href: string, external: boolean] | null');
  const ctx=translation(t),kinds=types.inlineKinds;
  const KIND=t.int('nodeKind'),is=k=>eq(KIND,ctx.lits.code(k));
  t.assume(or(...kinds.map(is)));
  const STRING=str(t.int('nodeString'),{truthy:t.bool('nodeStringFilled')}),[NODES,LABEL,TARGET]=['innerNodes','labelNodes','linkTarget'].map(k=>Id(t.int(k)));
  t.assume(ne(NODES.code,'0'),ne(LABEL.code,'0'));
  const HREF=str(t.int('targetAddress'),{truthy:t.bool('targetAddressFilled')}),EXTERNAL=t.bool('targetExternal');
  const p=cb.parameters[0].name.getText();
  const env={[p+'[0]']:str(KIND),[p+'[1]']:choice(or(is('text'),is('code')),STRING,choice(is('link'),TARGET,NODES)),[p+'[2]']:choice(is('link'),LABEL,NONE),
    [p+'[1][0]']:HREF,[p+'[1][1]']:{sort:'Bool',code:EXTERNAL}};
  ctx.calls={...calls(['inline']),'.map':MAP};
  pinImports(source,tree,'Imports of the article parts',D.partsImports);
  source.review('One inline node',[cb],D.inlineNode,[cb.body]);source.review('Inline nodes',[m],D.inline,[m.body]);
  const drawn=nodes=>called('inline',nodes),{list,value:v}=translate(cb,env,ctx);
  list.forEach((r,i)=>t.path('Return '+(i+1)+' of the inline switch is reached',r.when));
  t.prove('A node of each kind reaches exactly one return',once(list));
  t.prove('A text node is drawn as its own string alone',implies(is('text'),equalTo(v,STRING)));
  t.prove('A code node is drawn as one code element with no attributes around its own string',implies(is('code'),equalTo(v,el('code',{},[STRING]))));
  t.prove('A strong node is drawn as one strong element, and an emphasis node as one em element, with no attributes around the drawing of its own nodes',
    and(implies(is('strong'),equalTo(v,el('strong',{},[drawn(NODES)]))),implies(is('em'),equalTo(v,el('em',{},[drawn(NODES)])))));
  const linked=and(is('link'),ne(TARGET.code,'0')),onlyLabel=and(is('link'),eq(TARGET.code,'0'));
  t.prove('A link without a target is drawn as its label alone',implies(onlyLabel,equalTo(v,drawn(LABEL))));
  t.prove('A link with a target is drawn as one anchor to its address around its label, which opens a new tab with noopener exactly when the target is external and has no other attribute',
    implies(linked,equalTo(v,el('a',{href:HREF,target:choice(EXTERNAL,lit(ctx,'_blank'),NONE),rel:choice(EXTERNAL,lit(ctx,'noopener'),NONE)},[drawn(LABEL)]))));
  const LIST=Id(t.int('nodeList')),whole=translate(m,{[m.parameters[0].name.getText()]:LIST},ctx);
  t.prove('inline draws every node of its list once, in order',and(bool(sole),once(whole.list),equalTo(whole.value,rows(LIST,fnValue(cb)))));
  const NOTE='The parameter has the Inline type of types.ts, whose members are pinned. '+TREES;
  source.account(t,cb,'inline node','body',{notes:NOTE+'The body is translated in full, with the switch as strict comparisons in order and the kind as an identity code. '+
    'A nested drawing is a call of inline with a list that is a part of the node. A node tree is finite, so by induction on its depth the claims describe the whole drawing.'});
  source.account(t,m,'inline','body',{notes:NOTE+MAPPED});
  t.facts={kinds,returns:list.length,others:ctx.others};
  return t;
}
export const articleInline=source=>inlineModel(source);

function blockModel(source){
  const tree=source.tree(PARTS),types=nodeTypes(source);
  const t=new Theory('prt-blocks','Article blocks: paragraphs, headings, code, figures, quotations and lists for every block');
  assert.deepEqual(types.block,[[['kind',"'p'"],['nodes','Inline[]']],[['kind',"'h'"],['level','number'],['id','string'],['nodes','Inline[]']],
    [['kind',"'pre'"],['lang','string'],['code','string']],[['kind',"'figure'"],['alt','string'],['caption','Inline[] | null'],['&','ImageSource']],
    [['kind',"'quote'"],['paras','Inline[][]']],[['kind',"'list'"],['&','ListBlock']]],'Changed blocks');
  assert.deepEqual([types.list,types.item,types.image],[[['tag',"'ul' | 'ol'"],['start','number'],['items','Item[]']],[['nodes','Inline[]'],['lists','ListBlock[]']],
    [['src','string'],['width','number'],['height','number'],['srcset?','string'],['sizes?','string']]],'Changed lists or images');
  const ctx=translation(t),listFn=fn(tree,'list'),blockFn=fn(tree,'block'),blocksFn=fn(tree,'blocks');
  const {cb:itemCb,sole:oneItem}=callbackOf(listFn),{cb:paraCb,sole:onePara}=callbackOf(blockFn);
  const given=k=>{const v=Id(t.int(k));t.assume(ne(v.code,'0'));return v;};
  const maybeEmpty=k=>str(t.int(k),{truthy:t.bool(k+'Filled')});
  const optional=k=>{const has=t.bool(k+'Given');return str(t.int(k),{present:has,truthy:has});};
  ctx.calls={...calls(['inline','lines','list']),'.map':MAP};
  const drawn=nodes=>called('inline',nodes),lined=parts=>called('lines',parts),NL=lit(ctx,'\n');
  const review=(label,f,digest)=>source.review(label,[f],digest,[f.body]),param=f=>f.parameters[0].name.getText();
  review('One list item',itemCb,D.item);review('One list',listFn,D.list);
  const it=param(itemCb),ITEM_NODES=given('itemNodes'),NESTED=given('nestedLists');
  const item=translate(itemCb,{[it+'.nodes']:ITEM_NODES,[it+'.lists']:NESTED,list:fnValue(listFn)},ctx);
  t.prove('A list item is drawn as one li element around the drawing of its nodes followed by its nested lists in order',
    and(once(item.list),equalTo(item.value,el('li',{},[drawn(ITEM_NODES),rows(NESTED,fnValue(listFn))]))));
  const l=param(listFn),TAG=t.int('listTag'),START=t.int('listStart'),ITEMS=given('listItems');
  const UL=eq(TAG,ctx.lits.code('ul')),OL=eq(TAG,ctx.lits.code('ol'));
  t.assume(or(UL,OL));
  const lists=translate(listFn,{[l+'.tag']:str(TAG),[l+'.start']:int(START),[l+'.items']:ITEMS},ctx);
  const inside=[NL,lined(rows(ITEMS,fnValue(itemCb))),NL];
  t.prove('A list is drawn as a ul element for the tag ul and as an ol element for ol, around a newline, one item for each of its items in order, joined by newlines, and a newline, and only an ol states its start, exactly when that is not 1',
    and(bool(oneItem),once(lists.list),implies(UL,equalTo(lists.value,el('ul',{},inside))),
      implies(OL,equalTo(lists.value,el('ol',{start:choice(eq(START,'1'),NONE,int(START))},inside)))));
  review('One paragraph of a quotation',paraCb,D.quote);review('One block',blockFn,D.block);review('Blocks',blocksFn,D.blocks);
  const PARA=given('paragraphNodes'),para=translate(paraCb,{[param(paraCb)]:PARA},ctx);
  t.prove('A paragraph of a quotation is drawn as one p element around the drawing of its nodes',and(once(para.list),equalTo(para.value,el('p',{},[drawn(PARA)]))));
  const kinds=types.blockKinds,KIND=t.int('blockKind'),is=k=>eq(KIND,ctx.lits.code(k));
  t.assume(or(...kinds.map(is)));
  const b=param(blockFn);
  const V={nodes:given('blockNodes'),level:int(t.int('headingLevel')),id:maybeEmpty('headingId'),lang:maybeEmpty('codeLanguage'),code:maybeEmpty('codeText'),
    alt:maybeEmpty('imageAlt'),caption:Id(t.int('captionNodes')),src:maybeEmpty('imageSource'),width:int(t.int('imageWidth')),height:int(t.int('imageHeight')),
    srcset:optional('imageCandidates'),sizes:optional('imageSizes'),paras:given('quoteParagraphs')},SELF=given('theBlock');
  const {list,value:v}=translate(blockFn,{[b]:SELF,[b+'.kind']:str(KIND),...Object.fromEntries(Object.entries(V).map(([k,v])=>[b+'.'+k,v]))},ctx);
  list.forEach((r,i)=>t.path('Return '+(i+1)+' of the block switch is reached',r.when));
  t.prove('A block of each kind reaches exactly one return',once(list));
  t.prove('A paragraph is drawn as one p element with no attributes around the drawing of its nodes',implies(is('p'),equalTo(v,el('p',{},[drawn(V.nodes)]))));
  const heading=k=>el(k,{id:V.id},[drawn(V.nodes)]),two=eq(V.level.code,'2');
  t.prove('A heading is drawn as an h2 element exactly at level 2 and as an h3 element at every other level, with its own id around the drawing of its nodes',
    and(implies(and(is('h'),two),equalTo(v,heading('h2'))),implies(and(is('h'),not(two)),equalTo(v,heading('h3')))));
  t.prove('A code block is drawn as one pre element that names its language and takes keyboard focus, around one code element with its own text',
    implies(is('pre'),equalTo(v,el('pre',{'data-lang':V.lang,tabindex:lit(ctx,'0')},[el('code',{},[V.code])]))));
  const image=el('img',{...Object.fromEntries(['sizes','srcset','src','width','height','alt'].map(k=>[k,V[k]])),loading:lit(ctx,'lazy'),decoding:lit(ctx,'async')});
  t.prove('A figure is drawn as one image with the address, candidates, sizes, width, height and alternative text of the block, loaded lazily and decoded asynchronously, followed by a caption exactly when the block has one',
    implies(is('figure'),equalTo(v,el('figure',{},[image,choice(ne(V.caption.code,'0'),el('figcaption',{},[drawn(V.caption)]),NONE)]))));
  t.prove('A quotation is drawn as one blockquote around its paragraphs in order, joined by newlines',
    and(bool(onePara),implies(is('quote'),equalTo(v,el('blockquote',{},[lined(rows(V.paras,fnValue(paraCb)))])))));
  t.prove('A list block is drawn as its list',implies(is('list'),equalTo(v,called('list',SELF))));
  const LIST=given('blockList'),whole=translate(blocksFn,{[param(blocksFn)]:LIST,block:fnValue(blockFn)},ctx);
  t.prove('blocks draws every block of its list once, in order, joined by newlines',and(once(whole.list),equalTo(whole.value,lined(rows(LIST,fnValue(blockFn))))));
  const NOTE='The parameter has its type of types.ts, whose fields are pinned. The body is translated in full. '+TREES;
  source.account(t,itemCb,'list item','body',{notes:NOTE+MAPPED+'The nested lists are drawn by list. Lists are finite, so by induction on their nesting the claims describe the whole drawing.'});
  source.account(t,listFn,'list','body',{notes:NOTE+MAPPED+'lines is proved in prt-join.'});
  source.account(t,paraCb,'quote paragraph','body',{notes:NOTE});
  source.account(t,blockFn,'block','body',{notes:NOTE+MAPPED+'inline is proved in prt-inline, lines in prt-join and list here. An empty caption list would draw an empty caption; the parser gives null instead. Levels, starts and image sizes are modelled as whole numbers, which the parser gives. prt-articles shows that the parser gives the levels 2 and 3 only.'});
  source.account(t,blocksFn,'blocks','body',{notes:NOTE+MAPPED+'lines is proved in prt-join.'});
  t.facts={kinds,returns:list.length,others:ctx.others};
  return t;
}
export const articleBlocks=source=>blockModel(source);

const element=(tag,attrs,...kids)=>{
  const out=[];
  for(const k of kids.flat(Infinity)){
    if(typeof k!=='string')out.push(k);
    else if(k!==''){if(typeof out.at(-1)==='string')out[out.length-1]+=k;else out.push(k);}
  }
  if(tag===null)return out;
  return {tag,attrs:Object.fromEntries(Object.entries(attrs).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]).sort(([a],[b])=>a<b?-1:a>b?1:0)),kids:out};
};
function reader(seen=new Map()){
  const note=k=>seen.set(k,(seen.get(k)??0)+1);
  const apart=(list,f)=>list.flatMap((x,i)=>i?['\n',f(x)]:[f(x)]);
  const words=nodes=>nodes.map(([kind,a,b])=>{
    note('inline '+kind);
    if(kind==='text')return a;
    if(kind==='code')return element('code',{},a);
    if(kind!=='link')return element({strong:'strong',em:'em'}[kind],{},words(a));
    note('link '+(a?a[1]?'to another site':'inside the site':'without a target'));
    return a?element('a',{href:a[0],...(a[1]?{target:'_blank',rel:'noopener'}:{})},words(b)):words(b);
  });
  const list=l=>{
    const from=l.tag==='ol'&&l.start!==1?l.start:undefined;
    note('list '+l.tag+(l.tag==='ul'?'':from===undefined?' from 1':' from another number'));
    return element(l.tag,{start:from},'\n',apart(l.items,it=>{if(it.lists.length)note('nested list');return element('li',{},words(it.nodes),it.lists.map(list));}),'\n');
  };
  const block=b=>{
    note('block '+b.kind);
    switch(b.kind){
      case 'p':return element('p',{},words(b.nodes));
      case 'h':note('heading '+(b.level===2?'of level 2':'of another level'));return element(b.level===2?'h2':'h3',{id:b.id},words(b.nodes));
      case 'pre':return element('pre',{'data-lang':b.lang,tabindex:0},element('code',{},b.code));
      case 'figure':
        note(b.caption?'figure with a caption':'figure without a caption');note(b.srcset===undefined?'image without candidates':'image with candidates');
        return element('figure',{},element('img',{src:b.src,srcset:b.srcset,sizes:b.sizes,width:b.width,height:b.height,alt:b.alt,loading:'lazy',decoding:'async'}),
          b.caption?element('figcaption',{},words(b.caption)):[]);
      case 'quote':return element('blockquote',{},apart(b.paras,p=>element('p',{},words(p))));
      default:return list(b);
    }
  };
  return {inline:nodes=>element(null,{},words(nodes)),block:b=>[block(b)],blocks:list=>element(null,{},apart(list,block)),seen};
}
const VARIANTS=['link to another site','link inside the site','link without a target','list ul','list ol from 1','list ol from another number','nested list',
  'heading of level 2','heading of another level','figure with a caption','figure without a caption','image with candidates','image without candidates'];
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}return x;};
const HOSTILE=(()=>{
  const odd=[' <b>&amp; "x" \'y\' $& ','</code></pre>\n<script>alert(1)</script>','<!--$--><!--/-->','\n  first line  \n','\u00a0\u00dcn\u00efcode \u6f22\u5b57 '],words=(...k)=>k.map(i=>['text',odd[i]]);
  const inline=[...words(0),['code',odd[1]],['text',''],['strong',[['text','A '],['em',[['link',['https://e.org/?a=1&amp;b="2"&c=<d>',true],[['code',odd[0]],['strong',words(2)]]]]],...words(4)]],
    ['em',[]],['link',null,[['text',' no target '],['code',' x ']]],['link',['/a b/#"part"',false],[['em',words(4)]]],['link',['mailto:a@b.c',false],[]],['link',['',true],words(0)],...words(1,3,2)];
  const item=(nodes,...lists)=>({nodes,lists}),list=(tag,start,...items)=>({tag,start,items});
  const blocks=[{kind:'p',nodes:inline},{kind:'p',nodes:[]},...[1,2,3,4].map(level=>({kind:'h',level,id:' Id "'+level+'" <&amp;> ',nodes:level%2?inline:words(4)})),
    {kind:'pre',lang:'Bash <&amp;> "sh"',code:odd[3]+odd[1]},{kind:'pre',lang:'text',code:''},
    {kind:'figure',alt:' A "b" <c> &amp; ',caption:inline,src:'/a b.webp?x=1&y="2"',width:10,height:20},
    {kind:'figure',alt:'',caption:null,src:'/y.webp',width:1200,height:1600,srcset:'/s.webp?a=1&b 480w, /y.webp 1200w',sizes:'(max-width: 545px) 89vw, calc(100vw - 60px)'},
    {kind:'quote',paras:[inline,words(0),words(4)]},{kind:'quote',paras:[words(3)]},
    {kind:'list',...list('ul',1,item(inline,list('ol',1,item(words(1)),item([],list('ul',1,item(words(2))))),list('ul',1,item(words(0)))),item(words(4)))},
    {kind:'list',...list('ol',1,item(words(0)),item(words(4)))},{kind:'list',...list('ol',0,item(words(0),list('ol',3,item(words(3)))))},{kind:'list',...list('ol',7)},{kind:'list',...list('ul',5,item(words(3)))}];
  return freeze({inline,blocks});
})();
const MARKS=/<!--(?:\$|\/|!\$)-->/g;
const inner=(html,open)=>html.slice(html.indexOf(open)+open.length,html.indexOf('\n  </div>',html.indexOf(open)));

function drawModel(source){
  const t=new Theory('prt-draw','Article drawings: the server build and the browser build against an independent reading of the nodes');
  const errors=[],server=serverView(source),browser=domView(source),want=reader(),types=nodeTypes(source);
  const S=shielded(errors,()=>server.load(PARTS)),B=shielded(errors,()=>browser.load(PARTS));
  const builds={server:make=>htmlTrees(server.render(()=>make(S))),browser:make=>browser.draw(()=>make(B))};
  const jobs=[[P=>P.blocks(HOSTILE.blocks),want.blocks(HOSTILE.blocks)],[P=>P.inline(HOSTILE.inline),want.inline(HOSTILE.inline)],[P=>P.blocks([]),[]],[P=>P.inline([]),[]],
    ...HOSTILE.blocks.map(b=>[P=>P.block(b),want.block(b)])];
  const drawn=build=>jobs.every(([make,tree])=>[0,1].every(()=>key(shielded(errors,()=>build(make)))===key(tree)));
  const same={server:drawn(builds.server),browser:drawn(builds.browser)};
  const quiet=flagged(t,'noDrawingError',errors.length===0);
  t.prove('The server build draws every hostile, empty, nested and unusual node as an independent reading of the node types says, twice alike and without a change to the nodes',
    and(quiet,flagged(t,'serverDrawings',same.server)));
  t.prove('The browser build draws the same trees from the same nodes',and(quiet,flagged(t,'browserDrawings',same.browser)));
  const missing=[...types.inlineKinds.map(k=>'inline '+k),...types.blockKinds.map(k=>'block '+k),...VARIANTS].filter(k=>!want.seen.get(k));
  t.prove('These drawings hold every kind of node of types.ts, links with and without a target, both kinds of list and heading, and images with and without candidates and captions',
    flagged(t,'everyKindDrawn',missing.length===0));
  const sampleTree=parse(SAMPLE,source.read(SAMPLE)),variable=name=>one(sampleTree,n=>ts.isVariableStatement(n)&&n.declarationList.declarations[0].name.getText()===name,name);
  const sample=fragment([variable('SAMPLE'),variable('SAMPLE_HTML')],['SAMPLE','SAMPLE_HTML']),body=sample.SAMPLE[0].body,expected=inner(sample.SAMPLE_HTML[0],'<div class="post-body">\n');
  const page=shielded(errors,()=>server.render(()=>S.blocks(body)).replace(MARKS,'')),screen=shielded(errors,()=>browser.draw(()=>B.blocks(body)));
  t.prove('The body of the sample post in the tests of the site is drawn as the markup that those tests expect, on the server character for character',
    and(flagged(t,'sampleOnServer',expected.length>0&&page===expected),flagged(t,'sampleInBrowser',key(screen)===key(htmlTrees(expected)))));
  const orders=shielded(errors,()=>browser.draw(()=>B.blocks(HOSTILE.blocks),nodes=>allNodes(nodes).filter(n=>n.localName==='img').map(n=>[...n.attributes.keys()])))??[];
  t.prove('In the browser an image is lazy and has its sizes and candidates before it gets its address',
    flagged(t,'addressLast',orders.length>0&&orders.every(k=>k.includes('src')&&['loading','decoding','sizes','srcset'].filter(a=>k.includes(a)).every(a=>k.indexOf(a)<k.indexOf('src'))&&k.includes('loading'))));
  t.facts={jobs:jobs.length,kinds:Object.fromEntries([...want.seen].sort(([a],[b])=>a<b?-1:1)),errors};
  return t;
}
export const articleDrawings=source=>drawModel(source);

function siteCases(source,run,note){
  const tree=parse(MARKDOWN_TESTS,source.read(MARKDOWN_TESTS)),H=run.load(ARTICLE),M=run.load(MARKDOWN);
  const body=name=>one(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='test'&&ts.isStringLiteral(n.arguments[0])&&n.arguments[0].text===name,'test '+name).arguments[1].body.statements;
  const absent=new Set(['page','tree','body','ul','ol','out','readFileSync','htmlEscape','jsonLdText','ld','Tree']);
  const texts=['test_nested_lists','test_escaping','test_link_policy'].map(name=>'{'+body(name).filter(s=>!all(s,ts.isIdentifier).some(n=>absent.has(n.text))).map(s=>s.getText()).join('\n')+'}');
  const {cases}=fragment([parse('cases.ts','function cases(expect,same,renderInline,markdownHtml,Doc,CARD){'+texts.join('\n')+'}').statements[0]],['cases']);
  const alike=(a,b)=>key(htmlTrees(a))===key(htmlTrees(b)),constant=name=>local(tree,name).initializer.text;
  const expect=got=>({toBe:w=>note(Object.is(got,w)),toContain:w=>note(String(got).includes(w)),not:{toMatch:r=>note(!r.test(got))}});
  cases(expect,(a,b)=>note(alike(a,b)),H.renderInline,H.markdownHtml,M.Doc,constant('CARD'));
  const {imageAttrs}=fragment([fn(tree,'imageAttrs')],['imageAttrs'],{mediaNames:run.load('src/pages/site/images.ts').mediaNames,join:posix.join,DATA:run.load(PATHS).DATA});
  const main=constant('EXPECTED_MAIN').replace('RACK',imageAttrs(constant('RACK'))).replace('CARDWEBP',imageAttrs(constant('CARD')));
  const file=source.read('tools/testdata/posts/every-construct.md'),md=file.slice(file.indexOf('\n---\n')+5),expected=inner(main,'<div class="post-body">\n');
  note(expected.length>0&&alike(H.markdownHtml(md)[0],expected));
  return {nodes:M.renderMarkdown(md)[0],expected};
}
function separators(source){
  const found=[];
  for(const [path,,tree] of programFiles(source)){
    const names=path===PARTS?['join']:tree.statements.filter(n=>ts.isImportDeclaration(n)&&n.moduleSpecifier.text.startsWith('.')&&
      [PARTS,ARTICLE].includes(posix.join(posix.dirname(path),n.moduleSpecifier.text))).flatMap(n=>[...(n.importClause?.namedBindings?.elements??[])])
      .filter(s=>(s.propertyName??s.name).text==='join').map(s=>s.name.text);
    for(const c of all(tree,n=>ts.isCallExpression(n)&&names.includes(n.expression.getText())))found.push(ts.isStringLiteral(c.arguments[0])?c.arguments[0].text:null);
  }
  return found;
}
function bodiesModel(source,run=renderModule(source)){
  const t=new Theory('prt-articles','Shipped articles: every post and project body and the cases of the site tests in both builds');
  const errors=[],M=run.load(MARKDOWN),H=run.load(ARTICLE),browser=domView(source),B=shielded(errors,()=>browser.load(PARTS)),want=reader();
  const page=make=>key(shielded(errors,()=>htmlTrees(H.html(()=>make(H))))),screen=make=>key(shielded(errors,()=>browser.draw(()=>make(B))));
  const bodies=['posts','projects'].flatMap(k=>fixture.payload[k].map(item=>item.body)).map(md=>{
    const [nodes]=M.renderMarkdown(md),tree=key(want.blocks(nodes));
    return {length:nodes.length,server:key(shielded(errors,()=>htmlTrees(H.markdownHtml(md)[0])))===tree,browser:screen(P=>P.blocks(nodes))===tree};
  });
  t.prove('The page of every shipped post and project draws the trees of its parsed body and nothing else, and the reader in the browser draws the same',
    and(flagged(t,'pageBodies',bodies.length>0&&bodies.every(b=>b.length>0&&b.server)),flagged(t,'readerBodies',bodies.every(b=>b.browser))));
  const hostile=[P=>P.blocks(HOSTILE.blocks),key(want.blocks(HOSTILE.blocks))];
  t.prove('The page renderer keeps every character of hostile text, also text that looks like the comment marks that it removes',flagged(t,'hostilePage',page(hostile[0])===hostile[1]));
  const checks=[],fixturePost=shielded(errors,()=>siteCases(source,run,ok=>checks.push(ok)));
  t.prove('The site tests of nested lists, escaping and the link policy hold, and the fixture post with every construct is drawn as they expect on the page and in the browser',
    and(flagged(t,'siteCases',checks.length>0&&checks.every(Boolean)),
      flagged(t,'fixtureInBrowser',!!fixturePost&&screen(P=>P.blocks(fixturePost.nodes))===key(htmlTrees(fixturePost.expected)))));
  const levels=[1,2,3,4,5,6].map(n=>{try{const [[b]]=M.renderMarkdown('#'.repeat(n)+' Title');return b.kind==='h'?b.level:0;}catch{return 0;}});
  const tagOf=level=>{const tree=JSON.parse(page(P=>[P.block({kind:'h',level,id:'x',nodes:[['text','T']]})])??'[]');return tree[0]?.tag;};
  t.prove('The parser gives headings of level 2 and 3 only, one for each number of marks, and each is drawn with the tag of its level',
    and(...levels.map((l,i)=>eq(String(l),[2,3].includes(i+1)?String(i+1):'0')),flagged(t,'headingTags',levels.filter(Boolean).every(l=>tagOf(l)==='h'+l)),flagged(t,'noArticleError',errors.length===0)));
  const found=separators(source),bar=P=>P.join(P.inline([['code','|']])[0],['a','b','c']),count=text=>(text??'').split('"tag":"code"').length-1;
  t.prove('Every call of join in the program passes a string as its separator',flagged(t,'textSeparators',found.length>0&&found.every(s=>typeof s==='string'&&s.length>0)));
  const [ON_PAGE,IN_BROWSER]=[t.int('barsOnPage',String(count(page(bar)))),t.int('barsInBrowser',String(count(screen(bar))))];
  t.goal('An element as separator would stand between all neighbours of a page and only once in the browser',and(eq(ON_PAGE,'2'),eq(IN_BROWSER,'1')),'sat','boundary');
  t.facts={bodies:bodies.length,kinds:Object.fromEntries([...want.seen].sort(([a],[b])=>a<b?-1:1)),siteCases:checks.length,levels,separators:found,errors};
  return t;
}
export const articleBodies=source=>bodiesModel(source);

const SITE='/site',PICTURES='public/arrival/',preview=name=>PICTURES+name+'-preview.webp';
function pictureView(source,missing=[]){
  const shipped=arrivals(source),reads=[],own=p=>String(p).startsWith(SITE+'/')?String(p).slice(SITE.length+1):'';
  const has=p=>shipped.has(own(p))&&!missing.includes(own(p));
  const view=serverView(source,{modules:{[PATHS]:{ROOT:SITE},'node:path':posix,'node:fs':{existsSync:has,readFileSync:(p,...rest)=>{
    reads.push(own(p));
    if(!has(p)||rest.length)throw new Error('No such read '+p);
    return source.asset(own(p));
  }}},globals:{Buffer}});
  const A=view.load(APPROACH);
  return {A,reads,shipped,draw:make=>htmlTrees(view.render(make)),load:view.load};
}
const dataUrl=(source,name)=>'data:image/webp;base64,'+source.asset(preview(name)).toString('base64');
const kidsOf=(node,tag)=>(node?.kids??[]).filter(k=>k.tag===tag);
const attrsOf=node=>node?.attrs??{};
const within=trees=>trees.flatMap(n=>typeof n==='string'||!n?[]:[n,...within(n.kids)]);
function offered(shipped,srcset){
  const list=candidates(srcset??'').map(({url,descriptors})=>{
    const [path,query]=url.split('?'),m=/^\/arrival\/([a-z-]+)-(\d+)\.(avif|webp)$/.exec(path);
    return {file:'public'+path,view:m?.[1],width:Number(m?.[2]),format:m?.[3],query:query===undefined?'':'?'+query,
      ok:!!m&&shipped.has('public'+path)&&descriptors.length===1&&descriptors[0]===m[2]+'w'};
  });
  const widths=list.map(c=>c.width),same=k=>new Set(list.map(c=>c[k])).size===1;
  return {ok:list.length>0&&list.every(c=>c.ok)&&same('view')&&same('format')&&same('query'),widths,view:list[0]?.view,format:list[0]?.format,query:list[0]?.query};
}
const widthsOf=(shipped,view,format)=>[...shipped].flatMap(f=>{const m=/^public\/arrival\/([a-z-]+)-(\d+)\.(avif|webp)$/.exec(f);return m&&m[1]===view&&m[3]===format?[Number(m[2])]:[];}).sort((a,b)=>a-b);

const FILES='Shipped files are the names in public/arrival at the pinned revision (git ls-tree). Only the previews are read; the content of the other pictures is not checked. ';
function addressModel(source){
  const tree=source.tree(APPROACH),t=new Theory('prt-srcset','Picture addresses: the candidate lists and the embedded previews for every name and width'),ctx=translation(t);
  pinImports(source,tree,'Imports of the orbital arrival',D.approachImports);
  const sourceFn=local(tree,'source').initializer,{cb,sole}=callbackOf(sourceFn),previewFn=fn(tree,'previewOf');
  source.review('Candidate list of a picture',[sourceFn],D.source,[sourceFn.body]);source.review('Embedded preview of a picture',[previewFn],D.previewOf,[previewFn.body]);
  const [NAME,FORMAT,VERSION]=['pictureName','pictureFormat','pictureVersion'].map(k=>str(t.int(k))),WIDTHS=Id(t.int('candidateWidths')),W=int(t.int('candidateWidth'));
  const other=k=>t.int(ctx.fresh(k)),pieces=v=>v.sort==='Template'?v.parts:v.sort==='Text'&&v.kind==='literal'?[v.value]:[v];
  const version=args=>args.length===1?str(ite(equalTo(args[0],NAME),VERSION.code,other('otherVersion'))):OTHER;
  ctx.calls={roomVersion:version,'.map':MAP,'.join':(args,g,n,of)=>args.length===1?called('join',of,args[0]):OTHER};
  const [id,format,widths]=sourceFn.parameters.map(p=>p.name.getText()),env={[id]:NAME,[format]:FORMAT,[widths]:WIDTHS};
  const candidate=translate(cb,{...env,[cb.parameters[0].name.getText()]:W},ctx);
  t.prove('A candidate names the file of the picture with the width and the format that are asked, with the version of that picture, and gives the same width as its descriptor',
    equalTo(candidate.value,tpl('/arrival/',NAME,'-',W,'.',FORMAT,VERSION,' ',W,'w')));
  const whole=translate(sourceFn,env,ctx);
  t.prove('A candidate list has one candidate for each width in order, separated by a comma and a space',and(bool(sole),equalTo(whole.value,called('join',rows(WIDTHS,fnValue(cb)),lit(ctx,', ')))));
  const ROOT=str(t.int('siteFolder')),EXISTS=t.bool('previewExists'),BYTES=t.int('previewBytes'),FILE=tpl(ROOT,'/public/arrival/',NAME,'-preview.webp'),reads=[];
  ctx.calls={
    join:args=>tpl(...args.flatMap((a,i)=>i?['/',...pieces(a)]:pieces(a))),
    existsSync:args=>({sort:'Bool',code:args.length===1?ite(equalTo(args[0],FILE),EXISTS,t.bool(ctx.fresh('otherExists'))):t.bool(ctx.fresh('otherExists'))}),
    readFileSync:(args,g)=>{const right=args.length===1?equalTo(args[0],FILE):'false';reads.push({when:g,right});return Id(ite(right,BYTES,other('otherBytes')));},
    '.toString':(args,g,n,of)=>args.length===1&&args[0].value==='base64'&&of.sort==='Id'?str(of.code):OTHER,
  };
  const embedded=translate(previewFn,{ROOT,[previewFn.parameters[0].name.getText()]:NAME},ctx);
  t.prove('A preview is the data address of the WebP file that ships for the name, in base64, exactly when that file exists, and undefined otherwise',
    and(once(embedded.list),equalTo(embedded.value,choice(EXISTS,tpl('data:image/webp;base64,',str(BYTES)),NONE))));
  t.prove('The preview file is read exactly when it exists',and(eq(or(...reads.map(r=>r.when),'false'),EXISTS),...reads.map(r=>implies(r.when,r.right))));
  const errors=[],view=pictureView(source),{roomVersion}=view.load('src/flight/pictures.ts'),{source:list}=fragment([one(tree,n=>ts.isVariableStatement(n)&&n.declarationList.declarations[0].name.getText()==='source','source')],['source'],{roomVersion});
  const names=[...new Set([...view.shipped].flatMap(f=>/^public\/arrival\/([a-z-]+)-\d+\.(?:avif|webp)$/.exec(f)?.[1]??[]))].sort();
  const lists=names.flatMap(n=>['avif','webp'].map(f=>{const want=widthsOf(view.shipped,n,f),got=offered(view.shipped,list(n,f,want));return got.ok&&got.view===n&&got.format===f&&got.query===roomVersion(n)&&key(got.widths)===key(want);}));
  t.prove('Read by the srcset rules of HTML, the list for the shipped widths of any shipped picture names exactly those files, each with its own width and the version of the picture',flagged(t,'shippedLists',lists.length>0&&lists.every(Boolean)));
  const previews=[...view.shipped].flatMap(f=>/^public\/arrival\/([a-z-]+)-preview\.webp$/.exec(f)?.[1]??[]).sort(),without=names.filter(n=>!previews.includes(n));
  const bytes=n=>{view.reads.length=0;const got=shielded(errors,()=>view.A.previewOf(n));return got===dataUrl(source,n)&&source.asset(preview(n)).toString('latin1',8,12)==='WEBP'&&key(view.reads)===key([preview(n)]);};
  const none=n=>{view.reads.length=0;return shielded(errors,()=>view.A.previewOf(n))===undefined&&view.reads.length===0;};
  t.prove('Every shipped preview is embedded byte for byte as the WebP file that it is, and a picture without a preview gives undefined without a read',
    and(flagged(t,'previewsEmbedded',previews.length>0&&previews.every(bytes)),flagged(t,'previewAbsent',without.length>0&&without.every(none)),flagged(t,'noAddressError',errors.length===0)));
  const TEXT='String concatenation writes a whole number in decimal digits. roomVersion of pictures.ts, which is proved, depends on the name only. ';
  source.account(t,sourceFn,'source','body',{notes:TEXT+MAPPED+'The names, formats and widths are arbitrary values here. '+FILES});
  source.account(t,cb,'source candidate','body',{notes:TEXT+'The closure keeps the name and the format of its call.'});
  source.account(t,previewFn,'previewOf','body',{notes:'path.join of a normalized folder and names without slashes writes one slash between them. existsSync, readFileSync and base64 behave as Node documents them, and the file does not change between the test and the read. '+
    'ROOT is the folder of the site (paths.ts, not read here, because the compared revisions differ in it). '+FILES});
  t.facts={pictures:names.length,previews:previews.length,others:ctx.others,errors};
  return t;
}
export const pictureAddresses=source=>addressModel(source);

const homeRules=source=>rules(source.read(HOME_CSS));
const behindRules=css=>css.filter(r=>r.selector==='.arrival-art .orbit-picture').map(r=>({media:r.media,name:/var\((--[a-z]+)/.exec(r.decls['background-image']??r.decls.background??'')?.[1]}));
function startScript(source){
  const code=/<script>\n([\s\S]*?)<\/script>/.exec(source.read('index.html'))[1],tree=parse('start.ts',code);
  const turn=one(tree,n=>ts.isForOfStatement(n)&&n.getText().includes('data-cover'),'preload statement'),guard=ts.findAncestor(turn,ts.isIfStatement);
  const names=one(tree,n=>ts.isExpressionStatement(n)&&ts.isBinaryExpression(n.expression)&&n.expression.left.getText()==='html.className'&&ts.isConditionalExpression(n.expression.right),'mode of the page');
  assert(names.parent===guard.parent&&names.end<guard.getStart(),'The start script names the mode before it turns the preloads on');
  return fragment([parse('start.ts','function start(html,document,plain,exterior){'+names.getText()+'if('+guard.expression.getText()+'){'+turn.getText()+'}}').statements[0]],['start']).start;
}
function coverData(source){
  const errors=[],view=pictureView(source),draw=(v,f)=>shielded(errors,()=>v.draw(()=>v.A[f]()))??[];
  const pictures=draw(view,'approach'),links=draw(view,'approachPreload');
  const without=[['portal'],['zenith'],['portal','zenith']].map(names=>draw(pictureView(source,names.map(preview)),'approach')[0]);
  const start=startScript(source),turnOn=(given,plain,exterior)=>{
    const items=given.map(l=>({media:l.attrs?.media,dataset:{cover:l.attrs?.['data-cover']}})),html={className:'',classList:{contains:c=>html.className.split(' ').includes(c)}};
    shielded(errors,()=>start(html,{querySelectorAll:s=>s==='link[data-cover]'?items.filter(i=>i.dataset.cover!==undefined):items},plain,exterior));
    return items.map(i=>i.media);
  },after=(plain,exterior)=>turnOn(links,plain,exterior);
  const texts=[' (width > 1px) & "x" ','not all',undefined,'all'],given=texts.map(c=>({attrs:{media:'not all','data-cover':c}}));
  const anyLinks=[0,1,2,3,4].every(n=>[[true,false],[false,true],[true,true],[false,false]].every(([p,e])=>
    key(turnOn(given.slice(0,n),p,e))===key(texts.slice(0,n).map(c=>(p||e)&&c!==undefined?c:'not all'))));
  const picture=pictures.length===1?pictures[0]:undefined,kids=picture?.kids??[],image=kids.at(-1);
  return {errors,view,picture,links,without,sources:kids.slice(0,-1),image,reading:after(true,false),others:[after(false,true),after(true,true)],station:after(false,false),anyLinks,css:homeRules(source)};
}
const SERVER='The compiled server build runs with the real picture versions and the names of the shipped files, and parse5 reads its HTML. ';
function coverModel(source,data=coverData(source)){
  const tree=source.tree(APPROACH),t=new Theory('prt-cover','Cover picture: the first frame, the offers for each screen, the image and the two preloads'),ctx=translation(t);
  const {view,picture,links,sources,image,css}=data,preload=fn(tree,'approachPreload'),frame=fn(tree,'firstFrame'),main=fn(tree,'approach');
  source.review('First frame of the cover',[frame],D.firstFrame,[frame.body]);
  const [WIDE,TALL]=['wide','tall'].map(k=>{const has=t.bool(k+'PreviewExists');return str(t.int(k+'Preview'),{present:has,truthy:has});});
  ctx.calls={previewOf:args=>args.length===1?({portal:WIDE,zenith:TALL}[args[0].value]??OTHER):OTHER};
  const style=translate(frame,{},ctx);
  t.prove('The first frame gives the wide and the tall preview as the two properties --portal and --zenith exactly when both previews exist, and no style otherwise',
    and(once(style.list),equalTo(style.value,choice(and(WIDE.present,TALL.present),tpl('--portal:url(',WIDE,');--zenith:url(',TALL,')'),NONE))));
  const behind=behindRules(css),narrow=behind.find(r=>r.media.length===1)?.media[0],base=behind.find(r=>r.media.length===0),props=declarations(attrsOf(picture).style??'');
  const embedded=n=>'url('+dataUrl(source,n)+')';
  t.prove('The cover picture defines exactly the properties that the home style sheet draws behind it, with the bytes of the shipped wide preview for the base rule and of the tall one for narrow screens, and has no style when a preview is missing',
    and(flagged(t,'behindRules',behind.length===2&&!!narrow&&!!base?.name),flagged(t,'framePreviews',key(props)===key({[base?.name]:embedded('portal'),[behind.find(r=>r.media.length===1)?.name]:embedded('zenith')})),
      flagged(t,'frameMissing',data.without.every(p=>p?.tag==='picture'&&!('style' in p.attrs)&&p.kids.length===4))));
  const offer=n=>offered(view.shipped,attrsOf(n).srcset),names=n=>Object.keys(attrsOf(n)).sort().join(' ');
  const wanted=[[narrow,'zenith','avif'],[narrow,'zenith','webp'],[undefined,'portal','avif']];
  t.prove('The picture offers the tall view to narrow screens, in AVIF before WebP, then the wide view in AVIF, and its last child is an image with the wide view in WebP',
    and(flagged(t,'pictureClass',picture?.tag==='picture'&&attrsOf(picture).class==='orbit-picture'&&names(picture)==='class style'),
      flagged(t,'sourceOrder',sources.length===3&&sources.every((s,i)=>{const [media,v,f]=wanted[i],o=offer(s);
        return s.tag==='source'&&s.kids.length===0&&s.attrs.media===media&&s.attrs.type==='image/'+f&&o.view===v&&o.format===f&&names(s)===(media?'media sizes srcset type':'sizes srcset type');})),
      flagged(t,'lastImage',image?.tag==='img'&&offer(image).view==='portal'&&offer(image).format==='webp')));
  const imageFile=attrsOf(image).src;
  t.prove('Each offer lists every width that ships for its view and format once, in ascending order, so every candidate is a shipped file, and the image names one of its own candidates as its address',
    and(flagged(t,'offerWidths',[...sources,image].every(n=>{const o=offer(n);return o.ok&&key(o.widths)===key(widthsOf(view.shipped,o.view,o.format))&&o.query==='';})),
      flagged(t,'imageAddress',!!imageFile&&view.shipped.has('public'+imageFile)&&candidates(attrsOf(image).srcset??'').some(c=>c.url===imageFile))));
  const home=fn(source.tree(PAGES),'homePage'),shared=one(home,n=>ts.isArrayLiteralExpression(n)&&n.elements[0]?.getText()==='image','share image').elements,address=local(home,'image').initializer.right.text;
  const shows=rules(source.read(PAGE_CSS)).filter(r=>/(?:^|\s)#page$/.test(r.selector)&&r.decls.display),hidden=shows.some(r=>r.selector==='#page'&&!r.media.length&&r.decls.display==='none')&&
    shows.some(r=>r.decls.display!=='none')&&shows.every(r=>r.decls.display==='none'||r.selector==='html:not(.station) #page');
  t.prove('The image has the address, the size and the description that the home page gives as its share image, loads only once the page is shown, which the station mode hides, and then before other images, and the description is one sentence without white space around it',
    and(flagged(t,'imageShared',attrsOf(image).src===address&&attrsOf(image).width===shared[1].text&&attrsOf(image).height===shared[2].text&&attrsOf(image).alt===view.A[shared[3].getText()]&&/^\S(?:.*\S)?\.$/.test(attrsOf(image).alt??'')),
      flagged(t,'imageLoading',hidden&&attrsOf(image).loading==='lazy'&&attrsOf(image).fetchpriority==='high'&&names(image)==='alt fetchpriority height loading sizes src srcset width')));
  const covers=links.map(l=>attrsOf(l)['data-cover']);
  t.prove('There are two preloads, each a link for an AVIF image at high priority that no condition lets start until the start script of the page gives it its own condition, which happens exactly on the standard page and in the orbit view and not in the station',
    and(flagged(t,'preloadLinks',links.length===2&&links.every(l=>l.tag==='link'&&l.kids.length===0&&names(l)==='as data-cover fetchpriority imagesizes imagesrcset media rel type'&&
      l.attrs.rel==='preload'&&l.attrs.as==='image'&&l.attrs.type==='image/avif'&&l.attrs.fetchpriority==='high'&&l.attrs.media==='not all')),
      flagged(t,'preloadStart',covers.every(Boolean)&&[data.reading,...data.others].every(m=>key(m)===key(covers))&&data.station.every(m=>m==='not all')),flagged(t,'noCoverError',data.errors.length===0)));
  t.prove('The start script gives every link of any page that has a cover condition exactly that condition, on the standard page and in the orbit view only, and changes no other link',flagged(t,'anyPreload',data.anyLinks));
  source.record('Cover picture and its preloads',[main,preload]);
  source.account(t,frame,'firstFrame','body',{notes:'Translated for every pair of previews. A preview is a non-empty string or undefined (prt-srcset). Its base64 text has no character that ends an unquoted url() of CSS. home.css draws the properties with var().'});
  source.account(t,main,'approach','finite',{notes:'It has no input except the two preview files, and runs with both of them, with each one alone and with none. '+SERVER+FILES+'prt-cover-screens gives the choice of the browser at every width. The picture is narrower than its declared size where the height of the window limits it, so the declared size is then an upper bound.'});
  source.account(t,preload,'approachPreload','finite',{notes:'It has no input. '+SERVER+'The two statements of the start script of index.html that name the mode and turn the links on run on recording links. Other pages have no orbit view, so there this happens on the standard page only. prt-cover-screens compares the preloads with the picture at every width. That the links stand before that script in the home page is shown in prt-pages.'});
  t.facts={narrow:narrow??null,sources:sources.length,links:links.length,others:ctx.others,errors:data.errors};
  return t;
}
export const coverPicture=source=>coverModel(source);

function screensModel(source,data=coverData(source)){
  const t=new Theory('prt-cover-screens','Cover picture on every screen: the chosen source, its preload, its preview and its size at each width','QF_LIRA');
  const W=t.real('screenWidth'),AVIF=t.bool('showsAvif'),WEBP=t.bool('showsWebp');
  t.assume(op('<','0.0',W));
  const {view,sources,image,links,css}=data,codes=new Map(),code=s=>{if(!codes.has(s))codes.set(s,String(codes.size+1));return codes.get(s);};
  let others=0;
  const applies=media=>mediaTest(media,W)??t.bool('otherMedia'+(++others)),shows=type=>({'image/avif':AVIF,'image/webp':WEBP})[type]??'false';
  const offers=[...sources.map(n=>({on:and(applies(n.attrs.media),shows(n.attrs.type)),n})),{on:'true',n:image}].map(({on,n})=>({on,...offered(view.shipped,attrsOf(n).srcset),srcset:attrsOf(n).srcset,sizes:attrsOf(n).sizes}));
  const chosen=f=>offers.reduceRight((rest,o)=>o.on==='true'?f(o):ite(o.on,f(o),rest),'0');
  const set=chosen(o=>code('set '+o.srcset)),sizes=chosen(o=>code('sizes '+o.sizes)),shown=chosen(o=>code('view '+o.view)),format=chosen(o=>code('format '+o.format));
  const starts=links.map((l,i)=>({on:and(applies(data.reading[i]),shows(attrsOf(l).type)),same:and(eq(set,code('set '+attrsOf(l).imagesrcset)),eq(sizes,code('sizes '+attrsOf(l).imagesizes)))}));
  const any=or(...starts.map(p=>p.on),'false'),both=or(...starts.flatMap((a,i)=>starts.slice(i+1).map(b=>and(a.on,b.on))),'false');
  t.prove('At every width, also between whole pixels, exactly one preload applies in a browser that shows AVIF, and no preload applies in another browser',
    and(implies(AVIF,and(any,not(both))),implies(not(AVIF),not(any))));
  t.prove('A preload that applies at any width, also between whole pixels, offers exactly the candidates and the sizes of the source that the picture chooses there, so the picture is downloaded once',
    and(not(both),...starts.map(p=>implies(p.on,p.same))));
  const behind=behindRules(css),conditions=[behind.find(r=>r.media.length===1)?.media[0],one(source.tree('src/flight/main.ts'),n=>ts.isVariableDeclaration(n)&&n.name.getText()==='small'&&ts.isSourceFile(n.parent.parent.parent),'small screen').initializer.arguments[0].text];
  const [layout,live]=conditions.map(applies);
  t.prove('A browser that shows AVIF or WebP chooses the tall view exactly where the narrow layout of the home page and of the live view applies, and the wide view elsewhere, in AVIF whenever it can',
    implies(or(AVIF,WEBP),and(eq(shown,ite(layout,code('view zenith'),code('view portal'))),eq(layout,live),eq(eq(format,code('format avif')),AVIF))));
  const drawn=behind.reduce((rest,r)=>ite(and(...r.media.map(applies),'true'),code('view '+({'--portal':'portal','--zenith':'zenith'})[r.name]),rest),'0');
  const shape=view=>{const [w,h]=webpSize(source.asset(preview(view)));return [w,h];};
  const boxes=css.filter(r=>r.selector==='.arrival-art'&&/^\d+\s*\/\s*\d+$/.test(r.decls['aspect-ratio']??'')).map(r=>({media:r.media,ratio:r.decls['aspect-ratio'].split('/').map(Number)}));
  const box=k=>boxes.reduce((rest,r)=>ite(and(...r.media.map(applies),'true'),String(r.ratio[k]),rest),'0');
  const size=k=>ite(eq(shown,code('view zenith')),String(shape('zenith')[k]),String(shape('portal')[k]));
  const product=(a,b)=>{const [z,p]=['zenith','portal'].map(v=>shape(v)[b]);return ite(eq(shown,code('view zenith')),op('*',String(z),box(a)),op('*',String(p),box(a)));};
  t.prove('At every width the preview behind the image shows the view that the picture chooses, and the box of the picture has the shape of that view',
    implies(or(AVIF,WEBP),and(eq(drawn,shown),eq(product(0,1),product(1,0)),ne(size(0),'0'))));
  const limit=css.find(r=>r.selector==='html:not(.station) #page.home'&&!r.media.length)?.decls['max-width'],page=lengthOf(limit??'',W);
  const declared=sizes=>{const list=sizesOf(sizes??'');return list.reduceRight((rest,e)=>{const size=e&&lengthOf(e.length,W)||t.real('otherLength'+(++others));return e&&e.media===null?size:ite(e?applies(e.media):'false',size,rest);},'0.0');};
  t.prove('The size that the picture declares is the width of the home page at every width: the screen, but never more than the limit of the style sheet',
    page===undefined?'false':eq(chosen(o=>declared(o.sizes)),ite(op('<=',W,page),W,page)));
  t.cover('Between 819 and 820 CSS pixels, such as 1024 device pixels at 125 percent, a preload applies and the picture chooses the wide view',
    and(AVIF,eq(op('*','1.25',W),'1024.0'),any,eq(shown,code('view portal'))));
  t.facts={conditions,limit:limit??null,sizes:offers.map(o=>o.sizes??null),others};
  return t;
}
export const coverScreens=source=>screensModel(source);

function viewCalls(source){
  return [HOME,STATION].flatMap(path=>{
    const tree=source.tree(path),named=tree.statements.filter(n=>ts.isImportDeclaration(n)&&n.moduleSpecifier.text==='./approach.tsx').flatMap(n=>[...n.importClause.namedBindings.elements])
      .filter(s=>(s.propertyName??s.name).text==='viewOf').map(s=>s.name.text);
    return all(tree,n=>ts.isCallExpression(n)&&named.includes(n.expression.getText())).map(c=>c.arguments.map(a=>ts.isStringLiteral(a)?a.text:null));
  });
}
function viewNames(source,view){
  const {exhibits,roomCodes}=view.load('src/content/locations.ts');
  return [...new Set([...viewCalls(source).map(a=>a[0]).filter(n=>n!==null),...Object.keys(roomCodes),...Object.values(exhibits)])].sort();
}
function viewModel(source){
  const tree=source.tree(APPROACH),t=new Theory('prt-view','Station views: the embedded preview, the candidates and the image for every name, description and width'),ctx=translation(t);
  const f=fn(tree,'viewOf'),errors=[],view=pictureView(source),names=viewNames(source,view),{roomVersion}=view.load('src/flight/pictures.ts');
  source.review('View of the station',[f],D.viewOf,[f.body]);
  const widths=widthsOf(view.shipped,names[0],'avif').filter(w=>names.every(n=>['avif','webp'].every(k=>widthsOf(view.shipped,n,k).includes(w)))),middle=widths[1];
  const NAME=str(t.int('viewName')),ALT=str(t.int('viewDescription'),{truthy:t.bool('viewDescribed')}),SHOWN=str(t.int('shownWidth')),VERSION=str(t.int('viewVersion'));
  const HAS=t.bool('viewPreviewExists'),PREVIEW=str(t.int('viewPreview'),{present:HAS,truthy:HAS}),own=args=>args.length===1?equalTo(args[0],NAME):'false';
  ctx.calls={...calls(['source']),
    previewOf:args=>{const has=ite(own(args),HAS,t.bool(ctx.fresh('otherPreviewExists')));return str(ite(own(args),PREVIEW.code,t.int(ctx.fresh('otherPreview'))),{present:has,truthy:has});},
    roomVersion:args=>str(ite(own(args),VERSION.code,t.int(ctx.fresh('otherVersion'))))};
  const [name,alt,width]=f.parameters.map(p=>p.name.getText()),{list,value:v}=translate(f,{[name]:NAME,[alt]:ALT,[width]:SHOWN},ctx);
  const s=text=>lit(ctx,text),sizes=tpl('(max-width: 640px) 100vw, ',SHOWN),offer=format=>called('source',NAME,s(format),numbers(widths));
  t.prove('A view is one picture without attributes that holds the embedded preview first, exactly when there is one, then the AVIF candidates, then an image with the WebP candidates, the middle file as its address, its description, its size and low priority',
    and(once(list),equalTo(v,el('picture',{},[
      choice(HAS,el('source',{'data-preview':s(''),type:s('image/webp'),media:s('(scripting: enabled)'),srcset:PREVIEW}),NONE),
      el('source',{type:s('image/avif'),srcset:offer('avif'),sizes}),
      el('img',{width:s(String(middle)),height:s(String(middle*9/16)),loading:s('lazy'),decoding:s('async'),fetchpriority:s('low'),
        src:tpl('/arrival/',NAME,'-'+middle+'.webp',VERSION),alt:ALT,sizes,srcset:offer('webp')})]))));
  const texts=[...new Set(viewCalls(source).map(a=>a[2]))],odd=' A "view" <of> &amp; $& ';
  const drawings=names.flatMap(n=>texts.map(w=>({name:n,shown:w,tree:shielded(errors,()=>view.draw(()=>view.A.viewOf(n,odd,w)))?.[0]})));
  const parts=d=>({sources:kidsOf(d.tree,'source'),image:kidsOf(d.tree,'img')[0],count:d.tree?.kids.length});
  const good=(node,n,format)=>{const o=offered(view.shipped,attrsOf(node).srcset);return o.ok&&o.view===n&&o.format===format&&o.query===roomVersion(n)&&key(o.widths)===key(widths);};
  t.prove('For every name that the pages can pass, each candidate and the address of the image is a shipped file of that view with its version, and the candidates are the widths that all views ship',
    and(flagged(t,'viewNoError',errors.length===0&&texts.every(w=>typeof w==='string')),flagged(t,'viewFiles',drawings.length>0&&drawings.every(d=>{const {sources,image,count}=parts(d);
      return count===3&&good(sources[1],d.name,'avif')&&good(image,d.name,'webp')&&view.shipped.has('public'+attrsOf(image).src?.split('?')[0])&&attrsOf(image).src===candidates(attrsOf(image).srcset??'')[1]?.url&&attrsOf(image).alt===odd;}))));
  t.prove('Each of these views embeds the bytes of its own shipped preview',flagged(t,'viewPreviews',drawings.every(d=>attrsOf(parts(d).sources[0]).srcset===dataUrl(source,d.name))));
  t.prove('Read by the sizes rules of HTML, the declared size is the full width of a small screen and then the list that the page gives, which ends with a width without a condition',
    flagged(t,'viewSizes',drawings.every(d=>{const {sources,image}=parts(d),all=sizesOf(attrsOf(image).sizes??'');
      return attrsOf(sources[1]).sizes===attrsOf(image).sizes&&all.every(Boolean)&&all.at(-1).media===null&&all.slice(0,-1).every(e=>e.media)&&key(all[0])===key({media:'(max-width: 640px)',length:'100vw'})&&all.length>1&&key(all.slice(1))===key(sizesOf(d.shown));})));
  const guide=rules(source.read(GUIDE_CSS)).filter(r=>r.selector.includes('[data-preview]')),reader=source.tree('src/content/reader.js'),marks=all(reader,n=>ts.isStringLiteral(n)&&n.text.includes('data-preview')).map(n=>n.text);
  const found=(mark,node)=>{const m=/^([a-z]*)\[([a-z-]+)\]$/.exec(mark);return !!m&&(!m[1]||m[1]===node?.tag)&&m[2] in attrsOf(node);};
  t.prove('The embedded preview carries the mark that the page script looks for to remove it, and only this source does, and it applies under the condition of the blur in the station style sheet, so a page without scripts never keeps it',
    and(flagged(t,'previewMark',marks.length>0&&marks.every(m=>drawings.every(d=>key(within([d.tree]).map((n,i)=>found(m,n)?i:-1).filter(i=>i>=0))===key([1])))),
      flagged(t,'previewMedia',guide.length>0&&guide.every(r=>r.selector.startsWith('picture:has([data-preview])')&&key(r.media)===key([attrsOf(parts(drawings[0]).sources[0]).media])))));
  const shape=(path,selector)=>rules(source.read(path)).filter(r=>r.selector===selector&&!r.media.length).map(r=>r.decls['aspect-ratio']?.split('/').map(Number)).filter(Boolean)[0]??[0,0];
  const [WIDTH,HEIGHT]=[t.int('imageWidth',String(Number(attrsOf(parts(drawings[0]).image).width)||0)),t.int('imageHeight',String(Number(attrsOf(parts(drawings[0]).image).height)||0))];
  t.prove('The size of the image is the width of the file that it names, in the shape of the boxes that the home page and the room list give it',
    and(eq(WIDTH,String(middle)),...[[HOME_CSS,'.library picture'],[GUIDE_CSS,'.room-image img']].map(([p,q])=>{const [a,b]=shape(p,q);return and(eq(op('*',String(b),WIDTH),op('*',String(a),HEIGHT)),ne(String(a),'0'));})));
  source.account(t,f,'viewOf','body',{notes:'The body is translated for every name, description and width text. source, previewOf and roomVersion stand for their results, which prt-srcset and the proof of pictures.ts describe. '+SERVER+FILES+
    'The names are the literals of home.tsx and station.tsx, the rooms and the exhibits of locations.ts; prt-pages checks the calls of the generated pages. A name without a preview file has no preview source. '+
    'The script of reader.js and the :has() rule of guide.css are read, not run here.'});
  t.facts={names,widths,texts,others:ctx.others,errors};
  return t;
}
export const stationViews=source=>viewModel(source);

const DIRECTIONS=['right','up','down','out'],TURN={right:0,up:-90,down:90,out:-45};
const turns=css=>Object.fromEntries(css.flatMap(r=>{
  const m=/^(?:\.home )?\.arrow\.([a-z]+)$/.exec(r.selector),d=/^rotate\((-?\d+)deg\)$/.exec(r.decls.transform??'');
  return m&&d&&!r.media.length?[[m[1],Number(d[1])]]:[];
}));
const degrees=n=>n<0?op('-',String(-n)):String(n);
function iconModel(source){
  const tree=source.tree(APPROACH),t=new Theory('prt-icons','Page icons: the arrow for every direction and the cube');
  const arrowFn=fn(tree,'arrow'),cubeFn=fn(tree,'cube'),errors=[],view=pictureView(source);
  assert.deepEqual(arrowFn.parameters.map(p=>text(p.type)),[DIRECTIONS.map(d=>"'"+d+"'").join(' | ')],'Changed arrow directions');
  const draw=(name,...args)=>shielded(errors,()=>view.draw(()=>view.A[name](...args)))??[];
  const arrows=[[],...DIRECTIONS.map(d=>[d])].map(args=>({args,tree:draw('arrow',...args)})),cube=draw('cube'),icons=[...arrows.map(a=>a.tree),cube];
  const names=n=>Object.keys(attrsOf(n)).sort().join(' '),path=tree=>kidsOf(tree[0],'path').map(p=>subpaths(attrsOf(p).d??'')).flat();
  const decorative=(tree,extra)=>tree.length===1&&tree[0].tag==='svg'&&tree[0].attrs['aria-hidden']==='true'&&tree[0].kids.length>0&&tree[0].kids.every(k=>k.tag==='path'&&names(k)==='d'&&k.kids.length===0)&&
    Object.keys(tree[0].attrs).every(k=>['aria-hidden','class','viewBox','width','height','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin'].includes(k))&&'class' in tree[0].attrs===extra;
  t.prove('Every icon is one svg that is hidden from assistive technology and holds only paths, so it adds no text, no name, no link and no focus stop',
    and(flagged(t,'arrowDecorative',arrows.every(a=>decorative(a.tree,true))),flagged(t,'cubeDecorative',decorative(cube,false)),flagged(t,'noIconError',errors.length===0)));
  t.prove('An arrow has the class arrow and the class of its direction, which is right when none is given',
    flagged(t,'arrowClasses',arrows.every(a=>attrsOf(a.tree[0]).class==='arrow '+(a.args[0]??'right'))));
  const inside=tree=>{const a=attrsOf(tree[0]),half=Number(a['stroke-width'])/2;
    return a.viewBox==='0 0 24 24'&&a.width===a.height&&Number(a.width)>0&&a.fill==='none'&&a.stroke==='currentColor'&&half>0&&a['stroke-linejoin']==='round'&&path(tree).every(p=>p?.points.every(q=>q.every(x=>x-half>=0&&x+half<=24)));};
  t.prove('Every icon is drawn by lines in the colour of the text with round corners, without a fill, inside its square view box',flagged(t,'iconLines',icons.every(inside)));
  const sizeOf=tree=>Number(attrsOf(tree[0]).width),lineOf=tree=>Number(attrsOf(tree[0])['stroke-width'])/24,given=rules(source.read(HOME_CSS)).filter(r=>/(?:\.arrow| svg)$/.test(r.selector)&&/^\d+px$/.test(r.decls.width??'')).map(r=>parseInt(r.decls.width));
  const least=Math.min(...given,...icons.map(sizeOf)),lineWidths=icons.map(lineOf);
  t.prove('The arrow and the cube have one size, and their lines are at least one CSS pixel wide at the smallest size that the home style sheet gives an icon and differ by less than half a pixel at their own size',
    flagged(t,'iconSizes',given.length>0&&icons.every(i=>sizeOf(i)===sizeOf(cube))&&lineWidths.every(w=>w*least>=1)&&(Math.max(...lineWidths)-Math.min(...lineWidths))*sizeOf(cube)<0.5));
  const plain=arrows.every(a=>{const p=path(a.tree);if(p.length!==2||p.some(q=>!q||q.closed))return false;
    const [[from,to],head]=p.map(q=>q.points),[up,tip,low]=head;
    return p[0].points.length===2&&head.length===3&&from[1]===to[1]&&to[0]>from[0]&&key(tip)===key(to)&&up[0]===low[0]&&up[0]<tip[0]&&up[0]>from[0]&&up[1]+low[1]===2*tip[1]&&up[1]!==low[1]&&attrsOf(a.tree[0])['stroke-linecap']==='round'&&
      from[1]===12&&tip[0]-up[0]===Math.abs(tip[1]-up[1])&&Math.abs(tip[1]-up[1])>Number(attrsOf(a.tree[0])['stroke-width'])&&[from,...head].every(([x,y])=>Math.hypot(x-12,y-12)+Number(attrsOf(a.tree[0])['stroke-width'])/2<=12);});
  t.prove('Without a turn the arrow points to the right, with a level shaft on the middle line of its box that ends where the two equal arms of its head meet at a right angle, clear of the shaft, and no turn moves it out of the box',flagged(t,'arrowShape',plain));
  const DIRECTION=t.int('arrowDirection'),AT_HOME=t.bool('homeSheet'),sheets=[turns(rules(source.read(HOME_CSS))),turns(rules(source.read(GUIDE_CSS)))];
  t.assume(between(DIRECTION,0,DIRECTIONS.length-1));
  const angle=sheet=>DIRECTIONS.reduceRight((rest,d,i)=>ite(eq(DIRECTION,String(i)),degrees(sheet[d]??0),rest),'0'),turned=ite(AT_HOME,angle(sheets[0]),angle(sheets[1]));
  const wanted=DIRECTIONS.reduceRight((rest,d,i)=>ite(eq(DIRECTION,String(i)),degrees(TURN[d]),rest),'0'),UP=eq(DIRECTION,String(DIRECTIONS.indexOf('up')));
  t.prove('The station style sheet turns the arrow of each direction from right to that direction, a quarter turn for up and down and an eighth for out, and the home style sheet does so for all but up',
    implies(not(and(AT_HOME,UP)),eq(turned,wanted)));
  t.goal('An arrow up on a page with the home style sheet would point to the right',and(AT_HOME,UP,eq(turned,'0'),flagged(t,'arrowPlain',plain)),'sat','boundary');
  const [outline,bend,stem]=path(cube),near=[...(bend?.points??[]),...(stem?.points??[])],middle=[12,12],mirror=([x,y])=>[2*middle[0]-x,2*middle[1]-y];
  const box=path(cube).length===3&&outline?.closed===true&&outline.points.length===6&&outline.points.every((p,i)=>key(outline.points[(i+3)%6])===key(mirror(p)))&&
    outline.points.every(([x,y])=>outline.points.some(q=>key(q)===key([24-x,y])))&&key(bend?.points[1])===key(middle)&&key(stem?.points[0])===key(middle)&&bend.points.length===3&&stem.points.length===2&&
    [1,3,5].map(i=>key(outline.points[i])).sort().join()===near.filter(p=>key(p)!==key(middle)).map(key).sort().join();
  const button=one(source.tree(ARRIVAL),n=>ts.isJsxElement(n)&&n.openingElement.tagName.getText()==='svg','icon of the 3D button'),written=n=>n.attributes.properties.map(a=>[a.name.getText(),a.initializer.text]);
  const drawing=pairs=>key(pairs.filter(([k])=>k!=='width'&&k!=='height').sort(([a],[b])=>a<b?-1:1)),icon=n=>Object.entries(attrsOf(n));
  t.prove('The cube is the outline of a box with six corners and the three edges that meet in its middle, drawn as the icon of the button that opens the station from an article',
    and(flagged(t,'cubeShape',box),flagged(t,'cubeShared',drawing(icon(cube[0]))===drawing(written(button.openingElement))&&drawing(icon(kidsOf(cube[0],'path')[0]))===drawing(written(all(button,ts.isJsxSelfClosingElement)[0])))));
  source.record('Icons of the generated pages',[arrowFn,cubeFn]);
  const DRAWN=SERVER+'SVG draws path data and the presentation attributes as SVG 2 defines them. ';
  source.account(t,arrowFn,'arrow','finite',{notes:DRAWN+'It runs without an argument and for each member of its pinned parameter type. The rotation is a rule of the style sheet of the page: home.css for the pages of the reader and guide.css for the station page. prt-pages checks the arrows of the generated pages with every rule that can turn them.'});
  source.account(t,cubeFn,'cube','finite',{notes:DRAWN+'It has no input.'});
  t.facts={turns:sheets,errors};
  return t;
}
export const pageIcons=source=>iconModel(source);

function pagesModel(source,run=renderModule(source)){
  const t=new Theory('prt-pages','Generated pages: the calls of the picture and icon functions and the places of their output');
  const errors=[],A=run.load(APPROACH),asked=[];
  for(const name of ['approach','approachPreload','viewOf','previewOf','cube','arrow']){const f=A[name];A[name]=(...args)=>{asked.push([name,...args]);return f(...args);};}
  const made=shielded(errors,()=>run.load('src/pages/site/build.ts').build('/site/data/posts','/out',null,null,'/site/index.html',()=>{},true));
  const extra=shielded(errors,()=>run.load('src/pages/site/extras.tsx').buildExtras(made.posts,made.profile,made.projects));
  const pages=[...made?.outputs??[],...extra??[]].filter(([p])=>p.endsWith('index.html')).map(([p,bytes])=>({path:'/'+p.slice(0,-'index.html'.length),nodes:elements(parseHtml(bytes.toString('utf8')))}));
  const classes=n=>(attr(n,'class')??'').split(/\s+/).filter(Boolean),view=pictureView(source),domain=viewNames(source,view),of=name=>asked.filter(a=>a[0]===name);
  t.prove('Every view that the generator places is one of the names of prt-view, with a text for its description and its width, and every preview that it asks for ships',
    and(flagged(t,'noPageError',errors.length===0&&pages.length>0),flagged(t,'viewsKnown',of('viewOf').length>0&&of('viewOf').every(([,n,alt,w])=>domain.includes(n)&&typeof alt==='string'&&typeof w==='string')),
      flagged(t,'previewsShip',of('previewOf').length>0&&of('previewOf').every(([,n])=>view.shipped.has(preview(n))))));
  const covers=n=>n.tagName==='link'&&attr(n,'data-cover')!==undefined,pictures=n=>n.tagName==='picture'&&classes(n).includes('orbit-picture');
  const home=pages.find(p=>p.path==='/')?.nodes??[],start=home.findIndex(n=>n.tagName==='script'&&(n.childNodes[0]?.value??'').includes('link[data-cover]')),links=home.filter(covers);
  const plain=n=>key(Object.fromEntries(n.attrs.map(a=>[a.name,a.value]).sort(([a],[b])=>a<b?-1:1))),wanted=(shielded(errors,()=>view.draw(()=>view.A.approachPreload()))??[]).map(l=>key(l.attrs));
  t.prove('Only the home page holds the cover picture, once, and its two preloads, which are the only links that the start script turns on there and stand before that script',
    and(flagged(t,'coverOnHome',home.filter(pictures).length===1&&of('approach').length===1&&pages.every(p=>p.path==='/'||!p.nodes.some(pictures))),
      flagged(t,'preloadsOnHome',links.length===2&&of('approachPreload').length===1&&key(links.map(plain))===key(wanted)&&start>=0&&links.every(l=>home.indexOf(l)<start))));
  const sheets=new Map(),linked=href=>{if(!sheets.has(href))sheets.set(href,sheet(source,href.slice(1)).filter(r=>['transform','rotate','scale','translate'].some(k=>k in r.decls)));return sheets.get(href);};
  const around=n=>n.parentNode?.tagName?[n.parentNode,...around(n.parentNode)]:[],spins=r=>/rotate|scale|matrix/.test(r.decls.transform??'')||'rotate' in r.decls||'scale' in r.decls;
  const turn=(n,moves)=>{
    const [rule,...more]=moves.filter(r=>mayMatch(r.selector,n)),d=/^rotate\((-?\d+)deg\)$/.exec(rule?.decls.transform??'');
    if(around(n).some(a=>/rotate|scale|transform/.test(attr(a,'style')??'')||moves.some(r=>spins(r)&&mayMatch(r.selector,a))))return null;
    return !rule?0:d&&!more.length&&!rule.media.length&&Object.keys(rule.decls).length===1?Number(d[1]):null;
  };
  const drawn=pages.flatMap(({nodes})=>{
    const moves=nodes.filter(n=>n.tagName==='link'&&attr(n,'rel')==='stylesheet').flatMap(n=>linked(attr(n,'href')));
    return nodes.filter(n=>n.tagName==='svg'&&classes(n).includes('arrow')).map(n=>({direction:classes(n).find(c=>c!=='arrow'),previous:around(n).some(a=>a.tagName==='button'&&attr(a,'aria-label')==='Previous drawing'),turn:turn(n,moves)}));
  });
  const HALF=180,states=new Map(drawn.map(a=>[key(a),a]));
  t.prove('Every arrow of every generated page is turned by the style sheets of that page to the direction that its class names, except the arrow of each button for the previous drawing, which is turned to the left, and none asks for up',
    and(flagged(t,'arrowsDrawn',drawn.length>0&&drawn.length===of('arrow').length&&drawn.every(a=>a.direction in TURN&&a.direction!=='up')&&drawn.some(a=>a.previous)&&!drawn.every(a=>a.previous)),
      ...[...states.values()].map(a=>a.turn===null?'false':eq(degrees(a.turn),degrees(a.previous?HALF:TURN[a.direction]??360)))));
  const tally=list=>Object.fromEntries([...new Set(list)].sort().map(k=>[k,list.filter(x=>x===k).length]));
  t.facts={pages:pages.length,calls:tally(asked.map(a=>a[0])),arrows:tally(drawn.map(a=>a.direction)),views:[...new Set(of('viewOf').map(a=>a[1]))].sort(),errors};
  return t;
}
export const generatedPictures=source=>pagesModel(source);

export function articleParts(source){
  const run=renderModule(source),cover=coverData(source);
  for(const k of Object.keys(run.api.assets).filter(k=>k.endsWith('.yaml')).sort())source.read(k);
  return [joinModel(source),inlineModel(source),blockModel(source),drawModel(source),bodiesModel(source,run),
    addressModel(source),coverModel(source,cover),screensModel(source,cover),viewModel(source),iconModel(source),pagesModel(source,run)];
}
