# About room, the Observation Lounge
import os
_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'build_scene.py')).read()
exec(_src.split('_SHARED_KIT_END = True')[0], globals())

random.seed(23)
WD = 7.0; Y0, Y1 = -6.0, 9.0; H = 6.6
CAM_POS = Vector((0, -3.9, 1.55))
WIN_Z0, WIN_Z1, WIN_W = 0.55, 5.9, 6.2
_lobby_el = math.atan2(5.65 - 1.65, 26.0 + 4.2)
PORTAL_C = Vector((0, Y1, CAM_POS.z + (Y1 - CAM_POS.y) * math.tan(_lobby_el)))
CAM_TGT = Vector((0, Y1, PORTAL_C.z - 0.35))
CLOSE_POS = Vector((1.55, 6.83, 1.6)); CLOSE_TGT = Vector((1.5, Y1 + 4, 2.945))
FLOOR_ROUGH = (.304, .382); FLOOR_IOR = 1.55

mat('wood', (0.2, 0.1, 0.045), 0.42, 0.0, 1.5, 0.25, var=0.1, seams=(0.24, 0, 0))
mat('wood_l', (0.42, 0.26, 0.13), 0.5, var=0.1, seams=(0, 0.3, 0))
mat('plaster', (.69, .647, .581), .47, var=.059, seams=(2.3, 2.5, 1.45), seam_w=.009)
mat('rug', (0.047, 0.108, 0.141), 0.95)
mat('rug2', (0.62, 0.5, 0.36), 0.95)
mat('linen', (.055, .182, .179), 0.9)
mat('leather', (.239, .096, .047), 0.42, var=0.08)
mat('frame', (0.03, 0.03, 0.035), 0.35, 0.8)
mat('paper', (0.75, 0.72, 0.66), 0.8)
BOOKS = []
for i, c in enumerate(((0.45, 0.07, 0.05), (0.06, 0.16, 0.3), (0.55, 0.42, 0.2), (0.1, 0.25, 0.14), (0.6, 0.58, 0.52), (0.08, 0.08, 0.09), (0.5, 0.22, 0.05), (0.25, 0.1, 0.2))):
    mat(f'book{i}', c, 0.61); BOOKS.append(f'book{i}')
EM.update({'lamp': ((1.0, 0.56, 0.24), 9.0), 'shelf': ((1.0, 0.68, 0.4), 2.2), 'cool': ((0.5, 0.82, 1.0), 1.6)})
for k in ('lamp', 'shelf', 'cool'):
    mat('EM_' + k, (0, 0, 0), 0.5, emis=EM[k][0], estr=EM[k][1])

mat('wood_d', (0.09, 0.045, 0.022), 0.38, 0.0, 1.5, 0.3, var=0.08); mat('leather_g', (0.05, 0.12, 0.08), 0.45, var=0.06); mat('greenlamp', (0.02, 0.2, 0.09), 0.08, 0.0, 1.5, 1.0)
mat('gilt', (0.95, 0.7, 0.32), 0.25, 1.0); mat('marble', (0.78, 0.76, 0.72), 0.25, var=0.05); mat('runner3', (0.3, 0.07, 0.05), 0.95); mat('navy', (0.03, 0.07, 0.16), 0.35)
mat('drape', (.027, .051, .085), 0.9); mat('glassware', (0.16, 0.19, 0.22), 0.03, 0.0, 1.5, 1.0); mat('whisky', (0.55, 0.25, 0.05), 0.1, 0.0, 1.4, 1.0)
exec(open(os.path.join(_here, 'assets_reading.py')).read(), globals())

def rbox(name, size, M, m, grp, bevel=0.0, **kw):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    return finish(name, bm, m, grp, bevel=bevel, M=M, **kw)
def glow(name, loc, watts, color=(1.0, 0.58, 0.28), r=0.12):
    l = bpy.data.lights.new(name, 'POINT'); l.energy = watts; l.color = color; l.shadow_soft_size = r
    o = bpy.data.objects.new(name, l); COL.objects.link(o); o.location = loc; return o

