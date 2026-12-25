// Landing page and arrival picture proofs: the station pins, introduction, project deck, field notes, links and picture
import assert from 'node:assert/strict';
import { ts, fn, one, all, local, parse, fragment } from '../lib/source.mjs';
import { Theory, and, or, not, eq, implies, op } from '../lib/logic.mjs';
import { decisions, num } from '../lib/translate.mjs';
import { add, sub, mul, div, le, lt, max, min } from '../lib/scalars.mjs';
import { text, translation } from '../lib/ui-components.mjs';
import { Id, NONE, pinImports, result, bool, tpl, lit } from '../lib/ovl-kit.mjs';
import { shipped } from '../lib/arrival-replay.mjs';
import { documents } from '../lib/page-schema.mjs';
import { orderedRoutes, top } from '../lib/page-model.mjs';
import fixture from '../lib/page-inputs.json' with {type:'json'};
import { HOME, ARRIVAL, APPROACH, DATA, siteView, stubbed, recorder, dom, asDom, el, sameDom, shown, classesOf, elementsOf, select, closest, polygons,
  translated, node, part, when, list, sameTree, drawn, empty, scenario, observed, both, pinned } from '../lib/hom-view.mjs';
import { rules, declared, computed, styled, shape, length, track, media, hint, minus, times, dot, numeral } from '../lib/hom-style.mjs';

const LOCATIONS='src/content/locations.ts',CAMERA='src/flight/camera.ts',FLIGHT='src/flight/main.ts',PICTURES='src/flight/pictures.ts';
const TRANSIT='src/flight/transit.ts',MAIN='src/main.js',PAGES='src/pages/site/pages.tsx',TYPES='src/app/components/article/types.ts';
const READING='src/pages/site/reading.ts',EXTRAS='src/pages/site/extras.tsx',PATHS='src/pages/site/paths.ts',CONTENT='src/content/site.js';
const D={
  homeImports:'69718824c997db43401a71ef1d594e2f2a958d28866a13418e3bfbe66f7431a3',introduction:'c509c2c064ade81c410779d25856b3695fbc6b566d8d7b1b2e98c09869865e37',selected:'efbc7485b251fdf1183d4bf6a97b31d3e7e0ed7dbb2a433922a3d7962abbd742',home:'e9acc860a4db167cdaf2a01ddccd7aa53aa904ea274b66fd1c86e0b1372afbcf',row:'de6dddad23fe87f1cb321f55566713031839b6bfe26c6a8cf0858c19b1bc49b3',
  arrivalImports:'7b587454f9552f545ce1d03094552c4bea5917ab6c1fb256698d3be0803c7f52',room:'9258ce1bfd080e3df2d7effdced05776e8fa64749364534855d2f03af9894584',bio:'639db04a38295ee4868a969d3b51a4ce5d3d590b228d2fac34c8d6cbd25abf22',
};
const SITE_NOTE='The real modules run in the VM of lib/static-render.mjs with the pinned Solid server compiler and Solid 2.0.3, and html of article.tsx renders them as the generator does. ';
const PARTS_NOTE='approach.tsx is proved in prt-srcset (previewOf), prt-cover and prt-cover-screens (approach), prt-view (viewOf) and prt-icons (arrow, cube). ';
const contentOf=source=>JSON.parse(source.read('public/content.json'));
const sheet=(source,name)=>rules(source.read('src/styles/'+name));
const NARROW='@media (max-width: 819px)',PHONE='@media (max-width: 760px)';
const {profile:PROFILE,projects:PROJECTS,posts:POSTS}=fixture.payload;

const lookups=root=>all(root,n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&
  ['querySelector','querySelectorAll','closest'].includes(n.expression.name.text)&&n.arguments.length===1&&ts.isStringLiteral(n.arguments[0]))
  .map(n=>({on:n.expression.expression.getText(),how:n.expression.name.text,selector:n.arguments[0].text}));
function shellScript(source){
  const found=/<script>\n([\s\S]*?)<\/script>/.exec(source.read('index.html'));
  assert(found,'Missing inline script in index.html');
  return parse('index-html-script.ts',found[1]);
}
const shellButton=source=>{
  const html=source.read('index.html'),from=html.indexOf('<button id="leave"');
  assert(from>0);
  return dom(html.slice(from,html.indexOf('</button>',from)+9)).kids[0];
};
const compared=(tree,name)=>new Set(all(tree,n=>ts.isBinaryExpression(n)&&['===','!=='].includes(n.operatorToken.getText())&&
  n.left.getText()===name&&ts.isStringLiteral(n.right)).map(n=>n.right.text));
const matchQuery=(tree,name)=>one(tree,n=>ts.isCallExpression(n)&&n.expression.getText()==='matchMedia'&&
  ts.findAncestor(n,ts.isVariableDeclaration)?.name.getText()===name,'media query '+name).arguments[0].text;
const sameList=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const mapped=(root,over,label)=>one(root,n=>ts.isArrowFunction(n)&&ts.isCallExpression(n.parent)&&n.parent.arguments[0]===n&&
  ts.isPropertyAccessExpression(n.parent.expression)&&n.parent.expression.name.text==='map'&&new RegExp('\\b'+over+'\\b').test(n.parent.expression.expression.getText()),label);
function viewport(t,width,height,extra={}){
  let n=0;
  return {width,height,other:()=>t.real('otherLength'+(++n)),...extra};
}

const PINS=['lobby','projects','writing'];
const PLACES=['--wx','--wy','--mx','--my'];
const PLACE=/^--wx:(-?\d+\.\d{3})%;--wy:(-?\d+\.\d{3})%;--mx:(-?\d+\.\d{3})%;--my:(-?\d+\.\d{3})%$/;
function pinNav(site){
  const nav=dom(site.html(()=>site.load(HOME).pins()))?.kids[0],links=nav?select(nav,'a'):[];
  const places=PINS.map((room,i)=>{
    const m=PLACE.exec(links[i]?.attrs.style??'');
    return m?Object.fromEntries(PLACES.map((k,j)=>[k,m[j+1]])):undefined;
  });
  return {nav,links,places};
}
function pinsModel(source,site){
  const t=new Theory('hom-pins','Station pins of the landing page: camera positions, names and addresses','QF_LRA');
  const tree=source.tree(HOME),m=fn(tree,'pins'),frames=JSON.parse(source.read('src/flight/frames.json')),content=contentOf(source);
  source.record('Landing page pins',[local(tree,'routes').parent.parent,m],undefined,'executed');
  const {nav,links,places}=pinNav(site),flight=source.tree(FLIGHT),css=sheet(source,'home.css');
  const {roomCodes}=site.load(LOCATIONS);
  const bounds=[],near=[];
  for(const [name,x,y] of [['portal','--wx','--wy'],['zenith','--mx','--my']]){
    const f=frames[name],square=dot(f.eye,f.eye),r=t.real(name+'Reciprocal');
    const lo=Math.floor(1e12/Math.hypot(...f.eye)),digits=n=>'0.'+String(n).padStart(12,'0');
    t.assume(le(digits(lo),r),le(r,digits(lo+1)));
    bounds.push(le(numeral(times(digits(lo),digits(lo),square)),'1.0'),le('1.0',numeral(times(digits(lo+1),digits(lo+1),square))));
    PINS.forEach((room,i)=>{
      const d=frames.modules[room].map((p,k)=>minus(p,f.eye[k])),along=times(-1,dot(d,f.eye)),depth=k=>mul(numeral(times(k,along)),r);
      const off=(percent,centre,part,across)=>near.push(...[1,-1].map(side=>
        le(add(depth(times(side,minus(percent,centre),part)),numeral(times(-side,100,across))),depth(times('0.00051',part)))));
      near.push(lt('0.0',depth(1)));
      if(!places[i]){near.push('false');return;}
      off(places[i][x],minus(50,times(100,f.shift)),times(36,f.crop),times(f.lens,dot(d,f.right)));
      off(places[i][y],50,times(36,9),times(-16,f.lens,dot(d,f.up)));
    });
  }
  t.prove('The reciprocal distances of both cameras are enclosed to twelve decimals',and(...bounds));
  t.prove('Each pin marks where the camera of the wide and of the portrait view sees its room, in percent of the picture rounded to three decimals',and(...near));
  pinned(source,FLIGHT,['const frame = small.matches ? zenith : portal;','const view = camera(frame, x, y, f, course?.target);']);
  const {camera,modules,portal,zenith}=site.load(CAMERA);
  const live=side=>{
    const a=one(flight,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&n.left.getText()==='pin.style.'+side,'pin '+side);
    return fragment([parse('pin-'+side+'.ts','const place = (point) => '+a.right.getText()+';')],['place']).place;
  };
  const [left,above]=[live('left'),live('top')];
  const digits=PINS.map(room=>[portal,zenith].flatMap(frame=>{const p=camera(frame,0,0,0,undefined).project(modules[room]);return [left(p),above(p)];}));
  t.prove('The live view at rest places each pin with the same digits, so nothing jumps when it starts',
    bool(links.length===PINS.length&&links.every((a,i)=>a.attrs.style===PLACES.map((k,j)=>k+':'+digits[i][j]).join(';'))));
  t.prove('The style sheet places the wide position by default and the portrait position up to the width at which the poster and the live view change, both by the centre of the pin',
    bool(declared(css,'.orbit-link','left')==='var(--wx)'&&declared(css,'.orbit-link','top')==='var(--wy)'&&
      declared(css,'.orbit-link','left',NARROW)==='var(--mx)'&&declared(css,'.orbit-link','top',NARROW)==='var(--my)'&&
      css.filter(r=>r.each.some(s=>s.startsWith('.orbit-link')&&!s.includes(' '))&&('left' in r.set||'top' in r.set)).length===2&&
      declared(css,'.orbit-link','position')==='absolute'&&declared(css,'.orbit-link','transform')==='translate(-50%, -50%)'&&
      '@media '+matchQuery(flight,'small')===NARROW&&
      sameList(select(dom(site.html(()=>site.load(APPROACH).approach()))?.kids[0],'source').map(s=>s.attrs.media??''),['(max-width: 819px)','(max-width: 819px)',''])));
  const frame=(name,at)=>{const s=shape(declared(css,'.arrival-art','aspect-ratio',at));return s?eq(numeral(times(16,frames[name].crop,s[1])),numeral(times(9,s[0]))):'false';};
  t.prove('The picture box has the shape of the camera frame in both views',and(frame('portal',''),frame('zenith',NARROW)));
  const accepted=[...compared(fn(source.tree(MAIN),'approach'),'id')];
  t.prove('There is one pin for each room to which the flight can dock, the lobby first, then the projects and the writing room',
    bool(sameList(links.map(a=>a.attrs['data-dock']),PINS)&&sameList([...accepted].sort(),[...PINS].sort())&&PINS.every(room=>Object.hasOwn(modules,room))));
  t.prove('Each pin opens the 3D view of the page of its room',
    bool(links.length===PINS.length&&links.every((a,i)=>a.attrs.href===content.rooms[PINS[i]].path+'?view=3d')));
  const code=room=>content.rooms[room].kicker.split(' ')[0];
  t.prove('A pin is named by its visible code and label and says that it opens in 3D',
    bool(links.length===PINS.length&&links.every((a,i)=>shown(a)===code(PINS[i])+' '+roomCodes[PINS[i]][2]&&a.attrs['aria-label']===shown(a)+' in 3D')));
  t.prove('The pins are the only content of a labelled navigation, each with a decorative marker, a callout and the class of its room',
    bool(sameDom(nav,el('nav',{class:'orbit-links','aria-label':'Station destinations'},PINS.map((room,i)=>
      el('a',{href:content.rooms[room].path+'?view=3d','data-dock':room,class:'orbit-link '+room,style:PLACES.map((k,j)=>k+':'+digits[i][j]).join(';'),
        'aria-label':code(room)+' '+roomCodes[room][2]+' in 3D'},
      el('span',{class:'locator','aria-hidden':'true'},el('i')),el('span',{class:'callout'},el('span',{},code(room)),' '+roomCodes[room][2])))))));
  t.prove('Every class of the pins has a rule in the landing style sheet',
    bool(links.length>0&&[nav,...elementsOf(nav)].flatMap(classesOf).every(c=>styled(css,c))));
  t.facts={pins:links.map(a=>({href:a.attrs.href,name:a.attrs['aria-label'],style:a.attrs.style}))};
  const notes='The function has no parameters and one caller, so this one call is its whole domain. '+SITE_NOTE+
    'The positions are compared with a pinhole formula over the exact decimals of frames.json, which camera.ts (proved by flight-camera and camera) also reads; double arithmetic is only allowed the rounding margin of 0.00051 percent points. locations.ts is proved. ';
  source.account(t,m,'pins','finite',{notes:notes+'The live view stands for the assignments of flight/main.ts at zero yaw and pitch. '+
    'hom-stage reads the lengths of home.css as linear terms for pages of at least 240 px and windows whose width is a whole number of pixels at the change of the layout. It places the targets of the pins, not their callouts, whose width depends on the font.'});
  source.account(t,mapped(m,'routes','pin callback'),'pins pin','finite',{notes:'Runs for the three rooms of the constant list, its only calls. '+notes});
  source.account(t,local(m,'pct').initializer,'pins percentage','finite',{notes:'Runs for the twelve projected coordinates, its only calls. '+notes});
  return t;
}
function stageModel(source,site){
  const t=new Theory('hom-stage','Station pins on the visible picture at every window size','QF_LRA');
  const css=sheet(source,'home.css'),{places}=pinNav(site);
  const W=t.real('windowWidth'),P=t.real('pageWidth'),H=t.real('windowHeight'),S=t.real('stageHeight'),view=viewport(t,W,H);
  const SIDE='@media (min-width: 540px) and (max-width: 819px) and (max-height: 520px)',SHORT='@media (min-width: 820px) and (max-height: 540px)';
  const phone=media(SIDE.slice(7),view),narrow=media(NARROW.slice(7),view),low=media(SHORT.slice(7),view);
  t.assume(le('240.0',P),le('0.0',H),le(P,W),le(sub(W,'17.0'),P),or(le(W,'819.0'),le('820.0',W)));
  const across=min(P,length(declared(css,'html:not(.station) #page.home','max-width'),view)),vars={};
  for(const k of ['--nav','--available','--art','--cut'])vars[k]=length(declared(css,'.approach',k),view,vars);
  const columns=/^\d+% (\d+%)$/.exec(declared(css,'.approach','grid-template-columns',SIDE)??'');
  const cell=t.real('cellWidth',op('ite',phone,length(columns?.[1],{...view,base:across}),across));
  const wide=t.real('pictureWidth',computed(css,'.arrival-art','width',{...view,base:cell},vars));
  const sized=at=>{const [w,h]=shape(declared(css,'.arrival-art','aspect-ratio',at))??['1.0','1.0'];return div(mul(wide,h),w);};
  const high=t.real('pictureHeight',op('ite',narrow,sized(NARROW),sized('')));
  t.assume(le(computed(css,'.approach','min-height',view,vars),S),implies(low,eq(S,length(declared(css,'.approach','height',SHORT),view,vars))),implies(narrow,le(high,S)));
  const cut=t.real('hiddenEdge',max('0.0',div(sub(high,S),'2.0')));
  const half=t.real('halfTargetWidth',div(computed(css,'.orbit-link','width',view),'2.0')),tall=t.real('halfTargetHeight',div(computed(css,'.orbit-link','height',view),'2.0'));
  const share=(i,narrowly,widely,size)=>{const of=k=>places[i]?mul(numeral(times('0.01',places[i][k])),size):view.other();return op('ite',narrow,of(narrowly),of(widely));};
  const centre=PINS.map((room,i)=>[t.real('pinX'+i,share(i,'--mx','--wx',wide)),t.real('pinY'+i,share(i,'--my','--wy',high))]);
  const inside=centre.map(([x,y])=>and(le(half,x),le(add(x,half),wide),le(add(cut,tall),y),le(add(y,tall),sub(high,cut))));
  t.prove('On every window of whole pixels whose page is at least 240 px wide, with or without a scroll bar, each pin lies with its whole target inside the visible part of the picture',and(...inside));
  t.prove('No two pins share a point of their targets',and(...centre.flatMap(([x,y],i)=>centre.slice(i+1).map(([a,b])=>
    or(lt(add(x,half),sub(a,half)),lt(add(a,half),sub(x,half)),lt(add(y,tall),sub(b,tall)),lt(add(b,tall),sub(y,tall)))))));
  t.prove('A pin is at least 44 px wide and high on every such window, as large as the site makes its other controls',and(le('44.0',mul('2.0',half)),le('44.0',mul('2.0',tall))));
  const margin=length(declared(css,'html:not(.station) body:has(.home)','--margin'),view);
  const edge=add(computed(css,'.arrival-copy','margin-left',view,{'--margin':margin}),computed(css,'.arrival-copy','max-width',view));
  t.prove('On wide windows up to 3,000 px no pin is covered by the introduction text',implies(and(not(narrow),le(W,'3000.0')),and(...centre.map(([x])=>le(edge,add(sub(across,wide),sub(x,half)))))));
  t.cover('A wide window can cut the top and bottom of the picture',and(not(narrow),lt('30.0',cut)));
  t.facts={smallest:{page:240,scrollBar:17}};
  return t;
}
export const homePins=source=>{const site=siteView(source);return [pinsModel(source,site),stageModel(source,site)];};

