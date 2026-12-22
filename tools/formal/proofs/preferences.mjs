// Preference cache, storage exceptions, connection hints and the initial streaming policy.
import assert from 'node:assert/strict';
import { fn, method, one, local, call, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment } from '../lib/control.mjs';
import { flag, num, real, decisions, predicate } from '../lib/translate.mjs';
import { Theory, and, or, not, eq, ne, implies, ite, between, op } from '../lib/logic.mjs';
import { policyFile } from './streaming.mjs';

const tags={"'auto'":num(1),"'economy'":num(2),"'balanced'":num(3),"'ultra'":num(4)};
const valid=x=>between(x,1,4);
const lt=(x,y)=>op('<',x,y), ge=(x,y)=>op('>=',x,y);

function preference(source,tree) {
  const t=new Theory('preference','Texture preferences under invalid input and storage failure');
  const get=fn(tree,'getTextureQuality'),set=fn(tree,'setTextureQuality');
  const old=t.int('cached'), saved=t.int('saved'), choice=t.int('choice');
  const browser=t.bool('hasWindow'), fault=t.bool('storageError');
  const validator=fn(tree,'isTextureQuality').body.statements[0].expression;
  const validate=value=>predicate(validator,{...tags,value:num(value)});
  t.assume(between(old,0,4));
  const env={...tags,preference:num(old),choice:num(choice),saved:num(saved),
    'typeof window === \'undefined\'':flag(not(browser)),'isTextureQuality(saved)':flag(validate(saved)),
    'isTextureQuality(choice)':flag(validate(choice))};
  const reader=new Flow(t,source,get,'getTextureQuality',{...env,result:num(0)});
  reader.action=(n,pc,item)=>{
    assert.equal(n.getText(),'const saved = window.localStorage.getItem(storageKey);');
    item.effect='read storage';reader.emit('read',pc);
    return reader.mayThrow(n,pc,fault,'getItem throws');
  };
  reader.returned=(expr,pc,item)=>{
    if(ts.isBinaryExpression(expr)){
      const [target,value]=assignment(expr);
      assert.equal(target,'preference');
      reader.set(target,reader.read(value),pc);
      item.effect='update preference';
      reader.set('result',reader.vars.preference,pc);
    } else reader.set('result',reader.read(expr),pc);
  };
  const read=reader.run('body','Window availability, existing preferences, storage payload and thrown storage calls are independent inputs.');
  const fallback=ite(and(browser,not(fault),valid(saved)),saved,1);
  const current=ite(ne(old,0),old,fallback);
  t.prove('Reading always returns a supported quality, including absent or throwing storage',
    and(not(read.fail),valid(reader.get('result')),eq(reader.get('result'),current)));
  t.prove('A cached preference takes priority and avoids another storage operation',
    and(eq(reader.did('read'),and(eq(old,0),browser)),eq(reader.get('preference'),ite(browser,current,old))));
  const writer=new Flow(t,source,set,'setTextureQuality',env);
  writer.action=(stmt,pc,item)=>{
    const e=expression(stmt);
    if(ts.isBinaryExpression(e)){
      const [key,rhs]=assignment(e);
      assert.equal(key,'preference');writer.set(key,writer.read(rhs),pc);
      item.effect='cache';writer.emit('cache',pc);
    } else if (e.expression.getText()==='window.localStorage.setItem'){
      assert.equal(e.getText(),'window.localStorage.setItem(storageKey, choice)');
      writer.emit('storage',pc,{cache:writer.get('preference')});item.effect='write storage';
      return writer.mayThrow(stmt,pc,fault,'setItem throws');
    } else {
      assert.equal(e.getText(),"window.dispatchEvent(new CustomEvent('arcadia:quality', { detail: choice }))");
      writer.emit('event',pc);item.effect='dispatch';
    }
    return outcome(pc);
  };
  const write=writer.run('body','The dispatch call is checked as an effect. Browser subscribers run outside this contract.');
  const allow=and(browser,valid(choice));
  t.prove('Invalid settings and absent windows leave the cache, storage and listeners untouched',
    and(eq(writer.did('cache'),allow),eq(writer.did('storage'),allow),eq(writer.did('event'),allow),
      eq(writer.get('preference'),ite(allow,choice,old))));
  t.prove('A valid choice is cached before persistence and reported even if persistence throws',
    and(not(write.fail),writer.once('event'),implies(allow,eq(writer.calls('storage')[0].data.cache,choice))));
  t.cover('A denied write can still dispatch the preference event',and(fault,writer.did('event')));
  return t;
}

