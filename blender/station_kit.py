# Arcadia enamel signs, frame markings, utility hatches and modular rack hardware

mat('titanium', (0.27, 0.305, 0.36), 0.29, 0.77, var=0.065)
mat('graphite', (0.024, 0.034, 0.05), 0.32, 0.4, var=0.05)
mat('ceramic', (.735, .704, .648), 0.34, 0.06, 1.53, 0.14, var=0.045)
mat('signal', (.96, .162, .018), 0.37, 0.18, 1.45, 0.26, var=0.05)
mat('umbilical', (0.033, 0.093, 0.137), 0.48, 0.17, var=0.045)


def optic(name, position, rotation, radius, depth, material, group, count=16):
    lathe(name, [(0, 0), (radius, 0), (radius, depth * .88), (radius * .88, depth), (0, depth)],
          material, group, segs=count, closed=False, M=position @ T((0, 0, 0), rotation))


def insignia(M, radius):
    trans = M @ Matrix.Diagonal((radius / 24, radius / 24, radius / 24, 1))
    for side in (-1, 1):
        coil = trans @ T((4.2 * side, .64 * side, .6 * side), (0, 0, -math.radians(27)))
        bm = bmesh.new()
        rings = []
        for i in range(48):
            t = 2 * pi * i / 48
            f = Vector((12.1 * math.cos(t), 21.2 * math.sin(t), 0))
            n = Vector((21.2 * math.cos(t), 12.1 * math.sin(t), 0)).normalized()
            rings.append([bm.verts.new(f + n * (1.1 * math.cos(a * pi / 3)) + Vector((0, 0, .47 * math.sin(a * pi / 3)))) for a in range(6)])
        for i, row in enumerate(rings):
            prev = rings[i - 1]
            for a in range(6):
                bm.faces.new((row[a], row[a - 1], prev[a - 1], prev[a]))
        finish('wheel', bm, None, em='ice' if side > 0 else 'amber', M=coil)
    for x, y in ((-15.65, 3.33), (5, -15.23), (10.7, 11.89)):
        rod('spoke', (x * .221, y * .221, 2.581), (x * .975, y * .975, 2.581), .89, None, None, M=trans, em='white', n=6)
        rod('pod', (x, y, 1.468), (x, y, 3.79), 2.4, None, None, M=trans, em='white', n=12)
    torus('hub', 3.55, .93, trans @ T((0, 0, 2.55)), em='white', segs=18)


def plate(M, code, title, width=1.75, grp='props'):
    tone = 'ice' if code.startswith('A') else 'amber'
    face = M @ Matrix.Diagonal((width, width, width, 1))
    box('surround', -.5, .5, -.175, .175, -.038, .012, 'titanium', grp, bevel=.019, M=face)
    box('ident', -.49, .49, -.163, .163, .004, .019, 'graphite', grp, bevel=.013, M=face)
    box('optic_divider', -.175, -.171, -.095, .095, .011, .024, em=tone, M=face)
    insignia(face @ T((-.326, 0, .032)), .115)
    text3d('designation', code, .147, face @ T((.132, -.018, .02)), tone, 1.22, .005)
    text3d('station_function', title, min(.051, .77 / len(title)), face @ T((.132, -.094, .02)), 'mark', 1.21, .005)
    for side in (-1, 1):
        for edge in (-1, 1):
            optic('plate_socket', face @ T((.459 * side, .132 * edge, .014)), (0, 0, 0), .008, .011, 'titanium', grp, 6)


def handrail(M, length, m='signal', grp='props'):
    for sign in (-1, 1):
        cy = sign * length / 2
        box('rail_standoff', -.05, .05, cy - .05, cy + .05, -.03, .04, 'graphite', grp, bevel=.012, M=M)
        rod('socket', (0, cy, .035), (0, cy, .118), .031, 'titanium', grp, M=M)
        rod('return', (0, cy * .998, .11), (0, cy - sign * .05, .165), .021, m, grp, M=M)
    rod('grab', (0, -.5 * length + .045, .16), (0, .5 * length - .045, .16), .021, m, grp, M=M, n=10)


def relay_module(M, slots=5, grp='props'):
    height = .186 * slots
    box('rack', -.566, .566, -.089, height + .063, -.392, .014, 'graphite', grp, bevel=.024, M=M)
    for d in (-1, 1):
        box('rack_edge', d * .503, d * .571, -.05, height + .031, .008, .048, 'titanium', grp, bevel=.011, M=M)
    for i in range(slots):
        frame = M @ T((0, i * .186, .009))
        box('line_unit', -.494, .494, 0, .178, -.02, .062, 'wall2', grp, bevel=.012, M=frame)
        box('vent', -.3, .2, .033, .145, .054, .073, 'dark', grp, bevel=.009, M=frame)
        for j in range(4):
            l = .044 + .024 * j
            box('fin', -.286, .184, l, l + .008, .069, .08, 'titanium', grp, M=frame)
        for j in range(3):
            x = .277 + j * .064
            box('pixel', x, x + .034, .069, .098, .06, .066, em=('ice', 'mark', 'gate', 'amber')[(i + j) % 4], M=frame)
        optic('socket', frame @ T((-.4, .089, .056)), (0, 0, 0), .056, .041, 'graphite', grp, 12)
        optic('plug', frame @ T((-.4, .089, .089)), (0, 0, 0), .033, .027, 'titanium', grp, 10)