const word=(t,name)=>text(t.int(name));
function optional(t,name){
  const present=t.bool(name+'Given'),filled=t.bool(name+'Filled');
  t.assume(implies(filled,present));
  return text(t.int(name),{present,truthy:filled,nil:'true'});
}
const classed=(v,name)=>drawn(v).filter(d=>d.node.sort==='Node'&&d.node.attrs.class?.kind==='literal'&&d.node.attrs.class.value.split(/\s+/).includes(name));
const tagged=(v,tag)=>drawn(v).filter(d=>d.node.sort==='Node'&&d.node.tag===tag);
const literalOf=v=>v?.sort==='Text'&&v.kind==='literal'?v.value:undefined;
const only=list=>list.length===1?list[0]:undefined;
const is=(a,b)=>a&&b?sameTree(a,b):'false';
const words=n=>n?.sort==='Text'?literalOf(n)??'\0':n?.sort==='Node'?n.kids.map(words).join(''):n?.sort==='Part'?'':'\0';
const literalClasses=v=>drawn(v).filter(d=>d.node.sort==='Node'&&'class' in d.node.attrs).flatMap(d=>(literalOf(d.node.attrs.class)??'\0').split(/\s+/));
const styledClasses=(css,v)=>{const list=literalClasses(v);return bool(list.length>0&&list.every(c=>styled(css,c)));};
const hidden=n=>n.sort==='Node'&&'hidden' in n.attrs;
const replayNote='The replays render the real function with sentinel strings (outer spaces, capitals, markup, quotes and $&) and compare every element, attribute and text with the translation. '+
  'Calls of the parts of approach.tsx are recorded there with their arguments. ';

const STUDY={path:' /P/"a"/ ',url:'/S?a=1&try=1 ',action:'  Find <b>It</b> & $&  ',model:'clock'};
const CV=' /resume/A&B "c".pdf ';
const FACE={headline:'  Head & <i>Line</i> $&  ',name:' Ada "L" <b>B</b> ',tagline:'  Tag line…  ',contact_invitation:' Write & <u>call</u> $1 '};
const BLANK={headline:' Only <i>Head</i> ',name:'',tagline:''};
const PLAY='M2 1L11 6.5 2 12Z',HOLD='M5 4h3v12H5zm7 0h3v12h-3z',START='M5 3v14l12-7z';
function introductionModel(source,site){
  const t=new Theory('hom-introduction','Introduction of the landing page: stage, text, robot study and résumé links');
  const tree=source.tree(HOME),m=fn(tree,'introduction'),body=result(m),ctx={...translation(t),parts:['approach','arrow','cube','pins']};
  pinImports(source,tree,'Landing page imports',D.homeImports);
  source.review('Landing page introduction',[m],D.introduction,[body]);
  const HEAD=optional(t,'headline'),NAME=optional(t,'pilotName'),TAG=optional(t,'tagline'),RESUME=optional(t,'resume'),PILOT=Id(t.int('study'));
  const PATH=word(t,'articlePath'),URL_=word(t,'studyUrl'),ACTION=word(t,'studyAction');
  const v=translated(body,{'profile.headline':HEAD,'profile.name':NAME,'profile.tagline':TAG,resume:RESUME,pilot:PILOT,
    'pilot.path':PATH,'pilot.url':URL_,'pilot.action':ACTION},ctx);
  const N=(...xs)=>node(ctx,...xs),P=(...xs)=>part(ctx,...xs),studied=not(eq(PILOT.code,0));
  const css=sheet(source,'home.css'),flight=source.tree(FLIGHT),main=source.tree(MAIN),script=shellScript(source),leave=shellButton(source);
  const {roomLink}=site.load(LOCATIONS);
  const article=only(classed(v,'pilot-article')),demo=only(classed(v,'inspect-link')),cv=only(tagged(v,'a').filter(d=>d.node.attrs.href===RESUME));
  const robot=drawn(v).filter(d=>d.node.sort==='Node'&&[PATH,URL_].includes(d.node.attrs.href));
  t.prove('The two links to the robot study appear exactly when a study is selected, and the résumé link exactly when a résumé address is given',
    both(bool(robot.length===2),article?eq(article.cond,studied):'false',demo?eq(demo.cond,studied):'false',cv?eq(cv.cond,RESUME.truthy):'false'));
  t.prove('The article link opens the project page and the other link the study itself',both(is(article?.node.attrs.href,PATH),is(demo?.node.attrs.href,URL_)));
  const hides=css.filter(r=>r.at.length===0&&r.set.display==='none'&&r.each.some(s=>s.includes('.play-pilot'))),wrap=only(classed(v,'play-pilot'))?.node;
  t.prove('The style sheet hides the study link where the page cannot open 3D and the article link where it can, so a reader always sees one of the two',
    bool(hides.length===1&&sameList(hides[0].each,['html[data-inspect] .play-pilot .pilot-article','html:not([data-inspect]) .play-pilot .inspect-link'])&&
      wrap?.kids.length===2&&wrap.kids[0]===article?.node&&wrap.kids[1]===demo?.node));
  const label=demo?.node.attrs['aria-label'],visible=words(demo?.node);
  t.prove('The study link is named by its visible words followed by the action of the study',
    both(bool(visible.length>0&&label?.sort==='Template'&&label.parts[0]===visible.trim()+' — '),is(label,tpl('Try the robot demo — ',ACTION))));
  const copy=only(classed(v,'arrival-copy'))?.node,titles=drawn(v).filter(d=>d.node.sort==='Node'&&/^h[1-6]$/.test(d.node.tag));
  t.prove('The name is the only heading, names the section, and stands between the headline and the tagline',
    both(bool(titles.length===1&&titles[0].node.tag==='h1'&&copy?.kids[1]===titles[0].node&&literalOf(titles[0].node.attrs.id)===literalOf(v.attrs?.['aria-labelledby'])),
      is(copy?.kids[0],N('p',{class:'eyeline'},HEAD)),is(copy?.kids[1],N('h1',{id:'pilot-name'},NAME)),is(copy?.kids[2],N('p',{class:'opening'},TAG))));
  pinned(source,FLIGHT,['controls.hidden = false;','controls.hidden = true;']);
  pinned(source,MAIN,["root.querySelector('.orbit-preview')?.removeAttribute('hidden');"]);
  const closed=drawn(v).filter(d=>hidden(d.node)),buttons=tagged(v,'button');
  t.prove('Exactly the motion control and the orbit link start hidden, which the flight and the entry script show, so no button without a script is visible',
    bool(sameList(closed.map(d=>literalOf(d.node.attrs.class)),['orbit-controls','orbit-preview'])&&closed.every(d=>d.node.attrs.hidden.code==='true')&&
      buttons.length===1&&buttons.every(d=>d.around.some(hidden)&&literalOf(d.node.attrs.type)==='button')&&tagged(v,'a').every(d=>'href' in d.node.attrs)));
  const motion=buttons[0]?.node,moving=one(fn(flight,'pause'),ts.isConditionalExpression,'motion label').whenFalse.text;
  const icon=name=>polygons(literalOf(only(classed(v,name))?.node.attrs.d)),bars=icon('hold'),triangle=icon('play');
  const upright=p=>p.length===4&&new Set(p.map(q=>q[0])).size===2&&new Set(p.map(q=>q[1])).size===2;
  t.prove('The motion button starts with the label of a moving station, and shows two bars to pause it and a triangle to play it',
    bool(literalOf(motion?.attrs['aria-label'])===moving&&bars.length===2&&bars.every(upright)&&sameList(bars.map(p=>p.map(q=>q[1])),[bars[0],bars[0]].map(p=>p.map(q=>q[1])))&&
      triangle.length===1&&triangle[0].length===3&&triangle[0][0][0]===triangle[0][1][0]&&triangle[0][2][0]>triangle[0][0][0]&&
      css.some(r=>r.selector==='.orbit-controls .motion:not([data-paused]) .play, .motion[data-paused] .hold'&&r.set.display==='none')));
  const stage=only(classed(v,'arrival-art'))?.node.kids??[];
  t.prove('The stage is drawn from the poster up: the live view, the shade, the pins and the tools follow it, and no style changes that order',
    bool(stage.length===5&&stage[0].name==='approach'&&stage[1].tag==='div'&&stage[1].kids.length===1&&stage[1].kids[0].tag==='canvas'&&stage[2].tag==='div'&&stage[3].name==='pins'&&stage[4].tag==='div'&&
      sameList([1,2,4].map(i=>literalOf(stage[i].attrs.class)),['orbital','sky-fade','orbit-tools'])&&
      !css.some(r=>'z-index' in r.set&&r.each.some(s=>/\.(?:orbit-picture|orbital|sky-fade|orbit-links|orbit-link|orbit-tools)$/.test(s)))));
  const exit=only(classed(v,'orbit-exit'))?.node,orbit=only(classed(v,'orbit-preview'))?.node,enter=only(classed(v,'launch'))?.node;
  t.prove('The way out of the live view has the words and title of the button that leaves the station',
    bool(leave.attrs.title!==undefined&&literalOf(exit?.attrs.title)===leave.attrs.title&&words(exit)===shown(leave).trim()));
  const known=compared(script,'view'),request=n=>{const u=/^\/\?view=(\w+)$/.exec(literalOf(n?.attrs.href)??'');return u?.[1];};
  t.prove('The three view links ask for the reading page, the orbit and the station by the names that the page shell compares',
    bool(request(exit)==='read'&&request(orbit)==='orbit'&&request(enter)==='3d'&&sameList([...known].sort(),['3d','orbit','read'])));
  t.prove('Enter station opens the lobby as the lobby pin does, and docks there first when the station flies',
    bool(literalOf(enter?.attrs.href)===roomLink('lobby')&&literalOf(enter?.attrs['data-dock'])==='lobby'&&words(enter).trim()==='Enter station'));
  const pilot=site.load(DATA).homeSelection(PROJECTS,POSTS).pilot;
  const page=dom(site.html(()=>site.load(HOME).introduction(PROFILE,'/resume/cv.pdf',pilot))),root=page?select(page,'[data-orbit]')[0]:undefined;
  const starts={document:page,root,box:root,controls:root?select(root,'.orbit-controls')[0]:undefined,"root?.closest('.approach')":root?closest(root,'.approach'):undefined};
  const calls=[...lookups(fn(main,'approach')),...lookups(fn(flight,'sky')),...lookups(fn(flight,'fly'))].filter(l=>l.on!=='host');
  const hits=l=>!starts[l.on]?[]:l.how==='closest'?[closest(starts[l.on],l.selector)].filter(Boolean):select(starts[l.on],l.selector);
  const several={'.orbit-link':PINS.length,'a[data-dock]':PINS.length+1};
  t.prove('The flight and the entry script find every element that they look for on the stage, each of the kind that they expect',
    bool(calls.length>=10&&calls.every(l=>hits(l).length===(several[l.selector]??1))&&
      calls.filter(l=>['.skip-ahead','.inspect-link','.orbit-link','.orbit-preview'].includes(l.selector)).flatMap(hits).every(n=>n.tag==='a')));
  t.prove('Every class of the introduction has a rule in the landing style sheet',styledClasses(css,v));
  const svg=(attrs,...paths)=>N('svg',{...attrs,fill:'currentColor','aria-hidden':'true'},paths.map(p=>N('path',p)));
  t.prove('The introduction is the stage and the text with these links and labels, in this order and nothing else',sameTree(v,
    N('section',{class:'approach','aria-labelledby':'pilot-name'},
      N('div',{class:'arrival-art','data-orbit':''},P('approach'),N('div',{class:'orbital','aria-hidden':'true'},N('canvas')),N('div',{class:'sky-fade'}),P('pins'),
        N('div',{class:'orbit-tools'},
          N('div',{class:'orbit-controls',hidden:true},N('span',{},'Drag to orbit'),
            N('button',{class:'motion',type:'button','aria-label':'Pause station movement'},
              svg({viewBox:'0 0 20 20',width:'18',height:'18'},{class:'hold',d:HOLD},{class:'play',d:START}))),
          N('a',{class:'orbit-exit',href:'/?view=read',title:'Switch to the standard page'},'2D view'),
          N('a',{class:'orbit-preview',href:'/?view=orbit',hidden:true},P('cube'),' Orbit in 3D'))),
      N('div',{class:'arrival-copy'},N('p',{class:'eyeline'},HEAD),N('h1',{id:'pilot-name'},NAME),N('p',{class:'opening'},TAG),
        N('div',{class:'home-actions'},N('a',{class:'launch',href:'/?view=3d','data-dock':'lobby'},P('cube'),' Enter station'),
          N('a',{class:'skip-ahead',href:'/#projects'},'See my work ',P('arrow','down'))),
        N('div',{class:'credentials'},
          when(studied,N('span',{class:'play-pilot'},N('a',{class:'pilot-article',href:PATH},'Read the robot study ',P('arrow')),
            N('a',{class:'inspect-link',href:URL_,'aria-label':tpl('Try the robot demo — ',ACTION)},svg({width:'13',height:'14',viewBox:'0 0 12 13'},{d:PLAY}),'Try the robot demo'))),
          when(RESUME.truthy,N('a',{href:RESUME},'Résumé ',P('arrow','out'))))))));
  const seen=[],runs=[null,STUDY].flatMap(study=>[null,'',CV].map(cvPath=>[FACE,cvPath,study])).concat([[BLANK,CV,STUDY],[{name:FACE.name},null,null]]);
  for(const [face,cvPath,study] of runs){
    const rec=recorder(site,['approach','arrow','cube']);
    const shot=stubbed(site,{[APPROACH]:rec.fns},()=>dom(site.html(()=>site.load(HOME).introduction(face,cvPath,study))));
    const c={...ctx,nameOf:()=>'#study',calls:rec.calls,inner:{pins:dom(site.html(()=>site.load(HOME).pins()))?.kids[0]}};
    const {premise,inputs}=scenario(c,[[HEAD,face.headline],[NAME,face.name],[TAG,face.tagline],[RESUME,cvPath],[PILOT,study],
      ...(study?[[PATH,study.path],[URL_,study.url],[ACTION,study.action]]:[])]);
    seen.push(implies(premise,shot?observed([v],shot.kids,{...c,inputs}):'false'));
  }
  t.prove('Rendering the introduction with and without a study, a résumé and the texts of the profile gives the translated markup',and(...seen));
  t.facts={lookups:calls,study:pilot,renderings:seen.length};
  source.account(t,m,'introduction','body',{notes:'The returned JSX is translated from the source: the three texts of the profile are identity codes that may be absent or empty, the strings of the study are identity codes, resume is a string or null whose empty string counts as absent, and pilot is null or a study. '+
    replayNote+SITE_NOTE+PARTS_NOTE+'homeSelection of data.ts gives a pilot with path, url and action for the robot project, or null without it (proofs/publishedFacts.mjs); the rendered pilot of the shipped projects is one. '+
    'pins is proved by hom-pins. The scripts are read for their lookups and labels, not run: approach of main.js is proved by the approach theories.'});
  return t;
}
export const homeIntroduction=source=>introductionModel(source,siteView(source));

