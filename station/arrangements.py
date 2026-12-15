# Crew deck allocations, room routes and transfer calculations for the Arcadia supplement.
from __future__ import annotations

import math

from arcadia_tools.arrangement import (
    barrel_fit, partition_lines, radial_transfer, route_clearance, route_length, turning_margin, zone_areas
)
from model import CONFIG, HAB, ROOMS, ROUTES, SLOTS, SPIN, STRUCT as D, SUPPORT, habitat, rotation

FACE = D['liftAxis'] - D['liftRadius']
AISLE = SUPPORT['passage']/2
DECKS = SUPPORT['decks']
CABINS = SUPPORT['cabins']
SERVICE = SUPPORT['service']
TRANSFER = SUPPORT['transfer']


def require(test, message):
    if not test:
        raise ValueError(message)


def deck_zones(name):
    deck = DECKS[name]
    a = deck['length']/2
    zones = {'Passage': [-AISLE, -a, AISLE, a]}
    if name == 'crew':
        zones.update({key: box for key, *box in SUPPORT['compartments']})
        depth, count = CABINS['depth'], CABINS['perSide']
        for side, sign in enumerate([-1, 1]):
            x = sorted([sign*AISLE, sign*(AISLE + CABINS['width'])])
            for j in range(count):
                y = (count/2-j)*depth
                zones[f'Q{side*count+j+1}'] = [x[0], y-depth, x[1], y]
    else:
        span = deck['length']/len(SERVICE['bays'])
        count = span/SERVICE['cellPitch']
        require(math.isclose(count, round(count)), 'Partial rack pitch')
        for side, sign in enumerate([-1, 1]):
            offsets = [AISLE, AISLE+SERVICE['access'], AISLE+SERVICE['access']+SERVICE['rack'], deck['width']/2]
            require(offsets[2] < offsets[3], 'Leave a chase behind each rack')
            for j, (key, *_) in enumerate(SERVICE['bays']):
                y = a-j*span
                for label, left, right in zip(('access', 'rack', 'chase'), offsets, offsets[1:]):
                    x = sorted([sign*left, sign*right])
                    zones[f'{key}{side+1} {label}'] = [x[0], y-span, x[1], y]
    return zones


def partitions(rooms):
    doors = {}
    dim = SUPPORT['openings']
    cross = []
    for room, (u0, a0, u1, a1) in rooms.items():
        if u0 == AISLE or u1 == -AISLE:
            u = AISLE if u0 > 0 else -AISLE
            a = (a0+a1)/2 + (dim['privateOffset'] if room.startswith('Q') else 0)
            half = (dim['private'] if room.startswith('Q') else ROUTES['doorWidth'])/2
            doors[room] = [(u,a-half),(u,a+half)]
        else:
            u = math.copysign(dim['storeCenter'],u0)
            a = a1 if a1>0 else a0
            doors[room] = [(u-dim['store']/2,a),(u+dim['store']/2,a)]
    for sign, end in [(1,'L1'),(-1,'L2')]:
        a = sign*dim['smokePosition']
        cross.append(((-AISLE,a),(AISLE,a)))
        doors['Smoke '+end] = [(-ROUTES['doorWidth']/2,a),(ROUTES['doorWidth']/2,a)]
    walls = partition_lines(rooms, list(doors.values()), cross)
    return dict(doors={key: [list(p) for p in ends] for key,ends in doors.items()},
                walls=[[list(p) for p in ends] for ends in walls])


