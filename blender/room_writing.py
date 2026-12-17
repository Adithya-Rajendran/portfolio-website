# Writing room, the Library
import os
_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'build_scene.py')).read()
exec(_src.split('_SHARED_KIT_END = True')[0], globals())

random.seed(41)
WD = 6.5; Y0, Y1 = -5.0, 14.0; H = 8.6
CAM_POS = Vector((0, -3.6, 1.6))
WIN_W, WIN_Z0, WIN_ZS = 2.6, 1.1, 5.2
_lobby_el = math.atan2(5.65 - 1.65, 26.0 + 4.2)
PORTAL_C = Vector((0, Y1, CAM_POS.z + (Y1 - CAM_POS.y) * math.tan(_lobby_el)))
CAM_TGT = Vector((0, Y1, PORTAL_C.z + 0.25))
CLOSE_POS = Vector((0.9, 8.6, 1.65)); CLOSE_TGT = Vector((0.2, Y1 + 4, 4.3))
FLOOR_ROUGH = (.276, .312); FLOOR_IOR = 1.55
GAL_Z, GAL_X = 3.6, WD - 1.3
BAYS = [(-4.0 + 3 * k, -1.0 + 3 * k) for k in range(5)]
DOOR_BAY = 3
TY0, TY1, TW, TZ = 0.6, 8.6, 0.62, 0.77

mat('wood', (.215, .098, .047), 0.42, 0.0, 1.5, 0.25, var=0.1, seams=(0.24, 0, 0))
mat('wood_l', (.327, .163, .077), 0.5, var=0.1, seams=(0, 0.3, 0))
mat('wood_d', (0.09, 0.045, 0.022), 0.38, 0.0, 1.5, 0.3, var=0.08)
mat('plaster', (0.3, 0.28, 0.26), 0.7, var=0.05)
mat('runner', (.025, .082, .107), 0.95); mat('runner2', (0.5, 0.4, 0.25), 0.95); mat('runner3', (.112, .25, .229), 0.95)
mat('leather', (0.16, 0.07, 0.035), 0.42, var=0.08); mat('leather_g', (0.05, 0.12, 0.08), 0.45, var=0.06)
mat('greenlamp', (0.02, 0.2, 0.09), 0.08, 0.0, 1.5, 1.0)
mat('frame', (0.03, 0.03, 0.035), 0.35, 0.8)
mat('paper', (0.75, 0.72, 0.66), 0.8)
mat('navy', (0.03, 0.07, 0.16), 0.35)
mat('marble', (0.78, 0.76, 0.72), 0.25, var=0.05)
mat('gilt', (0.95, 0.7, 0.32), 0.25, 1.0)
BOOKS = []
for i, c in enumerate(((0.45, 0.07, 0.05), (0.06, 0.16, 0.3), (0.55, 0.42, 0.2), (0.1, 0.25, 0.14), (0.6, 0.58, 0.52), (0.08, 0.08, 0.09), (0.5, 0.22, 0.05), (0.25, 0.1, 0.2))):
    mat(f'book{i}', c, 0.6); BOOKS.append(f'book{i}')
EM.update({'lamp': ((1.0, 0.56, 0.24), 9.0), 'shelf': ((1.0, 0.68, 0.4), 2.2), 'cool': ((0.5, 0.82, 1.0), 1.6), 'ring': ((1.0, 0.7, 0.42), 14.0)})
for k in ('lamp', 'shelf', 'cool', 'ring'):
    mat('EM_' + k, (0, 0, 0), 0.5, emis=EM[k][0], estr=EM[k][1])

exec(open(os.path.join(_here, 'assets_reading.py')).read(), globals())

def a_table(M=I4, grp='props'):
    L = TY1 - TY0
    box('table_top', -TW, TW, 0, L, TZ - 0.045, TZ, 'wood_l', grp, bevel=0.014, seg=3, M=M)
    box('table_under', -TW + 0.03, TW - 0.03, 0.03, L - 0.03, TZ - 0.06, TZ - 0.045, 'wood_d', grp, M=M)
    box('table_inlay', -TW + 0.13, TW - 0.13, 0.13, L - 0.13, TZ, TZ + 0.002, 'leather_g', grp, M=M)
    for d in (-1, 1):
        box('table_gilt', d * (TW - 0.135), d * (TW - 0.128), 0.1245, L - 0.1245, TZ + 0.002, TZ + 0.0035, 'gilt', grp, M=M)
        box('table_frieze', d * (TW - 0.07), d * (TW - 0.1), 0.08, L - 0.08, TZ - 0.19, TZ - 0.06, 'wood', grp, M=M)
        for k in range(8):
            y = 0.5 + k * (L - 1.0) / 7
            box('table_drawer', d * (TW - 0.062), d * (TW - 0.07), y - 0.36, y + 0.36, TZ - 0.17, TZ - 0.08, 'wood_l', grp, bevel=0.004, M=M)
            lathe('table_pull', [(0, 0.02), (0.012, 0.02), (0.016, 0.012), (0.006, 0.006), (0.006, 0), (0, 0)], 'brass', grp, segs=10, closed=False, M=M @ T((d * (TW - 0.062), y, TZ - 0.125), (0, d * pi / 2, 0)))
    for yy in (0.128, L - 0.128): box('table_gilt', -TW + 0.135, TW - 0.135, yy - 0.0035, yy + 0.0035, TZ + 0.002, TZ + 0.0035, 'gilt', grp, M=M)
    for yy in (0.08, L - 0.08): box('table_frieze', -TW + 0.07 + PROUD, TW - 0.07 - PROUD, yy - 0.015, yy + 0.015, TZ - 0.19, TZ - 0.06, 'wood', grp, M=M)
    for y in (0.35, L / 2, L - 0.35):
        for d in (-1, 1):
            turned('table_leg', TZ - 0.19, 0.055, 'wood', grp, M=M @ T((d * (TW - 0.12), y, 0)))
            box('table_block', d * (TW - 0.17), d * (TW - 0.07 - PROUD), y - 0.05, y + 0.05, TZ - 0.19, TZ - 0.06, 'wood', grp, M=M)
        box('table_stretcher', -TW + 0.12, TW - 0.12, y - 0.02, y + 0.02, 0.12, 0.16, 'wood', grp, bevel=0.006, M=M)
    box('table_rail', -0.025, 0.025, 0.35, L - 0.35, 0.115, 0.165, 'wood', grp, bevel=0.006, M=M)

