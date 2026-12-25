// Drawing register, sheet navigation and viewer state.
import { sheetReplay } from '../lib/sheet-replay.mjs';
import assert from 'node:assert/strict';
import { ts, fn, all, one, local, call } from '../lib/source.mjs';
import { Theory, and, or, not, eq, ne, op, implies, ite, between } from '../lib/logic.mjs';
import { flag, num, real, predicate, lower } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { effectValue as field } from '../lib/control.mjs';
import { iteration } from '../lib/iteration.mjs';
import { z, u, lt, le, add, sub, mul, min, max, neg, formula } from '../lib/scalars.mjs';

const v=(m,key)=>local(m,key).initializer;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,real(x)]));
const flags=o=>Object.fromEntries(Object.entries(o).map(([k,x])=>[k,flag(x)]));
const arrows=m=>all(m,ts.isArrowFunction);
const body=(s,t,n,key,notes)=>s.account(t,n,key,'body',{notes});
const selfGuards=m=>all(m,ts.isIfStatement).filter(stmt=>ts.findAncestor(stmt,ts.isFunctionLike)===m).map(stmt=>stmt.expression);
const effect=(m,key)=>one(m,n=>ts.isBinaryExpression(n)&&n.left.getText()===key&&n.operatorToken.getText()==='=',key+' assignment').right;

const drawingsFile='src/station/drawings.ts';
const pick=(m,line)=>one(m,n=>ts.isArrowFunction(n)&&n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line+1===line,'callback at '+line);
const note='Uses the complete 30-sheet register, a stable DOM with ordinary selector and browser event behavior, and successful synchronous DOM operations.';
const ctrl='ctrlKey shiftKey altKey metaKey'.split(' ');
function switches(t,keys){return Object.fromEntries(keys.map(key=>['event.'+key,flag(t.bool(key))]));}

export function sheetInstall(source){
  const file=source.tree(drawingsFile),m=fn(file,'drawings'),current=fn(m,'current'),hash=fn(m,'hash');
  const t=new Theory('sheet-install','Viewer installation, initial sheet selection and deep-link behavior');
  const support=t.bool('supportsDialog'),prefix=t.bool('fragmentPrefix'),match=t.bool('registeredCode');
  const env=flags({"typeof modal.showModal !== 'function'":not(support),"location.hash.startsWith('#ar-')":prefix,'hash()':match});
  const keys='register sheets preview draft print pdf modal paper frame state scales size zoom current show visit hash focus links openLink listen fallback expose steppers step popup launch dismiss fit zoomers adjust key pointers initial centre point actions down move release up cancel lost tap wheel resize';
  const functions=all(m,n=>ts.isFunctionLike(n)&&n!==m&&ts.findAncestor(n,ts.isFunctionLike)===m);
  const dispatch=['links','steppers','zoomers'];
  const loop=Object.fromEntries(dispatch.map(k=>[k,t.bool('has_'+k)]));
  const f=guarded(t,source,m,'drawings',env,keys,
        'f700e619836b2f35be5b02d3a48b8e9756a3b779d22c2279f3db3ee00cfae644',note+' Normal listener installation. The hash lookup is evaluated only on drawing fragments.',{
    holes:functions,
    step(k,f,n,pc){if(dispatch.includes(k))return iteration(f,n,pc,loop[k],k);},
  });
  const refresh=guarded(t,source,current,'drawings.current',{},'item image alternate title detail fit','3b4603650e7438dafe5cef6af5db42341ce4f74372904204c4885362d05116dd',note);
  const address=guarded(t,source,hash,'drawings.hash',{},'visit','61a009d4637d32a352e24edb2d2aa74fa9e84b42f6c5bb5f960865b168a903ed',note);
  const delegated=[
    [117,'step','show(selected + Number(step.dataset.step))'],[129,'close','modal.close()'],
    [130,'fit','size(1)'],[132,'adjust','zoom(Number(adjust.dataset.adjust))'],[202,'resize','size()'],
  ];
  for(const [line,key,expression] of delegated){
    const n=pick(m,line);
    assert.equal(n.body.getText(),expression);
    source.account(t,n,'drawings.'+key,'shape',{notes:note+' Direct forwarding with the stated argument. The finite checks exercise the associated control.'});
  }
  assert.equal(v(m,'selected').getText(),'1');assert.equal(v(m,'level').getText(),'1');
  t.prove('Only a recognized initial fragment suppresses the default register selection',
    and(eq(f.did('fallback'),not(and(prefix,match))),occurred(f,'register sheets preview draft print pdf modal paper frame focus listen expose')));
  t.prove('The register and step controls work without a dialog. Adjustment listeners require dialog support',
    and(eq(f.did('openLink'),loop.links),eq(f.did('step'),loop.steppers),eq(f.did('adjust'),and(loop.zoomers,support))));
  t.prove('Every reader-only control is installed on the supported path and none on the unsupported path',
    occurred(f,'popup launch dismiss fit key pointers initial centre point actions down move release up cancel lost tap wheel resize',support));
  t.prove('A current-sheet refresh updates both image descriptions, resets zoom, and a fragment lookup invokes visit',
    and(occurred(refresh,'item image alternate title detail fit'),address.did('visit')));
  return t;
}

