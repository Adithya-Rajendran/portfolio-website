// Prediction, sharing, route precedence and replacement of sampler parameters.
import assert from 'node:assert/strict';
import { ts, all, fn, method, local } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, op, not, between, implies, ite } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration, faults } from '../lib/iteration.mjs';
import { outcome } from '../lib/control.mjs';
import { requestReplay } from '../lib/request-replay.mjs';
import { textureFile } from './layout.mjs';
const lt=(a,b)=>op('<',a,b),plus=(a,b)=>op('+',a,b);
const v=(node,k)=>local(node,k).initializer;
const arrows=n=>all(n,ts.isArrowFunction);
const max=4294967295;

const notes='One arbitrary item in each finite manifest group, with successful list, set and map operations. Names and suffixes come from the reviewed push calls.';
const loadNotes='Cache names are exact strings. This models normal request construction. Delivery, retry and sampler exceptions have separate contracts.';
const shape=(s,t,n,name,expected)=>{assert.equal(n.body.getText(),expected);s.account(t,n,name,'shape',{notes:loadNotes});};

export function predictClaims(source){
  const tree=source.tree(textureFile),m=fn(tree,'predictTextures'),schedule=method(tree,'predict'),bake=method(tree,'bake');
  const t=new Theory('texture-predict','Texture prediction covers base, motion, detail, backdrop and probe channels');
  const groups=t.bool('surface'),chand=t.bool('fixture'),spin=t.bool('spin'),finish=t.bool('material'),tile=t.bool('floor');
  const live=t.bool('live'),length=t.int('angleCount'),portal=t.bool('portal'),probe=t.bool('probe');
  const picks=t.bool('prediction');
  t.assume(between(length,0,max));
  const vars={'info.chand?.phases?.length':num(length),live:flag(live),"g.startsWith('floor')":flag(tile),'info.portal':flag(portal),'info.probe':flag(probe)};
  const pushes=all(m,x=>ts.isCallExpression(x)&&x.expression.getText()==='list.push');
  const aniso=pushes[0].arguments[0].elements[1];
  const loops={surfaces:groups,fixtures:chand,sky:spin,materials:finish};
  const g=guarded(t,source,m,'predictTextures',vars,'list surfaces base fixtures c sky motion materials specular background probe return',
    '42a55930060c12cb6b9cda6b40adb7885c25aa26a52b8ad238a4b43557b7a2c6',notes,{holes:[aniso],step(k,f,n,pc){if(loops[k])return iteration(f,n,pc,loops[k],k+' item');}});
  const sampler=lower(aniso,vars).code;
  t.prove('Every surface contributes its own light texture with floor sampling two and other sampling four',
    and(eq(g.did('base'),groups),eq(sampler,ite(tile,2,4))));
  t.prove('Fixture textures need three angles, while each animated surface contributes both albedo and sky',
    and(eq(g.did('c'),and(chand,eq(length,3))),eq(g.did('motion'),spin)));
  t.prove('Live material finishes skip floor groups and only a present portal or probe adds its own texture',
    and(eq(g.did('specular'),and(live,finish,not(tile))),eq(g.did('background'),portal),eq(g.did('probe'),probe)));
  const weights=[1,1,2,1,1,1],effects=['base','c','motion','specular','background','probe'];
  const total=op('+',...pushes.map((p,i)=>ite(g.did(effects[i]),p.arguments.length,0)));
  const expected=op('+',...[groups,and(chand,eq(length,3)),spin,and(live,finish,not(tile)),portal,probe].map((x,i)=>ite(x,weights[i],0)));
  t.prove('Contributions from all categories add without dropping either member of a moving pair',
    and(occurred(g,'list return'),eq(total,expected)));
  const rejected=t.bool('requestThrows');
  const s=guarded(t,source,schedule,'predict',{},'loop record request','b76d7b17be9e13e8b7e0511f5c36e0966a2ab1cb6ee5b88a05ee4c7e9fc2ec24',notes,
    {step(k,f,n,pc){
      if(k==='loop')return iteration(f,n,pc,picks,'predicted item');
      if(k==='request')return f.mayThrow(n,pc,rejected,'request construction');
    }});
  const b=guarded(t,source,bake,'bake',{},'used request','752b40715884fd6bbb87fed56ada8feff6ec3c5b29f2bdd6a27d62f990ec5205',loadNotes,{step(k,f,n,pc){
    if(k==='request'){
      const got=f.mayThrow(n,pc,rejected,'bake construction');
      return outcome('false',got.next,got.fail);
    }
  }});
  t.prove('Predict records each name even on a request exception, bake always marks the requested name used',
    and(occurred(s,'record request',picks),occurred(b,'used request'),eq(s.result.fail,and(picks,rejected)),eq(b.result.fail,rejected)));
  return t;
}
export function requestClaims(source){
  const tree=source.tree(textureFile),m=method(tree,'request');
  const t=new Theory('texture-request','One request branch per name and stable uniform identity on hits');
  const hit=t.bool('hit'),multi=t.bool('layers'),head=t.bool('mobileHead'),index=t.bool('mobileIndex'),cut=t.bool('splitFlag');
  const vars={hit:flag(hit),layers:flag(multi),"mobile?.[name + '.head']":flag(head),'mobile?.[name]':flag(index),'split?.cut?.[name]':flag(cut)};
  const g=guarded(t,source,m,'request',vars,
    'find reuse create remember layers array returnArray mobile head returnHead split returnSplit prepare load returnLoad','65247dd8317f0bd685eccbdc23ede4a9e5939d3436e3ba0e9211d970f5a84881',loadNotes);
  const made=not(hit),array=and(made,multi),base=and(made,not(multi)),old=and(base,not(head),not(index),cut);
  const plain=and(base,not(head),or(index,not(cut)));
  t.prove('An existing name calls recheck without allocating, caching or starting a second transfer',
    and(g.did('find'),eq(g.did('reuse'),hit),occurred(g,'create remember layers',made),eq(g.did('mobile'),base)));
  t.prove('A layered request takes precedence over either split route',
    occurred(g,'array returnArray',array));
  t.prove('A mobile head wins. A legacy split needs its cut flag and no mobile whole file',
    and(occurred(g,'head returnHead',and(base,head)),occurred(g,'split returnSplit',old)));
  t.prove('Only remaining names are prepared for a standard full or progressive read',
    occurred(g,'prepare load returnLoad',plain));
  t.prove('Each name has exactly one routing outcome on normal construction',
    eq(op('+',...['reuse','array','head','split','load'].map(k=>ite(g.did(k),1,0))),1));
  const [put,fail,got]=arrows(m);
  for(const [node,key,exp] of [[put,'cacheResult','this.put(entry, t)'],[fail,'recordError','this.fail(name, e)'],[got,'finishRequest','this.got()']])
    shape(source,t,node,'request.'+key,exp);
  return t;
}
export function samplerClaims(source){
  const tree=source.tree(textureFile),m=method(tree,'recheck');
  const t=new Theory('texture-sampler','Mismatch policy for predicted and actual material samplers');
  const predicted=t.int('predicted'),requested=t.int('requested'),limit=t.int('limit'),pano=t.bool('panorama'),wrap=t.bool('expectedPanorama');
  const dev=t.bool('development'),loaded=t.bool('loaded'),layer=t.bool('array');
  t.assume(between(predicted,1,max),between(requested,1,max),between(limit,1,max));
  const arms=m.body.statements[0].thenStatement.statements.at(-1).thenStatement;
  const mode=arms.statements[0].expression.right,aniso=arms.statements[1].expression.right;
  const vars={'hit.aniso':num(predicted),aniso:num(requested),'this.maxAniso':num(limit),'hit.panorama':flag(wrap),
    panorama:flag(pano),DEV:flag(dev),t:flag(loaded),'hit.layer':flag(layer)};
  const g=guarded(t,source,m,'recheck',vars,'message log aniso pano texture wrap clamp update count return',
    '895174ed01c54194130c777b0cbf39cdc769dbd88be5e8843bbc69f15aaeacb7','Valid positive sampler limits. Normal log and texture setter semantics. In development a sampler mismatch throws.',
    {holes:[mode.condition,aniso],configure(f){f.thrown=()=>{};}});
  const mismatch=or(ne(predicted,requested),ne(wrap,pano)),fix=and(mismatch,not(dev)),upload=and(fix,loaded,not(layer));
  t.prove('A mismatch throws only in development. A matching prediction always returns its original uniform',
    and(eq(g.did('message'),mismatch),eq(g.did('log'),and(dev,mismatch)),eq(g.result.fail,and(dev,mismatch)),
      eq(g.did('return'),not(and(dev,mismatch)))));
  t.prove('Production corrects both sampler fields and refreshes only a resident non-layered texture',
    and(occurred(g,'aniso pano texture',fix),occurred(g,'wrap clamp update count',upload)));
  const clamped=lower(aniso,vars).code;
  t.prove('Refresh uses the requested panorama mode and never exceeds the hardware anisotropy limit',
    implies(g.did('update'),and(eq(predicate(mode.condition,vars),pano),between(clamped,1,limit),
      eq(clamped,ite(lt(requested,limit),requested,limit)))));
  return t;
}