def a_chair(M=I4, grp='props'):
    rbox('chair_seat', (0.46, 0.46, 0.035), M @ T((0, 0, 0.44)), 'wood', grp, bevel=0.012)
    rbox('chair_pad', (0.4, 0.4, 0.045), M @ T((0.01, 0, 0.475)), 'leather', grp, bevel=0.02, seg=3)
    for d in (-1, 1):
        turned('chair_leg_f', 0.43, 0.026, 'wood', grp, M=M @ T((0.19, d * 0.19, 0)), segs=10)
        rod('chair_leg_b', (-0.2, d * 0.19, 0), (-0.3, d * 0.2, 0.95), 0.02, 'wood', grp, M=M)
        rod('chair_side', (0.19, d * 0.19, 0.2), (-0.22, d * 0.19, 0.2), 0.011, 'wood', grp, M=M)
    rod('chair_front', (0.19, -0.19, 0.2), (0.19, 0.19, 0.2), 0.011, 'wood', grp, M=M)
    for k in range(8): blob('chair_nail', M @ Vector((0.232, -0.175 + k * 0.05, 0.445)), 0.006, 'brass', grp)
    for z, w in ((0.93, 0.07), (0.62, 0.035)):
        pts = [(-0.3 - 0.03 * math.cos(a) + (0.95 - z) * 0.105, 0.21 * math.sin(a)) for a in [pi * (i / 10 - 0.5) for i in range(11)]]
        finish('chair_rail', _strip([(x, y, z - w / 2) for x, y in pts], [(x, y, z + w / 2) for x, y in pts], 0.022), 'wood', grp, M=M)
    rbox('chair_splat', (0.014, 0.13, 0.3), M @ T((-0.285, 0, 0.78), (0, -0.1, 0)), 'leather', grp, bevel=0.005)
def a_lamp(M=I4, grp='props', key=0):
    lathe('lamp_foot', [(0, 0.045), (0.02, 0.045), (0.03, 0.03), (0.07, 0.024), (0.1, 0.012), (0.105, 0), (0, 0)], 'brass', grp, segs=28, closed=False, M=M)
    rod('lamp_stem', (0, 0, 0.045), (0, 0, 0.3), 0.009, 'brass', grp, M=M, n=8); blob('lamp_knop', M @ Vector((0, 0, 0.17)), 0.018, 'brass', grp)
    S = M @ T((0, 0, 0.3))
    sh = [(0.075 * math.cos(a), 0.075 * math.sin(a)) for a in [pi * i / 12 for i in range(13)]]
    band('lamp_shade', [(x * 1.06, z * 1.06) for x, z in sh], sh, -0.21, 0.21, 'greenlamp', grp, M=S)
    for d in (-1, 1): prism('lamp_cap', [(0, 0)] + [(x * 1.06, z * 1.06) for x, z in sh], 'Y', d * 0.21, d * 0.215, 'brass', grp, M=S)
    box('lamp_saddle', -0.02, 0.02, -0.05, 0.05, -0.004, 0.012, 'brass', grp, M=S)
    box('lamp_tube', -0.012, 0.012, -0.19, 0.19, 0.022, 0.034, em='lamp', M=S)
    for k in range(6): blob('lamp_chain', M @ Vector((0.05, 0.15, 0.29 - k * 0.014)), 0.004, 'brass', grp)
    glow(f'lamp_glow{key}', M @ Vector((0, 0, 0.24)), 22)

def a_pendant(M=I4, grp='archC'):
    z = (M @ Vector((0, 0, 0))).z
    torus('pendant', 1.05, 0.04, M, 'brass', grp); torus('pendant_light', 1.05, 0.022, M @ T((0, 0, -0.035)), em='ring')
    torus('pendant_in', 0.99, 0.012, M @ T((0, 0, 0.02)), 'gilt', grp)
    lathe('pendant_rose', [(0, 0), (0.16, 0), (0.14, -0.04), (0.06, -0.07), (0.03, -0.14), (0, -0.14)], 'brass', grp, segs=24, closed=False, M=M @ T((0, 0, H - z)))
    for a in range(3):
        ang = a * 2 * pi / 3 + 0.5; p = Vector((1.05 * math.cos(ang), 1.05 * math.sin(ang), 0))
        rod('pendant_rod', p, Vector((0.03 * math.cos(ang), 0.03 * math.sin(ang), H - z - 0.12)), 0.007, 'brass', grp, M=M, n=6)
        blob('pendant_knuckle', M @ p + Vector((0, 0, 0.045)), 0.022, 'brass', grp)

BINDINGS = ((.68, .55, .33), (.30, .05, .04), (.04, .10, .20), (.07, .17, .10), (.33, .15, .04))
for i, color in enumerate(BINDINGS):
    mat(f'binding{i}', color, .47, var=.07)

