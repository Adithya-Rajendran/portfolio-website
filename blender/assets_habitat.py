# Deck fittings, resilient seating, irrigation vessels and mobile inspection hardware
def ribbed_inset(M, width, height, group, pitch=.118, horizontal=False):
    box('backing', -width / 2, width / 2, -height / 2, height / 2, -.04, .012, 'seal', group, M=M)
    if horizontal:
        M = M @ Matrix.Rotation(pi / 2, 4, 'Z')
        width, height = height, width
    for i, (x0, x1) in enumerate(profiles.panels(-width / 2, width / 2, pitch, .017)):
        box('acoustic', x0, x1, -height / 2 + .007, height / 2 - .007, .006, .047, ('veneer', 'reed', 'veneer', 'burl')[i % 4], group, M=M)


def seat_bank(M, length, group, count=3):
    box('recess', -.41, .372, -length / 2, length / 2, -.008, .163, 'marine', group, M=M, bevel=.014)
    box('seat_carrier', -.463, .422, -length / 2, length / 2, .131, .352, 'veneer', group, M=M, bevel=.031)
    box('seat_lip', .415, .43, -length / 2+.016, length / 2-.016, .29, .323, 'satin', group, M=M)
    box('floor_wash', .368, .386, -length*.488, length*.488, .097, .128, em='wash', M=M)
    box('seat_return', -.451, -.338, -length / 2, length / 2, .317, 1.064, 'veneer', group, M=M, bevel=.037)
    for y in profiles.centers(-length/2, length/2, count, .062):
        w = (length-.124) / count-.019
        boxed_cushion('seat_pad', M @ T((.051, y, .428)), .743, w, .174, 'sofa', group)
        boxed_cushion('lumbar', M @ T((-.228, y, .772), (0, -.124, 0)) @ Matrix.Rotation(pi/2, 4, 'Y'), .587, w, .202, 'sofa', group)
        box('service_drawer', .416, .433, y-w*.48, y+w*.48, .16, .28, 'burl', group, M=M)
        box('pull', .429, .453, y-.082, y+.082, .204, .231, 'satin', group, M=M)
    for d in (-1, 1):
        y = d * (length/2-.026)
        box('arm', -.416, .437, y-.037, y+.037, .286, .678, 'veneer', group, M=M, bevel=.033)
        box('arm_pad', -.385, .416, y-.044, y+.044, .666, .701, 'satin', group, M=M, bevel=.014)


def irrigator(M, r, h, height, seed, group='props', tree=False):
    lathe('irrigation_base', [(0, -.005), (.78*r, -.005), (.84*r, .063), (.84*r, .166), (0, .166)],
          'marine', group, M=M, closed=False, segs=24)
    lathe('planter', [(.82*r, .114), (.898*r, .123), (r, h-.102), (.99*r, h-.028), (.949*r, h), (.873*r, h), (.872*r, h-.094), (.67*r, .119)],
          'ceramic', group, M=M, segs=28)
    lathe('collar', [(.987*r, h-.113), (1.013*r, h-.11), (1.013*r, h-.075), (.987*r, h-.075)], 'satin', group, M=M, segs=28)
    optic('root_mat', M @ T((0, 0, h-.096)), (0, 0, 0), .884*r, .045, 'soil', group, 28)
    box('meter', r*.954, r*1.026, -.052, .052, h-.278, h-.109, 'graphite', group, M=M, bevel=.012)
    box('water', r*1.018, r*1.04, -.021, .021, h-.256, h-.164, em='gate', M=M)
    root = M @ Vector((0, 0, h-.054))
    if tree:
        canopy(root, height, seed)
        planting(root, .467, seed+37, 8)
    else:
        planting(root, height, seed, 13, plumes=True)


def canopy(base, height, seed):
    rng = random.Random(seed)
    leaves = [bmesh.new() for _ in range(3)]
    up = Vector((0, 0, 1))
    def spray(origin, along):
        side = up.cross(along).normalized()
        for band in (-1, 1):
            for i in range(5):
                a = origin + along * (.34*i-1.12) * .177
                d = (along*.68 + side*band*rng.uniform(.49, .91) + up*rng.uniform(-.89, .24)).normalized()
                span = up.cross(d).normalized()
                length = rng.uniform(.127, .211) * (height/2.2)
                w = length*rng.uniform(.217, .284)
                mid = a + d*length*.54
                bm = leaves[rng.choices((0, 1, 2), (3, 6, 2))[0]]
                ax, tip, crease, left, right = [bm.verts.new(p) for p in (a, a+d*length-up*w, mid+up*w*.55, mid+span*w, mid-span*w)]
                for face in ((ax, left, crease), (left, tip, crease), (tip, right, crease), (right, ax, crease)):
                    bm.faces.new(face).smooth = True
    trunk = base
    for i in range(9):
        azimuth = i*2.4 + seed + rng.uniform(-.37, .37)
        radial = Vector((math.cos(azimuth), math.sin(azimuth), 0))
        joint = trunk + height * (radial*.037 + up*(.226 if i == 0 else .079))
        rod('stem', trunk, joint, height*(.016-.0014*i), 'bark', 'props', n=7)
        trunk = joint
        crotch = joint + height*(radial*(.12-.008*i) + up*.117)
        rod('fork', joint, crotch, .016, 'bark', 'props', n=6)
        for d in (-1, 0, 1):
            branch = (radial + up.cross(radial)*d*.856 + up*rng.uniform(.38, 1.332)).normalized()
            tip = crotch + branch*height*(.21-.009*i)*rng.uniform(.802,1.072)
            rod('shoot', crotch, tip, .007, 'bark', 'props', n=5)
            spray(tip, branch)
            out = up.cross(branch).normalized()
            for k in (-1, 1):
                twig = (branch + out*k*.977 + up*rng.uniform(-.681, .584)).normalized()
                start = crotch.lerp(tip, rng.uniform(.443, .748))
                end = start + twig*height*.116
                rod('twig', start, end, .004, 'bark', 'props', n=4)
                spray(end, twig)
    for bm, shade in zip(leaves, ('leaf_deep', 'leaf', 'leaf_sage')):
        finish('folioles', bm, shade, 'props', keep_normals=True)


