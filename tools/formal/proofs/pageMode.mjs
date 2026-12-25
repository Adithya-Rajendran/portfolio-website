// Reading URLs, position restoration and enter and leave controls for the plain page.
import assert from 'node:assert/strict';
import { ts, fn, local, call, all, fragment } from '../lib/source.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { Theory, and, or, eq, not, op, implies, ite } from '../lib/logic.mjs';
import { num, real, flag, predicate } from '../lib/translate.mjs';
import { entryFile } from './startup.mjs';

function reading(source,tree){
  const root=fn(tree,'readingPage'),step=fn(tree,'stepInside'),read=fn(tree,'readHere'),article=local(tree,'article').initializer;
  const t=new Theory('reading-page','Reading URLs, scroll anchors and safe page replacement','QF_LIRA');
  const slug=t.bool('linkedModel'),anchor=t.bool('anchorAvailable'),same=t.bool('matchingArticle'),unchanged=t.bool('sameAddress');
  const url=recordedFlow(t,source,root,'readingPage',{
    slug:flag(slug),'place?.anchor':num(ite(anchor,1,0)),undefined:num(0),
    "place.url.split('#')[0]":num(ite(same,1,0)),'page.pathname':num(1),
  },[
    ['copy','const page = new URL(location.href);'],['lookup','const slug = linkedModel(page.pathname, page.search);'],
    ['project',"page.pathname = '/portfolio/' + slug + '/'"],['place','const place = readerPort.place();'],
    ['anchor','page.hash = place.anchor'],['removeModel',"page.searchParams.delete('model')"],
    ['removeTry',"page.searchParams.delete('try')"],['read',"page.searchParams.set('view', 'read')"],['out','page'],
  ],'The saved URL comparison uses the pathname after mapping a linked model. URL parsing and hash assignment follow browser contracts.');
  t.prove('Reading a linked model sets the project article path, and restoration requires a matching saved anchor',
    and(eq(url.did('project'),slug),eq(url.did('anchor'),and(anchor,same))));
  t.prove('Every returned reading address requests both model flags removed and reading mode set',
    and(url.did('out'),...['removeModel','removeTry','read'].map(n=>and(url.did(n),url.once(n)))));
  const r=recordedFlow(t,source,read,'readHere',{'page.href === location.href':flag(unchanged)},[
    ['finish','readerPort.finishJump()'],['save','keepPassage()'],['url','const page = readingPage();'],
    ['reload','location.reload()'],['replace','location.replace(page)'],
  ],'The old position is captured before choosing one browser navigation operation.');
  t.prove('After saving position an unchanged URL reloads and a different URL replaces the location',
    and(r.did('finish'),r.did('save'),eq(r.did('reload'),unchanged),eq(r.did('replace'),not(unchanged))));
  const scroll=t.real('scrollY'),top=t.real('elementTop'),height=t.real('viewportHeight');
  const mark=local(step,'mark'),filter=all(step,ts.isArrowFunction);
  assert.equal(filter.length,1);
  assert.equal(mark.initializer.getText(),"[...document.querySelectorAll('#page .post-body h2[id], #page section.entry[id], #page .post-cover[id]')]\n      .filter((node) => node.getBoundingClientRect().top < innerHeight * .4).pop()");
  const candidate=predicate(filter[0].body,{'node.getBoundingClientRect().top':real(top),innerHeight:real(height)});
  const s=recordedFlow(t,source,step,'stepInside',{scrollY:real(scroll),'page.href !== location.href':flag(not(unchanged))},[
    ['copy','const page = new URL(location.href);'],['delete',"page.searchParams.delete('view')"],['clear',"page.hash = ''"],
    ['search',mark.parent.parent],['set',"page.hash = mark?.id ?? ''"],['replace','replaceLocation(page)'],
  ],'The URL equality input refers to the computed address. The filter uses ideal real-valued coordinates. DOM order and browser URL normalization are external.');
  t.prove('The current hash is cleared near the top and a heading is looked up only at 80 pixels or farther',
    and(s.did('delete'),eq(s.did('clear'),op('<',scroll,'80.0')),eq(s.did('search'),op('>=',scroll,'80.0')),eq(s.did('set'),s.did('search'))));
  t.prove('A marker must be above the forty-percent line and replacement requires a changed URL',
    and(eq(candidate,op('<',op('*','5.0',top),op('*','2.0',height))),eq(s.did('replace'),not(unchanged))));
  source.account(t,filter[0],'markAboveThreshold','body',{notes:'Real-valued geometric test for an individual marker.'});
  assert.equal(article.body.getText(),"document.querySelector('#page article.post, #page section.post-list')");
  source.account(t,article,'article','shape',{notes:'Exact selector for an article or a post list.'});
  let cases=0;
  for(const key of [false,true])for(const samePath of [false,true])for(const saved of [undefined,'','section'])for(const model of [false,true]){
    const path=model?'/portfolio/project/':'/blog/current/';
    const initial=new URL('file:///blog/current/?model=a&keep=one&try=1&view=3d&model=b&keep=two#old');
    const {readingPage}=fragment([root],['readingPage'],{URL,location:initial,linkedModel:()=>model?'project':undefined,
      readerPort:{place:()=>key?{anchor:saved,url:(samePath?path:'/else/')+'#prior'}:undefined}});
    const got=readingPage();
    assert.equal(got.pathname,path);
    assert.deepEqual([...got.searchParams],[['keep','one'],['view','read'],['keep','two']]);
    assert.equal(got.hash,key&&samePath&&saved!==undefined?saved?'#'+saved:'':'#old');
    cases++;
  }
  t.facts={addressReplays:cases};
  return t;
}

