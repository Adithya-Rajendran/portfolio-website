// Identity preservation from fresh allocation, through the reader adapters, into the station's pick arrays.
import assert from 'node:assert/strict';
import { ts, fn, all, local, method, one, call } from '../lib/source.mjs';
import { programFiles } from '../lib/coverage.mjs';
import { guarded, occurred } from '../lib/guarded.mjs';
import { effectValue } from '../lib/control.mjs';
import { Theory, and, eq, ne, not, op, ite, implies, between } from '../lib/logic.mjs';
import { flag, num, lower, predicate } from '../lib/translate.mjs';
import { factoryReplay } from '../lib/pick-room-replay.mjs';
import { pickFile } from './sceneData.mjs';

const plus=(a,b)=>op('+',a,b),lt=(a,b)=>op('<',a,b);
const constructors=['terminalPick','screenPick','holoPick','exhibitPick','telescopePick','contactPick','readingPick','doorPick'];
const contract='Normal evaluation of plain objects, standard push, Map.set and Object.assign. Each evaluated object literal is a new reference. No concurrent or hidden mutation through an alias. Geometry and callbacks have separate obligations.';

function adapters(source,tree,t,fresh,prior,reader){
  const named=method(tree,'named'),offers=method(tree,'offers');
  const objects={pick:num(fresh),'this.terminal':num(prior),'this.reading':num(prior),null:num(0)};
  const assign=node=>{
    const [target,props]=call(node,'Object.assign').arguments;
    assert(ts.isObjectLiteralExpression(props));
    assert.equal(call(node,'Object.assign').arguments.length,2);
    const identity=lower(target,objects).code;
    return {props,target,identity};
  };
  const naming=assign(named);
  source.review('Naming only patches the label and verb',[named],'5396879074c2721a1a384a27ffbfb6510ca46e749d4ba51e48cec3395d2b6802',[naming.target]);
  source.account(t,named,'RoomPicks.named','body',{notes:'Normal completion of String conversion. The arguments of Object.assign identify its return value and the two changed fields.'});
  t.prove('Naming updates the supplied object in place and returns its identity',eq(naming.identity,fresh));
  const wrapped=assign(offers),[plain,decorated]=all(offers.body,n=>ts.isReturnStatement(n));
  assert.equal(decorated.expression,call(offers,'Object.assign'));
  const key=call(offers,'this.sources.set').arguments[0];
  const f=guarded(t,source,offers,'RoomPicks.offers',{reader:flag(reader)},'inputs plain capture register decorate',
    '420e73c75b2723e8ad22fc8c3d7244110cbe7b1f63a8107bf00ef1540af4fe10',contract,{holes:[plain.expression,wrapped.target,key,effectValue(wrapped.props,'onFocus')]});
  const ret=ite(f.did('plain'),lower(plain.expression,objects).code,wrapped.identity);
  const stored=lower(key,objects).code;
  t.prove('The reader adapter always returns the same pick, including when no reader is installed',
    and(eq(ret,fresh),occurred(f,'inputs'),occurred(f,'plain',not(reader)),occurred(f,'capture register decorate',reader)));
  t.prove('Every decorated pick has its source registered on exactly the returned identity',
    and(implies(reader,eq(ret,stored)),eq(f.did('register'),f.did('decorate')),f.once('register')));
  const enter=effectValue(wrapped.props,'enter'),focus=effectValue(wrapped.props,'onFocus');
  const offered=t.int('availableReading'),available=t.bool('hasReaderOffer');
  t.assume(between(offered,0,prior));
  const enterPick=lower(enter.body,{'reader.available()':flag(available),'this.reading':num(offered),null:num(0)}).code;
  t.prove('Entering an unavailable offer is empty. Otherwise the current reading pick is returned',
    eq(enterPick,ite(available,offered,0)));
  source.account(t,enter,'offer.enter','body',{notes:'A reading pick may be missing. The reader availability check is a callback input.'});
  const on=t.bool('onFocus'),reads=t.bool('nextReads'),delegate=t.bool('ownFocusCallback');
  const g=guarded(t,source,focus,'offer.onFocus',{on:flag(on),'next?.reads':flag(reads)},'own attach clear',
    '7df8cc594255cfcb718f541ebb18f468a5df3e17762a7ab29b031236e0855af4','An optional original focus callback runs first and returns normally. The new destination is observed after it returns.');
  const was=t.int('oldOffer'),current=ite(g.did('attach'),fresh,ite(g.did('clear'),0,was));
  t.assume(between(was,0,prior));
  t.prove('The original callback precedes the offer. Focusing sets it, leaving for the reader preserves it and leaving elsewhere clears it',
    and(eq(and(delegate,g.did('own')),delegate),occurred(g,'attach',on),occurred(g,'clear',and(not(on),not(reads))),
      eq(current,ite(on,fresh,ite(reads,was,0)))));
  return ret;
}