def a_volume(M=I4, grp='props', height=.274):
    tilt = math.radians(51)
    K = M @ T((0, 0, height))
    F = K @ T((0, 0, 0), (tilt, 0, 0))
    binding = 'binding0'
    a_closed_book(F, grp, size=(.408, .500, .064), material=binding, cover_name='binding')
    for i in range(4):
        y = .15 - i * .10
        box('index_tab', .191, .228, y - .034, y + .034, .008, .016,
            f'binding{i + 1}', grp, M=F, bevel=.003)
        box('index_edge', .223, .229, y - .034, y + .034, .007, .017, 'brass', grp, M=F, bevel=.002)
    for sign in (-1, 1):
        prism('corner_guard', [(.166, -sign * .253), (.207, -sign * .253), (.207, -sign * .212)],
              'Y', .029, .039, 'brass', grp, M=F @ T((0, 0, 0), (pi / 2, 0, 0)), bevel=.002)
        x = sign * .122
        box('rest_rail', x - .013, x + .013, -.256, .17, -.054, -.032, 'wood_d', grp, M=F, bevel=.005)
        box('rest_lip', x - .027, x + .027, -.263, -.25, -.054, .046, 'brass', grp, M=F, bevel=.004)
        box('rest_clip', x - .027, x + .027, -.25, -.236, .032, .046, 'brass', grp, M=F, bevel=.004)
    rod('rest_axle', (-.147, 0, -.062), (.147, 0, -.062), .016, 'brass', grp, M=F, n=14)
    post = M @ T((0, math.sin(tilt) * .062, 0))
    h = height - math.cos(tilt) * .062
    lathe('rest_foot', [(0, 0), (.141, 0), (.141, .014), (.096, .022), (.064, .027), (.043, .054), (0, .054)],
          'brass', grp, M=post, closed=False, segs=24)
    turned('rest_column', h - .054, .046, 'wood_d', grp, M=post @ T((0, 0, .034)))
    rod('rest_joint', (0, 0, h - .043), (0, 0, h), .04, 'brass', grp, M=post, n=14)
    return [F @ Vector((x, y, .035)) for x, y in ((-.149, -.233), (.187, -.233), (.187, .233), (-.149, .233))]

def a_cradle(M=I4, grp='props'):
    torus('cradle', 0.3, 0.012, M @ T((0, 0, 0.13)), 'brass', grp); torus('cradle_in', 0.26, 0.006, M @ T((0, 0, 0.12)), 'gilt', grp)
    for a in range(3):
        ang = a * 2 * pi / 3 + 0.3; c, s = math.cos(ang), math.sin(ang)
        rod('cradle_leg', (0.3 * c, 0.3 * s, 0.13), (0.24 * c, 0.24 * s, 0.01), 0.008, 'brass', grp, M=M); blob('cradle_foot', M @ Vector((0.24 * c, 0.24 * s, 0.01)), 0.014, 'brass', grp)
    lathe('cradle_pad', [(0, 0.014), (0.09, 0.014), (0.1, 0.006), (0.1, 0), (0, 0)], 'frame', grp, segs=24, closed=False, M=M)
    for angle in (0, 2*pi/3, 4*pi/3):
        B = M @ Matrix.Rotation(angle+.3,4,'Z') @ T((.292,0,.133))
        rbox('landing_shoe',(.06,.095,.024),B,'frame',grp,bevel=.008)
        for dy in (-.025,.025):
            lathe('charge_pin',[(0,.012),(.009,.012),(.009,.022),(.006,.025),(0,.025)],'gilt',grp,segs=12,M=B @ T((0,dy,0)))
    torus('cradle_glow', 0.07, 0.003, M @ T((0, 0, 0.0145)), em='cool', segs=32)

def a_catalogue(M=I4, grp='props'):
    box('cat_stand', -0.22, 0.22, -0.62, 0.62, 0.0, 0.5, 'wood', grp, bevel=0.01, M=M); box('cat_stand_gap', -0.2, 0.225, -0.56, 0.56, 0.08, 0.42, 'wood_d', grp, M=M)
    box('cat_body', -0.24, 0.24, -0.66, 0.66, 0.5, 1.42, 'wood', grp, bevel=0.012, M=M); box('cat_top', -0.27, 0.27, -0.69, 0.69, 1.42, 1.46, 'wood_l', grp, bevel=0.012, M=M)
    for r in range(6):
        for c in range(6):
            y, z = -0.55 + c * 0.22, 0.585 + r * 0.142
            box('cat_drawer', 0.24, 0.252, y - 0.098, y + 0.098, z - 0.058, z + 0.058, 'wood_l', grp, bevel=0.004, M=M)
            box('cat_label', 0.252, 0.256, y - 0.045, y + 0.045, z + 0.004, z + 0.04, 'brass', grp, M=M)
            column = 5 - c
            number = 6 * column + (6 - r if column % 2 else r + 1)
            _archive_label(M, -1, .258, y, z + .022, .081, .029, f'{number:02}')
            lathe('cat_pull', [(0, 0.016), (0.011, 0.016), (0.013, 0.01), (0.005, 0.005), (0.005, 0), (0, 0)], 'brass', grp, segs=8, closed=False, M=M @ T((0.252, y, z - 0.028), (0, pi / 2, 0)))

