// Source guards for delayed callbacks, the reader and the initial model request.
import { all, call, fn, local, parentIf, ts } from '../lib/source.mjs';
import { flag, num, predicate } from '../lib/translate.mjs';
import { Theory, op, and, or, eq, ne, not, ite, implies } from '../lib/logic.mjs';
import { stationFile } from './handoff.mjs';

export const transitFile = 'src/flight/transit.ts';
export const articleFile = 'src/flight/reading.ts';
export const modelFile = 'src/engine/room/model.ts';
const checks = f => f.body.statements.filter(ts.isIfStatement).map(s => s.expression);

function arrivals(source) {
  const tree = source.tree(transitFile), transit = fn(tree,'transit'), land = fn(tree,'land');
  const read = fn(fn(source.tree(stationFile),'createStation'),'readAt');
  const article = fn(source.tree(articleFile),'startArticle');
  const guide = parentIf(call(transit,'guide')), [mismatch] = checks(land);
  const focus = checks(read).at(-1), [initial,late] = checks(article);
  source.review('Arrival and reading effects',[transit,land,read,article],
    '0fe101b84ea2871fe477e6b111c0249a7ec0c5c810a909fdb694c5ccc6d19be1',[guide,mismatch,focus,initial,late]);
  const t = new Theory('callbacks','Guide installation, landing and reader focus');
  const trip = t.int('tripId'), current = t.int('currentTrip'), room = t.int('currentTripRoom');
  const dest = t.int('destination'), station = t.bool('stationMode');
  t.assume(op('>',trip,0),op('>=',current,0),op('>',room,0),op('>',dest,0));
  const attach = t.bool('installGuide',predicate(guide,{
    trip:num(trip), current:num(current), "html.classList.contains('station')":flag(station),
  }));
  const consume = t.bool('consumeTrip',not(predicate(mismatch,{
    'trip?.room':num(ite(eq(current,0),0,room)),room:num(dest),
  })));
  t.prove('A replaced or cleared trip cannot attach a guide',implies(ne(trip,current),not(attach)));
  t.prove('The guide requires station mode',implies(attach,station));
  t.prove('A current guide in station mode passes the callback guard',implies(and(station,eq(trip,current)),attach));
  t.prove('Landing consumes exactly a current trip in the requested room',
    eq(consume,and(ne(current,0),eq(room,dest))));
  t.cover('A fresh trip can own the same destination while the older callback is blocked',
    and(ne(trip,current),consume,not(attach),station));

  const here = t.int('roomBeforeRead'), now = t.int('roomAfterRead');
  const url = t.int('requestedURL'), waiting = t.int('pendingURL'), pick = t.bool('pickAvailable');
  t.assume(op('>',here,0),op('>=',now,0),op('>',url,0),op('>=',waiting,0));
  const apply = t.bool('applyPick',predicate(focus,{
    pick:flag(pick),room:num(now),here:num(here),pendingRead:num(waiting),'pendingRead.url':num(waiting),url:num(url),
  }));
  t.prove('Only the same room object can receive a completed pick',implies(apply,and(pick,eq(here,now))));
  t.prove('A different pending URL vetoes the pick',implies(and(ne(waiting,0),ne(waiting,url)),not(apply)));
  t.prove('An available pick in the same room passes with a matching or absent pending URL',
    implies(and(pick,eq(here,now),or(eq(waiting,0),eq(waiting,url))),apply));
  t.cover('No pending URL also allows a completed pick',and(apply,eq(waiting,0)));
  const before = t.bool('attachedBeforeFetch'), after = t.bool('attachedAfterFetch');
  const open = t.bool('readerAlreadyOpen'), taken = t.bool('articleInReader');
  const fetch = t.bool('fetchArticle',not(predicate(initial,{
    'status.isConnected':flag(before),"document.querySelector('#reader.open')":flag(open),
  })));
  const append = t.bool('mountArticle',and(fetch,not(predicate(late,{
    'status.isConnected':flag(after),"article.closest('#reader')":flag(taken),
  }))));
  t.prove('The early article requires a connected status and a closed reader to start',eq(fetch,and(before,not(open))));
  t.prove('A removed status or an article now in the reader blocks mounting',eq(append,and(fetch,after,not(taken))));
  t.cover('An article can load and be adopted by the reader first',and(fetch,after,taken,not(append)));
  t.cover('A fresh article can reach the page',append);
  return t;
}