export function sheetCycle(source){
  const file=source.tree(drawingsFile),show=fn(file,'show'),visit=fn(file,'visit');
  const t=new Theory('sheet-cycle','Selection bounds, next and previous round trips and unique active sheet');
  const current=t.int('current'),index=t.int('requested'),member=t.int('member');
  const rewrite=t.bool('changeAddress'),dialog=t.bool('dialog'),loop=t.bool('visitRow');
  const top=t.int('rowTop'),end=t.int('rowBottom'),before=t.int('boxTop'),bottom=t.int('boxBottom');
  t.assume(between(current,0,29),between(index,'(- 1)',30),between(member,0,29),lt(top,end),lt(before,bottom));
  const size='30',expr=effect(show,'selected');
  assert(ts.isBinaryExpression(expr)&&expr.operatorToken.getText()==='%');
  function select(i){
    const env={index:num(i),'sheets.length':num(size)};
    return op('mod',lower(expr.left,env).code,lower(expr.right,env).code);
  }
  const selected=t.int('selected',select(index));
  const env={link:num(member),target:num(selected),url:flag(rewrite),'modal.open':flag(dialog),
    'row.top':num(top),'row.bottom':num(end),'box.top':num(before),'box.bottom':num(bottom)};
  const f=guarded(t,source,show,'drawings.show',env,'select item fields rows mark clear preview svg pdfData pdf edition print draft alternate title detail url box row scroll refresh',
    '792a247e83d13fffdfa199184867afade3da6a98693ae49186d14551d3970094',note+' The remainder has a positive divisor and nonnegative dividend for all callers. Integer row and box coordinates stand for their order only.',{
      holes:[expr],
      step(k,f,n,pc){if(k==='rows')return iteration(f,n,pc,loop,'register member');},
    });
  t.prove('Every button, shortcut or found index is in range after wrapping and a direct selection is unchanged',
    and(le(0,lower(expr.left,{index:num(index),'sheets.length':num(30)}).code),between(selected,0,29),
      implies(between(index,0,29),eq(selected,index))));
  const next=select(add(current,1)),prev=select(sub(current,1));
  t.prove('The cycle wraps forward and backward at its two ends. Each movement inverts the other',
    and(eq(next,ite(eq(current,29),0,add(current,1))),eq(prev,ite(eq(current,0),29,sub(current,1))),
      eq(select(sub(next,1)),current),eq(select(add(prev,1)),current)));
  t.prove('For every row exactly the selected entry is marked current. All other entries lose the attribute',
    and(eq(f.did('mark'),and(loop,eq(member,selected))),eq(f.did('clear'),and(loop,ne(member,selected)))));
  t.prove('Every selection refreshes the preview, download, print and text. Address writes require permission and modal refresh requires an open reader',
    and(occurred(f,'preview svg pdfData pdf edition print draft alternate title detail'),eq(f.did('url'),rewrite),eq(f.did('refresh'),dialog)));
  t.prove('A register row triggers scrolling exactly when it extends beyond the visible bounds',
    eq(f.did('scroll'),not(and(le(before,top),le(end,bottom)))));
  const id=t.int('matchPosition'),code=t.int('codeId');
  t.assume(between(code,0,30),eq(id,ite(eq(code,30),'(- 1)',code)));
  const compare=arrows(visit)[0];
  const accepts=predicate(compare.body,{'s.dataset.code':num(member),code:num(code)});
  source.review('Code identity',[compare],'f8864d78e5a86c677bbfc945e40ff3261d7e6efdaa9dfcea83877826cc57842e',[compare.body]);
  body(source,t,compare,'visit.match',note+' Distinct code strings are represented by their unique register positions. Index 30 denotes any missing code.');
  const sentinel=selfGuards(visit)[0].right;
  assert.equal(sentinel.getText(),'-1');
  const v=guarded(t,source,visit,'drawings.visit',{index:num(id),'-1':num('(- 1)'),'modal.open':flag(dialog)},
    'match unknown show reveal found','6bd77b9fa762d235f4e336b06c946a6431d49f2322fff26f3e1a18d4227f3768',note+' findIndex uses the first matching code.',{holes:[compare]});
  t.prove('The equality callback accepts exactly one sheet for each known code and none for an unknown code',
    eq(accepts,eq(member,id)));
  t.prove('No failed lookup changes the selection or sends a missing index to show',
    and(eq(v.did('unknown'),eq(code,30)),occurred(v,'show found',lt(code,30)),implies(v.did('show'),between(id,0,29))));
  t.prove('Only an accepted code with the dialog closed scrolls the preview into view',
    eq(v.did('reveal'),and(not(dialog),lt(code,30))));
  return t;
}

