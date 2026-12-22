// Finite graph extraction from six scene manifests and the real route functions.
import assert from 'node:assert/strict';
import { fn, local, fragment } from '../lib/source.mjs';
import { Theory, and, or, eq, ne, ite, implies, between } from '../lib/logic.mjs';
import { stationFile } from './handoff.mjs';
import { transitFile } from './ownership.mjs';

export const locationFile = 'src/content/locations.ts';
export const addressFile = 'src/app/routes/address.ts';
export const contentFile = 'public/content.json';
export const roomNames = ['lobby','projects','writing','about','experience','comms'];
const cells = (index,values) => values.reduceRight((rest,v,i) => ite(eq(index,i+1),v,rest),0);
const table = (edges,a,b) => or(...edges.map(([start,end]) => and(eq(a,start),eq(b,end))));
const label = id => {
  const n = roomNames.indexOf(id);
  assert.notEqual(n,-1,'Unknown room ' + id);
  return n+1;
};

export function routes(source) {
  const tree = source.tree(locationFile), address = source.tree(addressFile);
  const rooms = JSON.parse(source.read(contentFile)).rooms;
  assert.deepEqual(Object.keys(rooms).sort(),roomNames.slice().sort());
  const values = ['roomCodes','lobbyDoors','roomLink','exhibits','studyLabels'];
  const methods = ['doorRoutes','doorDestination','modelPath','study','linkedModel','exhibit'];
  const addressMethods = ['addresses','keptSearch','split'];
  const locations = [...values.map(name => local(tree,name).parent.parent),...methods.map(name => fn(tree,name))];
  const addressing = addressMethods.map(name => fn(address,name));
  const cabinNode = fn(source.tree(transitFile),'cabin');
  const preview = fn(source.tree('src/flight/guidance.ts'),'previewPoint');
  const visitNode = fn(fn(source.tree(stationFile),'createStation'),'visit');
  source.record('Room routes and exhibit links',[...locations,...addressing,cabinNode,preview,visitNode]);
  const loc = fragment([...locations,preview],[...values,...methods,'previewPoint'],{URLSearchParams});
  const {addresses,keptSearch,split} = fragment(addressing,addressMethods,{URLSearchParams,URL});
  const {cabin} = fragment([cabinNode],['cabin'],{rooms:loc.roomCodes});
  assert.deepEqual(Object.keys(loc.roomCodes).sort(),roomNames.slice().sort());
  const effects = [];
  const {visit} = fragment([visitNode],['visit'],{
    travel:to=>effects.push(to),setFocus:()=>effects.push(null),
  });
  function choose(door,id) {
    visit({door},id);
    assert.equal(effects.length,1,'A door selection must cause exactly one effect');
    return effects.pop();
  }
  const switches = new URLSearchParams([['room','lobby'],['model','x'],['try','1'],['view','3d'],['mode','a'],['room','b'],['try','0'],['mode','b'],['model','y']]);
  const kept = keptSearch(switches);
  assert.equal(kept,'?view=3d&mode=a&mode=b');
  assert.equal(switches.size,9);
  const app = addresses(rooms,kept), plan = [], graph = [], visible = [];
  const variants = new Map(['canonical','slashless','index','flight','reader'].map(k=>[k,[]]));
  const edge = (from,to,into) => {
    assert.notEqual(from,to,'A door directs visitors to its own room');
    into.push([label(from),label(to)]);
  };
  let doorCount = 0;
  for (const id of roomNames) {
    const path = rooms[id].path, url = loc.roomLink(id);
    const base = split(url), anchor = '#section', page = id === 'lobby' ? '/' : path + 'sample/';
    assert.equal(base.pathname,path);
    assert.equal(base.search,'?view=3d');
    assert.equal(app.urlFor(id),path + kept);
    assert.equal(app.route(base).read,null);
    assert.equal(app.route(split(page+anchor)).read,id === 'lobby' ? null : page+anchor);
    const routes = [app.route(split(app.urlFor(id))).id,app.route(split(path.slice(0,-1) || '/')).id,
      app.route(split(path+'index.html')).id,cabin(base.pathname),app.route(split(page+anchor)).id];
    [...variants.values()].forEach((v,i) => v.push(label(routes[i])));
    const doors = JSON.parse(source.read('assets-src/'+id+'/scene.json')).doors;
    const stops = [];
    for (const door of doors) {
      doorCount++;
      if (door.stops) {
        const targets = door.stops.map(([,to])=>to);
        assert.equal(new Set(targets).size,targets.length);
        for (const to of targets) {
          assert.equal(choose(door,to),to);
          edge(id,to,graph);
        }
        for (const other of [...roomNames,undefined,'invalid']) if (!targets.includes(other)) assert.equal(choose(door,other),null);
        const shown = Array.from(loc.doorRoutes(targets));
        const point = loc.previewPoint(id,door.label);
        assert.deepEqual(Array.from(loc.doorRoutes(point.stops)),shown);
        assert.equal(loc.doorDestination(targets),shown[0]);
        for (const to of shown) {
          assert(targets.includes(to),'An offered destination must exist in the scene');
          edge(id,to,visible);
        }
        stops.push({label:door.label,to:shown});
      } else {
        assert.equal(choose(door),door.to);
        edge(id,door.to,graph);
        edge(id,door.to,visible);
        stops.push({label:door.label,to:[door.to]});
      }
    }
    plan.push({id,code:loc.roomCodes[id][0],name:loc.roomCodes[id][2],path,stops});
  }
  const exhibits = Object.keys(loc.exhibits);
  assert(exhibits.length > 0);
  for (const slug of exhibits) {
    const project = loc.study(slug);
    assert.equal(project.model,loc.exhibit(slug));
    for (const url of [loc.modelPath(slug),project.url]) {
      const where = split(url);
      assert.equal(loc.linkedModel(where.pathname,where.search),slug);
      assert.equal(app.route(where).id,'projects');
      assert.equal(app.route(where).read,null);
      assert.equal(cabin(where.pathname),'projects');
      assert.equal(keptSearch(new URLSearchParams(where.search)),'?view=3d');
    }
  }

  const t = new Theory('routes','Door reachability and room address round trips');
  const x = t.int('origin'), y = t.int('goal'), n = roomNames.length;
  t.assume(between(x,1,n),between(y,1,n));
  const reach = (edges,a,b) => or(eq(a,b),table(edges,a,b),
    ...roomNames.map((_,i)=>and(table(edges,a,i+1),table(edges,i+1,b))));
  t.prove('Every ordered room pair is connected within two scene door choices',reach(graph,x,y));
  t.prove('The advertised lobby routes and return doors retain the same bound',reach(visible,x,y));
  t.prove('Every advertised edge exists in the live scene data',implies(table(visible,x,y),table(graph,x,y)));
  t.prove('Every room outside the lobby has a direct return door',implies(ne(x,1),table(visible,x,1)));
  t.prove('Every room outside the lobby is advertised from the lobby',implies(ne(x,1),table(visible,1,x)));
  t.cover('A pair of different rooms requires the intermediate lobby',and(ne(x,y),notDirect(visible,x,y)));
  const distance=roomNames.map((_,i)=>roomNames.map((_,j)=>i===j?0:visible.some(([a,b])=>a===i+1&&b===j+1)?1:2));
  const steps=cells(x,distance.map(row=>cells(y,row)));
  t.prove('Each displayed distance is the shortest advertised route for its ordered pair',
    and(eq(eq(steps,0),eq(x,y)),eq(eq(steps,1),table(visible,x,y)),
      eq(eq(steps,2),and(ne(x,y),notDirect(visible,x,y),reach(visible,x,y)))));
  for (const [name,ids] of variants) {
    const result = t.int(name+'Room',cells(x,ids));
    t.prove('The '+name+' address selects the original room',eq(result,x));
  }
  t.facts = { rooms:plan, directedPairs:n*n, distance, doors:doorCount, exhibits:exhibits.length, variants:variants.size };
  return t;
}

function notDirect(edges,x,y) {
  return eq(table(edges,x,y),'false');
}
