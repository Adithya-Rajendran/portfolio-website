// Material retirement, group ownership, stable minimum selection and disposal contracts.
import assert from 'node:assert/strict';
import { ts, fn, method, local, one } from '../lib/source.mjs';
import { Theory, and, or, eq, op, ite, implies, not, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { iteration } from '../lib/iteration.mjs';
import { programReplay } from '../lib/program-replay.mjs';

export const programFile='src/engine/programs.ts';
const add=(a,b)=>op('+',a,b),sub=(a,b)=>op('-',a,b),lt=(a,b)=>op('<',a,b),le=(a,b)=>op('<=',a,b);
const value=(tree,k)=>local(tree,k).initializer;
const single=(node,test)=>one(node,test,'one expression');
const notes='Normal built-in Map, Set, traversal and reflection, writable plain fields, normal disposal and no reentry. Loops consider an arbitrary selected iteration after a normal prefix. Clock increments remain exact.';
const iterationOf=map=>(k,f,n,pc)=>Object.hasOwn(map,k)?iteration(f,n,pc,map[k],k+' item'):undefined;
const validObject=(t,name)=>{
  const tag=t.int(name+'Tag');
  t.assume(between(tag,0,2));
  return {object:eq(tag,1),env:{['typeof '+name]:num(ite(eq(tag,2),2,1)),[name]:num(tag)}};
};

export function materialClaims(source){
  const t=new Theory('program-fields','Program keys and removal of references to retired rendering resources');
  const tree=source.tree(programFile),state=value(tree,'stateOf'),keys=value(tree,'keysOf'),strip=fn(tree,'strip');
  const stateCheck=single(state,ts.isConditionalExpression).condition,property=validObject(t,'state');
  const env={"'object'":num(1),null:num(0),...property.env};
  const has=predicate(stateCheck,env);
  const a=guarded(t,source,state,'stateOf',env,'lookup result','e497c62399f152698986d5151e4a90832a4c4bd9f43b76d608866ecb4ff17cac',notes,{holes:[stateCheck]});
  t.prove('Only an object state escapes the renderer lookup, with a fresh empty object for all other values',
    and(occurred(a,'lookup result'),eq(has,property.object)));
  const map=t.bool('map'),string=t.bool('stringKey');
  const filter=single(keys.body,ts.isArrowFunction),condition=single(keys,ts.isConditionalExpression).condition;
  const valid=predicate(filter.body,{'typeof k':num(ite(string,1,0)),"'string'":num(1)});
  const active=predicate(condition,{'programs instanceof Map':flag(map)});
  const b=guarded(t,source,keys,'keysOf',{},'programs result','f80e0b8d580b9bf60a6b2cd98f55d123d2ddeb342d07c807b100f122cd0ccc42',notes,{holes:[filter.body,condition]});
  t.prove('Only string keys of an actual program map enter the cache key list',
    and(occurred(b,'programs result'),eq(and(active,valid),and(map,string))));
  source.account(t,filter,'string program key','body',{notes:'Every typeof result split by equality with string. A Map enumerates each key once.'});
  for(const [name,expected] of Object.entries({
    HOOKS:['onBeforeCompile','customProgramCacheKey','onBeforeRender','onBuild'],STATE:['environment','envMap','fog'],
    PMREM:['_blurMaterial','_ggxMaterial','_cubemapMaterial','_equirectMaterial'],
  }))assert.deepEqual(value(tree,name).elements.map(x=>x.text),expected);
  const flags='field texture own separate cached entry image member'.split(' ').map(k=>t.bool(k));
  const [field,texture,own,separate,cached,entry,image,member]=flags;
  const uniforms=validObject(t,'uniforms'),u=validObject(t,'u');
  const f=guarded(t,source,strip,'strip',{
    ...env,...uniforms.env,...u.env,'Reflect.get(material, key) instanceof THREE.Texture':flag(texture),
    'Object.hasOwn(material, key)':flag(own),"'uniforms' in material":flag(separate),"'uniforms' in state":flag(cached),
    "Reflect.get(u, 'value') instanceof THREE.Texture":flag(image),'key in state':flag(member),
  },'fields clearField user hooks remove state none reset alias uniformKeys replace stateKeys forget',
        '2da86cf90f40d819055859b7c16ac23ab6a9da2e7f2e0be55e28d74d063343a2',notes,{
    step(k,f,n,pc){
      if(k==='stateKeys'||k==='hooks')return f.walk(n.statement,pc);
      return iterationOf({fields:field,uniformKeys:entry})(k,f,n,pc);
    },
  });
  t.prove('Every directly enumerable texture is cleared, owned hooks are removed and only present state fields are nulled',
    and(eq(f.did('clearField'),and(field,texture)),eq(f.did('remove'),own),eq(f.did('forget'),member),occurred(f,'user state')));
  t.prove('A shader gets one empty uniform object shared with any corresponding private slot',
    and(occurred(f,'none reset',separate),eq(f.did('alias'),and(separate,cached)),f.once('none')));
  t.prove('Private uniform replacement is confined to object entries holding textures when public uniforms are absent',
    and(eq(f.did('uniformKeys'),and(not(separate),uniforms.object)),
      eq(f.did('replace'),and(not(separate),uniforms.object,entry,u.object,image))));
  return t;
}

export function libraryClaims(source){
  const t=new Theory('program-library','Per-renderer cache identity, zero state and shutdown');
  const tree=source.tree(programFile),cls=single(tree,ts.isClassDeclaration),ctor=single(cls,ts.isConstructorDeclaration);
  assert.equal(value(tree,'PROGRAM_CAP').getText(),'192');
  assert.equal(value(tree,'libraries').getText(),'new WeakMap<object, ProgramLibrary>()');
  const fields=cls.members.filter(ts.isPropertyDeclaration);
  source.review('Initial map, set and access clock',fields,'783b1ed5ebe8c8c71a2a9ae59899082114bd7641ad92ed4df4bb99c6c75a11ca');
  const start=guarded(t,source,ctor,'ProgramLibrary',{},'','2e9e60c62cada0634f190787d782f759b9404647ed60c1f1e4b1d4bc5a997ebd',notes);
  const size=method(tree,'size'),holds=method(tree,'holds');
  const count=t.int('keyCount'),groups=t.int('groups'),tracked=t.bool('held'),has=t.bool('registered');
  t.assume(between(groups,0,count),eq(eq(groups,0),eq(count,0)),implies(tracked,lt(0,groups)));
  const readSize=single(size,ts.isReturnStatement).expression,member=single(holds,ts.isReturnStatement).expression;
  const s=guarded(t,source,size,'size',{},'read','0ee6cec98de3fdc0cfc844266dd2be0342f24d5760702c8251edd4a2ceca0121',notes,{holes:[readSize]});
  const h=guarded(t,source,holds,'holds',{},'check','7ac45c59e72925c64099d857e833ed9e09a25887e246c211c1df5bff5af453a2',notes,{holes:[member]});
  const n=lower(readSize,{'this.byKey.size':num(count)}).code;
  const held=predicate(member,{'this.held.has(material)':flag(tracked)});
  t.prove('The empty constructor returns normally. An empty group set gives zero keys and no held material',
    and(start.result.done,s.result.ret,h.result.ret,implies(eq(groups,0),and(eq(n,0),not(held)))));
  t.prove('The size reports key cardinality. Each held material has at least one key and membership matches the held set',
    and(eq(n,count),eq(held,tracked),le(groups,n),implies(held,lt(0,n))));
  const lib=guarded(t,source,fn(tree,'programsOf'),'programsOf',{library:flag(has)},
    'lookup allocate set return','1b908159382ca10197271ab3f3cb2779565866c69a8b45ac4d665e8171ac8adc',notes);
  const renderer=t.int('renderer'),other=t.int('otherRenderer'),existing=t.int('oldId'),fresh=t.int('allocatedId');
  const old=t.int('otherOldId');
  t.assume(lt(0,fresh),lt(existing,fresh),lt(old,fresh),le(0,existing),le(0,old),eq(has,lt(0,existing)),
    implies(eq(renderer,other),eq(existing,old)));
  const result=ite(lib.did('allocate'),fresh,existing);
  const after=ite(and(lib.did('set'),eq(renderer,other)),result,old);
  t.prove('The first lookup installs its result, subsequent lookups reuse it, and another renderer keeps its mapping',
    and(occurred(lib,'lookup return'),occurred(lib,'allocate set',not(has)),lt(0,result),
      implies(has,eq(result,existing)),eq(after,ite(eq(renderer,other),result,old))));
  const material=t.bool('isMaterial');
  const pm=guarded(t,source,method(tree,'retirePmrem'),'retirePmrem',{'material instanceof THREE.Material':flag(material)},
    'scan read retire clear dispose','7f86d60dd342314f4b56e98d1e725b75c770a47043aac68c19cb4515ae807217',notes+' One arbitrary slot among the four generator fields.',{
      step(k,f,n,pc){if(k==='scan')return f.walk(n.statement,pc);},
    });
  t.prove('Each generator material is retired before its field is cleared. Other slot values are untouched',
    and(occurred(pm,'scan read dispose'),occurred(pm,'retire clear',material),pm.once('dispose')));
  const cursor=t.int('disposedPrefix');
  t.assume(between(cursor,0,groups));
  const d=guarded(t,source,method(tree,'dispose'),'dispose',{},
    'group release clearHeld clearMap','adaf2513ccbb662804e416674f0c6d9bfc48a9b45caff95bccfa4ce720b546a7',notes,{step:iterationOf({group:lt(cursor,groups)})});
  const left=sub(groups,cursor);
  t.prove('Shutdown disposes each set member in iteration order and clears both collections, including on repeated shutdown',
    and(occurred(d,'group clearHeld clearMap'),eq(d.did('release'),lt(0,left)),
      implies(d.did('release'),and(lt(sub(left,1),left),le(add(cursor,1),groups))),
      implies(eq(groups,0),not(d.did('release')))));
  return t;
}

export function retirementClaims(source){
  const t=new Theory('program-retire','Fresh-key ownership and adoption of live shader materials');
  const tree=source.tree(programFile),retire=method(tree,'retire'),adopt=method(tree,'adopt');
  const filter=single(retire,ts.isArrowFunction);
  const size=t.int('size'),cap=t.int('cap'),overlap=t.int('overlap'),fresh=t.int('freshCount');
  const j=t.int('keyCursor'),k=t.int('newCursor'),incoming=add(overlap,fresh);
  t.assume(between(size,0,cap),between(overlap,0,size),le(0,fresh),between(j,0,incoming),between(k,0,fresh));
  const held=t.bool('held'),prior=t.bool('priorOwner'),inList=t.bool('requestedKey'),owner=t.int('owner'),newId=t.int('newId');
  t.assume(lt(0,newId),between(owner,0,sub(newId,1)),eq(prior,lt(0,owner)),
    implies(or(held,prior),lt(0,size)),implies(and(inList,prior),lt(0,overlap)),
    implies(and(inList,not(prior)),lt(0,fresh)));
  const freshKey=predicate(filter.body,{'this.byKey.has(k)':flag(prior)});
  t.prove('A program is fresh precisely when its key has no prior owner',eq(freshKey,not(prior)));
  source.account(t,filter,'fresh program key','body',{notes:'Tested for one arbitrary key before any insertion. Earlier entries within this call cannot bias the result.'});
  const exists=t.bool('existingProgramAtCursor');
  t.assume(implies(and(lt(j,incoming),exists),lt(0,overlap)),implies(and(lt(j,incoming),not(exists)),lt(0,fresh)));
  const f=guarded(t,source,retire,'retire',{
    'this.held.has(material)':flag(held),kept:flag(exists),'fresh.length':num(fresh),
  },'keys tick touch read update dispose strip create insert write hold trim','765f2a9fad7f0ac14817d26ba2b63f5565532d25ca6db535be8a57a294a87c1e',notes+' The prior byKey map partitions keys into nonempty groups. The key list has no duplicates.',{
    holes:[filter.body],step:iterationOf({touch:lt(j,incoming),insert:lt(k,fresh)}),
  });
  const work=not(held),keep=and(work,lt(0,fresh)),duplicate=and(work,eq(fresh,0));
  t.prove('Repeated retirement of a held material is inert. An unheld material advances time once and visits every key',
    and(occurred(f,'keys tick touch',work),f.once('tick'),eq(f.did('read'),and(work,lt(j,incoming))),
      eq(f.did('update'),and(work,lt(j,incoming),exists))));
  t.prove('Exactly unheld materials with no fresh keys are disposed immediately, without stripping or insertion',
    and(eq(f.did('dispose'),duplicate),f.once('dispose'),occurred(f,'strip create insert hold trim',keep)));
  t.prove('Every fresh key gets one map entry before trim. Each new group is nonempty and each cursor advances within its list',
    and(eq(f.did('write'),and(keep,lt(k,fresh))),
      implies(f.did('write'),and(le(add(k,1),fresh),lt(sub(fresh,add(k,1)),sub(fresh,k)))),
      implies(f.did('hold'),lt(0,fresh))));
  const inserted=and(f.did('hold'),inList,freshKey),record=ite(inserted,newId,owner);
  const afterSize=ite(f.did('hold'),add(size,fresh),size);
  t.prove('No pre-existing key changes owner. Every unowned requested key is acquired on a first retirement',
    and(implies(prior,eq(record,owner)),eq(eq(record,newId),and(work,inList,not(prior))),
      eq(lt(0,record),or(prior,and(inList,work))),implies(not(inList),eq(record,owner))));
  t.prove('Only a group with a fresh key can exceed the cap and the overshoot is bounded by the fresh key count',
    and(implies(lt(cap,afterSize),and(f.did('trim'),between(sub(afterSize,cap),1,fresh))),
      implies(not(f.did('trim')),le(afterSize,cap))));
  const visitor=single(adopt,ts.isArrowFunction);
  const isMaterial=t.bool('material'),seen=t.bool('seen'),strict=t.bool('strict'),retired=t.bool('retired');
  const item=t.bool('hasItem'),key=t.bool('keyPresent'),match=t.bool('keyCached');
  const a=guarded(t,source,visitor,'adopt material',{
    'm instanceof THREE.Material':flag(isMaterial),'seen.has(m)':flag(seen),strict:flag(strict),
    'this.held.has(m)':flag(retired),kept:flag(match),
  },'read list remember keys lookup refresh',
        '98e2ef94017bc6961bda1230210acc109323fa5280355377ca4f4b567410b934',notes+' The first failing element stops traversal. Duplicate items in the same scene are ignored.',{
    configure(f){f.thrown=()=>{};},step:iterationOf({list:item,keys:key}),
  });
  const outer=guarded(t,source,adopt,'adopt',{},'tick traverse','a23d2902c43f2b6825f12bfd928796d11c10377dc23ca91277a8b55548f91867',notes,{
    holes:[visitor],step(k,f,n,pc){if(k==='traverse')return f.mayThrow(n,pc,a.result.fail,'strict visitor');},
  });
  const valid=and(item,isMaterial,not(seen)),conflict=and(valid,strict,retired);
  t.prove('The scene visitor processes an unseen material once. Strict mode rejects a retired one before refreshing it',
    and(occurred(outer,'tick traverse'),eq(a.did('remember'),valid),eq(outer.result.fail,conflict),
      eq(a.did('keys'),and(valid,not(conflict)))));
  t.prove('Each matching key encountered in an accepted live material refreshes the owning group at the adoption tick',
    eq(a.did('refresh'),and(valid,not(conflict),key,match)));
  return t;
}

export function evictionClaims(source){
  const t=new Theory('program-evict','Stable least-recently-used group eviction and cap restoration');
  const tree=source.tree(programFile),trim=method(tree,'trim'),drop=method(tree,'drop');
  const size=t.int('size'),cap=t.int('cap'),count=t.int('groupSize'),prefix=t.int('inspected'),total=t.int('enumerated');
  const age=t.int('candidateTime'),best=t.int('lowestTime'),any=t.int('earlierTime');
  t.assume(le(0,cap),le(0,size),between(total,0,size),between(prefix,0,total),le(0,age),le(0,best),le(best,any),
    le(0,count),le(count,size),implies(lt(0,total),lt(0,count)));
  const loop=single(trim,ts.isWhileStatement),present=lt(0,prefix),next=lt(prefix,total),over=lt(cap,size);
  const env={'this.byKey.size':num(size),'this.cap':num(cap),old:flag(present),'kept.used':num(age),'old.used':num(best)};
  const enabled=predicate(loop.expression,env);
  const f=guarded(t,source,trim,'trim',env,
    'trimLoop clear scan select remove','d323ebab35d31bf4d7b3b0632c4b7758811693534f65efd19469821f0a7a44fd',notes+' A single back edge. The iterator may supply a shorter sequence in the defensive branch proof. Standard Map iteration supplies exactly size entries. The chosen group owns count keys.',{
      holes:[loop.expression],step(k,f,n,pc){
        if(k==='trimLoop')return iteration(f,n,pc,enabled,'trim pass');
        if(k==='scan')return iteration(f,n,pc,next,'next map entry');
        if(k==='select')f.set('old',flag(true),pc);
      },
    });
  const select=f.did('select'),take=f.did('remove'),lowest=ite(select,age,best);
  t.prove('A trim pass starts exactly when key count exceeds capacity. A reported empty iterator exits defensively',
    and(occurred(f,'clear scan',over),eq(take,and(over,lt(0,total))),eq(f.result.ret,and(over,eq(total,0)))));
  t.prove('The first candidate wins. A strictly earlier use replaces the winner and ties keep the first group',
    eq(select,and(over,next,or(not(present),lt(age,best)))));
  t.prove('The scan preserves the minimum of every inspected prefix, including duplicate entries in a single group',
    implies(and(over,next),and(le(lowest,age),implies(present,and(le(lowest,best),le(lowest,any))),
      or(eq(lowest,age),and(present,eq(lowest,best))))));
  const after=ite(take,sub(size,count),size);
  t.prove('A normal over-cap pass always removes a nonempty group. The nonnegative key count strictly decreases',
    implies(and(over,eq(total,size)),and(take,le(1,count),between(after,0,sub(size,1)),lt(after,size))));
  t.prove('On a normal exit the cap holds. From any size at most that many further removals are necessary',
    implies(eq(total,size),and(eq(not(take),le(size,cap)),implies(take,le(add(1,after),size)))));
  const slot=t.int('keyPosition'),id=t.int('groupId'),old=t.int('owner');
  t.assume(between(slot,0,count),lt(0,id),le(0,old));
  const d=guarded(t,source,drop,'drop',{'this.byKey.get(k)':num(old),kept:num(id)},
    'keys erase release dispose','f9e087e32b6dce9e7e86793c06a09c629603121a9527e5c455da100dc177c9c7',notes+' The identity guard is also tested on an obsolete mapping.',
    {step:iterationOf({keys:lt(slot,count)})});
  const erased=d.did('erase'),owner=ite(erased,0,old);
  t.prove('A dropped group erases only keys still mapped to itself, then unholds and disposes exactly once',
    and(eq(erased,and(lt(slot,count),eq(old,id))),occurred(d,'release dispose'),d.once('release'),d.once('dispose')));
  t.prove('Every listed owned key disappears and any surviving key keeps its old owner',
    and(implies(and(lt(slot,count),eq(old,id)),eq(owner,0)),
      implies(not(eq(old,id)),eq(owner,old)),implies(lt(0,owner),eq(owner,old))));
  const groupKey=lt(slot,count),remaining=sub(count,slot),live=sub(size,slot);
  t.prove('Removing distinct keys of a partitioned group preserves the live cardinality and yields the exact group decrement',
    and(implies(groupKey,and(lt(0,remaining),lt(0,live),eq(sub(live,1),sub(size,add(slot,1))))),
      implies(eq(slot,count),eq(live,sub(size,count)))));
  return t;
}

export function programs(source){
  const eviction=evictionClaims(source);
  eviction.facts=programReplay(source,programFile);
  return [materialClaims(source),libraryClaims(source),retirementClaims(source),eviction];
}