export function sheetZoom(source){
  const file=source.tree(drawingsFile),scope=fn(file,'drawings'),m=fn(scope,'zoom');
  const t=new Theory('sheet-zoom','Nearest allowed zoom steps, monotonicity and endpoint behavior','QF_LRA');
  const scales=v(scope,'scales');
  const stops=scales.elements.map(n=>formula(n,{}));
  assert.equal(stops.length,9);
  const [inc,dec]=arrows(m),term=v(m,'step');
  const level=t.real('level'),change=t.real('change');
  t.assume(between(level,u,'16.0'));
  const positive=formula(term.condition,vars({change}),'Bool');
  const up=term.whenTrue,down=term.whenFalse;
  for(const [n,method,label] of [[up,'scales.find','higher'],[down,'scales.findLast','lower']]){
    assert.equal(n.operatorToken.getText(),'??');
    assert.equal(n.left.expression.getText(),method);
    body(source,t,n.left.arguments[0],'zoom.'+label,note+' Ascending steps with an exact 0.01 tolerance. Search returns the first qualifying step in the requested direction.');
  }
  function at(current,dir){
    const test=dir===1?inc:dec;
    const order=dir===1?stops:stops.slice().reverse();
    return order.reduceRight((later,k)=>ite(formula(test.body,vars({k,level:current}),'Bool'),k,later),formula((dir===1?up:down).right,{}));
  }
  const bigger=t.real('next',at(level,1)),smaller=t.real('previous',at(level,-1)),chosen=ite(positive,bigger,smaller);
  const inside=value=>or(...stops.map(k=>eq(value,k)));
  const f=guarded(t,source,m,'drawings.zoom',{},'step resize','caae104a277525335b366246858f3acec32e2b8638d7bf1e4975b565b1dacbee',note,{
    holes:[term.condition,inc.body,dec.body,up.right,down.right],
  });
  source.review('Zoom table',[scales],'f1a4ba2549532ffd1e005657205aad27f47ff4aa88781c96b0d5b275bf3422c8',Array.from(scales.elements));
  t.prove('Scale steps start at one and end at sixteen. The tolerance cannot skip an adjacent stop from any listed scale',
    and(eq(stops[0],u),eq(stops.at(-1),'16.0'),...stops.slice(1).map((k,i)=>lt(add(stops[i],'0.01'),k))));
  t.prove('A request uses one scale from the table. Positive changes move up, negative or zero move down',
    and(f.did('resize'),inside(bigger),inside(smaller),eq(positive,lt(z,change)),between(chosen,u,'16.0')));
  t.prove('Each step makes strict progress unless already at the endpoint',
    and(le(level,bigger),le(smaller,level),eq(eq(bigger,level),eq(level,'16.0')),eq(eq(smaller,level),eq(level,u))));
  t.prove('A scale within the list moves to its adjacent stop in either direction, clamped at the ends',
    and(...stops.map((k,i)=>and(eq(at(k,1),stops[i+1]??k),eq(at(k,-1),stops[i-1]??k)))));
  t.prove('The tolerance never skips a qualified level strictly closer than the chosen stop',
    and(...stops.flatMap(k=>[implies(lt(add(level,'0.01'),k),le(bigger,k)),implies(lt(k,sub(level,'0.01')),le(k,smaller))]).filter((_,i)=>i!==0&&i!==2*stops.length-1)));
  return t;
}

