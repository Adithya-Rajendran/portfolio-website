// Integer pixel bounds for the opening and in-room reader, with finite binary64 cut checks.
import assert from 'node:assert/strict';
import { ts, fn, local, fragment, call } from '../lib/source.mjs';
import { effectValue } from '../lib/control.mjs';
import { lower, num, flag } from '../lib/translate.mjs';
import { Theory, eq, and, implies, ite, op, between } from '../lib/logic.mjs';

export const readerFrameFile='src/engine/reader-frame.ts';
const add=(x,y)=>op('+',x,y),sub=(x,y)=>op('-',x,y),mul=(x,y)=>op('*',x,y);
const limit=65535;
function comparePixelResults(bounds,frame){
  const {readerBounds,readerFrame}=fragment([bounds,frame],['readerBounds','readerFrame']);
  const round=(x,p)=>Math.floor((x*p+50)/100);
  for(let n=1;n<=limit;n++) {
    const inset=round(n,6);
    for(const w of [720,721]){
      const a=readerBounds(w,n);
      const bottom=n<=525||w===720?12:n<800?52:Math.max(56,inset);
      const top=n<=525?56:w===720?61:n<800?56:Math.max(64,inset);
      if(a.bottom!==bottom||a.top!==top||a.h!==Math.max(104,n-top-bottom))
        throw new Error('Height projection disagrees at '+n+' pixels');
    }
    for(const h of [525,526]){
      const box=readerBounds(n,h);
      const expected=n<=720?n-12:h<=525?n-34:round(n,n<=1100?90:88);
      const projected=readerFrame(n,box),left=Math.floor((n-expected+1)/2);
      if(box.w!==expected||projected.width!==expected||projected.height!==box.h||projected.reveal!==1||
        projected.transform!=='translate('+left+'px, '+box.top+'px)')throw new Error('Width projection disagrees at '+n+' pixels');
    }
  }
  return {integerPixels:limit,heightChecks:2*limit,widthChecks:2*limit};
}

export function readerBox(source){
  const tree=source.tree(readerFrameFile),bounds=fn(tree,'readerBounds'),frame=fn(tree,'readerFrame');
  const t=new Theory('reader-box','Pixel bounds, centering and small-screen reader layout');
  const width=t.int('width'),height=t.int('height');
  t.assume(between(width,1,limit),between(height,1,limit));
  const env={width:num(width),height:num(height)};
  function nearest(label,scaled,denominator) {
    const rounded=t.int(label);
    const d=mul(denominator,rounded),half=denominator/2;
    t.assume(op('<=',sub(d,half),scaled),op('<',scaled,add(d,half)));
    return rounded;
  }
  const init=name=>local(bounds,name).initializer;
  assert.equal(bounds.body.statements.length,5);
  for(const key of ['phone','short','compact']){
    const value=lower(init(key),env);
    assert.equal(value.sort,'Bool');
    env[key]=flag(t.bool(key,value.code));
  }
  assert.equal(init('inset').getText(),'Math.round(height * .06)');
  env.inset=num(nearest('inset',mul(height,6),100));
  for(const key of ['bottom','top']){
    const value=lower(init(key),env);
    assert.equal(value.sort,'Int');
    env[key]=num(t.int(key,value.code));
  }
  const w=call(init('w'),'Math.round');
  assert.equal(init('w'),w);
  const choice=w.arguments[0],desktop=choice.whenFalse.whenFalse;
  assert.equal(desktop.getText(),'width * (width <= 1100 ? .90 : .88)');
  env[desktop.getText()]=num(nearest('roundedDesktop',ite(op('<=',width,1100),mul(width,90),mul(width,88)),100));
  const inner=t.int('boxWidth',lower(choice,env).code);
  const result=bounds.body.statements.at(-1).expression;
  for(const k of ['w','top','bottom'])assert.equal(effectValue(result,k).getText(),k);
  const h=effectValue(result,'h'),body=call(h,'Math.round');
  assert.equal(body.arguments[0].getText(),'height - top - bottom');
  env[body.getText()]=lower(body.arguments[0],env);
  const tall=t.int('boxHeight',lower(h,env).code);
  const top=env.top.code,bottom=env.bottom.code;
  assert.equal(frame.body.statements.length,2);
  assert.equal(local(frame,'left').initializer.getText(),'Math.round((width - box.w) / 2)');
  const fields=frame.body.statements.at(-1).expression;
  assert.equal(effectValue(fields,'width').getText(),'box.w');
  assert.equal(effectValue(fields,'height').getText(),'box.h');
  assert.equal(effectValue(fields,'reveal').getText(),'1');
  const transform=effectValue(fields,'transform');
  assert(ts.isTemplateExpression(transform));
  assert.deepEqual([transform.head.text,...transform.templateSpans.flatMap(s=>[s.expression.getText(),s.literal.text])],
    ['translate(','left','px, ','box.top','px)']);
  const left=nearest('left',sub(width,inner),2),right=t.int('right',sub(sub(width,inner),left));
  const inside=and(op('>=',width,13),op('>=',height,172));
  t.prove('Width is positive exactly from thirteen integer pixels',eq(op('>',inner,0),op('>=',width,13)));
  t.prove('Every phone has six pixels on the left and right',
    implies(op('<=',width,720),and(eq(left,6),eq(right,6))));
  t.prove('Horizontal margins always differ by at most one pixel and remain positive',
    and(between(sub(left,right),0,1),op('>',right,0)));
  t.prove('The minimum reader height is respected even on an unusually short viewport',op('>=',tall,104));
  t.prove('The box fits vertically with its bottom margin exactly when height is at least 172 pixels',
    eq(eq(add(add(top,tall),bottom),height),op('>=',height,172)));
  t.prove('The whole reader lies inside the viewport throughout the stated usable range',
    implies(inside,and(between(inner,1,width),between(tall,104,height),between(top,56,height),
      op('<=',add(top,tall),height),op('<=',add(left,inner),width))));
  t.prove('Short desktop viewports keep seventeen-pixel horizontal margins',
    implies(and(op('>',width,720),op('<=',height,525)),and(eq(left,17),eq(right,17))));
  t.cover('A narrow viewport can hit the minimum usable dimensions',and(inside,eq(width,13),eq(height,172),eq(tall,104)));
  t.cover('The minimum content area can overflow a shorter screen',and(eq(height,159),op('>',add(top,tall),height)));
  t.cover('Both proportional insets are active on a large screen',and(eq(width,1920),eq(height,1200),eq(top,bottom)));
  t.facts=comparePixelResults(bounds,frame);
  for(const [n,key] of [[bounds,'readerBounds'],[frame,'readerFrame']])
    source.account(t,n,key,'body',{notes:'Integer CSS pixels from 1 through 65,535 in each dimension. The width cases depend on short height only. The vertical cases depend on phone width only. Every one-dimensional rounding input is replayed in the actual functions. Frame takes the matching bounds.'});
  return t;
}
