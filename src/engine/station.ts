// createStation: the renderer, the camera, the frame loop, the governor and the open room, behind the Station boundary.
import * as THREE from 'three';
import { doorDestination } from '../content/locations.ts';
import { Post, postFormat } from './post.ts';
import { Lighting, askedEffects, type FxLevel } from './lighting.ts';
import { Governor, loadRoomMode, saveRoomMode } from './governor.ts';
import { Q, SKIP, V, num, uTime, uPx, uMirror, DSCALE, setDistanceScale } from './kit/index.ts';
import { reducedMotion, smooth01 } from './kit/motion.ts';
import { coverView, tanHalf } from './kit/view.ts';
import { loadRoom } from './room/index.ts';
import { crane } from './room/showcase.ts';
import { Observation } from './room/occlusion.ts';
import { flyby } from './room/flyby.ts';
import { Instrument } from './room/instrument.ts';
import type { Warmed } from './room/warm.ts';
import { compact, saveData } from './room/textures.ts';
import { getTextureQuality, streamHints } from './room/streaming.ts';
import { bounded } from './kit/bounded.ts';
import { programsOf } from './programs.ts';
import { TURN } from './turn.js';
import { windowShadow } from './sunlight.ts';
import { DEV } from './dev.js';
import { GL_ATTRS } from './context.js';
import { createGpuTimer } from './gpu-timer.ts';
import { drained, frameQueue, holdStudy, sceneScale, type StudyFrame } from './frame-pacing.ts';
import { firstFrame, type FrameProbe } from './first-frame.ts';
import { automaticResolution, canvasRatio, modeKey, reflectionRatio, samplingLimit, scaleRange, screenRatio, softwareRenderer } from './resolution.ts';
import { readerBounds, readerFrame } from './reader-frame.ts';
import { createMirror, setFloors, renderMirror } from './mirror.ts';
import { pickHit, rectOf as rectOfPick, toRect, tourOrder as orderOf } from './picking.ts';
import { store, polled } from './readable.ts';
import type { ClockView, Content, ContactInfo, EnterOptions, Focused, Pick, PickId, PickKind, PointerHow, ReaderInfo, Rect, Room, RoomId, RoomStatus,
  SiteData, Station, StationHost, StationPick, TurnApi, ViewName } from './types.ts';

type WarmCode = typeof import('./room/warm.ts');

const sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