def surveyor(room, group='props'):
    x, y, azimuth = json.loads((Path(HERE) / 'surveyors.json').read_text())[room]
    M = T((x,y,0), (0,0,azimuth))
    def slab(name, point, size, m, radius=.0):
        rbox(name, size, M @ T(point), m, group, radius, seg=2)
    slab('chassis', (0, 0, .277), (.942, .609, .273), 'marine', .07)
    slab('rover_shell', (0, 0, .451), (.905, .685, .247), 'ceramic', .067)
    slab('bumper', (.472, 0, .286), (.081, .663, .126), 'seal', .039)
    slab('service_lid', (-.186, 0, .581), (.39, .546, .04), 'titanium', .022)
    for side in (-1, 1):
        for x in (-.322, .322):
            wheel = M @ T((x, side*.354, .185), (-side*pi/2, 0, 0))
            lathe('tire', [(.083, -.092), (.146, -.092), (.181, -.071), (.181, .066), (.161, .091), (.076, .092)], 'seal', group, M=wheel, segs=22)
            for k in range(18):
                tread = wheel @ Matrix.Rotation(2*pi*k/18, 4, 'Z') @ T((.18, 0, 0))
                rbox('tread', (.014, .026, .118), tread, 'graphite', group)
            optic('rim', wheel, (0, 0, 0), .109, .097, 'satin', group, 18)
            optic('hub', wheel @ T((0, 0, .091)), (0, 0, 0), .066, .038, 'marine', group, 12)
            optic('cap', wheel @ T((0, 0, .126)), (0, 0, 0), .039, .014, 'signal', group, 8)
        slab('fender', (0, side*.348, .429), (.94, .067, .077), 'signal', .018)
        for x in (-.31, .28):
            slab('latch', (x, side*.344, .503), (.063, .027, .102), 'graphite', .008)
        optic('range', M @ T((.442, side*.221, .475)), (0, pi/2, 0), .048, .041, 'glasstop', group)
    for x in profiles.centers(-.37, -.08, 7):
        slab('cooling', (x, 0, .604), (.024, .392, .012), 'marine')
    for r, z, d, m in ((.161, .538, .081, 'marine'), (.147, .615, .074, 'satin'), (.135, .681, .037, 'signal')):
        optic('azimuth', M @ T((.149, 0, z)), (0, 0, 0), r, d, m, group, 24)
    pivots = [(.15, 0, .742), (-.12, 0, 1.188), (.144, 0, 1.694)]
    for i, p in enumerate(pivots):
        for s in (-1, 1):
            armature = M @ T((0, .056*s, 0))
            if i:
                a, b = map(Vector, pivots[i-1:i+1])
                beam = armature @ Matrix.Translation((a+b)/2) @ (b-a).to_track_quat('Z', 'Y').to_matrix().to_4x4()
                rbox('strut', (.072, .051, (b-a).length), beam, 'satin', group, .009)
            joint = armature @ T(p, (0, 0, 0))
            optic('servo', joint, (-s*pi/2, 0, 0), .103, .051, 'graphite', group)
            optic('rotor', joint @ T((0, s*.05, 0)), (-s*pi/2, 0, 0), .068, .02, 'titanium', group)
            optic('index', joint @ T((0, s*.066, 0)), (-s*pi/2, 0, 0), .026, .014, 'signal', group, 6)
    slab('camera_mount', (.147, 0, 1.78), (.137, .2, .156), 'marine', .026)
    slab('camera', (.148, 0, 1.904), (.212, .547, .213), 'ceramic', .061)
    slab('visor', (.246, 0, 1.902), (.048, .497, .152), 'graphite', .025)
    for k in (-1, 0, 1):
        eye = M @ T((.254, k*.164, 1.904), (0, pi/2, 0))
        optic('lens_ring', eye, (0, 0, 0), .067, .047, 'titanium', group, 16)
        optic('sensor_glass', eye @ T((0, 0, .039)), (0, 0, 0), .053, .023, 'glasstop', group, 20)
        optic('objective', eye @ T((0, 0, .06)), (0, 0, 0), .028, .007, 'umbilical', group, 14)
    box('running', .27, .281, -.106, -.079, 1.916, 1.938, em='gate', M=M)
    box('beacon', .448, .463, -.14, .14, .447, .483, em='panel_day', M=M)
