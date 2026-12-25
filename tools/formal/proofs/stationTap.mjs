// Complete room tap handler, from initial scene guards to door and reader decisions.
import assert from 'node:assert/strict';
import { ts, method, local, call, one, fn, parse, fragment } from '../lib/source.mjs';
import { Theory, and, or, eq, not, op, implies, between } from '../lib/logic.mjs';
import { recordedFlow } from '../lib/events.mjs';
import { atMostOne } from '../lib/control.mjs';
import { flag, real } from '../lib/translate.mjs';
import { stationFile } from './handoff.mjs';

export function stationApi(source){
  const station=fn(source.tree(stationFile),'createStation');
  return local(station,'station').initializer;
}
export function handlerFragment(methods,globals){
  const unit=parse('handlers.ts','const api = {'+methods.map(m=>m.getText()).join(',\n')+'};');
  return fragment([...unit.statements],['api'],globals).api;
}
export function tapClaims(source){
  const t=new Theory('station-tap','Room taps, model bounds, reading, telescope and doors','QF_LIRA');
  const root=method(stationApi(source),'tap');
  const bit=name=>t.bool(name);
  const room=bit('room'),busy=bit('busy'),leaving=bit('leaving'),reading=bit('reading'),eye=bit('eyepiece');
  const inside=bit('insideIris'),hit=bit('hit'),same=bit('samePick'),click=bit('clickHandler'),url=bit('returnedUrl');
  const model=bit('modelSurface'),hasInspection=bit('inspection'),hasBox=bit('hasBounds'),article=bit('entryReturned');
  const lobby=bit('lobby'),labels=bit('labels'),f=t.real('focusProgress');
  const x=t.real('x'),y=t.real('y'),left=t.real('left'),top=t.real('top'),right=t.real('right'),bottom=t.real('bottom');
  t.assume(between(f,'0.0','1.0'),op('<=',left,right),op('<=',top,bottom),
    implies(same,hit),implies(click,hit),implies(model,hit),implies(hasInspection,hit),implies(eye,room),implies(lobby,room));
  const marked=local(root,'marked'),visit=call(root,'visit');
  const route=visit.arguments[1];
  assert(ts.isConditionalExpression(route)&&visit.arguments.length===2);
  assert.equal(visit.arguments[0].getText(),'pick');assert.equal(route.whenFalse.getText(),'undefined');
  assert.equal(route.whenTrue.getText(),'doorDestination(pick?.door?.stops?.map(([, id]) => id))');
  const mapping=one(route,ts.isArrowFunction,'door label map');
  assert.deepEqual(mapping.parameters.map(n=>n.name.getText()),['[, id]']);assert.equal(mapping.body.getText(),'id');
  source.account(t,mapping,'doorIdForTap','shape',{notes:'The callback returns the destination from slot 1 of each door stop.'});
  const env={
    room:flag(room),busy:flag(busy),leaving:flag(leaving),'focus.pick?.reads':flag(reading),'room.eyepiece?.iris.value':flag(eye),
    'room.eyepiece.contains(x, y)':flag(inside),ph:flag(hit),'ph.pick === focus.pick':flag(same),'ph.pick.click':flag(click),
    href:flag(url),"pick?.surface === 'model'":flag(model),'pick === focus.pick':flag(same),'focus.f':real(f),
    'pick.inspection':flag(hasInspection),box:flag(hasBox),x:real(x),y:real(y),'box.left':real(left),'box.right':real(right),
    'box.top':real(top),'box.bottom':real(bottom),reading:flag(article),pick:flag(hit),"room.id === 'lobby'":flag(lobby),
    'host.labels?.()':flag(labels),marked:flag(false),
  };
  const flow=recordedFlow(t,source,root,'roomTap',env,[
    ['closeReader','back()'],['closeEye','back()'],['ray','const ph = hitAt(room.picks, x, y), pick = ph?.pick ?? null;'],
    ['click','const href = ph.pick.click(ph.hit.uv!);'],['link','host.onLink(href)'],
    ['box','const box = rectOfPick(pick, crop ?? camera, W, H);'],['enter','const reading = pick.enter?.();'],
    ['read','setFocus(reading)'],['empty','back()'],
    ['labels',marked.parent.parent,(s,n,pc)=>{
      assert.equal(n.declarationList.declarations.length,1);
      s.set('marked',flag(s.test(marked.initializer)),pc);
    }],
    ['visit',visit.parent,(s,n,pc)=>{s.emit('destination',and(pc,s.test(route.condition)));}],
  ],'Finite coordinates and ordered boxes. A hit record carries a non-null pick. Optional callbacks are modeled by the truth of their result. All called effects return normally without re-entering the handler. Ray casting and visible pixels are outside this contract.');
  const did=k=>flow.did(k),active=and(room,not(busy),not(leaving)),scene=and(active,not(reading),not(eye));
  const clicked=and(scene,same,click),inspect=and(scene,not(clicked),model,same,eq(f,'1.0'));
  const insideBox=and(hasBox,between(x,left,right),between(y,top,bottom)),accept=and(inspect,or(hasInspection,insideBox));
  const visitPick=and(scene,hit,not(clicked),not(inspect));
  t.prove('No tap effect can escape a missing room, busy entry or pending departure',
    implies(not(active),not(or(...flow.effects.map(e=>e.pc)))));
  t.prove('A reader closes before any telescope or scene interaction. The telescope closes only for an outside tap',
    and(eq(did('closeReader'),and(active,reading)),eq(did('closeEye'),and(active,not(reading),eye,not(inside))),eq(did('ray'),scene)));
  t.prove('Only the focused clickable hit can invoke a link, and only with a truthy result',
    and(eq(did('click'),clicked),eq(did('link'),and(clicked,url))));
  t.prove('A focused model at full focus checks its rectangle unless an inspection supplies the target',
    and(eq(did('box'),and(inspect,not(hasInspection))),eq(did('enter'),accept),eq(did('read'),and(accept,article))));
  t.prove('A point outside uninspected model bounds cannot enter, visit or navigate away',
    implies(and(inspect,not(hasInspection),not(insideBox)),not(or(did('enter'),did('visit'),did('empty'),did('link')))));
  t.prove('A missed pick backs out. Other ordinary hits visit once and only a labeled lobby supplies a door choice',
    and(eq(did('empty'),and(scene,not(hit))),eq(did('visit'),visitPick),eq(did('labels'),visitPick),
      eq(did('destination'),and(visitPick,lobby,labels))));
  t.prove('One tap selects at most one reader, telescope, click, model, background or visit action',
    atMostOne(...['closeReader','closeEye','click','enter','empty','visit'].map(did)));
  t.cover('All four boundary coordinates may coincide with an accepted tap',
    and(not(hasInspection),eq(x,left),eq(x,right),eq(y,top),eq(y,bottom),did('enter')));
  t.cover('A click that returns no URL consumes the tap',and(did('click'),not(did('link')),not(did('visit'))));
  t.cover('A model that is still moving can be visited without entering the reader',and(model,same,op('<',f,'1.0'),did('visit')));
  return t;
}