function offer(source,tree){
  const root=fn(tree,'offer'),enter=call(root,'enter.addEventListener'),leave=call(root,'leave.addEventListener');
  assert.equal(enter.arguments[0].text,'click');assert.equal(leave.arguments[0].text,'click');
  const t=new Theory('offer','Manual entry, repeat visits and restoration of the plain page');
  const button=t.bool('enterButton'),exit=t.bool('hasLeave'),ready=t.bool('bootReady'),gl=t.bool('probeWorks');
  const install=recordedFlow(t,source,root,'offer',{'enter instanceof HTMLButtonElement':flag(button),leave:flag(exit)},[
    ['root','const html = document.documentElement;'],['buttons',"const enter = document.querySelector('[data-enter]'), leave = document.getElementById('leave');"],
    ['initial','let ready = false, position = 0;'],['show','enter.hidden = false'],['enter',enter.parent],['leave',leave.parent],
  ],'One installation with stable DOM identities.');
  t.prove('The enter control and both listeners are installed only if both buttons exist',
    and(...['show','enter','leave'].map(n=>eq(install.did(n),and(button,exit)))));
  const cb=enter.arguments[1],start=cb.body.statements.at(-1);
  const e=recordedFlow(t,source,cb,'enterClick',{ready:flag(ready),'hasWebGL2()':flag(gl)},[
    ['hide','enter.hidden = true'],['fallback','stayPlain()'],['save','position = window.scrollY'],['address','stepInside()'],
    ['station',"html.className = 'station'"],['top','window.scrollTo(0, 0)'],['leave','leave.hidden = false'],['focus','leave.focus({ preventScroll: true })'],
    ['mark',"html.toggleAttribute('data-entering', true)"],['begin',start],
  ],'The click is assumed to be delivered. The ready flag represents completed startup. It does not prevent a second programmatic click while startup is pending.');
  const accept=or(ready,gl),launch=and(not(ready),gl);
  t.prove('First-time failure invokes fallback without changing the page class or position',
    and(eq(e.did('fallback'),not(accept)),...['save','address','station','top','leave','focus'].map(n=>eq(e.did(n),accept))));
  t.prove('An already ready page re-enters without requesting another start',
    and(eq(e.did('begin'),launch),eq(e.did('mark'),launch),e.once('begin')));
  const links=all(start,ts.isArrowFunction);
  assert.equal(links.length,3);
  assert.equal(start.expression.expression.expression.name.getText(),'finally');
  assert.equal(call(start,'start').arguments.length,0);
  const hit=t.bool('startRejects');
  const [done,fail,clean]=links;
  assert.equal(done.body.getText(),'{ ready = true; }');
  assert.equal(fail.body.getText(),"stayPlain(String(error), 'load')");
  assert.equal(clean.body.getText(),"html.removeAttribute('data-entering')");
  for(const [i,fn] of links.entries())source.account(t,fn,['markStarted','startRejected','unmarkEntering'][i],'shape',
    {notes:'Exact Promise continuation. Fulfillment here means start resolved. Its own error handling can also resolve normally.'});
  const active=or(ready,and(e.did('begin'),not(hit)));
  t.prove('A rejected start cannot mark an initially unready page ready',implies(and(hit,not(ready)),not(active)));
  const changed=t.bool('changedPath'),had=t.bool('originalArticle'),exists=t.bool('hasArticle'),loader=t.bool('loaderComplete');
  const l=recordedFlow(t,source,leave.arguments[1],'leaveClick',{ready:flag(ready),'location.pathname !== original':flag(changed),
    hasArticle:flag(had),'article()':flag(exists),"document.querySelector('#loader.done')":flag(loader)},[
    ['reload','readHere()'],['replace','replaceLocation(readingPage())'],['browse',"html.className = 'browse'"],['title','document.title = originalTitle'],
    ['hide','leave.hidden = true'],['show','enter.hidden = false'],['focus','enter.focus({ preventScroll: true })'],['restore','window.scrollTo(0, position)'],
  ],'The loader, path and article are tested in this callback. Browser navigation and focus behavior are external.');
  const keep=and(ready,not(changed),or(not(had),exists),loader);
  t.prove('Only a ready, complete and still-matching page restores title, position and controls in place',
    and(eq(l.did('reload'),not(keep)),...['replace','browse','title','hide','show','focus','restore'].map(n=>eq(l.did(n),keep))));
  t.cover('An original article can force reading recovery after it disappears',and(ready,loader,not(changed),had,not(exists),l.did('reload')));
  return t;
}

export function pageMode(source){
  const tree=source.tree(entryFile);
  return [reading(source,tree),offer(source,tree)];
}
