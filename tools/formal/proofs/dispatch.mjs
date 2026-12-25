// Address ownership, route restoration and accepted navigation at the shell boundary.
import assert from 'node:assert/strict';
import { fn, local, method, call, all, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment } from '../lib/control.mjs';
import { Theory, op, eq, ne, and, or, not, implies, ite, between } from '../lib/logic.mjs';
import { predicate, flag, num } from '../lib/translate.mjs';
import { bootFile } from './handoff.mjs';

function resolve(source,boot){
  const t=new Theory('resolve','Accepted route and validated history restoration');
  const path=t.int('roomFromPath'), read=t.int('readFromPath'), stored=t.int('savedRoom'), address=t.int('savedURL');
  const match=t.bool('historyMatches'), valid=t.bool('savedReadingValid');
  t.assume(between(path,1,6),between(stored,0,7),op('>=',read,0),op('>',address,0));
  const r=local(boot,'route').initializer,isRoom=local(boot,'isRoom').initializer;
  const member=value=>predicate(isRoom.body,{
    "typeof id === 'string'":flag(ne(value,0)),'Object.hasOwn(content.rooms, id)':flag(between(value,1,6)),
  });
  const f=new Flow(t,source,r,'route',{
    'next.id':num(path),'next.read':num(read),'saved.url':num(address),'saved.room':num(stored),
    'isRoom(saved.room)':flag(member(stored)),saved:flag(false),'history.get() === here':flag(match),
  });
  f.action=(stmt,pc,item)=>{
    if(ts.isVariableStatement(stmt)){
      const ds=stmt.declarationList.declarations;
      if(ds[0].name.getText()==='where'){
        assert.equal(stmt.getText(),'const where = split(here), next = routeOf(where);');item.effect='parse';
      }else{
        assert.equal(ds.length,1);
        const expr=ds[0].initializer;
        assert.equal(expr.whenTrue.getText(),'savedReading(where.pathname + where.hash)');
        assert.equal(expr.whenFalse.getText(),'null');
        f.set('saved',flag(and(f.test(expr.condition),valid)),pc);item.effect='look up reading';
      }
    }else{
      const e=expression(stmt),key=e.left.getText();
      assert(ts.isBinaryExpression(e));
      if(key==='next.read'){
        assert.equal(e.operatorToken.getText(),'??=');
        f.set(key,f.read(e.right),and(pc,eq(f.get(key),0)));
      }else{
        assert.equal(key,'next.id');assert.equal(e.operatorToken.getText(),'=');
        f.set(key,f.read(e.right),pc);
      }
      item.effect=key;
    }
    return outcome(pc);
  };
  f.returned=(expr,pc)=>{assert.equal(expr.getText(),'next');f.emit('result',pc);};
  f.run('body','Consumes the room and reader of the address proof and a savedReading result. Unknown nonempty room tokens are outside the six valid identities.');
  const restore=and(match,valid),override=and(restore,between(stored,1,6));
  t.prove('A route always returns a registered room, even with invalid saved history',
    and(f.did('result'),between(f.get('next.id'),1,6)));
  t.prove('Only an exact, valid history match may replace the room',
    eq(f.get('next.id'),ite(override,stored,path)));
  t.prove('An explicit reader path wins and an empty one can inherit the saved reading',
    eq(f.get('next.read'),ite(and(restore,eq(read,0)),address,read)));
  t.prove('The room test rejects absent and unknown identities',eq(member(stored),between(stored,1,6)));
  t.cover('Saved history can resume in a different registered room',and(ne(path,stored),override));
  source.account(t,isRoom,'isRoom','body',{notes:'Content membership and string validation for the registered room identity classes.'});
  return t;
}