function assets(source) {
  const tree = source.tree(modelFile);
  const prime = fn(tree,'primeRoom'), files = fn(tree,'roomFiles'), load = fn(tree,'loadModel');
  const [used,stale,gzip] = all(prime,ts.isIfStatement).map(s=>s.expression);
  const [other,linked,wrong] = checks(files);
  const aborted = all(files,ts.isIfStatement)[2].expression;
  const scene = all(local(files,'info'),ts.isConditionalExpression)[0].condition;
  const [compressed,matched] = all(local(files,'bytes'),ts.isConditionalExpression).map(n => n.condition);
  const [decode] = checks(load);
  source.review('Speculative model request effects',[prime,files,load],
    '687fb366d409734cfb14dfb29595ecec48729acad8e83b1151a65c1615c3a74c',[used,stale,gzip,other,linked,wrong,aborted,scene,compressed,matched,decode]);
  const t = new Theory('models','Speculative scene requests and compressed model reuse');
  const first = t.int('firstSlot'), request = t.int('primeToken'), file = t.int('compressedURL');
  t.assume(op('>=',first,0),op('>=',request,2),op('>=',file,0));
  const available = t.bool('canPrime',not(predicate(used,{first:num(first),undefined:num(0)})));
  const start = t.bool('packFirst',and(not(predicate(stale,{first:num(first),request:num(request)})),predicate(gzip,{gzip:num(file)})));
  t.prove('Only an untouched first slot can be primed',eq(available,eq(first,0)));
  t.prove('A consumed or displaced first request cannot initiate a packed download',
    eq(start,and(eq(first,request),ne(file,0))));
  t.cover('A live first request can start a compressed download',start);

  const has = t.bool('hasRequest'), base = t.int('requestedBase'), old = t.int('primedBase');
  const packed = t.int('primedURL'), signal = t.bool('signalPresent'), cancel = t.bool('signalAborted');
  t.assume(op('>',base,0),op('>',old,0),op('>=',packed,0),implies(ne(packed,0),has),implies(cancel,signal));
  const same = and(has,eq(old,base)), cached = ne(packed,0);
  const env = {
    request:flag(has),'request.base':num(old),'request?.base':num(ite(has,old,0)),base:num(base),
    signal:flag(signal),'signal.aborted':flag(cancel),'request?.packed':flag(cached),
    'request.packed.url':num(packed),'request?.packed?.url':num(packed),gzip:num(file),
  };
  const drop = t.bool('abortOtherBase',predicate(other,env));
  const link = t.bool('linkAbort',predicate(linked,env));
  const immediate = t.bool('abortAlreadyCancelled',and(link,predicate(aborted,env)));
  const use = t.bool('useScenePromise',predicate(scene,env));
  const abortBytes = t.bool('abortOtherURL',predicate(wrong,env));
  const zipped = t.bool('requestCompressedBytes',predicate(compressed,env));
  const reuse = t.bool('reuseCompressedBytes',and(zipped,predicate(matched,env)));
  t.prove('Only a matching room base can supply the scene promise',eq(use,same));
  t.prove('An existing request for another base is aborted',eq(drop,and(has,ne(old,base))));
  t.prove('The caller signal is linked only to its own speculative request',eq(link,and(same,signal)));
  t.prove('A pre-cancelled matching request is aborted immediately',eq(immediate,and(same,cancel)));
  t.prove('A packed URL mismatch requests cancellation even when compression is disabled',
    eq(abortBytes,and(cached,ne(packed,file))));
  t.prove('No compressed bytes are requested without a compressed URL',eq(zipped,ne(file,0)));
  t.prove('Packed bytes are reused exactly on a nonempty full URL match',eq(reuse,and(cached,eq(file,packed))));
  t.prove('A rejected packed URL is never reused',implies(abortBytes,not(reuse)));
  const bytes = t.bool('haveBytes'), parse = t.bool('parseBytes',predicate(decode,{bytes:flag(bytes)}));
  t.prove('A missing decoded buffer falls back to loading the model URL',eq(parse,bytes));
  t.cover('A matching base and URL permit both reuses',and(use,reuse));
  t.cover('A matching scene can carry a different compressed URL',and(use,abortBytes,zipped));
  t.cover('A different room can trigger both cancellation guards',and(drop,abortBytes));
  return t;
}

export function ownership(source) {
  return [arrivals(source),assets(source)];
}
