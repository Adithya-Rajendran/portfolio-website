// Browse bracket operations, source evidence and unresolved array length requirements.
import { accessView } from './access-view.mjs';
import { indexClass } from './index-certificate.mjs';

export function indexView(evidence,cov,inputs,report){
  const groups=evidence.groups.map(g=>({...g,sites:g.sites.map(row=>({...row,category:indexClass(row)}))}));
  return accessView({...evidence,groups},cov,inputs,report,{
    id:'index-bounds',file:'indices',prefix:'Index pattern ',title:'Index bounds',
    intro:'Look up each use of square brackets. A bound locates a position within a sequence. The element can still be an empty slot or hold an undefined value.',
    example:'Try tile.data or picks.ts',setup,row,
  });
}

const setup=String.raw`
const labels={all:'All bracket operations',derived:'Derived from code',contract:'Requires a contract',guard:'Length guard',loop:'Induction',block:'Aligned step',
  allocation:'Known allocation',split:'Split string',capture:'RegExp group',tuple:'Tuple contract',canvas:'Canvas arguments',vector:'Vector contract',
  minimum:'Required length only',dynamic:'Unresolved position',record:'Object key',unknown:'Unresolved type'};
const kinds={all:'All operations',read:'Read',write:'Write or update'};
const defaultNote='For normally completed operations on ordinary sequences, the proof assumes stable lengths from the recorded guard or producer to the access. A contract adds a type or argument requirement. A minimum length describes an open obligation.';
const notes={
  derived:'The bound follows from the source shape or a guard. Built-in methods behave normally. Aliases, getters and other code must preserve the relevant length.',
  contract:'These proofs require the stated tuple, vector or argument contract to hold at run time. The proof of the index is conditional on that contract.',
  guard:'The actual branch predicate forces a sufficient length. Unrelated Boolean conditions are arbitrary. The length must remain valid until the access.',
  loop:'The initial value, unique counter increment and length test give an inductive bound at any iteration. The collection must keep its tested length within the iteration.',
  block:'The guard includes the leading element of each complete pixel or coordinate pair. Buffer size or paired point updates guarantee aligned length under normal execution.',
  allocation:'The producer is a fixed array, a sized allocation or a length-preserving map. The bound assumes no outside changes to the length.',
  split:'A standard string split on a nonempty literal separator and positive limit, if supplied, has at least one part.',
  capture:'When the match succeeds the result includes a slot for every capture. An optional capture can have an undefined value.',
  tuple:'The shortest required tuple prefix across the inferred alternatives is long enough. The data must satisfy its declared TypeScript shape at run time.',
  canvas:'All canvas signatures in this branch have enough required positional arguments. This assumes the recorded call follows a valid signature.',
  vector:'The flight calculation uses exactly three components. Shapes propagate through the internal vector operations. Exported callers must pass triples.',
  minimum:'The length requirement is necessary and sufficient for this position. Both shorter and sufficient lengths exist in the generic model. Caller reachability remains open.',
  dynamic:'No applicable proof was found for this position. Variable keys and intentionally missing lookups are included here.',
  record:'The base is classified as an object. Integer sequence bounds do not establish whether that key exists.',
  unknown:'A useful sequence type or shape was unavailable.',
};
const rows=evidence.groups.flatMap(g=>g.sites.map(s=>({...s,path:g.path,kind:s.write?'write':'read'})));
const match=(r,b)=>b==='all'||r.category===b||r.basis===b;
function ruleText(r){
  if(r.rule===undefined)return notes[r.basis];
  const [mode,a,b,c,d]=evidence.rules[r.rule];
  if(mode==='probe'||mode==='suffix')return 'Needs length ≥ '+(mode==='probe'?a+1:a);
  if(mode==='guard')return 'Guard must be '+a;
  if(mode==='fixed')return 'Index '+(b===c?b:b+'–'+c)+' · Length ≥ '+a;
  if(mode==='tail')return 'From end '+b+' · Length ≥ '+a;
  return 'Start '+a+' · Step '+b+' · Offset '+d+(r.group?' · Group '+r.group:'');
}
`;
const row=String.raw`
    what.append(node('b',kinds[row.kind]+' · '+row.family),node('span'),node('code',clip(text(row))),node('span',ruleText(row),'small'));
    const checked=row.category==='derived'||row.category==='contract';
    proof.append(node('span',labels[basis],'tag '+(row.category==='derived'?'good':'')));
    if(checked)proof.append(node('span',labels[row.category],'small'));
    if(row.typedIndex)proof.append(node('span','The index must be a member of the declared numeric union.'));
    if(rule!==undefined)proof.append(link(goals[rule],(checked?'Bound proof ':'Requirement ')+rule));
    if(origin){
      proof.append(source(path,lineAt(path,origin[0]),'Source of evidence'),node('code',clip(content.slice(...origin),90)));
    }
    if(row.producer)proof.append(source(path,lineAt(path,row.producer[0]),'Buffer or array producer'));
    const more=node('details');more.append(node('summary','Why this status?'),node('p',notes[basis]));
    if(row.methods)more.append(node('span',row.methods.map(([name,n])=>name+' needs '+n).join(' · ')));
    if(rule!==undefined)more.append(node('span','Ledger rule','small'),node('code',JSON.stringify(evidence.rules[rule])));
    more.append(link('receivers.html#owner='+row.owner,'Check the receiver in this function'));
    proof.append(more);
`;
