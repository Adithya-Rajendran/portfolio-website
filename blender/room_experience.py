# Experience room, the Navigation deck
import os
_here = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(_here, 'build_scene.py')).read().split('_SHARED_KIT_END = True')[0], globals())

random.seed(5)
R = 9.0; WALL_H = 3.6; APEX = 8.4; OCULUS = 1.7
Y0, Y1 = -R, R
CAM_POS = Vector((0, -7.3, 1.7)); CAM_TGT = Vector((0, 0.4, 2.75))
CLOSE_POS = Vector((2.9, -3.6, 1.75)); CLOSE_TGT = Vector((-0.2, 0.3, 2.6))
TABLE_R, TABLE_H = 3.1, 0.62
FLOOR_ROUGH = (.23, .29); FLOOR_IOR = 1.6
EM.update({'riblight': ((1, .811, .548), .989), 'gold': ((1.0, 0.66, 0.26), 4.0), 'cool': ((0.45, 0.8, 1.0), 2.4), 'core': ((0.2, 0.8, 1.0), 5.0), 'sky': ((0.458, 0.662, 1.0), 1.12)})
for k in ('riblight', 'gold', 'cool', 'core', 'sky'):
    mat('EM_' + k, (0, 0, 0), 0.5, emis=EM[k][0], estr=EM[k][1])
mat('navy', (.017, .041, .083), 0.5, var=0.08)
mat('leather', (0.16, 0.07, 0.035), 0.42, var=0.08)

def rbox(name, size, M, m, grp, bevel=0.0, **kw):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    return finish(name, bm, m, grp, bevel=bevel, M=M, **kw)
def polar(a, r, z=0.0):
    return Vector((r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), z))
def at(a, r, z=0.0, yaw=0.0):
    return Matrix.Translation(polar(a, r, z)) @ Matrix.Rotation(math.radians(a + yaw), 4, 'Z')
def spot(name, loc, target, watts, size=45, color=(1.0, 0.86, 0.7)):
    l = bpy.data.lights.new(name, 'SPOT'); l.energy = watts; l.spot_size = math.radians(size); l.spot_blend = 0.4; l.color = color; l.shadow_soft_size = 0.1
    o = bpy.data.objects.new(name, l); COL.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o

exec(open(os.path.join(_here, 'assets_tech.py')).read(), globals())
exec(open(os.path.join(_here, 'assets_projection.py')).read(), globals())
bench({**TECH, **NAVIGATION_PROJECTION})

exec(open(os.path.join(_here, 'assets_habitat.py')).read(), globals())
quad('floor', [(-R - 0.5, -R - 0.5, 0), (R + 0.5, -R - 0.5, 0), (R + 0.5, R + 0.5, 0), (-R - 0.5, R + 0.5, 0)], 'floor', 'floorN')
DOME = [(OCULUS + (R - OCULUS) * math.cos(t * pi / 2 / 24), WALL_H + (APEX - WALL_H) * math.sin(t * pi / 2 / 24)) for t in range(25)]
lathe('drum', [(R, WALL_H), (R, 0)], 'lining', 'archL', segs=96, closed=False, keep_normals=True)
lathe('dome', DOME[::-1], 'navy', 'archC', segs=96, closed=False, keep_normals=True)
lathe('base', [(R, 0.0), (R - 0.14, 0.0), (R - 0.14, 0.45), (R, 0.5)], 'plat', 'archL', segs=96)
lathe('cornice', [(R, WALL_H - 0.25), (R - 0.5, WALL_H - 0.12), (R - 0.5, WALL_H + 0.1), (R - 0.42, WALL_H + 0.1), (R - 0.42, WALL_H - 0.04), (R, WALL_H + 0.02)], 'rib', 'archR', segs=96)
lathe('cove', [(R - 0.36, WALL_H + 0.0), (R - 0.12, WALL_H + 0.02), (R - 0.12, WALL_H + 0.035), (R - 0.36, WALL_H + 0.015)], em='cool', segs=96)
lathe('cornice_inlay', [(R - 0.505, WALL_H - 0.06), (R - 0.5, WALL_H - 0.06), (R - 0.5, WALL_H + 0.04), (R - 0.505, WALL_H + 0.04)], 'brass', 'archR', segs=96)
lathe('oculus_ring', [(OCULUS, APEX - 0.05), (OCULUS + 0.3, APEX - 0.22), (OCULUS + 0.3, APEX + 0.05), (OCULUS, APEX + 0.05)], 'brass', 'archR', segs=64)
lathe('oculus_sky', [(0, APEX + 0.04), (OCULUS, APEX + 0.04)], em='sky', segs=48, closed=False)
for k in range(12):
    a_dome_rib(I4, sill=2.731 if k == 9 else 0, azimuth=math.radians(k * 30), radius=R, wall_h=WALL_H, apex=APEX, oculus=OCULUS, index=k)