function pushSites(source){
  const sites=[];
  for(const [path,,tree] of programFiles(source)){
    for(const n of all(tree,node=>(ts.isPropertyAccessExpression(node)&&node.name.text==='picks')||
        (ts.isElementAccessExpression(node)&&node.argumentExpression?.text==='picks'))){
      const p=n.parent;
      const accessor=(ts.isPropertyAccessExpression(p)||ts.isElementAccessExpression(p))&&p.expression===n;
      const base=accessor?p:n,outer=base.parent;
      if(ts.isBinaryExpression(outer)&&outer.left===base)assert(!ts.isAssignmentOperator(outer.operatorToken.kind),'Unexpected direct pick write');
      assert(!ts.isDeleteExpression(outer)&&!ts.isPostfixUnaryExpression(outer)&&
        !(ts.isPrefixUnaryExpression(outer)&&[ts.SyntaxKind.PlusPlusToken,ts.SyntaxKind.MinusMinusToken].includes(outer.operator)),
        'Unexpected direct pick modification');
      if(accessor&&ts.isCallExpression(outer)&&outer.expression===base){
        const m=base.name?.text??base.argumentExpression?.text;
        assert(['get','filter','find','push','some','map','length','findIndex','subscribe','forEach'].includes(m),path+' '+base.getText());
        if(m==='push'){
          assert.equal(path,pickFile);
          assert.equal(outer.expression.getText(),'rp.picks.push');
          sites.push(ts.findAncestor(outer,ts.isFunctionLike).name.text);
        }
      }
    }
  }
  assert.deepEqual(sites,constructors);
  return sites;
}