export function createStation(canvas: HTMLCanvasElement, content: Content, site: SiteData, host: StationHost): Station {
  let quality = getTextureQuality(), mobile = compact();
  const { handheld, deviceMemory } = streamHints();
  const renderer = new THREE.WebGLRenderer({ canvas, ...GL_ATTRS });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.debug.checkShaderErrors = DEV && num('shadercheck', 1) > 0;
  renderer.info.autoReset = false;
  const gl = renderer.getContext() as WebGL2RenderingContext, FLOAT = !!gl.getExtension('EXT_color_buffer_float'), HDR_OK = FLOAT || !!gl.getExtension('EXT_color_buffer_half_float');
  const timer = createGpuTimer(gl);
  let savedRoom: RoomId | null = null;
  const safeStorage = () => { try { return globalThis.localStorage; } catch { return null; } };
  setDistanceScale(HDR_OK ? 1 : 0.01);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 3000), maxAniso = renderer.capabilities.getMaxAnisotropy();
  const maxEdge = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
  const TIER_PINNED = Q.has('tier') || Q.has('msaa');
  const automatic = automaticResolution(Q);
  const software = automatic && softwareRenderer(gl), packed = FLOAT && !software;
  const mirror = createMirror(HDR_OK);
  const asked = askedEffects(), lighting = HDR_OK && asked.size ? new Lighting(postFormat(HDR_OK, packed), asked) : null;
  const temporal = FLOAT && !software && !SKIP.has('temporal');
  const post = new Post(renderer, { hdr: HDR_OK, packed, temporal, msaa: mobile || software ? 0 : 4, effects: lighting, look: { contrast: num('contrast', 1.3), saturation: num('sat', 1.08),
    bloom: 0.0375 * num('bloom', 1), keep: num('keep', 0.02), threshold: num('bloomth', 1.3), vignette: num('vig', 0.45), grain: num('grain', 0.012) } });
  const queue = frameQueue(gl, software ? present : undefined, 2);
  lighting?.use(camera);
  let room: Room | null = null, busy = false, active = true, hidden = false, warming = false, W = 1, H = 1, DPR = 1, covered: Rect | null = null;

  const firstTier = () => Q.has('tier') ? (num('tier', 0) ? 1 : 0) : (num('msaa', mobile || software ? 0 : 4) ? 0 : 1);
  const PINNED_SCALE = Q.has('scale') ? num('scale', 1) : null;
  const detailed = () => automatic && !software && !mobile && quality === 'ultra';
  const economy = () => automatic && quality === 'economy';
  function controller() {
    return new Governor({
      pinned: PINNED_SCALE, tierPinned: TIER_PINNED || economy(), tier: firstTier(), hasGpuTimer: timer.has,
      fxPinned: Q.has('fx'), target: detailed() ? 45 : 60,
    });
  }
  let gov = controller();
  let tier = -1;
  function setTier(t: number) {
    if (t !== tier) {
      tier = t;
      post.setMSAA(t ? 0 : 4); post.setFXAA(!!t && !temporal);
      mirror.rt.samples = t ? 0 : 4; mirror.rt.dispose();
      mirror.minLod.value = t ? 0.8 : 0;
    }
    const level: FxLevel = !gov.fx ? 'off' : t ? 'cheap' : 'full';
    if (lighting && lighting.level !== level) lighting.setLevel(level, post);
  }
  if (software) gov.fx = false;
  setTier(firstTier());
  const bloomBuild = software && !SKIP.has('bloom') ? post.precompileBloom().catch((error: unknown) => { console.warn('The bloom build failed', error); }) : null;
  function pixelScale() {
    const f = 2 * tanHalf(camera.fov);
    mirror.pxPerRad.value = mirror.size.y / f;
    uPx.value = post.scene.height / f;
  }
  let pausedStudy: StudyFrame | null = null;
  let renderStart = 0, renderTime = 0, presentedAt = 0;
  let moving = false, steeringFrame = false, steeringUntil = 0, preview = false, requestedPreview = false;
  function steering(ms: number) {
    pausedStudy = null;
    if (software && !still) { steeringUntil = performance.now() + ms; steeringFrame = true; }
  }
  const displayed = software ? new THREE.PerspectiveCamera() : null;
  let displayedClock: ClockView | null = null;
  let crop: THREE.PerspectiveCamera | null = null;
  let outputRatio = 1;
  function sizeOutput() {
    if (canvas.width !== Math.floor(W * outputRatio) || canvas.height !== Math.floor(H * outputRatio) || outputRatio !== renderer.getPixelRatio()) {
      renderer.setDrawingBufferSize(W, H, outputRatio);
    }
  }
  function present() {
    presentedAt = performance.now();
    if (renderStart) renderTime = (presentedAt - renderStart) / 1000;
    renderStart = 0;
    sizeOutput();
    post.present();
    displayed?.copy(camera, false);
    displayedClock = observer.read(W, H);
    crop = null;
    if (!busy && room && active) callFrames(uTime.value);
  }
  function pixelRatio(stressed = false) {
    const ratio = screenRatio(W, H, DPR, {
      mobile: mobile || handheld && detailed(), software, stressed,
      economy: economy() ? handheld ? 'handheld' : 'desktop' : undefined,
    });
    return Math.min(DPR, num('dpr', ratio));
  }
  function limit(t: number, timed = false) {
    if (t || !temporal || !detailed()) return 1;
    const ratio = pixelRatio();
    return samplingLimit(W * ratio, H * ratio, maxEdge, handheld, deviceMemory, timed);
  }
  function configureScale() {
    const ratio = pixelRatio(), reduced = automatic ? pixelRatio(true) : ratio;
    const bounds = scaleRange(ratio, reduced);
    gov.min = bounds.min;
    if (automatic && temporal) gov.temporalFloor = bounds.temporalFloor;
    return { ratio, reduced };
  }
  function applyScale() {
    const { ratio, reduced } = configureScale();
    gov.max = limit(tier, timer.has);
    if (!gov.scalePinned) gov.scale = THREE.MathUtils.clamp(gov.scale, gov.min, gov.max);
    outputRatio = tier ? canvasRatio(ratio, reduced, gov.scale) : ratio;
    if (!software || !room || busy) sizeOutput();
    const base = mobile ? .55 : .66;
    const factor = num('refl', detailed() && !tier ? .82 : base);
    const reflScale = reflectionRatio(factor, tier, automatic ? gov.scale : 1, gov.fx);
    const cw = Math.floor(W * ratio), ch = Math.floor(H * ratio), s = gov.scale;
    const reflected = detailed() ? Math.min(s, limit(tier)) : s;
    const rw = Math.max(8, Math.round(cw * reflected * reflScale)), rh = Math.max(8, Math.round(ch * reflected * reflScale));
    const main = sceneScale(s, software, moving, preview);
    post.setSize(cw * main, ch * main, Math.floor(W * outputRatio), Math.floor(H * outputRatio));
    mirror.rt.setSize(rw, rh); mirror.size.set(rw, rh);
    pixelScale();
  }
  let roomFov = camera.fov, readingChanged = true, slowFrames = 0;
  let quickRead = false, repaint = true;
  const delayed = () => software || slowFrames >= 3;
  const fromCrane = () => room?.id === 'projects' && W * 4 <= H * 3;
  function resize() {
    queue.discard();
    displayedClock = null;
    readingChanged = repaint = true;
    camera.aspect = W / H;
    const base = tanHalf(room?.info.fov ?? 50);
    if (camera.view?.enabled) camera.clearViewOffset();
    roomFov = camera.fov = Math.min(fromCrane() ? crane.fov : 96, THREE.MathUtils.radToDeg(2 * Math.atan(base * Math.max(1, (16 / 9) / camera.aspect))));
    if (!gov.scalePinned && gov.scale === gov.max) gov.scale = limit(tier);
    camera.updateProjectionMatrix(); applyScale();
    if (focus.pick) focus.to = focus.pick.pose();
  }

  function basePass(r: Room) {
    renderer.info.reset();
    r.scene.updateMatrixWorld();
    if (!SKIP.has('sunlight')) r.prepass?.(renderer);
    r.capture?.(renderer);
    r.chart?.draw(renderer, r.scene, camera);
  }
  function reflectionPass(r: Room) {
    if (!SKIP.has('mirror')) { if (lighting) lighting.mirror(() => renderMirror(renderer, mirror, r, camera)); else renderMirror(renderer, mirror, r, camera); }
  }
  function mainPass(r: Room) {
    const lens = r.eyepiece;
    lighting?.prepass(renderer, r.scene, post, lens?.iris.value ?? r.projectionCover?.value);
    post.setKeep(r.comms?.area(camera, keepArea) ? keepArea : null);
    renderer.setRenderTarget(post.scene); renderer.render(lens?.iris.value === 1 ? lens.mesh : r.scene, camera);
  }
  function draw(t: number) {
    const r = room!;
    if (r.eyepiece?.iris.value === 1) renderer.info.reset();
    else { basePass(r); reflectionPass(r); }
    mainPass(r);
    if (software) post.renderOffscreen(t, SKIP.has('bloom'));
    else post.render(t, SKIP.has('bloom'), camera);
  }
  async function warm(r: Room, model?: string, study = false) {
    const pose = model && r.id === 'projects' ? r.picks.find((p) => p.inspection?.key === model)?.pose() : undefined;
    camera.position.copy(pose?.pos ?? (fromCrane() ? crane.pos : r.CAM));
    _look.copy(pose?.tgt ?? (fromCrane() ? crane.tgt : r.TGT));
    if (software && pose && study && model === 'clock') {
      observer.prime();
      if (observer.place(_look, roomFov, W, H, 0)) pixelScale();
    }
    camera.lookAt(_look);
    camera.updateMatrixWorld();
    r.update(uTime.value);
    if (!software) { draw(uTime.value); await drained(gl, 1500); return; }
    const end = performance.now() + 8500;
    const finishPass = () => drained(gl, Math.min(5000, end - performance.now()));
    const stale = () => r !== room || gl.isContextLost();
    basePass(r); await finishPass();
    if (stale()) return;
    reflectionPass(r); await finishPass();
    if (stale()) return;
    mainPass(r); await finishPass();
    if (stale()) return;
    post.renderOffscreen(uTime.value, SKIP.has('bloom')); await finishPass();
    if (stale()) return;
    present(); await drained(gl, 1500);
  }
  function brightness(n: number) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4); let sum = 0;
    for (let i = 1; i < n; i++) for (let k = 1; k < n; k++) { gl.readPixels((w * i / n) | 0, (h * k / n) | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sum += px[0] + px[1] + px[2]; }
    return sum / (3 * (n - 1) ** 2);
  }
  const series: number[] = [], keepArea = new Float32Array(8);
  let probe: FrameProbe | null = null, first = true;
  function releaseProbe() { probe?.dispose(); probe = null; }

  const mouse = new THREE.Vector2(), smooth = new THREE.Vector2(), _hero = V(), _close = V(), _look = V(), _p = V();
  const still = reducedMotion(), TRAVEL = Math.max(0.1, num('travel', 1.6));
  const observer = new Observation(camera, still), instrument = new Instrument(camera, still);
  const SHOT = ({ hero: 0, close: 1 } as Record<string, number>)[Q.get('shot') ?? ''] ?? num('shot', 0);
  let view = 0, viewTarget = 0, intro = 0, t0 = 0;

  const focus = { arc: false, pick: null as Pick | null, to: null as { pos: THREE.Vector3; tgt: THREE.Vector3 } | null, f: 1,
    from: { pos: V(), tgt: V() }, cur: { pos: V(), tgt: V() }, dest: V() };
  let tour: Pick[] | null = null, leaving: ReturnType<typeof setTimeout> | null = null;
  let pointer: { x: number; y: number } | null = null, over: Pick | null = null, aim = false, aimed = 0, hovered = 0, onScene: [number, number] | null = null;
  const titles = new Map([...site.posts, ...site.projects].map((p) => [p.url, p.title]));
  const ids = new WeakMap<Pick, PickId>(), byId = new Map<PickId, Pick>();
  let nextId = 0;
  const idOf = (p: Pick) => { let id = ids.get(p); if (!id) { id = `p${++nextId}`; ids.set(p, id); byId.set(id, p); } return id; };
  const pickOf = (id: PickId | null | undefined) => (id == null ? null : byId.get(id) ?? null);
  const tourOrder = (): Pick[] => (room ? (tour ??= orderOf(room.picks, room.CAM, room.id)) : []);
  const kindOf = (p: Pick): PickKind => (p.door ? 'door' : p === room?.terminal ? 'terminal' : p.station != null ? 'station' : p.click ? 'contact' : p.source ? 'exhibit' : 'thing');

  function focusedNow(): Focused | null {
    const p = focus.pick; if (!p) return null;
    const order = tourOrder(), door = p.door, ways = !door ? [] : door.stops ?? [[`ENTER ${door.label}`, door.to ?? '']];
    const current = p.current?.() ?? -1, physical = !!p.enter?.();
    const retrieving = p === room?.terminal && !!room?.volumes[current] && !physical;
    return {
      pick: idOf(p), name: p.name ?? '', verb: p.verb ?? '', aside: !!p.aside, steady: !!p.steady, rotatable: !!p.inspection, backLabel: p.backLabel ?? '←  BACK',
      tour: { index: order.indexOf(p), count: order.length },
      ways: ways.map(([label, to]) => ({ label, to: to ?? '' })),
      options: p.options ? p.options.map(([label, , sub]) => (sub ? { label, sub } : { label })) : null,
      current, list: !!p.list, retrieving, canRead: physical || retrieving, readLabel: p.enterLabel ?? '', typing: !!p.typing?.(), reads: !!p.reads,
      offeredPath: p === room?.terminal ? room.volumes[current]?.url : p.source?.()?.url,
      url: p.url?.() ?? null, title: p.title?.() ?? null,
    };
  }
  const focused = polled(focusedNow, () => (focus.pick ? [idOf(focus.pick), !!focus.pick.enter?.(), focus.pick.current?.() ?? -1, !!focus.pick.typing?.()] : null));
  const livePicks = (): Pick[] => (room ? room.picks.filter((p) => !p.reads && (!p.live || p.live())) : []);
  function label(p: Pick) {
    if (!p.surface) return;
    const path = p.source?.()?.url;
    return { surface: p.surface, path, headline: path && titles.get(path.split('#')[0]) };
  }
  const picks = polled((): StationPick[] => livePicks().map((p) => ({ id: idOf(p), name: p.name ?? '', verb: p.verb ?? '', kind: kindOf(p), canRead: !!p.enter?.(),
    ...label(p),
    ...(p.door?.stops ? { stops: p.door.stops.map(([, to]) => to) } : {}),
    ...(p.cta ? { cta: true } : {}), ...(p.cue ? { cue: p.cue } : {}) })), () => livePicks().map((p) => [idOf(p), !!p.enter?.()]));
  const pointed = store<PickId | null>(null), wideAtRest = store(false), hintTurnDone = store(false);
  const gliding = polled(() => focus.f < 1);
  const view$ = polled((): ViewName => (viewTarget >= 0.5 ? 'close' : 'wide'));
  const roomState = store<RoomStatus>({ id: null, status: 'loading', progress: 0, label: '' });
  let pendingRead: { room: RoomId; url: string } | null = null;
  const readerNow = (): ReaderInfo => {
    if (pendingRead) {
      const { room: opening, url } = pendingRead;
      return { opening, state: 'open', url, title: titles.get(url.split('#')[0]) ?? null, phone: W <= 720 };
    }
    const r = room?.reader;
    return { source: r?.offeredBy()?.name, state: r?.state() ?? 'closed', url: r?.url() ?? null, title: r?.title() ?? null, phone: W <= 720 };
  };
  const reader = polled(readerNow, () => [pendingRead, room?.reader?.state() ?? 'closed', room?.reader?.url() ?? null, W <= 720]);
  const contactNow = (): ContactInfo => ({ open: !!room?.comms?.expanded(), links: room?.comms?.links() ?? [] });
  const contact = polled(contactNow, () => !!room?.comms?.expanded());

  function setFocus(pick: Pick | null = null, now = false) {
    if (pick === focus.pick) return;
    if (software && !busy && !pick?.reads && (pick?.surface === 'model' || focus.pick?.surface === 'model')) {
      queue.discard();
      requestedPreview = true;
    }
    if (observer.clear(roomFov)) pixelScale();
    if (instrument.clear(roomFov)) pixelScale();
    focus.pick?.onFocus?.(false, pick); pick?.onFocus?.(true);
    pick?.inspection?.reset();
    const folio = room?.id === 'about' && pick?.surface === 'model' && pick.name === 'FIELD BOOK';
    room?.scene.userData.stream?.focus?.(folio ? 'folio' : pick?.inspection?.key);
    quickRead = !!pick?.reads && (delayed() || !!pendingRead);
    if (pick?.reads) pendingRead = null;
    if (quickRead) room?.reader?.revealNow();
    readingChanged = true;
    focus.arc = room?.id === 'projects' && !focus.pick?.reads && !pick?.reads;
    focus.pick = pick; focus.to = pick?.pose() ?? null; focus.f = still || now || quickRead ? 1 : 0;
    if (pick?.inspection?.key === 'clock' && now && displayedClock?.at === 0) observer.prime();
    else displayedClock = null;
    pointer = null;
    focus.from.pos.copy(focus.cur.pos); focus.from.tgt.copy(focus.cur.tgt);
    if (leaving) clearTimeout(leaving);
    leaving = null;
    if (pick) viewTarget = Math.round(view);
    gliding.poll(); view$.poll();
    focused.poll(); reader.poll();
  }
  function step(d: number) { if (busy) return; const t = tourOrder(), i = t.indexOf(focus.pick!); setFocus(t[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + t.length) % t.length]); }
  function travel(id: RoomId | '' | undefined) {
    if (id && !leaving) leaving = setTimeout(() => {
      leaving = null;
      if (host.travel) host.travel(id);
      else void enter(id);
    }, 0);
  }
  function visit(pick: Pick | null, destination?: string, now = false) {
    const door = pick?.door;
    const to = door?.stops ? door.stops.find(([, id]) => id === destination)?.[1] : door?.to;
    if (to) travel(to);
    else setFocus(pick, now);
  }
  function back() { setFocus(focus.pick?.back?.() ?? null); }
  function clearance(x0: number, x1: number, markerTop?: number) {
    if (!covered || covered.right <= x0 || covered.left >= x1) return 0;
    if (markerTop !== undefined && covered.bottom <= markerTop) return 0;
    return H - covered.top;
  }

  const isRoom = (id: RoomId) => typeof id === 'string' && Object.hasOwn(content.rooms, id);
  const known = new Set<RoomId>(), warmLog: Warmed[] = [], warmFailed: string[] = [];
  let warmWait = '', wake: (() => void) | null = null;
  let ahead: AbortController | null = null, warmCode: Promise<WarmCode> | null = null, warmMisses = 0;
  const warmer = () => (warmCode ??= import('./room/warm.ts').catch((e: unknown) => { if (++warmMisses < 2) warmCode = null; warmFailed.push('code: ' + String(e instanceof Error ? e.message : e).slice(0, 600)); throw e; }));
  const lowPower = () => gov.tier === 1 && gov.scale <= gov.min + 1e-3;
  const canWarm = () => !!room && !busy && active && hidden && !lowPower() && !saveData();
  async function warmStep(signal: AbortSignal) {
    for (;;) {
      if (signal.aborted) throw signal.reason;
      if (canWarm()) { warmWait = ''; await (await warmer()).nextTask(); if (canWarm() && !signal.aborted) return; continue; }
      warmWait = [!room && 'room', busy && 'busy', !active && 'inactive', !hidden && 'visible', lowPower() && 'power', saveData() && 'save'].filter(Boolean).join(',');
      await new Promise<void>((done) => { wake = done; setTimeout(done, 1000); });
    }
  }
  function nextRooms(r: Room): RoomId[] {
    const list: unknown = r.info.doors, doors = Array.isArray(list) ? list.flatMap((d: { to?: string; stops?: [string, string][] }) => (d.stops ? d.stops.map((s) => s[1]) : [d.to ?? ''])) : [];
    return [...new Set([...doors, ...Object.keys(content.rooms)])].filter((id) => !!id && isRoom(id) && id !== r.id && !known.has(id));
  }
  const warmPost = (signal: AbortSignal, w: WarmCode) => (lighting ? async (light: boolean) => {
    await warmStep(signal);
    const { variants, combine, defines } = lighting.warmSet(light);
    await w.warmQuads(renderer, defines.map((d) => w.shaderCopy(combine, d)), mirror.rt, canWarm, () => warmStep(signal));
    for (const v of variants) { await warmStep(signal); await post.precompile([v]); }
  } : undefined);
  async function warmAhead() {
    if (!Q.has('warm') || mobile || ahead || SKIP.has('warm')) return;
    const run = new AbortController(), { signal } = run;
    ahead = run;
    try {
      for (let id = room && nextRooms(room)[0]; id && !signal.aborted; id = room && nextRooms(room)[0]) {
        if (!(await warmStep(signal).then(() => true, () => false))) break;
        if (id !== (room && nextRooms(room)[0])) continue;
        const w = await warmer().catch(() => null);
        if (!w) break;
        try { warmLog.push(await w.warmRoom(id, content.rooms[id], { renderer, camera, mirror, maxAniso, software, view: () => [W, H], step: () => warmStep(signal), may: canWarm, signal, after: warmPost(signal, w) })); }
        catch (e) { if (signal.aborted) break; warmFailed.push(id + ': ' + String(e instanceof Error ? e.stack ?? e : e).slice(0, 600)); console.warn(id + ': the shaders were not built ahead', e); }
        known.add(id);
      }
    } finally { if (ahead === run) ahead = null; }
  }
  const warmState = () => ({ rooms: warmLog.map((w) => w.id), bytes: warmLog.reduce((n, w) => n + w.bytes, 0), programs: warmLog.reduce((n, w) => n + w.programs, 0),
    ms: warmLog.reduce((n, w) => n + w.ms, 0), running: !!ahead, waiting: warmWait, parallel: renderer.extensions.has('KHR_parallel_shader_compile'), failed: [...warmFailed], each: warmLog.map((w) => ({ ...w })) });
  async function enter(id: RoomId, { want, selectedModel, signal }: EnterOptions = {}) {
    if (busy || !isRoom(id) || id === room?.id) return;
    const label = content.rooms[id].loading, change = !!room;
    busy = true; crop = pausedStudy = null;
    renderTime = renderStart = steeringUntil = 0;
    moving = steeringFrame = preview = requestedPreview = false;
    queue.clear(); releaseProbe(); ahead?.abort(); ahead = null;
    roomState.set({ id: room?.id ?? null, status: 'loading', progress: 0, label });
    setFocus(null); intro = 0;
    if (room) { if (!still) await sleep(245); setFocus(null); room.dispose(); room = null; seen = null; over = null; tour = null; byId.clear(); lighting?.setRoom(null, post); }
    roomState.set({ id: null, status: 'loading', progress: 0, label });
    let next: Room;
    try {
      signal?.throwIfAborted();
      next = await loadRoom(id, content.rooms[id], { signal, renderer, camera, mirror, maxAniso, software, onProgress: (f: number) => roomState.set({ id: null, status: 'loading', progress: f, label }),
        clearance, words: content.reader, display: content.display, titleOf: (path: string) => titles.get(path) ?? null, view: () => [W, H], pointer: () => onScene,
        onShown: () => { if (room && !busy) host.onShown?.(); }, want, change });
    } catch (e) {
      busy = false;
      if (signal?.aborted) return;
      roomState.set({ id: null, status: 'failed', progress: roomState.get().progress, label, error: String((e as Error)?.message ?? e) });
      throw e;
    }
    if (signal?.aborted) { next.dispose(); busy = false; return; }
    post.temporal?.reset();
    room = next; room.scene.userData.warm = warmState;
    room.scene.matrixWorldAutoUpdate = false; room.scene.matrixAutoUpdate = false;
    setFloors(room.floors);
    resetMode(room);
    lighting?.setRoom(room.light, post);
    const built = lighting || software ? Promise.all([post.precompile(), lighting?.precompile(renderer), bloomBuild]).catch((e: unknown) => { console.warn(id + ': the post and lighting builds failed', e); }) : null;
    post.setExposure(room.exposure); resize();
    if (change || software) {
      warming = true; intro = 0;
      try {
        await bounded(built, 5000, id + ': the post and lighting builds');
        const preview = selectedModel?.();
        await warm(room, preview?.model, preview?.study);
      } catch (e) {
        room = null;
        busy = false;
        next.dispose();
        lighting?.setRoom(null, post);
        if (signal?.aborted) return;
        roomState.set({ id: null, status: 'failed', progress: roomState.get().progress, label, error: String((e as Error)?.message ?? e) });
        throw e;
      } finally {
        warming = false;
        if (observer.clear(roomFov)) pixelScale();
      }
    }
    if (signal?.aborted) {
      room.dispose(); room = null; lighting?.setRoom(null, post); busy = false;
      return;
    }
    known.add(id);
    timer.reset();
    tour = null; view = viewTarget = SHOT; t0 = uTime.value;
    focus.f = 1; focus.arc = false;
    focus.cur.pos.copy(view ? room.CLOSE : fromCrane() ? crane.pos : room.CAM);
    focus.cur.tgt.copy(view ? room.CLOSE_TGT : fromCrane() ? crane.tgt : room.TGT);
    gliding.poll();
    smooth.set(0, 0); mouse.set(0, 0);
    busy = false;
    picks.poll(); view$.poll(); reader.poll(); contact.poll();
    roomState.set({ id, status: 'ready', progress: 1, label });
    void warmAhead();
  }

  async function readAt(url: string, { fly = false, source }: { fly?: boolean; source?: string } = {}) {
    if (!room?.read) return false;
    if ((fly && room.terminal) || focus.pick?.reads) setFocus(room.terminal ?? null);
    const here = room, pick = await room.read(url, fly, source);
    if (pick && room === here && (!pendingRead || pendingRead.url === url)) setFocus(pick);
    return !!pick;
  }

  const CALM = num('calm', 0.15), LIFT = 0.12, clock = new THREE.Clock(), frames = new Set<(seconds: number) => void>();
  let drawn = 0, wasCalm = false, seen: Pick | null = null, uploadsSeen = 0, uploadLast = false, raf = 0, started = false;
  const hitAt = (picks: Pick[], x: number, y: number) => pickHit(picks, crop ?? camera, x, y, W, H, focus.pick);
  const setCursor = (ph: ReturnType<typeof pickHit>) => {
    const c = !ph ? '' : ph.pick === focus.pick && ph.pick.cursor ? ph.pick.cursor(ph.hit.uv!) : 'pointer';
    if (canvas.style.cursor !== c) canvas.style.cursor = c;
  };
  const callFrames = (t: number) => { for (const fn of Array.from(frames)) fn(t); };
  function resetMode(r: Room) {
    const choice = getTextureQuality();
    if (choice !== quality) {
      quality = choice;
      mobile = compact();
      gov = controller();
    }
    savedRoom = null; slowFrames = 0;
    configureScale();
    const asked = { min: gov.min, max: detailed() ? 2 : 1, bake: r.scene.userData.stream?.bake?.() };
    const remembered = loadRoomMode(safeStorage(), modeKey(r.id, quality), asked);
    const startTier = !TIER_PINNED && remembered?.held ? remembered.tier : firstTier();
    gov.max = limit(startTier);
    gov.reset({
      tier: startTier, scale: remembered?.scale ?? (software ? .65 : timer.has ? 1 : gov.max), warm: 600,
      held: !TIER_PINNED && !!remembered?.held, heldAt: remembered?.at ?? null,
      fx: !software && remembered?.fx !== false, fxHeld: !!remembered?.fxHeld, fxAt: remembered?.fxAt ?? null,
    });
    setTier(gov.tier);
  }
  function changeQuality(r: Room) {
    queue.discard(); releaseProbe(); timer.reset();
    post.temporal?.reset();
    resetMode(r);
    applyScale();
    repaint = readingChanged = true;
  }
  function saveMode(r: Room) {
    saveRoomMode(safeStorage(), modeKey(r.id, quality), { ...gov.savedMode(Date.now()), bake: r.scene.userData.stream?.bake?.() }, { min: gov.min, max: gov.max });
    savedRoom = r.id;
  }
  function resume() {
    if (!started || !active || hidden) return;
    clock.getDelta();
    readingChanged = true;
    timer.reset();
    gov.rest(500);
    if (!raf) raf = requestAnimationFrame(frame);
  }
  let canPrepareFallback = !!lighting && automatic && !software;
  function prepareFallback() {
    if (!lighting) return;
    canPrepareFallback = false;
    const compile = () => {
      if (!started || gl.isContextLost() || !gov.fx) return;
      void post.precompile([lighting.fallbackVariant(!temporal)]).catch((e: unknown) => console.warn('The fallback shader was not built ahead', e));
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(compile, { timeout: 900 });
    else setTimeout(compile, 60);
  }
  function frame() {
    raf = 0;
    if (hidden || (!active && document.documentElement.classList.contains('browse'))) return;
    raf = requestAnimationFrame(frame);
    if (room && !busy && quality !== getTextureQuality()) changeQuality(room);
    if (quickRead && !repaint && !busy) queue.discard();
    else if (!queue.ready()) return;
    const rawDt = clock.getDelta();
    if (pausedStudy && room && active && !busy && !repaint && !readingChanged &&
      holdStudy(room.scene.userData.stream, pausedStudy, performance.now() - presentedAt)) return;
    pausedStudy = null;
    const dt = Math.min(rawDt, .18), t = (uTime.value += dt), since = t - t0;
    if (!room || !active || warming || busy) { pointed.set(null); wideAtRest.set(false); return callFrames(t); }
    if (probe) {
      const black = probe.black();
      if (black !== undefined) releaseProbe();
      if (black && tier === 0) { setTier(1); gov.tier = 1; applyScale(); timer.reset(); }
    }
    if (quickRead && !repaint && !busy) {
      if (readingChanged) { readingChanged = false; reader.poll(); callFrames(t); }
      return;
    }
    repaint = false;
    const calm = focus.f >= 1 && !!focus.pick?.calm?.();
    if (calm && wasCalm && !readingChanged) {
      if (!Q.has('calm') && (still || mobile || delayed() || gov.scale < .74)) return;
      if (t - drawn < CALM) return;
    }
    readingChanged = false;
    if (automatic && !calm && !busy) slowFrames = THREE.MathUtils.clamp(slowFrames + (rawDt > .125 ? 1 : -1), 0, 5);
    if (calm !== wasCalm) { wasCalm = calm; timer.reset(); gov.rest(600); }
    drawn = t;
    const motion = software && (requestedPreview || view !== viewTarget || focus.f < 1 || steeringFrame || performance.now() < steeringUntil || !!room.turn?.moving());
    const interval = steeringFrame ? Math.max(renderTime, rawDt) : rawDt;
    steeringFrame = false;
    const change = moving !== motion || preview !== requestedPreview;
    moving = motion;
    preview = requestedPreview;
    requestedPreview = false;
    const uploads = room.scene.userData.stream?.uploads?.() ?? 0, uploadNow = uploads !== uploadsSeen, uploadFrame = uploadNow || uploadLast;
    uploadsSeen = uploads; uploadLast = uploadNow;
    const gpuSamples = !calm ? timer.drain() : null;
    if (!calm && !busy && gov.update(rawDt * 1000, gpuSamples, uploadFrame)) {
      setTier(gov.tier);
      applyScale();
      timer.reset();
      if (!gov.scalePinned && !TIER_PINNED && room) saveMode(room);
    } else if (change) applyScale();
    else if (!calm && !busy && room && savedRoom !== room.id && !gov.scalePinned && !TIER_PINNED && gov.warm <= 0 && gov.settledMs >= 2000) saveMode(room);
    if (!calm && !busy) room.scene.userData.stream?.frame?.(rawDt * 1000, gpuSamples, gov.scale, gov.tier, gov.excluded);
    if (room.turn) {
      const by = focus.pick?.reads ? room.reader?.offeredBy() : focus.pick, at = by?.station ?? null;
      if (focus.pick !== seen) { seen = focus.pick; if (at !== null) room.turn.to(at); }
      else if (at !== null && by === focus.pick && room.turn.byHand() && room.turn.front() !== at) { setFocus(room.picks.find((p) => p.station === room!.turn!.front()) ?? null); seen = focus.pick; }
    }
    const { CLOSE, CLOSE_TGT } = room;
    const above = fromCrane();
    const CAM = above ? crane.pos : room.CAM, TGT = above ? crane.tgt : room.TGT;
    const movement = Math.min(interval, delayed() ? .56 : .18);
    view += THREE.MathUtils.clamp(viewTarget - view, -movement / TRAVEL, movement / TRAVEL);
    intro = Q.has('shot') ? 1 : Math.max(intro, 1 - view);
    const e = view * view * view * (view * (view * 6 - 15) + 10), par = 1 - 0.75 * e;
    smooth.lerp(mouse, 1 - Math.exp(-dt * 2.5));
    const drift = still ? 0 : since;
    const sway = Math.sin(drift * .17), bob = Math.sin(drift * .23);
    _hero.set(CAM.x + smooth.x * (above ? .17 : .62) * par + sway * .12, CAM.y - smooth.y * (above ? .04 : .22) * par + bob * .04, CAM.z);
    _close.set(CLOSE.x + smooth.x * .5 + sway * .06, CLOSE.y - smooth.y * .15 + bob * .03, CLOSE.z - Math.min(drift, 8) * .06);
    _look.set(TGT.x + smooth.x * (above ? .24 : .8), TGT.y - smooth.y * (above ? .2 : .55), TGT.z);
    _p.set(CLOSE_TGT.x + smooth.x * 0.6, CLOSE_TGT.y - smooth.y * 0.4, CLOSE_TGT.z);
    if (room.id === 'projects') flyby(camera.position, _look, _hero, _look, _close, _p, e);
    else {
      camera.position.lerpVectors(_hero, _close, e);
      camera.position.y += Math.sin(Math.PI * e) * room.arc;
      _look.lerp(_p, e);
    }
    if (focus.f < 1) {
      const trip = focus.arc ? .88 + Math.min(.57, focus.from.pos.distanceTo(focus.to?.pos ?? camera.position) * .032) : 0;
      const travelTime = trip || (focus.pick?.reads ? (W <= 720 || H <= 525 ? .58 : .7) : focus.to ? .98 : .86);
      focus.f = Math.min(1, focus.f + movement / (delayed() ? (trip ? .6 : .46) : travelTime));
    }
    const glide = smooth01(focus.f);
    if (focus.to) {
      const inspection = focus.pick?.inspection;
      if (inspection) inspection.place(focus.dest, still ? 1 : 1 - Math.exp(-movement * 15));
      else focus.dest.copy(focus.to.pos);
      if (!focus.pick!.steady && !inspection) { focus.dest.x += smooth.x * 0.1; focus.dest.y -= smooth.y * 0.06; }
      if (focus.arc) flyby(camera.position, _look, focus.from.pos, focus.from.tgt, focus.dest, focus.to.tgt, glide, focus.to.pos);
      else { camera.position.lerpVectors(focus.from.pos, focus.dest, glide); _look.lerpVectors(focus.from.tgt, focus.to.tgt, glide); }
    } else if (focus.f < 1) {
      if (focus.arc) flyby(camera.position, _look, focus.from.pos, focus.from.tgt, camera.position, _look, glide, 'overview');
      else { camera.position.lerpVectors(focus.from.pos, camera.position, glide); _look.lerpVectors(focus.from.tgt, _look, glide); }
    }
    const shotStep = software ? interval : movement;
    if (observer.place(_look, roomFov, W, H, shotStep)) pixelScale();
    if (instrument.place(_look, roomFov, W, H, shotStep)) pixelScale();
    focus.cur.pos.copy(camera.position); focus.cur.tgt.copy(_look);
    camera.lookAt(_look); camera.updateMatrixWorld();

    room.update(t);
    if (software) renderStart = performance.now();
    const q = timer.begin(!calm && !gov.allPinned);
    try {
      draw(t);
    } finally {
      timer.end(q, gov.excluded);
    }
    const staticLounge = still && room.id === 'about' && (focus.pick?.surface === 'model' || (!focus.pick && since > LIFT));
    if (software && !moving && (staticLounge || focus.pick?.inspection?.settled()) && observer.settled() && instrument.settled()) {
      const stream = room.scene.userData.stream;
      pausedStudy = { uploads: stream.uploads(), complete: stream.settled() };
    }
    queue.finish();
    if (first) {
      first = false;
      if (tier === 0 && !TIER_PINNED) probe = firstFrame(gl);
    }
    if (room.eyepiece?.iris.value) { over = null; setCursor(null); }
    else if (!pointer) over = null; else if (aim || t - aimed > 0.15) { const ph = hitAt(room.picks, pointer.x, pointer.y); over = ph?.pick ?? null; aim = false; aimed = t; setCursor(ph); }
    if (room.turn?.byHand()) hintTurnDone.set(true);
    picks.poll(); focused.poll(); gliding.poll(); view$.poll(); reader.poll(); contact.poll();
    pointed.set(over ? idOf(over) : null);
    wideAtRest.set(!busy && !focus.pick && focus.f >= 1 && view === 0 && since > LIFT);
    if (!software) callFrames(t);
    if (canPrepareFallback && tier === 1 && !busy && gov.fx) prepareFallback();
    if (Q.has('debug')) { series.push(Math.round(brightness(7))); if (series.length > 400) series.shift(); }
  }

  canvas.addEventListener('webglcontextlost', () => { queue.lost(); timer.lost(); });

  const turnApi = (): TurnApi | null => {
    const t = room?.turn; if (!t) return null;
    return {
      angle: () => t.angle(), grab: () => t.grab(), drag: (a) => t.drag(a), release: (v, lean) => t.release(v, lean), step: (d) => t.step(d),
      moving: () => t.moving(), usable: () => !!room?.turn && !busy && !leaving && !focus.pick?.reads, grip: () => t.grip(camera, H), feel: TURN,
    };
  };

  const station: Station = {
    start() {
      if (!room || started) return;
      started = true;
      if (Q.has('focus')) setTimeout(() => setFocus(room?.picks[num('focus', 0)] ?? null), 300);
      frame();
    },
    dispose() {
      started = false;
      queue.clear(); releaseProbe(); ahead?.abort(); cancelAnimationFrame(raf);
      if (leaving) clearTimeout(leaving);
      room?.dispose(); room = null;
      const finish = () => {
        lighting?.dispose(); post.dispose(); mirror.rt.dispose();
        programsOf(renderer).dispose(); renderer.dispose();
      };
      if (bloomBuild) void bloomBuild.then(finish);
      else finish();
    },
    enter,
    room: roomState,
    reads: (url) => !!room?.reads(url),
    get volumesCount() { return room?.volumes?.length ?? 0; },
    focus(id, { travel: go = true, destination, now } = {}) {
      if (busy) return;
      const p = pickOf(id);
      if (go) visit(p, destination, now);
      else setFocus(p, now);
    },
    back,
    step,
    focused,
    choose(i) { focus.pick?.options?.[i]?.[1](); focused.poll(); },
    travel: (to) => travel(to),
    read(id) {
      if (busy) return false;
      if (id != null) {
        const p = pickOf(id); if (!p) return false;
        if (p !== focus.pick) { if (!p.enter?.()) return false; setFocus(p); }
      }
      const r = focus.pick?.enter?.();
      if (!r) {
        const book = room && focus.pick === room.terminal ? room.volumes[focus.pick?.current?.() ?? -1] : null;
        if (!book) return false;
        void readAt(book.url);
        return true;
      }
      setFocus(r); return true;
    },
    picks,
    pointed,
    rectOf(id) { const p = pickOf(id); return p ? rectOfPick(p, crop ?? camera, W, H) : null; },
    soundPoint(id) {
      const mesh = pickOf(id)?.mesh;
      const source = id === null ? room?.drone : mesh;
      if (!source?.visible) return null;
      const point = V();
      if (mesh) {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        if (mesh.geometry.boundingSphere) point.copy(mesh.geometry.boundingSphere.center);
      }
      return point.applyMatrix4(source.matrixWorld).applyMatrix4((crop ?? camera).matrixWorldInverse).toArray();
    },
    gliding,
    wideAtRest,
    hintTurnDone,
    reader,
    previewRead(room, url) {
      if (url === (pendingRead?.url ?? null) && (!url || room === pendingRead?.room)) return;
      pendingRead = url ? { room, url } : null;
      reader.poll();
    },
    readAt,
    closeReader() { if (focus.pick?.reads) back(); },
    jump() { },
    readerScrollTo() { },
    frameOf: () => pendingRead ? readerFrame(W, readerBounds(W, H)) : room?.reader?.frame() ?? null,
    routeCard() {
      const i = focus.pick?.station;
      return !busy && !leaving && i != null ? room?.routeCard?.(i) ?? null : null;
    },
    setReaderContentReady(ready, headHeight) { readingChanged = true; room?.reader?.content(ready, headHeight); },
    contact,
    contactField() {
      const f = focus.f >= 1 ? room?.comms?.field() : null;
      return f ? { image: f[0], rect: toRect(f[1] * W, f[2] * H, f[3] * W, f[4] * H) } : null;
    },
    contactLinkRect(i) { const r = room?.comms?.linkRect(i); return r ? toRect(r[0] * W, r[1] * H, r[2] * W, r[3] * H) : null; },
    setContactLinkState(i, state) { room?.comms?.setLinkState(i, state); },
    setCovered(_region, rect) { covered = rect; },
    view: view$,
    setView(v, how) {
      pausedStudy = null;
      viewTarget = v === 'close' ? 1 : 0;
      if (still || how?.now) { view = viewTarget; t0 = uTime.value; }
      view$.poll();
    },
    get turn() { return turnApi(); },
    onFrame(fn) { frames.add(fn); return () => { frames.delete(fn); }; },
    pointer(x, y, type, how: PointerHow = {}) {
      if (!still && how.steer !== false) mouse.set((x / W) * 2 - 1, (y / H) * 2 - 1);
      pointer = type !== 'touch' && how.scene ? { x, y } : null; aim = true; onScene = pointer || (room?.eyepiece?.iris.value && how.scene) ? [x, y] : null;
      const at = how.at ?? performance.now();
      if (room && !room.eyepiece?.iris.value && active && at - hovered > 60) {
        hovered = at; setCursor(hitAt(room.picks, x, y));
      }
    },
    pointerGone() { pointer = null; onScene = null; },
    observeClock(value, animate) {
      if (value === null) displayedClock = null;
      steering(animate ? 1180 : 470);
      if (!busy && !leaving && focus.pick?.inspection?.key === 'clock') observer.set(value, animate);
    },
    clockView: () => software ? displayedClock : observer.read(W, H),
    demonstrate(model, rect) {
      if (model && (busy || leaving || model.key !== focus.pick?.inspection?.key)) return;
      steering(700);
      instrument.show(model, rect);
    },
    annotations: () => instrument.read(W, H),
    orbit(dx, dy) { steering(420); if (!busy && !leaving) focus.pick?.inspection?.move(dx, dy); },
    tilt(gamma, beta) { if (!still) mouse.set(THREE.MathUtils.clamp(gamma / 30, -1, 1), THREE.MathUtils.clamp((beta - 45) / 30, -1, 1)); },
    tap(x, y) {
      if (!room || busy || leaving) return;
      if (focus.pick?.reads) { back(); return; }
      if (room.eyepiece?.iris.value) {
        if (!room.eyepiece.contains(x, y)) back();
        return;
      }
      const ph = hitAt(room.picks, x, y), pick = ph?.pick ?? null;
      if (ph && ph.pick === focus.pick && ph.pick.click) { const href = ph.pick.click(ph.hit.uv!); if (href) host.onLink(href); return; }
      if (pick?.surface === 'model' && pick === focus.pick && focus.f >= 1) {
        if (!pick.inspection) {
          const box = rectOfPick(pick, crop ?? camera, W, H);
          if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return;
        }
        const reading = pick.enter?.();
        if (reading) setFocus(reading);
        return;
      }
      if (!pick) { back(); return; }
      const marked = room.id === 'lobby' && host.labels?.();
      visit(pick, marked ? doorDestination(pick?.door?.stops?.map(([, id]) => id)) : undefined);
    },
    setActive(on) { if (on === active) return; active = on; if (on) resume(); },
    resize(width, height, dpr) {
      const changed = W !== width || H !== height;
      W = width; H = height; DPR = dpr; resize(); reader.poll();
      if (displayed && changed && room && active && !busy && W && H && canvas.width && canvas.height) {
        crop = coverView(displayed, canvas.width / canvas.height, W / H);
        callFrames(uTime.value);
      }
    },
    setHidden(now) { if (now === hidden) return; hidden = now; if (!now) resume(); else { wake?.(); void warmAhead(); } },
    debug: {
      renderer, camera, post, series,
      get gov() { return gov; },
      get room() { return room; },
      get turn() { const t = room?.turn; return t ? { ...t, grip: () => t.grip(camera, H) } : null; },
      setFocus: (pick) => setFocus(pick ?? null),
      ready: () => intro,
      volumes: () => (room?.volumes ?? []).map(({ slug, title }) => ({ slug, title })),
      held: () => room?.volumes?.[room.heldVolume()]?.slug ?? null,
      mode: () => ({ room: room?.id, hdr: HDR_OK, tier, msaa: post.msaa, scale: +gov.scale.toFixed(2), size: `${post.scene.width}x${post.scene.height}`, mirror: `${mirror.size.x}x${mirror.size.y}`, fx: lighting?.level ?? 'off' }),
      ...(Q.has('lightcheck') && { lightFrame(eye: [number, number, number], at: [number, number, number], t: number) {
        camera.position.fromArray(eye); camera.lookAt(...at); camera.updateMatrixWorld(true);
        uTime.value = t; room!.update(t); draw(t);
      } }),
      ...(DEV && { modules: {
        THREE: { BoxGeometry: THREE.BoxGeometry, Camera: THREE.Camera, Color: THREE.Color, DataUtils: THREE.DataUtils, DoubleSide: THREE.DoubleSide,
          FloatType: THREE.FloatType, FrontSide: THREE.FrontSide, HalfFloatType: THREE.HalfFloatType, Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial,
          PlaneGeometry: THREE.PlaneGeometry, Raycaster: THREE.Raycaster, Scene: THREE.Scene, ShaderMaterial: THREE.ShaderMaterial,
          SphereGeometry: THREE.SphereGeometry, Vector2: THREE.Vector2, Vector3: THREE.Vector3, WebGLRenderTarget: THREE.WebGLRenderTarget },
        kit: { uTime, uMirror, get DSCALE() { return DSCALE; } },
        sunlight: { windowShadow },
      } }),
    },
  };
  return station;
}
