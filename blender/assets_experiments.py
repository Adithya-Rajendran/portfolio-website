# Instrument models for the perception, computing and station exhibits in the fabrication bay
import json

with open(os.path.join(HERE, '..', 'station', 'design.json'), encoding='utf-8') as spec:
    LAB = json.load(spec)

with open(os.path.join(HERE, 'inspection.json'), encoding='utf-8') as spec:
    INSPECTION = json.load(spec)

mat('logic', (.019, .113, .113), .31, .52, var=.08)
mat('bookcloth', (.082, .172, .24), .93, var=.15)
MAQUETTE_SCALE = 100


def a_perception(M, i=0):
    rig = M @ T((0, 0, 0), (0, 0, -math.radians(28)))
    a_rover(rig)
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                center = Vector((.889 * x, .817 * y, .874 + .838 * z))
                for u, delta in enumerate(((-x * .184, 0, 0), (0, -y * .173, 0), (0, 0, -z * .179))):
                    rod('bounds', center + Vector(delta) * .037, center + Vector(delta), .007 - .0016 * u, None, None, M=rig, n=7, em='cool')
    for j in (-1, 1):
        optic('focus_ring', rig @ T((.633, .108 * j, 1.507)), (0, pi / 2, 0), .035, .011, 'titanium', 'props')
        rod('range', (.64, .108 * j, 1.507), (.65, .108 * j, 1.507), .021, None, None, M=rig, n=16, em='ice')
        box('deck_trim', -.552, .551, j * .417, j * .401, .628, .683, 'signal', 'props', M=rig)
    for j in range(3):
        x = -.45 + .118 * j
        box('vision', x, x + .072, -.458, -.405, .623, .69, 'graphite', 'props', M=rig, bevel=.003)
    board = M @ Matrix.Rotation(math.radians(62), 4, 'Z') @ T((0, .115, -.011))
    box('fiducial', -.518, .518, .828, .906, .011, .898, 'graphite', 'props', M=board, bevel=.042)
    for y in range(6):
        for x in range(7):
            if (x + y) % 2 == 0:
                box('fiducial_mark', x * .132 - .462, x * .132 - .33, .823, .835, y * .132 + .07, y * .132 + .202,
                    'ceramic', 'props', M=board)


