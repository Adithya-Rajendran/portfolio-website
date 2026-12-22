// Replay of renderCue for every cue, with probes that record each synthesis call, its nesting and its effect on the buffer,
import assert from 'node:assert/strict';
import { ts, fn, local, one, fragment, parse } from './source.mjs';

export const tonesFile='src/app/sound/tones.ts';

function parts(tree){
  const render=fn(tree,'renderCue');
  const decls=['sampleRate','lengths','tau'].map(k=>local(tree,k).parent.parent);
  const loops=render.body.statements.filter(ts.isForStatement);
  assert.equal(loops.length,1,'Expected one final fade loop');
  return {render,decls,fade:loops[0]};
}

const accumulate=(helper,name)=>one(helper.body,n=>ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusEqualsToken&&
  n.left.getText()===name,name+' accumulation');
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));

export function tonesReplay(source){
  const tree=source.tree(tonesFile),{render,decls,fade}=parts(tree);
  const clean=fragment([...decls,render],['renderCue','lengths','sampleRate']);
  source.record('Cue synthesis replay',[...decls,render]);
  const bound=fade.condition;
  assert(ts.isBinaryExpression(bound)&&bound.operatorToken.getText()==='<'&&bound.left.getText()==='i'&&ts.isNumericLiteral(bound.right));
  const fadeLength=Number(bound.right.text);
  const edits=[],wrap=(node,name,...lead)=>edits.push([node.getStart(),name+'('+lead.map(x=>x+', ').join('')],[node.end,')']);
  for(const helper of ['tone','air','latch','bell'].map(name=>fn(render,name))){
    const name=helper.name.text,params=helper.parameters.map(p=>{assert(ts.isIdentifier(p.name));return p.name.text;});
    edits.push([helper.body.getStart()+1,'__enter('+JSON.stringify(name)+',['+params.join(',')+'],samples);']);
    const locals=name==='tone'||name==='air'?helper.body.statements.filter(ts.isVariableStatement).flatMap(s=>s.declarationList.declarations.map(d=>d.name.getText())):[];
    edits.push([helper.body.end-1,'__leave('+JSON.stringify(name)+',samples,{'+locals.join(',')+'});']);
  }
  const tone=fn(render,'tone'),air=fn(render,'air');
  const toneLoops=tone.body.statements.filter(ts.isForStatement);
  assert.equal(toneLoops.length,1,'Expected one tone loop');
  const counter=toneLoops[0].initializer;
  assert(counter&&ts.isVariableDeclarationList(counter)&&counter.declarations.length===1&&ts.isIdentifier(counter.declarations[0].name));
  wrap(toneLoops[0].condition,'__loop',counter.declarations[0].name.text);
  wrap(accumulate(tone,'phase').right,'__rate');
  const update=accumulate(air,'body').right;
  assert(ts.isBinaryExpression(update)&&update.operatorToken.getText()==='*'&&update.left.getText().endsWith('- body)'),'Expected (input - body) * coefficient');
  wrap(update.right,'__coef');
  edits.push([fade.getStart(),'__fade(samples);']);
  let text='',cursor=0;
  for(const [at,insert] of edits.sort((a,b)=>a[0]-b[0])){text+=tree.text.slice(cursor,at)+insert;cursor=at;}
  text+=tree.text.slice(cursor);
  const probed=parts(parse(tonesFile,text));
  let cue,beforeFade;
  const calls=[],stack=[];
  const top=name=>{const row=stack.at(-1);assert.equal(row?.name,name);return row;};
  const probes={
    __enter(name,args,samples){
      const row={name,cue,args:Array.from(args),depth:stack.length};
      if(name==='tone'||name==='air'){row.before=Float32Array.from(samples);row.range=[Infinity,-Infinity];}
      stack.push(row);calls.push(row);
    },
    __leave(name,samples,locals){
      const row=top(name);stack.pop();
      if(name==='tone'||name==='air'){row.after=Float32Array.from(samples);row.locals={...locals};}
    },
    __loop(i,go){const row=top('tone');if(!go){assert.equal(row.exit,undefined);row.exit=i;}return go;},
    __rate(x){const row=top('tone');row.range=[Math.min(row.range[0],x),Math.max(row.range[1],x)];return x;},
    __coef(x){const row=top('air');row.range=[Math.min(row.range[0],x),Math.max(row.range[1],x)];return x;},
    __fade(samples){beforeFade=Float32Array.from(samples);},
  };
  const traced=fragment([...probed.decls,probed.render],['renderCue'],probes);
  const names=Object.keys(clean.lengths),cues=[];
  for(const name of names){
    const samples=Array.from(clean.renderCue(name));
    cue=name;beforeFade=undefined;
    const observed=Array.from(traced.renderCue(name));
    assert(same(samples,observed),'Probes changed the samples of '+name);
    assert.equal(stack.length,0);
    assert(same(samples,Array.from(clean.renderCue(name))),'Rendering is not repeatable for '+name);
    const n=samples.length;
    let peak=0,sum=0,squares=0,finite=true;
    for(const x of samples){
      if(!Number.isFinite(x))finite=false;
      peak=Math.max(peak,Math.abs(x));sum+=x;squares+=x*x;
    }
    let fadeExact=beforeFade!==undefined&&beforeFade.length===n;
    for(let k=0;fadeExact&&k<n;k++){
      const i=n-1-k;
      const expected=i<fadeLength?Math.fround(beforeFade[k]*(i/fadeLength)):beforeFade[k];
      if(!Object.is(samples[k],expected))fadeExact=false;
    }
    cues.push({name,seconds:clean.lengths[name],length:n,first:samples[0],last:samples[n-1],peak,finite,
      rms:Math.sqrt(squares/n),mean:sum/n,fadeExact,
      calls:calls.filter(r=>r.cue===name&&r.depth===0).map(r=>({name:r.name,args:r.args}))});
  }
  const lengthOf=Object.fromEntries(cues.map(c=>[c.name,c.length]));
  const effect=row=>{
    const n=row.before.length;
    let outside=0,max=0;
    const span=[row.locals.offset,row.name==='air'?row.locals.offset+row.locals.count:n];
    for(let k=0;k<n;k++){
      const d=Math.abs(row.after[k]-row.before[k]);
      if(!Object.is(row.after[k],row.before[k])&&(k<span[0]||k>=span[1]))outside++;
      max=Math.max(max,d);
    }
    const change=k=>k>=0&&k<n?Math.abs(row.after[k]-row.before[k]):0;
    const start=change(row.locals.offset);
    const out={cue:row.cue,length:lengthOf[row.cue],args:row.args,locals:row.locals,outside,max,start,range:row.range};
    if(row.name==='tone')Object.assign(out,{exit:row.exit,hertz:row.range.map(x=>x*clean.sampleRate/(2*Math.PI))});
    else out.end=change(span[1]-1);
    return out;
  };
  const tones=calls.filter(r=>r.name==='tone').map(effect),airs=calls.filter(r=>r.name==='air').map(effect);
  for(const x of tones)assert(Number.isInteger(x.exit),'A tone loop did not record its exit');
  const latches=calls.filter(r=>r.name==='latch').map(r=>({cue:r.cue,args:r.args}));
  const bells=calls.filter(r=>r.name==='bell').map(r=>({cue:r.cue,args:r.args}));
  return {sampleRate:clean.sampleRate,fadeLength,cues,tones,airs,latches,bells};
}
