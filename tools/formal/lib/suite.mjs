// Proof construction, source replay and the independent recovery comparison.
import assert from 'node:assert/strict';
import { routes, contentFile } from '../proofs/routes.mjs';
import { history } from '../proofs/history.mjs';
import { stack } from '../proofs/stack.mjs';
import { handoff, stationFile } from '../proofs/handoff.mjs';
import { ownership } from '../proofs/ownership.mjs';
import { streaming } from '../proofs/streaming.mjs';
import { uploads } from '../proofs/uploads.mjs';
import { startup } from '../proofs/startup.mjs';
import { shell } from '../proofs/shell.mjs';
import { hooks } from '../proofs/hooks.mjs';
import { boot } from '../proofs/boot.mjs';
import { sync } from '../proofs/sync.mjs';
import { entry } from '../proofs/entry.mjs';
import { warm } from '../proofs/warm.mjs';
import { address } from '../proofs/address.mjs';
import { geometry } from '../proofs/geometry.mjs';
import { pipeline } from '../proofs/pipeline.mjs';
import { accounting } from '../proofs/accounting.mjs';
import { layout } from '../proofs/layout.mjs';
import { locations } from '../proofs/locations.mjs';
import { preferences } from '../proofs/preferences.mjs';
import { transfers } from '../proofs/transfers.mjs';
import { frames } from '../proofs/frames.mjs';
import { keyboard } from '../proofs/keyboard.mjs';
import { dispatch } from '../proofs/dispatch.mjs';
import { linkReplay } from './link-replay.mjs';
import { fn } from './source.mjs';
import { resultUses } from '../proofs/resultUses.mjs';
import { domNode } from '../proofs/domNode.mjs';
import { links } from '../proofs/links.mjs';
import { isolation } from '../proofs/isolation.mjs';
import { imports } from '../proofs/imports.mjs';
import { lexical } from '../proofs/lexical.mjs';
import { indices } from '../proofs/indices.mjs';
import { receivers } from '../proofs/receivers.mjs';
import { calls } from '../proofs/calls.mjs';
import { exits } from '../proofs/exits.mjs';
import { publication } from '../proofs/publication.mjs';
import { observable } from '../proofs/observable.mjs';
import { progress } from '../proofs/progress.mjs';
import { retries } from '../proofs/retries.mjs';
import { article } from '../proofs/article.mjs';
import { transit } from '../proofs/transit.mjs';
import { previews } from '../proofs/previews.mjs';
import { readerBox } from '../proofs/readerBox.mjs';
import { proposed, patchHash } from './candidate.mjs';
import { challenge } from './fault.mjs';
import { explore } from './play.mjs';
import { entryReplay } from './entry-replay.mjs';
import { assemblyReplay } from './assembly-replay.mjs';
import { assembly } from '../proofs/assembly.mjs';
import { roomEffects } from '../proofs/roomEffects.mjs';
import { waits } from '../proofs/waits.mjs';
import { visibility } from '../proofs/visibility.mjs';
import { bundles } from '../proofs/bundles.mjs';
import { detail } from '../proofs/detail.mjs';
import { textureLife } from '../proofs/textureLife.mjs';
import { textureDispatch } from '../proofs/textureDispatch.mjs';
import { texturePlan } from '../proofs/texturePlan.mjs';
import { textureReplay } from './texture-replay.mjs';
import { stationTap } from '../proofs/stationTap.mjs';
import { stationNav } from '../proofs/stationNav.mjs';
import { stationFocus } from '../proofs/stationFocus.mjs';
import { stationInput } from '../proofs/stationInput.mjs';
import { stationRender } from '../proofs/stationRender.mjs';
import { stationMode } from '../proofs/stationMode.mjs';
import { modeStorage } from '../proofs/modeStorage.mjs';
import { qualityLoop } from '../proofs/qualityLoop.mjs';
import { governorState } from '../proofs/governorState.mjs';
import { governorTiming } from '../proofs/governorTiming.mjs';
import { governorUpdate } from '../proofs/governorUpdate.mjs';
import { stationAhead } from '../proofs/stationAhead.mjs';
import { shaders } from '../proofs/shaders.mjs';
import { skeleton } from '../proofs/skeleton.mjs';
import { programs } from '../proofs/programs.mjs';
import { stationStart } from '../proofs/stationStart.mjs';
import { stationState } from '../proofs/stationState.mjs';
import { pickFactory } from '../proofs/pickFactory.mjs';
import { pickDelivery } from '../proofs/pickDelivery.mjs';
import { pickControls } from '../proofs/pickControls.mjs';
import { pickGeometry } from '../proofs/pickGeometry.mjs';
import { hologramView } from '../proofs/hologramView.mjs';
import { stationPorts } from '../proofs/stationPorts.mjs';
import { inputTap } from '../proofs/inputTap.mjs';
import { inputEvents } from '../proofs/inputEvents.mjs';
import { flightView } from '../proofs/flightView.mjs';
import { textureRefine } from '../proofs/textureRefine.mjs';
import { textureGpu } from '../proofs/textureGpu.mjs';
import { texturePlace } from '../proofs/texturePlace.mjs';
import { textureLayers } from '../proofs/textureLayers.mjs';
import { textureBlend } from '../proofs/textureBlend.mjs';
import { textureStatus } from '../proofs/textureStatus.mjs';
import { phases } from '../proofs/phases.mjs';
import { textureIo } from '../proofs/textureIo.mjs';
import { textureRequests } from '../proofs/textureRequests.mjs';
import { textureSelection } from '../proofs/textureSelection.mjs';
import { textureRanks } from '../proofs/textureRanks.mjs';
import { mipSubset } from '../proofs/mipSubset.mjs';
import { roomFrame } from '../proofs/roomFrame.mjs';
import { sunlight } from '../proofs/sunlight.mjs';
import { cubeLayout } from '../proofs/cubeLayout.mjs';
import { reflections } from '../proofs/reflections.mjs';
import { mirror } from '../proofs/mirror.mjs';
import { returnValues } from '../proofs/returnValues.mjs';
import { figures } from '../proofs/figures.mjs';
import { pages } from '../proofs/pages.mjs';
import { pins } from '../proofs/pins.mjs';
import { glb } from '../proofs/glb.mjs';
import { instruments } from '../proofs/instruments.mjs';
import { inspection } from '../proofs/inspection.mjs';
import { selectors } from '../proofs/selectors.mjs';
import { drawings } from '../proofs/drawings.mjs';
import { surfaces } from '../proofs/surface.mjs';
import { viewer } from '../proofs/orbit.mjs';
import { uiKit } from '../proofs/uiKit.mjs';
import { hostLogic } from '../proofs/hostLogic.mjs';
import { cues } from '../proofs/cues.mjs';
import { passes as gpuPasses } from '../proofs/passes.mjs';
import { arrival } from '../proofs/arrival.mjs';
import { couriers } from '../proofs/couriers.mjs';
import { appControls } from '../proofs/appControls.mjs';
import { appOverlays } from '../proofs/appOverlays.mjs';
import { pageBuild } from '../proofs/pageBuild.mjs';
import { records } from '../proofs/records.mjs';
import { effects } from '../proofs/effects.mjs';
import { rigs } from '../proofs/rigs.mjs';
import { appState } from '../proofs/appState.mjs';
import { appCards } from '../proofs/appCards.mjs';
import { articleParts } from '../proofs/articleParts.mjs';
import { pageHome } from '../proofs/pageHome.mjs';
import { canvasKit } from '../proofs/canvasKit.mjs';
import { exhibitCamera } from '../proofs/exhibitCamera.mjs';
import { agentRules } from '../proofs/agentRules.mjs';
import { firstLoad } from '../proofs/firstLoad.mjs';
import { pageOpening } from '../proofs/pageOpening.mjs';
import { publishedFacts } from '../proofs/publishedFacts.mjs';
import { stationFrame } from '../proofs/stationFrame.mjs';
import { pickReplay } from './pick-replay.mjs';
import { meshes } from '../proofs/meshes.mjs';
import { sceneData } from '../proofs/sceneData.mjs';
import { pickingClaims } from '../proofs/picking.mjs';
import { pickBounds } from '../proofs/pickBounds.mjs';
import { camera } from '../proofs/camera.mjs';
import { resolution } from '../proofs/resolution.mjs';
import { motion } from '../proofs/motion.mjs';
import { furnish } from '../proofs/furnish.mjs';
import { turn } from '../proofs/turn.mjs';
import { probe } from '../proofs/probe.mjs';
import { fallback } from '../proofs/fallback.mjs';
import { pageMode } from '../proofs/pageMode.mjs';
import { approach } from '../proofs/approach.mjs';
import { frameQueue } from '../proofs/frameQueue.mjs';
import { hash } from './source.mjs';
import { inhabited } from './inhabited.mjs';