def a_reacquire(M, i=1):
    rig = M @ T(INSPECTION['offset'], (0, 0, math.radians(INSPECTION['heading'])))
    a_manipulator(rig)
    box('lab_fence', -.515, .515, .543, .614, .034, .745, 'graphite', 'props', M=rig, bevel=.025)
    box('shelf', .311, 1.289, -.381, .235, .222, .301, 'titanium', 'props', M=rig, bevel=.024)
    for x in (.373, 1.13):
        for y in (-.314, .169):
            rod('shelf_foot', (x, y, -.007), (x, y, .261), .024, 'steel', 'props', M=rig)
    for j, h in enumerate((.358, .433, .402)):
        p = rig @ T((.412 + j * .082, .005, .303))
        box('textblock', -.028, .028, -.165, .168, -.004, h, 'crate_w', 'props', M=p)
        for side in (-1, 1):
            box('cover', side * .034, side * .023, -.177, .176, -.012, h + .008, ('bookcloth', 'signal', 'bookcloth')[j], 'props', M=p, bevel=.003)
        box('binding', -.039, .039, .163, .184, -.005, h + .012, ('bookcloth', 'signal', 'bookcloth')[j], 'props', M=p, bevel=.006)
        for z in (h - .102, h - .081):
            box('title', -.029, .029, .181, .19, z, z + .009, 'brass', 'props', M=p)
    scale = rig @ T(INSPECTION['clock'], (pi / 2, 0, pi))
    box('chess_clock', -.244, .244, -.144, .131, -.096, .048, 'signal', 'props', M=scale, bevel=.027)
    for sign in (-1, 1):
        hub = scale @ T((INSPECTION['dial'] * sign, 0, INSPECTION['bezel']))
        x, y, z = INSPECTION['button']
        y += INSPECTION['stroke'] * sign
        optic('bezel', hub, (0, 0, 0), .106, .021, 'graphite', 'props', 24)
        optic('enamel', hub @ T((0, 0, .016)), (0, 0, 0), .091, .011, 'ceramic', 'props', 24)
        rod('minute', (0, 0, .031), (.014 * sign, .074, .031), .005, 'graphite', 'props', M=hub)
        rod('hour', (0, 0, .034), (-.05, -.018 * sign, .034), .007, 'graphite', 'props', M=hub)
        rod('pusher', (x, .109, z), (x, y - .01, z), .029, 'graphite', 'props', M=hub)
        for n in range(12):
            tick = hub @ Matrix.Rotation(n * pi / 6, 4, 'Z')
            box('scale', .064 if n % 3 == 0 else .073, .083, -.003, .003, .026, .029,
                'signal' if n == 3 else 'graphite', 'props', M=tick)
        optic('pivot', hub @ T((0, 0, .032)), (0, 0, 0), .009, .011, 'signal', 'props', 8)
        rod('clock_stop', (x, y - .01, z), (x, y, z), .041,
            'titanium', 'props', M=hub)
        for col in range(2):
            box('foot', -.051, .051, -.157, -.133, -.089 + .102 * col, -.049 + .102 * col, 'graphite', 'props', M=hub)
    for i in range(4):
        base = -.378 + .228 * i
        box('gate_slot', base, base + .162, .611, .621, .13, .642, 'titanium', 'props', M=rig, bevel=.004)
    for h in (.191, .626):
        box('fence_rib', -.402, .402, .609, .629, h, h + .013, 'signal', 'props', M=rig)
    for x in (-.399, .399):
        rod('fence_pillar', (x, .58, -.013), (x, .58, .783), .055, 'titanium', 'props', M=rig)
        rod('fence_cap', (x, .58, .78), (x, .58, .799), .061, None, None, M=rig, em='beacon')
    for j in range(3):
        p = rig @ T((.412 + j * .082, .005, .303))
        for k in range(4):
            h = .047 + k * .023
            box('spine_rule', -.016, .016, .181, .19, h, h + .007, 'ceramic' if k <= j else 'graphite', 'props', M=p)
    wire = [(1.452, .081, 1.318), (1.499, .136, 1.309), (1.567, .128, 1.247), (1.572, .086, 1.105),
            (1.566, .043, 1.076), (1.542, .037, 1.074)]
    for a, b in zip(wire, wire[1:]):
        rod('imager_bus', a, b, .013, 'graphite', 'props', M=rig)
    head = rig @ T((1.46, 0, 1.083))
    box('imager_board', -.091, .091, -.054, .054, -.038, .023, 'logic', 'props', M=head, bevel=.005)
    optic('imager', head @ T((0, 0, -.026)), (pi, 0, 0), .045, .079, 'graphite', 'props', 16)
    torus('sight', .034, .005, head @ T((0, 0, -.106)), em='cool', segs=16)