export function allocationClaims(source) {
  const tree=source.tree(pickFile);
  const t=new Theory('pick-allocation','All eight pick factories preserve object identity and extend the live list without duplicates');
  const serial=t.int('historicalPicks'),prior=t.int('oldIdentity'),count=t.int('priorLength');
  const fresh=t.int('freshObject',plus(serial,1)),reader=t.bool('readerInstalled'),url=t.bool('sourceAvailable');
  t.assume(between(prior,0,serial),between(count,0,serial),lt(count,4294967295));
  const wrapped=adapters(source,tree,t,fresh,prior,reader);
  const cls=one(tree,n=>ts.isClassDeclaration(n)&&n.name.text==='RoomPicks','RoomPicks');
  const init=one(cls,ts.isConstructorDeclaration,'constructor');
  source.review('RoomPicks fields and empty constructor',[...cls.members.filter(ts.isPropertyDeclaration),init],'a3a76d99c55e1861d6e5ef9cc5d9075a8b75ff4b19877f0ae4761d799b7b2ed1');
  const empty=cls.members.find(n=>n.name?.text==='picks').initializer;
  assert(ts.isArrayLiteralExpression(empty));
  const load=fn(source.tree('src/engine/room/index.ts'),'loadRoom');
  const allocate=local(load,'rp'),publish=one(load,n=>ts.isPropertyAssignment(n)&&n.name.getText()==='picks','published list');
  assert(ts.isNewExpression(allocate.initializer)&&allocate.initializer.expression.getText()==='RoomPicks');
  assert(ts.isReturnStatement(publish.parent.parent));
  source.review('The loader builds and publishes the same per-room pick array',[allocate,publish],'238aa790ced39069883c6a9a07372571e0d639e460586820369db6699e1a6662');
  source.account(t,init,'RoomPicks','body',{notes:'The picks field uses a fresh array literal per successful construction. The constructor has no explicit body effects.'});
  const i=t.int('prefixIndex'),j=t.int('secondIndex');
  t.assume(between(i,0,count),between(j,0,count));
  t.prove('Every new room starts with no live elements regardless of how many existed in prior rooms',
    and(eq(empty.elements.length,0),not(lt(i,empty.elements.length)),lt(prior,fresh)));
  const drone=t.bool('drone'),terminal=t.bool('terminal'),deliver=t.bool('delivery'),match=t.bool('screenMatch');
  const scope=t.bool('telescope'),tool=t.int('inspectionKind');
  t.assume(between(tool,0,2));
  const descriptors=[
    ['inputs reject push accepted','e2478e37351972cf80dbeaea67bf2cd41a383140ecc520e58bb558f13183d37d',and(drone,terminal,deliver,match)],
    ['inputs source pick name push','bd37e00d8c5937e028be5155e8ef72055d4366149c482c96361a4c9d9c4f508c','true'],
    ['inputs place source pick push','93b8a8353c4addfd843a767330fead6f16bcffe22e77ac399f2c155aa6b669d3','true'],
    ['inputs bodies boxes corners page framed hull mesh study scale rig advance direction normalize lift among source bounds pick name push','07d486d51147534cd72acc162ac2bb940ca823b37854da55c66ff9973070ea08','true'],
    ['inputs axis mesh aim zoom levels push','a0b44bba0dc2d190c8bdfa51a3d3f3832c5803e00b0440e7f2547bfd004d8ad7',scope],
    ['inputs push','3402ee6c3bc62cc42768fd959f21def7ea3c0e67a604e04c00c54cfc54870441','true'],
    ['push','1059d7cded36659def1d59764b2cfbb3f51a645e2f9e4ee3b12e9f121b81d5a0','true'],
    [null,null,'true'],
  ];
  const env={drone:flag(drone),terminal:flag(terminal),deliver:flag(deliver),instrument:flag(scope),
    'o.userData.name':flag(match),'terminal.screen':flag(true),'inspection?.key':num(tool),"'clock'":num(1),"'wheel'":num(2)};
  const a=t.int('elementAtI'),b=t.int('elementAtJ');
  t.assume(between(a,0,serial),between(b,0,serial),
    implies(lt(i,count),lt(0,a)),implies(lt(j,count),lt(0,b)),
    implies(and(lt(i,count),lt(j,count)),eq(eq(a,b),eq(i,j))));
  const outcomes=[],payloads=[];
  for(const [index,name] of constructors.entries()){
    const node=fn(tree,name),push=call(node,'rp.picks.push');
    assert.equal(push.arguments.length,1);
    assert(ts.isExpressionStatement(push.parent)&&push.parent.parent===node.body);
    const [actions,hash,expected]=descriptors[index];
    let accepted='true';
    if(actions){
      const f=guarded(t,source,node,name,env,actions,hash,contract,{holes:[push.arguments[0]]});
      accepted=f.did('push');
      if(!index)t.prove('Only the terminal screen with the full drone configuration claims the screen',
        and(occurred(f,'reject',not(expected)),occurred(f,'accepted push',expected)));
      if(name==='exhibitPick')t.prove('The clock scales its mesh. Only the wheel installs a rig and frame callback',
        and(occurred(f,'scale',eq(tool,1)),occurred(f,'rig advance',eq(tool,2))));
    }else assert.equal(node.body.statements.at(-1),push.parent);
    let allocation=null;
    function pushValue(n){
      if(ts.isBinaryExpression(n)){
        assert.equal(n.operatorToken.getText(),'=');
        assert.equal(n.left.getText(),name==='terminalPick'?'rp.terminal':'rp.reading');
        return pushValue(n.right);
      }
      if(ts.isConditionalExpression(n))return ite(predicate(n.condition,{src:flag(url)}),pushValue(n.whenTrue),pushValue(n.whenFalse));
      if(ts.isCallExpression(n)){
        assert.equal(n.expression.getText(),'rp.offers');
        assert.equal(n.arguments.length,name==='terminalPick'?3:2);
        payloads.push(...n.arguments.slice(1));
        const target=pushValue(n.arguments[0]);
        return ite(eq(target,fresh),wrapped,target);
      }
      if(ts.isIdentifier(n)&&n.text==='pick'){
        const decl=local(node,'pick');
        assert(decl.parent.flags&ts.NodeFlags.Const);
        assert(decl.end<push.getStart()&&decl.parent.parent.parent===node.body);
        return pushValue(decl.initializer);
      }
      if(ts.isObjectLiteralExpression(n)){
        assert(allocation===null||allocation===n);
        allocation=n;
        return fresh;
      }
      return lower(n,{'rp.terminal':num(prior),'rp.reading':num(prior),null:num(0)}).code;
    }
    const inserted=pushValue(push.arguments[0]);
    assert(allocation,'Missing allocation for '+name);
    payloads.push(allocation);
    outcomes.push({name,line:tree.getLineAndCharacterOfPosition(push.getStart()).line+1});
    const after=ite(accepted,plus(count,1),count),post=k=>ite(and(accepted,eq(k,count)),inserted,k===i?a:b);
    t.prove(name+' inserts one fresh reference on success and preserves every earlier position',
      and(eq(accepted,expected),eq(after,ite(expected,plus(count,1),count)),
        implies(accepted,and(eq(inserted,fresh),ne(inserted,prior),lt(serial,inserted))),
        implies(lt(i,count),eq(post(i),a))));
    t.prove(name+' preserves the pairwise uniqueness invariant for any two positions after the operation',
      implies(and(lt(i,after),lt(j,after)),and(between(post(i),1,fresh),eq(eq(post(i),post(j)),eq(i,j)))));
    t.cover(name+' appends to a nonempty prefix containing two different objects',and(accepted,lt(i,j),lt(j,count)));
  }
  source.review('Factory literal payloads and delayed reader sources',payloads,'1f5edc0da1b33ed5fd44a7c1d7e011c80fea0b3da42b60ce0369dc3be4596b3f');
  t.facts={sites:outcomes};
  return t;
}

export async function pickFactory(source){
  const identity=allocationClaims(source);
  identity.facts.checkedWriters=pushSites(source);
  identity.facts.replay=await factoryReplay(source);
  return [identity];
}