function ownership(source,boot){
  const t=new Theory('router','Internal writes, delivered addresses and direct room requests');
  const here=t.int('current'),to=t.int('requestedURL'),delivered=t.int('deliveredURL');
  const replace=t.bool('replace'), external=t.bool('routerAttached'), mine=t.bool('owned'), started=t.bool('started');
  const inflight=t.bool('pending'),failed=t.bool('failed'),room=t.int('targetRoom'),shown=t.int('shown');
  t.assume(between(room,1,7),between(shown,0,6));
  const busy=local(boot,'busy').initializer;
  const blocked=predicate(busy.body,{inflight:flag(inflight),failed:flag(failed)});
  source.account(t,busy,'busy','body',{notes:'The inflight marker or a failed shell blocks direct requests.'});
  const write=new Flow(t,source,fn(boot,'go'),'go',{
    here:num(here),url:num(to),write:flag(external),member:flag(mine),replace:flag(replace),
  });
  const accept=new Flow(t,source,method(local(boot,'sink'),'arrived'),'arrived',{
    here:num(here),address:num(delivered),mine:flag(mine),started:flag(started),member:flag(mine),
  });
  const lead=new Flow(t,source,fn(boot,'lead'),'lead',{
    'busy()':flag(blocked),'isRoom(id)':flag(between(room,1,6)),id:num(room),'station.room.get().id':num(shown),
  });
  for(const f of [write,accept,lead]) {
    f.action=(node,pc,item)=>{
      if(ts.isVariableStatement(node)){
        assert.equal(node.getText(),'const mine = own.has(address);');
        item.effect='read ownership';return outcome(pc);
      }
      const e=expression(node);
      if(ts.isBinaryExpression(e)){
        const [target,rhs]=assignment(e);
        assert.equal(target,'here');f.set('here',f.read(rhs),pc);item.effect='here';
      }else{
        const op=e.expression.getText();
        const forms={'own.add':'own.add(url)','own.clear':'own.clear()','history.set':'history.set({ value: url, replace })',
          write:'write(url, replace)',rememberModel:'rememberModel()',reconcile:'reconcile()',remember:'remember(link)',go:'go(urlFor(id))'};
        assert.equal(e.getText(),forms[op]);
        if (op==='own.add') f.set('member',flag(true),pc);
        if (op==='own.clear') f.set('member',flag(false),pc);
        f.emit(op,pc,{current:f.vars.here?.code,owns:f.vars.member?.code});
        item.effect=op;
      }
      return outcome(pc);
    };
    f.run('control','Reasoning is per delivered address. The router and downstream calls are external. Delivery order and permanent suppression of delayed echoes are not assumed.');
  }
  t.prove('A go operation updates here and uses exactly one URL writer with the supplied replace flag',
    and(eq(write.get('here'),to),eq(write.did('history.set'),not(external)),eq(write.did('write'),external),
      eq(write.did('rememberModel'),not(external)),eq(write.did('own.add'),external)));
  t.prove('The router write is issued only after ownership and the requested URL are recorded',
    implies(write.did('write'),and(write.calls('write')[0].data.owns,eq(write.calls('write')[0].data.current,to))));
  t.prove('A delivered address always clears remembered write ownership',and(accept.did('own.clear'),not(accept.get('member'))));
  t.prove('Only a matching internal delivery takes the model bookmark path',
    and(eq(accept.did('rememberModel'),mine),eq(accept.get('here'),ite(mine,here,delivered))));
  t.prove('Only a new external address in a started shell triggers reconciliation',
    eq(accept.did('reconcile'),and(not(mine),ne(delivered,here),started)));
  const allowed=and(not(failed),not(inflight),between(room,1,6),ne(room,shown));
  assert.deepEqual(lead.effects.map(e=>e.name),['remember','go','reconcile']);
  t.prove('A direct room command bookmarks, navigates and reconciles only while free and changing rooms',
    and(...lead.effects.map(e=>eq(e.pc,allowed))));
  const heard=local(boot,'heard').initializer;
  const attach=local(boot,'sink').initializer.properties.find(p=>p.name.getText()==='attach').initializer;
  assert.equal(heard.body.getText(),'sink.arrived(location.pathname + location.search + location.hash)');
  assert.equal(attach.body.getText(),"{ write = fn; removeEventListener('popstate', heard); }");
  source.account(t,heard,'heard','shape',{notes:'Direct address projection checked structurally.'});
  source.account(t,attach,'sink.attach','shape',{notes:'Checks assignment of the router writer and removal of the temporary popstate listener.'});
  return t;
}