def a_compute(M, i=2):
    M = M @ T((0, 0, 0), (0, 0, math.radians(20)))
    box('enclosure', -.762, .762, -.653, .653, -.006, .179, 'titanium', 'props', M=M, bevel=.061)
    box('io_panel', -.581, .581, -.673, -.622, .013, .142, 'graphite', 'props', M=M, bevel=.021)
    for i in range(5):
        x = -.54 + i * .145
        box('io', x, x + .1, -.679, -.661, .058, .105, 'brass', 'props', M=M, bevel=.005)
    for x in (-.617, .617):
        for y in (-.518, .518):
            rod('column', (x, y, .159), (x, y, 1.815), .023, 'titanium', 'props', M=M)
            for z in (.28, .536, 1.379):
                rod('spacer', (x, y, z - .039), (x, y, z), .055, 'brass', 'props', M=M, n=12)
    box('board', -.715, .715, -.61, .61, .273, .322, 'logic', 'props', M=M, bevel=.017)
    box('substrate', -.441, .441, -.464, .464, .314, .36, 'graphite', 'props', M=M, bevel=.019)
    for side in (-1, 1):
        for n in range(4):
            y = -.355 + .186 * n
            box('bank', .469 * side, .694 * side, y, y + .154, .311, .397, 'graphite', 'props', M=M, bevel=.016)
            for j in range(3):
                box('trace', .312 * side, .528 * side, y + .025 * j, y + .025 * j + .014, .319, .327, 'brass', 'props', M=M)
    box('chiplet', -.366, .366, -.38, .38, .341, .477, 'titanium', 'props', M=M, bevel=.018)
    box('heat_spreader', -.69, .69, -.59, .59, .528, .617, 'copper', 'props', M=M, bevel=.027)
    for n in range(17):
        x = -.566 + n * .069
        box('fin', x, x + .02, -.491, .491, .603, 1.094, 'titanium', 'props', M=M)
    for side in (-1, 1):
        for j in range(3):
            y = -.388 + .329 * j
            rod('heat_pipe', (.541 * side, y, .56), (.763 * side, y, .56), .04, 'copper', 'props', M=M, n=10)
            rod('return_pipe', (.734 * side, y, .552), (.734 * side, y, 1.033), .04, 'copper', 'props', M=M, n=10)
            rod('heat_pipe', (.739 * side, y, 1.008), (.427 * side, y, 1.008), .04, 'copper', 'props', M=M, n=10)
    lathe('fan', [(.439, 1.131), (.57, 1.131), (.581, 1.29), (.442, 1.29)], 'graphite', 'props', segs=40, M=M)
    torus('cooling', .568, .014, M @ T((0, 0, 1.245)), em='cool', segs=40)
    optic('fan_hub', M @ T((0, 0, 1.072)), (0, 0, 0), .117, .204, 'titanium', 'props')
    for n in range(11):
        box('blade', .089, .449, -.06, .061, -.015, .025, 'graphite', 'props',
            M=M @ T((0, 0, 1.212), (.46, 0, n * 2 * pi / 11)), bevel=.013)
    for n in range(5):
        x = -.49 + n * .145
        for j in range(2):
            box('port', x - .034, x + .034, -.683, -.671, .063 + .019 * j, .076 + .019 * j, 'graphite', 'props', M=M)
        box('io_status', x - .033, x - .007, -.678, -.669, .115, .124, em='beacon' if n == 2 else 'cool', M=M)
    for k in range(8):
        x = .234 + k * .038
        box('air_slot', x, x + .019, -.681, -.647, .044, .113, 'titanium', 'props', M=M)
    for side in (-1, 1):
        for j in range(3):
            y = -.388 + .329 * j
            for z in (.632, .948):
                rod('crimp', (.734 * side, y, z), (.734 * side, y, z + .04), .056, 'graphite', 'props', M=M, n=10)
        x = side * .617
        for y in (-.518, .518):
            for z in (.183, 1.471):
                rod('corner', (x,y,z - .041), (x,y,z + .069), .061, 'graphite', 'props', M=M, n=10)
                rod('datum', (x,y,z + .027), (x,y,z + .044), .064, 'signal', 'props', M=M, n=10)
            for z in (1.128, 1.266):
                rod('fan_mount', (x, y, z), (x * .579, y * .59, z), .021, 'titanium', 'props', M=M)
        box('memory', .136 * side, .558 * side, -.573, -.482, .308, .385, 'graphite', 'props', M=M, bevel=.011)
        for n in range(9):
            x = (.149 + .045 * n) * side
            box('bus', x, x + side * .018, -.586, -.565, .323, .366, 'brass', 'props', M=M)
        for i in range(3):
            x = (.492 + i * .059) * side
            box('socket', x, x + side * .035, -.655, -.601, 1.613, 1.741, 'graphite', 'props', M=M)
        for z in (1.593, 1.765):
            box('knurl', .471 * side, .653 * side, -.654, -.609, z, z + .014, 'signal', 'props', M=M)
        for n in range(9):
            y = -.407 + n * .09
            box('exhaust', .727 * side, .755 * side, y, y + .054, 1.581, 1.764, 'graphite', 'props', M=M)
        for z in (.112, 1.542):
            box('gasket', .718 * side, .76 * side, -.523, .523, z, z + .021, 'graphite', 'props', M=M)
        for i in range(6):
            x = (.405 + .028 * i) * side
            box('test_pin', x, x + side * .014, -.598, -.574, .553, .591, 'titanium', 'props', M=M)
        base = [.428 * side, -.512, 1.532]
        cable = [base, (.405*side,-.498,1.45), (.409*side,-.42,1.371), (.374*side,-.322,1.291)]
        for a, b in zip(cable,cable[1:]):
            rod('supply', a,b,.014, 'signal' if side > 0 else 'graphite', 'props', M=M)
    for j in range(7):
        box('stage', -.172 + j * .05, -.145 + j * .05, -.596, -.585, .563, .579, M=M, em='beacon' if j > 3 else 'ice')
    box('lid', -.752, .752, -.647, .647, 1.537, 1.823, 'titanium', 'props', M=M, bevel=.067)
    box('badge', -.395, .395, -.661, -.591, 1.568, 1.793, 'graphite', 'props', M=M, bevel=.014)
    text3d('processor', 'GB10', .194, M @ T((0, -.667, 1.616), (pi / 2, 0, 0)), 'ice', 1.42, .011)
    for j in range(16):
        x = -.592 + .077 * j
        box('outlet', x, x + .039, -.473, .473, 1.798, 1.829, 'graphite', 'props', M=M)