export function splitClaims(source){
  const tree=source.tree(textureFile),m=method(tree,'requestSplit'),[deliver,fail,got]=arrows(m);
  const t=new Theory('texture-split','Legacy split handling, including a decoder completion after cancellation');
  const save=t.bool('dataSaver'),gone=t.bool('leftRoom'),dead=t.bool('forgotten'),fault=faults(t,'parse put');
  const notes='Only legacy split tables or explicitly supplied .head entries. The reviewed packer writes neither. A parse begun in a live room can complete after dispose. Marking an error and reporting completion do not throw.';
  const register=guarded(t,source,m,'requestSplit',{},'mark promise','c372c69eeb614e80b4e1eb5dfec9b353014f6c0e5221cc82d99c585e9d9ebf5d',notes,{holes:[deliver.body,fail.body]});
  const g=guarded(t,source,deliver,'requestSplit.deliver',{'this.save':flag(save)},
    'parse put head tail','21363bd78cbe92fab14d04250699c30b49e0fcc5a1f416b9a71f6b7453140d98',notes,{step:fault.step});
  const e=guarded(t,source,fail,'requestSplit.reject',{},'fail','dc1b7d0e2f51e443bc087cf332c3ec0cada7de4e3dfdedcc6daecdb740de2813',notes);
  shape(source,t,got,'requestSplit.done','this.got()');
  const rejected=t.bool('headRejected'),delivered=not(rejected);
  const success=and(delivered,fault.clear);
  t.prove('A split schedules one initial promise and only tries installation if decoding fulfilled',
    and(occurred(register,'mark promise'),g.did('parse'),eq(g.did('put'),not(fault.failed.parse)),eq(g.result.done,fault.clear)));
  const queued=and(delivered,g.did('tail')),kept=and(delivered,g.did('head'));
  t.prove('An initial failure records one error. The tail and head are retained together only after success without data saver',
    and(eq(queued,and(success,not(save))),eq(kept,queued),eq(and(or(rejected,g.result.fail),e.did('fail')),not(success))));
  const put=method(tree,'put').body.statements[0],dispose=method(tree,'dispose');
  assert.equal(put.thenStatement.expression.getText(),'t.dispose()');
  const ignored=predicate(put.expression,{'this.disposed':flag(gone),'entry.dead':flag(dead)});
  const wipe=dispose.body.statements[4].expression;
  assert.equal(wipe.left.getText(),'this.later.length');
  assert.equal(wipe.right.right.getText(),'0');
  assert(dispose.getText().includes('e.head = null;'));
  const released=and(success,ignored);
  t.prove('Data saver suppresses the queued tail even on late completion',
    implies(save,and(not(queued),not(kept))));
  t.goal('Legacy head decode after disposal can repopulate the cleared queue and retain the buffer',
    and(gone,not(dead),released,queued,kept),'sat','boundary');
  return t;
}