const CARD_SIZES='(max-width: 760px) 90vw, min(28vw, 513px)';
const WORK={title:'  The "Rover" & <b>Co</b> $&  ',alt:' A <i>view</i> ',result:'  Up 26.9%…  ',image:' Rover ',url:' /portfolio/Rover "1"/ ',inspect:' /P?a=1&model=R '};
const workEnv=(ctx,w)=>({'work.url':lit(ctx,w.url),'work.image':lit(ctx,w.image),'work.alt':lit(ctx,w.alt),'work.title':lit(ctx,w.title),'work.result':lit(ctx,w.result),
  'work.inspect':w.inspect===null?NONE:lit(ctx,w.inspect)});
function selectedModel(source,site){
  const t=new Theory('hom-selected','Card of a featured project: page link, picture, title, result and 3D link');
  const m=fn(source.tree(HOME),'selected'),body=result(m),ctx={...translation(t),parts:['photo','arrow','cube']};
  source.review('Landing page project card',[m],D.selected,[body]);
  const URL_=word(t,'pageUrl'),IMAGE=word(t,'pictureName'),ALT=word(t,'pictureText'),TITLE=word(t,'title'),RESULT=word(t,'result'),INSPECT=optional(t,'inspect');
  const v=translated(body,{'work.url':URL_,'work.image':IMAGE,'work.alt':ALT,'work.title':TITLE,'work.result':RESULT,'work.inspect':INSPECT},ctx);
  const N=(...xs)=>node(ctx,...xs),P=(...xs)=>part(ctx,...xs),css=sheet(source,'home.css');
  const [card,...others]=v.sort==='Node'?v.kids:[],link=only(tagged(v,'a').filter(d=>d.node.attrs.href===INSPECT));
  t.prove('A card is a list item whose first link opens the project page and shows the picture with its description, the title and the result in this order',
    both(bool(v.tag==='li'&&card?.tag==='a'&&card.kids.length===3&&others.length===1),is(card?.attrs?.href,URL_),is(card?.kids?.[0]?.args?.[0],IMAGE),is(card?.kids?.[0]?.args?.[1],ALT),
      is(card?.kids?.[1],N('h3',{},TITLE,P('arrow','out'))),is(card?.kids?.[2],N('p',{},RESULT))));
  t.prove('The 3D link appears exactly when the project has a model to inspect, and opens it',both(bool(tagged(v,'a').length===2),link?eq(link.cond,INSPECT.truthy):'false'));
  const label=link?.node.attrs['aria-label'],visible=words(link?.node).trim();
  t.prove('The 3D link is named by its visible words followed by the title of the project',
    both(bool(visible.length>0&&label?.sort==='Template'&&label.parts[0]===visible+' — '),is(label,tpl('Inspect in 3D — ',TITLE))));
  t.prove('The entry script and the style sheet find the 3D link by its class, and the style sheet shows it only while the page can open 3D',
    bool(literalOf(link?.node.attrs.class)==='inspect-link'&&lookups(fn(source.tree(MAIN),'approach')).some(l=>l.selector==='.inspect-link')&&
      declared(css,'.project-deck li .inspect-link','display')==='none'&&declared(css,'html[data-inspect] .project-deck .inspect-link','display')==='inline-flex'));
  t.prove('A card is the page link and the 3D link with these parts and nothing else',sameTree(v,N('li',{},
    N('a',{href:URL_},P('photo',IMAGE,ALT,CARD_SIZES),N('h3',{},TITLE,P('arrow','out')),N('p',{},RESULT)),
    when(INSPECT.truthy,N('a',{class:'inspect-link',href:INSPECT,'aria-label':tpl('Inspect in 3D — ',TITLE)},P('cube'),' Inspect in 3D')))));
  const seen=[];
  for(const inspect of [null,'',WORK.inspect]){
    const rec=recorder(site,['viewOf','arrow','cube']),w={...WORK,inspect};
    const shot=stubbed(site,{[APPROACH]:rec.fns},()=>dom(site.html(()=>site.load(HOME).selected(w))));
    const c={...ctx,calls:rec.calls.map(k=>k.name==='viewOf'?{...k,name:'photo'}:k)};
    const {premise,inputs}=scenario(c,[[URL_,w.url],[IMAGE,w.image],[ALT,w.alt],[TITLE,w.title],[RESULT,w.result],[INSPECT,inspect]]);
    seen.push(implies(premise,shot?observed([v],shot.kids,{...c,inputs}):'false'));
  }
  t.prove('Rendering a card with and without a model gives the translated markup',and(...seen));
  source.account(t,m,'selected','body',{notes:'The returned JSX is translated from the source: the strings of a featured project are identity codes and inspect is a string or null whose empty string counts as absent. '+
    replayNote+SITE_NOTE+PARTS_NOTE+'photo is viewOf of approach.tsx. hom-sizes compares the hint with the card width that home.css gives, for windows of at least 240 px and scroll bars of up to 17 px. homeSelection of data.ts gives each card the fields url, image, alt, title, result and inspect (proofs/publishedFacts.mjs).'});
  return t;
}
export const homeSelected=source=>selectedModel(source,siteView(source));