def a_cart(M=I4, grp='props'):
    for d in (-1, 1):
        for sy in (-1, 1): rod('cart_post', (d * 0.4, sy * 0.2, 0.12), (d * 0.4, sy * 0.2, 0.95), 0.012, 'brass', grp, M=M)
        rod('cart_handle', (d * 0.4, -0.2, 0.95), (d * 0.4, 0.2, 0.95), 0.012, 'brass', grp, M=M)
        for sy in (-1, 1):
            lathe('cart_wheel', [(0, -0.012), (0.04, -0.012), (0.04, 0.012), (0, 0.012)], 'frame', grp, segs=14, M=M @ T((d * 0.4, sy * 0.2, 0.04), (pi / 2, 0, 0))); rod('cart_fork', (d * 0.4, sy * 0.2, 0.04), (d * 0.4, sy * 0.2, 0.12), 0.008, 'brass', grp, M=M)
    for z in (0.22, 0.6):
        box('cart_shelf', -0.4, 0.4, -0.21, 0.21, z, z + 0.02, 'wood', grp, bevel=0.005, M=M); box('cart_lip', -0.4 - PROUD, 0.4 + PROUD, -0.21 - PROUD, -0.2, z, z + 0.07, 'wood', grp, M=M)
        x = -0.36
        while x < 0.3:
            t = random.uniform(0.03, 0.06); hh = random.uniform(0.2, 0.3)
            box('cart_book', x, x + t, -0.17, 0.08, z + 0.02, z + 0.02 + hh, random.choice(BOOKS), grp, M=M); x += t + 0.004
    for b in range(3):
        a_closed_book(M @ T((0.1, 0, 0.99 + b * 0.04), (0, 0, random.uniform(-0.3, 0.3))), grp,
                      size=(0.2, 0.27, 0.04), material=random.choice(BOOKS),
                      cover_name='cart_flat', bevel=0.001, pages_name=None)
    box('cart_top', -0.4, 0.4, -0.21, 0.21, 0.95, 0.97, 'wood', grp, bevel=0.005, M=M)

def a_globe(M=I4, grp='props'):
    c = Vector((0, 0, 1.0)); blob('globe', M @ c, 0.5, 'navy', grp)
    torus('globe_meridian', 0.53, 0.014, M @ Matrix.Translation(c) @ Matrix.Rotation(pi / 2, 4, 'X') @ Matrix.Rotation(0.41, 4, 'Y'), 'brass', grp)
    for la in (-0.9, -0.45, 0, 0.45, 0.9):
        torus('globe_parallel', 0.502 * math.cos(la), 0.003, M @ Matrix.Translation(c) @ Matrix.Rotation(0.41, 4, 'X') @ T((0, 0, 0.502 * math.sin(la))), 'gilt', grp, segs=40)
    torus('globe_horizon', 0.6, 0.03, M @ Matrix.Translation(c), 'wood_l', grp); torus('globe_horizon_in', 0.56, 0.008, M @ T((0, 0, 1.03)), 'brass', grp)
    for a in range(4):
        ang = a * pi / 2 + 0.4; p = (0.58 * math.cos(ang), 0.58 * math.sin(ang), 0)
        turned('globe_leg', 0.97, 0.04, 'wood', grp, M=M @ T(p), segs=10); rod('globe_brace', (p[0], p[1], 0.3), (0, 0, 0.3), 0.012, 'wood', grp, M=M)
    lathe('globe_hub', [(0, 0.36), (0.05, 0.36), (0.07, 0.3), (0.05, 0.24), (0, 0.24)], 'wood', grp, segs=14, closed=False, M=M)
    for sgn in (-1, 1): blob('globe_pin', M @ (c + Vector((0, sgn * 0.53 * math.sin(0.41) * -1, sgn * 0.53 * math.cos(0.41)))), 0.022, 'brass', grp)

def a_floorlamp(M=I4, grp='props', key=0):
    lathe('fl_base', [(0, 0.05), (0.03, 0.05), (0.17, 0.02), (0.18, 0), (0, 0)], 'brass', grp, segs=24, closed=False, M=M)
    turned('fl_stem', 1.55, 0.022, 'brass', grp, M=M @ T((0, 0, 0.04)), segs=10)
    lathe('fl_shade', [(0.08, 0.0), (0.22, -0.26), (0.215, -0.26), (0.075, 0.0)], em='lamp', segs=24, M=M @ T((0, 0, 1.86)))
    glow(f'fl_glow{key}', M @ Vector((0, 0, 1.7)), 60)

def a_gallery(M=I4, grp='props', s=1, L=3.0, access=False):
    X = lambda a: -s * a
    def bx(n, a, b, y0, y1, zz0, zz1, m, **kw): box(n, X(a), X(b), y0, y1, zz0, zz1, m, grp, M=M, **kw)
    bx('gal_deck', 0, 1.3, 0, L, -0.12, 0, 'ceramic'); bx('gal_boards', .36, 1.28, 0, L, 0, 0.012, 'wood_l')
    bx('gallery_edge', 1.283, 1.389, 0, L, -.296, .036, 'ceramic', bevel=.019)
    bx('guide_bar', 1.374, 1.406, .033, L-.033, -.221, -.155, 'marine')
    box('gal_light', X(1.2), X(1.26), 0.1, L - 0.1, -0.135, -0.12, em='shelf', M=M)
    for y in (0.0, L):
        y0, y1 = (y, y + 0.06) if y == 0 else (y - 0.06, y)
        prism('gal_bracket', [(X(0.5), -0.12), (X(1.25), -0.12), (X(1.2), -0.2), (X(0.8), -0.34), (X(0.58), -0.62), (X(0.5), -0.66)], 'Y', y0, y1, 'wood', grp, M=M)
    if access:
        for y in (.109, L - .109):
            base = Vector((X(1.82), y, -GAL_Z))
            top = Vector((X(1.481), y, .124))
            rod('gallery_ladder', base, top, .031, 'titanium', grp, M=M)
            rod('stile', (X(1.501), y, -.114), (X(1.368), y, .958), .033, 'brass', grp, M=M)
            rod('upright', (X(1.337), y, .028), (X(1.337), y, 1.031), .047, 'wood_d', grp, M=M)
            for z in (.35, .938):
                rod('ladder_anchor', (X(1.34), y, z), (X(1.448 - .052 * z), y, z), .024, 'titanium', grp, M=M)
        for i in range(1, 13):
            d = i / 12
            x, z = X(1.82 - d * .328), -GAL_Z * (1 - d)
            box('tread', x - .063, x + .063, .083, L - .083, z - .034, z + .007, 'wood_l', grp, bevel=.009, M=M)
            box('tread_line', x - .061, x + .061, .191, L - .191, z + .003, z + .01, 'brass', grp, M=M)
        box('swing', X(1.322), X(1.374), .117, L - .168, .745, .838, 'signal', grp, M=M, bevel=.014)
        return
    for y in profiles.centers(0, L, 2):
        bx('rail_post', 1.278, 1.369, y-.032, y+.032, .043, 1.101, 'titanium')
        for z in (.186, .914):
            bx('keeper', 1.302, 1.417, y-.077, y+.077, z, z+.095, 'satin', bevel=.01)
    bx('rail_base', 1.284, 1.402, 0, L, .021, .118, 'titanium')
    bx('rail_cap', 1.288, 1.396, 0, L, 1.023, 1.104, 'signal', bevel=.019)
    if L == 3 and abs(M.translation.y+4)<.001:
        x = M.translation.x + X(1.374)
        quad('FX_glass_'+grp, [(x, y, z) for y, z in ((-4, GAL_Z+.081), (Y1-.5, GAL_Z+.081), (Y1-.5, GAL_Z+1.065), (-4, GAL_Z+1.065))],
             'chrome', fx='glass', uv=True)


