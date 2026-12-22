// Source-level proof for keyboard selection, wrapping, summaries and tab activation.
import assert from 'node:assert/strict';
import { fn, call, ts } from '../lib/source.mjs';
import { Flow, outcome, expression, assignment } from '../lib/control.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { Theory, or, and, eq, ne, ite, op, implies, not, between } from '../lib/logic.mjs';

export const keyboardFile='src/content/navigation.ts';
const minusOne='(- 1)',external='(- 2)';
const next=x=>op('+',x,1),prev=x=>op('-',x,1);
const keys=['Home','End','ArrowDown','ArrowUp','ArrowLeft','ArrowRight'];

export function keyboard(source) {
  const n=fn(source.tree(keyboardFile),'navigateItems');
  const t=new Theory('keyboard','Menu focus, wrapping and modifier-key safety');
  const length=t.int('items'),index=t.int('index'),key=t.int('key');
  t.assume(between(index,minusOne,prev(length)),between(key,0,6));
  const mods=['defaultPrevented','altKey','ctrlKey','metaKey','shiftKey'].map(k=>[k,t.bool(k)]);
  const element=t.bool('elementTarget'), container=t.bool('elementContainer'), summary=t.bool('summary'), menu=t.bool('menu');
  const tab=t.bool('tabBody'), outside=t.bool('bodyLink'), contains=t.bool('containsNext');
  const env={
    ...Object.fromEntries(mods.map(([k,v])=>['event.'+k,flag(v)])),
    ...Object.fromEntries(keys.map((v,i)=>["'"+v+"'",num(i+1)])),
    'event.target instanceof HTMLElement':flag(element),'event.currentTarget instanceof HTMLElement':flag(container),
    index:num(index),'-1':num(minusOne),'event.key':num(key),"event.target.matches('summary')":flag(summary),
    menu:flag(menu),'items.length':num(length),tabBody:flag(tab),'event.currentTarget.contains(next)':flag(contains),
    selected:num(minusOne),opened:flag(false),
  };
  const f=new Flow(t,source,n,'navigateItems',env);
  f.inputs=()=>({next:flag(ne(f.get('selected'),minusOne))});
  const previous=ite(eq(index,0),prev(length),prev(index)), forward=ite(eq(next(index),length),0,next(index));
  const scroll=t.bool('underScroller'),hidden=t.bool('underHidden');
  const item=call(n,"Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, a[href]')).filter").arguments[0];
  const link=call(n,"Array.from(tabBody.querySelectorAll<HTMLElement>('a[href], button:enabled, input:checked')).find").arguments[0];
  const eligible=predicate(item.body,{"item.closest('.holo-scroll')":flag(scroll)});
  const visible=predicate(link.body,{"el.closest('[hidden]')":flag(hidden)});
  t.prove('The list filter skips scrollers and the tab-body filter skips hidden ancestors',
    and(eq(eligible,not(scroll)),eq(visible,not(hidden))));
  f.action=(node,pc,record)=>{
    const mark=(kind,data={})=>{record.effect=kind;f.emit(kind,pc,data);};
    if(ts.isVariableStatement(node)) {
      const [d]=node.declarationList.declarations;
      assert.equal(node.declarationList.declarations.length,1);
      const name=d.name.getText();
      if(name==='index')assert.equal(d.initializer.getText(),'items.indexOf(event.target)');
      else if(name==='menu')assert.equal(d.initializer.getText(),"event.target.closest('details')");
      else if(name==='next')assert.equal(d.initializer.getText(),'null');
      else assert.equal(name,'items');
      mark('lookup '+name);return outcome(pc);
    }
    if(ts.isSwitchStatement(node)) {
      assert.equal(node.expression.getText(),'event.key');
      const names=[];
      for(const clause of node.caseBlock.clauses) {
        assert(ts.isCaseClause(clause)&&ts.isStringLiteral(clause.expression));
        const keyValue=f.read(clause.expression);
        names.push(clause.expression.text);
        const test=and(pc,eq(key,keyValue.code));
        t.path('Switch selects '+clause.expression.text,test);
        const result=f.sequence(clause.statements,test);
        assert.equal(result.next,'false','Unmodeled switch fall-through');
        assert.equal(result.ret,'false');
        assert.equal(result.fail,'false');
        assert.equal(result.skip,'false');
      }
      assert.deepEqual(names.slice().sort(),keys.slice().sort());
      mark('dispatch key');return outcome(pc);
    }
    const e=expression(node);
    if(ts.isBinaryExpression(e)){
      const [name,value]=assignment(e);
      if(name==='menu.open'){
        f.set('opened',f.read(value),pc);
        mark('open menu');return outcome(pc);
      }
      assert.equal(name,'next');
      const select=expr=>{
        if(ts.isConditionalExpression(expr)){
          assert.equal(expr.whenTrue.getText(),"Array.from(tabBody.querySelectorAll<HTMLElement>('a[href], button:enabled, input:checked')).find((el) => !el.closest('[hidden]')) ?? null");
          return ite(f.test(expr.condition),ite(outside,external,minusOne),select(expr.whenFalse));
        }
        const cases={'items[0]':0,'items.at(-1)!':prev(length),'items.at(index - 1)!':previous,
          'items[(index + 1) % items.length]':forward};
        assert(Object.hasOwn(cases,expr.getText()),'Unexpected selection '+expr.getText());
        return cases[expr.getText()];
      };
      f.set('selected',num(select(value)),pc);mark('choose');return outcome(pc);
    }
    assert(ts.isCallExpression(e));
    const method=e.expression.getText();
    if(method.startsWith('items[')){
      const get=e.expression.expression;
      assert.equal(e.expression.name.text,'focus');
      mark('summary focus',{target:lower(get.argumentExpression,f.env()).code});
    } else {
      assert(['event.preventDefault','event.stopPropagation','next.focus','next.click'].includes(method));
      mark(method);
    }
    return outcome(pc);
  };
  f.run('control','All listed keys plus the unrecognized case, arbitrary list length and target index. Query, closest, visibility and containment results are DOM inputs. An external tab target is distinct from an index.');
  const ok=and(...mods.map(([,v])=>not(v)),element,container);
  const current=and(ok,ne(index,minusOne)), select=f.get('selected'), did=k=>f.did(k);
  const vertical=or(eq(key,3),eq(key,4));
  const open=and(ok,eq(index,minusOne),summary,vertical,menu,op('>',length,0));
  const active=and(current,ne(key,0),not(and(tab,eq(key,4))),not(and(tab,eq(key,3),not(outside))));
  const idx=f.calls('summary focus')[0].data.target;
  t.prove('Handled or modified keystrokes and non-element targets cause no effects',
    implies(not(ok),not(or(...f.effects.map(e=>e.pc)))));
  t.prove('An outside summary can only open a nonempty menu using a vertical arrow',
    and(eq(did('summary focus'),open),eq(f.get('opened'),open),implies(open,and(between(idx,0,prev(length)),eq(idx,ite(eq(key,3),0,prev(length)))))));
  t.prove('Regular focus and propagation stopping coincide exactly on actionable selections',
    and(eq(did('next.focus'),active),eq(did('event.stopPropagation'),active)));
  t.prove('Only an actual focus action consumes the default event and does so once',
    and(eq(did('event.preventDefault'),or(open,active)),f.once('event.preventDefault')));
  t.prove('Every focused item is inside the list or the visible tab destination',
    implies(active,or(between(select,0,prev(length)),and(eq(select,external),tab,eq(key,3),outside))));
  t.prove('Home and End target opposite ends of the current list',
    and(implies(and(current,eq(key,1)),eq(select,0)),implies(and(current,eq(key,2)),eq(select,prev(length)))));
  t.prove('Right and ordinary Down wrap at the last item',
    implies(and(current,or(eq(key,6),and(not(tab),eq(key,3)))),eq(select,ite(eq(index,prev(length)),0,next(index)))));
  t.prove('Left and ordinary Up wrap at the first item',
    implies(and(current,or(eq(key,5),and(not(tab),eq(key,4)))),eq(select,ite(eq(index,0),prev(length),prev(index)))));
  t.prove('Automatic activation is confined to a focused target within the tab container',
    eq(did('next.click'),and(active,tab,contains)));
  t.cover('An unknown key can leave the menu untouched',and(current,eq(key,0),not(did('next.focus'))));
  t.cover('A one-item list wraps to itself',and(current,eq(length,1),eq(key,6),eq(select,0)));
  source.account(t,item,'eligibleItem','body',{notes:'The selector output is filtered by the closest scroll container.'});
  source.account(t,link,'visibleItem','body',{notes:'The first body match must have no hidden ancestor.'});
  return t;
}
