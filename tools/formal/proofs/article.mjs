// First-reader mount, teardown and the complete set of local input handlers.
import assert from 'node:assert/strict';
import { ts, fn, local, call } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment, effectValue } from '../lib/control.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, and, or, eq, op, not, implies, ite, between } from '../lib/logic.mjs';
import { articleFile } from './ownership.mjs';

function mounting(source,root) {
  const t=new Theory('article','Early article ownership, mounting and contents');
  const connected=t.bool('connected'),closed=t.bool('readerClosed'),later=t.bool('stillConnected');
  const error=t.bool('fetchRejected'),adopted=t.bool('inReader'),heading=t.bool('hasTitle');
  const anchor=t.bool('hasAnchor'),projects=t.bool('projectPath'),length=t.int('headingCount'),prefix=t.int('built');
  const more=op('<',prefix,length);
  t.assume(between(prefix,0,length));
  const f=new Flow(t,source,root,'startArticle',{
    'status.isConnected':flag(connected),"document.querySelector('#reader.open')":flag(not(closed)),
    "article.closest('#reader')":flag(adopted),heading:flag(heading),anchor:flag(anchor),
    projects:flag(projects),"'/portfolio/'":num(1),"'/blog/'":num(2),'back.href':num(0),
    attached:flag(false),watched:flag(false),mounted:flag(false),count:num(prefix),
  });
  const bindings=new Map([
    ['parent','status.parentElement!'],['projects',"path.startsWith('/portfolio/')"],['heading',"article.querySelector('h1')"],
    ['anchor',"location.hash && scroll.querySelector<HTMLElement>('#' + CSS.escape(location.hash.slice(1)))"],
  ]);
  const nodes={section:'section',head:'div',back:'a',title:'span',close:'button',scroll:'div',rail:'nav',caption:'p',list:'ol',item:'li',link:'a'};
  const style=['section.className','section.dataset.path','head.className','back.className','back.textContent','title.className',
    'title.textContent','close.type','close.className','close.title','scroll.className','scroll.tabIndex','rail.className',
    'caption.textContent','link.href','link.textContent','scroll.scrollTop'];
  const effects=['section.setAttribute','title.setAttribute','close.setAttribute','rail.setAttribute','head.append','scroll.append',
    'item.append','list.append','rail.append','section.append','size','parent.removeAttribute','addEventListener','observer.observe',
    'status.replaceWith','scroll.focus','close.addEventListener','section.addEventListener','scroll.addEventListener',
    'link.addEventListener','back.addEventListener'];
  f.action=(stmt,pc,row)=>{
    const log=(name,data={})=>{row.effect=name;f.emit(name,pc,data);};
    if(ts.isForOfStatement(stmt)){
      assert.equal(stmt.initializer.getText(),'const heading');
      assert.equal(stmt.expression.getText(),"article.querySelectorAll<HTMLElement>('.post-body h2[id]')");
      const [body,end]=f.condition(pc,more,stmt,'one arbitrary heading');
      const iteration=f.walk(stmt.statement,body);
      assert.deepEqual(iteration,outcome(body));
      log('build contents');
      return outcome(or(end,iteration.next));
    }
    if(ts.isVariableStatement(stmt)){
      assert.equal(stmt.declarationList.declarations.length,1);
      const d=stmt.declarationList.declarations[0],name=d.name.getText(),rhs=d.initializer;
      log(name);
      if(name==='article'){
        assert.equal(rhs.getText(),'await articleFor(path)');
        const res=f.mayThrow(stmt,pc,error,'article rejection');
        f.set('status.isConnected',flag(later),res.next);
        return res;
      }
      if(Object.hasOwn(nodes,name))assert.equal(rhs.getText(),"document.createElement('"+nodes[name]+"')");
      else if(name==='size')assert(ts.isArrowFunction(rhs));
      else if(name==='observer')assert(ts.isNewExpression(rhs)&&rhs.expression.getText()==='MutationObserver');
      else assert.equal(rhs.getText(),bindings.get(name),'Unexpected article binding '+name);
      return outcome(pc);
    }
    const e=expression(stmt);
    if(ts.isBinaryExpression(e)){
      const [name,rhs]=assignment(e);
      if(name==='back.href')f.set(name,f.read(rhs),pc);
      else assert(style.includes(name),'Unexpected article write '+name);
      if(name==='link.href')assert.equal(rhs.getText(),"path + '#' + heading.id");
      if(name==='section.dataset.path')assert.equal(rhs.getText(),'path');
      if(name==='scroll.scrollTop')assert.equal(rhs.getText(),'anchor.offsetTop');
      log(name,{mounted:f.get('mounted')});
    }else{
      assert(ts.isCallExpression(e));
      const name=e.expression.getText();
      assert(effects.includes(name),'Unexpected article effect '+name);
      log(name,{watching:f.get('watched'),attached:f.get('attached'),mounted:f.get('mounted')});
      if(name==='scroll.append'){
        assert.equal(e.arguments[0].getText(),'article');f.set('attached',flag(true),pc);
      }
      if(name==='list.append'){
        assert.equal(e.arguments[0].getText(),'item');f.set('count',num(op('+',f.get('count'),1)),pc);
      }
      if(name==='observer.observe'){
        assert.equal(e.getText(),'observer.observe(parent, { childList: true, subtree: true })');
        f.set('watched',flag(true),pc);
      }
      if(name==='status.replaceWith'){
        assert.equal(e.getText(),'status.replaceWith(section)');f.set('mounted',flag(true),pc);
      }
      if(name==='addEventListener')assert.equal(e.getText(),"addEventListener('resize', size)");
    }
    return outcome(pc);
  };
  const result=f.run('control','All statements and installation points. The contents loop models one arbitrary prefix of the static heading list. DOM operations complete without reentry. Article fetch can reject. Path classification, ownership and lookup results are inputs.');
  const start=and(connected,closed),ok=and(start,not(error),later,not(adopted));
  const mounted=f.calls('status.replaceWith')[0],scroll=f.calls('scroll.focus')[0];
  t.prove('A first reader fetch can fail only after the initial ownership check',
    and(eq(f.did('article'),start),eq(result.fail,and(start,error))));
  t.prove('Only a live status and an unclaimed, resolved article can reach the mount',
    and(eq(f.get('mounted'),ok),eq(mounted.pc,ok),f.once('status.replaceWith'),eq(result.next,ok)));
  t.prove('A rejected or obsolete read cannot leave a resize listener, observer, focus or attached article',
    and(...['scroll.append','scroll.focus','observer.observe','addEventListener','size','back.addEventListener'].map(n=>eq(f.did(n),ok))));
  t.prove('The article is attached and watched before replacing status, and focus follows the replacement',
    and(implies(mounted.pc,and(mounted.data.watching,mounted.data.attached)),implies(scroll.pc,scroll.data.mounted)));
  t.prove('Back goes to the room selected by the article path',
    eq(f.get('back.href'),ite(ok,ite(projects,1,2),0)));
  t.prove('Title and anchor behavior require their corresponding element',
    and(eq(f.did('scroll.addEventListener'),and(ok,heading)),eq(f.did('scroll.scrollTop'),and(ok,anchor)),
      implies(f.did('scroll.scrollTop'),f.calls('scroll.scrollTop')[0].data.mounted)));
  const another=and(ok,more);
  t.prove('Every remaining heading produces exactly one linked list item and mouse handler',
    and(...['link.href','link.addEventListener','item.append','list.append'].map(n=>and(eq(f.did(n),another),f.once(n))),
      eq(f.get('count'),ite(another,op('+',prefix,1),prefix))));
  t.prove('The contents loop preserves the prefix bound and decreases the remaining heading count',
    and(between(f.get('count'),0,length),implies(another,op('<',op('-',length,f.get('count')),op('-',length,prefix)))));
  t.cover('Ownership can change during a successful fetch',and(start,not(error),later,adopted,not(ok)));
  t.cover('The final heading can be added on a project page',and(another,projects,eq(f.get('count'),length)));
  return t;
}