def a_coffer(M=I4, grp='archC', w=4.4, d=3.0):
    ribbed_inset(M @ Matrix.Rotation(pi, 4, 'X'), w, d, grp, pitch=.13)
    if abs(M.translation.x) < 1:
        box('light_case', -1.237, 1.237, -.401, .401, -.224, -.076, 'marine', grp, bevel=.042, M=M)
        box('library_light', -1.107, 1.107, -.274, .274, -.238, -.195, em='panel_day', M=M)
        for x in (-.69, 0, .69):
            box('diffuser_bar', x-.018, x+.018, -.286, .286, -.252, -.227, 'satin', grp, M=M)


def a_window(M=I4, grp='center'):
    arch = [(WIN_W * math.cos(pi * i / 48), WIN_ZS + WIN_W * math.sin(pi * i / 48)) for i in range(49)]
    sc = lambda k: [(x * k, WIN_ZS + (z - WIN_ZS) * k) for x, z in arch]
    def bx(n, x0, x1, y0, y1, z0, z1, m, **kw): box(n, x0, x1, y0, y1, z0, z1, m, grp, M=M, **kw)
    bx('end_l', -WD, -WIN_W, -0.5, 0, 0, H, 'plaster'); bx('end_r', WIN_W, WD, -0.5, 0, 0, H, 'plaster'); bx('end_b', -WIN_W, WIN_W, -0.5, 0, 0, WIN_Z0, 'plaster')
    band('end_t', [(x, H) for x, _ in arch], arch, -0.5, 0, 'plaster', grp, M=M)
    for k0, k1, y0, y1, m in ((1.0 - PROUD / WIN_W, 1.05, -0.5 - PROUD, -0.1, 'wood_d'), (1.05, 1.13, -0.6, -0.42, 'wood'), (1.13, 1.17, -0.56, -0.44, 'wood_l'), (1.17, 1.2, -0.53, -0.46, 'wood')):
        band('win_arch', sc(k1), sc(k0), y0, y1, m, grp, M=M)
        for d in (-1, 1): bx('win_jamb', d * WIN_W * k0, d * WIN_W * k1, y0, y1, WIN_Z0 - 0.12, WIN_ZS, m)
    prism('win_key', [(-0.16, WIN_ZS + WIN_W * 0.99), (0.16, WIN_ZS + WIN_W * 0.99), (0.24, WIN_ZS + WIN_W * 1.26), (-0.24, WIN_ZS + WIN_W * 1.26)], 'Y', -0.66, -0.44, 'wood_l', grp, bevel=0.01, M=M)
    for d in (-1, 1): bx('win_impost', d * WIN_W * 1.0, d * WIN_W * 1.22, -0.64, -0.42, WIN_ZS - 0.1, WIN_ZS + 0.08, 'wood_l', bevel=0.012)
    bx('sill', -WIN_W * 1.2 - PROUD, WIN_W * 1.2 + PROUD, -0.95, -0.42, WIN_Z0 - 0.1, WIN_Z0 + PROUD, 'wood_l', bevel=0.02, seg=3); bx('sill_apron', -WIN_W * 1.13 + PROUD, WIN_W * 1.13 - PROUD, -0.6 + PROUD, -0.5, WIN_Z0 - 0.4, WIN_Z0 - 0.1, 'wood')
    for x in (-2.4, -0.8, 0.8, 2.4): prism('sill_bracket', [(-0.95 + 0.06, WIN_Z0 - 0.1), (-0.5, WIN_Z0 - 0.1), (-0.5, WIN_Z0 - 0.5), (-0.62, WIN_Z0 - 0.42), (-0.72, WIN_Z0 - 0.2)], 'X', x - 0.05, x + 0.05, 'wood', grp, M=M)
    for x in (-1.3, 0.0, 1.3): bx('mullion', x - 0.035, x + 0.035, -0.22, -0.1, WIN_Z0, WIN_ZS, 'frame')
    for z in (3.15, WIN_ZS): bx('transom', -WIN_W, WIN_W, -0.22 - PROUD, -0.1, z - 0.035, z + 0.035, 'frame')
    for a in (pi / 4, pi / 2, 3 * pi / 4): rod('fan_bar', (0, -0.16, WIN_ZS), (WIN_W * math.cos(a), -0.16, WIN_ZS + WIN_W * math.sin(a)), 0.03, 'frame', grp, M=M, n=6)
    half = [(0.9 * math.cos(pi * i / 16), WIN_ZS + 0.9 * math.sin(pi * i / 16)) for i in range(17)]
    band('fan_hub', [(x * 1.07, WIN_ZS + (z - WIN_ZS) * 1.07) for x, z in half], half, -0.2, -0.12, 'frame', grp, M=M)
    for d in (-1, 1): lathe('win_latch', [(0, 0.05), (0.014, 0.05), (0.02, 0.03), (0.01, 0), (0, 0)], 'brass', grp, segs=10, closed=False, M=M @ T((d * 0.65, -0.24, 3.15), (pi / 2, 0, 0)))
    box('win_cove', -WIN_W + 0.1, WIN_W - 0.1, -0.46, -0.43, WIN_Z0 - 0.16, WIN_Z0 - 0.145, em='cool', M=M)