export function splitJoin(source){
  const m=method(source.tree(textureFile),'loadWhole');
  const t=new Theory('texture-rejoin','Byte ranges for recombining split texture heads and tails');
  const exists=t.bool('hasHead'),reject=t.bool('tailRejected'),head=t.int('headBytes'),tail=t.int('tailBytes');
  t.assume(between(head,0,max),between(tail,0,max),op('<=',plus(head,tail),max));
  const size=v(m,'whole').arguments[0];
  const [copyA,copyB]=all(m,n=>ts.isCallExpression(n)&&n.expression.getText()==='whole.set');
  const start=copyB.arguments[1],vars={'head.byteLength':num(head),'tail.byteLength':num(tail)};
  const g=guarded(t,source,m,'loadWhole',{head:flag(exists)},'tail alloc first second unset parse','287e18f7b1f91fcf88477235aa64dbf2038cb05fd336b0ec8422b45568ca1859',
    'The response can reject and cancellation can clear the head. Allocation succeeds within the representable byte length. The final promise is delegated to parse.',
    {holes:[size,start],configure(f){f.thrown=()=>{};},step(k,f,n,pc){if(k==='tail')return f.mayThrow(n,pc,reject,'tail rejection');}});
  assert.equal(copyA.arguments.length,1);
  const length=lower(size,vars).code,offset=lower(start,vars).code;
  const ok=and(exists,not(reject));
  t.prove('Only a successful tail read with a retained head copies and clears the prefix then hands off to decode',
    and(eq(g.result.fail,not(ok)),occurred(g,'alloc first second unset parse',ok)));
  t.prove('The two ranges meet exactly and fill the allocated buffer, including zero-length inputs',
    and(eq(offset,head),eq(plus(offset,tail),length),between(offset,0,length)));
  const i=t.int('outputByte');
  t.prove('Every output position maps uniquely to its original head or tail byte',
    implies(between(i,0,op('-',length,1)),and(
      eq(lt(i,head),not(between(op('-',i,offset),0,op('-',tail,1)))),
      eq(ite(lt(i,head),i,plus(head,op('-',i,offset))),i))));
  return t;
}
export async function textureRequests(source){
  const old=splitClaims(source);
  old.facts=await requestReplay(source);
  return [predictClaims(source),requestClaims(source),samplerClaims(source),old,splitJoin(source)];
}
