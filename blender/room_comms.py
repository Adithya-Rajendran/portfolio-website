# Comms room
import os
_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'build_scene.py')).read()
exec(_src.split('_SHARED_KIT_END = True')[0], globals())

random.seed(31)
WD = 8.0; Y0, Y1 = -6.0, 12.0
HW, RISE = 4.2, 3.0; H = HW + RISE
CAM_POS = Vector((0, Y0 + 2.4, 1.6))
WIN_Z0, WIN_W = 0.6, 5.6
_lobby_el = math.atan2(5.65 - 1.65, 26.0 + 4.2)
PORTAL_C = Vector((0, Y1, CAM_POS.z + (Y1 - CAM_POS.y) * math.tan(_lobby_el)))
CAM_TGT = Vector((0.6, Y1, PORTAL_C.z - 0.55))
TERM = Vector((1.6, Y1 - 7.0, 0))
FIELD_Z = 1.62
CLOSE_POS = Vector((-1.2, Y1 - 8.0, 1.65)); CLOSE_TGT = Vector((-1.5, Y1 + 3, 2.2))
FLOOR_ROUGH = (.242, .298); FLOOR_IOR = 1.55

mat('shell', (.583, .604, .614), .477, .119, var=0.065, seams=(1.2, 1, 1))
mat('rib', (.702, .666, .609), 0.3, 0.0, 1.5, 0.3, var=0.05)
mat('linen', (.034, .154, .159), 0.84, var=.07)
mat('wood_l', (0.42, 0.26, 0.13), 0.5, var=0.1, seams=(0, 0.3, 0))
mat('frame', (0.03, 0.03, 0.035), 0.35, 0.8)
EM.update({'cove': ((.62, .812, 1.0), 3.4), 'orb': ((1.0, 0.84, 0.66), 6.0), 'field': ((0.62, 0.9, 1.0), 1.2), 'cool': ((0.5, 0.82, 1.0), 1.6)})
for k in ('cove', 'orb', 'field', 'cool'):
    mat('EM_' + k, (0, 0, 0), 0.5, emis=EM[k][0], estr=EM[k][1])
def spot(name, loc, watts, color=(1.0, 0.84, 0.66), size=100):
    l = bpy.data.lights.new(name, 'SPOT'); l.energy = watts; l.color = color; l.spot_size = math.radians(size); l.spot_blend = 0.5; l.shadow_soft_size = 0.08
    o = bpy.data.objects.new(name, l); COL.objects.link(o); o.location = loc
    o.visible_glossy = False
    return o
def vault(r, n=24):
    return [((WD + r) * math.cos(pi * i / n), HW + (RISE + r) * math.sin(pi * i / n)) for i in range(n + 1)]

exec(open(os.path.join(_here, 'assets_habitat.py')).read(), globals())
quad('floor_near', [(-WD, Y0, 0), (WD, Y0, 0), (WD, 3, 0), (-WD, 3, 0)], 'floor', 'floorN')
quad('floor_far', [(-WD, 3, 0), (WD, 3, 0), (WD, Y1, 0), (-WD, Y1, 0)], 'floor', 'floorF')
band('vault', vault(0.25), vault(0.0), Y0, Y1, 'marine', 'archC')
for s in (1, -1):
    g = 'archR' if s > 0 else 'archL'
    quad(f'wall_{g}', [(s * WD, Y0, 0), (s * WD, Y1, 0), (s * WD, Y1, HW), (s * WD, Y0, HW)], 'shell', g)
    box(f'skirt_{g}', s * (WD - 0.04), s * WD, Y0, Y1, 0, 0.12, 'rib', g)