def lower_deck(name):
    deck = DECKS[name]
    w, h = deck['width']/2, deck['length']/2
    zones = deck_zones(name)
    area = zone_areas([-w, -h, w, h], zones)
    require(abs(area['unallocated']) < .001, 'Account for the whole gross floor')
    fit = barrel_fit(**deck, radius=D['moduleRadius'], axis=D['deckOffset'], barrel=D['barrel'],
                     shaft_pitch=D['liftAxis']*2, shaft_radius=D['liftRadius'])
    require(min(fit.values()) > 0, 'Support deck is too large')
    path = [[0, -FACE], [0, FACE]]
    obstacles = {key: box for key, box in zones.items() if key != 'Passage'}
    turns = [[0, 16], [0, -16]]
    clear = route_clearance(path, ROUTES['clearWidth'], obstacles)
    turn = route_clearance(path, ROUTES['clearWidth'], obstacles, turns, ROUTES['turnDiameter'])
    require(min(clear['gap'], turn['gap']) >= -1e-6, 'No room to pass between allocations')
    walls = partitions(obstacles) if name=='crew' else {}
    return dict(**deck, **walls, radius=SPIN['radius']-deck['floor'], bounds=[-w, -h, w, h],
                grossArea=area['gross'], transfers=path, turnCenters=turns, lengthToFaces=route_length(path),
                zones=zones, areas=area['allocations'], gaps=fit, straightSideGap=clear['gap'],
                minimumSideGap=turn['gap'])


def links(name, path):
    v0 = SLOTS[name]['roomOriginY']
    u, v = path[-1]
    sign = math.copysign(1, u)
    head = v0+D['liftAxis']
    inbound = [[0, v0-FACE], path[0]]
    if name == 'lobby':
        extra = []
    elif name == 'experience':
        u = sign*10.85
        extra = [[u, math.tan(math.radians(15))*u]]
    else:
        u = sign*(ROOMS[name]['width']/2 + 1.6)
        extra = [[u, v]]
    outbound = [path[-1], *extra, [u, head], [sign*D['liftRadius'], head]]
    return inbound, outbound


def footpaths(name):
    info = ROUTES['rooms'][name]
    u, v, w, d = info['service']
    pad = [u-w/2, v-d/2, u+w/2, v+d/2]
    room, slot = ROOMS[name], SLOTS[name]
    v0 = slot['roomOriginY']
    runs = []
    for i, path in enumerate(info['paths']):
        require(path[0] == room['reserve'], f'{name} rear exit datum')
        end = room['entry'] if not i else [-room['entry'][0], room['entry'][1]]
        require(path[-1] == end, f'{name} entry datum')
        inbound, outbound = links(name, path)
        bends = [p for p in info['turns'] if p in path]
        pad_gap = route_clearance(path, ROUTES['clearWidth'], {'pad': pad}, bends, ROUTES['turnDiameter'])
        require(pad_gap['gap'] > 0, f'{name} service panel obstructs passage')
        run = [*inbound[:-1], *path, *outbound[1:]]
        width = max(abs(x) for x, y in run) + ROUTES['turnDiameter']/2
        length = max(abs(y-v0) for x, y in run) + ROUTES['turnDiameter']/2
        fit = barrel_fit(2*width, 2*length, 0, ROUTES['clearHeight'], D['moduleRadius'], D['deckOffset'],
                         D['barrel'], 2*D['liftAxis'], D['liftRadius'])
        require(fit['shell'] > 0 and fit['end'] > 0, f'{name} path reaches exterior')
        runs.append(dict(entry='05' if i else '01', rear=inbound, room=path, gallery=outbound,
                         toRear=route_length(inbound), inside=route_length(path), toLift=route_length(outbound),
                         lengthToFaces=route_length(run), turnCenters=bends, workPadGap=pad_gap['gap'],
                         barrelBoxGap=fit['shell']))
    require(all(turn in sum(info['paths'], []) for turn in info['turns']), 'Unattached turn center')
    return dict(id=slot['id'], room=room['name'], originV=v0, liftAxisV=[v0-D['liftAxis'], v0+D['liftAxis']],
                feature=room['feature'], taskPad=pad, routes=runs)


