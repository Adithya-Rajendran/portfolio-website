// Replay of the window key handler over every key class, guard flag, focus, target and modifier combination.
import assert from 'node:assert/strict';
import { ts, fn, local, all, fragment } from './source.mjs';
import { evaluator } from './cue-eval.mjs';

export const keysFile='src/app/shell/keys.ts';

export function keysReplay(source,t,model){
  const tree=source.tree(keysFile),wire=fn(tree,'wireKeys'),pick=local(tree,'PICK_KEYS').parent.parent;
  const closest=all(wire,n=>ts.isCallExpression(n)&&n.expression.getText()==='target?.closest').map(n=>n.arguments[0].text);
  assert.deepEqual(Object.keys(model.selectors).sort(),[...new Set(closest)].sort());
  let handler,dialog=false,log=[];
  class Element{
    constructor(hits){this.hits=hits;}
    closest(selector){
      assert(Object.hasOwn(this.hits,selector),'Unexpected selector '+selector);
      return this.hits[selector]?this:null;
    }
  }
  const document={querySelector(selector){assert.equal(selector,'dialog[open]');return dialog?{open:true}:null;}};
  const api=fragment([pick,wire],['wireKeys'],{Element,document,addEventListener(type,listener,options){
    assert.equal(type,'keydown');assert.equal(options,undefined);assert.equal(handler,undefined);handler=listener;
  }});
  source.record('Window key handler replay',[pick,wire]);
  let focus=null,enabled=true,shown='wide';
  const station={focused:{get(){log.push('focus');return focus;}},view:{get:()=>shown},
    read(...args){assert.equal(args.length,0);log.push('read');},setView(v,...rest){assert.equal(rest.length,0);log.push('view:'+v);},
    step(d,...rest){assert.equal(rest.length,0);log.push('step:'+d);}};
  const can={keys:()=>enabled,back(...args){assert.equal(args.length,0);log.push('back');}};
  api.wireKeys(station,can);
  assert.equal(typeof handler,'function');
  const {evaluate}=evaluator(t);
  const names=[...model.names,'Tab'],views=['wide','close'];
  const selectorKeys=Object.keys(model.selectors);
  const targets=[null];
  for(let m=0;m<8;m++)targets.push(Object.fromEntries(selectorKeys.map((k,i)=>[k,!!(m&(1<<i))])));
  const focuses=[null,...[0,1,2,3].map(m=>({typing:!!(m&1),canRead:!!(m&2)}))];
  const counts={runs:0,focus:0,back:0,read:0,view:0,prevent:0,step:0,altLeftSteps:0,fieldArrowSteps:0};
  for(const name of names)for(const on of [false,true])for(const consumed of [false,true])for(const open of [false,true])
  for(const f of focuses)for(const hits of targets)for(let mods=0;mods<8;mods++)for(const v of views){
    enabled=on;dialog=open;focus=f;shown=v;log=[];
    const event={key:name,defaultPrevented:consumed,altKey:!!(mods&1),ctrlKey:!!(mods&2),metaKey:!!(mods&4),
      target:hits?new Element(hits):{nodeType:3},preventDefault(){log.push('prevent');this.defaultPrevented=true;}};
    handler(event);
    const values={[model.symbols.key]:model.names.includes(name)?model.code(name):0,[model.symbols.keysEnabled]:on,
      [model.symbols.defaultPrevented]:consumed,[model.symbols.openDialog]:open,[model.symbols.focused]:f!==null,
      [model.symbols.typing]:f?.typing??false,[model.symbols.canRead]:f?.canRead??false,[model.symbols.elementTarget]:hits!==null,
      [model.symbols.altKey]:event.altKey,[model.symbols.ctrlKey]:event.ctrlKey,[model.symbols.metaKey]:event.metaKey,
      [model.symbols.view]:v==='wide'?1:2,
      ...Object.fromEntries(selectorKeys.map(k=>[model.selectors[k],hits?hits[k]:false]))};
    const memo=new Map();
    const did=k=>evaluate(model.effects[k],values,memo);
    const seen=k=>log.filter(x=>x===k||x.startsWith(k+':')).length;
    for(const k of ['focus','back','read','view','prevent','step']){
      const n=seen(k);
      assert(n<=1,'Repeated '+k);
      assert.equal(n===1,did(k),'Replay differs from the proved '+k+' condition for '+JSON.stringify({name,on,consumed,open,f,hits,mods,v}));
      counts[k]+=n;
    }
    const order=['focus','back','read','view','prevent','step'];
    const kinds=log.map(x=>x.split(':')[0]);
    assert.deepEqual(kinds,order.filter(k=>kinds.includes(k)),'Effects out of source order');
    const viewed=log.find(x=>x.startsWith('view:'));
    if(viewed)assert.equal(viewed==='view:wide'?1:viewed==='view:close'?2:0,evaluate(model.args.view,values,memo));
    const stepped=log.find(x=>x.startsWith('step:'));
    if(stepped){
      assert.equal(Number(stepped.slice(5)),evaluate(model.args.step,values,memo));
      if(event.altKey&&name==='ArrowLeft')counts.altLeftSteps++;
      if(hits&&hits[model.fieldSelector])counts.fieldArrowSteps++;
    }
    counts.runs++;
  }
  return counts;
}