export function sheetSize(source){
  const file=source.tree(drawingsFile),m=fn(file,'size');
  const t=new Theory('sheet-size','Paper fit, aspect ratio, zoom bounds and focal point preservation','QF_NRA');
  const zoom=t.real('request'),x=t.real('x'),y=t.real('y'),fx=t.real('focusX'),fy=t.real('focusY');
  const W=t.real('frameWidth'),H=t.real('frameHeight');
  t.assume(le(z,W),le(z,H));
  const open=t.bool('open'),up=t.bool('zoomIn'),iterate=t.bool('checkButton');
  const env=vars({zoom,x,y,fx,fy,'frame.clientWidth':W,'frame.clientHeight':H});
  const scale=effect(m,'level'),level=t.real('level',formula(scale,env));
  const width=v(m,'width'),paper=t.real('paperWidth',formula(width,{...env,...vars({level})}));
  const size=effect(m,'paper.style.height');
  assert.equal(size.operatorToken.getText(),'+');assert.equal(size.right.text,'px');
  assert.equal(effect(m,'paper.style.width').getText(),"width + 'px'");
  const more={...env,...vars({width:paper,level}),"button.dataset.adjust === '1'":flag(up)};
  const height=t.real('paperHeight',formula(size.left,more)),disabled=effect(m,'button.disabled');
  const large=call(m,'frame.toggleAttribute').arguments[1];
  const horizontal=effect(m,'frame.scrollLeft'),vertical=effect(m,'frame.scrollTop');
  const sx=formula(horizontal,more),sy=formula(vertical,more);
  const f=guarded(t,source,m,'drawings.size',flags({'modal.open':open}),
    'before box deriveX deriveY clamp extent width height scrollX scrollY enlarged buttons disable','adbc78a92374a3662263bbe42ebeef12cbb4baffbb7a69ddd875fb8e078dee5b',
    note+' Finite real box measurements. Scroll offsets describe the requested position, before rounding or scroll clamping by a browser.',{
      holes:[scale,width,size.left,disabled,large,horizontal,vertical],
      step(k,f,n,pc){if(k==='buttons')return iteration(f,n,pc,iterate,'zoom control');},
    });
  const blocking=formula(disabled,more,'Bool');
  t.prove('A closed modal receives no resize writes. Each visited adjustment is updated on an open modal',
    and(occurred(f,'before box deriveX deriveY clamp extent width height scrollX scrollY enlarged buttons',open),eq(f.did('disable'),and(open,iterate))));
  t.prove('Level is clamped to one through sixteen. Each bound disables only the corresponding control',
    and(between(level,u,'16.0'),eq(level,max(u,min('16.0',zoom))),eq(formula(large,more,'Bool'),lt(u,level)),
      eq(blocking,or(and(up,eq(level,'16.0')),and(not(up),eq(level,u))))));
  t.prove('Paper has positive dimensions and exactly the registered 594 to 420 aspect ratio',
    and(le(u,paper),lt(z,height),eq(mul('594.0',height),mul('420.0',paper))));
  t.prove('At fit zoom the drawing fits both dimensions and touches at least one edge for frames at least one pixel in each direction',
    implies(and(le(u,W),le(u,H),eq(level,u)),and(le(paper,W),le(height,H),or(eq(paper,W),eq(height,H)))));
  t.prove('The requested scroll offsets keep the selected fractional paper location fixed under the pointer',
    and(eq(add(sx,x),mul(fx,paper)),eq(add(sy,y),mul(fy,height))));
  return t;
}