const POST={slug:' A/b "c" ',title:'  On <b>GB10</b> & $&  ',published:' 2026-12-15 ',minutes:13};
const dateOf=d=>'  <'+d+'> Day ';
const rowEnv=(ctx,p)=>({'post.slug':lit(ctx,p.slug),'post.published':lit(ctx,p.published),'humanDate(post.published)':lit(ctx,dateOf(p.published)),'post.minutes':{sort:'Int',code:String(p.minutes)},'post.title':lit(ctx,p.title)});
const headings=root=>elementsOf(root).filter(n=>/^h[1-6]$/.test(n.tag)).map(n=>Number(n.tag[1]));
function homeModel(source,site){
  const t=new Theory('hom-home','Landing page: introduction, featured projects, recent posts, station design and contact');
  const tree=source.tree(HOME),m=fn(tree,'home'),body=result(m),row=mapped(m,'recent','post row'),item=result(row),ctx={...translation(t),parts:['introduction','photo','arrow']};
  const choice=one(m.body.statements[0],n=>ts.isCallExpression(n)&&n.expression.getText()==='homeSelection','page selection');
  source.review('Landing page',[m],D.home,[choice,body]);
  source.review('Landing page post row',[row],D.row,[item]);
  const FACE_=Id(t.int('profile')),RESUME=optional(t,'resume'),PILOT=Id(t.int('study')),INVITE=optional(t,'invitation');
  const SHOWN=t.int('featuredCount'),NOTES=t.int('recentCount');
  t.assume(op('>=',SHOWN,0),op('>=',NOTES,0),not(eq(FACE_.code,0)));
  const FEATURED={sort:'Seq',name:'featured'},RECENT={sort:'Seq',name:'recent'};
  const v=translated(body,{profile:FACE_,resume:RESUME,pilot:PILOT,featured:FEATURED,recent:RECENT,'featured.length':num(SHOWN),'recent.length':num(NOTES),'profile.contact_invitation':INVITE},ctx);
  const N=(...xs)=>node(ctx,...xs),P=(...xs)=>part(ctx,...xs),some_=op('>',SHOWN,0),wrote=op('>',NOTES,0);
  const css=sheet(source,'home.css'),content=contentOf(source),{roomCodes}=site.load(LOCATIONS),{share}=site.load('src/pages/site/share.ts');
  const byId=id=>only(drawn(v).filter(d=>d.node.sort==='Node'&&literalOf(d.node.attrs.id)===id));
  const deck=byId('projects'),notes=byId('writing');
  const shelf=v.sort==='Node'?v.kids:[],sections=shelf[1]?.sort==='Node'?shelf[1].kids:[],plan=sections[2],outro=sections[3];
  const gap=k=>sections[k]?.sort==='Choice'?implies(not(sections[k].cond),empty(sections[k].no)):'false';
  t.prove('The project deck appears exactly when a project is featured, and the writing section exactly when there is a recent post, and otherwise nothing stands in their place',
    both(deck?eq(deck.cond,some_):'false',notes?eq(notes.cond,wrote):'false',gap(0),gap(1)));
  t.prove('The introduction comes first, then the projects, the writing, the station design and the contact section',
    bool(shelf.length===2&&shelf[0].sort==='Part'&&shelf[0].name==='introduction'&&sections.length===4&&sections[0].yes===deck?.node&&sections[1].yes===notes?.node&&deck!==undefined&&notes!==undefined&&
      literalOf(plan.attrs?.class)==='sketchbook'&&literalOf(outro.attrs?.class)==='outro'));
  t.prove('The introduction receives the profile, the résumé address and the selected study unchanged',is(shelf[0],P('introduction',FACE_,RESUME,PILOT)));
  const lists=tagged(v,'ol').map(d=>d.node.kids);
  t.prove('The deck lists the featured projects with the project card, and the writing section the recent posts with the post row',
    both(bool(lists.length===2&&lists.every(k=>k.length===1)),is(lists[0]?.[0],list(FEATURED,'selected')),is(lists[1]?.[0],list(RECENT,row)),
      bool(tagged(v,'ol')[0]?.around.includes(deck?.node)&&tagged(v,'ol')[1]?.around.includes(notes?.node))));
  const eyeline=n=>words(n?.sort==='Node'?drawn(n).find(d=>literalOf(d.node.attrs?.class)==='eyeline')?.node:undefined);
  const door=id=>roomCodes[id][0]+' / '+roomCodes[id][1],nav=dom(site.html(()=>site.load('src/pages/site/reader-nav.tsx').readerNav(PROFILE,'/')));
  const plans=nav?select(nav,'a').find(a=>a.attrs.href==='/station/'):undefined;
  t.prove('The label of each section is the code and name of its room, and the design study has the code of the menu and the tag of its link preview',
    bool(eyeline(deck?.node)===door('projects')&&eyeline(notes?.node)===door('writing')&&eyeline(outro)===door('comms')&&
      plans!==undefined&&eyeline(plan)===shown(select(plans,'b')[0])+' / '+share('/station/','','').tag));
  const picture=n=>n?.sort==='Node'?drawn(n).filter(d=>d.node.sort==='Part'&&d.node.name==='photo').map(d=>literalOf(d.node.args[0])):[];
  t.prove('The writing and design sections show the picture of the link preview of the page that they open',
    bool(sameList(picture(notes?.node),[share('/blog/','','').scene])&&sameList(picture(plan),[share('/station/','','').scene])));
  t.prove('The writing section has the title of the library page',bool(words(notes?.node&&drawn(notes.node).find(d=>d.node.tag==='h2')?.node)===content.rooms.writing.headline.join(' ')));
  const SLUG=word(t,'postSlug'),DAY=word(t,'postDay'),DATE=word(t,'postDate'),TITLE=word(t,'postTitle'),MINUTES={sort:'Int',code:t.int('postMinutes')};
  const r=translated(item,{'post.slug':SLUG,'post.published':DAY,'humanDate(post.published)':DATE,'post.minutes':MINUTES,'post.title':TITLE},ctx);
  t.prove('A post row is one link to the page of the post with its date, its reading time in minutes and its title, in this order',sameTree(r,N('li',{},
    N('a',{href:tpl('/blog/',SLUG,'/')},N('div',{},N('time',{datetime:DAY},DATE),N('span',{},MINUTES,' min')),N('h3',{},TITLE,' ',P('arrow','out'))))));
  t.prove('Every class of the page has a rule in the landing style sheet, which selects the page by its id and class',
    both(styledClasses(css,v),bool(literalOf(v.attrs?.id)==='page'&&css.some(x=>x.selector==='html:not(.station) #page.home')&&source.read(MAIN).includes("document.getElementById('page')"))));
  const study=PROFILE.timeline.filter(e=>e.kind==='education'&&e.is_current),job=PROFILE.timeline.filter(e=>e.kind==='work').sort((a,b)=>(a.end_date??'9')<(b.end_date??'9')?1:-1)[0];
  const paragraphs=outro?.sort==='Node'?drawn(outro).filter(d=>d.node.tag==='p').map(d=>d.node):[],said=words(paragraphs[1]);
  t.prove('The contact section names the current degree and university and the last employer of the shipped profile',
    bool(study.length===1&&job!==undefined&&said==='M.S. Engineering student at San José State. Previously a field engineer at Canonical.'&&
      study[0].title.startsWith('M.S. Engineering')&&study[0].organization.startsWith('San José State')&&job.end_date!==null&&job.org_short==='Canonical'&&/^Field .*Engineer/.test(job.title)));
  t.prove('The contact section shows the contact invitation of the profile, unchanged, after that sentence',
    both(bool(paragraphs.length===3),is(paragraphs[2],N('p',{},INVITE))));
  const head=(code,name)=>N('p',{class:'eyeline'},code+' ',N('i',{},'/'),' '+name);
  t.prove('The page is these sections with these headings, links and pictures, in this order and nothing else',sameTree(v,
    N('main',{id:'page',class:'home'},P('introduction',FACE_,RESUME,PILOT),
      N('div',{class:'library'},
        when(some_,N('section',{id:'projects',class:'project-deck'},head('A02','Fabrication bay'),
          N('div',{class:'shelf-title'},N('h2',{},'Selected projects'),N('a',{href:'/portfolio/'},'All projects ',P('arrow'))),N('ol',{},list(FEATURED,'selected')))),
        when(wrote,N('section',{class:'dispatches',id:'writing'},
          N('div',{},head('A03','Library'),N('h2',{},'Field notes'),N('a',{href:'/blog/'},'All writing ',P('arrow')),
            P('photo','writing','The station library overlooking Earth.','(max-width: 760px) 90vw, 32vw')),
          N('ol',{},list(RECENT,row)))),
        N('section',{class:'sketchbook'},N('a',{href:'/station/'},P('photo','sight','Close view of a wheel and its attached laboratory.','(max-width: 760px) 90vw, 44vw'),
          N('div',{},head('AR','Design study'),N('h2',{},'How the station works'),
            N('p',{},'Follow a crew from dock to lab, see how the wheels create artificial gravity, and open the drawings behind these rooms.'),
            N('span',{class:'learn'},'Explore the design ',P('arrow'))))),
        N('footer',{class:'outro'},
          N('div',{},head('B03','Communications'),N('h2',{},'Get in touch'),N('p',{},'M.S. Engineering student at San José State. Previously a field engineer at Canonical.'),
            N('p',{},INVITE),N('a',{class:'launch',href:'/contact/'},'Contact me ',P('arrow'))),
          N('nav',{'aria-label':'More about me'},N('a',{href:'/about/'},'About me ',P('arrow')),N('a',{href:'/experience/'},'Experience ',P('arrow')),N('a',{href:'/feed.xml'},'RSS ',P('arrow','out'))))))));
  const works=[WORK,{...WORK,title:' B&b ',url:' /b/ ',image:'b',alt:'B',result:' two ',inspect:null},{...WORK,title:'c',url:'/C/',image:'C ',alt:' c',result:'Three',inspect:''}];
  const written=[POST,{...POST,slug:'b',title:' b ',published:'2026-01-02',minutes:0},{...POST,slug:'C',title:'c',published:'2025-12-31',minutes:1},{...POST,slug:'d',title:'D ',published:'2024-02-29',minutes:120}];
  const seen=[],given=[];
  const show=(featured,recent,study_,cvPath,face)=>{
    const rec=recorder(site,['approach','viewOf','arrow','cube']),projects=[{slug:'one'}],posts=[{slug:'two'}];
    const [shot,intro]=stubbed(site,{[APPROACH]:rec.fns,[DATA]:{homeSelection:(...a)=>{given.push(a.length===2&&a[0]===projects&&a[1]===posts);return {featured,recent,pilot:study_};},humanDate:dateOf}},
      ()=>[()=>site.load(HOME).home(face,projects,posts,cvPath),()=>site.load(HOME).introduction(face,cvPath,study_)].map(f=>dom(site.html(f))));
    const selectedBody=result(fn(tree,'selected')),c={...ctx,parts:['photo','arrow','cube','introduction'],nameOf:x=>x===face?'#profile':'#study',
      calls:rec.calls.map(k=>k.name==='viewOf'?{...k,name:'photo'}:k),inner:{introduction:intro?.kids[0]}};
    c.items=l=>l.seq===FEATURED?featured.map(w=>translated(selectedBody,workEnv(c,w),c)):recent.map(p=>translated(item,rowEnv(c,p),c));
    const {premise,inputs}=scenario(c,[[FACE_,face],[RESUME,cvPath],[PILOT,study_],[{sort:'Int',code:SHOWN},featured.length],[{sort:'Int',code:NOTES},recent.length],[INVITE,face.contact_invitation]]);
    seen.push(implies(premise,shot?observed([v],shot.kids,{...c,inputs}):'false'));
  };
  for(const [a,b] of [[0,0],[0,1],[1,0],[3,4]])show(works.slice(0,a),written.slice(0,b),a?STUDY:null,b?CV:null,FACE);
  show(works.slice(1).reverse(),written.slice(1).reverse(),STUDY,'',{...FACE,contact_invitation:undefined});
  t.prove('The selection is made from the given projects and posts, in this order of arguments',bool(given.length>0&&given.every(Boolean)));
  t.prove('Rendering the page with none, one and several projects and posts gives the translated markup with every item in the given order',and(...seen));
  const shippedPage=dom(site.html(()=>site.load(HOME).home(PROFILE,PROJECTS,POSTS,'/resume/cv.pdf'))),levels=headings(shippedPage);
  t.prove('The headings of the shipped page start with the only first-level heading and skip no level',
    bool(levels[0]===1&&levels.filter(x=>x===1).length===1&&levels.every((x,i)=>i===0||x<=levels[i-1]+1)));
  const test=siteTest(source,site);
  t.prove('The page passes the test of the site for three projects, five posts, no résumé and no project',bool(test.failed===0&&test.checks>=20));
  t.goal('Without a featured project the link to the work section has no target on the page',and(eq(SHOWN,0),deck?not(deck.cond):'true'),'sat','boundary');
  t.facts={headings:levels,siteTest:test,renderings:seen.length,study:study.map(e=>e.title+', '+e.organization),lastEmployer:job.org_short};
  const sentence=replayNote+SITE_NOTE+PARTS_NOTE+'homeSelection of data.ts returns the lists featured and recent and a pilot or null, and humanDate a date text (proofs/publishedFacts.mjs). ';
  source.account(t,m,'home','body',{notes:'The returned JSX is translated from the source: the lengths of both lists are arbitrary integers from zero, resume and the invitation are strings or absent, and pilot is null or a study. '+sentence+
    'List items are compared for lists of up to three projects and four posts, because map calls the item function once per entry in order. introduction and selected are proved by hom-introduction and hom-selected.'});
  source.account(t,row,'home post row','body',{notes:'The returned JSX is translated from the source: the strings of a post are identity codes and minutes is an integer. '+sentence});
  return t;
}
function siteTest(source,site){
  const path='src/pages/site/reading.test.ts',title='HTML and Markdown share project outcomes, exhibit links and the four most recent notes';
  const call=one(parse(path,source.read(path)),n=>ts.isCallExpression(n)&&n.expression.getText()==='test'&&n.arguments[0]?.text===title,'site test');
  const wrap=n=>({attrs:n.attrs,text:()=>shown(n),list:(tag=null,cls=null)=>elementsOf(n).filter(x=>(tag===null||x.tag===tag)&&(cls===null||classesOf(x).includes(cls))).map(wrap),
    one(tag,cls){const found=this.list(tag,cls);if(found.length!==1)throw new Error('Expected one '+tag);return found[0];}});
  let checks=0,failed=0;
  const check=ok=>{checks++;if(!ok)failed++;};
  const expect=x=>({toBe:y=>check(Object.is(x,y)),toContain:y=>check(typeof x==='string'&&typeof y==='string'&&x.includes(y)),toHaveLength:n=>check(x?.length===n),
    not:{toContain:y=>check(typeof x==='string'&&!x.includes(y))}});
  const {html}=site.load('src/pages/site/article.tsx');
  class Tree{constructor(markup){this.root=wrap(dom(markup));}}
  try{
    const {run}=fragment([parse('reading-case.ts','const run = '+call.arguments[1].getText()+';')],['run'],
      {read:()=>JSON.stringify(PROFILE),Tree,html,home:site.load(HOME).home,homeText:site.load(READING).homeText,SITE:site.load(PATHS).SITE,expect});
    run();
  }catch{failed++;}
  return {checks,failed};
}
export const homeLanding=source=>homeModel(source,siteView(source));