prism('backwall', [(-WD, 0), (WD, 0)] + vault(0.0), 'Y', Y0 - 0.3, Y0, 'shell', 'back')
for k, y in enumerate((-4.0, 0.0, 4.0, 8.0)):
    band(f'rib{k}', vault(0.0), vault(-0.22), y - 0.14, y + 0.14, 'rib', 'archC', bevel=0.02)
    for s in (1, -1):
        box(f'pilaster{k}', s * (WD - 0.22), s * WD, y - 0.14, y + 0.14, 0, HW, 'rib', 'archR' if s > 0 else 'archL', bevel=0.02)
    for d in (-1, 1):
        band(f'cove{k}', vault(-0.2), vault(-0.215), y + d * 0.15, y + d * 0.16, em='cove')

        group = 'archR' if d>0 else 'archL'
        handrail(wall_M(d, d*(WD-.228), y, 1.341), .993, grp=group)
        box('pilaster_shoe', d*(WD-.276), d*(WD-.058), y-.164, y+.164, .061, .3, 'marine', group, bevel=.014)
        rbox('header', (.391, .361, .267), T((d*(WD-.28), y, HW-.043)), 'satin', group, .046)
    for x in (-3.477, 3.477):
        z = HW + RISE*math.sqrt(1-(x/WD)**2)
        rbox('tie_clamp', (.39, .302, .136), T((x, y, z-.224), (0, x*.059, 0)), 'titanium', 'archC', .021)
        rbox('key', (.177, .235, .069), T((x, y, z-.296), (0, x*.059, 0)), 'signal', 'archC', .012)
for j, (y0, y1) in enumerate(zip([Y0, -4, 0, 4, 8], [-4, 0, 4, 8, Y1])):
    for index, (ya, yb) in enumerate(profiles.panels(y0+.208, y1-.208, .161, .045)):
        band('sound_baffle', vault(-.012)[3:-3], vault(-.092)[3:-3], ya, yb, ('veneer', 'reed', 'veneer', 'burl')[index%4], 'archC')
    for s in (-1, 1):
        ya, yb = y0+.213, y1-.213
        tube('return_air', s*7.47, 4.647, .161, ya, yb, 'titanium', 'archC', n=14)
        for y in (ya+.121, yb-.121):
            tube('lock_ring', s*7.47, 4.647, .19, y, y+.061, 'marine', 'archC', n=12)
        lightbox('wash', (s*6.873, (ya+yb)/2, 4.669), (s*7.91, (ya+yb)/2, 1.791), .651, 1.336, 64, (1., .671, .379))

WIN_INSET = 0.55
def arch(r, n=24):
    return [((WIN_W + r) * math.cos(pi * i / n), HW + (RISE - WIN_INSET + r) * math.sin(pi * i / n)) for i in range(n + 1)]
band('bow_frame', [(WD, 0)] + vault(0.0) + [(-WD, 0)], [(WIN_W, WIN_Z0)] + arch(0.0) + [(-WIN_W, WIN_Z0)], Y1 - 0.6, Y1, 'rib', 'center')
box('win_b', -WIN_W, WIN_W, Y1 - 0.6, Y1, 0, WIN_Z0, 'rib', 'center', bevel=0.03)
box('sill', -WIN_W - PROUD, WIN_W + PROUD, Y1 - 0.95, Y1 - 0.55, WIN_Z0 - 0.05, WIN_Z0 + PROUD, 'titanium', 'center', bevel=0.015)
band('arch_glaze_bead', arch(0.0), arch(-0.05), Y1 - 0.2, Y1 - 0.08, 'frame', 'center')
for x in (-WIN_W / 2, WIN_W / 2):
    top = HW + (RISE - WIN_INSET) * math.sqrt(1 - (x / WIN_W) ** 2)
    box('mullion', x - 0.03, x + 0.03, Y1 - 0.18, Y1 - 0.08, WIN_Z0, top, 'frame', 'center')
box('win_cove', -WIN_W + 0.1, WIN_W - 0.1, Y1 - 0.55, Y1 - 0.51, WIN_Z0 - 0.1, WIN_Z0 - 0.085, em='cool')

socket = T(TERM, (0, 0, -math.atan2(TERM.x, TERM.y - CAM_POS.y)))
lathe('socket', [(0, -.02), (.92, -.02), (.92, .008), (.86, .025), (.4, .026), (.36, .09), (0, .09)],
      'graphite', 'props', segs=64, closed=False, M=socket)