for i in range(110):
    t = random.uniform(0.12, 0.95) * pi / 2; a = random.uniform(0, 2 * pi)
    r0 = OCULUS + (R - OCULUS) * math.cos(t) - 0.02; z0 = WALL_H + (APEX - WALL_H) * math.sin(t) - 0.02
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=random.choice((0.012, 0.018, 0.026)))
    finish('star', bm, None, em='sign', M=Matrix.Translation((r0 * math.cos(a), r0 * math.sin(a), z0)))

for index in (5, 10, 15, 20):
    angle = index * pi / 48
    rb = OCULUS + (R - OCULUS) * math.cos(angle) - .042
    zb = WALL_H + (APEX - WALL_H) * math.sin(angle) - .043
    lathe('declination', [(rb, zb), (rb - .013, zb + .014)], em='mark', segs=108, closed=False)
for k in range(12):
    az = k * pi / 6
    r0, z0 = R - .362, WALL_H + .162
    block = Matrix.Rotation(az, 4, 'Z') @ T((r0, 0, z0))
    box('bearing_mount', -.074, .092, -.247, .247, -.21, .27, 'titanium', 'archR', M=block, bevel=.021)
    box('bearing_face', -.09, -.056, -.23, .23, -.18, .249, 'graphite', 'archR', M=block, bevel=.014)
    text3d('bearing', f'{(90 - k*30) % 360:03}', .171, block @ wall_M(1, -.092, 0, -.028), 'ice', 1.02, .008)
    for tick in range(1, 10):
        phase = az + tick * pi / 60
        marker = Matrix.Rotation(phase, 4, 'Z') @ T((R - .48, 0, WALL_H - .153))
        rbox('vernier', (.08, .021, .081 if tick % 5 == 0 else .045), marker, None, None,
             em='amber' if tick % 5 == 0 else 'mark')
for i in range(72):
    x = math.tau * i / 72
    def field(t):
        z = .82 + .77 * math.sin(2 * t - .73)
        angle = math.asin(z / (APEX - WALL_H))
        radius = OCULUS + (R - OCULUS) * math.cos(angle) - .122
        return (radius * math.cos(t), radius * math.sin(t), WALL_H + z)
    if i % 6 in (1, 2, 3, 4):
        rod('track', field(x + .003), field(x + math.tau / 72), .011, None, None, em='amber', n=6)
    if i % 12 == 0:
        pos = Vector(field(x))
        rod('bearing_body', pos * .98, pos * 1.019, .037, 'graphite', 'archR')
        rod('orbit_node', pos * .979, pos * .995, .064, None, None, em='white', n=10)

def celestial_dial(M, ordinal):
    axis = M @ T((-.091, 0, 2.201), (0, -pi / 2, 0))
    lathe('dial_case', [(0, .076), (.938, .076), (.986, .045), (1.011, -.038), (.908, -.192), (0, -.192)], 'dark', 'archL', segs=64, closed=False, M=axis)
    lathe('dial_back', [(0, .081), (.931, .081), (.932, .062)], 'navy', 'archL', segs=64, closed=False, M=axis)
    for r, z, width in ((.964, .073, .026), (.784, .114, .014), (.391, .12, .009)):
        lathe('armillary', [(r - width, 0), (r + width, 0), (r + width, width), (r - width, width)], 'brass', 'archL', segs=48, M=axis @ T((0, 0, z)))
    lathe('light_well', [(.984, .04), (.997, .04), (.997, .054), (.984, .054)], em='gold', segs=64, M=axis)
    for i in range(36):
        mark = axis @ T((0, 0, 0), (0, 0, i * pi / 18))
        major = i % 3 == 0
        rbox('limb', (.09 if major else .042, .024 if major else .016, .015), mark @ T((.862 if major else .886, 0, .09)), 'brass' if major else 'wall2', 'archL')
    for j in range(2):
        angle = (ordinal * 1.42 + j * 3.834) % (2 * pi)
        turn = axis @ T((0, 0, .137 + .045 * j), (0, 0, angle))
        length = .778 if j else .49
        rbox('alidade', (length + .183, .033, .019), turn @ T(((length - .183) / 2, 0, 0)), 'brass', 'archL', bevel=.005)
        lathe('planet', [(0, .036), (.043, .036), (.056, .018), (.056, -.021), (0, -.021)], em='gold' if j else 'cool', segs=14, closed=False, M=turn @ T((length, 0, 0)))
    lathe('pivot', [(0, .233), (.088, .221), (.126, .194), (.126, .07), (0, .07)], 'brass', 'archL', segs=24, closed=False, M=axis)
    lathe('sun', [(0, .256), (.056, .248), (.072, .218)], em='gold', segs=20, closed=False, M=axis)