function replay(source){
  const root=method(stationApi(source),'tap');
  let runs=0;
  const bits=[false,true];
  const actions=new Map();
  const box={left:2,right:8,top:3,bottom:7};
  const positions=[[2,3],[8,7],[1,3],[9,3],[2,2],[8,8],[4,6]];
  for(const state of ['noRoom','busy','leaving','reader','inside','outside','scene']){
    for(const kind of ['miss','ordinary','different','click','clickEmpty','model','inspect','modelNoBox']){
      const log=[],eye=state==='inside'||state==='outside',pick={surface:['model','inspect','modelNoBox'].includes(kind)?'model':'button',
        inspection:kind==='inspect',door:{stops:[['Label','projects'],['Label 2','about']]}};
      let result;
      const enter={reads:true};
      pick.enter=()=>{log.push('enter');return result&&enter;};
      if(kind.startsWith('click'))pick.click=uv=>{assert.equal(uv,'uv');log.push('click');return kind==='click'?'link':null;};
      const focus={pick:state==='reader'?{reads:true}:kind==='different'?{}:pick,f:0};
      const room=state==='noRoom'?null:{eyepiece:{iris:{value:eye},contains:()=>state==='inside'}};
      let labels;
      const api=handlerFragment([root],{room,busy:state==='busy',leaving:state==='leaving',focus,camera:{},W:640,H:480,crop:null,
        back(){log.push('back');},hitAt(){log.push('ray');return kind==='miss'?null:{pick,hit:{uv:'uv'}};},
        host:{onLink(href){assert.equal(href,'link');log.push('link');},labels(){log.push('labels');return labels;}},
        rectOfPick(){log.push('box');return kind==='modelNoBox'?null:box;},
        setFocus(p){assert.equal(p,enter);log.push('reader');},
        doorDestination(stops){assert.deepEqual(Array.from(stops),['projects','about']);return 'projects';},
        visit(p,destination){assert.equal(p,pick);log.push(destination??'visit');}});
      for(const ready of bits)for(const lobby of bits)for(const show of bits)for(const reads of bits)for(const [x,y] of positions){
        focus.f=ready?1:0.99;result=reads;labels=show;if(room)room.id=lobby?'lobby':'projects';
        log.length=0;api.tap(x,y);
        const expected=[];
        if(['reader','outside'].includes(state))expected.push('back');
        if(state==='scene'){
          expected.push('ray');
          if(kind==='miss')expected.push('back');
          else if(kind.startsWith('click')){expected.push('click');if(kind==='click')expected.push('link');}
          else if(ready&&pick.surface==='model'){
            if(kind!=='inspect')expected.push('box');
            if(kind==='inspect'||(kind==='model'&&x>=2&&x<=8&&y>=3&&y<=7)){
              expected.push('enter');if(reads)expected.push('reader');
            }
          }else{if(lobby)expected.push('labels');expected.push(lobby&&show?'projects':'visit');}
        }
        assert.deepEqual(log,expected);
        const key=log.join(' → ')||'none';actions.set(key,(actions.get(key)??0)+1);runs++;
      }
    }
  }
  return {executions:runs,actions:Object.fromEntries(actions)};
}

export function stationTap(source){
  const t=tapClaims(source);
  t.facts=replay(source);
  return t;
}
