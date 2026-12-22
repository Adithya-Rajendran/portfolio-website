// Bind concrete station-page queries to the generated document, including all metric, pin and leader choices.
import assert from 'node:assert/strict';
import { ts,all,fragment,local } from '../lib/source.mjs';
import { stationDocument } from '../lib/station-document.mjs';
import { Theory,and,eq,implies,or,ite,between,op } from '../lib/logic.mjs';

const prefix='src/station/';
const declare=(file,key)=>local(file,key).parent.parent;
const groupSizes={main:[5],drawings:[30,2,33,4,2],orbit:[6,2]};

export function stationQueries(source){
  const t=new Theory('station-queries','Station DOM lookup domains, repeated controls and nested scopes');
  const {document,byId,one,nodes}=stationDocument(source);
  const inspector=byId('inspector'),allPins=inspector.querySelectorAll('[data-pin]');
  const metrics=['power','battery','heat'];
  const capacities=metrics.map(k=>byId('capacity-'+k));
  const leaders=allPins.map(n=>one('[data-leader="'+n.dataset.pin+'"]'));
  const notes='Each helper is executed on every ID or selector passed by this client on the generated station page. The query language here is limited to tags, IDs, classes and simple attributes. The document and form identities must be stable.';
  const cases=[],calls=[];
  for(const name of ['main','drawings','orbit']){
    const file=source.tree(prefix+name+'.ts');
    const helpers=name==='main'?['el','input']:name==='orbit'?['find']:['el'];
    const methods=fragment(helpers.map(key=>declare(file,key)),helpers,{document,modal:inspector});
    const functions=helpers.map(k=>local(file,k).initializer);
    for(const [i,key] of helpers.entries()){
      source.account(t,functions[i],name+'.'+key,'finite',{notes});
    }
    const amounts=groupSizes[name].slice();
    const contexts={document:[document],modal:[name==='drawings'?byId('reader'):inspector],
      systems:[byId('systems')],row:capacities,register:[one('.drawing-list')],pdf:[byId('drawing-pdf')],leader:leaders};
    const queries=all(file,n=>ts.isCallExpression(n)&&(/^(?:el|input|find)$|\.(getElementById|querySelectorAll|querySelector)$/.test(n.expression.getText())));
    for(const n of queries){
      const path=file.fileName,line=file.getLineAndCharacterOfPosition(n.getStart()).line+1;
      if(functions.includes(ts.findAncestor(n,ts.isFunctionLike)))continue;
      const method=n.expression.getText(),arg=n.arguments[0];
      assert.equal(n.arguments.length,1);calls.push(n);
      const helper=helpers.includes(method),allNodes=method.endsWith('.querySelectorAll');
      const subject=helper?(method==='find'?'modal':'document'):method.split('.')[0];
      const args=ts.isStringLiteralLike(arg)?[arg.text]:arg.getText()==="'capacity-' + key"?metrics.map(k=>'capacity-'+k):
        arg.getText()==="'[data-leader=\"' + button.dataset.pin + '\"]'"?allPins.map(e=>'[data-leader="'+e.dataset.pin+'"]'):null;
      assert(args,'Unknown dynamic station selector '+arg.getText());
      for(const key of args)for(const scope of contexts[subject]){
        const query=helper&&method!=='find'?'#'+key:key;
        const matches=scope.querySelectorAll(query);
        const required=allNodes?amounts.shift():query==='dd'?2:1;
        assert(required,method+' '+key);
        const actual=helper?methods[method](key):allNodes?scope.querySelectorAll(key):scope.querySelector(key);
        assert.equal(actual,allNodes?matches:matches[0]);
        if(method==='input')assert.equal(actual.tag,'input');
        if(query==='dd')assert.equal(actual.parentElement.querySelector('dt').tag,'dt');
        cases.push({path,line,method,query,root:nodes.indexOf(scope)+1,required,count:matches.length,first:nodes.indexOf(matches[0])+1,allNodes});
      }
    }
    assert.deepEqual(amounts,[]);
  }
  source.record('Station lookup forms',calls);
  const i=t.int('query'),position=t.int('selectedOffset');
  t.assume(between(i,0,cases.length-1));
  const lookup=key=>{
    const values=new Set(cases.map(row=>row[key]));
    const known=values.has(1)?1:cases[0][key];
    return cases.reduceRight((acc,r,j)=>r[key]===known?acc:ite(eq(i,j),r[key],acc),known);
  };
  const count=t.int('matches',lookup('count')),required=t.int('required',lookup('required'));
  const valid=cases.map((row,k)=>row.first>0&&row.first<=nodes.length?k:null).filter(k=>k!==null);
  const validFirst=or(...valid.map(k=>eq(i,k)));
  t.prove('Every literal and expanded station query has a first match in its own scope',and(validFirst,op('>',count,0)));
  t.prove('Every query has the expected multiplicity, including the two descriptions in each budget row',eq(count,required));
  t.prove('Each promised element of a query result has an in-bounds index',
    implies(between(position,0,op('-',required,1)),between(position,0,op('-',count,1))));
  t.facts={elements:nodes.length,sites:calls.length,instances:cases.length,queries:cases};
  return t;
}
export const selectors=source=>[stationQueries(source)];
