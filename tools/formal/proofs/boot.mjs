// Top-level shell boot, data and layer errors, input wiring and automatic entry.
import assert from 'node:assert/strict';
import { ts, fn, local } from '../lib/source.mjs';
import { Flow, expression, outcome, assignment } from '../lib/control.mjs';
import { Theory, and, or, not, eq, implies, ite } from '../lib/logic.mjs';
import { flag, num } from '../lib/translate.mjs';
import { bootFile } from './handoff.mjs';

const declarations=new Set(['Q','canvas','html/plain','st/layer/failed','inflight','requested','titles','named','optionsInUrl',
  'search','{ roomAt, route: routeOf, urlFor }','history','dir','here','own','write','started/silent/unturn/input','route','busy',
  'isRoom','host','station','activate','setMode','sink','heard','why','options','mounted','focusNow','can','wired','touched','offer']);
const orders=new Set(['furnish','optionsInUrl.set','optionsInUrl.delete','history.set','activate','new MutationObserver(activate).observe',
  'readerPort.setFollow','readerPort.setTitled','connectDoors','station.setActive','cancelEntry','station.dispose','mounted.fail',
  'coverFailure','station.focused.subscribe','station.room.subscribe','wired.size','wireKeys','exposeLobby','startRoom']);
export function boot(source){
  const root=fn(source.tree(bootFile),'boot'),t=new Theory('boot','Station boot across loading, layer failure and automatic entry');
  const keys=['dataRejected','blog','hasArticle','listed','view3d','indexPath','createFailed','development','plainAtStart','saveAtStart',
    'layerAvailable','failedByMount','hasPage','turn','turnBound','busy','plainAtWiring','saveAtWiring','offerRejected',
    'entryRejected','failedByEntry','plainAfterEntry','readable','touched','nearTop'];
  const [dataError,blog,article,listed,explicit,idx,createError,dev,plain0,save0,layer,atMount,page,turn,bound,busy,plain1,
    save1,offerError,enterError,atEnd,plain2,read,touched,top]=keys.map(k=>t.bool(k));
  t.assume(implies(atMount,atEnd));
  const f=new Flow(t,source,root,'boot',{
    '/^\\/blog\\/[^/]+\\/$/.test(requested)':flag(blog),"document.querySelector('#page article.post, .first-article article.post')":flag(article),
    'site.posts.some(({ url }) => url === requested)':flag(listed),"new URLSearchParams(location.search).get('view') === '3d'":flag(explicit),
    'dir !== location.pathname':flag(idx),DEV:flag(dev),'plain()':flag(plain0),'navigator.connection?.saveData':flag(save0),
    layer:flag(false),early:flag(false),failed:flag(false),"document.getElementById('page')":flag(page),
    'station.turn':flag(turn),unturn:flag(bound),'busy()':flag(busy),started:flag(false),'station.reads(route().read)':flag(read),
    touched:flag(touched),scrollY:num(ite(top,0,80)),
  });
  const guards=[],modes=[];
  f.guard=e=>{guards.push(e);return f.test(e);};
  const early=local(root,'early').initializer;
  f.action=(n,pc,row)=>{
    const mark=(k,data={})=>{row.effect=k;f.emit(k,pc,data);};
    if(ts.isFunctionDeclaration(n)){
      mark('declare '+n.name.text);return outcome(pc);
    }
    if(ts.isForOfStatement(n)){
      assert.equal(n.expression.getText(),"['scroll', 'keydown', 'pointerdown', 'wheel']");
      assert.equal(n.initializer.getText(),'const type');
      mark('watch user input');
      const step=f.walk(n.statement,pc);assert.deepEqual(step,outcome(pc));return step;
    }
    if(ts.isVariableStatement(n)){
      const vars=n.declarationList.declarations,key=vars.map(v=>v.name.getText()).join('/');
      if(key==='[content, site]'){
        assert.equal(vars[0].initializer.getText(),'await data');mark('data');return f.mayThrow(n,pc,dataError,'data rejection');
      }
      if(key==='early')f.set('early',f.read(early),pc);
      else if(key==='entering'){
        const cond=vars[0].initializer;assert.equal(cond.whenTrue.getText(),'enterRoom(route().id)');assert.equal(cond.whenFalse.getText(),'null');
        const [start]=f.condition(pc,f.test(cond.condition),n,'enter before mount');
        mark('early start',{started:f.get('started')});f.effects.at(-1).pc=start;
        return outcome(pc);
      }else assert(declarations.has(key),'Unknown boot declaration '+key);
      mark('bind '+key);return outcome(pc);
    }
    let e=expression(n);
    if(ts.isBinaryExpression(e)){
      const [key,value]=assignment(e);
      if(key==='st'){
        assert.equal(value.getText(),'createStation(canvas, content, site, host)');mark('create');
        return f.mayThrow(n,pc,createError,'station construction error');
      }
      if(key==='layer'){
        assert(ts.isAwaitExpression(value));assert.equal(value.expression.expression.name.text,'catch');
        assert.equal(value.expression.expression.expression.expression.name.text,'then');
        assert.equal(value.expression.expression.expression.expression.expression.getText(),'Promise.all([pageLayer, demo])');
        mark('mount');f.set('layer',flag(layer),pc);f.set('failed',flag(atMount),pc);
        f.set('plain()',flag(plain1),pc);f.set('navigator.connection?.saveData',flag(save1),pc);
      }else if(key==='started'||key==='failed'){
        f.set(key,f.read(value),pc);mark(key);
      }else {
        assert(['window.__modules','input','unturn'].includes(key));mark(key);
      }
      return outcome(pc);
    }
    if(ts.isAwaitExpression(e)){
      const text=e.expression.getText();
      if(text==='entering'){
        mark('wait after failed mount');
        return f.mayThrow(n,pc,and(f.get('early'),enterError),'early entry rejection');
      }
      if(text==='offer()'){
        mark('wait for request');return f.mayThrow(n,pc,offerError,'manual offer rejection');
      }
      assert.equal(text,'(entering ?? enterRoom(route().id))');
      mark('join entry',{started:f.get('started')});f.emit('late start',and(pc,not(f.get('early'))));
      const res=f.mayThrow(n,pc,enterError,'entry rejection');
      f.set('failed',flag(atEnd),res.next);f.set('plain()',flag(plain2),res.next);
      return res;
    }
    if(ts.isVoidExpression(e))e=e.expression;
    assert(ts.isCallExpression(e));const name=e.expression.getText();
    if(name==='addEventListener')mark('on '+e.arguments[0].getText());
    else if(name==='canvas.addEventListener'){
      assert.equal(e.arguments[0].getText()+' '+e.arguments[2].getText(),"'webglcontextlost' { once: true }");mark('on lost context');
    }else if(name==='stayPlain'){
      const arg=e.arguments[0].getText();
      mark(arg.includes('library index')?'unknown article':arg.includes('WebGL2')?'no station':'no layer',{failed:f.get('failed')});
    }else if(name==='setMode'){
      modes.push(e.arguments[0]);mark(name);
    }else if(name==='stepIn'||name==='offer().then')mark(name);
    else {assert(orders.has(name),'Unknown boot effect '+name);mark(name);}
    return outcome(pc);
  };
  const result=f.run('control','Top-level boot statements and every early exit. The four input types have the same handler. DOM state, connection, UI mode, mount result and failure flags are sampled at their respective phases, so the claims also hold for a page that is plain without a failure. During the start of a shipped page only a lost graphics context gives a plain page, and it also sets the failure flag. Data, creation, offer and entry exceptions are modeled. Synchronous UI and fallback operations otherwise return normally.');
  source.review('Station boot orchestration',[root],'9e96f0d63751f9d422554849c7b9c626bd296b267cc140f717d5a1727f80933b',[...guards,early,...modes]);
  const bad=and(blog,article,not(listed)),ready=and(not(dataError),not(bad)),create=and(ready,not(createError));
  const earlyStart=and(create,not(and(plain0,save0))),wire=and(create,layer),request=and(wire,plain1,save1);
  const join=and(wire,not(and(request,offerError))),done=and(join,not(enterError),not(atEnd));
  const abort=and(create,not(layer)),d=key=>f.did(key);
  const place=k=>f.effects.findIndex(e=>e.name===k),ears=['on lost context',"on 'error'","on 'unhandledrejection'"];
  t.prove('Before its first wait every start listens for a lost graphics context, for errors and for refused promises',
    and(...ears.map(k=>eq(d(k),'true')),String(ears.every(k=>place(k)<place('data')))));
  t.prove('A visible article missing from the library index exits to the plain page before station creation',
    and(eq(d('unknown article'),and(not(dataError),bad)),eq(d('create'),ready),eq(d('furnish'),ready)));
  t.prove('Only the explicit 3D query keeps the mode flag and index paths request a history replacement',
    and(eq(d('optionsInUrl.set'),and(ready,explicit)),eq(d('optionsInUrl.delete'),and(ready,not(explicit))),eq(d('history.set'),and(ready,idx))));
  t.prove('A constructor exception requests fallback without connecting doors or mounting the page',
    and(eq(d('no station'),and(ready,createError)),eq(d('mount'),create),eq(d('connectDoors'),create)));
  t.prove('Only the plain data-saving combination defers an otherwise eligible early entry',
    and(eq(d('early start'),earlyStart),implies(d('early start'),f.calls('early start')[0].data.started)));
  t.prove('Mount failure deactivates and cancels before fallback and waits before disposal',
    and(...['station.setActive','cancelEntry','no layer','wait after failed mount'].map(n=>eq(d(n),abort)),
      implies(d('no layer'),f.calls('no layer')[0].data.failed),eq(d('station.dispose'),and(abort,not(and(earlyStart,enterError))))));
  t.prove('Every mounted page wires input, while an earlier failure also shows the mounted error controls',
    and(eq(d('input'),wire),eq(d('wireKeys'),wire),eq(d('mounted.fail'),and(wire,atMount)),eq(d('coverFailure'),and(wire,atMount,not(page)))));
  t.prove('Turn controls attach only once the station supports turning, is free and has no previous binding',
    eq(d('unturn'),and(wire,turn,not(bound),not(busy))));
  t.prove('Only a plain data-saving page at input wiring waits for manual entry',
    and(eq(d('wait for request'),request),eq(d('watch user input'),and(wire,plain1))));
  t.prove('Joining an entry after setup never starts a second copy of an early request',
    and(eq(d('join entry'),join),eq(d('late start'),and(join,not(earlyStart))),
      not(and(d('late start'),d('early start'))),implies(join,f.calls('join entry')[0].data.started)));
  t.prove('The shell exposes its lobby and starts the room only after a fulfilled live entry',
    and(eq(d('exposeLobby'),done),eq(d('startRoom'),done)));
  t.prove('Automatic entry requires an untouched readable page near its top, otherwise a manual offer is made, and a page with nothing to read stays the standard page',
    and(eq(d('stepIn'),and(done,plain2,read,not(touched),top)),eq(d('offer().then'),and(done,plain2,read,or(touched,not(top)))),
      eq(d('setMode'),and(done,plain2,not(read))),String(modes.length===1&&modes[0].getText()==="''")));
  t.prove('Only rejected data, an awaited manual offer or an awaited entry can escape this boot model',
    eq(result.fail,or(dataError,and(abort,earlyStart,enterError),and(request,offerError),and(join,enterError))));
  t.cover('A mounted layer can fail before an early entry finishes',and(wire,earlyStart,atMount,d('join entry')));
  t.cover('The page layer can reject after a deferred entry was chosen',and(abort,not(earlyStart),d('station.dispose')));
  return t;
}