lathe('trim', [(.78, .016), (.835, .014), (.834, .029), (.78, .036)], 'titanium', 'props', segs=64, M=socket)
lathe('term_halo', [(1.05, -.006), (1.072, -.006), (1.072, .004), (1.05, .004)], em='field', segs=96, M=socket)
lathe('optical_table', [(0, .039), (.53, .041), (.53, .09), (.46, .136), (.292, .175), (.213, .794), (.45, .846),
                         (.456, .935), (.414, .963), (0, .965)], 'titanium', 'props', segs=32, closed=False, M=socket)
lathe('lightbox', [(0, .941), (.485, .92), (.526, .958), (.514, 1.016), (.472, 1.028), (.393, 1.012), (0, 1.018)],
      'graphite', 'props', segs=48, closed=False, M=socket)
lathe('lens', [(0, 1.013), (.225, 1.012), (.212, 1.036), (0, 1.045)], 'glasstop', 'props', segs=36, closed=False, M=socket)
for r in (.25, .346, .461):
    torus('focus', r, .008, socket @ T((0, 0, 1.028)), em='field' if r != .346 else 'amber', segs=48)
for i in range(8):
    radial = socket @ T((0, 0, 0), (0, 0, i * pi / 4))
    box('baffle', -.065, .065, -.327, -.162, .129, .84, 'graphite', 'props', bevel=.018, M=radial)
    box('channel', -.031, .031, -.335, -.321, .253, .721, 'signal' if i % 2 else 'ceramic', 'props', bevel=.004, M=radial)
    rod('fibre', (.092, -.275, .104), (.092, -.245, .902), .019, 'copper', 'props', M=radial)
    optic('clamp', radial @ T((0, -.64, .021)), (0, 0, 0), .043, .022, 'titanium', 'props', 6)
    lathe('iris', [(.363, 1.014), (.403, 1.013), (.403, 1.026), (.363, 1.035)],
          'brass', 'props', segs=5, a0=.038, a1=.739, M=radial)
for side in (-1, 1):
    arm = socket @ T((side * .571, 0, .97), (0, 0, pi / 2))
    box('bridge', -.18, .18, -.171, .171, -.077, .049, 'ceramic', 'props', bevel=.027, M=arm)
    box('aperture', -.112, .112, -.08, .08, .027, .054, 'dark', 'props', bevel=.012, M=arm)
    for light in (-.068, 0, .068):
        rod('led', (light, 0, .049), (light, 0, .061), .022, None, None, M=arm, em='ice', n=10)
    rod('strut', (side * .27, 0, .21), (side * .596, 0, .934), .047, 'graphite', 'props', M=socket)
    rod('collar', (side * .39, 0, .474), (side * .51, 0, .743), .057, 'signal', 'props', M=socket)
plate(socket @ T((0, -.506, .844), (pi / 2, 0, 0)), 'B03', 'GROUND LINK', .675)
box('serial', -.325, .325, -.496, -.266, .75, .942, 'graphite', 'props', bevel=.018, M=socket)
glow('transmitter', TERM + Vector((0, 0, 1.3)), 13, (.16, .71, 1), .25).visible_glossy = False

SEAT_C, SEAT_R = Vector((-2.6, Y1 - 4.6, 0)), 2.6
lathe('crescent', [(SEAT_R - 0.38, 0.0), (SEAT_R + 0.38, 0.0), (SEAT_R + 0.38, 0.42), (SEAT_R - 0.38, 0.42)], 'linen', 'props',
      segs=40, a0=math.radians(200), a1=math.radians(340), bevel=0.05, M=T(SEAT_C))
lathe('crescent_back', [(SEAT_R + 0.26, 0.42), (SEAT_R + 0.42, 0.42), (SEAT_R + 0.42, 0.82), (SEAT_R + 0.3, 0.82)], 'linen', 'props',
      segs=40, a0=math.radians(200), a1=math.radians(340), bevel=0.04, M=T(SEAT_C))