async function transfer(source,model,rooms) {
  const replay = await explore(source,model,rooms);
  const exception = await challenge(source,rooms,model.id==='recovery');
  return { id:model.id, replay, exception, stationHash:hash(source.read(stationFile)) };
}

export async function suite(source) {
  const rooms = JSON.parse(source.read(contentFile)).rooms;
  const graph = routes(source);
  const main = handoff(source);
  const current = await transfer(source,main,rooms);
  const room=assembly(source),writers=isolation(source);
  const scheduler=textureLife(source);
  scheduler[0].facts=await textureReplay(source);
  const picking=pickingClaims(source),scenes=sceneData(source);
  picking[0].facts=pickReplay(source);
  room.facts=await assemblyReplay(source,rooms);
  const theories = [main,await entryReplay(source,entry(source),rooms),warm(source),...shell(source),boot(source),...sync(source),...hooks(source),...dispatch(source),...links(source),keyboard(source),graph,locations(source),...address(source),startup(source),...probe(source),fallback(source),...pageMode(source),approach(source),history(source),...stack(source),
    room,...roomEffects(source),...visibility(source),...await bundles(source),...await detail(source),...waits(source),frameQueue(source),
    ...scheduler,...textureDispatch(source),...texturePlan(source),
    stationTap(source),...stationNav(source),stationFocus(source),...stationInput(source),...picking,...pickBounds(source),...scenes,...meshes(source,scenes.at(-1).facts.doors),
    stationFrame(source),...viewer(source),...surfaces(source),
    ...uiKit(source),...await hostLogic(source),...await cues(source),...await gpuPasses(source),...await arrival(source),...couriers(source),
    ...appControls(source),...await appOverlays(source),...pageBuild(source),...await records(source),...effects(source),...rigs(source),
    ...appState(source),...appCards(source),...articleParts(source),...pageHome(source),...canvasKit(source),...exhibitCamera(source),
    ...agentRules(source),...firstLoad(source),...pageOpening(source),...publishedFacts(source),
    ...drawings(source),...selectors(source),...await inspection(source),...instruments(source),...await glb(source),...pins(source),...pages(source),...figures(source),...await mirror(source),...reflections(source),...cubeLayout(source),...sunlight(source),...roomFrame(source),...mipSubset(source),...textureRanks(source),...await textureSelection(source),
    ...await textureRequests(source),...await textureIo(source),...phases(source),...await textureStatus(source),
    ...textureBlend(source),...await textureLayers(source),...texturePlace(source),...textureGpu(source),
    ...await textureRefine(source),...flightView(source),...inputEvents(source),...inputTap(source),
    ...stationPorts(source),...hologramView(source),...pickGeometry(source),...pickControls(source),
    ...pickDelivery(source),...await pickFactory(source),...stationState(source),...await stationStart(source),
    ...programs(source),...await skeleton(source),...await shaders(source),...await stationAhead(source),
    ...governorUpdate(source),...governorTiming(source),...governorState(source),...qualityLoop(source),
    ...modeStorage(source),...stationMode(source),...stationRender(source),camera(source),...resolution(source),
    ...motion(source),...furnish(source),...turn(source),
    ...ownership(source),...article(source),...transit(source),...previews(source),readerBox(source),geometry(source),...pipeline(source),streaming(source),...preferences(source),...transfers(source),
    frames(source),...uploads(source),...accounting(source),layout(source),...observable(source),...progress(source),retries(source),
    imports(source),lexical(source),calls(source),receivers(source),...returnValues(source),domNode(source),resultUses(source),indices(source),writers,...publication(source,writers),...exits(source)];
  theories.find(t=>t.id==='links').facts=linkReplay(source,fn(source.tree('src/app/shell/boot.ts'),'boot'));
  let comparison = null;
  if (main.id==='handoff') {
    const alternate = proposed(source);
    const fixed = handoff(alternate);
    assert.equal(fixed.id,'recovery');
    theories.push(fixed,await entryReplay(alternate,entry(alternate),rooms));
    comparison = { ...await transfer(alternate,fixed,rooms), patchHash, bindings:alternate.bindings, coverage:alternate.coverage };
  }
  assert.equal(new Set(theories.map(t=>t.id)).size,theories.length);
  inhabited(theories,[...source.coverage,...(comparison?.coverage??[])]);
  return { theories, current, comparison, navigation:graph.facts };
}