export function sheetFocus(source){
  const m=fn(source.tree(drawingsFile),'size');
  const t=new Theory('sheet-focus','Positive denominators and local coordinates for viewer resize','QF_LRA');
  const offset=t.real('offset'),point=t.real('localCoordinate'),screen=t.real('screenOrigin'),width=t.real('priorExtent');
  t.assume(le(z,width));
  for(const [name,k,pos,dimension] of [['fx','x','left','width'],['fy','y','top','height']]){
    const expr=v(m,name);
    assert.equal(expr.operatorToken.getText(),'/');
    const den=expr.right.expression;
    assert.equal(den.operatorToken.getText(),'||');
    const env=vars({['box.'+pos]:screen,[k]:point,['before.'+pos]:offset,['before.'+dimension]:width});
    const numerator=formula(expr.left,env),fallback=formula(den.right,env),extent=formula(den.left,env);
    const divisor=ite(ne(extent,z),extent,fallback);
    t.prove('The '+dimension+' denominator defaults to one only when the previous extent is zero',
      and(lt(z,divisor),eq(divisor,ite(eq(width,z),u,width))));
    t.prove('The '+k+' numerator measures the pointer displacement from the previous paper origin',
      eq(add(numerator,offset),add(screen,point)));
  }
  source.record('Paper displacement and denominator',[v(m,'fx'),v(m,'fy')],undefined,'translated');
  return t;
}