def a_endwall(M=I4, grp='center', d_=1):
    w = GAL_X - (WIN_W * 1.2 + 0.2); X = lambda a: d_ * a
    def bx(n, a, b, y0, y1, z0, z1, m, **kw): box(n, X(a), X(b), y0, y1, z0, z1, m, grp, M=M, **kw)
    bx('end_panel', PROUD, w - PROUD, -0.06, 0, 0.14, 3.44, 'wood'); bx('end_plinth', 0, w, -0.1, 0, 0, 0.16, 'wood_l', bevel=0.006)
    bx('end_cornice', 0, w + PROUD, -0.14, 0, 3.44, 3.58, 'wood', bevel=0.02)
    bx('end_dado', 0, w, -0.09, 0, 1.05, 1.12, 'wood_l', bevel=0.008)
    for k in range(3):
        a, b = w * (k + 0.1) / 3, w * (k + 0.9) / 3
        for z0, z1 in ((0.3, 0.95), (1.25, 3.25)):
            bx('end_field', a, b, -0.075, -0.06, z0, z1, 'wood_d'); bx('end_raise', a + 0.07, b - 0.07, -0.09, -0.075, z0 + 0.07, z1 - 0.07, 'wood_l', bevel=0.012)
    xs = w / 2
    medallion = M @ T((X(xs), -.063, 4.54), (pi / 2, 0, 0))
    torus('meridian', .476, .021, medallion, 'brass', grp, segs=32)
    torus('orbit', .335, .012, medallion @ T((0, 0, .024), (0, .87, d_ * .65)), 'gilt', grp, segs=32)
    rod('axis', (-.21 * d_, -.47, 0), (.21 * d_, .47, 0), .02, 'brass', grp, M=medallion)
    blob('helios', medallion @ Vector((0, 0, 0)), .152, 'gilt', grp)
    for _ in range(18): random.random()
    bx('sconce_plate', xs - 0.05, xs + 0.05, -0.02, 0, 5.5, 5.75, 'brass', bevel=0.006)
    rod('sconce_arm', (X(xs), 0, 5.62), (X(xs), -0.2, 5.7), 0.01, 'brass', grp, M=M)
    lathe('sconce', [(0.05, 0.0), (0.13, 0.3), (0.125, 0.3), (0.045, 0.0)], em='lamp', segs=20, M=M @ T((X(xs), -0.22, 5.7)))
    glow(f'sconce_glow{d_}', M @ Vector((X(xs), -0.3, 5.9)), 40)

def a_blotter(M=I4, grp='props'):
    rbox('blot', (0.42, 0.3, 0.004), M @ T((0, 0, 0.002)), 'leather', grp); rbox('blot_paper', (0.21, 0.27, 0.002), M @ T((-0.05, 0, 0.005), (0, 0, 0.08)), 'paper', grp)
    rbox('pen_tray', (0.05, 0.2, 0.012), M @ T((0.26, 0, 0.006)), 'brass', grp, bevel=0.004); rod('pen', (0.26, -0.07, 0.016), (0.26, 0.07, 0.016), 0.005, 'frame', grp, M=M, n=6)

ASSETS = READING_ASSETS.copy()
ASSETS.update(table=a_table, chair=a_chair, lamp=a_lamp, pendant=a_pendant, volume=a_volume, cradle=a_cradle,
              catalogue=a_catalogue, cart=a_cart, globe=a_globe, floorlamp=a_floorlamp, gallery=a_gallery,
              coffer=a_coffer, window=a_window, endwall=a_endwall, blotter=a_blotter)

exec(open(os.path.join(_here, 'assets_habitat.py')).read(), globals())
bench(ASSETS, {'pendant': T((0, 0, 6.3)), 'coffer': T((0, 0, 3.0)), 'gallery': T((0, 0, 1.0))})

quad('floor_near', [(-WD, Y0, 0), (WD, Y0, 0), (WD, 3, 0), (-WD, 3, 0)], 'floor', 'floorN')
quad('floor_far', [(-WD, 3, 0), (WD, 3, 0), (WD, Y1, 0), (-WD, Y1, 0)], 'floor', 'floorF')
quad('ceiling', [(-WD, Y0, H), (WD, Y0, H), (WD, Y1, H), (-WD, Y1, H)], 'plaster', 'archC')
quad('backwall', [(-WD, Y0, 0), (WD, Y0, 0), (WD, Y0, H), (-WD, Y0, H)], 'plaster', 'back')
for s in (1, -1):
    g = 'archR' if s > 0 else 'archL'
    quad(f'wall_{g}', [(s * WD, Y0, 0), (s * WD, Y1, 0), (s * WD, Y1, H), (s * WD, Y0, H)], 'plaster', g)