function failure(source,boot){
  const t=new Theory('failure','Failure handling, cancellation and fallback selection');
  const failed=t.bool('alreadyFailed'),reported=t.bool('reported'),page=t.bool('page'),layer=t.bool('layer'),owner=t.bool('pending');
  const cancel=fn(boot,'cancelEntry');
  assert.equal(cancel.body.statements.length,1);
  const abort=call(cancel,'inflight?.cancel.abort');
  assert.equal(abort.getText(),'inflight?.cancel.abort()');
  source.account(t,cancel,'cancelEntry','body',{notes:'Optional chaining forwards cancellation only to an existing inflight controller.'});
  const f=new Flow(t,source,fn(boot,'fail'),'fail',{
    failed:flag(failed),"document.getElementById('loader')?.dataset.failed":flag(reported),
    "document.getElementById('page')":flag(page),layer:flag(layer),
  });
  f.action=(stmt,pc,item)=>{
    const e=expression(stmt);
    if(ts.isBinaryExpression(e)){
      const [name,value]=assignment(e);assert.equal(name,'failed');
      f.set(name,f.read(value),pc);item.effect='latch failure';
    }else{
      const name=e.expression.getText();
      assert(['cancelEntry','readerPort.finishJump','keepPassage','st?.setActive','console.error','window.stationPlain','layer.fail',
        'showFailure','coverFailure'].includes(name));
      if(name==='st?.setActive')assert.equal(e.arguments[0].getText(),'false');
      f.emit(name,pc,{failed:f.get('failed')});item.effect=name;
    }
    return outcome(pc);
  };
  f.run('control','Assumes stable page presence during the call and nonthrowing external effects. A previously reported failure can return without setting the shell flag.');
  const run=and(not(failed),not(reported));
  t.prove('An already reported failure does not dispatch any duplicate recovery operations',
    and(eq(f.get('failed'),or(failed,run)),...f.effects.map(e=>implies(e.pc,run))));
  t.prove('A first error latches failure before requesting cancellation, preserving reading and deactivating the station',
    and(...['cancelEntry','readerPort.finishJump','keepPassage','st?.setActive'].map(k=>
      and(eq(f.did(k),run),f.once(k),implies(f.did(k),f.calls(k)[0].data.failed)))));
  t.prove('Of all calls of fail only a first failure with an existing entry can abort that entry',
    eq(and(f.did('cancelEntry'),owner),and(run,owner)));
  t.prove('Page presence and layer availability select the corresponding fallback operations',
    and(eq(f.did('window.stationPlain'),and(run,page)),eq(f.did('coverFailure'),and(run,not(page))),
      eq(f.did('layer.fail'),and(run,layer)),eq(f.did('showFailure'),and(run,not(layer)))));
  t.cover('A loader notice can already be visible before the local failure flag is set',and(reported,not(failed)));
  const lost=all(boot,n=>ts.isCallExpression(n)&&n.expression.getText()==='canvas.addEventListener')[0].arguments[1];
  const g=new Flow(t,source,lost,'lost context',{failed:flag(failed)});
  g.action=(stmt,pc,item)=>{
    const e=expression(stmt);
    if(ts.isBinaryExpression(e)){
      const [name,value]=assignment(e);assert.equal(name,'failed');
      g.set(name,g.read(value),pc);item.effect='latch failure';
    }else{
      assert.equal(e.getText(),'cancelEntry()');
      g.emit('cancelEntry',pc,{failed:g.get('failed')});item.effect='cancelEntry';
    }
    return outcome(pc);
  };
  g.run('control','The handler of src/main.js hears the same event first. It shows the standard page and marks the loader as failed, or it leaves for the reading page. After that mark fail returns at once, so this handler sets the flag by itself.');
  t.prove('A lost graphics context latches the failure and then asks for the cancellation of a pending entry, also after the page has reported the failure',
    and(eq(g.get('failed'),'true'),eq(g.did('cancelEntry'),'true'),g.calls('cancelEntry')[0].data.failed));
  return t;
}

export function dispatch(source) {
  const boot=fn(source.tree(bootFile),'boot');
  return [resolve(source,boot),ownership(source,boot),failure(source,boot)];
}