const fileOf=path=>path.endsWith('/')?path.slice(1)+'index.html':path.slice(1);
function linksModel(source,site,pages){
  const t=new Theory('hom-links','Addresses of the landing page: generated pages, sections, views and files');
  const cv=site.load(EXTRAS).resume(PROFILE),resume=cv&&'/resume/'+cv[0];
  const files=new Set(pages?pages.build.outputs.keys():[...orderedRoutes({posts:POSTS,projects:PROJECTS}).map(fileOf),'feed.xml',...(cv?['resume/'+cv[0]]:[])]);
  const page=dom(site.html(()=>site.load(HOME).home(PROFILE,PROJECTS,POSTS,resume))),anchors=page?select(page,'a'):[];
  const {roomCodes,linkedModel,exhibits}=fragment(source.tree(LOCATIONS).statements,['roomCodes','linkedModel','exhibits'],{URLSearchParams}),views=compared(shellScript(source),'view');
  const base='https://station.test/',at=a=>{try{return new URL(a.attrs.href,base);}catch{return new URL('elsewhere:');}},urls=anchors.map(at);
  t.prove('Every link of the landing page opens a page or a file that the generator writes',
    bool(urls.length>0&&urls.every(u=>u.origin===new URL(base).origin&&files.has(fileOf(u.pathname)))));
  const ids=page?elementsOf(page).filter(n=>'id' in n.attrs).map(n=>n.attrs.id):[],marks=urls.filter(u=>u.hash);
  const jump=all(fn(source.tree(MAIN),'approach'),ts.isStringLiteral).map(n=>n.text).filter(s=>/^#[a-z]+$/.test(s));
  t.prove('The link to a section names one element of the page, the same as the address that the entry script gives it, and no two elements share an id',
    bool(marks.length===1&&marks[0].pathname==='/'&&ids.includes(marks[0].hash.slice(1))&&sameList(jump,[marks[0].hash])&&new Set(ids).size===ids.length));
  const asked=urls.filter(u=>u.search);
  t.prove('A link with a request names a view that the page shell compares, and a model link names the exhibit that the station opens for it',
    bool(asked.length>0&&asked.every(u=>views.has(u.searchParams.get('view'))&&[...u.searchParams.keys()].every(k=>['view','model','try'].includes(k))&&
      (!u.searchParams.has('model')||u.searchParams.get('view')==='3d'&&linkedModel(u.pathname,u.search)===u.searchParams.get('model')&&Object.hasOwn(exhibits,u.searchParams.get('model'))))));
  const plain=anchors.filter((a,i)=>!urls[i].search&&!urls[i].hash),paths=plain.map(a=>at(a).pathname);
  t.prove('A reader without scripts reaches every main section of the site from the page',bool(top.filter(r=>r!=='/').every(r=>paths.includes(r))));
  const named=Object.values(roomCodes).filter(c=>c[3]).map(([,,label,path])=>[paths.indexOf('/'+path+'/'),label]);
  t.prove('Each plain link to the page of a room contains the menu name of that room',
    bool(named.length===5&&named.every(([i,label])=>i>=0&&paths.filter(p=>p===paths[i]).length===1&&shown(plain[i]).toLowerCase().includes(label.toLowerCase().split(' ')[0]))));
  const chosen=site.load(DATA).homeSelection(PROJECTS,POSTS),order=[...chosen.featured.map(w=>w.url),'/portfolio/'],cards=paths.filter(p=>p.startsWith('/portfolio/'));
  t.prove('The cards and rows link the featured projects in their order and the four latest posts from the newest, after the project of the robot study',
    bool(chosen.pilot!==null&&chosen.recent.length===4&&POSTS.every((p,i)=>i===0||p.published<=POSTS[i-1].published)&&sameList([...cards].sort(),[chosen.pilot.path,...order].sort())&&cards[0]===chosen.pilot.path&&
      sameList(cards.slice(2),order.slice(0,-1))&&cards[1]==='/portfolio/'&&sameList(paths.filter(p=>p.startsWith('/blog/')),['/blog/',...POSTS.slice(0,4).map(p=>'/blog/'+p.slug+'/')])));
  t.prove('The résumé link names the generated file, and the feed link the generated feed',
    bool(cv!==null&&plain.some(a=>at(a).pathname===resume&&shown(a).startsWith('Résumé'))&&plain.some(a=>at(a).pathname==='/feed.xml'&&shown(a).startsWith('RSS'))));
  if(pages){
    const made=select(asDom(pages.build.pages.get('/').document),'main')[0];
    t.prove('The generated landing page is this rendering of the shipped profile, projects, posts and résumé',bool(page!==undefined&&sameDom(made,page.kids[0])));
  }
  t.facts={links:anchors.map(a=>a.attrs.href)};
  return t;
}
export const homeLinks=source=>linksModel(source,siteView(source));

const sizesIn=(root,selector)=>{const s=[...new Set(select(root,selector).flatMap(p=>[...select(p,'source[sizes]'),...select(p,'img')]).map(n=>n.attrs.sizes))];return s.length===1?s[0]:undefined;};
function deckSizesModel(source,site){
  const t=new Theory('hom-sizes','Sizes hints of the landing page pictures against their drawn width','QF_LRA');
  const css=sheet(source,'home.css'),W=t.real('windowWidth'),P=t.real('pageWidth'),view=viewport(t,W,t.real('windowHeight'));
  t.assume(le('240.0',W),le(P,W),le(sub(W,'17.0'),P));
  pinned(source,'src/styles/home.css',['.library { padding: 0 var(--margin); }','.library picture { display: block; aspect-ratio: 16/9;','.library picture img { display: block; width: 100%; height: 100%; object-fit: cover;']);
  const margin=length(declared(css,'html:not(.station) body:has(.home)','--margin'),view);
  const inner=t.real('contentWidth',sub(min(P,length(declared(css,'html:not(.station) #page.home','max-width'),view)),mul('2.0',margin)));
  const cell=selector=>{
    const of=at=>track(declared(css,selector,'grid-template-columns',at)??'1fr',length(declared(css,selector,'gap',at)??'0px',{...view,base:inner}),inner);
    return op('ite',media(PHONE.slice(7),view),of(PHONE),of(''));
  };
  const page=dom(site.html(()=>site.load(HOME).home(PROFILE,PROJECTS,POSTS,null)));
  const of=(name,selector,grid)=>[t.real(name+'Hint',hint(sizesIn(page,selector),view)),t.real(name+'Drawn',cell(grid))];
  const [card,cardDrawn]=of('card','.project-deck li picture','.project-deck ol'),[room,roomDrawn]=of('library','.dispatches picture','.dispatches');
  const [plan,planDrawn]=of('design','.sketchbook picture','.sketchbook a');
  t.prove('The hint of a project card covers its drawn width on every window at least 240 px wide',le(cardDrawn,card));
  t.prove('The hints of the library picture and the design picture cover their drawn width on every window at least 240 px wide',and(le(roomDrawn,room),le(planDrawn,plan)));
  t.prove('With overlay scroll bars no hint exceeds the drawn width by more than 15 percent on windows from 320 px to 1,840 px',
    implies(and(eq(P,W),le('320.0',W),le(W,'1840.0')),and(...[[card,cardDrawn],[room,roomDrawn],[plan,planDrawn]].map(([h,d])=>le(h,mul('1.15',d))))));
  const files=shipped(source,'public/arrival'),lists=select(page,'.project-deck li picture').flatMap(p=>[...select(p,'source[sizes]'),...select(p,'img')]).map(n=>n.attrs.srcset);
  const offers=lists.length===6&&lists.every(l=>honest(files,l)&&sameList(candidates(l).map(c=>c.width),LIST));
  t.prove('Each of the three project cards offers shipped files of 640, 960 and 1,440 px in both formats',bool(offers));
  t.prove('At two pixels per CSS pixel the hint of a project card asks for a file that is at least as wide as the drawn picture',and(bool(offers),le(mul('2.0',card),'1440.0'),le(mul('2.0',cardDrawn),op('ite',le(mul('2.0',card),'640.0'),'640.0',op('ite',le(mul('2.0',card),'960.0'),'960.0','1440.0')))));
  t.facts={hints:{card:sizesIn(page,'.project-deck li picture'),library:sizesIn(page,'.dispatches picture'),design:sizesIn(page,'.sketchbook picture')}};
  return t;
}
export const homeSizes=source=>deckSizesModel(source,siteView(source));

const ROOMS=['lobby','about','projects','experience','writing','comms'],KINDS=['post','blog','project','portfolio','page'];
const listed=(a,b)=>sameList([...a].sort(),[...b].sort());
function generatedViews(source){
  const pages=source.tree(PAGES),made=all(pages,n=>ts.isCallExpression(n)&&n.expression.getText()==='pageView').map(n=>ts.isStringLiteral(n.arguments[0])?n.arguments[0].text:'\0');
  return {single:made,views:[...made.map(slug=>({kind:'page',slug})),{kind:'blog'},{kind:'portfolio'},...POSTS.map(p=>({kind:'post',slug:p.slug})),...PROJECTS.map(p=>({kind:'project',slug:p.slug}))]};
}
function roomModel(source,site){
  const t=new Theory('hom-room','Room picture of every kind of generated page');
  const tree=source.tree(ARRIVAL),m=fn(tree,'arrivalRoom');
  pinImports(source,tree,'Arrival picture imports',D.arrivalImports);
  source.review('Room of a page',[m],D.room,[m.body]);
  const codes=new Map(),code=s=>{if(!codes.has(s))codes.set(s,codes.size+1);return codes.get(s);};
  [...KINDS,...ROOMS,'contact'].forEach(code);
  const kind=t.int('viewKind'),slug=t.int('viewSlug'),a=k=>eq(kind,code(k)),called=s=>eq(slug,code(s));
  t.assume(or(...KINDS.map(a)));
  const env={'view.kind':num(kind),'view.slug':num(slug),null:num(0)};
  for(const s of all(m,ts.isStringLiteral))env[s.getText()]=num(code(s.text));
  let room;
  try{room=decisions(t,m.body,env,'room');}catch{room=t.int('unreadRoom');}
  const shows=r=>eq(room,r===null?0:code(r));
  t.prove('A project page and a post page have no room picture, and every other page has one',eq(shows(null),or(a('project'),a('post'))));
  t.prove('The project list shows the fabrication bay and the post list the library, and no other page shows them',and(eq(shows('projects'),a('portfolio')),eq(shows('writing'),a('blog'))));
  t.prove('Among the single pages, contact shows comms, experience shows navigation and every other one the observation lounge',
    and(eq(shows('comms'),and(a('page'),called('contact'))),eq(shows('experience'),and(a('page'),called('experience'))),
      eq(shows('about'),and(a('page'),not(called('contact')),not(called('experience'))))));
  t.prove('No article page shows the lobby, which belongs to the landing page',not(shows('lobby')));
  const types=source.tree(TYPES),alias=name=>one(types,n=>ts.isTypeAliasDeclaration(n)&&n.name.text===name,'type '+name).type;
  const union=alias('View'),kinds=(ts.isUnionTypeNode(union)?union.types:[union]).map(n=>alias(n.getText()).members?.find(p=>p.name?.getText()==='kind')?.type.getText().slice(1,-1));
  t.prove('The five kinds of this theory are the kinds of the view types',bool(listed(kinds,KINDS)));
  const {single,views}=generatedViews(source),{viewPath}=site.load(READING),content=contentOf(source),home=path=>ROOMS.find(r=>content.rooms[r].path===path)??null;
  t.prove('The generator makes the single pages about, experience and contact, so only the about page reaches the last case',
    and(bool(listed(single,['about','experience','contact'])&&listed(orderedRoutes({posts:POSTS,projects:PROJECTS}),['/','/station/',...views.map(viewPath)])),
      ...single.map(s=>implies(and(a('page'),called(s)),eq(shows('about'),bool(s==='about'))))));
  const main=views.filter(v=>home(viewPath(v))!==null),rest=views.filter(v=>home(viewPath(v))===null);
  t.prove('Every generated page shows the room whose address in the station content is the address of the page, and no picture when there is none',
    and(bool(main.length===5&&listed([...new Set(rest.map(v=>v.kind))],['post','project'])&&rest.every(v=>POSTS.concat(PROJECTS).some(p=>p.slug===v.slug))),
      ...main.map(v=>implies(and(a(v.kind),...(v.slug?[called(v.slug)]:[])),shows(home(viewPath(v))))),
      ...['post','project'].map(k=>implies(a(k),shows(null)))));
  const {arrivalRoom}=site.load(ARRIVAL),probes=['contact','experience','about','lobby','projects','writing','comms','Contact',' contact ','contacts',''];
  const run=v=>{try{return arrivalRoom(v);}catch{return '\0';}};
  t.prove('Running the function gives the translated room',and(...KINDS.flatMap(k=>(k==='page'?probes:['contact']).map(s=>
    implies(and(a(k),called(s)),shows(run({kind:k,slug:s}))))),...['blog','portfolio'].map(k=>implies(a(k),shows(run({kind:k}))))));
  t.goal('A single page with any other address would show the observation lounge',and(a('page'),not(or(...single.map(called))),shows('about')),'sat','boundary');
  t.facts={single,rooms:Object.fromEntries(views.map(v=>[viewPath(v),run(v)]))};
  source.account(t,m,'arrivalRoom','body',{notes:'The whole body is translated from the source: the three guarded returns and both conditional expressions of the last return. Kinds, addresses and rooms share one table of identity codes, so an arbitrary code stands for any other page address. '+
    'The kinds come from article/types.ts and the generated single pages from the calls of pageView in pages.tsx. viewPath of reading.ts gives the address of a view. '+SITE_NOTE});
  return t;
}
export const arrivalRooms=source=>roomModel(source,siteView(source));

const LIST=[640,960,1440],PORTRAITS=[480,800,1080];
const namedList=(room,ext,widths,revision)=>widths.map(w=>'/arrival/'+room+'-'+w+'.'+ext+revision+' '+w+'w').join(', ');
const picturesOf=(files,room,ext)=>[...files].map(f=>new RegExp('^public/arrival/'+room+'-(\\d+)\\.'+ext+'$').exec(f)).filter(Boolean).map(m=>Number(m[1])).sort((a,b)=>a-b);
const candidates=text=>(text??'').split(', ').map(s=>{const m=/^(\/arrival\/[a-z-]+-(\d+)\.(?:avif|webp))\?v=\w+ (\d+)w$/.exec(s);return m?{file:'public'+m[1],width:Number(m[2]),described:Number(m[3])}:{file:'\0',width:0,described:-1};});
const honest=(files,text)=>{const c=candidates(text);return c.every(x=>files.has(x.file)&&x.width===x.described)&&c.every((x,i)=>i===0||c[i-1].width<x.width);};
function sourcesModel(source,site){
  const t=new Theory('hom-sources','Fallback and candidate lists of the room header pictures');
  const tree=source.tree(ARRIVAL),path=local(tree,'picturePath').initializer,m=local(tree,'sources').initializer,files=shipped(source,'public/arrival');
  source.record('Arrival picture names',['picturePath','sources','narrow','mobileLobby'].map(n=>local(tree,n).parent.parent),undefined,'executed');
  const {picturePath,sources}=site.load(ARRIVAL),{roomVersion}=site.load(PICTURES),safe=f=>{try{return f();}catch{return undefined;}};
  t.prove('The fallback of every room is its shipped WebP picture of 960 px in the current revision',
    bool(ROOMS.every(r=>roomVersion(r)!==''&&safe(()=>picturePath(r,960))==='/arrival/'+r+'-960.webp'+roomVersion(r)&&files.has('public/arrival/'+r+'-960.webp'))));
  t.prove('A picture address names the room and the width that are asked for, for every plain width that is shipped',
    bool(ROOMS.every(r=>sameList(picturesOf(files,r,'webp').filter(w=>LIST.includes(w)),LIST)&&picturesOf(files,r,'webp').every(w=>safe(()=>picturePath(r,w))==='/arrival/'+r+'-'+w+'.webp'+roomVersion(r)))));
  const lists=ROOMS.flatMap(r=>['avif','webp'].flatMap(ext=>[[r,ext,LIST,safe(()=>sources(r,ext))],...(r==='lobby'?[[r,ext,PORTRAITS,safe(()=>sources(r,ext,PORTRAITS))]]:[])]));
  t.prove('Every candidate is a shipped picture, described by the width in its name, from the smallest to the largest',bool(lists.every(l=>honest(files,l[3]))));
  t.prove('A list offers one room in one format with 640, 960 and 1440 px, and the portrait lists of the lobby offer 480, 800 and 1080 px',
    bool(lists.every(([r,ext,widths,got])=>got===namedList(r,ext,widths,roomVersion(r)))));
  t.prove('The lists leave out no plain width that is shipped for a room',
    bool(ROOMS.every(r=>['avif','webp'].every(ext=>sameList(picturesOf(files,r,ext),[...new Set(lists.filter(l=>l[0]===r&&l[1]===ext).flatMap(l=>candidates(l[3]).map(c=>c.width)))].sort((a,b)=>a-b))))));
  const own=n=>'?v='+n,keyed=stubbed(site,{[PICTURES]:{roomVersion:own}},()=>ROOMS.map(r=>[r,safe(()=>picturePath(r,960)),safe(()=>sources(r,'avif')),safe(()=>sources(r,'webp'))]));
  t.prove('Every address asks for the revision of the room that it shows, also when the revisions of the rooms differ',
    bool(keyed.every(([r,fallback,avif,webp])=>fallback==='/arrival/'+r+'-960.webp'+own(r)&&avif===namedList(r,'avif',LIST,own(r))&&webp===namedList(r,'webp',LIST,own(r)))));
  t.facts={lists:lists.map(l=>l[3])};
  const notes='The only call of picturePath in the program asks for 960 px; the proof also asks for every plain width that is shipped. The other calls are sources with the default widths for each room and format and with the portrait widths for the lobby. '+SITE_NOTE+'roomVersion is proved by the arrival picture theories. The pictures are listed by name in the pinned commit. ';
  source.account(t,path,'picturePath','finite',{notes});
  source.account(t,m,'arrival sources','finite',{notes});
  source.account(t,mapped(m,'widths','candidate callback'),'arrival candidate','finite',{notes:notes+'It runs once for each width of a list.'});
  return t;
}
export const arrivalSources=source=>sourcesModel(source,siteView(source));

const EXHIBITS={'driving-detection-evaluation':'rover','robot-scene-memory':'clock','local-coding-agent-benchmarks':'compute',homelab:'cloud','personal-website':'wheel'};
const wanted=room=>room==='projects'?[undefined,...Object.keys(EXHIBITS)]:[undefined];
const previewNames=(room,slug)=>slug?{first:EXHIBITS[slug]}:{first:room==='lobby'?'lobby-entry':room+'-tall',scope:room+'-scope',...(room==='projects'?{crane:'projects-crane'}:{})};
const inlined=(source,name)=>'data:image/webp;base64,'+source.asset('public/arrival/'+name+'-preview.webp').toString('base64');
const styleVars=style=>Object.fromEntries([...(style??'').matchAll(/--([a-z]+):url\(([^()]*)\)/g)].map(m=>[m[1],m[2]]));
const styleText=vars=>Object.entries(vars).map(([k,v])=>'--'+k+':url('+v+')').join(';')||undefined;
const drawnOpening=(site,room,profile)=>{const k=dom(site.html(()=>site.load(ARRIVAL).opening(room,profile)))?.kids;return k?.length===1&&k[0].tag==='template'?k[0]:undefined;};
function flightPoster(source,site){
  const tree=source.tree(TRANSIT),create=tag=>{
    const n={tag,kids:[],dataset:{},append:(...k)=>{n.kids.push(...k);},querySelector:s=>n.kids.find(k=>k.tag===s),addEventListener:()=>{},toggleAttribute:()=>{}};
    return n;
  };
  const {poster}=fragment([fn(tree,'listen'),fn(tree,'poster')],['poster'],{document:{createElement:create},navigator:{},pictures:site.load(PICTURES).pictures});
  const plain=n=>el(n.tag,{'data-room':n.dataset.room,'data-model':n.dataset.model,type:n.type,media:n.media,sizes:n.sizes,srcset:n.srcset,alt:n.alt,class:n.className,src:n.src,
    fetchpriority:n.fetchPriority,decoding:n.decoding},n.kids.map(plain));
  return (room,slug)=>plain(poster(room,slug));
}
function openingModel(source,site){
  const t=new Theory('hom-opening','Opening pictures of the station in the page: choice, previews and introduction');
  const tree=source.tree(ARRIVAL),m=fn(tree,'opening'),line=mapped(m,'(?:profileLines|atrium)','line callback'),files=shipped(source,'public/arrival'),{pictures}=site.load(PICTURES),content=contentOf(source);
  source.record('Opening pictures',[m],undefined,'executed');
  source.review('Line of the lobby introduction',[line],D.bio,[result(line)]);
  const templates=ROOMS.flatMap(room=>[undefined,PROFILE].map(profile=>({room,profile,root:drawnOpening(site,room,profile)})));
  const shots=(root,room)=>{const p=root?.kids.filter(n=>n.tag==='picture')??[];return p.length===wanted(room).length?p:[];};
  const each=templates.flatMap(({room,root})=>wanted(room).map((slug,i)=>({room,slug,node:shots(root,room)[i]})));
  t.prove('The template holds the picture of the room first and, for the fabrication bay, then one picture for each exhibit in the order of the registry',
    bool(sameList(site.load(LOCATIONS).exhibits,EXHIBITS)&&each.every(({room,slug,node:n})=>n?.attrs['data-room']===room&&n.attrs['data-model']===slug)&&
      templates.every(({root})=>root?.attrs.id==='arrival-set')));
  t.prove('Each picture has the sources and the fallback that the flight asks for, in order, and starts with the high priority of a first picture',
    bool(each.every(({room,slug,node:n})=>{
      const set=pictures(room,slug),image=n?.kids.at(-1);
      return sameDom(n&&{...n,attrs:{}},el('picture',{},set.sources.map(s=>el('source',s)),el('img',{alt:'',class:slug?'arrival-model':undefined,src:set.fallback,fetchpriority:'high',decoding:'sync'})))&&
        n.attrs['data-first']===''&&files.has('public'+image.attrs.src.replace(/\?.*/,''))&&set.sources.every(s=>honest(files,s.srcset));
    })));
  const poster=flightPoster(source,site),marked=n=>n&&{...n,attrs:Object.fromEntries(Object.entries(n.attrs).filter(([k])=>!['data-first','style'].includes(k)))};
  t.prove('A picture of the template is the one that the flight draws for the same room and exhibit, except that the flight decodes a room picture later',
    bool(each.every(({room,slug,node:n})=>{
      const other=poster(room,slug),image=other.kids.at(-1),late=image.attrs.decoding;
      image.attrs.decoding='sync';
      return late===(slug?'sync':'async')&&sameDom(marked(n),other);
    })));
  const reuse=one(fn(source.tree(TRANSIT),'transit'),n=>ts.isIfStatement(n)&&n.expression.getText().includes('initial.dataset.room'),'reuse of the first picture');
  const {keeps}=fragment([parse('first-picture.ts','const keeps = (initial, id, selected) => '+reuse.expression.getText()+';')],['keeps']);
  t.prove('The station keeps the opening picture exactly when it starts in the room and at the exhibit of that picture',
    bool(each.every(({room,slug,node:n})=>n!==undefined&&ROOMS.every(id=>[undefined,...Object.keys(EXHIBITS)].every(selected=>
      keeps({dataset:{room:n.attrs['data-room'],model:n.attrs['data-model']}},id,selected)===(id===room&&selected===slug))))));
  const script=shellScript(source),choice=one(script,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='picture','shell picture').initializer;
  const cut=one(script,n=>ts.isBinaryExpression(n)&&n.left.getText()==='source.srcset'&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken,'shell data saver').right;
  const {choose,saved}=fragment([parse('shell-picture.ts','const choose = (options, model) => '+choice.getText()+'; const saved = (source) => '+cut.getText()+';')],['choose','saved']);
  const opened=(root,model)=>{const view=n=>n&&{dataset:{model:n.attrs['data-model']},node:n};return choose({querySelectorAll:s=>select(root,s).map(view),querySelector:s=>view(select(root,s)[0])},model)?.node;};
  t.prove('The page shell opens the picture of the requested exhibit, and the picture of the room without a request or for an unknown one',
    bool(templates.every(({room,root})=>root&&[null,'',...Object.keys(EXHIBITS),'agentbox','Homelab'].every(model=>{
      const n=opened(root,model),slug=room==='projects'&&Object.hasOwn(EXHIBITS,model??'')?model:undefined;
      return n!==undefined&&n.attrs['data-model']===slug&&n===shots(root,room)[wanted(room).indexOf(slug)];
    }))));
  t.prove('The first candidate, which the page shell keeps when the visitor saves data, is the one that the flight asks for then',
    bool(each.every(({room,slug,node:n})=>n!==undefined&&sameList(n.kids.slice(0,-1).map(s=>saved({srcset:s.attrs.srcset})),pictures(room,slug,true).sources.map(s=>s.srcset)))));
  const flags=['first','scope','crane'].map(n=>t.bool(n+'Preview')),runs=[0,1,2,3,4,5,6,7].map(k=>[1,2,4].map(b=>(k&b)>0));
  const parts=runs.map(on=>stubbed(site,{[APPROACH]:{previewOf:name=>on[name.endsWith('-scope')?1:name.endsWith('-crane')?2:0]?'P:'+name:undefined}},
    ()=>ROOMS.flatMap(room=>{const root=drawnOpening(site,room);return wanted(room).map((slug,i)=>({room,slug,style:shots(root,room)[i]?.attrs.style??null,found:shots(root,room)[i]!==undefined}));})));
  const holds=k=>and(...flags.map((f,i)=>runs[k][i]?f:not(f)));
  const during=(j,pred)=>or(...parts.map((row,k)=>pred(row[j])?holds(k):'false'));
  t.prove('A style variable appears exactly when its preview is shipped: the plain one of every picture, the wide one of a room and the overhead one of the fabrication bay, and without any there is no style',
    and(...parts[0].map(({room,slug},j)=>{
      const names=previewNames(room,slug),has=name=>during(j,x=>styleVars(x.style)[name]==='P:'+names[name]);
      const some_=or(...Object.keys(names).map(k=>flags[['first','scope','crane'].indexOf(k)]));
      return and(bool(parts.every(row=>row[j].found&&(row[j].style===null||row[j].style===styleText(styleVars(row[j].style))))),
        ...['first','scope','crane'].map((name,i)=>eq(during(j,x=>name in styleVars(x.style)),name in names?flags[i]:'false')),
        ...Object.keys(names).map(name=>eq(has(name),flags[['first','scope','crane'].indexOf(name)])),eq(during(j,x=>x.style!==null),some_));
    })));
  t.prove('Every picture of the page carries the bytes of its shipped previews',
    bool(each.every(({room,slug,node:n})=>Object.values(previewNames(room,slug)).every(p=>files.has('public/arrival/'+p+'-preview.webp'))&&
      n?.attrs.style===styleText(Object.fromEntries(Object.entries(previewNames(room,slug)).map(([k,p])=>[k,inlined(source,p)]))))));
  const bios=root=>root?.kids.filter(n=>n.tag!=='picture')??[],lines=content.rooms.lobby.sub.map(s=>s.replace('{headline}',()=>PROFILE.headline));
  t.prove('The introduction appears only over the lobby of the landing page, with the name and then the lobby lines of the station content filled from the profile',
    bool(templates.every(({room,profile,root})=>root!==undefined&&(room==='lobby'&&profile?bios(root).length===1&&sameDom(bios(root)[0],el('div',{class:'arrival-bio'},el('strong',{},PROFILE.name),lines.map(l=>el('span',{},l)))):
      bios(root).length===0))));
  const LINE=word(t,'line'),ctx=translation(t),drawnLine=translated(result(line),{line:LINE},{...ctx,parts:[]});
  t.prove('A line of the introduction is one element with the unchanged text of the line',sameTree(drawnLine,node(ctx,'span',{},LINE)));
  const said=['  A & <b>b</b> $&  ','Second “line”','x'],asked=[],seen=[],who={...PROFILE,name:' N & <i>n</i> '};
  const shot=stubbed(site,{[CONTENT]:{profileLines:(a,b)=>{asked.push(sameList(a,content.rooms.lobby.sub)&&b===who);return said;}}},()=>bios(drawnOpening(site,'lobby',who))[0]);
  said.forEach((s,i)=>{const c={...ctx,parts:[],calls:[]},{premise,inputs}=scenario(c,[[LINE,s]]);seen.push(implies(premise,shot?.kids[i+1]?observed([drawnLine],[shot.kids[i+1]],{...c,inputs}):'false'));});
  t.prove('Rendering chosen lines gives the translated elements after the name, in the given order',
    and(bool(sameList(asked,[true])&&shot?.kids.length===said.length+1&&shown(shot.kids[0])===who.name&&shot.kids[0].tag==='strong'),...seen));
  const css=sheet(source,'cover.css'),client=[...lookups(source.tree(TRANSIT)),...lookups(script)].map(l=>l.selector),lobby=templates.find(x=>x.room==='lobby'&&x.profile)?.root;
  t.prove('The scripts and the style sheet of the station find the first picture and the introduction by these attributes and classes',
    bool(['picture[data-first]','.arrival-bio','picture'].every(s=>client.includes(s)&&lobby!==undefined&&select(lobby,s).length===1)&&
      ['arrival-bio','arrival-model'].every(c=>styled(css,c))&&css.some(r=>r.selector==='#transit > picture[data-first]:not([data-ready])::before')));
  t.facts={pictures:each.length,selections:templates.length*8,previewSets:runs.length*parts[0].length,lines};
  const notes='The calls of the program are opening of the lobby with the profile and of the other rooms without one. The lobby without a profile and the other rooms with one run as well. '+SITE_NOTE+PARTS_NOTE+
    'pictures and roomVersion of pictures.ts are proved by the arrival picture theories of proofs/arrival.mjs, and profileLines of site.js by the furnish theory. poster and listen of transit.ts run on elements that keep what the code sets. The page shell is read from index.html. ';
  source.account(t,m,'opening','finite',{notes});
  source.account(t,mapped(m,'options','picture callback'),'opening picture','finite',{notes:notes+'It runs for the room and, in the fabrication bay, for each exhibit.'});
  source.account(t,mapped(m,'sources','source callback'),'opening source','finite',{notes:notes+'It runs for every source of these pictures and hands its attributes on.'});
  source.account(t,line,'introduction line','body',{notes:'The returned element is translated from the source, and the text of the line is an identity code. '+notes});
  return t;
}
export const arrivalOpening=source=>openingModel(source,siteView(source));
function previewModel(source,site){
  const t=new Theory('hom-previews','Small previews of the opening pictures by screen shape','QF_LRA');
  const css=sheet(source,'cover.css'),RULE='#transit > picture[data-first]:not([data-ready])::before',W=t.real('screenWidth'),H=t.real('screenHeight'),view=viewport(t,W,H);
  t.assume(lt('0.0',W),lt('0.0',H));
  const CROPS=['tall','scope','crane'],code=c=>String(CROPS.indexOf(c)+1)+'.0';
  const order=text=>[...(text??'').matchAll(/var\(--([a-z]+)/g)].map(m=>m[1]);
  const layers=css.filter(r=>r.each.includes(RULE)).map(r=>({on:r.at.length?and(...r.at.map(a=>a.startsWith('@media ')?media(a.slice(7),view):'false')):'true',tries:order(r.set['background-image']??r.set.background)}));
  const renamed=/^  const id = room === '([a-z-]+)' \? '([a-z-]+)' : room;$/m.exec(source.read('blender/encode.mjs')),{pictures}=site.load(PICTURES);
  assert(renamed,'Unexpected preview names in blender/encode.mjs');
  const files=[...shipped(source,'public/arrival')].map(f=>/^public\/arrival\/([a-z-]+)-preview\.webp$/.exec(f)?.[1]).filter(Boolean),byBytes=new Map(files.map(n=>[inlined(source,n),n===renamed[2]?renamed[1]:n]));
  const claims=ROOMS.map(room=>{
    const vars=styleVars(shotOf(site,room)?.attrs.style),crop=Object.fromEntries(Object.entries(vars).map(([k,v])=>[k,byBytes.get(v)?.replace(room+'-','')]));
    const small=layers.reduce((old,l)=>{const c=crop[l.tries.find(x=>x in crop)];return op('ite',l.on,CROPS.includes(c)?code(c):'0.0',old);},'0.0');
    const large=pictures(room).sources.filter(s=>s.type==='image/avif').reduceRight((rest,s)=>{
      const c=new RegExp('^/arrival/'+room+'-([a-z]+)-').exec(s.srcset)?.[1];
      return CROPS.includes(c)?op('ite',media(s.media,view),code(c),rest):rest;
    },'0.0');
    return and(eq(small,large),lt('0.0',large));
  });
  t.prove('Until the picture of a room has loaded, the page shows the small preview of the same crop on every screen shape',and(bool(layers.length===3),...claims));
  t.prove('An exhibit picture has the plain preview of its model on every screen shape',
    bool(Object.entries(EXHIBITS).every(([slug,model])=>{const vars=styleVars(shotOf(site,'projects',slug)?.attrs.style);return sameList(Object.keys(vars),['first'])&&byBytes.get(vars.first)===model&&layers.every(l=>l.tries.at(-1)==='first');})));
  t.cover('A portrait phone and a wide screen show different crops',and(lt(mul('2.0',W),H)));
  t.facts={rules:layers.length,previews:files.length};
  return t;
}
const shotOf=(site,room,slug)=>drawnOpening(site,room)?.kids.filter(n=>n.tag==='picture').find(n=>n.attrs['data-model']===slug);
export const arrivalPreviews=source=>previewModel(source,siteView(source));

const PORTRAIT='(max-width: 519px) and (min-height: 501px)';
const ROOM_SIZES='(min-width: 940px) min(72vw, 1200px), (min-width: 550px) and (max-height: 540px) 55vw, (max-width: 760px) 100vw, 760px';
function preloadModel(source,site){
  const t=new Theory('hom-preload','Preloads of the room header picture on every window','QF_LIRA');
  const tree=source.tree(ARRIVAL),m=fn(tree,'preload'),{roomVersion}=site.load(PICTURES);
  source.record('Arrival preloads',[local(tree,'portrait').parent.parent,local(tree,'sizes').parent.parent,m],undefined,'executed');
  pinned(source,'index.html',["for (const link of document.querySelectorAll('link[data-cover]')) link.media = link.dataset.cover;"]);
  const drawnFor=room=>({head:dom(site.html(()=>site.load(ARRIVAL).preload(room)))?.kids??[],picture:select(dom(site.html(()=>site.load(ARRIVAL).arrival(room))),'picture')[0]});
  const pages=Object.fromEntries(ROOMS.map(r=>[r,drawnFor(r)])),links=r=>pages[r].head.filter(n=>n.tag==='link');
  const width=t.int('width'),height=t.int('height'),W=t.real('fractionWidth'),H=t.real('fractionHeight'),coarse=t.bool('coarsePointer');
  t.assume(op('>=',width,1),op('>=',height,1),lt('0.0',W),lt('0.0',H));
  const whole=viewport(t,op('to_real',width),op('to_real',height),{coarse}),any=viewport(t,W,H,{coarse});
  const hand=matchQuery(shellScript(source),'small'),covers=(r,view)=>links(r).map(l=>media(l.attrs['data-cover'],view));
  t.prove('The preloads of a room are its opening pictures without the introduction, followed by one link, or two for the lobby',
    bool(ROOMS.every(r=>{
      const [first,...rest]=pages[r].head;
      return sameDom(first,drawnOpening(site,r))&&select(first,'.arrival-bio').length===0&&rest.length===(r==='lobby'?2:1)&&rest.every(n=>n.tag==='link');
    })));
  t.prove('A link asks for an AVIF picture with high priority and stays off until the page shell gives it its condition',
    bool(ROOMS.every(r=>links(r).length>0&&links(r).every(l=>sameDom(l,el('link',{rel:'preload',as:'image',type:'image/avif',media:'not all','data-cover':l.attrs['data-cover'],
      imagesrcset:l.attrs.imagesrcset,imagesizes:l.attrs.imagesizes,fetchpriority:'high'}))&&l.attrs['data-cover']))));
  t.prove('The links offer the room at 640 to 1440 px for its place in the page, and the first link of the lobby its portrait crop for the full width',
    bool(ROOMS.every(r=>{
      const l=links(r).at(-1),p=links('lobby')[0];
      return l?.attrs.imagesrcset===namedList(r,'avif',LIST,roomVersion(r))&&l.attrs.imagesizes===ROOM_SIZES&&p?.attrs.imagesrcset===namedList('lobby','avif',PORTRAITS,roomVersion('lobby'))&&p.attrs.imagesizes==='100vw';
    })));
  t.prove('Outside the lobby the link applies exactly on the windows that the page shell treats as handheld, for every size and pointer',
    and(...ROOMS.filter(r=>r!=='lobby').map(r=>eq(or(...covers(r,any),'false'),media(hand,any)))));
  t.prove('On every window of whole pixels one of the two lobby links applies exactly when the window is handheld',eq(or(...covers('lobby',whole),'false'),media(hand,whole)));
  t.prove('No window of any size and pointer makes both lobby links apply, so a phone never downloads both pictures',
    and(bool(links('lobby').length===2),not(and(...covers('lobby',any)))));
  const chosen=(r,view)=>{const list=select(pages[r].picture,'source[type="image/avif"]').map(s=>[s,media(s.attrs.media,view)]);return list.map(([s,on],i)=>[s,and(on,...list.slice(0,i).map(([,q])=>not(q)),'true')]);};
  t.prove('A link that applies has the candidates and sizes of the source that the header picture uses on the same window, for every room and whole pixel size',
    and(...ROOMS.flatMap(r=>covers(r,whole).map((on,i)=>or(not(on),...chosen(r,whole).filter(([s])=>s.attrs.srcset===links(r)[i].attrs.imagesrcset&&s.attrs.sizes===links(r)[i].attrs.imagesizes).map(([,q])=>q))))));
  const picks=(r,view)=>chosen(r,view).map(([,q])=>q);
  t.prove('The header picture uses exactly one AVIF source on every window',and(...ROOMS.map(r=>and(or(...picks(r,any),'false'),...picks(r,any).flatMap((a,i,l)=>l.slice(i+1).map(b=>not(and(a,b))))))));
  const between=(a,x,b)=>and(lt(a,x),lt(x,b));
  t.prove('Over windows of any fractional size the lobby links miss a handheld window exactly in the three gaps of one pixel at the edges of their conditions, and never apply to another window',
    and(eq(and(media(hand,any),...covers('lobby',any).map(not)),or(between('519.0',W,'520.0'),and(le(W,'519.0'),between('500.0',H,'501.0')),and(coarse,between('760.0',W,'761.0')))),
      implies(or(...covers('lobby',any),'false'),media(hand,any))));
  t.goal('Between 519 and 520 px, where the window has a fraction of a pixel, a handheld lobby would get no preload',
    and(lt('519.0',W),lt(W,'520.0'),media(hand,any),...covers('lobby',any).map(not)),'sat','boundary');
  t.cover('A phone in portrait uses the portrait link of the lobby and a small window in landscape the other one',and(coarse,op('=',width,390),op('=',height,844),covers('lobby',whole)[0]??'false'));
  t.facts={covers:Object.fromEntries(ROOMS.map(r=>[r,links(r).map(l=>l.attrs['data-cover'])])),handheld:hand};
  source.account(t,m,'preload','finite',{notes:'Runs for all six rooms. The generator calls it for the five rooms of article pages, so the lobby links, and the gaps of one pixel between their conditions, are not part of a shipped page. '+SITE_NOTE+
    'Media queries are read as linear conditions on the window, with whole pixels where the claim says so. A browser without AVIF ignores the links by their type. The page shell copies data-cover to media only on plain pages and in the orbit view of the home page, which prt-cover shows by running that statement. The pages described here have no orbit view. '});
  return t;
}
export const arrivalPreload=source=>preloadModel(source,siteView(source));

const PLACE_NAMES={
  lobby:['A01','Atrium','A hologram of Arcadia floats between two pressure doors. Earth’s horizon crosses the round window behind it.'],
  about:['B01','Observation lounge','The observation lounge with couches, a telescope and a view of Earth.'],
  projects:['A02','Fabrication bay','A rover, a robotic arm and a scale model of Arcadia in the fabrication bay.'],
  experience:['B02','Navigation','A brass orrery carries four milestones above the navigation table.'],
  writing:['A03','Library','A small robot checks the labels on the card catalogue. Beyond the long table, Earth fills the arched window.'],
  comms:['B03','Comms','A metal glider above the communications pedestal, with Earth beyond the window.'],
};
const CUBE='M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10';
const enterButton=studied=>el('button',{type:'button','data-enter':'',hidden:''},el('svg',{viewBox:'0 0 24 24',width:'19',height:'19',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linejoin':'round','aria-hidden':'true'},
  el('path',{d:CUBE})),studied?'Read in 3D':'Explore in 3D');
function headerModel(source,site,pages){
  const t=new Theory('hom-arrival','Header of an article page: room picture, station button and study link');
  const tree=source.tree(ARRIVAL),m=fn(tree,'arrival'),files=shipped(source,'public/arrival'),css=sheet(source,'page.css'),content=contentOf(source);
  source.record('Arrival headers',[local(tree,'rooms').parent.parent,m],undefined,'executed');
  const {roomVersion}=site.load(PICTURES),{roomCodes,exhibit,study,studyLabels}=site.load(LOCATIONS);
  const {linkedModel}=fragment(source.tree(LOCATIONS).statements,['linkedModel'],{URLSearchParams});
  const draw=(room,project)=>{const k=dom(site.html(()=>site.load(ARRIVAL).arrival(room,project)))?.kids;return k?.length===1&&k[0].tag==='header'?k[0]:undefined;};
  const slugs=[undefined,'',...new Set([...PROJECTS.map(p=>p.slug),...Object.keys(EXHIBITS)]),'unknown','Homelab','constructor','__proto__'],model=s=>exhibit(s);
  const cases=[null,...ROOMS].flatMap(room=>slugs.map(slug=>({room,slug,model:model(slug),root:draw(room,slug)}))),plain=cases.filter(c=>c.room===null),rooms=cases.filter(c=>c.room!==null);
  const button=c=>{const b=c.root?select(c.root,'[data-enter]'):[];return b.length===1?b[0]:undefined;};
  t.prove('Every header has one button for the entry script, which starts hidden, so a page without scripts shows no dead button',
    bool(lookups(fn(source.tree(MAIN),'offer')).some(l=>l.on==='document'&&l.selector==='[data-enter]')&&
      cases.every(c=>{const b=button(c);return b?.tag==='button'&&b.attrs.hidden===''&&b.attrs.type==='button'&&select(c.root,'button').length===1&&c.root.kids.length===(c.room===null&&!c.model?1:2);})));
  t.prove('The button offers to read in 3D exactly when the project has a study, and to explore otherwise',
    bool(cases.every(c=>shown(button(c))===(c.model?'Read in 3D':'Explore in 3D'))));
  const link=c=>{const a=c.root?select(c.root,'a'):[];return a.length===1?a[0]:undefined;};
  const aloud=n=>n===undefined?'':typeof n==='string'?n:n.attrs['aria-hidden']==='true'?'':n.kids.map(aloud).join('');
  t.prove('A page without a room links a study exactly when its project has one, with the address of the study that opens its exhibit, and is read as the code, the demo and the task without the arrow',
    bool(plain.every(c=>{
      const s=study(c.slug),a=link(c),u=a&&new URL(a.attrs.href,'https://station.test/');
      return c.root!==undefined&&(c.model?s!==undefined&&a?.attrs.href===s.url&&linkedModel(u.pathname,u.search)===c.slug&&
        aloud(a)===roomCodes.projects[0]+' · 3D demo'+s.action&&shown(a)===aloud(a)+' →':select(c.root,'a').length===0);
    })));
  const thumb=(name,ext)=>'/arrival/'+name+'-640.'+ext+roomVersion(name);
  t.prove('The study link shows the shipped 640 px pictures of its model in both formats, by the variables that the style sheet draws',
    bool(plain.filter(c=>c.model).every(c=>{
      const s=select(c.root,'.study-image')[0];
      return s!==undefined&&roomVersion(c.model)!==''&&sameList(Object.entries(styleVars(s.attrs.style)),[['thumb',thumb(c.model,'webp')],['small',thumb(c.model,'avif')]])&&['avif','webp'].every(e=>files.has('public/arrival/'+c.model+'-640.'+e));
    })&&declared(css,'.story-entry .study-image','background')==='#07121b var(--thumb) center / cover'&&
      declared(css,'.story-entry .study-image','background-image','@supports (background-image: image-set(url("") type("image/avif")))')==='image-set(var(--small) type("image/avif"), var(--thumb) type("image/webp"))'));
  const keyed=stubbed(site,{[PICTURES]:{roomVersion:n=>'?v='+n}},()=>Object.entries(EXHIBITS).map(([slug,name])=>[name,select(draw(null,slug),'.study-image')[0]?.attrs.style]));
  t.prove('The pictures of a study link ask for the revision of its model, also when the revisions of the pictures differ',
    bool(keyed.length===5&&keyed.every(([name,style])=>style==='--thumb:url(/arrival/'+name+'-640.webp?v='+name+');--small:url(/arrival/'+name+'-640.avif?v='+name+')')));
  const label=c=>c.root?select(c.root,'.arrival-location')[0]:undefined,image=c=>c.root?select(c.root,'img'):[];
  t.prove('A room header names its room by the code and name of the station, with the short name of comms that the page title uses',
    bool(rooms.every(c=>{
      const [code,name]=PLACE_NAMES[c.room],title=content.rooms[c.room].title.split(' — ')[1];
      return shown(label(c)?.kids[0])===code&&label(c).kids[0].tag==='b'&&shown(label(c))===code+name&&code===roomCodes[c.room][0]&&content.rooms[c.room].kicker.startsWith(code+' ')&&
        (name===roomCodes[c.room][1]||name===title);
    })));
  t.prove('The room picture is described by what its room shows, and no two rooms share a description',
    bool(rooms.every(c=>image(c).length===1&&image(c)[0].attrs.alt===PLACE_NAMES[c.room][2])&&new Set(rooms.map(c=>image(c)[0]?.attrs.alt)).size===ROOMS.length));
  const sourcesOf=room=>[...(room==='lobby'?['avif','webp'].map(e=>({media:PORTRAIT,type:'image/'+e,srcset:namedList(room,e,PORTRAITS,roomVersion(room)),sizes:'100vw'})):[]),
    {type:'image/avif',srcset:namedList(room,'avif',LIST,roomVersion(room)),sizes:ROOM_SIZES}];
  t.prove('The room picture offers AVIF before WebP, the lobby its portrait crop first, and falls back to 960 by 540 px',
    bool(rooms.every(c=>{
      const p=c.root?select(c.root,'picture')[0]:undefined,i=image(c)[0]?.attrs;
      return p!==undefined&&sameDom({...p,attrs:{},kids:p.kids.slice(0,-1)},el('picture',{},sourcesOf(c.room).map(s=>el('source',s))))&&i.src==='/arrival/'+c.room+'-960.webp'+roomVersion(c.room)&&i.width==='960'&&i.height==='540'&&
        i.srcset===namedList(c.room,'webp',LIST,roomVersion(c.room))&&i.sizes===ROOM_SIZES;
    })));
  t.prove('The station view hides the room header, whose lazy picture then does not load',
    bool(css.some(r=>r.selector==='.story-entry, html.station .arrival, html.reading .arrival'&&r.set.display==='none')&&rooms.every(c=>image(c)[0]?.attrs.loading==='lazy'&&image(c)[0].attrs.fetchpriority==='high')));
  const without=stubbed(site,{[APPROACH]:{previewOf:()=>undefined}},()=>ROOMS.map(r=>draw(r)));
  t.prove('Until it has loaded, the room picture shows the shipped preview of the room, and without a preview it has no style',
    bool(rooms.every(c=>select(c.root,'picture')[0]?.attrs.style==='--preview:url('+inlined(source,c.room)+')')&&without.every(r=>r&&!('style' in select(r,'picture')[0].attrs))&&
      declared(css,'.arrival picture','background')==='center / cover no-repeat var(--preview, none)'));
  const cube=dom(site.html(()=>site.load(APPROACH).cube()))?.kids[0],icon=c=>select(button(c),'svg')[0],looks=n=>JSON.stringify([n?.attrs.viewBox,n?.attrs.fill,n?.attrs.stroke,n?.kids.map(k=>[k.tag,k.attrs])]);
  t.prove('The button has the cube of the other links into the station',bool(cube!==undefined&&cases.every(c=>button(c)!==undefined&&icon(c)!==undefined&&looks(icon(c))===looks(cube)&&icon(c).attrs['aria-hidden']==='true')));
  const roomClass=new Set(ROOMS);
  t.prove('Every class of a header has a rule in the page style sheet, apart from the name of the room',
    bool(cases.every(c=>c.root!==undefined&&[c.root,...elementsOf(c.root)].flatMap(classesOf).every(k=>roomClass.has(k)||styled(css,k)))));
  const expected=c=>c.room===null?el('header',{class:'story-entry'},c.model&&el('a',{class:'inspect-link',href:'/portfolio/?view=3d&model='+c.slug+'&try=1'},
    el('span',{class:'study-image','aria-hidden':'true',style:'--thumb:url('+thumb(c.model,'webp')+');--small:url('+thumb(c.model,'avif')+')'}),
    el('span',{},el('small',{},'A02 · 3D demo'),studyLabels[c.model],el('b',{'aria-hidden':'true'},' →'))),enterButton(c.model)):
    el('header',{class:'arrival '+c.room},el('picture',{style:'--preview:url('+inlined(source,c.room)+')'},sourcesOf(c.room).map(s=>el('source',s)),
      el('img',{src:'/arrival/'+c.room+'-960.webp'+roomVersion(c.room),alt:PLACE_NAMES[c.room][2],width:'960',height:'540',srcset:namedList(c.room,'webp',LIST,roomVersion(c.room)),sizes:ROOM_SIZES,loading:'lazy',fetchpriority:'high'})),
    el('div',{class:'arrival-controls'},el('span',{class:'arrival-location'},el('b',{},PLACE_NAMES[c.room][0]),PLACE_NAMES[c.room][1]),enterButton(c.model)));
  t.prove('A header is the study link and the button, or the room picture with its label and the button, in this order and nothing else',bool(cases.every(c=>sameDom(c.root,expected(c)))));
  if(pages)headerPages(t,source,site,pages,draw);
  t.facts={cases:cases.length,studies:plain.filter(c=>c.model).length};
  source.account(t,m,'arrival','finite',{notes:'Runs without a room and for all six rooms, each without a project, with every shipped project, every exhibit and names that no exhibit has. The generator calls it for the room of a page without a project, and without a room for posts and projects. '+
    SITE_NOTE+PARTS_NOTE+'study and roomCodes of locations.ts and roomVersion of pictures.ts are proved. The descriptions repeat the source text, and the six pictures were compared with them by eye. hom-header-size compares the hint with the width that page.css gives, for windows of whole pixels of at least 240 px and scroll bars of up to 17 px.'});
  return t;
}
export const arrivalHeader=source=>headerModel(source,siteView(source));
function headerPages(t,source,site,pages,draw){
  const {arrivalRoom,opening,preload}=site.load(ARRIVAL),{references,routes}=pages.record;
  const docs=new Map(routes.map(r=>[r,asDom(pages.build.pages.get(r).document)])),kids=(room,project)=>[draw(room,project)];
  const picturesIn=root=>select(root,'template').concat(select(root,'link[data-cover]')),drawnHead=f=>dom(site.html(f))?.kids??[];
  t.prove('Every generated article page has the header of its room and project between the menu and the text, with one hidden button',
    bool(Object.keys(references).length>=20&&Object.entries(references).every(([route,view])=>{
      const root=docs.get(route),body=select(root,'body')[0],[head]=kids(arrivalRoom(view),view.kind==='project'?view.slug:undefined),children=body.kids.filter(n=>typeof n!=='string');
      const i=children.findIndex(n=>n.tag==='header');
      return i>0&&sameDom(children[i],head)&&children[i-1].attrs.id==='pagenav'&&children[i+1].attrs.id==='page'&&select(root,'[data-enter]').length===1;
    })));
  t.prove('Every generated page of a room starts with the preloads of that room, and the pages of posts and projects have none',
    bool(Object.entries(references).every(([route,view])=>{
      const room=arrivalRoom(view),got=picturesIn(docs.get(route)),want=room?drawnHead(()=>preload(room)):[];
      return got.length===want.length&&got.every((n,i)=>sameDom(n,want[i]));
    })));
  const front=docs.get('/'),plans=docs.get('/station/');
  t.prove('The landing page has the opening pictures of the lobby with the introduction and no page header, and the station plans have neither',
    bool(select(front,'template').length===1&&sameDom(select(front,'template')[0],drawnHead(()=>opening('lobby',PROFILE))[0])&&select(front,'[data-enter], header.arrival, header.story-entry').length===0&&
      select(plans,'template, [data-enter], header.arrival, header.story-entry').length===0));
}
function headerSizeModel(source,site){
  const t=new Theory('hom-header-size','Sizes hint of the room header picture against its drawn width','QF_LRA');
  const css=sheet(source,'page.css'),W=t.real('windowWidth'),P=t.real('pageWidth'),H=t.real('windowHeight'),view=viewport(t,W,H),wholes=(x,a)=>or(le(x,a+'.0'),le((a+1)+'.0',x));
  t.assume(le('240.0',W),le('0.0',H),le(P,W),le(sub(W,'17.0'),P),wholes(W,549),wholes(W,760),wholes(W,939),wholes(H,540));
  const GRID='@media (min-width: 940px), (min-width: 550px) and (max-height: 540px)',LOW='@media (min-width: 550px) and (max-height: 540px)',BODY='html:not(.station) body:has(> .arrival)',BOX='html:not(.station) .arrival';
  const grid=media(GRID.slice(7),view),low=media(LOW.slice(7),view),wide={...view,base:P},vars=Object.fromEntries(['--outer','--spacing','--start'].map(k=>[k,t.real(k.slice(2),computed(css,BODY,k,wide))]));
  const columns=/^var\(--outer\) minmax\(0, (\d+)fr\) var\(--spacing\) minmax\(0, (\d+)fr\) var\(--outer\)$/.exec(declared(css,BODY,'grid-template-columns',GRID)??'');
  assert(columns,'Unexpected columns in page.css');
  const share=Number(columns[1])/(Number(columns[1])+Number(columns[2])),column=mul(share.toFixed(2),sub(P,add(mul('2.0',vars['--outer']),vars['--spacing'])));
  const across=t.real('headerWidth',min(op('ite',grid,column,P),length(declared(css,'.arrival','max-width'),view)));
  const ratio=(selector,at)=>shape(declared(css,selector,'aspect-ratio',at))??['1.0','1.0'],natural=([w,h])=>div(mul(across,h),w);
  const free=t.real('naturalHeight',op('ite',low,natural(ratio(BOX,LOW)),op('ite',grid,natural(ratio(BOX,GRID)),natural(ratio('.arrival','')))));
  const limit=op('ite',low,length(declared(css,BOX,'max-height',LOW),view,vars),length(declared(css,BOX,'max-height',GRID),view,vars));
  const high=t.real('headerHeight',op('ite',grid,max('0.0',min(free,limit)),free));
  const covering=css.some(r=>r.selector==='.arrival img'&&r.set['object-fit']==='cover'&&r.set.width==='100%'&&r.set.height==='100%')&&css.some(r=>r.selector==='.arrival picture'&&r.set.inset==='0'&&r.set.position==='absolute');
  const picture=select(dom(site.html(()=>site.load(ARRIVAL).arrival('about'))),'picture')[0],sizes=[...new Set(select(picture,'source, img').map(n=>n.attrs.sizes))];
  const drawnWidth=t.real('drawnWidth',max(across,mul(div('16.0','9.0'),high))),asked=t.real('hint',hint(sizes.length===1?sizes[0]:undefined,view)),uncut=eq(high,free);
  t.prove('The hint covers the drawn width of the room picture on every window of whole pixels at least 240 px wide',and(bool(covering),le(drawnWidth,asked)));
  t.prove('In a single column the hint is the drawn width, or wider by the scroll bar alone',implies(not(grid),and(le(asked,add(drawnWidth,'17.0')),implies(eq(P,W),eq(asked,drawnWidth)))));
  t.prove('Beside the text, where the window does not cut the picture, the hint is at most 9 percent too wide, or a third on low windows of at least 940 px',
    implies(and(grid,uncut,eq(P,W)),op('ite',and(low,le('940.0',W)),le(asked,mul('1.34',drawnWidth)),le(asked,mul('1.09',drawnWidth)))));
  t.cover('A low window can cut the height of the picture',and(grid,not(uncut),lt('0.0',high)));
  t.facts={sizes};
  return t;
}
export const arrivalSize=source=>headerSizeModel(source,siteView(source));

export function pageHome(source){
  const site=siteView(source),pages=documents(source);
  return [pinsModel(source,site),stageModel(source,site),introductionModel(source,site),selectedModel(source,site),homeModel(source,site),linksModel(source,site,pages),deckSizesModel(source,site),
    roomModel(source,site),sourcesModel(source,site),openingModel(source,site),previewModel(source,site),preloadModel(source,site),headerModel(source,site,pages),headerSizeModel(source,site)];
}