def a_wainscot(M=I4, grp='props', L=4.0, hgt=1.25):
    box('wains', 0, 0.03, 0, L, 0, hgt, 'wood', grp, M=M); box('wains_skirt', 0, 0.06, 0, L, 0, 0.16, 'wood_l', grp, bevel=0.006, M=M)
    moulding('wains_rail', [(0, hgt), (0.07, hgt), (0.09, hgt + 0.03), (0.06, hgt + 0.07), (0, hgt + 0.07)], 0, L, 'wood_l', grp, M=M)
    n = max(1, int(round(L / 0.95)))
    for k in range(n):
        a, b = L * (k + 0.1) / n, L * (k + 0.9) / n
        box('wains_field', 0.03, 0.04, a, b, 0.3, hgt - 0.14, 'wood_d', grp, M=M); box('wains_raise', 0.04, 0.052, a + 0.07, b - 0.07, 0.37, hgt - 0.21, 'wood_l', grp, bevel=0.01, M=M)
def a_drape(M=I4, grp='props', w=0.9, h=5.6):
    bm = bmesh.new(); n = 28; rows = []
    for zi in range(9):
        z = h * zi / 8; pinch = 1 - 0.45 * math.exp(-((z - h * 0.42) / 0.5) ** 2)
        rows.append([bm.verts.new(((i / n - 0.5) * w * pinch, 0.07 * math.sin(i * 1.9) * (0.6 + 0.4 * pinch), z)) for i in range(n + 1)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for f in bm.faces: f.smooth = True
    cloth = finish('drape', bm, 'drape', grp, M=M)
    lining = cloth.modifiers.new('Lined velvet', 'SOLIDIFY'); lining.thickness = .004; lining.offset = 0; lining.use_even_offset = True
    torus('drape_tie', w * .302, .012, M @ T((0, 0, h * .42)) @ Matrix.Diagonal((1., .35, 1., 1.)), 'gilt', grp, segs=32)
    for i in (2, 8, 14, 20, 26):
        x = (i/n-.5)*w; y = .07*math.sin(i*1.9)
        torus('curtain_runner', .038, .0055, M @ T((x, 0, h+.05), (0, pi/2, 0)), 'brass', grp, segs=16)
        rod('curtain_hook', (x, 0, h+.014), (x, y, h-.016), .005, 'brass', grp, M=M, n=6)
def a_sofa_trim(M=I4, grp='props', L=2.8):
    for y in (-L / 2 + 0.12, 0, L / 2 - 0.12):
        for x in (-0.42, 0.42): turned('sofa_foot', 0.1, 0.03, 'wood', grp, M=M @ T((x, y, 0)), segs=10)
    rod('sofa_welt', (0.5, -L / 2, 0.43), (0.5, L / 2, 0.43), 0.008, 'rug2', grp, M=M)
    path = ((-.285, .638, 1), (-.22, .636, 1), (-.12, .636, 1), (.035, .634, 1),
            (.18, .633, 1), (.31, .636, 1), (.411, .637, 1), (.455, .632, .99),
            (.483, .615, .92), (.504, .588, .76), (.516, .552, .55), (.516, .502, .32),
            (.514, .451, .16), (.512, .398, .07), (.511, .352, 0))
    widths = (-1, -.95, -.90, -.82, -.775, -.66, -.50, -.29, -.12, .06,
              .23, .39, .54, .70, .78, .825, .91, .96, 1)
    face, lining, ns = [], [], []
    for i, (x, z, support) in enumerate(path):
        xa, za, _ = path[max(0, i - 1)]
        xb, zb, _ = path[min(len(path) - 1, i + 1)]
        n = Vector((za - zb, 0, xb - xa)).normalized()
        s = i / (len(path) - 1)
        row, inner = [], []
        for v in widths:
            free = max(0, (abs(v) - .26) / .74)
            sag = .119 * support * free**1.55
            folds = (math.sin(9.0 * v + .95 * s) + .38 * math.sin(17 * v - 1.6 * s))
            lift = folds * (.0025 + .010 * free + .002 * (1 - support))
            hem = (1 - support)**2 * (.011 * v + .008 * math.sin(9 * v + s))
            p = Vector((x + .014 * v * v * max(0, 1 - 5*s), L / 2 + (.219 + .016*s) * v + .006*s,
                        z - sag + hem)) + n * lift
            row.append(p)
            inner.append(.0045 if abs(v) >= .95 or i in (0, len(path) - 1) else .0028)
        face.append(row)
        lining.append(inner)
        ns.append(n)
    R, C = len(face), len(widths)
    for i in range(R):
        for j in range(C):
            m = (face[min(R - 1, i + 1)][j] - face[max(0, i - 1)][j]).cross(face[i][min(C - 1, j + 1)] - face[i][max(0, j - 1)]).normalized()
            lining[i][j] = face[i][j] - (m if m.dot(ns[i]) > 0 else -m) * lining[i][j]
    bm = bmesh.new()
    _reading_patch(bm, face, accent_cols=(3, 14))
    _reading_patch(bm, lining, accent_cols=(3, 14))
    for i in (0, -1):
        _reading_patch(bm, [face[i], lining[i]], smooth=False)
        _reading_patch(bm, [[a[i], b[i]] for a, b in zip(face, lining)], smooth=False)
    throw = finish('sofa_throw', bm, 'rug', grp, M=M)
    throw.data.materials.append(MAT['rug2'])
def a_drinks(M=I4, grp='props'):
    lathe('tray', [(0, 0.012), (0.2, 0.012), (0.215, 0.03), (0.22, 0.03), (0.2, 0), (0, 0)], 'brass', grp, segs=32, closed=False, M=M)
    lathe('decanter', [(0, 0.012), (0.055, 0.012), (0.065, 0.03), (0.06, 0.13), (0.02, 0.17), (0.018, 0.22), (0.028, 0.23), (0.0, 0.23)], 'glassware', grp, segs=20, closed=False, M=M @ T((-0.05, 0.03, 0)))
    lathe('decanter_w', [(0, 0.02), (0.05, 0.02), (0.057, 0.035), (0.054, 0.1), (0, 0.1)], 'whisky', grp, segs=20, closed=False, M=M @ T((-0.05, 0.03, 0)))
    blob('stopper', M @ Vector((-0.05, 0.03, 0.255)), 0.025, 'glassware', grp)
    for x, y in ((0.09, -0.06), (0.1, 0.07)): lathe('glass', [(0, 0.014), (0.032, 0.014), (0.036, 0.09), (0.033, 0.09), (0.03, 0.02), (0, 0.02)], 'glassware', grp, segs=16, closed=False, M=M @ T((x, y, 0)))
def a_frame(M=I4, grp='props', w=0.7, h=0.9):
    box('pic_gilt', -0.05, 0, -w / 2 - 0.05, w / 2 + 0.05, -h / 2 - 0.05, h / 2 + 0.05, 'gilt', grp, bevel=0.012, M=M); box('pic_inner', -0.058, -0.05, -w / 2, w / 2, -h / 2, h / 2, 'frame', grp, M=M)
    box('pic_mount', -0.062, -0.058, -w / 2 + 0.03, w / 2 - 0.03, -h / 2 + 0.03, h / 2 - 0.03, 'paper', grp, M=M); box('pic_art', -0.065, -0.062, -w / 4, w / 4, -h / 4, h / 4, random.choice(BOOKS), grp, M=M)
    rod('pic_light', (-0.16, -w * 0.3, h / 2 + 0.14), (-0.16, w * 0.3, h / 2 + 0.14), 0.014, 'brass', grp, M=M); rod('pic_arm', (0, 0, h / 2 + 0.1), (-0.16, 0, h / 2 + 0.14), 0.006, 'brass', grp, M=M)
exec(open(os.path.join(_here, 'assets_lounge.py')).read(), globals())
ASSETS = READING_ASSETS.copy()
ASSETS.update(wainscot=a_wainscot, drape=a_drape, sofa_trim=a_sofa_trim, drinks=a_drinks, frame=a_frame,
              coffee_table=a_coffee_table, telescope=a_telescope, sideboard=a_sideboard, sofa_body=a_sofa_body)
bench(ASSETS)

exec(open(os.path.join(_here, 'assets_habitat.py')).read(), globals())
quad('floor_near', [(-WD, Y0, 0), (WD, Y0, 0), (WD, 2, 0), (-WD, 2, 0)], 'floor', 'floorN')
quad('floor_far', [(-WD, 2, 0), (WD, 2, 0), (WD, Y1, 0), (-WD, Y1, 0)], 'floor', 'floorF')
quad('ceiling', [(-WD, Y0, H), (WD, Y0, H), (WD, Y1, H), (-WD, Y1, H)], 'plaster', 'archC')
quad('backwall', [(-WD, Y0, 0), (WD, Y0, 0), (WD, Y0, H), (-WD, Y0, H)], 'plaster', 'back')
for s in (1, -1):
    g = 'archR' if s > 0 else 'archL'
    quad(f'wall_{g}', [(s * WD, Y0, 0), (s * WD, Y1, 0), (s * WD, Y1, H), (s * WD, Y0, H)], 'plaster', g)
    for a, b in (((Y0, 6.0 - 1.08), (6.0 + 1.08, Y1)) if s > 0 else ((Y0, Y1),)): box(f'skirt_{g}', s * (WD - 0.03), s * WD, a, b, 0, 0.14, 'wood', g)
return_hatch(Y0 + .128, 'B01')
plate(T((0, Y0 + .051, 3.017), (pi / 2, 0, pi)), 'B01', 'OBSERVATION', 2.784, 'back')
for s in (-1, 1):
    for height in (1.457, 4.061):
        rod('back_rail', (s * 1.439, Y0 + .063, height), (s * 6.66, Y0 + .063, height), .026, 'titanium', 'back')
    for j in range(3):
        p = T((s * (2.597 + 1.448 * j), Y0 + .064, 2.75), (pi / 2, 0, pi))
        box('locker', -.646, .646, -1.174, 1.176, -.082, .061, 'wood_d', 'back', M=p, bevel=.025)
        box('locker_front', -.603, .603, -1.126, 1.126, .057, .085, 'leather_g', 'back', M=p, bevel=.032)
        box('cabin_tag', -.432, .432, .681, .959, .071, .1, 'graphite', 'back', M=p, bevel=.015)
        text3d('locker_code', f'B01   /   {j + (1 if s < 0 else 4):02}', .119, p @ T((0, .773, .103)), 'mark', 1.23, .007)
        handrail(p @ T((.434, -.229, .076)), .45, 'brass', 'back')
for k, y in enumerate((-4.0, 0.0, 4.0, 8.0)):
    box(f'beam{k}', -WD, WD, y - 0.14, y + 0.14, H - .444, H, 'ceramic', 'archC', bevel=.042)
    for side in (-1, 1):
        box('panel_seam', side*6.799, side*6.688, y-.115, y+.115, 4.293, H-.433, 'titanium', 'archC', bevel=.022)
        rbox('hanger', (.396, .306, .183), T((side*6.703, y, H-.457)), 'marine', 'archC', .033)
        for a in (-1, 1):
            rbox('detent', (.034, .317, .088), T((side*6.703 + a*.121, y, H-.467)), 'signal', 'archC')
    box(f'beamlight{k}', -WD + 0.4, WD - 0.4, y - 0.18, y - 0.15, H - 0.08, H - 0.06, em=em_ramp('step', k, y, 1.4, 0.5, 1.0))
for i, (x0, x1) in enumerate(profiles.panels(-WD+.2, WD-.2, .178, .036)):
    box('slat', x0, x1, Y0, Y1, H-.163, H-.039, ('veneer', 'reed', 'burl', 'veneer')[i%4], 'archC')
for s in (-1, 1):
    box('reading_strip', s*4.439, s*4.57, Y0, Y1, H-.193, H-.139, em='wash')
    lightbox('reading', (s*4.4, .239, H-.451), (s*3.04, 3, 1), 1.716, 6.314, 123, (1., .711, .448))
EM['down'] = ((1.0, 0.8, 0.6), 8.0); mat('EM_down', (0, 0, 0), 0.5, emis=EM['down'][0], estr=EM['down'][1])
for y in (-2.0, 2.0, 6.0):
    for x in (-4.5, -1.5, 1.5, 4.5):
        lathe('socket', [(.073, -.02), (.116, -.02), (.136, .049), (.13, .192), (.077, .192)],
              'frame', 'archC', segs=16, M=T((x, y, H - .18)))
        lathe('downlight', [(0, 0.0), (0.09, 0.0), (0.09, 0.012), (0, 0.012)], em='down', segs=20, M=T((x, y, H - 0.18)))
        l = bpy.data.lights.new('downlight', 'SPOT'); l.energy = 200; l.color = (1.0, 0.82, 0.64); l.spot_size = math.radians(100)
        l.spot_blend = 0.5; l.shadow_soft_size = 0.06
        o = bpy.data.objects.new('downlight', l); COL.objects.link(o); o.location = (x, y, H - 0.2)
        o.visible_glossy = False

def frame_piece(name, x0, x1, z0, z1, depth=0.55, m='marine'):
    box(name, x0, x1, Y1 - depth, Y1, z0, z1, m, 'center', bevel=0.015)
frame_piece('win_l', -WD, -WIN_W, 0, H); frame_piece('win_r', WIN_W, WD, 0, H)
frame_piece('win_t', -WIN_W, WIN_W, WIN_Z1, H); frame_piece('win_b', -WIN_W, WIN_W, 0, WIN_Z0)
for s in (-1, 1):
    for x0, x1, z in ((.024, 3.086, 6.188), (3.111, 6.188, 6.188)):
        box('shutter_box', s*x0, s*x1, Y1-.713, Y1-.516, z-.214, z+.199, 'ceramic', 'center', bevel=.021)
        box('shutter_gasket', s*x0, s*x1, Y1-.703, Y1-.527, z-.292, z-.196, 'titanium', 'center')
        for x in (x0+.17, x1-.17):
            rbox('latch', (.119, .061, .111), T((s*x, Y1-.709, z-.164)), 'signal', 'center', .009)
    box('reveal', s*6.184, s*6.472, Y1-.739, Y1-.417, .007, 5.987, 'ceramic', 'center', bevel=.055)
    for z in (1.169, 4.631):
        handrail(T((s*6.33, Y1-.741, z), (pi/2, 0, 0)), .683, grp='center')
    for i in range(3):
        ribbed_inset(wall_M(s, s*6.932, 1.184 + i*2.36, 4.853), 2.317, 1.025, 'archL' if s<0 else 'archR', .137)
box('sill', -WIN_W, WIN_W, Y1 - 0.85, Y1 - 0.5, WIN_Z0 - 0.06, WIN_Z0 + PROUD, 'wood_l', 'center', bevel=0.015)
for x in (-3.1, 0.0, 3.1):
    box('mullion', x - .071, x + .071, Y1 - 0.2, Y1 - 0.08, WIN_Z0, WIN_Z1, 'frame', 'center')
for x in (-3.1, 0, 3.1):
    for j, z in enumerate((WIN_Z0 + .023, 5.08, WIN_Z1 - .016)):
        box('glazing_clip', x - .074, x + .074, Y1 - .253, Y1 - .119, z - .077, z + .077,
            'brass', 'center', bevel=.014)
for s in (-1, 1):
    x = s * 5.689
    box('blind', x - .063, x + .063, Y1 - .451, Y1 - .308, WIN_Z0, WIN_Z1 + .082, 'graphite', 'center', bevel=.012)
    for i in range(22):
        z = .878 + i * .21
        box('scale', x - .047, x + (.039 if i % 5 == 0 else -.013), Y1 - .462, Y1 - .447, z, z + .01, em='mark')
    box('shade_track', s * 5.897, s * 6.101, Y1 - .43, Y1 - .362, 1.269, 4.862, 'titanium', 'center', bevel=.016)
    box('edge_guide', s * 5.971, s * 6.011, Y1 - .436, Y1 - .408, 1.41, 4.748, em='cool')
    for j in range(9):
        x = s * (.13 + .643 * j)
        box('heat_screen', x, x + s * .529, Y1 - .689, Y1 - .524, .105, .369, 'graphite', 'center', bevel=.014)
        for l in range(3):
            z = .158 + l * .067
            box('vent', x + s * .041, x + s * .493, Y1 - .704, Y1 - .659, z, z + .013, 'brass', 'center')
box('valance', -WIN_W, WIN_W, Y1 - .588, Y1 - .242, 5.56, 5.976, 'graphite', 'center', bevel=.034)
box('optic_trim', -5.717, 5.717, Y1 - .599, Y1 - .452, 5.624, 5.644, em='cool')
box('transom', -WIN_W, WIN_W, Y1 - 0.2 - PROUD, Y1 - 0.08, 5.05, 5.11, 'frame', 'center')
for dd in (-1, 1): a_drape(T((dd * (WIN_W + 0.35), Y1 - 0.7, 0.3)), 'center', w=1.0, h=H - 0.9)
rod('drape_pole', (-WD + 0.2, Y1 - 0.7, H - 0.55), (WD - 0.2, Y1 - 0.7, H - 0.55), 0.025, 'brass', 'center')
box('win_cove', -WIN_W + 0.1, WIN_W - 0.1, Y1 - 0.5, Y1 - 0.46, WIN_Z0 - 0.1, WIN_Z0 - 0.085, em='cool')

SX = -WD
for k in range(4): a_bay(T((SX, -4.6 + k * 2.75, 0)), 'archL', -1, 0, L=2.75, rows=8, ends=(k == 0, k == 3))
tube('ladder_rail', SX + 0.62, 4.75, 0.02, -4.6, 6.4, 'brass', 'archL', n=8)
a_ladder(T((SX + 1.6, 2.6, 0)), 'props', h=4.85)

RX = WD
a_sideboard(T((RX, -1.0, 0)))
lathe('sb_lamp_base', [(0, 0.34), (0.03, 0.34), (0.05, 0.2), (0.1, 0.03), (0.1, 0), (0, 0)], 'brass', 'props', segs=20, closed=False, M=T((RX - 0.32, -2.6, 0.89)))
lathe('sb_lamp_shade', [(0.1, 0.0), (0.17, -0.24), (0.165, -0.24), (0.095, 0.0)], em='lamp', segs=24, M=T((RX - 0.32, -2.6, 1.5)))
glow('sb_lamp_glow', (RX - 0.32, -2.6, 1.36), 55)
lathe('sb_pot', [(0, 0.3), (0.12, 0.3), (0.15, 0.2), (0.1, 0.0), (0, 0)], 'white', 'props', segs=24, closed=False, M=T((RX - 0.32, 0.5, 0.89)))
planting((RX - .32, .5, 1.173), .674, 64, 9)
for y, z, w, h in ((-3.0, 2.45, 0.7, 0.9), (-2.05, 2.75, 0.5, 0.5), (-2.1, 1.95, 0.55, 0.6), (-1.2, 2.4, 0.8, 1.1)):
    a_frame(T((RX, y, z)), 'archR', w, h)
a_wainscot(T((RX, 5.0, 0)) @ Matrix.Rotation(pi, 4, 'Z'), 'archR', L=11.0); a_wainscot(T((RX, Y1 - 0.55, 0)) @ Matrix.Rotation(pi, 4, 'Z'), 'archR', L=1.45)
a_wainscot(T((WD - 0.09, Y0, 0)) @ Matrix.Rotation(pi / 2, 4, 'Z'), 'back', L=2 * WD - 0.09)
a_drinks(T((RX - 0.32, -1.0, 0.89))); a_stack(T((RX - 0.3, -0.2, 0.89), (0, 0, 0.3)), n=3)
for i, yc in enumerate((1.03, 2.26, 3.49)):
    axis = T((RX - .074, yc, 2.244), (0, -pi / 2, 0))
    lathe('moon', [(0, .044), (.435, .044), (.451, .036), (.451, -.083)], 'wood_d', 'archR', segs=48, closed=False, M=axis)
    torus('limb', .435, .014, axis @ T((0, 0, .046)), 'brass', 'archR', segs=48)
    lathe('moonlight', [(0, .057), (.301, .057), (.301, .042)], 'brass', 'archR', segs=48, closed=False, M=axis)
    if i != 1:
        lathe('shadow', [(0, .068), (.293, .068), (.293, .039)], 'wood_d', 'archR', segs=40, closed=False, M=axis @ T((0, (i - 1) * .097, 0)))

plate(wall_M(1, WD - .032, 6., 3.78), 'B01', 'OBSERVATION', 2.27, 'archR')
pressure_door('door', T((RX - 0.02, 6.0, 0), (0, 0, pi)), 'archR', 'ATRIUM', 'A01   /   TRANSFER', 'lobby', w=1.6, h=2.4)

box('rug', -3.3, 3.3, -1.6, 4.6, -.002, .004, 'rug', 'props')
box('rug_border', -3.0, 3.0, -1.3, 4.3, .002, .007, 'rug2', 'props')
box('rug_field', -2.8, 2.8, -1.1, 4.1, .005, .01, 'rug', 'props')
a_sofa_body(T((-2.2, 1.6, 0)), name='sofaL')
a_sofa_body(T((2.2, 1.6, 0)), name='sofaR', face=-1)
a_sofa_trim(T((-2.2, 1.6, 0))); a_sofa_trim(T((2.2, 1.6, 0)) @ Matrix.Rotation(pi, 4, 'Z'))
for a, b in ((3.12, 3.06), (2.94, 2.9)):
    for dd in (-1, 1): box('rug_line', dd * a, dd * b, -1.5, 4.5, .004, .011, 'rug2', 'props')
a_coffee_table(T((0, 1.6, 0)))
a_stack(T((-0.31, 1.33, 0.38), (0, 0, 0.15)), n=4); a_openbook(T((0.05, 1.95, 0.38), (0, 0, 0.4)), print_file='observer-log.png', marker=False)
for i in range(3):
    pen = T((.279 + .031 * i, 1.304 + .05 * i, .391), (0, 0, -.416))
    rod('pencil', (0, -.091, 0), (0, .084, 0), .009, ('copper', 'leather_g', 'wood_d')[i], 'props', M=pen)
    rod('point', (0, .082, 0), (0, .104, 0), .0038, 'graphite', 'props', M=pen)
cup = T((-.487, 2.039, .38))
optic('saucer', cup @ T((0, 0, -.003)), (0, 0, 0), .124, .016, 'brass', 'props', 24)
lathe('cup', [(0, .009), (.048, .009), (.063, .094), (.057, .094), (.048, .022), (0, .022)], 'ceramic', 'props', segs=32, closed=False, M=cup)
torus('handle', .028, .006, cup @ T((-.066, 0, .054), (pi / 2, 0, 0)), 'ceramic', 'props', segs=16)
optic('coffee', cup @ T((0, 0, .052)), (0, 0, 0), .057, .021, 'soil', 'props', 24)
def armchair(name, c, yaw):
    M = Matrix.Translation(c) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
    rbox(name + 'seat', (0.74, 0.7, 0.2), M @ T((0, 0, 0.38)), 'leather', 'props', bevel=0.06, seg=3)
    rbox(name + 'back', (0.74, 0.16, 0.7), M @ T((0, -0.33, 0.72), (-0.22, 0, 0)), 'leather', 'props', bevel=0.06, seg=3)
    for d in (-1, 1):
        rbox(name + 'arm', (0.12, 0.66, 0.34), M @ T((d * 0.39, 0, 0.5)), 'leather', 'props', bevel=0.05, seg=3)
    for dx, dy in ((-0.3, -0.26), (0.3, -0.26), (-0.3, 0.26), (0.3, 0.26)):
        rbox(name + 'leg', (0.04, 0.04, 0.28), M @ T((dx, dy, 0.14)), 'wood', 'props')
a_armchair(T((-1.9, 5.7, 0)) @ Matrix.Rotation(math.radians(-14), 4, 'Z')); a_armchair(T((1.3, 6.0, 0)) @ Matrix.Rotation(math.radians(12), 4, 'Z'))
lathe('fl_base', [(0, 0.04), (0.2, 0.04), (0.2, 0), (0, 0)], 'dark', 'props', segs=24, closed=False, M=T((-3.6, 0.0, 0)))
rbox('fl_stem', (0.025, 0.025, 1.9), T((-3.6, 0.0, 0.97)), 'brass', 'props')
rbox('fl_arm', (0.025, 0.025, 1.0), T((-3.2, 0.25, 2.05), (0.0, 1.05, 0.55)), 'brass', 'props')
lathe('fl_shade', [(0.06, 0.0), (0.2, -0.22), (0.195, -0.22), (0.055, 0.0)], em='lamp', segs=24, M=T((-2.8, 0.5, 2.3)))
glow('fl_glow', (-2.8, 0.5, 2.12), 90)
scope_M = T((3.109, 6.975, 0))
a_telescope(scope_M, target=scope_M.inverted() @ Vector((-2.0, Y1 + 6, 4.6)))
for d in (-1, 1):
    vessel = T((d * 5.68, 7.942, 0), (0, 0, pi if d > 0 else 0))
    irrigator(vessel, .467, .629, 2.133 if d < 0 else 1.641, 111 + d, tree=d < 0)
    lightbox('window_reading', (d*5.9, 6.3, 5.1), (d*4.6, 6.7, .82), 1.367, 1.243, 74)
EARTH_FOCUS = (59.94, 10.74)
EARTH_SPIN = 31
SUN_EL, SUN_AZ = math.radians(17.2), math.radians(-23.19)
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
light_level(2)
scene['lobby'] = dict(shafts=dict(density=0.45, dust=0.5, reach=6), room='about', exposure=1.4, cam=list(CAM_POS), tgt=list(CAM_TGT), close=list(CLOSE_POS), close_tgt=list(CLOSE_TGT), fov=50.0,
                      doors=DOORS, screens=[], telescope=dict(head=[3.109, 6.975, 1.55], aim=[-2., Y1 + 6, 4.7]),
                      focus=[dict(c=[-0.31, 1.33, 0.5], r=0.95, dir=[0.15, -0.8, 0.58],
                                  boxes=[dict(c=[-0.316, 1.333, 0.46], size=[0.224, 0.31, 0.158], turn=0.01),
                                         dict(c=[0.05, 1.95, 0.395], size=[0.404, 0.284, 0.028], turn=0.4, reads=True)])],
                      portal=list(PORTAL_C), sun=list(SUN_DIR), backdrop_fov=100,
                      spin=dict(axis=[0.0, 1.0, 0.0], period=120.0, sun_e=[sun.energy * c for c in sun.color], half=WIN_W + 1.5), earth=dict(c=list(EARTH_C), r=EARTH_R, u=list(EARTH_U)),
                      floor=dict(ior=FLOOR_IOR, rough=list(FLOOR_ROUGH), tile=1.2), y0=Y0, y1=Y1,
                      em={k: dict(color=list(c), strength=s) for k, (c, s) in EM.items()})
save_room('about')
print('OBJECTS', len(bpy.data.objects), 'TRIS', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