for k in range(12):
    a = 15 + k * 30
    if a == 255 or a == 285: continue
    M = at(a, R - 0.06)
    if a == 15:
        rbox(f'panel{k}', (0.08, 3.2, 3.2), M @ T((-0.01, 0, 1.7)), 'dark', 'archL', bevel=0.02)
        pressure_door('door', at(a, R - 0.12, 0, 180), 'archL', 'ATRIUM', 'A01   /   TRANSFER', 'lobby', w=1.6, h=2.4)
        continue
    for side in (-1, 1):
        insert = M @ wall_M(1, -.232, side*1.49, 1.873)
        ribbed_inset(insert, .758, 2.79, 'archL', .116)
        rbox('seal_track', (.031, .048, 2.739), M @ T((-.272, side*1.876, 1.867)), 'satin', 'archL')
    lightbox('dial_pool', polar(a, 7.836, 3.142), polar(a, 8.729, 1.8), 1.683, .536, 22, (1., .678, .371))
    if 45 <= a <= 135:
        celestial_dial(M, k)
    else:
        rbox(f'panel{k}', (0.08, 3.2, 2.5), M @ T((-0.01, 0, 2.0)), 'marine', 'archL', bevel=0.02)
        for d in (-1, 1):
            rbox(f'panelled{k}', (0.03, 0.03, 2.3), M @ T((-0.06, d * 1.45, 2.0)), None, None, em='gold')
        rbox(f'panelbrass{k}', (0.02, 2.6, 0.03), M @ T((-0.06, 0, 3.0)), 'brass', 'archL')
        a_grille(at(a, R - 0.11, 2.45, 180), 'archL', w=1.6, h=0.5)
        if k % 3 == 0: a_extinguisher(at(a, R - 0.11, 0.75, 180) @ T((0, 1.1, 0)), 'props')
    seat_bank(at(a, 8.204, 0, 180), 2.747, 'archL', count=3)
return_hatch(-R + .342, 'B02', grp='archL')
plate(T((0, -R + .43, 2.876), (pi / 2, 0, pi)), 'B02', 'NAVIGATION', 1.994, 'archL')
for side in (-1, 1):
    a = 270 + 15 * side
    M = at(a, R - .337)
    box('cabinet', -.131, .359, -1.306, 1.306, .102, 3.166, 'graphite', 'archL', M=M, bevel=.077)
    for j in (-1, 1):
        relay_module(M @ wall_M(1, -.172, .591 * j, .747), 9, 'archL')
        handrail(M @ wall_M(1, -.148, 1.234 * j, 1.543), 1.413, grp='archL')
    box('task_lamp', -.167, -.116, -1.021, 1.021, 2.8, 2.868, em='cool', M=M)
for k in range(12):
    a = k * 30
    if a == 270: continue
    support = at(a, R - .359)
    for d in (-1, 1):
        y = d * .161
        box('fillet', -.069, .074, y - .022, y + .022, .352, 3.356, 'graphite', 'archR', M=support)
    if a in (90, 270): continue
    plate_mount = at(a, R - .412, 1.65)
    for z in (.634, 2.789):
        block = at(a, R-.327, z)
        rbox('rib_node', (.14, .524, .119), block, 'marine', 'archR', .028)
        for y in (-.16, .16):
            optic('rotary', block @ T((-.066, y, 0)), (0, -pi/2, 0), .038, .026, 'satin', 'archR', 6)
    box('intercom', -.068, .047, -.152, .152, -.357, .336, 'titanium', 'archR', M=plate_mount, bevel=.026)
    handrail(plate_mount @ wall_M(1, -.05, 0, 0), .527, m='signal', grp='archR')

