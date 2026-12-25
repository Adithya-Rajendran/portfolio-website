// Startup selection and the first WebGL failure branch in the page template.
import assert from 'node:assert/strict';
import { fn, local, one, parse, ts } from '../lib/source.mjs';
import { flag, num, predicate, lower } from '../lib/translate.mjs';
import { Theory, eq, ne, and, or, not, implies, between, ite } from '../lib/logic.mjs';

export const entryFile = 'src/main.js';
export const templateFile = 'index.html';
const kind = { "'read'":num(1),"'3d'":num(2),"'orbit'":num(3) };

export function startup(source) {
  const doc = source.read(templateFile), main = source.tree(entryFile);
  const start = doc.indexOf('<script>') + '<script>'.length, end = doc.indexOf('</script>',start);
  assert(start >= '<script>'.length && end > start,'Missing startup script');
  const script = parse(templateFile,'\n'.repeat(doc.slice(0,start).split('\n').length-1)+doc.slice(start,end));
  const early = script.statements[0];
  assert(ts.isBlock(early));
  const test = key => local(early,key).initializer;
  const mode = one(early,n=>ts.isBinaryExpression(n)&&n.left.getText()==='html.className'&&ts.isConditionalExpression(n.right),'root class choice').right;
  const detection = one(early,n=>ts.isCallExpression(n)&&n.expression.getText()==='html.toggleAttribute'
    &&n.arguments[0].getText()==="'data-exterior'",'exterior selector').arguments[1];
  const probe = fn(main,'hasWebGL2'), [canvas,context] = probe.body.statements[0].tryBlock.statements.filter(ts.isIfStatement);
  const decision = main.statements.at(-1);
  const [failure,already,browse,unavailable] = [decision,decision.elseStatement,decision.elseStatement.elseStatement,
    decision.elseStatement.elseStatement.elseStatement];
  const explicit = unavailable.thenStatement.statements[0];
  source.review('Startup selection and WebGL fallback',[early,probe,decision],
    '09ee078eaf80e5bc588ecf9ef8945eb5082d4c66e90a84a867b396b0b83ca92d',[test('capable'),test('exterior'),test('plain'),detection,mode,canvas.expression,context.expression,
      failure.expression,already.expression,browse.expression,unavailable.expression,explicit.expression]);
  const t = new Theory('startup','Reading preferences, initial WebGL checks and fallback');
  const view = t.int('viewChoice'), bot = t.bool('crawler'), home = t.bool('home'), saved = t.bool('savedReader');
  const api = t.bool('webGLType'), hasCanvas = t.bool('canvas'), hasContext = t.bool('validContext'), error = t.bool('probeThrows');
  const flagged = t.int('failureFlag'), page = t.bool('pagePresent'), failed = t.bool('failureVisible');
  t.assume(between(view,0,3),between(flagged,0,2));
  const env = {...kind,view:num(view),home:flag(home),saved:flag(saved),crawler:flag(bot),
    'typeof WebGL2RenderingContext':num(ite(api,1,0)),"'function'":num(1)};
  const capable = t.bool('capable',predicate(test('capable'),env));
  const exterior = t.bool('orbitRequested',predicate(test('exterior'),env));
  const plain = t.bool('preferPlain',predicate(test('plain'),{...env,capable:flag(capable)}));
  const policy = {...env,plain:flag(plain),exterior:flag(exterior),"'browse'":num(1),"'station'":num(2)};
  const selected = t.int('classChoice',lower(mode,policy).code);
  const outside = t.bool('orbitEnabled',predicate(detection,policy));
  const gl = t.bool('probeSucceeded',and(api,not(error),
    not(predicate(canvas.expression,{'canvas instanceof HTMLCanvasElement':flag(hasCanvas)})),
    not(predicate(context.expression,{'gl instanceof WebGL2RenderingContext':flag(hasContext)}))));
  const values = {
    ...kind, failure:num(flagged),"'gl'":num(1),"'load'":num(2),"entry.searchParams.get('view')":num(view),
    "document.getElementById('page')":flag(page),"document.getElementById('loader')?.dataset.failed":flag(failed),
    "document.documentElement.classList.contains('browse')":flag(eq(selected,1)),'hasWebGL2()':flag(gl),
  };
  const notice = t.bool('reportReturn',predicate(failure.expression,values));
  const probeNow = t.bool('probeNow',and(not(notice),not(predicate(already.expression,values)),not(predicate(browse.expression,values))));
  const missing = predicate(unavailable.expression,values);
  const launch = t.bool('launchStation',and(probeNow,not(missing)));
  const recovery = t.bool('requestPlain',and(probeNow,missing,predicate(explicit.expression,values)));
  const fallback = t.bool('switchToBrowse',and(probeNow,missing,not(predicate(explicit.expression,values))));
  const read = eq(view,1), force = eq(view,2), orbit = eq(view,3);
  t.prove('Saved reading, explicit reading and crawler detection always select browse mode',
    implies(or(saved,read,bot),and(eq(selected,1),not(outside),not(launch))));
  t.prove('An exterior preview is limited to eligible home orbit requests',
    eq(outside,and(home,orbit,api,not(saved),not(bot))));
  t.prove('Without the WebGL API only an explicit 3D choice may request station mode',
    implies(and(not(api),not(force)),eq(selected,1)));
  t.prove('A returned reading page with a failure marker takes the notice path',eq(notice,and(ne(flagged,0),read,page)));
  t.prove('An existing failure or a browse page precludes automatic station launch',
    implies(or(failed,eq(selected,1)),not(launch)));
  t.prove('Startup requires a canvas, a WebGL2 context and a successful probe',
    implies(launch,and(api,hasCanvas,hasContext,not(error),eq(selected,2))));
  t.prove('An explicit 3D request failing the probe invokes the plain fallback',
    implies(and(probeNow,force,not(gl)),and(recovery,not(launch))));
  t.prove('A default request failing the probe switches to browse',
    implies(and(probeNow,not(force),not(gl)),and(fallback,not(launch))));
  t.prove('A valid default home entry can launch without an explicit 3D preference',
    implies(and(home,eq(view,0),not(saved),not(bot),not(failed),api,hasCanvas,hasContext,not(error)),launch));
  for (const action of [notice,outside,launch,recovery,fallback]) t.cover('Reachable startup outcome  '+action,action);
  return t;
}