EDGES = [b[0] for b in BAYS] + [BAYS[-1][1]]
for k, y in enumerate(EDGES):
    box(f'beam{k}', -WD, WD, y - 0.16, y + 0.16, H - .472, H, 'ceramic', 'archC', bevel=.032)
    for side in (-1, 1):
        x = side*(GAL_X+.68)
        block = T((x, y, H-.538))
        rbox('junction', (.408, .327, .211), block, 'marine', 'archC', .033)
        rbox('lock', (.275, .108, .094), block @ T((0, 0, -.102)), 'signal', 'archC', .014)
        group = 'archL' if side < 0 else 'archR'
        for low, high in ((GAL_Z + .007, GAL_Z + 1.334), (GAL_Z + 1.578, H - .512)):
            box('library_frame', side*(WD-.435), side*(WD-.32), y-.057, y+.057, low, high, 'ceramic', group, bevel=.01)
        box('index_mount', side*(WD-.423), side*(WD-.341), y-.054, y+.054, GAL_Z+1.321, GAL_Z+1.591, 'titanium', group, bevel=.008)
        wing = 'E' if side > 0 else 'W'
        _archive_label(T((side*WD, y, GAL_Z)), side, .425, 0, 1.456, .092, .046, f'{wing}{k+1}')
        for z in (1.367, 1.545):
            pin = T((side*(WD-.422), y, GAL_Z+z), (0, -side*pi/2, 0))
            optic('index_fastener', pin, (0, 0, 0), .012, .008, 'seal', group, 8)
    box(f'beamlight{k}', -GAL_X + 0.2, GAL_X - 0.2, y - 0.2, y - 0.17, H - 0.08, H - 0.06, em=em_ramp('step', k, y, 1.2, 0.5, 1.0))
for x in (-2.2, 2.2):
    box('beam_long', x - 0.14, x + 0.14, Y0, Y1, H - .34, H-.016, 'marine', 'archC', bevel=.021)
for y0, y1 in BAYS:
    for x, w in ((0, 4.1), (-4.3, 3.9), (4.3, 3.9)): a_coffer(T((x, (y0 + y1) / 2, H)), 'archC', w=w, d=2.6)
moulding('crown_l', [(-WD, H - 0.3), (-WD + 0.1, H - 0.3), (-WD + 0.16, H - 0.2), (-WD + 0.3, H - 0.06), (-WD + 0.3, H), (-WD, H)], Y0, Y1, 'wood', 'archL')
moulding('crown_r', [(WD, H - 0.3), (WD - 0.1, H - 0.3), (WD - 0.16, H - 0.2), (WD - 0.3, H - 0.06), (WD - 0.3, H), (WD, H)], Y0, Y1, 'wood', 'archR')

a_window(T((0, Y1, 0)), 'center')
for d_ in (-1, 1): a_endwall(T((d_ * (WIN_W * 1.2 + 0.2), Y1 - 0.5, 0)), 'center', d_)

for s in (1, -1):
    g = 'archR' if s > 0 else 'archL'; SX = s * WD
    for bi, (y0, y1) in enumerate(BAYS):
        ends = (bi == 0, bi == len(BAYS) - 1)
        a_bay(T((SX, y0, 0)), g, s, 0, shelves=not (s < 0 and bi == DOOR_BAY), ends=ends)
        wing = 'E' if s > 0 else 'W'
        a_bay(T((SX, y0, GAL_Z)), g, s, 1, ends=ends, code=f'{wing}{bi+1}')
        a_gallery(T((SX, y0, GAL_Z)), g, s)
    a_gallery(T((SX, Y0, GAL_Z)), g, s, L=BAYS[0][0] - Y0, access=True)
    a_gallery(T((SX, BAYS[-1][1], GAL_Z)), g, s, L=Y1 - .5 - BAYS[-1][1])
    tube('ladder_rail', SX - s * 0.62, 3.3, 0.02, BAYS[0][0], BAYS[-1][1], 'brass', g, n=8)
    a_ladder(T((SX - s * 1.3, 0.3 if s > 0 else -2.2, 0)) @ Matrix.Rotation(0 if s > 0 else pi, 4, 'Z') @ Matrix.Rotation(pi, 4, 'Z'), 'props')
pressure_door('door', T((-WD + 0.02, sum(BAYS[DOOR_BAY]) / 2, 0)), 'archL', 'ATRIUM', 'A01   /   TRANSFER', 'lobby', w=1.6, h=2.4)

return_hatch(Y0, 'A03')
plate(T((0, Y0 + .046, 3.056), (pi / 2, 0, pi)), 'A03', 'LIBRARY', 2.84, 'back')
for side in (-1, 1):
    local = T((side * 4.24, Y0 + .023, 1.31), (pi / 2, 0, pi))
    box('circuit', -.385, .385, -.737, .742, -.047, .084, 'wood_d', 'back', M=local, bevel=.014)
    for z in (-.38, .274):
        box('relay', -.329, .329, z - .267, z + .284, .062, .1, 'graphite', 'back', M=local, bevel=.013)
        for k in range(5):
            box('switch', -.256, .187, z - .163 + .078 * k, z - .116 + .078 * k, .093, .13, 'titanium', 'back', M=local)
            box('charge', .228, .274, z - .163 + .078 * k, z - .116 + .078 * k, .091, .11, em='amber' if k % 3 else 'cool', M=local)
box('runner', -1.9, 1.9, -3.4, 11.6, -.003, .005, 'runner', 'props')
for a, b, m in ((1.78, 1.7, 'runner2'), (1.62, 1.5, 'runner3'), (1.44, 1.4, 'runner2')):
    for d in (-1, 1): box('runner_line', d * a, d * b, -3.4 + (1.9 - a) + (a - b) / 2, 11.6 - (1.9 - a) - (a - b) / 2, .004, .009, m, 'props')
    for y in (-3.4 + (1.9 - a), 11.6 - (1.9 - a)): box('runner_line', -a, a, y - (a - b) / 2, y + (a - b) / 2, .004, .009, m, 'props')
