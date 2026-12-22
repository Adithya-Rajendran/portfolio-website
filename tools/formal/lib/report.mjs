// Self-contained verification report with claim, source and evidence indexes.
import { styles, filters } from './style.mjs';

const h=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=n=>n.toLocaleString('en-US');
const link=(file,label)=>'<a href="'+h(file)+'">'+h(label)+'</a>';
const badge=(word,kind='')=>'<span class="tag '+kind+'">'+h(word)+'</span>';
const code=x=>'<code>'+h(x)+'</code>';
const sourceLink=(path,first,last=first,label=first===last?'L'+first:'L'+first+'–'+last)=>link('source.html#'+path+':L'+first+'-L'+last,label);
const section=(id,label,sub,content)=>'<section id="'+id+'"><h2>'+h(label)+'</h2><p class="intro">'+h(sub)+'</p>'+content+'</section>';
const scopeNames={body:'Symbolic result',control:'Control flow',finite:'Finite cases',shape:'Structure',guard:'Guard only',sample:'Example',none:'Outside detailed scope'};
const exitNames={V:'Returns an expression',D:'Falls through',B:'Bare return',E:'Empty return or fallthrough',O:'Expression or bare return',M:'Expression or fallthrough',A:'Expression, bare return or fallthrough',X:'No normal exit'};
const headings=items=>'<tr>'+items.map(title=>'<th>'+h(title)+'</th>').join('')+'</tr>';
const table=(labels,rows)=>'<div class="scroll"><table><thead>'+headings(labels)+'</thead><tbody>'+rows+'</tbody></table></div>';
const metric=(value,title,sub)=>'<div class="metric"><strong>'+h(value)+'</strong><b>'+h(title)+'</b><small>'+h(sub)+'</small></div>';
const goalId=(id,index)=>'q-'+id+'-'+(index+1);
function references(report){
  const map=new Map(report.theories.flatMap(t=>t.results.map((g,i)=>[t.id+'/'+g.name,goalId(t.id,i)])));
  return (id,name,label=name)=>{
    const key=map.get(id+'/'+name);
    if(!key)throw Error('Reachability evidence is missing for '+name);
    return link('#'+key,label);
  };
}