lathe('crescent_plinth', [(SEAT_R - 0.32, 0.0), (SEAT_R + 0.36, 0.0), (SEAT_R + 0.36, 0.06), (SEAT_R - 0.32, 0.06)], 'wood_l', 'props',
      segs=40, a0=math.radians(198), a1=math.radians(342), M=T(SEAT_C))
lathe('table', [(0, 0.38), (0.55, 0.38), (0.58, 0.35), (0.3, 0.04), (0.3, 0.0), (0, 0)], 'white', 'props', segs=48, M=T(SEAT_C))

lathe('upholstery_band', [(SEAT_R + .382, .372), (SEAT_R + .392, .375), (SEAT_R + .392, .452), (SEAT_R + .364, .47)],
      'brass', 'props', segs=40, a0=math.radians(201), a1=math.radians(339), M=T(SEAT_C))
lathe('upholstery_foot', [(SEAT_R + .32, .051), (SEAT_R + .388, .018), (SEAT_R + .395, .192), (SEAT_R + .347, .193)],
      'graphite', 'props', segs=40, a0=math.radians(199), a1=math.radians(341), M=T(SEAT_C))
lathe('seat_cove', [(SEAT_R + .363, .071), (SEAT_R + .399, .071), (SEAT_R + .399, .082), (SEAT_R + .369, .082)],
      em='cove', segs=40, a0=math.radians(202), a1=math.radians(338), M=T(SEAT_C))
for i in range(7):
    a = math.radians(210 + 20 * i)
    matx = T(SEAT_C, (0, 0, a))
    rbox('stitch', (.047, .02, .269), matx @ T((SEAT_R + .395, 0, .605)), 'graphite', 'props', bevel=.009)
    rbox('base_tab', (.042, .109, .154), matx @ T((SEAT_R + .39, 0, .112)), 'titanium', 'props', bevel=.008)

for side in (-1, 1):
    grp = 'archL' if side < 0 else 'archR'
    box('wedge', side * (WIN_W - .036), side * (WD - .02), Y1 - .585, Y1 + .011, -.032, .653, 'wall2', 'center', bevel=.012)
    box('view_edge', side * (WIN_W + .038), side * (WIN_W - .054), Y1 - .304, Y1 - .097, .547, HW + .009, 'graphite', 'center', bevel=.016)
    box('beacon', side * (WIN_W + .18), side * (WIN_W + .24), Y1 - .615, Y1 - .556, .68, HW - .283, em='cool')
    for i in range(2):
        rod('coolant_loop', (side * (WD - .34 - i * .116), Y0 + .05, HW - .28),
            (side * (WD - .34 - i * .116), Y1 - .489, HW - .28), .048, 'titanium' if i else 'copper', grp, n=10)
    for y in (-4, 0, 4, 8):
        box('strut', side * (WD - .53), side * (WD - .18), y - .058, y + .058, HW - .371, HW - .337, 'graphite', grp, bevel=.01)
        handrail(wall_M(side, side * (WD - .219), y, 1.41), 1.35, grp=grp)
        box('stanchion', side * (WD - .206), side * (WD - .237), y - .095, y + .095, 2.47, 3.29, 'graphite', grp, bevel=.008)
    for y in (2.0, 6.0, 9.73):
        box('shadow_gap', side * (WD - .125), side * (WD + .01), y - 1.54, y + 1.54, .184, .83, 'graphite', grp, bevel=.032)
        for dy in (-.75, .75):
            box('utility', side * (WD - .144), side * (WD - .108), y + dy - .741, y + dy + .741, .23, .711, 'titanium', grp, bevel=.012)
        box('utility_line', side * (WD - .151), side * (WD - .111), y - 1.43, y + 1.43, .774, .801, em='cove')
    box('header', side * (WD - .34), side * (WD - .14), Y0, Y1 - .485, HW - .19, HW + .129, 'graphite', grp, bevel=.025)
    box('header_line', side * (WD - .351), side * (WD - .337), Y0 + .054, Y1 - .565, HW - .094, HW - .08, em='ice')
