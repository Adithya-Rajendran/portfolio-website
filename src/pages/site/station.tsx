// The orbital laboratory study, interactive models, room routes and drawing catalogue.
import study from '../../../public/station/model.json';
import register from '../../../public/station/drawings.json';
import habitat from '../../../public/station/habitat.json';
import type { Assumptions } from '../../station/figures.ts';
import { assessment, balances, controls, curve, fixed, metrics, rotation, signed } from '../../station/figures.ts';
import { approachAlt, arrow, cube, viewOf } from './approach.tsx';
import { blueprint } from './blueprint.tsx';
import type { El } from './article.tsx';
import { html, lines } from './article.tsx';
import type { Rec } from './data.ts';
import { person } from './data.ts';
import { formats, page, pageHead } from './pages.tsx';
import { SITE } from './paths.ts';
import { readerNav } from './reader-nav.tsx';
import { heading } from './reading.ts';

const { geometry, inputs, orbit, nominalPower, nominalThermal, studyLimits } = study;
const design: Assumptions = {
  radius: inputs.spin.radius, g0: inputs.spin.g0, stance: inputs.spin.stance, walkSpeed: inputs.spin.walkSpeed,
  sunMin: orbit.sunMin, eclipseMin: orbit.eclipseMin, supply: nominalPower.solarKWh,
  storage: nominalPower.storageDeliveredKWh, recovery: inputs.solar.roundTrip,
  load: nominalPower.averageLoadKW, extraHeat: nominalThermal.loadKW - nominalPower.averageLoadKW, rejection: nominalThermal.capacityKW,
  panelK: inputs.thermal.panelK, sinkK: inputs.thermal.sinkK,
};
const rpm = inputs.spin.rpm;
export const stationDesign = { design, rpm, issue: inputs.issue, status: inputs.status };
const book = '/station/arcadia-a.pdf';
const supplement = '/station/arcadia-habitat.pdf';
const allSheets = [...register, ...habitat.drawings];
const { crew, service } = habitat.decks;
const living = 'Each module houses ' + habitat.occupancy.crew / habitat.occupancy.units + ' people. Their cabins, galley and exercise area sit '
  + Math.abs(crew.floor) + ' m below the main floor. One crew member sleeps in the Observation Lounge, so the station has '
  + habitat.occupancy.lowerBerths + ' berths below and one on the main deck.';
const servicing = 'At ' + Math.abs(service.floor) + ' m below the main floor, technicians can open the equipment racks and keep the passage between lifts clear.';
const travel = 'The route between lifts measures ' + fixed(habitat.rooms.lobby.routes[0].lengthToFaces)
  + ' m through the Atrium. On the crew deck, a straight passage shortens the trip to ' + fixed(crew.lengthToFaces) + ' m.';
const scope = 'The drawings show proposed clearances. Moving a stretcher through the doors and into a lift still needs a full-scale test.';
const art = (code: string) => (code.startsWith('4') ? '/station/habitat/' : '/station/drawings/') + 'ar-' + code + '.svg';
const summary = 'I designed a robotics lab with two wheels that turn in opposite directions.';
const line = 'The docking spine stays fixed. The floor moves around it at ' + fixed(study.rotation.speedMS) + ' m/s.';
const transfer = 'A spacecraft docks at either end of the spine. The crew enters a pressurized car. The car matches the speed of the drum before it connects to the hatch. A radial lift takes the crew to the deck.';
const deck = 'The floor is ' + design.radius + ' m from the axis and ' + (inputs.structure.rimOuter - design.radius)
  + ' m inside the outer rim. Apparent gravity increases as the lift moves away from the axis.';
const glass = 'At an altitude of ' + inputs.orbit.altitudeKm + ' km, Earth covers ' + fixed(2 * orbit.earthHalfAngleDeg, 0)
  + '° of the sky. External cameras supply images to the display in the Atrium. The display keeps the horizon level as the room turns.';