def a_cloud(M, i=3):
    rack = M @ T((0, 0, 0), (0, 0, math.radians(-21)))
    def grille(face, width, rows):
        half = width / 2
        height = rows * .033 + .014
        box('air_return', -half, half, -height, height, -.005, .01, 'seal', 'props', M=face, bevel=.007, seg=1)
        for k in range(rows):
            blade = face @ T((0, (k - (rows - 1) / 2) * .066, .015), (.37, 0, 0))
            rbox('louvre', (width - .05, .024, .021), blade, 'titanium', 'props')
    for side in (-1, 1):
        x = side * .69
        box('stile', x - .048, x + .048, -.433, .421, -.008, 2.1, 'titanium', 'props', M=rack, bevel=.027)
        cover = rack @ wall_M(-side, side * .738, 0, 0)
        grille(cover @ T((0, 1.592, 0)), .624, 8)
        grille(cover @ T((0, .418, 0)), .624, 4)
        box('pull_recess', -.157, .157, 1.009, 1.104, -.004, .01, 'graphite', 'props', M=cover, bevel=.006, seg=1)
        box('pull_lip', -.131, .131, 1.063, 1.091, .006, .026, 'satin', 'props', M=cover)
        for z in (.408, 1.773):
            box('panel_catch', -.393, -.35, z - .061, z + .061, -.005, .019, 'graphite', 'props', M=cover)
            box('lock_tab', -.382, -.36, z - .036, z + .036, .014, .024, 'signal', 'props', M=cover)
        for y in (-.417, .407):
            rod('stud', (x, y, .171), (x, y, 1.933), .018, 'signal', 'props', M=rack)
        for j in range(4):
            z = .254 + j * .533
            rod('brace', (x, .286, z), (x, -.363, z + .203), .036, 'graphite', 'props', M=rack)
    for z in (0, 2.005):
        box('frame', -.769, .769, -.475, .473, z + .004, z + .119, 'graphite', 'props', M=rack, bevel=.016)
    front = rack @ T((0, -.414, .23), (pi / 2, 0, 0))
    relay_module(front, 8)
    handrail(front @ T((.59, .772, -.028)), 1.33)
    handrail(front @ T((-.59, .772, -.028)), 1.33)
    for y in range(3):
        for j in range(3):
            k = j + 3 * y
            x = -.468 + k * .111
            z = .028 * j + .017 * y
            p = front @ T((x, 0, 0))
            rod('port', (0, 1.587, .072), (0, 1.587, .144), .032, 'brass', 'props', M=p)
            pts = [(0, 1.587, .122), (.027, 1.577, .191 + z), (.047, 1.48, .251 + z),
                   (.057, 1.388 - .172 * y, .235), (.038, 1.385 - .17 * y, .059)]
            for a, b in zip(pts, pts[1:]):
                rod('patch', a, b, .014, ('signal', 'umbilical', 'ceramic')[y], 'props', M=p)
    box('switch', -.604, .604, 1.502, 1.724, -.328, .077, 'graphite', 'props', M=front, bevel=.021)
    box('strip', -.53, .53, 1.671, 1.688, .061, .083, em='cool', M=front)
    for side in (-1, 1):
        box('rail', side * .631, side * .568, -.384, .397, .093, 2.01, 'steel', 'props', M=rack)
    box('backplane', -.583, .583, .294, .383, .112, 2.026, 'wall2', 'props', M=rack)
    rear = rack @ T((0, .383, 0), (pi / 2, 0, pi))
    grille(rear @ T((0, 1.592, 0)), .99, 8)
    grille(rear @ T((0, .482, 0)), .99, 6)
    box('patch_panel', -.495, .495, .827, 1.18, -.01, .034, 'graphite', 'props', M=rear, bevel=.016, seg=1)
    for d in (-1, 1):
        optic('coupling', rear @ T((d * .387, 1.012, .025)), (0, 0, 0), .071, .044, 'satin', 'props', 8)
        optic('socket', rear @ T((d * .387, 1.012, .064)), (0, 0, 0), .044, .012, 'seal', 'props', 10)
        for j in range(3):
            port = rear @ T((d * (.049 + .094 * j), .972, .032))
            box('shield', -.046, .046, -.049, .049, -.005, .027, 'titanium', 'props', M=port)
            box('jack', -.033, .033, -.025, .032, .019, .032, 'seal', 'props', M=port)
            box('contacts', -.023, .023, -.021, -.011, .029, .035, 'brass', 'props', M=port)
            box('link', -.017, .017, .087, .101, -.003, .009, em='ice' if d > 0 else 'mark', M=port)
        grille(rack @ T((d * .352, 0, 2.124)), .58, 6)
    for j in range(8):
        z = .146 + .23 * j
        box('tray', -.625, .625, -.197, .375, z, z + .023, 'titanium', 'props', M=rack)