band('frame_inner', arch(.253), arch(.18), Y1 - .632, Y1 - .541, 'graphite', 'center', bevel=.012)
band('frame_index', arch(.156), arch(.139), Y1 - .62, Y1 - .591, em='cool')
for side in (-1, 1):
    s = side * 6.75
    if side > 0:
        plate(T((s, Y1 - .643, 3.54), (pi / 2, 0, 0)), 'B03', 'COMMUNICATIONS', 1.77, 'center')
    else:
        box('transponder', s - .633, s + .633, Y1 - .767, Y1 - .503, 2.951, 3.86, 'graphite', 'center', bevel=.047)
        for i in range(18):
            x0 = s + .058 * (i - 8.5)
            h = .044 + .222 * (math.sin(.49 * i + .6) * math.cos(.6 * i)) ** 2
            box('audio', x0, x0 + .027, Y1 - .78, Y1 - .752, 3.465 - h, 3.465 + h, em='amber' if i > 12 else 'ice')
        text3d('transmission', 'OPTICAL   /   RF', .091, T((s, Y1 - .77, 3.108), (pi / 2, 0, 0)), 'mark', 1.32, .004)
for y in (1.99, 5.99):
    relay_module(wall_M(-1, -WD + .381, y - .769, .99), 8, 'archL')
    relay_module(wall_M(-1, -WD + .381, y + .769, .99), 8, 'archL')
    box('bracket', -WD + .017, -WD + .47, y - 1.4, y + 1.4, 2.603, 2.71, 'ceramic', 'archL', bevel=.026)
    for s in (-1, 1):
        rod('loom', (-WD + .108, y + s * .611, 2.396), (-WD + .108, y + s * .611, 4.164), .083, 'umbilical', 'archL')
        for z in (2.827, 3.333, 3.84):
            rod('ferrule', (-WD + .108, y + s * .611, z - .035), (-WD + .108, y + s * .611, z + .035), .09, 'signal', 'archL')
    box('deck', WD - .823, WD - .124, y - 1.225, y + 1.225, 1.012, 1.126, 'titanium', 'archR', bevel=.026)
    box('visor', WD - .487, WD - .089, y - 1.172, y + 1.172, 2.919, 3.047, 'graphite', 'archR', bevel=.025)
    box('local_lamp', WD - .463, WD - .338, y - 1.08, y + 1.08, 2.912, 2.93, em='ice')
    for offset in (-.62, .62):
        box('service', WD - .69, WD - .13, y + offset - .504, y + offset + .504, .064, 1.052, 'wall2', 'archR', bevel=.065)
        box('keys', WD - .698, WD - .412, y + offset - .311, y + offset + .311, 1.113, 1.16, 'graphite', 'archR', bevel=.02)
        for k in range(4):
            x0 = WD - .671 + k * .061
            box('key', x0, x0 + .044, y + offset - .28, y + offset + .247, 1.151, 1.173, 'titanium', 'archR', bevel=.006)
return_hatch(Y0, 'B03')

for y in (-2.0, 2.0, 6.0, 9.76):
    for side in (-1, 1):
        x = side*4.286
        z = HW+RISE*math.sqrt(1-(x/WD)**2)
        scope = T((x, y, z-.214), (0, side*.23, 0))
        rbox('diffuser', (1.191, 2.341, .21), scope, 'marine', 'archC', .068)
        rbox('collar', (1.054, 2.233, .073), scope @ T((0, 0, -.095)), 'satin', 'archC', .021)
        rbox('lens', (.92, 2.076, .027), scope @ T((0, 0, -.138)), None, None, em='panel_day')
        lightbox('recessed_panel', (x, y, z-.427), (side*1.382, y, .871), .961, 2.076, 122, (.91, .958, 1.))
for y in (-2.0, 2.0, 6.0, 9.6):
    spot('down', (0, y, H - 0.35), 160)
spot('term_key', (TERM.x + 0.4, TERM.y - 0.6, H - 0.4), 35, size=40)