const descriptions={
  handoff:'Induction over any finite sequence of accepted routes. The normal model assumes successful warm-up. After navigation stops, pending operations must eventually settle. Failure is the first unreported handler call.',
  recovery:'The proposed handler extends the induction with a rejecting warm-up action. Cleanup and other synchronous calls are assumed to complete normally.',
  routes:'Finite execution of the scene, door and route functions, followed by a symbolic graph proof. Does not measure visibility, click targets or asset delivery.',
  normalize:'The path is a serialized absolute pathname. The suffix replacements are translated from the two source regular expressions.',
  segment:'A split component contains no slash. The arithmetic lemma checks adjacent positions in its wrapper. The independent session also checks the original string replacement.',
  startup:'Template and entry-point decisions. The page, browser probes, preferences, URL components and failure flags are inputs. Successful GPU rendering is outside scope.',
  callbacks:'Delayed callback guards only, at the moment each callback runs. A pending URL is a veto when it differs. Absence of a pending URL permits the same room to receive focus.',
  models:'Guards for base and compressed URL equality. The fetch, preload, geometry and transport groups handle the surrounding lifecycle.',
  queue:'Positive step sizes, exact arithmetic and fixed positive budget during a pump. An oversize first step can proceed alone.',
  'quality-floor':'The overload decision at minimum scale, tier one, effects off, no recent GPU time, a live unpinned automatic station and no calm hold. The minimum is in ten-thousandths from 0 to 5000. A one-unit tie permits either binary64 outcome. Native executions check all grid points.',
  fractional:'A synthetic nonuniform buffer in the general helper. Uses strict nearest-integer inequalities at the two binary64 exponents and the actual JavaScript caller.',
  'index-bounds':'Positions in ordinary sequences with integer length 0 through 4294967295. Requires stable lengths between the evidence and the access. Tuple, vector and canvas entries have explicit caller assumptions. A requirement proof gives the exact missing length condition. It does not guarantee that callers meet it.',
  'flight-frame':'Real-number proof for portal and zenith. The horizontal camera input is at least −0.7, vertical input is arbitrary and approach ranges from zero to one. Positive norm factors preserve a separating component through both normalizations.',
  'flight-camera':'Uses the checked axis, frame and target lemmas. Assumes exact arithmetic, Euclidean length, positive exp and exp(0) equal to one. The JavaScript replay measures rounding separately. An arbitrary external point has its own depth requirement.',
  'receiver-guards':'Checks the presence of each receiver assigned to a proof pattern. Repeated symbols are limited to stable bindings. Other values may be independently null, undefined, falsy or truthy. Unchecked sites and type hints are listed separately in the receiver index.',
  calls:'All call and constructor expressions with resolved signatures. See the program section for the remaining dynamic targets and assumptions about tuple lengths.',
  isolation:'All indexed production files. Checks lexical writes and explicitly named API references. Dynamic aliases, reflection, outside libraries and generated page code are outside this property.',
  lexical:'Definite lexical initialization of the resolved same-file bindings. Each slot represents a declaration, statement or activation event. Captured values use a graph of possible first references. See the program-wide section for the execution assumptions.',
  imports:'Every runtime edge between source modules must descend in rank. The static graph omits type-only references, third-party modules, static data and deferred imports.',
};
const labels={property:'Proved',witness:'Witness',branch:'Path reached',defect:'Counterexample',boundary:'Boundary case'};
function claims(report,cov,audit) {
  const reference=references(report);
  return report.theories.map(t=>{
    const rows=t.results.map((g,i)=>{
      const file=t.id+'/'+String(i+1).padStart(3,'0')+'.cpc';
      const evidence=g.status==='unsat'&&audit?code(file):code(g.status);
      const note=g.witness?'<details><summary>Solver values</summary><pre>'+h(JSON.stringify(g.witness,null,2))+'</pre></details>':'';
      const tests=g.premises?'<details class="used"><summary>Reachable premises · '+g.premises.length+'</summary>'+
        g.premises.map(n=>'<p>'+reference(t.id,n)+'</p>').join('')+'</details>':'';
      return '<tr class="claim" id="'+goalId(t.id,i)+'" data-kind="'+g.kind+'"><td>'+badge(labels[g.kind],g.kind==='property'?'good':g.witness?'risk':'')+'</td><td>'+h(g.name)+note+tests+'</td><td>'+evidence+'</td></tr>';
    }).join('');
    const functions=t.candidate?report.comparison.coverage:cov.groups.flatMap(g=>g.functions??[]);
    const used=functions.filter(c=>c.id===t.id);
    const evidence=used.map(f=>'<p class="function">'+code(f.name)+' · '+h(f.path)+' '+
      (t.candidate?'proposed L'+f.line+'–'+f.end:sourceLink(f.path,f.line,f.end))+'<br>'+h(f.notes??'')+'</p>').join('');
    const count=t.results.filter(g=>g.kind==='property').length;
    return '<details class="panel claimGroup" id="p-'+t.id+'"><summary><b>'+h(t.title)+'</b><span>'+count+' proved'+(t.candidate?' · Proposed patch':'')+'</span></summary><div class="body">'+
      (descriptions[t.id]?'<p>'+h(descriptions[t.id])+'</p>':'')+
      '<p>'+link('smt/'+t.id+'.smt2','Open SMT input')+' <span class="faint"> · '+h(t.id)+'</span></p>'+
      (evidence?'<details class="used"><summary>Functions and contracts</summary>'+evidence+'</details>':'')+
      table(['Outcome','Claim or reachability check',audit?'Proof archive path or answer':'Z3 answer'],rows)+'</div></details>';
  }).join('');
}
function globalChecks(report,cov){
  const l=report.source.lexical, other=report.secondary?.lexical;
  const x=report.source.exits, a=report.source.calls;
  const observed=report.source.observed,sites=report.theories.find(t=>t.id==='page-graph').facts;
  const ui=report.theories.find(t=>t.id==='instrument-listeners').facts;
  const inspector=report.theories.find(t=>t.id==='inspector-load').facts;
  const figures=report.theories.find(t=>t.id==='station-load').facts;
  const uses=report.source.uses,usage=(b,label)=>link('uses.html#basis='+b,label);
  const linked=report.theories.find(t=>t.id==='links').facts;
  const values=report.source.returns;
  const ret=(key,label)=>link('returns.html#basis='+key,label);
  const valueRows=[['local','safe','Body only'],['linked','linkSafe','Body and dispatch to the linked functions'],
    ['conditional','typeSafe','Also require the displayed input and field contracts']].map(([k,s,label])=>
    '<tr><td>'+label+'</td><td>'+ret(k,fmt(values[k].bounded))+'</td><td>'+fmt(values[k].defined)+'</td><td>'+ret(s,fmt(values[k].nonNull))+'</td></tr>').join('');
  const rec=report.source.receivers,rl=rec.labels,tab=(basis,label)=>link('receivers.html#basis='+basis,label);
  const ix=report.source.indices,access=(b,label)=>link('indices.html#basis='+b,label);
  const input=report.theories.find(t=>t.id==='input-lifetime').facts;
  const flight=report.theories.find(t=>t.id==='flight-camera').facts;
  const preview=report.theories.find(t=>t.id==='glb-skeleton').facts;
  const cache=report.theories.find(t=>t.id==='program-evict').facts;
  const pending=cov.groups.flatMap(g=>[g,...g.functions].filter(f=>f.calls?.open).map(f=>
    '<tr><td>'+h(g.path)+'</td><td>'+code(f===g?'module':f.name)+'</td><td>'+f.calls.lines.map(n=>sourceLink(g.path,n)).join(' · ')+'</td></tr>')).join('');
  const graph=report.theories.find(t=>t.id==='imports').facts;
  const {executions}=report.theories.find(t=>t.id==='station-tap').facts;
  const pick=report.theories.find(t=>t.id==='pick-hit').facts;
  const geometry=report.theories.find(t=>t.id==='door-poses').facts.geometry;
  const camera=report.theories.find(t=>t.id==='camera').facts;
  const governor=report.theories.find(t=>t.id==='adapt').facts, storage=report.theories.find(t=>t.id==='mode-read').facts;
  const renderPasses=report.theories.find(t=>t.id==='render-passes').facts;
  const array=report.theories.find(t=>t.id==='texture-array-put').facts;
  const mip=report.theories.find(t=>t.id==='mip-subset').facts;
  const roomFrame=report.theories.find(t=>t.id==='room-frame').facts;
  const mirror=report.theories.find(t=>t.id==='mirror-state').facts;
  const sunlight=report.theories.find(t=>t.id==='sun-cache').facts;
  const cube=report.theories.find(t=>t.id==='cube-atlas').facts;
  const definitions=report.theories.find(t=>t.id==='reflection-features').facts;
  const fallback=report.theories.find(t=>t.id==='room-sky').facts;
  const gpu=report.theories.find(t=>t.id==='texture-rows').facts;
  const pack=report.theories.find(t=>t.id==='texture-manifests').facts, totals=pack.totals;
  const phases=report.theories.find(t=>t.id==='phase-hold').facts;
  const ranks=report.theories.find(t=>t.id==='texture-focus-ranks').facts;
  const refines=report.theories.find(t=>t.id==='texture-refine').facts;
  const tests=report.theories.find(t=>t.id==='texture-cycle').facts;
  const api=report.theories.find(t=>t.id==='station-setup').facts.replay;
  const objects=report.theories.find(t=>t.id==='pick-allocation').facts;
  const projected=report.theories.find(t=>t.id==='lobby-camera').facts;
  const frame=report.theories.find(t=>t.id==='station-frame').facts.replay;
  const sourceRows=graph.modules.map(m=>'<tr><td>'+sourceLink(m.name,1,1,m.name)+'</td><td>'+m.rank+'</td><td>'+
    (m.edges.map(i=>h(graph.modules[i].name)).join('<br>')||'—')+'</td><td>'+(m.delayed.map(i=>h(graph.modules[i].name)).join('<br>')||'—')+'</td></tr>').join('');
  const kinds=[
    ['Direct use',l.direct,'A declaration, parameter, loop or catch binding is initialized in an earlier execution slot.'],
    ['Closure creation',l.closure,'The closure becomes usable after the binding exists, including checks on registration and observation.'],
    ['Later calls',l.deferred,'The verifier follows private functions, callback arguments and return values back to their possible first use.'],
    ['Open references',l.open,'An unclassified reference stops the verification.'],
  ];
  const completions=[
    ['Returns an expression',x.values,'Every normal completion returns an expression, including implicit returns in concise arrow functions. Its value may be undefined.'],
    ['Empty exit',x.empty,'Normal paths end at a bare return or at the end of the body.'],
    ['Mixed',x.mixed,'The contract allows an expression on some paths and an empty exit on others.'],
    ['Abrupt only',x.abrupt,'No path through the body completes normally.'],
  ];
  return '<h3>How each function can exit</h3><p>The verifier translated '+fmt(x.statements)+' statements and '+fmt(x.expressions)+' expression-bodied arrows across all '+fmt(x.functions)+' functions. Each body has a fixed return contract. The proof follows '+fmt(x.decisions)+' if statements, '+x.switches+' switches, '+x.loops+' loops and '+x.handlers+' catch blocks. A separate checker recomputed all exit sets from the exported trees.</p>'+
    table(['Contract','Bodies','Meaning on a terminating path'],completions.map(([kind,count,meaning])=>'<tr><td>'+kind+'</td><td>'+fmt(count)+'</td><td>'+meaning+'</td></tr>').join(''))+
    '<p>None of the '+x.cleanup+' finally blocks can return, break or continue in a way that overrides a pending exception or return. Cleanup can still throw. The verifier checks seven switches against the declared alternatives of the article and exhibit types.</p>'+
    '<p>'+link('#p-exit-laws','See the exit rules')+' · '+link('exits.json','Statement trees')+(other?' · '+link('comparison-exits.json','Comparison trees'):'')+'</p>'+
    '<div class="note"><p>Branch conditions may choose either outcome and expression evaluation may throw. The abstraction covers finite paths with any number of iterations. It makes no termination or expression-value guarantee. An abstract witness can describe a path excluded by real input values. The typed switches assume well-formed inputs. The Markdown error method is assumed to dispatch to the checked implementation. The generator assumes ordinary iteration without an external return.</p></div>'+
    '<h3>What the expressions can return</h3><p>The '+link('returns.html','return index')+' follows '+fmt(values.expressions)+' expressions in '+fmt(values.explicit)+' functions. The rows below use the same functions with increasing assumptions. A bound rules out at least one of thirteen value classes. The two right columns measure stronger guarantees on every normal path.</p>'+
    table(['Assumptions','Bounded functions','Excludes undefined','Excludes null and undefined'],valueRows)+
    '<p>'+fmt(values.patterns)+' distinct symbolic rules cover arithmetic, conditional expressions, short-circuiting and branch tests. An independent finite interpreter checks all expressions, including direct literals and calls. The checker matched '+fmt(values.callSites)+' calls to website bodies and '+fmt(values.lexical)+' reads to the lexical ledger.</p>'+
    '<p>For '+ret('unresolved',fmt(values.explicit-values.conditional.bounded)+' functions')+' the analysis still allows any result. '+ret('forwards',fmt(values.linked.undefinedOnly)+' functions with return expressions')+' can produce only undefined under the dispatch assumptions. A callback can intentionally discard its result.</p>'+
    '<div class="note"><p>These are bounds on normal body results before constructor substitution, promise adoption or iterator wrapping. Stable bindings must be initialized, and the model assumes ordinary JavaScript without legacy falsy host objects. Conditional rows require their listed types to hold for each read or external call. '+link('returns.json','Expression ledger')+(other?' · '+link('comparison-returns.json','Comparison ledger'):'')+'</p></div>'+
    '<h3>Function calls</h3><p>Of '+fmt(a.sites)+' calls, constructor uses and dynamic imports, '+fmt(a.resolved)+' have a resolved signature. Those include '+fmt(a.body)+' links to an implementation, '+fmt(a.signature)+' to a local signature, and '+fmt(a.dependency)+' to a library declaration. '+fmt(a.cross)+' cross a boundary between source files. The proof groups these calls into '+a.buckets+' ranges and checks both missing and excess arguments, including '+a.withSpreads+' calls with spreads.</p>'+
    '<p>There are '+fmt(a.owners)+' functions with checked calls. '+fmt(a.complete)+' have every ordinary call resolved. '+link('#p-calls','Argument proof')+' · '+link('calls.json','Call sites and declarations')+(other?' · '+link('comparison-calls.json','Comparison calls'):'')+'</p>'+
    '<div class="note"><p>This proof covers positional counts. It assumes TypeScript resolves the intended signature, tuple declarations hold and the room, view and tint tables supply their defined entries. A passed value can be undefined or have the wrong type. Runtime dispatch and argument values need separate checks. The '+a.imports+' dynamic imports are in the module analysis.</p></div>'+
    '<details class="panel"><summary>Inspect '+a.open+' ordinary calls with unresolved targets</summary><div class="body">'+table(['File','Owner','Source lines'],pending)+'</div></details>'+
    '<h3>Null and undefined values</h3><p>The '+link('receivers.html','receiver index')+' lists '+fmt(rec.sites)+' property, index, call and constructor operations. For '+fmt(rec.checked)+' operations in the program, the source itself ensures that the value receiving the operation is present when used. The '+link('#p-receiver-guards','proofs')+' cover '+fmt(rec.owners)+' of '+fmt(rec.withSites)+' functions with these operations, with all such operations covered in '+fmt(rec.complete)+' functions.</p>'+
    '<p>'+tab('branch',fmt(rl.branch)+' branch guards')+' · '+tab('optional',fmt(rl.optional)+' optional operations')+' · '+tab('initializer',fmt(rl.initializer)+' stable initializers')+' · '+tab('imported',fmt(rl.imported)+' imported definitions')+' · '+tab('namespace',fmt(rl.namespace)+' namespace imports')+' · '+tab('expression',fmt(rl.expression)+' expressions')+' · '+tab('definition',fmt(rl.definition)+' local definitions')+'</p>'+
    '<div class="note"><p>Presence alone cannot establish that a value is callable, has a field or holds a valid index. The checker assumes normal initialization and module linking. '+tab('typed',fmt(rl.typed)+' sites depend on type information alone')+'. The other categories include '+tab('nullable',fmt(rl.nullable)+' possibly absent values')+', '+tab('suffix',fmt(rl.suffix)+' intermediate values in optional chains')+', casts, broad types and uses of '+code('this')+'. These are open requirements in this analysis. A separate data or control proof can cover a particular case.</p></div>'+
    '<h3>Observed returns</h3><p>During page generation and controlled source replays, the '+link('observations.json','return probes')+' saw '+ret('observed',fmt(observed.functions)+' bodies')+' and '+fmt(observed.expressions)+' different expressions. In '+ret('allObserved',fmt(observed.entire)+' functions')+' every explicit return expression ran at least once. '+ret('unseen',fmt(report.source.functions-observed.functions)+' functions')+' recorded no entry. An observation tests the model. It does not prove the other paths.</p>'+
    table(['Input','Bodies entered','Evaluations','With a class restriction'],['render','replay'].map(key=>{const r=observed[key];return '<tr><td>'+(key==='render'?'Generated pages':'Other source replays')+'</td><td>'+fmt(r.bodies)+'</td><td>'+fmt(r.evaluated)+'</td><td>'+fmt(r.constrained)+'</td></tr>';}).join(''))+
    '<p>Every observed class was permitted by its return contract. The rows overlap. The checked page outputs match a clean build byte for byte. The other replays preserve the solver input and reported outcomes. Controlled environments include simulated graphics, network responses and storage denials.</p>'+
    '<h3>Static pages and station controls</h3><p>The '+link('#p-page-graph','route proof')+' covers all '+sites.pages+' generated HTML pages. Across distinct pages, '+sites.direct+' ordered pairs have a direct link and '+sites.twoSteps+' take two. These are markup paths. Browser navigation and visual availability require separate checks.</p>'+
    '<p>The '+link('pages.json','document ledger')+' records '+sites.links+' anchors, including '+sites.internal+' within the page set, '+sites.files+' to files and '+sites.external+' to external destinations. External content is unchecked. '+sites.requestOnly+' link names an image requested from the encoder. Image encoding and resource delivery are outside the proof.</p>'+
    '<p>The '+link('#p-station-load','station calculator')+' was checked against exact fractions at '+fmt(figures.settings)+' power settings and '+figures.curvePoints+' rotation settings. '+fmt(figures.pass)+' power settings satisfied all three budgets. Each of '+fmt(figures.checkedNumbers)+' values had absolute error below '+figures.absoluteErrorBelow+'. '+figures.roundToZero+' small positive margins printed as +0.0. '+link('figures.json.gz','Compressed calculator data')+'</p>'+
    '<p>The '+link('#p-instrument-listeners','input handlers')+' ran against controls from the rendered HTML. A separate checker compared '+fmt(ui.compared)+' fields, including chart position, warnings and spoken descriptions. The display showed '+fmt(ui.full)+' full bars, of which '+fmt(ui.red)+' indicated a deficit. A rounded percentage can look full while some capacity remains. '+link('instruments.json.gz','Display measurements')+'</p>'+
    '<p>The '+link('#p-inspector-load','inspector proof')+' checks cancellation at both waits. The event harness checked '+inspector.schedules+' close sequences, including '+inspector.late+' completions after a new session started, plus '+fmt(inspector.gestures)+' return gestures. A close takes effect when its handler runs. Transport, module loading and browser delivery are abstracted.</p>'+
    '<h3>How callers use results</h3><p>The '+link('uses.html','caller ledger')+' follows '+fmt(uses.sites)+' calls that resolve to a website implementation. For '+fmt(uses.empty)+' calls the only normal result is undefined. '+usage('ignored',fmt(uses.ignored)+' results are discarded')+' and '+usage('forwarded',fmt(uses.forwarded)+' are passed to a return expression')+' that allows them. Callbacks beyond these bodies can have other consumers.</p>'+
    '<p>Of '+fmt(uses.required)+' calls followed immediately by property access, destructuring, iteration, spreading or another invocation, '+fmt(uses.direct.linked)+' have a present result by dispatch. Another '+fmt(uses.direct.contract)+' need type contracts and '+uses.direct.existing+' have an earlier guard proof. The remaining '+uses.direct.open+' stay open.</p>'+
    '<p>Across immediate and local uses, '+fmt(uses.additional)+' more receiver operations have presence proofs. That count excludes '+uses.receivers.existing+' already covered by the earlier analysis. '+fmt(uses.receivers.linked)+' follow from function results, '+fmt(uses.receivers.contract)+' need contracts and '+fmt(uses.receivers.element)+' rely on the '+link('#p-control-element','flight element factory')+'. The verifier checks '+fmt(uses.references)+' receiver uses of '+fmt(uses.bindings)+' stable local results. '+usage('open','Inspect remaining requirements')+' · '+link('#p-result-use','Use proofs')+'</p>'+
    '<p>The '+link('#p-links','link handler')+' returns false only on decline. A separate replay compared this result with the actual host callback in '+fmt(linked.trials)+' cases. It requested a separate window for '+fmt(linked.external)+' declined nonempty links, with the browser call intercepted. Reader jumps, Back and accepted room changes leave the return value undefined.</p>'+
    '<h3>Sequence bounds</h3><p>The '+link('indices.html','index ledger')+' matches all '+fmt(ix.sites)+' bracket operations to the receiver inventory. It derives '+access('derived',fmt(ix.derived)+' in-range positions')+' from code and checks '+access('contract',fmt(ix.contract)+' more under explicit shape contracts')+'. It covers every bracket operation in '+fmt(ix.covered)+' of '+fmt(ix.owners)+' functions using brackets. Bounds apply to a sequence position. A slot may hold an undefined value.</p>'+
    '<p>For '+access('minimum',fmt(ix.minimum)+' more lookups')+', the proof gives the necessary and sufficient length. Establishing that length at the access is still open. The ledger also identifies '+access('dynamic',fmt(ix.dynamic)+' dynamic positions')+', '+access('record',fmt(ix.record)+' object keys')+' and '+access('unknown',fmt(ix.unknown)+' unknown types')+'.</p>'+
    '<p>'+link('#p-index-bounds','Inspect bound proofs')+' · '+link('indices.json','Index ledger')+(other?' · '+link('comparison-indices.json','Comparison bounds'):'')+'</p>'+
    '<p>'+link('receivers.json','Receiver ledger')+(other?' · '+link('comparison-receivers.json','Comparison receivers'):'')+' · '+fmt(rec.localLinks)+' symbol references matched the lexical ledger.</p>'+
    '<h3>Variable initialization</h3><p>Across '+fmt(l.bodies)+' functions and their modules, '+fmt(l.withEvidence)+' function bodies have at least one resolved reference. The proof checks whether a binding exists when accessed. A variable can hold '+code('undefined')+' after initialization. Its value and business logic need separate checks.</p>'+
    table(['Method','References','Guarantee'],kinds.map(([label,count,claim])=>'<tr><td>'+label+'</td><td>'+fmt(count)+'</td><td>'+claim+'</td></tr>').join(''))+
    '<p>The runner checked '+fmt(l.references)+' lexical references, including '+fmt(l.writes)+' writes, with '+fmt(l.exposures)+' additional records describing how callbacks become available. No resolved write reassigns a constant. '+link('#p-lexical','See the initialization proof')+' · '+link('lexical.tsv','Reference ledger')+'</p>'+
    '<div class="note"><p>The scope is same-file references resolved by TypeScript to parameters, block-scoped variables and catch bindings. The proof assumes normal module dependency order, standard timers and observers, and ordinary Set registration. It checks that the station stores its callbacks and tracks their first possible use. Imports, properties, class bindings, reflective access, unbound names, runtime libraries and arbitrary replacement implementations have no initialization guarantee here.</p></div>'+
    '<h3>Module dependencies</h3><p>Each of the '+graph.static+' internal static imports lowers the assigned rank. This rules out a static cycle and bounds chain length by '+graph.height+'. The '+graph.dynamic+' dynamic imports are separate. '+
    (graph.cycleMembers.length?'Including them creates a cycle involving '+graph.cycleMembers.map(code).join(' and ')+'. ':'')+link('#p-imports','Check the graph proof')+'</p>'+
    '<details class="panel"><summary>Inspect all '+graph.files+' source modules</summary><div class="body">'+table(['File','Rank','Static dependencies','Dynamic targets'],sourceRows)+'</div></details>'+
    '<h3>Checks against actual method execution</h3><p>In addition to the solver proofs, the harness compared '+fmt(executions)+' room taps with expected actions. It exercised '+fmt(pick.rays)+' hit decisions, '+fmt(pick.rectangles)+' screen rectangles, '+fmt(pick.tours)+' tour orderings and '+fmt(pick.steps)+' forward and backward steps.</p>'+
    '<p>Using the site’s Three.js geometry and cameras, all '+geometry.focused+' focused rays hit the expected door across '+geometry.dimensions.length+' viewport sizes. '+geometry.initialOnScreen+' of '+geometry.doorViews+' initial door centers were on screen. The hit tests isolate the door meshes. The '+link('#routes','static clearance proof')+' checks the complete room geometry separately. All '+fmt(camera.rays)+' rays projected back to the original screen coordinates within 10⁻¹⁰ across '+camera.matrixChecks+' crop configurations.</p>'+
    '<p>Recorded renderer calls matched '+fmt(renderPasses.draws)+' combinations of viewing and lighting settings and '+fmt(renderPasses.presentations)+' canvas and timing cases. The proof covers the choice and order of calls. GPU behavior is outside its scope.</p>'+
    '<p>The '+link('#p-station-setup','station harness')+' constructed the real station with '+fmt(api.settings)+' settings, then exercised '+api.pairs+' ordered room pairs and '+api.focuses+' focus changes. It checked '+api.sound+' sound positions and '+api.lightFrames+' light-frame commands, half with injected update failures. Room I/O and GPU methods use controlled substitutes.</p>'+
    '<p>The '+link('#p-pick-allocation','identity proof')+' covers all '+objects.sites.length+' insertion sites. The harness built '+objects.replay.identities+' different picks and checked '+fmt(objects.replay.poses)+' poses, '+fmt(objects.replay.inspections)+' exhibit movements and '+fmt(objects.replay.replacements)+' replacement '+link('#p-room-read','book requests')+' using the Writing terminal mesh. A wrong book appeared first in '+fmt(objects.replay.mismatches)+' trials. Drone and reader availability are controlled inputs.</p>'+
    '<p>At '+projected.lobbyViews+' viewport sizes, the '+link('#p-lobby-camera','Lobby camera')+' projected '+fmt(projected.projectedPoints)+' points sampled from the model envelopes. The '+link('#p-route-camera','Experience checks')+' cover '+projected.routeViews+' views. The '+link('#p-station-frustum','projection proof')+' uses analytical bounds and exact arithmetic. It excludes decorative shader effects and floating-point roundoff.</p>'+
    '<p>The '+link('#p-flight-camera','flight camera')+' has positive depth at the six pins at rest and at each selected hatch throughout approach, under the stated '+link('#p-flight-frame','frame limits')+'. In '+fmt(flight.projections)+' native projections, the largest normalized difference from multiplying the packed Float32 matrix was at most '+flight.maxError+'. That measurement describes the replay cases only.</p>'+
    '<p>The '+link('#p-input-lifetime','input harness')+' used native event targets with a controlled clock. Checks included '+fmt(input.disconnects)+' disconnections, '+fmt(input.drags)+' drag cases, '+fmt(input.wheels)+' wheel cases and '+fmt(input.taps)+' tap cases.</p>'+
    '<p>The '+link('#p-station-frame','frame model')+' agreed with '+fmt(frame.runs)+' JavaScript runs including '+frame.failures+' injected failures. The harness compared all '+frame.statements+' statements and '+frame.sides+' branch outcomes. It checked the '+fmt(frame.entryCases)+' combinations of the 13 entry conditions and used additional cases for later rendering decisions.</p>'+
    '<p>The quality controller and an instrumented copy agreed on '+fmt(governor.decisions)+' operations, including '+fmt(governor.probes)+' boundary probes. They took '+governor.sides+' of '+governor.possible+' outcomes in the recorded conditions. The two missing outcomes require an absent queue head. The '+link('#p-window-density','queue invariant')+' excludes these under ordinary array behavior and exclusive controller ownership. Separate checks exercised '+fmt(storage.roundTrips)+' saved modes and '+fmt(storage.endpoints)+' four-decimal scale boundaries and clipping cases.</p>'+
    '<p>Three.js loaded all '+preview.rooms.length+' original rooms and their compact '+link('#p-glb-skeleton','material previews')+' with matching hierarchies, material names and attribute layouts. The '+link('#p-glb-ranges','header reader')+' replay used four response strategies per room, '+preview.rejections+' rejection cases and '+fmt(preview.copies)+' byte copies across every partition of an eight-byte array.</p>'+
    '<p>The '+link('#p-program-evict','shader program cache')+' matched an independent ordered-list model across '+fmt(cache.transitions)+' transitions from '+cache.configurations+' three-key configurations. Additional checks cover '+cache.generators+' generator layouts and the actual '+cache.cap+'-key cap. The symbolic bound allows other capacities.</p>'+
    '<h3>From the packer to room materials</h3>'+
    '<p>The '+link('#p-texture-manifests','packed-job table')+' covers '+fmt(totals.jobs)+' jobs in all six rooms, each with three sky settings and both reflection modes. All '+pack.runs.length+' executions used the raw room models and the site’s material builders. The '+fmt(totals.calls)+' material requests matched '+fmt(totals.predictions)+' distinct predictions across the runs. Repeated requests share the cached texture.</p>'+
    '<p>Controlled buffers identify each file and mip level through '+fmt(totals.decodes)+' decoder calls. The '+sourceLink('tools/pack.py',39,82,'packing functions')+' have '+fmt(totals.spans)+' spans across '+totals.files+' fixture bundles. The audit compares the complete index and bundled bytes with a separate Python replay. These experiments stop at the decoder interface. They use synthetic bytes and a recorded graphics context.</p>'+
    '<p>The '+link('#p-phase-sky','phase proofs')+' check circular and stabilized interpolation, including negative angles. The replay exercised '+fmt(phases.reads)+' clock reads. The '+link('#p-phase-hold','chandelier hold')+' used '+fmt(phases.twoLayerFixture.settlements)+' synthetic layer states because the six raw manifests omit that feature. Three.js tests checked '+fmt(ranks.checks)+' '+link('#p-texture-focus-ranks','priority assignments')+' across '+fmt(ranks.views)+' view and exhibit combinations.</p>'+
    '<p>The '+link('#p-mip-dim','dimension checks')+' use 32-bit shifts. The '+link('#p-mip-layout','layout proofs')+' cover the 80-byte header, the index, optional metadata, '+link('#p-mip-basis','2D BasisLZ descriptor groups')+' and each retained payload under the listed size assumptions. Replaying '+fmt(mip.valid)+' synthetic rewrites checked '+fmt(mip.payloads)+' payloads, plus '+fmt(mip.rejected)+' bad counts or truncated prefixes.</p>'+
    '<p>The '+link('#p-room-frame','room update')+' ran '+fmt(roomFrame.operations)+' schedules with '+fmt(roomFrame.exceptions)+' injected failures. The '+link('#p-room-sky','sky selection')+' replay checked '+fmt(fallback.choices)+' availability and weight combinations. A separate synthetic three-angle fixture exercised '+fmt(fallback.fixtures)+' '+link('#p-room-chandelier','lighting choices')+'.</p>'+
    '<p>The '+link('#p-sun-kernel','shadow shader proof')+' checks the weight sum and sample bounds. The cache harness exercised '+fmt(sunlight.calls)+' calls. The '+link('#p-cube-tiles','cube layout')+' replay checked '+fmt(cube.pairs)+' tile pairs across '+cube.cases+' atlas layouts. The reflection controls checked '+fmt(definitions.samples)+' '+link('#p-reflection-features','shader configurations')+'.</p>'+
    '<p>The '+link('#p-mirror-scan','mirror proofs')+' cover the box scan, '+link('#p-mirror-crossing','edge crossings')+', '+link('#p-mirror-envelope','perspective division')+' and '+link('#p-mirror-pixels','pixel rounding')+'. An independent triangle clipper checked '+fmt(mirror.checks)+' projected polygon vertices across '+fmt(mirror.views)+' camera and viewport combinations. The '+link('#p-mirror-state','mirror pass')+' restored visibility and uniforms after '+fmt(mirror.failed)+' injected failures. This measures no GPU pixels.</p>'+
    '<p>The '+link('#p-texture-rows','upload caller')+' preserves the byte view for each valid uniform band. A controlled WebGL interface checked '+fmt(gpu.bands)+' bands in '+fmt(gpu.sets)+' configurations, and '+link('#p-texture-layer-bytes','array assembly')+' matched independently packed data for '+fmt(array.levels)+' mip levels across '+array.orders+' upload orders and formats.</p>'+
    '<p>Across '+fmt(refines.runs)+' real '+link('#p-texture-refine','refinement workers')+', the harness injected '+fmt(refines.failures)+' failures and '+fmt(refines.closed)+' shutdowns. It checked which texture was installed, outstanding queues and disposal events. '+fmt(refines.worker)+' additional '+link('#p-texture-work','deferred jobs')+' used controlled download results. These runs use Three.js with a simulated graphics context.</p>'+
    '<p>Texture checks exercised '+fmt(tests.planning)+' refinement plans, '+fmt(tests.dispatch)+' dispatch cases, '+tests.ticks+' frame decisions and '+(tests.waiting+tests.read)+' upload waits and texture reads. These use the original methods with simulated browser and graphics dependencies.</p>'+
    (other?'<p>Comparison revision '+code(report.secondary.ref.slice(0,12))+' has '+fmt(other.references)+' lexical references and '+other.open+' unresolved cases in this analysis. '+link('comparison-lexical.tsv','Comparison ledger')+'</p>':'');
}
function coverage(cov,report) {
  const reference=references(report);
  const sorted=cov.groups.filter(g=>g.selected).sort((a,b)=>Number(b.whole)-Number(a.whole)||a.path.localeCompare(b.path));
  const group=g=>{
    const n=g.counts,formal=n.body+n.control,partial=n.guard+n.sample;
    const file=h(g.path);
    const visible=g.functions.map(c=>{
      const steps=c.ledger?'<details class="used"><summary>'+c.statements+' statements · '+c.branches.length+' decisions</summary>'+
        c.ledger.map(l=>'<div class="small">'+code('L'+l.line)+' '+h(l.effect??l.kind)+' '+code(l.pc)+' '+reference(c.id,l.reachedBy,'Reachability check')+'</div>').join('')+'</details>':'';
      const effects=c.direct?.map(w=>code(w.key)+' L'+w.line).join(' · ')??'No direct writes or named references to tracked state were found.';
      const l=c.lexical, refs=l.direct+l.closure+l.deferred;
      const calls=c.calls?'<br>'+link('#p-calls',c.calls.resolved+' calls checked')+(c.calls.open?' · '+c.calls.open+' unresolved':'')+
        (c.calls.imports?' · '+c.calls.imports+' dynamic imports':''):'';
      const indexes=c.indices?'<br>'+link('indices.html#owner='+c.owner,c.indices.derived+' source bounds, '+c.indices.contract+' conditional, '+c.indices.sites+' bracket operations'):'';
      const receivers=c.receivers?'<br>'+link('receivers.html#owner='+c.owner,c.receivers.checked+' of '+c.receivers.sites+' receivers proved present'):'';
      const exit=reference(c.exit.id,c.exit.goal,exitNames[c.exit.policy])+' · '+code('f'+c.owner)+' · '+link('returns.html#owner='+c.owner,'Return values');
      const safety=refs?link('#p-lexical',refs+' lexical reference'+(refs===1?'':'s'))+' · '+l.direct+' direct and '+(l.closure+l.deferred)+' captured':'No resolved local references in this body';
      return '<tr><td>'+code(c.name)+'<br><span class="small">'+sourceLink(g.path,c.line,c.end)+'</span></td><td>'+badge(scopeNames[c.scope],['body','control'].includes(c.scope)?'good':'')+
        (c.id?'<br>'+link('#p-'+c.id,c.id):'')+'</td><td>'+exit+'<br>'+(c.notes?h(c.notes)+'<br>':'')+steps+'<span class="small">'+safety+calls+receivers+indexes+'<br>'+link('#p-isolation','Direct-writer scan')+' · '+effects+'</span></td></tr>';
    }).join('');
    return '<details class="panel fnGroup"><summary><b>'+file+'</b><span>'+formal+' symbolic · '+n.finite+' finite · '+n.shape+' structural · '+partial+' partial · '+n.none+' outside</span></summary>'+
      '<div class="body">'+table(['Function','Evidence','Scope and assumptions'],visible)+'</div></details>';
  };
  const rows=sorted.map(group).join('');
  const additional=cov.groups.filter(g=>!g.selected&&g.count);
  const remaining='<details class="others" id="others"><summary>Show '+additional.length+' other files covered by program-wide proofs</summary>'+
    additional.map(group).join('')+'</details>';
  const groups=cov.groups.filter(g=>g.whole);
  const sum=k=>groups.reduce((s,g)=>s+g.counts[k],0);
  const summary='<p>The '+groups.length+' selected modules contain '+cov.requiredCount+' function bodies. The inventory records '+
    sum('body')+' symbolic return or state checks, '+sum('control')+' control-flow checks, '+sum('finite')+' finite-domain checks and '+sum('shape')+' structural checks. The runner rejects an unaccounted function in these modules.</p>';
  const flows=sorted.flatMap(g=>g.functions).filter(fn=>fn.ledger);
  const n=cov.progress;
  return '<p>Every function has an exit contract. In addition, '+fmt(n.body+n.control)+' functions have a dedicated symbolic result or control-flow proof. Another '+n.finite+' have finite cases, '+n.shape+' have structural checks, '+(n.guard+n.sample)+' have partial checks and '+fmt(n.none)+' are outside the detailed proofs. The first link in each scope cell opens the exit claim. Use the adjacent function ID in the SMT file to find its formula.</p>'+
    summary+'<div class="note"><p>A symbolic result translates returned values or state updates. A control-flow proof follows statement paths for specified effects and treats external operations as contracts. Finite cases cover a stated set of inputs. Structural checks recognize a specific source shape. Each nested callback has its own entry.</p>'+
    '<p>For '+flows.length+' functions, the statement interpreter recorded '+fmt(flows.reduce((s,x)=>s+x.statements,0))+' statements. Each entry links to a satisfiable path condition. Nested callbacks have separate scopes. The remaining functions use other translation or finite execution methods.</p></div>'+
    '<label class="filter">Find a file or function <input id="functions" type="search" placeholder="Try enterRoom or pump"></label>'+rows+remaining+
    '<p class="small">'+link('coverage.json','Full inventory and statement ledgers')+' includes all production files, including modules with no function bodies.</p>';
}
function findings(r) {
  const issue=r.current.exception, candidate=r.comparison?.exception;
  const late=r.theories.find(t=>t.id==='assembly').facts;
  const shader=r.theories.find(t=>t.id==='warm-room').facts;
  const quality=r.theories.find(t=>t.id==='quality-floor').facts, flow=quality.trace;
  const chart=r.theories.find(t=>t.id==='reflection-chart').facts;
  const environment=r.theories.find(t=>t.id==='reflection-probe').facts;
  const shadow=r.theories.find(t=>t.id==='room-prepass').facts;
  const split=r.theories.find(t=>t.id==='texture-split').facts.late;
  const labels=r.theories.find(t=>t.id==='pin-width').facts,measured=labels.pin;
  const shelf=r.theories.find(t=>t.id==='book-slots').facts;
  const reproduction=issue.outcome==='counterexample';
  const show=events=>events.map(([kind,id,attempt])=>'<li><span>'+h(attempt)+'</span> '+h(kind)+' '+h(id??'')+'</li>').join('');
  const name=reproduction?'Cancelled warm-up can leave the engine locked':'Recovery handler detected in the supplied source';
  const recorded=r.theories.filter(t=>t.results.some(g=>g.kind==='defect')).map(t=>t.id);
  const faultCard=(id,word,title,text,links)=>recorded.includes(id)?'<article class="finding">'+badge(word,'risk')+'<h3>'+h(title)+'</h3>'+
    text(r.theories.find(t=>t.id===id).facts)+'<p>'+[link('#p-'+id,'Inspect the proof'),...links].join(' · ')+'</p></article>':'';
  const visitors=
    faultCard('opn-loss','Seen in browsers','A lost graphics context can reopen the station over its failure page',f=>{
      const looks=f.rows['lost after the page layer, a section, room ready'].looks;
      return '<p>The browser can take the graphics context away while the first room loads. The page then changes to the standard page with the notice that the station did not load. On an address with a section, such as '+code('/experience/#skills')+', the station opens over this page once the room is ready, and the button “2D view” is missing.</p>'+
        '<p class="sequence">'+looks.map(l=>l.mode!=='station'?badge(l.note?'Failure notice':'Standard page'):!l.lifted?badge('Station loads'):badge(l.way?'Station opens':'Station opens without 2D view',l.way?'':'risk')).join(' → ')+'</p>'+
        '<p>The replay runs the real shell, page layer and start script with stand-ins for the engine. It loses the context before and after the page layer is drawn, and both runs end in the same way. On an address without a section the failure notice stays. Seen in Chromium 159 and Firefox 159.</p>';
    },[sourceLink('src/main.js',56,61,'Lost context'),sourceLink('src/app/shell/boot.ts',372,376,'Opening of the station')])+
    faultCard('fst-back','Seen in browsers','Back can lose the focus after a link was opened in a new tab',f=>{
      const [clean,...others]=f.rows,lost=others.filter(row=>!row[3]);
      return '<p>On an address with '+code('?view=read')+', a click adds this query to the link, also a click that only opens a new tab. When the keyboard follows the same link later, the page saves the changed address. After Back the link has its original address again. The two do not match, so the focus does not return to the link.</p>'+
        '<p>The replay runs the real click and return code on a small model of a page. Without an earlier click Back finds the link. After each of '+lost.length+' kinds of earlier click, such as Ctrl, Shift or the middle button, the page saved '+code(lost[0][2])+' for a link with the address '+code(clean[2])+'. A visitor with a stored choice of the view does not meet this. Seen in Chromium 159, Firefox 159 and WebKit 27.2.</p>';
    },[sourceLink('src/content/reader.js',25,28,'Click'),sourceLink('src/content/reading-place.ts',30,34,'Saved address'),sourceLink('src/content/reading-place.ts',44,46,'Comparison after Back')])+
    faultCard('agt-connect','Seen with a stand-in','A failed start of the agent bridge takes the whole station down',f=>{
      const broken=f.starts.filter(([,said])=>said.length);
      return '<p>The bridge offers its tools to a browser that has the function '+code('registerTool')+'. When this function throws or gives no promise, the start of the bridge fails. Its loader handles a failed download but not a failed start, so the station changes to its failure page.</p>'+
        '<p>The replay runs the real bridge and UI SDK with '+f.starts.length+' answers of the browser. A promise leaves the station open, also a refused one. The other '+broken.length+' answers, no result and an error, end the station. Chrome gives a promise from version 151. Seen in Chromium 159 and Firefox 159 with a stand-in for the function.</p>';
    },[sourceLink('src/app/agent/later.ts',20,22,'Start of the bridge'),sourceLink('src/app/ui/Agent.tsx',98,98,'Tools of the browser')]);
  const resources='<div class="paired">'+
    faultCard('exterior-cast','Injected shadow failure','A failed depth draw can leave the wrong material on the station model',()=>
      '<p>The view from orbit stores the pose before it draws the shadow of the model. When this draw throws, the depth material stays on the scene and the depth texture stays the target. A second call with the same pose is then skipped. The proof selects this one failure. It does not show that a graphics driver causes it.</p>',
    [sourceLink('src/station/surface.ts',22,36,'Shadow of the model')])+
    faultCard('fx-release','No visible effect','The reading panel releases one of its meshes twice',f=>
      '<p>The reader releases the mesh of its opening effect but leaves it on the panel. The release of the room finds it again, so its geometry was released '+f.compiled.flowGeometry+' times and its material was retired '+f.compiled.flowRetired+' times. When the program library holds the material, the second time does nothing. Otherwise it repeats a plain release.</p>',
    [sourceLink('src/engine/reader3d.ts',256,256,'Release of the reader'),sourceLink('src/engine/room/index.ts',132,132,'Release of the room')])+'</div>';
  const page=visitors+'<article class="finding"><div>'+badge(reproduction?'Reproduced in source':'Recovered',reproduction?'risk':'good')+'</div><h3>'+h(name)+'</h3>'+
    '<p>The harness starts Projects, waits for model loading, navigates to Contact and throws inside the first room update during warm-up. It executes the actual shell, entry and warm-up functions with a stubbed renderer. This is fault injection, with no observed production incident.</p>'+
    (reproduction?'<p>The engine retains Projects and its busy flag. The shell attempts to land in Contact twice without loading it. The harness stops before the fourth engine call. The proposal disposes of the failed room, releases the lock and preserves active error reporting.</p>':'')+
    '<div class="traces"><div><h4>Supplied source</h4><ol>'+show(issue.trace)+'</ol></div>'+
    (candidate?'<div><h4>Proposed handler · in memory</h4><ol>'+show(candidate.trace)+'</ol></div>':'')+
    '</div><p>'+link('#p-'+(reproduction?'entry':'entry-fixed'),'Inspect the engine obligations')+'</p></article>'+
    '<article class="finding">'+badge('Measured in Edge','risk')+'<h3>The inspector uses a button’s minimum width to place a wider label</h3>'+
    '<p>In a 320 × 568 viewport, A02 was '+measured.w+' pixels wide. Its center lay '+measured.x+' pixels from the left edge. With the computed '+measured.minimum+' minimum, the placement routine reserved seven pixels. The rendered gap was '+measured.gap+' pixels. All six buttons were still inside the screen. The finding concerns their clearance.</p>'+
    '<p>The proof covers clipping, pairwise separation, cost and the fallback grid with the supplied sizes. The replay checked '+fmt(labels.simulation.labels)+' labels in '+fmt(labels.simulation.frames)+' projected views. It matched all six centers in this Edge '+h(labels.browser)+' capture. Other browsers and font metrics can change the actual widths.</p>'+
    '<p>'+link('inspector.png','Edge screenshot')+' · '+link('#p-pin-width','Margin proof')+' · '+link('#p-pin-consider','Placement proof')+' · '+sourceLink('src/station/orbit.ts',304,318,'Resize callback')+' · '+sourceLink('src/station/viewer.css',20,24,'Button padding')+' · '+sourceLink('src/station/viewer.css',118,125,'Narrow layout')+'</p></article>'+
    '<article class="finding"><div>'+badge('Reproduced in source','risk')+'</div><h3>A pending download can overwrite a failed room status</h3>'+
    '<p>In About, the eyepiece import takes place after texture prediction and before the cleanup block for texture completion. A forced import rejection leaves a live manager. A single simulated download then finishes and the room store moves from failed back to loading.</p>'+
    '<p class="sequence">'+late.updates.map(([name,fraction])=>badge(name+' '+Math.round(100*fraction)+'%',name==='failed'?'risk':'')).join(' → ')+'</p>'+
    '<p>The replay uses the real entry, assembly, fetch, progress and store functions with mocked scene dependencies. The status change is observed in the store. An on-screen symptom or production incident has not been established. The warm-up proposal addresses the separate lock failure.</p>'+
    '<p>'+link('#p-assembly','Inspect the loader obligations')+' · '+link('#p-progress','Inspect the progress contract')+'</p></article>'+
    '<article class="finding">'+badge('Reproduced in source','risk')+'<h3>The station can keep saving a quality change it immediately undoes</h3>'+
    '<p>At '+flow.width+' × '+flow.height+' and device ratio '+flow.dpr+', a simulated '+flow.interval+' ms per frame drove the scale to '+flow.min+'. The governor rounded this to 0.439. The station clamped it back to '+flow.min+' and reset the timer. Across '+flow.frames+' frames, '+flow.stableWrites+' of '+flow.writes+' writes left tier, effects and rendered scale unchanged. A 1920 × 1080 control with the same timing had '+flow.controlWrites+' redundant writes.</p>'+
    '<p>The harness uses the site’s Governor, station update branch, scale functions and settings adapter with an in-memory store and a recorded renderer. Of '+fmt(quality.tested)+' grid values for the minimum, '+fmt(quality.actual)+' produced an unchanged effective scale after an overload at that floor. This count includes '+quality.extraTies+' floating-point boundary cases. It does not estimate the fraction of affected visitors.</p>'+
    '<p>'+link('#p-quality-floor','See the counterexample')+' · '+sourceLink('src/engine/governor.ts',458,511,'Rounding and downgrade')+' · '+sourceLink('src/engine/station.ts',554,560,'Scale, reset and save')+'</p></article>'+
    '<article class="finding">'+badge('Injected shader failure','risk')+'<h3>Background preparation can skip cleanup of two temporary resources</h3>'+
    '<p>When optional background loading reaches Writing, a failed cubemap conversion exits before the local cube target is disposed of or the environment generator is retired. The outer scene cleanup still runs. In the failing replay the code acquired '+shader.conversion.cube+' cube, disposed of '+shader.conversion.released+' and made '+shader.conversion.retired+' generator retirement calls.</p>'+
    '<p>The replay runs the original shader warm-up with a native Three.js cube and a controlled generator that throws. It establishes the missing calls. No GPU memory usage was measured. '+link('#p-warm-room','Inspect the cleanup proof')+' · '+sourceLink('src/engine/room/warm.ts',134,149,'Source')+'</p></article>'+
    '<article class="finding">'+badge('Injected shadow failure','risk')+'<h3>Shadow rendering can leave the wrong material on the whole scene</h3>'+
    '<p>In Lobby, Writing, About and Contact, a throw during target binding or drawing left automatic color clearing disabled and the material override active. The test reproduced this in '+shadow.attempts+' calls through the station base pass. A normal shadow pass clears both settings. The separate live-reflection callback restores its incoming state on every modeled draw failure.</p>'+
    '<p>'+sourceLink('src/engine/room/frame.ts',77,101,'Renderer state changes')+' · '+link('#p-room-prepass','Shadow pass')+' · '+link('#p-room-capture','Reflection cleanup')+'</p></article>'+
    '<div class="paired"><article class="finding">'+badge('Injected probe failure','risk')+'<h3>Failed lighting setup skips atlas disposal</h3><p>In Writing and Contact, '+environment.unclaimed+' injected failures returned no atlas and emitted no target disposal. A throw during drawing still retired the geometry and material and restored the prior target. The check tracks ownership and disposal events, without measuring graphics memory.</p><p>'+link('#p-reflection-probe','Probe proof')+' · '+sourceLink('src/engine/reflections.ts',138,173,'Lighting atlas')+'</p></article>'+
    '<article class="finding">'+badge('Injected chart failure','risk')+'<h3>The route-map pass can leave the background black</h3><p>On eight Experience viewports a failed bind or draw left the scene background and shared pixel scale changed in all '+chart.dirty+' failure cases. All '+chart.restored+' successful draws restored them.</p><p>'+link('#p-reflection-chart','Chart proof')+' · '+sourceLink('src/engine/reflections.ts',198,210,'Chart draw')+'</p></article></div>'+resources+
    '<article class="finding">'+badge('Unlit drone fixture','risk')+'<h3>A fallback cube draw can leave a drone hidden</h3><p>Forcing the unlit fallback and throwing on each of the '+shadow.hidden+' cube faces left the drone invisible, without releasing the temporary cube or retiring the generator. The six room plans provide lighting probes. After successful probe setup the Writing drone skips this fallback.</p><p>'+link('#p-room-light','Failure path')+' · '+link('#p-room-illumination','Packed-room exclusion')+' · '+sourceLink('src/engine/room/index.ts',149,156,'Lighting setup')+'</p></article>'+
    '<article class="finding">'+badge('Synthetic model','risk')+'<h3>A valid header can hide an unreadable model</h3><p>The compressed file helper rejected all 96 single-bit changes to a valid header. It accepted a 20-byte buffer with a valid magic number, version and length. The 3D parser rejected the truncated first chunk. No request for the original model occurred in this case. The actual exterior model passed the download check.</p><p>'+link('#p-model-gzip','Header proof')+' · '+link('#p-model-fallback','Download proof')+' · '+sourceLink('src/glb.ts',2,23,'Model loader')+'</p></article>'+
    '<article class="finding">'+badge('Legacy loading','risk')+'<h3>A late decoder can put a split texture back in the queue</h3><p>With an earlier split-file format the callback released its decoded texture after disposal, restored a '+split.bytes+'-byte test buffer and queued '+split.queued+' tail job. Both revisions of the current packer remove the legacy fields and emit no head files for the six rooms.</p><p>'+link('#p-texture-split','Inspect the cancellation case')+' · '+sourceLink('src/engine/room/textures.ts',318,325,'Decode callback')+' · '+sourceLink('tools/pack.py',316,318,'Packing rules')+'</p></article>'+
    '<div class="paired"><article class="finding">'+badge('Store boundary','risk')+'<h3>Unequal records can compare equal</h3><p>'+code('{left: undefined}')+' compared with '+code('{right: 1}')+' gives true. Reversing the inputs gives false. The actual store retains its old value without notifying anyone. The comparison walks only the left keys.</p><p>Changing a required scalar room ID or status still triggers the update path on ordinary room records. '+link('#p-same','Inspect the comparison proof')+'</p></article>'+
    '<article class="finding">'+badge('Synthetic layout','risk')+'<h3>A fractional endpoint can lose a byte</h3><p>At height 28 with 488 bytes, seven block rows produce an endpoint of '+code('487.99999999999994')+'. The actual subarray sends 487 bytes.</p><p>The example cannot satisfy the equal block-row size contract. No shipped texture failure has been demonstrated. '+link('#p-fractional','Inspect the rounding proof')+'</p></article></div>'+
    '<div class="paired"><article class="finding">'+badge('Synthetic shelf','risk')+'<h3>A zero-slot shelf stores the book outside the array indices</h3><p>With a drone, no slots and one requested book, '+code('roomVolumes')+' stores the book under '+code(shelf.zeroSlot.property)+' and the list length remains '+shelf.zeroSlot.length+'. The supplied Writing room has five slots. All six manifests satisfy the positive capacity requirement for a drone.</p><p>'+link('#p-book-slots','Inspect the shelf proof')+'</p></article>'+
    '<article class="finding">'+badge('Synthetic stop','risk')+'<h3>A fractional stop can invalidate the angle</h3><p>The Experience controller accepts '+code('turn.to(1.5, true)')+' on the four-stop map. Accessing a missing fractional index produces '+code('NaN')+'. The supplied stations have integral indexes. This trace uses a direct call with an invalid argument.</p><p>'+link('#p-turn-input','Inspect the stop-index check')+'</p></article></div>';
  const hidden=recorded.filter(id=>!page.includes('href="#p-'+id+'"'));
  if(hidden.length)throw Error('The report has no card for the recorded fault in '+hidden.join(', '));
  return page;
}
function reachability(r) {
  const graph=r.navigation;
  const content=r.theories.find(t=>t.id==='room-catalogue').facts;
  const spin=r.theories.find(t=>t.id==='turn-stops').facts;
  const mesh=r.theories.find(t=>t.id==='mesh-buffers').facts;
  const modelRows=mesh.rooms.map(m=>'<tr><td>'+h(m.id)+'</td><td>'+fmt(m.bytes)+'</td><td>'+fmt(m.accessors)+'</td><td>'+fmt(m.vertices)+'</td><td>'+fmt(m.triangles)+'</td><td>'+m.doors.length+'</td></tr>').join('');
  const cells=graph.rooms.map((item,i)=>'<tr><td>'+h(item.name)+'</td>'+graph.rooms.map((_,j)=>{
    const n=graph.distance[i][j];
    return '<td class="steps s'+n+'">'+n+'</td>';
  }).join('')+'</tr>').join('');
  const stats=r.current.replay;
  const direct=r.theories.find(t=>t.id==='entry'||t.id==='entry-fixed').facts;
  return table(['From / To',...graph.rooms.map(x=>x.name)],cells)+
    '<p>Each count is the shortest route in the advertised lobby and return-door graph. A room reaches itself in zero moves. All '+graph.directedPairs+' ordered pairs have a route within two choices. '+link('#p-door-poses','Camera and hit-box checks')+' cover all '+graph.doors+' doors in the six source manifests, to the nearest millionth of a world unit.</p>'+
    '<h3>Static clearance to each focused door</h3>'+
    table(['Raw room','Bytes','Accessors','Draw vertices','Triangles','Views'],modelRows)+
    '<p>Every point on every focused camera-to-target segment clears every triangle in its original room by more than 1/128 of a scene unit. The checker validates '+fmt(mesh.stats.tests)+' separating planes. '+fmt(mesh.stats.oblique)+' need an oblique axis. Integer arithmetic verifies the margin using the exact stored coordinates. The proof covers the static GLB geometry at focus. It excludes runtime additions, animation, repacking and the view during travel.</p>'+
    '<p>The scanner checks all '+fmt(mesh.stats.uniqueIndices)+' index values and '+fmt(mesh.stats.floatValues)+' floating-point components. '+link('#p-mesh-buffers','Storage bounds')+' · '+link('#p-mesh-indices','Vertex lookup')+' · '+link('#p-sight-lines','Segment separation')+' · '+link('#p-sight-clearance','Displacement bound')+' · '+link('meshes.json','Geometry certificate')+'</p>'+
    '<h3>Content and transfers</h3>'+
    '<p>The room adapter ran on all '+fmt(content.subsets)+' subsets of the '+content.projects+' source projects. It filled up to '+content.exhibits+' exhibits without duplicates. The '+content.posts+' posts fit the '+content.capacity+' book slots, and all '+content.stops+' timeline stops have the intended entry URLs. '+link('#p-room-catalogue','Inspect the content checks')+'</p>'+
    '<p>The '+link('#p-turn-stops','Experience controller')+' passed '+spin.changes+' stop changes, '+spin.steps+' forward and backward steps and '+fmt(spin.flings)+' releases on these coordinates. The sampled releases settled within '+spin.longest+' simulated seconds. The '+link('#p-turn-animation','transition proof')+' covers the release and landing conditions, with no universal time bound.</p>'+
    '<p>The source harness replayed '+fmt(stats.edges)+' transitions across '+fmt(stats.states)+' projected states. It compared '+stats.patterns+' distinct equality patterns against the symbolic transition relation for the supplied code. The comparison is exhaustive over the stated projection, with simulated load and warm-up promises. Actual rendering and browser scheduling remain outside the projection.</p>'+
    '<p>A separate check executed the actual '+code('enter')+' body '+fmt(direct.executions)+' times. It compared all six possible rooms and an invalid destination, both motion and software settings, the entry lock, cancellation and failure stages, and the rescaling decision. The verifier compressed the observed results into '+fmt(direct.classes)+' input classes and proved agreement on '+direct.fields.length+' output fields. The checks include an injected rejection from the pre-warm wait, a stronger fault assumption than the ordinary timeout behavior.</p>'+
    '<p>Once accepted routes stop changing, at most six modeled completions remain before rest or the failure handler, if every suspended operation resumes. The current-source guarantee assumes warm-up returns normally. External shutdown, reentrant callbacks and late progress notifications are excluded.</p>';
}
export function render(report,cov,verification){
  const s=report.source, a=report.original, c=report.alternate, other=report.secondary, audit=verification.independent;
  const writers=report.theories.find(t=>t.id==='isolation').facts;
  const writerRows=writers.writes.map(w=>'<tr><td>'+code(w.key)+'</td><td>'+h(w.name)+'</td><td>'+h(w.path)+' '+sourceLink(w.path,w.line)+'</td></tr>').join('');
  const mutantRows=report.mutations.map(m=>'<tr><td>'+h(m.title)+'<br>'+link('smt/'+m.id+'.smt2','Open counterexample query')+'</td><td>'+link('#p-'+m.theory,m.property)+'</td><td>'+code(m.after)+'</td></tr>').join('');
  const controls='<div class="controls"><label>Search claims <input id="queryClaims" type="search" placeholder="Try cancellation or URL"></label><label>Show <select id="kind"><option value="">All outcomes</option><option value="property">Proved properties</option><option value="witness">Reachability witnesses</option><option value="branch">Control-flow branches</option><option value="defect">Operational counterexample</option><option value="boundary">Boundary cases</option></select></label></div>';
  const archive=audit?'<p>cvc5 '+h(audit.cvc5)+' agreed with '+fmt(audit.queries)+' solver results. Ethos checked '+fmt(audit.proofs)+' CPC derivations with the exact reference assumptions, requiring a final contradiction. This total includes '+c.property+' proposed-patch derivations and one extra string lemma. No explicit trust or hole rule was accepted.</p>'+
    '<p>'+link('derivations.zip','Download CPC derivations')+' · '+link('cvc5.json','cvc5 results')+' · '+link('ethos.json','Ethos verdicts')+'</p>':'<p>This run used Z3 only. The additional checker was not requested.</p>';
  return '<!doctype html>\n<!-- Arcadia source proof report and evidence index. -->\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Arcadia Station · Proof report</title><style>'+styles+'</style></head><body>'+
    '<header><div class="bound"><div class="mast">ARCADIA STATION <span>Source verification</span></div><h1>What the code guarantees</h1>'+
    '<p class="deck">Source-level checks for room transfers, routes, history, reading and texture streaming. The website has known counterexamples.</p>'+
    '<p class="meta">'+code(s.ref?.slice(0,12)??'Working tree')+' '+badge(report.versions.z3)+' '+(audit?badge('cvc5 + Ethos','good'):'')+' '+badge('Findings remain','risk')+'</p>'+
    '<div class="metrics">'+metric(fmt(a.property),'Proved claims','Includes '+s.exits.proofs+' grouped exit and switch claims')+metric(fmt(s.exits.functions),'Function exit contracts',fmt(cov.progress.body+cov.progress.control)+' with additional symbolic behavior proofs')+metric(fmt(a.witness+a.branch),'Satisfiability checks',fmt(a.branch)+' paths and '+fmt(a.witness)+' other witnesses')+metric(report.mutations.length,'Injected defects caught','Each change violated its intended claim')+'</div>'+
    '</div></header><nav><div class="bound">'+['Findings','Routes','Program','Coverage','Claims','Writers','Mutations','Evidence'].map(k=>link('#'+k.toLowerCase(),k)).join('')+'</div></nav><main class="bound">'+
    section('findings','Where the guarantees stop','The totals above refer to the supplied source only. Proposed changes are evaluated separately.',findings(report))+
    section('routes','Room reachability','A finite graph from the six scene manifests, the displayed door groups and the real visit function.',reachability(report))+
    section('program','Program-wide guarantees','These checks apply across the production source tree. The function index separates them from the more specific behavioral proofs.',globalChecks(report,cov))+
    section('coverage','Function coverage','The exit proofs and direct-writer scan cover '+fmt(cov.total)+' functions across '+cov.files+' production files. The detailed proofs cover selected functions and contracts. Whole-site correctness remains unproved.',coverage(cov,report))+
    section('claims','Claims and witnesses','For each proved claim, the solver rejected its negation under the recorded assumptions. Satisfiable checks show that inputs, paths or counterexamples exist. They are counted separately.',controls+claims(report,cov,audit))+
    section('writers','Who writes the tracked state','The syntax and lexical-binding analysis found '+writers.writes.length+' writes or named API references across '+writers.owners+' owners for '+writers.keys+' tracked keys. It excludes dynamic aliases, generated output and dependencies.',table(['Binding or API','Owner','Location'],writerRows))+
    section('mutations','Negative controls','Each in-memory source edit had to produce a satisfiable violation of its intended claim. '+(audit?'Both solvers checked each changed input. ':'')+'A parse failure, timeout or changed fingerprint would fail this test.',table(['Injected defect','Property violated','Changed excerpt'],mutantRows))+
    section('evidence','Verification evidence','Every label corresponds to an obligation in the exported SMT-LIB files.',archive+
    '<p>'+link('source.html','Browse the verified source inputs')+' · '+link('results.json','Claims and source hashes')+' · '+link('coverage.json','Function coverage')+' · '+link('verification.json','Run status and digests')+'</p>'+
    '<p>Source '+code(s.ref??'working tree')+'</p>'+(other?'<p>The selected runtime inputs, reviewed packing functions, replay and SMT formulas also match '+code(other.ref)+'. The production inventory is hashed separately. Files with different text include '+other.changed.map(x=>sourceLink(x.path,1,1,x.path)).join(', ')+'.</p>':'')+
    '<p>Formula digest '+code(report.formalDigest)+'</p><p>Verification trusts the TypeScript parser, the translation and abstractions, the checked proof rules and stated environment contracts. It does not establish WebGL rendering quality, timing, DOM correctness, user experience, network availability or correctness of the compiled production bundle.</p>')+
    '</main><footer class="bound">Arcadia Station · Local verification evidence</footer><script>'+filters+'</script></body></html>\n';
}