def a_maquette(M=I4):
    cfg = LAB['structure']
    wheels = LAB['spin']
    scale = MAQUETTE_SCALE
    axis = (wheels['radius'] - cfg['deckOffset']) / scale
    transverse = (0, pi / 2, 0)
    radius = cfg['spineRadius'] / scale
    end = cfg['spineLength'] / (2 * scale)
    rod('spine', (-end, 0, 0), (end, 0, 0), radius, 'ceramic', 'center', M=M, n=16)
    for d in (-1, 1):
        for j in (0, .78, .95, 1.35, 1.75, 1.86):
            if not j and d < 0:
                continue
            rod('node', (d * j - .035, 0, 0), (d * j + .035, 0, 0), radius * 1.44, 'graphite', 'center', M=M, n=12)
        tip = d * (end + cfg['portLength'] / scale)
        rod('dock', (d * (end - .02), 0, 0), (tip, 0, 0), cfg['portRadius'] / scale, 'titanium', 'center', M=M)
        torus('docking_light', .042, .009, M @ T((tip, 0, 0), transverse), em='ice', segs=16)
    for tech, roll, material in (('solar', 0, 'solar'), ('thermal', pi / 2, 'ceramic')):
        panel = LAB[tech]
        chord, span = panel['chord'] / (2 * scale), panel['span'] / scale
        base = panel['root'] / scale
        for x in panel['stations']:
            for side in (0, pi):
                wing = M @ T((x / scale, 0, 0), (roll + side, 0, 0))
                rod('hinge', (0, radius * .96, 0), (0, base + .033, 0), .023, 'brass', 'center', M=wing)
                box('panel', -chord, chord, base, base + span, -.009, .009, material, 'center', M=wing)
                for d in (-1, 1):
                    box('spar', d * (chord - .01), d * (chord + .005), base - .003, base + span + .004,
                        -.013, .013, 'titanium', 'center', M=wing)
                for j in range(6):
                    y = base + .023 + j * (.161 * span)
                    box('row', -chord - .003, chord + .003, y, y + .006, -.018, .018, 'graphite', 'center', M=wing)
    for item in wheels['rotors']:
        a = item['sign']
        color = 'cool' if a == 1 else 'amber'
        x = cfg['plane'] / scale * a
        hub = M @ T((x, 0, 0), transverse)
        half = cfg['hubSpan'] / (2 * scale)
        outer = cfg['hubOuter'] / scale
        lathe('hub', [(.08, -half), (outer, -half), (outer, half), (.08, half)], 'titanium', 'center', segs=32, M=hub)
        for side in (-1, 1):
            torus('clamp', outer, .019, M @ T((x + side * (half - .013), 0, 0), transverse), 'signal', 'center', segs=24)
        rin, rout, depth = cfg['rimInner'] / scale, cfg['rimOuter'] / scale, cfg['rimAxial'] / scale
        lathe('rim_web', [(rin, -depth), (rout, -depth), (rout, depth), (rin, depth)],
              'graphite', 'center', segs=cfg['bays'], M=hub)
        for side in (-1, 1):
            lathe('rim_lamp', [(rin + .011, (depth - .006) * side), (rin + .034, (depth - .006) * side),
                               (rin + .034, (depth + .008) * side), (rin + .011, (depth + .008) * side)],
                  em=color, segs=cfg['bays'], M=hub)
        for i in range(cfg['bays']):
            seam = M @ T((x, 0, 0), (math.tau * i / cfg['bays'], 0, 0))
            box('cassette', -.13, .13, rout - .012, rout + .006, -.067, .067,
                'signal' if i % 6 == 0 else 'ceramic', 'center', M=seam)
        for j, room in enumerate(item['locations']):
            theta = math.radians(item['phase'] + 360 * j / len(item['locations']))
            arm = M @ T((x, 0, 0), (theta, 0, 0))
            length = cfg['barrel'] / (2 * scale)
            r = cfg['moduleRadius'] / scale
            cap = cfg['head'] / scale
            lathe('pressure_module', [(0, -length - cap), (.103, -length - .039), (r, -length), (r, length),
                                      (.103, length + .039), (0, length + cap)],
                  'white', 'center', segs=20, closed=False, M=arm @ T((0, axis, 0), transverse))
            for d in (-1, 1):
                dx = cfg['liftAxis'] * d / scale
                rod('lift', (dx, .172, 0), (dx, axis - r * .91, 0), cfg['liftRadius'] / scale, 'white', 'center', M=arm, n=10)
                for frac in (.24, .65, 1.07, 1.5, 2.01):
                    rod('hoop', (dx, frac, 0), (dx, frac + .021, 0), .034, 'copper', 'center', M=arm)
                rod('pylon', (.113 * d, axis + .091, 0), (.113 * d, rin + .013, 0), .021, 'signal', 'center', M=arm)
                for j in (-1, 1):
                    rod('edge', (dx, .17, .046 * j), (dx, axis - .112, .046 * j), .006, 'titanium', 'center', M=arm, n=6)
                torus('window', .128, .011, arm @ T((d * .178, axis, 0), transverse), em=color, segs=20)
                torus('end_cap', .131, .013, arm @ T((d * length, axis, 0), transverse), 'signal', 'center', segs=20)
            rod('bridge', (-.203, 1.07, 0), (.203, 1.07, 0), .012, 'titanium', 'center', M=arm)
            rod('brace', (-.195, .672, 0), (.195, 1.52, 0), .008, 'titanium', 'center', M=arm)
            rod('brace', (.195, .672, 0), (-.195, 1.52, 0), .008, 'titanium', 'center', M=arm)
    for side in (-1, 1):
        y = .11 * side
        rod('collar', (-.139, y, .018), (.139, y, .018), .024, 'yellow', 'center', M=M)
        rod('rigging', (-.133, y, .012), (-.022, 0, 1.362), .009, 't_steel', 'center', M=M)
        rod('rigging', (.133, y, .012), (.022, 0, 1.362), .009, 't_steel', 'center', M=M)
        rod('yoke', (.115 * side, -.112, .033), (.115 * side, .112, .033), .024, 'yellow', 'center', M=M)


def a_exhibition_id(M, i=0):
    label = ('PERCEPTION', 'OCCLUSION', 'COMPUTE', 'OPENSTACK', 'ARCADIA')[i]
    box('metal', -.667, .667, -.224, .224, -.05, .018, 'titanium', 'props', M=M, bevel=.019)
    box('enamel', -.648, .648, -.204, .204, -.016, .035, 'graphite', 'props', M=M, bevel=.01)
    box('underline', -.55, .546, -.118, -.111, .026, .042, em='cool', M=M)
    text3d('case', label, .129, M @ T((.1, -.043, .038)), 'mark', 1.14, .007)
    text3d('ordinal', f'{i + 1:02}', .154, M @ T((-.47, -.049, .038)), 'ice', 1.05, .007)
    for d in (-1, 1):
        for edge in (-1, 1):
            optic('pin', M @ T((d * .606, edge * .157, .025)), (0, 0, 0), .011, .016, 'chrome', 'props', 6)


EXPERIMENTS = dict(perception=a_perception, reacquire=a_reacquire, compute=a_compute, cloud=a_cloud, maquette=a_maquette, exhibition_id=a_exhibition_id)
