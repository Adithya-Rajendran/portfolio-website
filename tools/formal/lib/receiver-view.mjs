// Searchable lookup of every receiver operation in the primary revision.
import { accessView } from './access-view.mjs';

export function receiverView(evidence,cov,inputs,report,uses){
  const groups=evidence.groups.map((g,i)=>{
    const linked=new Map();
    for(const s of uses.groups[i].sites){
      if(s.receiver!==undefined)linked.set(s.receiver,{grade:s.grade,callee:s.callee});
      for(const r of s.references??[])linked.set(r.index,{grade:r.grade,callee:s.callee});
    }
    return {...g,sites:g.sites.map((r,j)=>linked.has(j)?{...r,result:linked.get(j)}:r)};
  });
  return accessView({...evidence,groups},cov,inputs,report,{
    id:'receiver-guards',file:'receivers',prefix:'Receiver pattern ',title:'Receiver safety',
    intro:'Find the value used for a property, index, call or constructor. A checked operation has a value other than null or undefined whenever it executes under its stated assumptions.',
    example:'Try station.ts or menu.open',setup,row,
  });
}

const setup=String.raw`
const labels={all:'All operations',checked:'All proved here',optional:'Optional access',branch:'Checked branch',initializer:'Stable initializer',expression:'Expression',definition:'Local declaration',imported:'Imported definition',namespace:'Namespace import',outside:'All outside this proof',typed:'Type information only',nullable:'Possibly missing',suffix:'Optional suffix',asserted:'Asserted type',unknown:'Unresolved type',this:'Requires bound this'};
const notes={
  optional:'The optional token skips the operation if the value is absent. A later operation can have a separate requirement.',
  branch:'The recorded branch conditions exclude both null and undefined for the same local binding. The independent lexical ledger checks for writes.',
  expression:'The expression itself produces a present value on normal completion. A constructor can still throw.',
  initializer:'A single, stable local initializer supplies a present value. The ledger checks that the binding is never assigned again.',
  definition:'The local function or class declaration supplies a present value under normal initialization.',
  imported:'The resolved source declaration supplies a present value. This assumes the declared module link, completed initialization and no replacement.',
  namespace:'A successful ECMAScript namespace import supplies an object. This assumes ordinary module linking.',
  typed:'The compiler reports a type excluding null and undefined here. This view supplies no runtime proof of that type.',
  nullable:'Under stricter indexed access, the compiler admits an absent value. The data, length or key invariants may rule it out. The row by itself establishes no failure.',
  asserted:'An explicit non-null assertion or type cast is present. The assertion adds no runtime check.',
  suffix:'An earlier optional link can skip the whole chain. When it runs, the intermediate value has no separate proof here.',
  unknown:'The compiler type is unresolved or too broad for this classification.',
  this:'Safety depends on the invocation supplying the intended this value.',
};
const kinds={all:'All operations',field:'Property',index:'Index',invoke:'Call',construct:'Constructor'};
const rows=evidence.groups.flatMap(g=>g.sites.map(s=>({...s,path:g.path})));
const match=(r,b)=>b==='all'||(b==='checked'?r.rule!==undefined:b==='outside'?r.rule===undefined:r.basis===b);
const defaultNote='Only green labels carry a proof in this analysis. A type hint or unresolved requirement is listed for review. The proofs concern the presence of a value. They do not establish that it is callable or contains a particular property.';
`;
const row=String.raw`
    const {guards,binding,target,exported}=row;
    what.append(node('b',kinds[row.kind]),node('span'),node('code',clip(text(row))));
    what.append(node('span','Receiver','small'),node('code',clip(content.slice(row.start,row.base))));
    proof.append(node('span',labels[basis],'tag '+(rule!==undefined?'good':basis==='nullable'?'risk':'')));
    if(row.result){
      const explanation={linked:'Linked return proof',element:'DOM creation proof',contract:'Conditional return proof',existing:'Linked call context',open:'Open result requirement'};
      proof.append(link('uses.html#callee='+row.result.callee+'&owner='+row.owner,explanation[row.result.grade]));
    }
    if(rule!==undefined)proof.append(link(goals[rule],'Proof pattern '+rule));
    for(const [i,[a,b]] of (guards??[]).entries()){
      const role=evidence.rules[rule][2][i][0];
      proof.append(source(path,lineAt(path,a),'Condition · '+role),node('code',clip(content.slice(a,b))));
    }
    if(target)proof.append(source(target,lineAt(target,exported),'Definition in '+target));
    else if(binding!==undefined)proof.append(source(path,lineAt(path,binding),'Binding at line '+lineAt(path,binding)));
    const more=node('details');more.append(node('summary','Why this status?'),node('p',notes[basis]));
    if(origin)more.append(node('code',clip(files[target??path].slice(origin[0],origin[1]),400)));
    if(rule!==undefined)more.append(node('span','Guard expression in the ledger','small'),node('code',JSON.stringify(evidence.rules[rule])));
    proof.append(more);
`;
