// Cross-check the host window request with the source route, reader handoff and three forwarding paths.
import assert from 'node:assert/strict';
import { ts,fn,local,fragment } from './source.mjs';

export function linkReplay(source,boot){
  const rooms=JSON.parse(source.read('public/content.json')).rooms;
  const loc=source.tree('src/content/locations.ts'),addr=source.tree('src/app/routes/address.ts');
  const nodes=(tree,keys)=>keys.map(k=>fn(tree,k));
  const {addresses,split}=fragment(nodes(addr,['addresses','split']),['addresses','split'],{URL});
  const {linkedModel,exhibits}=fragment([local(loc,'exhibits').parent.parent,...nodes(loc,['linkedModel','exhibit'])],
    ['linkedModel','exhibits'],{URLSearchParams});
  const search='?view=3d';
  const {roomAt,route:routeOf,urlFor}=addresses(rooms,search);
  const reader=source.tree('src/app/reader/port.ts');
  const {readerPort}=fragment(reader.statements.filter(n=>!ts.isImportDeclaration(n)),['readerPort']);
  const origin='https://station.invalid';
  const list=[null,'','/','/unknown/','https://other.invalid/','https://other.invalid/blog/post/','/index.html',
    ...Object.keys(exhibits).map(id=>'/portfolio/?view=3d&model='+id),
    ...Object.values(rooms).flatMap(r=>[r.path,r.path.slice(0,-1),r.path+'topic/',r.path+'topic/#head',r.path+'#part'])];
  const opened=[],events=[];
  const log=name=>(...args)=>{events.push([name,...args]);};
  readerPort.attach({jump:log('jump')});
  let current,available,same,opening,focused;
  let trials=0,declined=0,external=0,moved=0,jumped=0,backs=0;
  for(const pending of [false,true])for(const failed of [false,true]){
    const station={room:{get:()=>({id:current})},reader:{get:()=>({opening})},focused:{get:()=>focused},
      back:log('back'),focus:log('focus'),reads:()=>available};
    const {onLink,host}=fragment([...nodes(boot,['onLink','back','lead']),local(boot,'host').parent.parent],['onLink','host'],
      {URL,station,search,roomAt,urlFor,split,linkedModel,routeOf,readerPort,location:{origin},inflight:pending,
        isRoom:id=>Object.hasOwn(rooms,id),route:()=>({id:current}),busy:()=>pending||failed,
        remember:log('remember'),reconcile:log('reconcile'),go:log('go'),readPost:log('read'),window:{open:(...args)=>opened.push(args)}});
    for(current of Object.keys(rooms))for(available of [false,true])for(same of [false,true])for(opening of [false,true])
      for(const href of list){
        const u=new URL(href??'/',origin),dest=routeOf(u);
        const recognized=Object.values(rooms).some(r=>r.path!=='/'&&('/'+(u.pathname.split('/')[1]??'')+'/')===r.path);
        const invalid=href!==null&&(origin!==u.origin||(!recognized&&u.pathname!=='/'));
        const reading=!pending&&dest.read&&dest.id===current&&!linkedModel(u.pathname,u.search);
        focused=same?{url:dest.read}:undefined;
        const reject=!!(invalid||reading&&!available&&!same);
        events.length=0;opened.length=0;
        assert.equal(onLink(href),reject?false:undefined);
        assert.equal(opened.length,0);const sent=events.slice();events.length=0;
        assert.equal(host.onLink(href),undefined);
        assert.deepEqual(events,sent);
        assert.deepEqual(opened,reject&&href?[[href,'_blank','noopener']]:[]);
        trials++;declined+=+reject;external+=opened.length;
        if(events.some(e=>e[0]==='jump'))jumped++;
        if(events.some(e=>e[0]==='back'))backs++;
        if(events.some(e=>e[0]==='go'))moved++;
      }
  }
  assert(jumped&&backs&&moved&&external&&trials>external);
  return {addresses:list.length,trials,declined,external,moved,jumped,backs};
}