export function sheetCommands(source){
  const file=source.tree(drawingsFile),scope=fn(file,'drawings');
  const t=new Theory('sheet-commands','Modified clicks, deep links, reader keys and pan directions','QF_LIRA');
  const modifiers=switches(t,ctrl),button=t.real('button');
  const alt=modifiers['event.altKey'].code,meta=modifiers['event.metaKey'].code,control=modifiers['event.ctrlKey'].code;
  const neutral=not(or(alt,meta,control)),plain=and(neutral,not(modifiers['event.shiftKey'].code),eq(button,z));
  const shortcut=t.bool('jump'),prefix=t.bool('sheetAddress'),anchor=t.bool('anchor'),visible=t.bool('keyboardFocus');
  const view=t.real('height'),bottom=t.real('bottom'),top=t.real('top');
  t.assume(lt(top,bottom),lt(z,view));
  const env={...modifiers,...vars({'event.button':button,innerHeight:view,'rect.top':top,'rect.bottom':bottom}),
    ...flags({'element.dataset.jump':shortcut,"location.hash.startsWith('#ar-')":prefix,'target instanceof HTMLAnchorElement':anchor,"target.matches(':focus-visible')":visible})};
  const link=guarded(t,source,pick(scope,99),'drawings.link',env,'consume jump select bounds reveal','1f8b920e7c447edabc253e9cfd0335e55b5972f88a8600069d325a83d7aa0f94',note);
  const preview=guarded(t,source,pick(scope,122),'drawings.open',env,'consume launch select focus','ea47cc0c24eee79734f9eb293655b2d4eb9cfd1e2167eee044382ee285f02f26',note);
  const hash=guarded(t,source,pick(scope,111),'drawings.hashchange',env,'lookup','479d0732d6be4f3014a0bd58ac7078082fb262f909982576ba8b2a458d0735c4',note);
  const focused=guarded(t,source,pick(scope,91),'drawings.focus',env,'target scroll','68dbed9260a1f3db8f656f1239fa6c8526655aae9a0e910e0ea36c791dc59d0b',note);
  t.prove('Only plain primary clicks open the reader or replace a drawing link. Each link takes exactly one selection path',
    and(occurred(preview,'consume launch select focus',plain),eq(link.did('consume'),plain),
      eq(link.did('jump'),and(plain,shortcut)),occurred(link,'select bounds',and(plain,not(shortcut)))));
  t.prove('The preview scrolls after an ordinary register click only when outside the two visibility thresholds',
    eq(link.did('reveal'),and(plain,not(shortcut),or(lt(bottom,'72.0'),lt(sub(view,'100.0'),top)))));
  t.prove('An address change only acts on drawing fragments. A focus scroll requires a keyboard-visible anchor',
    and(eq(hash.did('lookup'),prefix),eq(focused.did('scroll'),and(anchor,visible))));
  const k=pick(scope,134),fit=t.bool('fit');
  const id=t.real('key');
  const matches=i=>eq(id,i+'.0');
  const equal=matches(1),plus=matches(2),minus=matches(3),zero=matches(4);
  const left=matches(5),right=matches(6),up=matches(7),down=matches(8),other=matches(9);
  const zoom=or(equal,plus,minus),arrow=or(left,right,up,down,other);
  const keys={...modifiers,level:real(ite(fit,u,'2.0')),...flags({
    "['=', '+', '-'].includes(event.key)":zoom,"event.key === '0'":zero,"event.key === '-'":minus,
    "event.key.startsWith('Arrow')":arrow,"event.key === 'ArrowLeft'":left,"event.key === 'ArrowRight'":right,
    "key === 'Right'":right,"key === 'Left'":left,"key === 'Up'":up,"key === 'Down'":down})};
  const step=call(k,'show').arguments[0],change=call(k,'zoom').arguments[0],axes=call(k,'frame.scrollBy').arguments;
  const binding=guarded(t,source,k,'drawings.keys',keys,'adjust fit step key pan consume',
        'cd9bd711bc3e2e3c305ebc00eeb490c3e34b336879194211e2cfd768cbf54326',note+' Key strings are partitioned into the four recognized commands, arrows, other Arrow-prefixed keys and all other strings.',{
    holes:[step,change,...axes],
  });
  const sideways=and(fit,or(left,right)),selected=t.real('selected');
  const dest=formula(step,{...keys,selected:real(selected)}),sign=formula(change,keys);
  const [dx,dy]=axes.map(n=>formula(n,keys));
  t.prove('Only supported reader keys without control, command or alt prevent the default. Shift does not suppress commands',
    and(eq(binding.did('consume'),and(neutral,or(zoom,zero,arrow))),eq(binding.did('adjust'),and(neutral,zoom)),
      eq(binding.did('fit'),and(neutral,zero))));
  t.prove('At fit zoom horizontal keys change one sheet. Other arrow commands pan instead',
    and(eq(binding.did('step'),and(neutral,sideways)),eq(binding.did('pan'),and(neutral,arrow,not(sideways))),
      implies(binding.did('step'),eq(sub(dest,selected),ite(right,u,neg(u)))),implies(binding.did('adjust'),eq(sign,ite(minus,neg(u),u)))));
  t.prove('Pan uses sixty pixels on the indicated axis and consumes no distance on unrelated Arrow names',
    and(eq(dx,ite(left,'(- 60.0)',ite(right,'60.0',z))),eq(dy,ite(up,'(- 60.0)',ite(down,'60.0',z)))));
  return t;
}