a_map_table(I4, radius=TABLE_R, height=TABLE_H)
for yaw in (0, 90, 180, 270):
    base = at(yaw, 2.837, .354)
    box('locator', -.131, .104, -.506, .506, -.201, .147, 'graphite', 'center', M=base, bevel=.027)
    if yaw == 270:
        plate(base @ wall_M(-1, .118, 0, -.008), 'B02', 'NAVIGATION', .944, 'center')
    else:
        for j in range(9):
            y = (j - 4) * .096
            box('meter', .091, .11, y - .027, y + .027, -.081, .02 + (j % 4) * .017, em='cool' if j < 7 else 'gold', M=base)
for z, wts, col in ((2.4, 420, (1.0, 0.68, 0.3)), (3.6, 260, (0.3, 0.75, 1.0))):
    l = bpy.data.lights.new('mapglow', 'POINT'); l.energy = wts; l.color = col; l.shadow_soft_size = 1.2
    o = bpy.data.objects.new('mapglow', l); COL.objects.link(o); o.location = (0, 0, z); o.visible_glossy = False

for r in (4.2, 6.7):
    lathe(f'inlay{r}', [(r, -PROUD), (r + 0.06, -PROUD), (r + 0.06, 0.003), (r, 0.003)], 'brass', 'center', segs=128)
for k in range(12):
    a = k * 30
    rbox(f'ray{k}', (2.44, 0.03, 0.003 + 2 * PROUD), at(a, 5.45, 0.0015), 'brass', 'center')
    lathe(f'marker{k}', [(0, 0.004), (0.04, 0.004), (0.04, 0.0), (0, 0.0)], em='mark', segs=12, closed=False, M=T(polar(a + 15, 6.73, 0)))

for i, a in enumerate((200, 150, 90, 30, 340)):
    M = at(a, 4.75)
    a_console(M, 'center', w=1.6)
    seat = at(a, 5.75, 0, 180) @ Matrix.Rotation(random.uniform(-.38, .38), 4, 'Z')
    a_opchair(seat)
    rod('spine', (-.139, 0, .461), (-.293, 0, 1.211), .024, 'graphite', 'props', M=seat)
    for d in (-1, 1):
        rod('elbow', (-.103, .2*d, .49), (-.174, .273*d, .62), .017, 'titanium', 'props', M=seat)
        rod('upholstery', (-.245, .214*d, .62), (-.298, .214*d, 1.031), .017, 'signal', 'props', M=seat)
    for z in (.213, .596):
        rbox('desk_rim', (.077, 1.434, .049), M @ T((-.278, 0, z)), 'marine', 'center', .014)
    for sign in (-1, 1):
        module = M @ T((-.278, sign*.358, .407))
        rbox('desk_access', (.051, .623, .283), module, 'satin', 'center', .027)
        for j in range(5):
            rbox('desk_vent', (.021, .491, .016), module @ T((-.031, 0, (j-2)*.037)), 'graphite', 'center')
    rbox('arm_trim', (.697, 1.623, .046), M @ T((0, 0, .711), (0, .32, 0)), 'veneer', 'center', .017)
    spot(f'con_spot{i}', polar(a, 5.2, 5.6), polar(a, 4.9, 0.9), 320, 40)
for a in (60, 120, 0, 180):
    spot(f'pool{a}', polar(a, 7.2, 5.0), polar(a, 7.4, 0), 380, 55, color=(0.7, 0.85, 1.0))

cam = bpy.data.cameras.new('Hero'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(54); cam.clip_start = 0.1; cam.clip_end = 5000
co = bpy.data.objects.new('Hero', cam); scene.collection.objects.link(co)
co.location = CAM_POS; co.rotation_euler = (CAM_TGT - CAM_POS).to_track_quat('-Z', 'Y').to_euler(); scene.camera = co
w = bpy.data.worlds.new('Dark'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1); scene.world = w
scene.render.engine = 'CYCLES'
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
light_level(1.66)
scene['lobby'] = dict(room='experience', exposure=1.5, cam=list(CAM_POS), tgt=list(CAM_TGT), close=list(CLOSE_POS), close_tgt=list(CLOSE_TGT), fov=54.0,
                      doors=DOORS, screens=[], map=dict(c=[0.0, 0.0, TABLE_H], r=TABLE_R), floor=dict(ior=FLOOR_IOR, rough=list(FLOOR_ROUGH), tile=1.5), y0=Y0, y1=Y1,
                      em={k: dict(color=list(c), strength=s) for k, (c, s) in EM.items()})
save_room('experience')
print('OBJECTS', len(bpy.data.objects), 'TRIS', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