function handlers(source,root) {
  const t=new Theory('article-input','Reader keyboard, mouse, scroll, resize and teardown callbacks');
  const mod=['button','ctrlKey','altKey','metaKey','shiftKey'].map(k=>['event.'+k,t.bool(k)]);
  const escape=t.bool('escape'),prevented=t.bool('alreadyHandled'),attached=t.bool('sectionLive'),contains=t.bool('containsArticle');
  const scroll=t.int('scrollTop'),top=t.int('offsetTop'),height=t.int('headingHeight'),width=t.int('viewportWidth');
  t.assume(op('>=',height,0),op('>',width,0));
  const mods=Object.fromEntries(mod.map(([key,v])=>[key,flag(v)]));
  const plain=not(or(...mod.map(([,v])=>v)));
  const actions=[
    ['section','keydown','escape',and(escape,not(prevented)),['event.preventDefault()','event.stopPropagation()','follow(back)']],
    ['back','click','backClick',plain,['event.preventDefault()','follow(back)']],
    ['link','click','headingClick',plain,['event.preventDefault()','scroll.scrollTop = heading.offsetTop - 18','scroll.focus({ preventScroll: true })']],
    ['observer','','disconnectArticle',not(and(attached,contains)),["removeEventListener('resize', size)",'observer.disconnect()','section.remove()']],
  ];
  for(const [where,event,name,enabled,effects] of actions){
    const init=event?call(root,where+'.addEventListener'):local(root,where).initializer;
    if(event)assert.equal(init.arguments[0].text,event);
    const cb=init.arguments[event?1:0];
    const f=new Flow(t,source,cb,name,{...mods,'event.key':num(ite(escape,1,0)),"'Escape'":num(1),
      'event.defaultPrevented':flag(prevented),'section.isConnected':flag(attached),'scroll.contains(article)':flag(contains),
      'heading.offsetTop':num(top),'scroll.scrollTop':num(scroll)});
    const ordered=[];
    f.action=(stmt,pc,row)=>{
      const e=expression(stmt),text=e.getText();
      ordered.push(text);row.effect=text;f.emit(text,pc);
      if(ts.isBinaryExpression(e)){
        const [key,rhs]=assignment(e);f.set(key,f.read(rhs),pc);
      }
      return outcome(pc);
    };
    f.run('control','Each callback executes atomically against the event or connectivity snapshot. DOM side effects are modeled as requests.');
    assert.deepEqual(ordered,effects);
    t.prove(name+' issues every specified action exactly once on its eligible events and none on other events',
      and(...effects.map(e=>and(eq(f.did(e),enabled),f.once(e)))));
    if(where==='link')t.prove('A contents click requests an eighteen-pixel heading offset and modified input preserves scrolling',
      eq(f.get('scroll.scrollTop'),ite(plain,op('-',top,18),scroll)));
  }
  const close=call(root,'close.addEventListener'),cb=close.arguments[1];
  assert.equal(close.arguments[0].text,'click');assert.equal(cb.body.getText(),'follow(back)');
  source.account(t,cb,'closeClick','shape',{notes:'Single direct call to follow the same Back link.'});
  const size=local(root,'size').initializer,past=call(root,'scroll.addEventListener').arguments[1];
  assert.equal(size.body.statements.length,3);assert.equal(past.body.statements.length,1);
  assert.equal(local(size,'frame').initializer.getText(),'readerFrame(innerWidth, readerBounds(innerWidth, innerHeight))');
  const style=call(size,'Object.assign');
  assert.equal(style.arguments[0].getText(),'section.style');
  for(const key of ['width','height','transform'])assert.equal(effectValue(style.arguments[1],key).getText(),
    'frame.'+key+(key==='transform'?'':" + 'px'"));
  const phone=call(size,'section.classList.toggle'),title=call(past,'section.toggleAttribute');
  assert.equal(phone.arguments[0].text,'phone');assert.equal(title.arguments[0].text,'data-past-title');
  t.prove('The phone class agrees with the reader breakpoint',
    eq(predicate(phone.arguments[1],{innerWidth:num(width)}),op('<=',width,720)));
  t.prove('The past-title marker switches exactly at the bottom of the heading',
    eq(predicate(title.arguments[1],{'scroll.scrollTop':num(scroll),'heading.offsetTop':num(top),'heading.offsetHeight':num(height)}),
      op('>=',op('-',scroll,top),height)));
  for(const [node,name] of [[size,'size'],[past,'pastTitle']])
    source.account(t,node,name,'body',{notes:'Source predicates for class and attribute toggles. Width, offsets and scroll position are modeled as integers. Size forwards the frame strings.'});
  t.cover('A prevented Escape is a distinct input',and(escape,prevented));
  return t;
}

export function article(source){
  const root=fn(source.tree(articleFile),'startArticle');
  return [mounting(source,root),handlers(source,root)];
}