export function sheetPointer(source){
  const m=fn(source.tree(drawingsFile),'drawings'),move=pick(m,166),up=fn(m,'release'),down=pick(m,157);
  const t=new Theory('sheet-pointers','Tracked pointers, tap threshold, capture loss and pinch preconditions','QF_LIRA');
  const count=t.int('count'),tracked=t.bool('tracked'),button=t.int('button'),drag=t.bool('dragged'),paper=t.bool('onPaper');
  const on=t.bool('releasedOnPaper'),end=t.bool('pointerUp'),hit=t.bool('startedOnPaper'),distance=t.real('distance');
  const x=t.real('x'),y=t.real('y'),w=t.real('width'),h=t.real('height'),level=t.real('level');
  const modifiers=switches(t,ctrl);
  const primary=eq(button,0),many=lt(1,count),single=eq(count,1),positive=lt(0,count),close=lt(distance,'4.0');
  t.assume(le(0,count),implies(tracked,positive),le(z,distance),le(z,w),le(z,h),between(level,u,'16.0'));
  const drag0=all(down,n=>ts.isBinaryExpression(n)&&n.left.getText()==='dragged'&&n.operatorToken.getText()==='=').map(n=>n.right);
  const env={...modifiers,'pointers.size':num(count),'event.button':num(button),...flags({
    'pointers.has(event.pointerId)':tracked,dragged:drag,onPaper:paper,"event.type === 'pointerup'":end,
    'document.elementFromPoint(event.clientX, event.clientY) === paper':on,'event.target === paper':hit,
  }),...vars({'frame.clientWidth':w,'frame.clientHeight':h,x,y,level,
    'Math.hypot(event.clientX - prev.x, event.clientY - prev.y)':distance,'Math.hypot(dx, dy)':distance})};
  const origin=effect(down,'onPaper');
  const a=guarded(t,source,down,'drawings.down',env,'drag paper force capture store','6bd58970072cb8e846ceef5bc7dd530eb71ff3f3782d0be9978c330e5db3f667',note+' A successful capture retains its pointer until release or cancellation.',{holes:[...drag0,origin]});
  const b=guarded(t,source,move,'drawings.move',env,'before drag moving store after pinch pan','66afd0b2a2c4eb5fb0e26f70aea79e5954ab25000200df7d53ff7b423c16210b',note+' The measured Euclidean distance is a nonnegative real.');
  const zoom=call(up,'size').arguments[0];
  const after=ite(tracked,sub(count,1),count);
  const c=guarded(t,source,up,'drawings.release',env,'centre start offset zoom drop clear','6ed986037f00beb72209423f7eee3a28a627e2973ab8a4eb3c207f1e757658bf',note+' Pointer membership is stable until the delete operation. Removal of a known key reduces the map size by one.',{
    holes:[zoom],step(key,f,n,pc){if(key==='drop')f.set('pointers.size',num(sub(count,1)),pc);},
  });
  const set=ite(positive,predicate(drag0[1],env),predicate(drag0[0],env));
  t.prove('Only a primary button is captured. Additional pointers and modified presses suppress tap zoom',
    and(occurred(a,'capture store',primary),eq(a.did('drag'),and(primary,not(positive))),eq(a.did('force'),and(primary,positive)),
      eq(set,or(positive,...Object.values(modifiers).map(n=>n.code))),eq(predicate(origin,env),hit)));
  const pan=and(tracked,or(drag,not(close)));
  t.prove('Only a tracked move can pan. Four pixels starts dragging and pinch resize requires two or more pointers',
    and(eq(b.did('before'),tracked),occurred(b,'drag moving store after pan',pan),eq(b.did('pinch'),and(pan,many))));
  const tap=and(tracked,end,not(drag),single,close,lt(x,w),lt(y,h),paper,on);
  t.prove('A tap must be a single, undragged paper-to-paper release under four pixels inside the right and bottom bounds',
    eq(c.did('zoom'),tap));
  t.prove('Capture loss and cancellation cannot zoom. A tap restores fit or switches to triple size',
    and(implies(not(end),not(c.did('zoom'))),eq(formula(zoom,env),ite(eq(level,u),'3.0',u))));
  t.prove('Each known release removes its pointer and only the last clears the moving indicator',
    and(eq(c.did('drop'),tracked),eq(c.get('pointers.size'),after),le(0,after),eq(c.did('clear'),and(tracked,single))));
  t.prove('Every call to the gesture center has a nonempty pointer map',
    implies(or(b.did('before'),b.did('after'),c.did('centre')),positive));
  t.prove('Repeated presses for a key replace it. A new key adds one and leaves at least one pointer after either insertion',
    implies(primary,le(1,ite(tracked,count,add(1,count)))));
  const p=v(m,'point');
  assert.equal(p.body.getText(),'pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })');
  source.account(t,p,'drawings.point','shape',{notes:note+' Direct Map.set with pointer ID and the two client coordinates. Map.set semantics are an assumption of the count argument.'});
  return t;
}