def compute():
    require(set(SLOTS) == set(ROUTES['rooms']), 'Incomplete room route register')
    require(ROUTES['doorWidth'] >= ROUTES['clearWidth'] and ROUTES['doorHeight'] >= ROUTES['clearHeight'],
            'Door closing plane is narrower than travel allowance')
    decks = {key: lower_deck(key) for key in DECKS}
    berth_slots = [key for key in decks['crew']['zones'] if key.startswith('Q')]
    require(set(CABINS['replacement']).issubset(SLOTS) and
            set(CABINS['replacement'].values()).issubset(berth_slots), 'Unassigned replacement berth')
    require(len(berth_slots)*len(SLOTS) == HAB['crew'], 'Berth count and complement differ')
    gap = SERVICE['access'] - SERVICE['drawer'] - SERVICE['operator']
    between = decks['crew']['floor'] - decks['service']['floor'] - decks['service']['height']
    decks['crew']['aboveCeiling'] = -decks['crew']['floor']-decks['crew']['height']
    decks['service']['aboveCeiling'] = between
    require(min(gap, between, decks['crew']['aboveCeiling']) > 0, 'Allow for service access and structure')
    tr = TRANSFER
    def column(density):
        return radial_transfer(SPIN['rpm'], D['spokeLoadRadius'], SPIN['radius'], tr['speed'], density)
    air = column(HAB['gasDensity'])
    hydro = column(tr['waterDensity'])
    transport = dict(**tr, start=D['spokeLoadRadius'], end=SPIN['radius'],
                     travel=SPIN['radius']-D['spokeLoadRadius'], airDensity=HAB['gasDensity'],
                     pressureRiseAir=air['pressure'], pressureRiseWater=hydro['pressure'],
                     initialAcceleration=air['inner'], deckAcceleration=air['outer'],
                     transverseAcceleration=air['transverse'], omega=rotation()['omegaRadS'],
                     bore=D['clearBore'], radialGap=turning_margin(*tr['liftFootprint'], D['clearBore']),
                     litterGap=turning_margin(*tr['litter'], ROUTES['turnDiameter']))
    require(min(transport['litterGap'], transport['radialGap']) > 0, 'Rigid envelopes conflict')
    on_main = len(CABINS['replacement'])
    spaces = dict(crew=HAB['crew'], units=len(SLOTS), lowerBerths=HAB['crew']-on_main, mainBerths=on_main,
                  replacements=CABINS['replacement'], drawerGap=gap, interdeck=between)
    flow = habitat()
    water = dict(personDaily=HAB['waterKgDay'], days=HAB['waterDays'], outageDays=HAB['minimumBufferDays'],
                 recovery=HAB['recovery'], processed=flow['waterProcessedKgDay'], makeup=flow['waterTopUpKgDay'],
                 nominal=flow['nominalWaterKg'], buffer=flow['unrecoveredBufferKg'],
                 perModule=(flow['nominalWaterKg']+flow['unrecoveredBufferKg'])/len(SLOTS))
    apertures = dict(widthMarginEachSide=(ROUTES['doorWidth']-ROUTES['clearWidth'])/2,
                     headMargin=ROUTES['doorHeight']-ROUTES['clearHeight'])
    return dict(issue=CONFIG['issue'], status=CONFIG['status'],
                units='m, m², s, m/s, m/s², rad/s, Pa, kg, kg/m³, kg/day. Water durations in days.',
                method='Flat decks and static rectangular allocations. Above-ceiling space extends to the next floor before structure and furnishings. Path lengths sum segments between lift faces. '
                       'All route widths, turn pads, doors, lift and litter dimensions are proposals. '
                       'Shell checks use an outer cylinder. These checks omit structural thickness, opening motion, '
                       'mesh interference, assisted movement and failure cases.',
                axes='Room routes use u, v. Lower decks use u, a where a = v − originV. Boxes use xmin, ymin, xmax, ymax.',
                allowances={k: v for k, v in ROUTES.items() if k != 'rooms'}, door=apertures, occupancy=spaces,
                rooms={key: footpaths(key) for key in SLOTS}, decks=decks, service=SERVICE, transfer=transport,
                water=water, sources=SUPPORT['sources'])