function initial(source,tree) {
  const t=new Theory('initial','Initial detail and progress assessment','QF_LIRA');
  const start=fn(tree,'startSmall'), assessing=method(tree,'assessing'), state=method(tree,'state');
  const [high,link,tail]=start.body.statements;
  assert.equal(start.body.statements.length,3);
  assert.equal(high.thenStatement.getText(),'return false;');
  assert.equal(link.thenStatement.getText(),'return true;');
  assert.equal(tail.expression.expression.getText(),'recent.some');
  const some=call(start,'recent.some').arguments[0];
  assert.equal(some.body.statements.length,2);
  assert.equal(some.body.statements[0].getText(),'const ms = responseEnd - responseStart;');
  const choice=t.int('choice'), save=t.bool('saving'), slow=t.bool('networkAtMost3G');
  const speed=t.real('reportedMbps'), size=t.int('transferBytes'), rate=t.real('calculatedRate');
  const ms=t.real('duration'), age=t.real('age'), time=t.real('responseStart'), other=t.bool('otherMatchingTransfer');
  t.assume(valid(choice),ge(size,0),ge(speed,'0.0'));
  const test=predicate(some.body.statements[1].expression,{
    transferSize:num(size),ms:real(ms),responseStart:real(time),'now - responseEnd':real(age),'transferSize * .008 / ms':real(rate),
  });
  const env={...tags,choice:num(choice),'connection?.saveData':flag(save),
    "['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')":flag(slow),
    'connection?.downlink ?? Infinity':real(speed)};
  const small=t.bool('small',ite(predicate(high.expression,env),'false',ite(predicate(link.expression,env),'true',or(test,other))));
  const expected=and(op('>',time,'0.0'),lt(age,'10000.0'),ge(size,98304),ge(ms,'650.0'),lt(rate,'3.0'));
  t.prove('A recent sample must satisfy every age, size, duration and speed threshold',eq(test,expected));
  t.prove('Balanced and Ultra bypass small-first loading',implies(ge(choice,3),not(small)));
  t.prove('Auto and Economy use the network, data preference and recent sample disjunction',
    implies(lt(choice,3),eq(small,or(save,slow,lt(speed,'4.0'),expected,other))));
  const max=t.int('ceiling'), frames=t.int('frames'), automatic=t.int('automatic'), fast=t.int('fast'), unknown=t.bool('noFrameSample');
  t.assume(between(max,0,2),ge(frames,0),between(automatic,0,2),between(fast,0,4));
  const result=decisions(t,assessing.body,{...tags,'getTextureQuality()':num(choice),"this.ceiling('auto')":num(max),
    'this.frameMs === null':flag(unknown),'this.frames':num(frames),'this.automatic':num(automatic),'this.fast':num(fast)},'assessing');
  t.prove('Assessment only runs in Auto and only while the ceiling permits a decision',
    eq(result,and(eq(choice,1),or(and(op('>',max,0),unknown,op('>',frames,0)),and(eq(max,2),lt(automatic,2),op('>',fast,0))))));
  const constructor=one(tree,ts.isConstructorDeclaration,'policy constructor');
  const hints=fn(tree,'streamHints');
  assert.equal(hints.body.statements.length,2);
  assert.equal(hints.body.statements[0].getText(),"const { connection, deviceMemory, hardwareConcurrency } = navigator as Navigator & Pick<Hints, 'connection' | 'deviceMemory'>;");
  assert.equal(hints.body.statements[1].getText(),"return { handheld: document.documentElement.hasAttribute('data-handheld'), maxSize, deviceMemory, hardwareConcurrency, connection };");
  assert.equal(constructor.getText(),'constructor(readonly hints: Hints) {}');
  const fields=constructor.parent.members.filter(ts.isPropertyDeclaration);
  const init=Object.fromEntries(fields.map(d=>[d.name.getText(),d.initializer?.getText()]));
  for(const name of ['automatic','fast','slow','elapsed','frames','gpuTime','samples','transfers','start','bytes','unverifiedBytes'])assert.equal(init[name],'0');
  for(const name of ['frameMs','gpuMs','mbps'])assert.equal(init[name],'null');
  assert.equal(init.bandwidth,'2');assert.equal(init.possibleCache,'false');assert.equal(init.rgba,'false');
  assert.equal(local(tree,'levels').initializer.getText(),"['economy', 'balanced', 'ultra'] as const");
  assert.equal(state.body.statements.length,1);
  assert.equal(state.body.statements[0].getText(),'return { choice: getTextureQuality(), target: levels[this.target], mbps: this.mbps, frameMs: this.frameMs, gpuMs: this.gpuMs };');
  const chosen=decisions(t,method(tree,'target').body,{...tags,'getTextureQuality()':num(choice),
    'this.ceiling(choice)':num(max),'this.automatic':num(automatic)},'chosenLevel');
  const levels=local(tree,'levels').initializer.expression.elements;
  t.prove('The getter result always selects an existing label in state()',between(chosen,0,levels.length-1));
  t.cover('A slow recent sample alone can trigger small-first mode',and(small,test,not(slow),not(save),ge(speed,'4.0'),not(other)));
  t.cover('Assessment is reachable',result);
  for(const [n,name] of [[start,'startSmall'],[some,'recent.some'],[assessing,'assessing']])
    source.account(t,n,name,'body',{notes:'The transfer filter is quantified over an arbitrary item and any other match. Duration, rate and age are the actual post-arithmetic readings.'});
  for(const [n,name] of [[constructor,'StreamingPolicy'],[hints,'streamHints'],[state,'state']])
    source.account(t,n,name,'shape',{notes:'Fixed initializer or projection checked structurally. Only the finite label indexing depends on the detail level.'});
  return t;
}

export function preferences(source) {
  const tree=source.tree(policyFile);
  return [preference(source,tree),initial(source,tree)];
}