const limits = 'The transfer car, the method of shell construction and the light-field displays are proposals. ' + inputs.status;
const delivery = 'The mass estimate includes a ' + fixed(inputs.mass.allowance * 100, 0) + '% allowance. The total is approximately '
  + (study.mass.allocatedKg / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' metric tons. At '
  + inputs.mass.deliveryLot / 1000 + ' metric tons per delivery, the station needs at least ' + study.mass.equivalentLots
  + ' deliveries. This estimate excludes the orbital yard and resupply.';
const assembly = 'The proposed sequence starts with the fixed spine. The station needs power and cooling before installation of the wheels. Each wheel carries three pressure modules of equal mass.';
const clearance = 'The model calculates the gaps between rigid parts. These gaps exclude thermal expansion, deflection and assembly tolerances.';
const gravity = 'The floor supplies the force that keeps a person on a circular path. The apparent acceleration is ω²r. Here, ω is the angular speed in radians per second. The distance from the axis is r in meters. One g is ' + design.g0 + ' m/s².';
const motion = 'For motion perpendicular to the axis, the Coriolis acceleration has a magnitude of 2ωv. The model uses a speed v of '
  + design.walkSpeed + ' m/s relative to the floor. This calculation cannot predict the effect of rotation on the crew.';
const solar = 'For the longest eclipse, the Sun is in the orbital plane. The four solar wings supply ' + fixed(design.supply)
  + ' kWh during ' + fixed(design.sunMin) + ' minutes of sunlight. The battery supplies power during the eclipse. It can deliver '
  + fixed(design.storage) + ' kWh. Its round-trip efficiency is ' + fixed(design.recovery * 100, 0) + '%.';
const cooling = 'The effective sink temperature represents the thermal environment of the station. At a sink temperature of ' + design.sinkK
  + ' K, the four radiators remove ' + fixed(design.rejection) + ' kW of heat. The radiator temperature is ' + design.panelK
  + ' K. An increase in sink temperature decreases the cooling capacity.';
const heat = 'The model converts all electrical power on the bus to heat. The crew and other sources add ' + fixed(design.extraHeat, 2)
  + ' kW. The loss of one wing decreases the electrical supply by 25%. The loss of one radiator decreases the cooling capacity by 25%.';
const extraStep = controls.extraKW.step;
const example = balances(design, 100, true, false);
const available = Math.floor((example.max - design.load) / extraStep) * extraStep;
const adjustment = assessment(example.max, example.load) + ' Set “Extra compute” to ' + available + ' kW or less.';
const procedure = [
  'Select “Reset calculations”.',
  'Set “Extra compute” to 100 kW.',
  'Select “Lose a solar wing”.',
  'Check the value of “Orbit energy”.',
];
const expected = 'With 100 kW of extra compute, the total load is ' + example.load + ' kW. The three wings can supply a constant load of '
  + fixed(example.max) + ' kW. The energy shortage is ' + fixed(-example.limits.power.delta) + ' kWh per orbit.';
const highlights = [
  ['Orbital altitude', inputs.orbit.altitudeKm, 'km'], ['Wheel diameter', geometry.rimDiameter, 'm'],
  ['Spin rate', rpm.toFixed(1), 'rpm'], ['Deck gravity', fixed(study.rotation.floorG, 3), 'g'],
] as const;
const stories = {
  lobby: 'Use the station model to find a room.',
  projects: 'See why one setting changed which detector scored higher on KITTI.',
  writing: 'Read how I kept a local AI server reachable under memory pressure.',
  about: 'Meet the engineer behind the experiments.',
  experience: 'Follow my route from private clouds to robot perception.',
  comms: 'Talk to me about research, a role or a collaboration.',
};
const rooms = (Object.keys(inputs.rooms) as (keyof typeof inputs.rooms)[]).map((key, index) => ({
  key, ...inputs.rooms[key], ...geometry.roomIndex[key], story: stories[key], code: String(201 + index),
}));
const files = [
  ['Drawing set', 'PDF · 19 A2 sheets', book],
  ['Assembly model', 'STEP (mm) + CSV (m)', '/station/arcadia-a-cad.zip'],
  ['Plans & sections', '15 DXF files · m', '/station/arcadia-a-dxf.zip'],
  ['Exterior model', 'GLB · Meshopt', '/station/arcadia.glb'],
  ['Design inputs & results', 'JSON · Revision ' + inputs.issue, '/station/model.json'],
  ['Room clearances', 'JSON · m', '/station/clearances.json'],
  ['Crew supplement', 'PDF · ' + habitat.drawings.length + ' A2 sheets', supplement],
  ['Lower deck plans', '2 DXF files · m', '/station/arcadia-habitat-dxf.zip'],
  ['Deck layouts & routes', 'JSON · m and m²', '/station/habitat.json'],
] as const;
const directory = [
  ['Overview', 'guide'], ['Rooms', 'rooms'], ['Calculations', 'systems'], ['Drawings', 'drawings'], ['Files', 'files'],
] as const;
const sheetName = (s: { title: string }) => s.title.replace(/\s+\/\s+/g, ' · ');

function sheet(code: string, label: string): El {
  return <a href={art(code)} data-jump={code}>{label}{arrow('out')}</a>;
}

function adventure(): El {
  return <header class="approach">
    <div class="mission">
      <div class="eyebrow">Station plans <span>/</span> Concept study</div>
      <h1>Arcadia <br />Station</h1>
      <p>{summary} Select a room on the diagram to see its floor plan.</p>
      <div class="actions">
        <button class="primary" type="button" data-inspect="" hidden aria-haspopup="dialog">{cube()}Inspect in 3D</button>
        <a href="#drawings" class="secondary">All {allSheets.length} drawings {arrow('down')}</a>
      </div>
    </div>
    {blueprint(rooms, art)}
  </header>;
}

function arrangement(): El {
  return <>
    <div class="specs">
      <dl>{highlights.map(([key, value, unit]) => <div><dt>{key}</dt><dd>{value} <span>{unit}</span></dd></div>)}</dl>
    </div>
    <section class="split section" id="transfer">
      <figure>
        {viewOf('sight', 'Close view of A01, the cylindrical pressure module at the rim, with cameras on the outer skin.', '(max-width: 900px) 100vw, min(48vw, 840px)')}
        <figcaption><span>A01</span> The Atrium at the end of a pair of lift shafts</figcaption>
      </figure>
      <div>
        <div class="eyebrow">01 <span>/</span> Arrival</div>
        <h2>From free fall to one g</h2>
        <p class="intro">{line}</p>
        <p>{transfer}</p>
        <p>{deck}</p>
        <p>{glass}</p>
        {sheet('103', 'See the transfer mechanism')}
      </div>
    </section>
  </>;
}

function crewSpaces(): El {
  return <aside class="crew-spaces" id="habitat" aria-labelledby="crew-title">
    <div class="split">
      <figure>
        <a href={art('400')} data-jump="400" aria-label="Open the crew drawing register">
          <img src="/station/habitat.svg" alt="Two lifts connect the Atrium to the crew deck below and the service deck at the bottom." loading="lazy" width="915" height="600" />
        </a>
        <figcaption><span>A01</span> Three floors of one pressure module</figcaption>
      </figure>
      <div>
        <div class="eyebrow">Crew spaces <span>/</span> AR–400</div>
        <h3 id="crew-title">Below the main deck</h3>
        <p>{living}</p>
        <p>{servicing}</p>
        <p>{travel}</p>
        <a href={supplement}>Open the crew supplement (PDF) {arrow('out')}</a>
      </div>
    </div>
    <details>
      <summary>View individual crew drawings</summary>
      <p>{scope}</p>
      <ul>{habitat.drawings.map((s) =>
        <li><a href={art(s.code)} data-jump={s.code}><span>{'AR-' + s.code}</span>{sheetName(s)}</a></li>
      )}</ul>
    </details>
  </aside>;
}

function roomDirectory(): El {
  return <section class="section ruled" id="rooms">
    <div class="eyebrow">02 <span>/</span> Room directory</div>
    <div class="section-head">
      <h2>Life on the rim</h2>
      <p>Select a room for a 3D visit. Use the links below each room to read its contents.</p>
    </div>
    <ol class="manifest">{rooms.map((room) =>
      <li class={'wheel-' + room.rotor}>
        <a class="room-image" href={room.path + '?view=3d'}>
          {viewOf(room.key, '', '(max-width: 980px) 44vw, min(29vw, 506px)')}
          <span>{room.id}</span>{' '}<b>{cube()}Visit in 3D<em class="spoken">{' · ' + room.name}</em></b>
        </a>
        <h3>{room.name}</h3>
        <p>{room.story}</p>
        <div class="room-links">
          <a href={room.path + '?view=read'}>{room.page === 'Home' ? 'Overview' : room.page} {arrow()}</a>
          {sheet(room.code, 'Plan ' + room.id)}
        </div>
      </li>
    )}</ol>
    {crewSpaces()}
  </section>;
}

function spin(): El {
  const values = rotation(design, rpm);
  return <article class="spin">
    <h3>Set the gravity</h3>
    <p>The floor is {design.radius} m from the axis. Your head is {design.stance} m closer to the axis. Change the wheel speed to compare the two values.</p>
    <label for="rpm">Wheel speed <output id="read-rpm" for="rpm">{fixed(rpm, 2)} rpm</output></label>
    <input id="rpm" data-enable="" type="range" min={controls.rpm.min} max={controls.rpm.max} step={controls.rpm.step} value={rpm} disabled />
    <div class="axis-labels" aria-hidden="true"><span>0</span><span>1</span><span>2</span><span>3 rpm</span></div>
    <svg class="response" aria-hidden="true" viewBox="-4 -4 354 174" fill="none">
      <path d="M0 24H300 M0 84H300 M0 144H300 M0 0V144 M100 0V144 M200 0V144 M300 0V144" stroke="#b8d6f331" />
      <path d="M0 84H300" stroke="var(--am)" stroke-dasharray="3 4" />
      <path d={curve(design)} stroke="var(--cy)" stroke-width="2" />
      <path id="plumb" stroke="var(--cy)" stroke-dasharray="3 3" d={'M' + (rpm * 100) + ' 144V' + fixed(144 - values.floor * 60, 2)} />
      <circle id="point" cx={rpm * 100} cy={144 - values.floor * 60} r="4" fill="#071421" stroke="var(--cy)" stroke-width="2.5" />
      <g fill="var(--soft)">
        <text x="308" y="28">2 g</text><text x="308" y="88" fill="var(--am)">1 g</text><text x="308" y="148">0 g</text>
        <text x="0" y="161">0</text><text x="96" y="161">1</text><text x="196" y="161">2</text><text x="294" y="161">3 rpm</text>
      </g>
    </svg>
    <dl class="readings">
      <div><dt>At your feet</dt><dd id="floor">{fixed(values.floor, 3)} g</dd></div>
      <div><dt>At your head</dt><dd id="head">{fixed(values.head, 3)} g</dd></div>
      <div><dt>Floor speed</dt><dd id="speed">{fixed(values.speed)} m/s</dd></div>
      <div><dt>Coriolis term</dt><dd id="coriolis">{fixed(values.coriolis, 2)} m/s²</dd></div>
    </dl>
    <details>
      <summary>How rotation works</summary>
      <p>{gravity}</p>
      <p>{motion}</p>
      {sheet('301', 'Orbit and apparent gravity')}
    </details>
  </article>;
}

function power(): El {
  const { limits, max, load } = balances(design, 0, false, false);
  return <article class="power">
    <h3>Keep the lab online</h3>
    <p>One orbit takes {fixed(orbit.periodMin)} minutes. The longest eclipse lasts {fixed(design.eclipseMin)} minutes. The initial load is {design.load} kW.</p>
    <label for="extra">Extra compute <output id="read-extra" for="extra">0 kW</output></label>
    <input id="extra" data-enable="" type="range" min={controls.extraKW.min} max={controls.extraKW.max} step={extraStep} value="0" disabled />
    <div class="axis-labels" aria-hidden="true"><span>0</span><span>250</span><span>500</span><span>750 kW</span></div>
    <label for="sink">Effective sink temperature <output id="read-sink" for="sink">{design.sinkK} K</output></label>
    <input id="sink" data-enable="" type="range" min={controls.sinkK.min} max={controls.sinkK.max} step={controls.sinkK.step} value={design.sinkK} disabled />
    <div class="axis-labels" aria-hidden="true"><span>210</span><span>230</span><span>250</span><span>270</span><span>290 K</span></div>
    <div class="faults">
      <label><input type="checkbox" id="wing" data-enable="" disabled /> Lose a solar wing</label>
      <label><input type="checkbox" id="panel" data-enable="" disabled /> Lose a radiator</label>
    </div>
    <dl class="budgets">{(Object.keys(metrics) as (keyof typeof metrics)[]).map((key) => {
      const margin = limits[key];
      return <div id={'capacity-' + key}><dt>{metrics[key][0]}</dt>
        <dd>{signed(margin.delta)} {metrics[key][1]}</dd>
        <dd class="capacity"><span style={{ width: fixed(100 * margin.used / margin.capacity, 2) + '%' }} /></dd>
      </div>;
    })}</dl>
    <p class="caption">Each bar shows the part of the capacity in use. A negative value indicates a shortage.</p>
    <div class="assessment" id="assessment" role="status">{assessment(max, load)}</div>
    <details>
      <summary>Test the loss of one solar wing</summary>
      <ol class="test-steps">{procedure.map((step) => <li>{step}</li>)}</ol>
      <p>{expected}</p>
      <p><strong>{adjustment}</strong></p>
    </details>
    <details>
      <summary>How the budgets work</summary>
      <p>{solar}</p>
      <p>{cooling}</p>
      <p>{heat}</p>
      {sheet('303', 'Electrical balance')} {sheet('304', 'Heat and water')}
    </details>
  </article>;
}

function systems(): El {
  return <section class="section ruled" id="systems" data-design={JSON.stringify(design)}>
    <div class="eyebrow">03 <span>/</span> Design calculations</div>
    <div class="section-head">
      <h2>Test the assumptions</h2>
      <p>How fast must the wheels turn for one g at the floor? Can the lab supply an extra 100 kW after the loss of one solar wing?</p>
    </div>
    <div class="instruments">{spin()}{power()}</div>
    <div class="reset-row">
      <button type="button" id="reset-model" class="secondary" hidden>Reset calculations</button>
      <a href="/station/model.json">Model data {arrow('out')}</a>
    </div>
  </section>;
}

const groups = ['Register', 'Station', 'Room plans', 'Calculations & references', 'Crew spaces'];
const initial = register.find((item) => item.code === '101')!;

function papers(): El {
  return <section class="section ruled" id="drawings">
    <div class="eyebrow">04 <span>/</span> Drawing office</div>
    <div class="section-head">
      <h2>Station blueprints</h2>
      <p>Choose one of {allSheets.length} drawings to inspect its dimensions, open the vector file, or print a sheet.</p>
    </div>
    <div class="drawings">
      <div class="drawing-area">
        <a href={art(initial.code)} class="drawing-preview" aria-label="Enlarge drawing" aria-describedby="draft-title" id="preview">
          <img id="draft" src={art(initial.code)} width="1188" height="840" loading="lazy" alt={initial.title + '. ' + initial.detail} />
          <span class="drawing-bar">
            <span class="drawing-description" aria-live="polite">
              <b id="draft-title">AR-{initial.code} · {initial.title}</b>
              <span id="draft-detail">{initial.detail}</span>
            </span>
            <span class="enlarge">{arrow('out')} Enlarge</span>
          </span>
        </a>
        <div class="file-row">
          <div class="sheet-controls" hidden>
            <button class="icon" type="button" data-step="-1" aria-label="Previous drawing">{arrow()}</button>
            <button class="icon" type="button" data-step="1" aria-label="Next drawing">{arrow()}</button>
          </div>
          <a href={book + '#page=' + initial.sheet} id="print-sheet">Print sheet {arrow('out')}</a>
          <a href={art(initial.code)} id="open-svg">Open SVG {arrow('out')}</a>
          <a href={book} download id="drawing-pdf"><span>Main set (PDF)</span> {arrow('down')}</a>
        </div>
      </div>
      <nav aria-label="Drawing register" class="drawing-list">{groups.map((group, i) =>
        <div data-book={i === 4 ? supplement : book} data-edition={i === 4 ? 'Crew set (PDF)' : 'Main set (PDF)'}>
          <h3>{group}</h3>
          {allSheets.filter((s) => Number(s.code[0]) === i).map((s) =>
            <a data-code={s.code} data-title={sheetName(s)} data-detail={s.detail} data-sheet={s.sheet} href={art(s.code)}>
              <span><noscript><span id={'ar-' + s.code} style={{ 'scroll-margin-top': '3rem' }} /></noscript>{s.code}</span>{sheetName(s)}
            </a>)}
        </div>
      )}</nav>
    </div>
  </section>;
}

function closeKey(label: string): El {
  return <button class="close icon holo-key holo-close" type="button" aria-label={label} title={label} />;
}

function zoom(): El {
  return <dialog id="reader" class="viewer" aria-label="Drawing viewer">
    <div class="sheet-head">
      <div class="tools" role="group" aria-label="Drawing controls">
        <button type="button" class="icon" data-step="-1" aria-label="Previous drawing">{arrow()}</button>
        <button type="button" class="icon" data-step="1" aria-label="Next drawing">{arrow()}</button>
        <button type="button" class="icon" data-adjust="-1" aria-label="Zoom out">−</button>
        <button type="button" id="fit" title="Fit drawing (0)">Fit</button>
        <button type="button" class="icon" data-adjust="1" aria-label="Zoom in">+</button>
      </div>
      {closeKey('Close drawing')}
    </div>
    <div class="paper" tabindex="0" role="region" aria-label="Drawing. Arrow keys pan and plus or minus changes zoom.">
      <img width="1782" height="1260" id="paper" alt="" draggable="false" />
    </div>
    <div class="sheet-caption" role="status">
      <span id="reader-title">AR-{initial.code}</span>
      <p id="paper-description"></p>
    </div>
  </dialog>;
}

const parts = [
  ['F00', 'Docking spine', 'Both docking ports and the eight utility wings stay on the non-rotating side of the bearings.', '104'],
  ['A00', 'Forward drum', 'The centre of the transfer car travels at ' + fixed(study.rotation.matchSpeedMS, 2) + ' m/s when it matches the drum’s rotation. Six radial lifts serve the forward wheel.', '103'],
  ['B00', 'Aft drum', 'With matched inertia at ±' + rpm + ' rpm, the wheels cancel each other’s angular momentum. Their stored energies add.', '103'],
  ['AR0', 'Forward rim', 'Seventy-two bays tie the forward wheel together. A cyan light track marks wheel A.', '102'],
  ['BR0', 'Aft rim', 'The amber light track identifies the counter-rotating wheel. The two wheel centres are 84 m apart.', '102'],
  ...Array.from({ length: 4 }, (_, i) => ['PV0' + (i + 1), 'Solar wing ' + (i + 1), 'Each 90 × 22 metre wing contributes about 449 kW in sunlight after the assumed losses.', '303']),
  ...Array.from({ length: 4 }, (_, i) => ['HX0' + (i + 1), 'Radiator ' + (i + 1), 'Two emitting faces on each panel reject heat. The study assumes a 300 K panel and a 250 K effective sink.', '304']),
];

function inspector(): El {
  return <dialog id="inspector" class="viewer" aria-label="Arcadia Station in 3D">
    <div class="viewer-top">
      <select aria-label="Select an assembly" id="assembly" data-radius={geometry.moduleAxisRadius} data-rpm={rpm}>
        <option value="" data-title="Arcadia Station" data-story="Drag to orbit. Select a room or part to inspect it." data-code="101">Entire station</option>
        <optgroup label="Rooms">{rooms.map((room) =>
          <option value={room.id} data-title={room.name} data-story={room.story} data-path={room.path} data-code={room.code}
            data-x={room.x} data-angle={room.angle}>{room.id} · {room.name}</option>)}
        </optgroup>
        <optgroup label="Structure and utilities">{parts.map(([id, name, story, code]) =>
          <option value={id} data-title={name} data-story={story} data-code={code}>{id} · {name}</option>)}</optgroup>
      </select>
      {closeKey('Close 3D view')}
    </div>
    <div class="orbital-stage" id="orbit-stage">
      <canvas id="model" tabindex="0" aria-label="Exterior model. Drag or press arrow keys to orbit. Use plus and minus to zoom."></canvas>
      <div class="pins">
        <svg aria-hidden="true">{rooms.map((room) =>
          <g data-leader={room.id} class={'wheel-' + room.rotor}><path /><circle r="2.8" /></g>)}</svg>
        {rooms.map((room) =>
          <button type="button" data-pin={room.id} class={'wheel-' + room.rotor} hidden
            aria-label={room.id + ' · ' + room.page + ' · Inspect ' + room.name}>
            <span>{room.id}</span><b>{room.page === 'Home' ? 'Atrium' : room.page}</b>
          </button>)}
      </div>
      <p class="stage-message" role="status" id="progress">Loading exterior model…</p>
    </div>
    <div class="viewer-toolbar" role="group" aria-label="Model controls" hidden>
      <button type="button" class="icon" data-distance="1" aria-label="Zoom out">−</button>
      <button type="button" class="icon" data-distance="-1" aria-label="Zoom in">+</button>
      <button type="button" data-spin="" aria-pressed="false">Spin</button>
      <button type="button" data-pins="" aria-pressed="true">Labels</button>
      <button type="button" data-explode="" aria-pressed="false">Separate</button>
      <button type="button" data-reset="">Reset</button>
    </div>
    <div class="viewer-info">
      <div aria-live="polite"><h2 class="spoken" id="part-name">Arcadia Station</h2>
        <p id="part-detail">Drag to orbit. Select a room or part to inspect it.</p></div>
      <div class="actions">
        <a class="primary" id="part-room" hidden>Visit room {arrow()}</a>
        <a class="secondary" id="part-plan" href="#drawings">Drawing {arrow('out')}</a>
      </div>
    </div>
  </dialog>;
}

function downloads(): El {
  return <section class="section ruled files" id="files">
    <div class="eyebrow">05 <span>/</span> Revision {inputs.issue}</div>
    <div class="section-head">
      <h2>Design files</h2>
      <p>{limits}</p>
    </div>
    <ul>{files.map(([label, format, url]) =>
      <li><a href={url} download><span>{label}<small>{format}</small></span>{arrow('down')}</a></li>)}</ul>
    <details>
      <summary>What would it take to build?</summary>
      <p>{delivery}</p>
      <p>{assembly}</p>
      <p>{clearance}</p>
      <ul>{studyLimits.open.map((item) => <li>{item}</li>)}</ul>
      {sheet('106', 'Assembly sequence')} {sheet('302', 'Mass and rotation')} {sheet('305', 'Verification register')}
    </details>
    <details>
      <summary>Methods and references</summary>
      <p>The exterior model and the drawings use the same dimensions. Each room plan shows a section through the 3D mesh. Blender Cycles calculates the light on the room surfaces.</p>
      <ul>{studyLimits.referenceIds.map((item) => <li>{item}</li>)}</ul>
      {sheet('306', 'Basis of the design')}
      {sheet('404', 'Crew design references')}
    </details>
  </section>;
}

export function stationPage(shell: string, profile: Rec): string {
  const name = inputs.name, title = name + ' — ' + profile.name;
  const description = 'An orbital robotics laboratory by ' + profile.name + '. Explore six rooms, inspect the rotating habitat, test the power budget and download the station and crew drawings.';
  const image = SITE + '/arrival/daybreak-1440.webp';
  const ld = {
    '@type': 'CreativeWork', name, description, image, author: person(profile), isPartOf: { '@type': 'WebSite', url: SITE + '/' },
    genre: 'Space architecture concept', version: inputs.issue, dateCreated: inputs.issued,
    encoding: files.map(([label, format, path]) => ({ '@type': 'MediaObject', name: label, contentUrl: SITE + path, description: format })),
    hasPart: allSheets.map((s) => ({
      '@type': 'ImageObject', name: 'AR-' + s.code + ' ' + sheetName(s),
      contentUrl: SITE + art(s.code), description: s.detail,
    })),
  };
  const head = pageHead(profile, title, description, '/station/', ld, 'website', title, [image, 1440, 810, approachAlt])
    + '\n' + formats('/station/', '/station/model.json');
  const content = html(() => lines([
    readerNav(profile, '/station/'),
    <main id="guide">{adventure()}{arrangement()}{roomDirectory()}{systems()}{papers()}{downloads()}</main>,
    <footer class="foot">
      <a href="/" class="brand"><img src="/arcadia.svg" width="38" height="38" alt="" />{profile.name}</a>
      <nav aria-label="Design sections">{directory.map(([label, id]) => <a href={'#' + id}>{label}</a>)}</nav>
      <a href="/contact/">Contact {arrow('out')}</a>
    </footer>,
    zoom(), inspector(),
  ]));
  return page(shell, title, head, content);
}

export function stationText(profile: Rec): string {
  const link = (label: string, path: string) => '[' + label + '](' + SITE + path + ')';
  const list = (items: string[]) => items.map((s) => '- ' + s).join('\n');
  return [
    heading(inputs.name, '/station/', profile.name), summary, inputs.status,
    '## Configuration', list(highlights.map(([key, value, unit]) => key + ' ' + value + ' ' + unit)),
    line, transfer, deck, glass,
    '## Rooms', list(rooms.map((room) => link(room.id + ' · ' + room.name + ' / ' + room.page, room.path) + ' — ' + room.story)),
    '## Below the main deck', living, servicing, travel, scope,
    '## Steady rotation', gravity, motion, 'At ' + rpm + ' rpm, apparent gravity is ' + fixed(study.rotation.floorG, 3)
      + ' g at the floor. At ' + design.stance + ' m above the floor, the value is ' + fixed(study.rotation.headG, 3) + ' g.',
    '## Power and heat', 'One orbit takes ' + fixed(orbit.periodMin) + ' minutes. The longest eclipse lasts ' + fixed(design.eclipseMin)
      + ' minutes. At ' + design.load + ' kW, the energy surplus is ' + fixed(nominalPower.balanceKWh)
      + ' kWh per orbit. The remaining cooling capacity is ' + fixed(nominalThermal.balanceKW) + ' kW.', solar, cooling, heat,
    '### Test the loss of one solar wing', link('Station controls', '/station/#systems'),
    procedure.map((step, i) => (i + 1) + '. ' + step).join('\n'), expected, adjustment,
    '## Delivery', delivery, assembly, clearance, '## Assumptions', list(studyLimits.basis), '## Speculative technology', list(studyLimits.speculative),
    '## Open engineering questions', list(studyLimits.open),
    '## Design files', list(files.map(([label, format, url]) => link(label + ' · ' + format, url))),
    '## Drawing index', list(register.map((s) => link('AR-' + s.code + ' · ' + sheetName(s), art(s.code)) + ' — ' + s.detail)),
    '## Crew drawing index', list(habitat.drawings.map((s) => link('AR-' + s.code + ' · ' + sheetName(s), art(s.code)) + ' — ' + s.detail)),
    '## References', list(studyLimits.referenceIds),
    '### Crew spaces', list(habitat.sources.map((row) => row.join(' · '))),
  ].join('\n\n') + '\n';
}
