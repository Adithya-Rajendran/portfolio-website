// Arcadia axonometric assembly, wheel trusses, utilities and room drawing links.
import model from '../../../public/station/model.json';
import type { El } from './article.tsx';

type Room = { id: string; name: string; page: string; rotor: string; code: string; x: number; angle: number };
type Pair = [number, number];

const { inputs, geometry } = model;
const { structure: frame, solar, thermal } = inputs;
const radians = (angle: number) => angle * Math.PI / 180;
const az = radians(50), el = radians(22), roll = radians(16);
const { cos, sin } = Math;
const round = (n: number) => Math.round(n * 100) / 100;

function project(x: number, y: number, z: number): Pair {
  const u = x * cos(az) - y * sin(az);
  const v = (x * sin(az) + y * cos(az)) * sin(el) - z * cos(el);
  return [u * cos(roll) - v * sin(roll), u * sin(roll) + v * cos(roll)];
}

const axial = project(1, 0, 0);
const side = project(0, 1, 0);
const up = project(0, 0, 1);
const scale = Math.hypot(...axial);
const depth = Math.sqrt(1 - scale ** 2);
const polar = (x: number, r: number, angle: number) => project(x, r * cos(radians(angle)), r * sin(radians(angle)));
const at = (point: Pair) => point.map(round).join(' ');
const translate = (pos: Pair) => 'translate(' + at(pos) + ')';
const plane = (x: Pair, y: Pair, centre: Pair) => 'matrix(' + [...x, ...y, ...centre].map(n => +n.toFixed(5)).join(' ') + ')';

function rim() {
  const { rimAxial, rimInner, rimOuter, bays } = frame;
  const corner = (index: number, edge: number) => at(polar(edge * rimAxial, rimOuter, 360 * index / bays));
  const seams = Array.from({ length: bays }, (_, i) => {
    const sign = i % 2 ? 1 : -1;
    return 'M' + corner(i, -sign) + 'L' + corner(i, sign) + 'L' + corner(i + 1, -sign);
  }).join('');
  return <g id="truss">
    <path stroke-width=".62" opacity=".58" d={seams} />
    {[-1, 1].map(sign => <g transform={plane(side, up, project(sign * rimAxial, 0, 0))}>
      <circle r={rimInner} opacity=".7" />
      <circle r={rimOuter} stroke-width="1.9" />
    </g>)}
  </g>;
}

function tube(centre: Pair, radius: number, length: number) {
  const end = round(length * scale / 2);
  const direction = axial.map(v => v / scale) as Pair;
  const face = round(radius * depth);
  return <g transform={plane(direction, [-direction[1], direction[0]], centre)} fill="#071e30">
    <ellipse cx={-end} rx={face} ry={radius} />
    <path d={'M-' + end + ' -' + radius + 'H' + end + 'v' + 2 * radius + 'H-' + end} />
    {[-.65, .65].map(pos => <ellipse cx={round(pos * end)} rx={face} ry={radius} fill="none" opacity=".46" />)}
    <ellipse cx={end} rx={face} ry={radius} />
    <ellipse cx={end} rx={round(face * .56)} ry={round(radius * .56)} fill="currentColor" fill-opacity=".2" />
  </g>;
}

function wheel(sign: number, rooms: Room[]) {
  const x = sign * frame.plane;
  return <g class={sign > 0 ? 'wheel-A' : 'wheel-B'}>
    <use href="#truss" transform={translate(project(x, 0, 0))} />
    {rooms.filter(room => room.x === x).map(({ angle }) => <g>
      {[-1, 1].map(orientation => {
        const reach = (r: number) => at(polar(x + orientation * frame.liftAxis, r, angle));
        const path = 'M' + reach(frame.spokeLoadRadius) + 'L' + reach(frame.rimInner);
        return <>
          <path d={path} stroke-width={2 * frame.liftRadius} />
          <path d={path} stroke-width="2" stroke="#061a2c" />
        </>;
      })}
      {tube(polar(x, geometry.moduleAxisRadius, angle), frame.moduleRadius, frame.barrel)}
    </g>)}
    {tube(project(x, 0, 0), frame.hubOuter, frame.hubSpan)}
  </g>;
}

function panels(config: { stations: number[]; chord: number; span: number; root: number }, along: Pair) {
  const { chord, root, span } = config;
  return config.stations.map(x => <g transform={plane(axial, along, project(x, 0, 0))}>
    {[-1, 1].map(sign => <g transform={'scale(1 ' + sign + ')'}>
      <path d={'M0 0V' + root + 'M0 4L-' + chord / 2 + ' ' + root + 'M0 4L' + chord / 2 + ' ' + root} />
      <rect x={-chord / 2} y={root} width={chord} height={span} fill="#163951" />
      <path opacity=".65" stroke-width=".75" d={'M0 ' + root + 'v' + span + Array.from({ length: 9 }, (_, j) =>
        'M-' + chord / 2 + ' ' + round(root + (j + 1) * span / 10) + 'h' + chord).join('')} />
    </g>)}
  </g>);
}

export function blueprint(rooms: Room[], art: (code: string) => string): El {
  const halfWidth = 336, halfHeight = 267;
  const leaders = rooms.map(room => {
    const centre = polar(room.x, geometry.moduleAxisRadius, room.angle);
    const sign = Math.sign(centre[0]);
    const level = Math.abs(centre[1]) > 160 ? 197 : Math.sign(centre[0]) === Math.sign(centre[1]) ? 136 : 44;
    const y = Math.sign(centre[1]) * level;
    return { room, centre, x: sign * 278, y };
  });
  return <nav class="assembly-map" aria-label="Room plans">
    <svg viewBox="-336 -267 672 534" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <defs>{rim()}</defs>
      <g class="datum">
        <path d="M-300 0H300M0 -258V258" stroke-dasharray="9 7 2 7" />
        <circle r={frame.rimOuter} stroke-dasharray="2 6" />
        <circle r={frame.rimOuter + 7} pathLength={360} stroke-dasharray=".32 4.68" stroke-width="6" />
      </g>
      {wheel(-1, rooms)}
      <g color="#c9e8f9">
        {tube([0, 0], frame.spineRadius, frame.spineLength)}
        {[-1, 1].map(sign => tube(project(sign * (frame.spineLength + frame.portLength) / 2, 0, 0), frame.portRadius, frame.portLength))}
        {panels(solar, side)}
        {panels(thermal, up)}
      </g>
      {wheel(1, rooms)}
      {leaders.map(({ room, centre, x, y }) => <g class={'leader wheel-' + room.rotor}>
        <path d={'M' + at(centre) + 'L' + Math.sign(x) * 218 + ' ' + y + 'H' + x} />
        <circle cx={round(centre[0])} cy={round(centre[1])} r="4" fill="currentColor" stroke="#04111b" stroke-width="1.5" />
      </g>)}
    </svg>
    {leaders.map(({ room, x, y }) => <a class={'wheel-' + room.rotor}
      href={art(room.code)} data-jump={room.code} title={room.name + ' plan'} aria-label={room.id + ' · ' + room.name + ' plan'}
      style={{ '--x': round(50 + x * 50 / halfWidth) + '%', top: round(50 + y * 50 / halfHeight) + '%' }}>
      <b>{room.id}</b><span>{room.name}</span><small>{room.page === 'Home' ? 'Atrium' : room.page}</small>
    </a>)}
  </nav>;
}