RX = WD - 0.22
for i, yc in enumerate((1.9, 6.1)):
    M = T((RX, yc, 2.163), (0, -pi / 2, 0))
    lathe('feedhorn', [(0, -.232), (.146, -.232), (.184, -.053), (.273, .031), (.574, .137), (.57, .159), (.356, .102), (.203, .057), (0, .04)], 'titanium', 'archR', segs=40, closed=False, M=M)
    torus('feed_rim', .57, .021, M @ T((0, 0, .153)), 'copper', 'archR', segs=48)
    for k in range(3):
        arm = M @ T((0, 0, 0), (0, 0, pi * 2 * k / 3 + pi))
        rod('antenna', (.554, 0, .149), (.041, 0, .413), .012, 'brass', 'archR', M=arm, n=10)
    lathe('receiver', [(0, .481), (.066, .481), (.078, .419), (.064, .31), (0, .31)], 'graphite', 'archR', segs=20, closed=False, M=M)
    torus('feed_status', .075, .008, M @ T((0, 0, .431)), em='field', segs=24)
pressure_door('door', T((-WD + 0.02, -2.0, 0)), 'archL', 'ATRIUM', 'A01   /   TRANSFER', 'lobby', w=1.6, h=2.4)

for d in (-1, 1):
    irrigator(T((d*6.446, Y1-1.413, 0), (0, 0, pi if d>0 else 0)), .537, .617, 2.117, 953+d, tree=d>0)
    for z in (1.298, 2.803, 4.142):
        mount = T((d*5.711, Y1-.636, z), (pi/2, 0, 0))
        rbox('shutter', (.158, .341, .127), mount, 'marine', 'center', .021)
        for v in (-.107, .107):
            optic('clamp', mount @ T((0, v, .048)), (0, 0, 0), .03, .04, 'satin', 'center', 6)

EARTH_FOCUS = (37.3, -121.94)
EARTH_SPIN = 23
SUN_EL, SUN_AZ = math.radians(19.6), math.radians(24.9)
SUN_DIR = Vector((math.sin(SUN_AZ) * math.cos(SUN_EL), math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)))
PEOPLE = False
_out = _src.split('_OUTSIDE = True')[1].split('_LIGHTS_CAMERA = True')[0]
exec(_out, globals())
sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 9.0; sun.color = (1.0, 0.77, 0.54); sun.angle = math.radians(0.9)
so = bpy.data.objects.new('Sun', sun); COL.objects.link(so); so.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()

cam = bpy.data.cameras.new('Hero'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(50); cam.clip_start = 0.1; cam.clip_end = 5000
co = bpy.data.objects.new('Hero', cam); scene.collection.objects.link(co)
co.location = CAM_POS; co.rotation_euler = (CAM_TGT - CAM_POS).to_track_quat('-Z', 'Y').to_euler(); scene.camera = co
scene.render.engine = 'CYCLES'
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
light_level(1.46)
facing = (CAM_POS - (TERM + Vector((0, 0, FIELD_Z)))); facing.z = 0; facing.normalize()
scene['lobby'] = dict(shafts=dict(density=0.2, dust=0.5, reach=3), room='comms', exposure=1.3, cam=list(CAM_POS), tgt=list(CAM_TGT), close=list(CLOSE_POS), close_tgt=list(CLOSE_TGT), fov=50.0,
                      doors=DOORS, screens=[],
                      comms=dict(c=list(TERM + Vector((0, 0, FIELD_Z))), facing=list(facing)),
                      portal=list(PORTAL_C), sun=list(SUN_DIR), backdrop_fov=100,
                      spin=dict(axis=[0.0, 1.0, 0.0], period=120.0, sun_e=[sun.energy * c for c in sun.color], half=WIN_W + 1.6), earth=dict(c=list(EARTH_C), r=EARTH_R, u=list(EARTH_U)),
                      floor=dict(ior=FLOOR_IOR, rough=list(FLOOR_ROUGH), tile=1.2), y0=Y0, y1=Y1,
                      em={k: dict(color=list(c), strength=s) for k, (c, s) in EM.items()})
save_room('comms')
print('OBJECTS', len(bpy.data.objects), 'TRIS', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