a_table(T((0, TY0, 0)))
for k, y in enumerate((1.6, 3.6, 5.6, 7.6)):
    a_lamp(T((-.43 if k == 0 else 0, y, TZ + 0.002)), key=k)
    for d in (-1, 1):
        a_chair(T((d * (TW + 0.36 + random.uniform(0, 0.14)), y + random.uniform(-0.12, 0.12), 0)) @ Matrix.Rotation(pi if d > 0 else 0, 4, 'Z') @ Matrix.Rotation(random.uniform(-0.12, 0.12), 4, 'Z'))
for x, y, r in ((0.36, 4.5, 0.2), (-0.3, 6.4, -0.3), (0.3, 8.1, 0.1)): a_stack(T((x, y, TZ + 0.002), (0, 0, r)), n=random.randint(3, 6))
a_openbook(T((-0.3, 3.0, TZ + 0.002), (0, 0, 1.4))); a_openbook(T((0.32, 6.9, TZ + 0.002), (0, 0, -1.7)))
for x, y in ((-0.33, 4.6), (0.33, 5.6), (-0.33, 7.5)): a_blotter(T((x, y, TZ + 0.002), (0, 0, pi / 2 if x > 0 else -pi / 2)))
for k, y in enumerate((-2.5, .5, 3.5, 6.5, 9.5)):
    lightbox('study', (0, y, H-.375), (0, y, .98), 2.014, 1.032, 134, (.926, .946, 1.))
    for d in (-1, 1):
        lightbox('archive', (d*3.223, y, 6.468), (d*6.257, y, 4.346), .842, 1.947, 46)
for side in (-1, 1):
    for j, z in enumerate((1.71, 3.224, 5.81)):
        mount = T((side*(WIN_W+.276), Y1-.573, z), (pi/2, 0, 0))
        box('window_clip', -.114, .114, -.209, .209, -.104, .053, 'titanium', 'center', M=mount, bevel=.028)
        for v in (-.126, .126):
            optic('clamp_stud', mount @ T((0, v, .048)), (0, 0, 0), .038, .033, 'seal', 'center', 6)
    irrigator(T((side*3.14, 10.061, 0), (0, 0, pi if side>0 else 0)), .392, .477, 1.631, 844+side, tree=side>0)
    box('service_pipe', side*4.302, side*4.424, -4, 11, H-.213, H-.093, 'marine', 'archC')
    box('cove', side*4.309, side*4.415, -3.958, 10.958, H-.224, H-.168, em='wash')
SCREENS = ['FX_screen0']
quad(SCREENS[0], a_volume(T((0, 1.018, TZ + .002))), 'binding0', fx='screen', uv=True)
for side in (-1, 1):
    for i in range(7):
        pos = Y0 + 1.53 + i * 2.49
        box('cable_case', side * (GAL_X - .122), side * (GAL_X + .027), pos, pos + 2.411, GAL_Z - .196, GAL_Z - .11,
            'brass', 'props', bevel=.008)
        box('guide', side * (GAL_X - .133), side * (GAL_X - .106), pos + .051, pos + 2.358,
            GAL_Z - .168, GAL_Z - .144, em='step')
CR = Vector((0, 2.6, TZ + 0.002)); a_cradle(T(CR))
a_catalogue(T((4.3, 3.3, 0)) @ Matrix.Rotation(pi, 4, 'Z')); a_cart(T((-4.845, 2.057, 0), (0, 0, 1.2)))
a_globe(T((3.6, 12.0, 0))); a_floorlamp(T((4.75, 11.7, 0)), key=1)
a_armchair(T((-3.9, 12.0, 0)) @ Matrix.Rotation(math.radians(-25), 4, 'Z')); a_floorlamp(T((-4.8, 11.5, 0)))
def slot(s, bay, tier, shelf):
    y0, y1 = BAYS[bay]; return [s * (WD - 0.3), (y0 + y1) / 2 + random.uniform(-0.8, 0.8), (0.14 if tier == 0 else GAL_Z + 0.12) + shelf * 0.62 + 0.3]
SLOTS = [slot(1, 1, 1, 2), slot(-1, 2, 1, 3), slot(1, 2, 0, 3), slot(-1, 4, 0, 2), slot(1, 4, 1, 1)]

EARTH_FOCUS = (13.074, 80.25)
EARTH_SPIN = -12
SUN_EL, SUN_AZ = math.radians(21.6), math.radians(-26.56)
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
light_level(2.26)
scene['lobby'] = dict(shafts=dict(density=0.7, dust=0.5, reach=6), room='writing', exposure=1.3, cam=list(CAM_POS), tgt=list(CAM_TGT), close=list(CLOSE_POS), close_tgt=list(CLOSE_TGT), fov=50.0,
                      doors=DOORS, screens=SCREENS,
                      terminal=dict(screen='FX_screen0', pos=[0.0, -1.05, 1.55], tgt=[0.0, 1.5, 1.3]),
                      drone=dict(dock=list(CR + Vector((0, 0, 0.27))), deliver=[0.0, 0.5, 1.6], slots=SLOTS),
                      portal=list(PORTAL_C), sun=list(SUN_DIR), backdrop_fov=100,
                      spin=dict(axis=[0.0, 1.0, 0.0], period=120.0, sun_e=[sun.energy * c for c in sun.color], half=4.8), earth=dict(c=list(EARTH_C), r=EARTH_R, u=list(EARTH_U)),
                      floor=dict(ior=FLOOR_IOR, rough=list(FLOOR_ROUGH), tile=1.2), y0=Y0, y1=Y1,
                      em={k: dict(color=list(c), strength=s) for k, (c, s) in EM.items()})
save_room('writing')
print('OBJECTS', len(bpy.data.objects), 'TRIS', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