export function sheetTouch(source){
  const m=fn(source.tree(drawingsFile),'drawings'),centre=v(m,'centre'),wheel=pick(m,196),tap=pick(m,193);
  const t=new Theory('sheet-touch','Pinch midpoint, wheel sign, native zoom modifiers and backdrop dismissal','QF_NRA');
  const pair=t.bool('second'),distance=t.real('separation'),delta=t.real('delta'),mode=t.bool('byLine');
  t.assume(le(z,distance));
  const answer=centre.body.statements.at(-1).expression;
  const d=field(answer,'distance'),hypot=call(d,'Math.hypot');
  assert.equal(hypot.getText(),'Math.hypot(b.x - x, b.y - y)');
  const magnitude=formula(d,{b:flag(pair),[hypot.getText()]:real(distance)});
  const coords=['x','y'].map(k=>field(answer,k));
  const f=guarded(t,source,centre,'drawings.centre',{},'points box first return','e2c360a618cee80f63d92dab5cd8c8c1c24931541c390d821cf5e8835e883db8',
    note+' The pointer invariant supplies the first point. Only the first two insertion-order values are used. Coordinates are finite, and hypot gives a nonnegative distance.',{holes:[...coords,d]});
  t.prove('The first two pointers always give a positive pinch denominator. A single pointer has unit distance',
    and(f.did('return'),le(u,magnitude),eq(magnitude,ite(pair,max(u,distance),u))));
  for(const [i,coord] of coords.entries()){
    const key=i?'y':'x',origin=i?'top':'left',a=t.real(key+'1'),b=t.real(key+'2'),offset=t.real(key+'Origin');
    const coalesce=one(coord,n=>ts.isBinaryExpression(n)&&n.operatorToken.getText()==='??','second pointer default');
    assert.equal(coalesce.getText(),'b?.'+key+' ?? '+key);
    const value=formula(coord,vars({[key]:a,[coalesce.getText()]:ite(pair,b,a),['box.'+origin]:offset}));
    const point=add(value,offset);
    t.prove('The '+key+' coordinate is the single pointer or the midpoint and lies between its contributors',
      and(eq(mul(point,'2.0'),ite(pair,add(a,b),mul(a,'2.0'))),between(point,min(a,b),max(a,b))));
  }
  const command=t.bool('command'),control=t.bool('control'),frame=t.bool('frame'),hit=t.bool('hitFrame'),drag=t.bool('drag');
  const env=flags({'event.metaKey':command,'event.ctrlKey':control,'event.target === frame':frame,
    'document.elementFromPoint(event.clientX, event.clientY) === frame':hit,dragged:drag});
  const exponent=call(wheel,'Math.exp').arguments[0];
  const g=guarded(t,source,wheel,'drawings.wheel',env,'consume bounds size','330dbfe4d4b55cb00cd21dfd4d479f5caf26c1e61ac822d9097f07b4c5348a09',note+' Exponent only. Assumes an ordinary finite wheel delta and a finite exponential for sizing.',{holes:[exponent]});
  const arg=formula(exponent,{'event.deltaY':real(delta),'event.deltaMode':flag(mode)});
  t.prove('Control and command wheel shortcuts stay native. Ordinary wheel events are consumed and resized',
    occurred(g,'consume bounds size',not(or(command,control))));
  t.prove('Wheel direction is inverted. The mode determines the exact exponential input coefficient',
    and(eq(lt(arg,z),lt(z,delta)),eq(lt(z,arg),lt(delta,z)),eq(arg,ite(mode,mul('(- 0.09)',delta),mul('(- 0.0025)',delta)))));
  const h=guarded(t,source,tap,'drawings.tap',env,'close','cca89f86aeec9911b7a94a1fb1382a9b69a3b7ccca052f9d5c0ac22707263096',note+' Runs after the onTap filter accepts the gesture.');
  t.prove('Only an undragged gesture still on the frame background dismisses the reader',eq(h.did('close'),and(not(drag),frame,hit)));
  return t;
}
export function drawings(source){
  const install=sheetInstall(source);
  install.facts=sheetReplay(source);
  return [install,sheetCycle(source),sheetZoom(source),sheetSize(source),sheetFocus(source),
    sheetCommands(source),sheetPointer(source),sheetTouch(source)];
}
