# Arcadia Station scene builder for Blender 5.0 and Cycles
import bpy, bmesh, math, random, os, sys, json
from pathlib import Path
from mathutils import Vector, Matrix

random.seed(7)
HERE = os.path.dirname(os.path.abspath(__file__))
pi = math.pi
sys.path.insert(0, os.environ.get('ARCADIA_TOOLS', str(Path(HERE).parents[1] / 'arcadia-tools')))
from arcadia_tools import profiles, clearance
from arcadia_tools.blender import cut_opening, mesh_data, triangles

W = 10.0
Y0, Y1 = -7.0, 26.0
HC = 2.3
RL = 10.05
WALL_Z = 4.6
H = HC + RL
FX = 5.9
MEZ_Z = 4.2
DAIS = Vector((0, 7.5, 0))
PORTAL_C = Vector((0, Y1, 5.65))
PORTAL_R = 4.6
FLOOR_SPLIT = 5.0
FLOOR_IOR = 1.6
FLOOR_ROUGH = (0.31, 0.38)
HOLO_Z = 2.04
CAM_POS = Vector((0, -4.2, 1.65))
EARTH_FOCUS = (12.2, 52.8)
EARTH_SPIN = float(os.environ.get('SPIN', 40.0))
CAM_TGT = Vector((0, 10, 3.217))
SUN_EL, SUN_AZ = math.radians(22.36), math.radians(17.3)
SUN_DIR = Vector((math.sin(SUN_AZ) * math.cos(SUN_EL), math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COL = bpy.data.collections.new('Lobby'); scene.collection.children.link(COL)
OUT = bpy.data.collections.new('Outside'); scene.collection.children.link(OUT)
FXC = bpy.data.collections.new('FX'); scene.collection.children.link(FXC)

MAT = {}
exec(open(os.path.join(HERE, 'surface_finishes.py')).read(), globals())

class NT:
    def __init__(self, nt): self.nt = nt
    def node(self, t, **kw):
        n = self.nt.nodes.new(t)
        for a, v in kw.items(): setattr(n, a, v)
        return n
    def _set(self, sock, v):
        if v is None: return
        if isinstance(v, bpy.types.NodeSocket): self.nt.links.new(v, sock)
        else: sock.default_value = v
    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for sck, v in zip(n.inputs, (a, b, c)): self._set(sck, v)
        return n.outputs[0]
    def vmath(self, op, a, b=None, scale=None):
        n = self.node('ShaderNodeVectorMath', operation=op)
        self._set(n.inputs[0], a); self._set(n.inputs[1], b); self._set(n.inputs[3], scale)
        return n.outputs['Value'] if op in ('DOT_PRODUCT', 'LENGTH') else n.outputs[0]
    def mix(self, fac, a, b, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self._set(n.inputs[0], fac); self._set(n.inputs[6], a); self._set(n.inputs[7], b)
        return n.outputs[2]
    def smooth(self, v, e0, e1, t0=0.0, t1=1.0):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self._set(n.inputs['Value'], v)
        n.inputs['From Min'].default_value = e0; n.inputs['From Max'].default_value = e1
        n.inputs['To Min'].default_value = t0; n.inputs['To Max'].default_value = t1
        return n.outputs['Result']
    def scale(self, col, f):
        return self.vmath('SCALE', col, scale=f)

def mat(name, base=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, ior=1.5, coat=0.0, emis=None, estr=0.0, var=0.0, seams=None, seam_w=0.005):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['IOR'].default_value = ior
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.05
    if emis:
        b.inputs['Emission Color'].default_value = (*emis, 1)
        b.inputs['Emission Strength'].default_value = estr
    if var > 0:
        nt = m.node_tree; g = NT(nt)
        tc = g.node('ShaderNodeTexCoord'); geo = g.node('ShaderNodeNewGeometry')
        n1 = g.node('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 0.9; n1.inputs['Detail'].default_value = 6.0
        n1.inputs['Roughness'].default_value = 0.65
        mp = g.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (40.0, 40.0, 1.5)
        n2 = g.node('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 6.0; n2.inputs['Detail'].default_value = 3.0
        nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])
        nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], n2.inputs['Vector'])
        smudge = g.math('MULTIPLY_ADD', n2.outputs['Fac'], 0.35, n1.outputs['Fac'])
        r = g.node('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = 0.35; r.inputs['From Max'].default_value = 1.0
        r.inputs['To Min'].default_value = max(0.02, rough - var); r.inputs['To Max'].default_value = rough + var
        nt.links.new(smudge, r.inputs['Value']); rsock = r.outputs['Result']
        seam = None
        if seams:
            P = g.node('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], P.inputs[0])
            Nn = g.node('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['True Normal'], Nn.inputs[0])
            for ax, size in enumerate(seams):
                if not size: continue
                d = g.math('MULTIPLY', g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.math('MULTIPLY_ADD', P.outputs[ax], 1.0 / size, 0.5)), 0.5)), size)
                line = g.smooth(d, seam_w, seam_w * 0.35)
                line = g.math('MULTIPLY', line, g.smooth(g.math('ABSOLUTE', Nn.outputs[ax]), 0.75, 0.5))
                seam = line if seam is None else g.math('MAXIMUM', seam, line)
        ao = g.node('ShaderNodeAmbientOcclusion', samples=6); ao.inputs['Distance'].default_value = 0.4
        grime = g.smooth(ao.outputs['AO'], 0.92, 0.45)
        dark = g.math('MULTIPLY', grime, 0.27)
        if seam is not None: dark = g.math('MAXIMUM', dark, g.math('MULTIPLY', seam, 0.85))
        col = g.mix(dark, (*base, 1), (base[0] * 0.12, base[1] * 0.11, base[2] * 0.10, 1))
        tint = g.mix(g.smooth(n1.outputs['Fac'], 0.35, 0.75), (.982, .982, .982, 1), (1.021, 1.021, 1.021, 1))
        nt.links.new(g.mix(1.0, col, tint, 'MULTIPLY'), b.inputs['Base Color'])
        nt.links.new(g.math('ADD', rsock, g.math('MULTIPLY', dark, 0.35), clamp=True), b.inputs['Roughness'])
        height = g.math('MULTIPLY', n2.outputs['Fac'], 0.06)
        if seam is not None: height = g.math('SUBTRACT', height, seam)
        bump = g.node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.55; bump.inputs['Distance'].default_value = 0.004
        nt.links.new(height, bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    if name in SURFACE_FAMILIES:
        apply_finish(NT(m.node_tree), b, SURFACE_FAMILIES[name], base, rough)
    MAT[name] = m
    return m

mat('wall', (0.11, 0.12, 0.14), 0.36, 0.85, var=0.12, seams=(1.25, 2.0, 1.25))
mat('wall2', (0.16, 0.175, 0.2), 0.3, 0.7, var=0.1, seams=(0, 1.0, 0.61))
mat('rib', (0.74, 0.76, 0.79), 0.28, 0.0, 1.5, 0.4, var=0.07, seams=(2.3, 0, 1.9))
mat('stone', (0.62, 0.63, 0.65), 0.22, 0.0, 1.6, var=0.08, seams=(1.475, 0, 0))
mat('dark', (0.018, 0.02, 0.024), 0.3, 0.0, 1.5)
mat('ceil', (0.065, 0.07, 0.08), 0.5, 0.6, var=0.1, seams=(1.3, 2.0, 1.3))
mat('copper', (0.95, 0.45, 0.2), 0.2, 1.0, var=0.1)
mat('chrome', (0.86, 0.88, 0.9), 0.07, 1.0)
mat('white', (0.84, 0.85, 0.87), 0.14, 0.0, 1.5, 1.0, var=0.06)
mat('plat', (0.075, 0.08, 0.09), 0.58, 0.0, 1.5, var=0.08, seams=(0.9, 1.0, 0))
mat('sofa', (.03, .139, .152), 0.75)
mat('leaf', (.052, .202, .066), .415, coat=.1, var=.23)
mat('leaf_deep', (.018, .106, .053), .389, coat=.14, var=.22)
mat('leaf_sage', (.161, .325, .093), .43, var=.17)
mat('leaf_stem', (.096, .173, .041), .54)
mat('bark', (0.09, 0.06, 0.04), 0.8)
mat('brass', (0.9, 0.62, 0.3), 0.3, 1.0, var=0.08)
mat('banner_o', (0.72, 0.18, 0.03), 0.85)
mat('banner_n', (0.03, 0.06, 0.16), 0.85)
mat('crate_w', (0.55, 0.56, 0.58), 0.5, var=0.1)
mat('crate_o', (0.7, 0.22, 0.04), 0.55, var=0.1)
mat('lum_warm', (0, 0, 0), 0.5, emis=(1.0, 0.66, 0.4), estr=0.45)
mat('soil', (0.02, 0.015, 0.01), 0.9)
mat('glasstop', (0.01, 0.012, 0.016), 0.03, 0.0, 1.8, 1.0)
mat('lum_cool', (0, 0, 0), 0.5, emis=(0.62, 0.86, 1.0), estr=0.28)
mat('lum_screen', (0, 0, 0), 0.5, emis=(0.25, 0.7, 1.0), estr=0.3)
EM = {
    'cyan':  ((0.05, 0.75, 1.0), 6.0),
    'ice':   ((0.5, 0.86, 1.0), 2.4),
    'amber': ((1.0, 0.36, 0.05), 4.5),
    'warm':  ((1.0, 0.74, 0.5), 3.2),
    'white': ((0.85, 0.93, 1.0), 3.0),
    'chandA': ((1.0, 0.72, 0.46), 40.0),
    'chandB': ((0.37, 0.76, 1.0), 32.0),
    'sign':  ((1.0, 0.86, 0.7), 2.4),
    'step':  ((1.0, 0.7, 0.45), 3.0),
    'stair': ((0.5, 0.86, 1.0), 4.0),
    'gate':  ((0.5, 1.0, 0.72), 2.2),
    'mark':  ((1.0, 0.8, 0.6), 1.0),
}
for k, (c, s) in EM.items():
    mat('EM_' + k, (0, 0, 0), 0.5, emis=c, estr=s)

def MIXIN(n, key):
    col = n.data_type == 'RGBA'
    return n.inputs[{'Factor': 0, 'A': 6 if col else 2, 'B': 7 if col else 3}[key]]
def MIXOUT(n):
    return n.outputs[2 if n.data_type == 'RGBA' else 0]

def em_ramp(base, idx, y, lo, hi, power=1.6):
    key = f'{base}{idx}'
    if key not in EM:
        f = min(1.0, max(0.0, (y - Y0) / (Y1 - Y0)))
        EM[key] = (EM[base][0], lo + (hi - lo) * f ** power)
        mat('EM_' + key, (0, 0, 0), 0.5, emis=EM[key][0], estr=EM[key][1])
    return key

def floor_material():
    m = mat('floor', (0.03, 0.032, 0.036), 0.05, 0.0, FLOOR_IOR)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0; br.squash = 1.0
    S = FX / 4.0
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Brick Width'].default_value = S
    br.inputs['Row Height'].default_value = S
    br.inputs['Mortar Size'].default_value = 0.007
    br.inputs['Mortar Smooth'].default_value = 0.1
    br.inputs['Bias'].default_value = 0.0
    br.inputs['Color1'].default_value = (.185, .192, .198, 1)
    br.inputs['Color2'].default_value = (.228, .231, .229, 1)
    br.inputs['Mortar'].default_value = (.039, .047, .056, 1)
    nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 0.55
    no.inputs['Detail'].default_value = 5.0
    nt.links.new(tc.outputs['Object'], no.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.3; mr.inputs['From Max'].default_value = 0.75
    mr.inputs['To Min'].default_value = FLOOR_ROUGH[0]; mr.inputs['To Max'].default_value = FLOOR_ROUGH[1]
    nt.links.new(no.outputs['Fac'], mr.inputs['Value'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'FLOAT'
    nt.links.new(br.outputs['Fac'], MIXIN(mx, 'Factor'))
    nt.links.new(mr.outputs['Result'], MIXIN(mx, 'A'))
    MIXIN(mx, 'B').default_value = 0.55
    nt.links.new(MIXOUT(mx), b.inputs['Roughness'])
floor_material()

def face_in(bm):
    bm.normal_update()
    ref = Vector((0, 9, 4))
    for f in bm.faces:
        if f.normal.dot(ref - f.calc_center_median()) < 0: f.normal_flip()

def finish(name, bm, m, grp=None, em=None, fx=None, bevel=0.0, seg=2, col=None, M=None, keep_normals=False):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if not keep_normals: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if M is not None:
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    (col or (FXC if fx else COL)).objects.link(ob)
    if em:
        me.materials.append(MAT['EM_' + em]); ob['em'] = em
    else:
        me.materials.append(MAT[m])
    if grp: ob['grp'] = grp
    if fx: ob['fx'] = fx
    if bevel > 0:
        md = ob.modifiers.new('bev', 'BEVEL')
        md.width = bevel; md.segments = seg; md.limit_method = 'ANGLE'
        md.angle_limit = math.radians(35)
    if m in ('leaf', 'leaf_deep', 'leaf_sage') and grp:
        md = ob.modifiers.new('two-sided', 'SOLIDIFY'); md.thickness = 0.0015; md.offset = 0.0; md.use_even_offset = True
    return ob

def box(name, x0, x1, y0, y1, z0, z1, m=None, grp=None, **kw):
    x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                                   (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in f])
    return finish(name, bm, m, grp, **kw)

def quad(name, pts, m=None, grp=None, uv=False, **kw):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    if uv:
        l = bm.loops.layers.uv.new('UVMap')
        for lp, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            lp[l].uv = c
    bm.normal_update()
    face_in(bm)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    fx = kw.get('fx'); em = kw.get('em')
    (kw.get('col') or (FXC if fx else COL)).objects.link(ob)
    me.materials.append(MAT['EM_' + em] if em else MAT[m])
    if em: ob['em'] = em
    if grp: ob['grp'] = grp
    if fx: ob['fx'] = fx
    if fx == 'glass': ob.hide_render = True
    return ob

def prism(name, pts, axis, a0, a1, m=None, grp=None, **kw):
    def P(p, a):
        return (p[0], a, p[1]) if axis == 'Y' else (a, p[0], p[1])
    bm = bmesh.new()
    A = [bm.verts.new(P(p, a0)) for p in pts]
    B = [bm.verts.new(P(p, a1)) for p in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((A[i], A[j], B[j], B[i]))
    bm.faces.new(A); bm.faces.new(list(reversed(B)))
    return finish(name, bm, m, grp, **kw)

def band(name, outer, inner, y0, y1, m=None, grp=None, **kw):
    bm = bmesh.new()
    def V(p, y): return bm.verts.new((p[0], y, p[1]))
    O0 = [V(p, y0) for p in outer]; I0 = [V(p, y0) for p in inner]
    O1 = [V(p, y1) for p in outer]; I1 = [V(p, y1) for p in inner]
    n = len(outer)
    for i in range(n - 1):
        bm.faces.new((O0[i], O0[i + 1], I0[i + 1], I0[i]))
        bm.faces.new((O1[i], I1[i], I1[i + 1], O1[i + 1]))
        bm.faces.new((O0[i], O1[i], O1[i + 1], O0[i + 1]))
        bm.faces.new((I0[i], I0[i + 1], I1[i + 1], I1[i]))
    bm.faces.new((O0[0], I0[0], I1[0], O1[0]))
    bm.faces.new((O0[-1], O1[-1], I1[-1], I0[-1]))
    return finish(name, bm, m, grp, **kw)

def lathe(name, prof, m=None, grp=None, segs=128, a0=0.0, a1=2 * pi, closed=True, **kw):
    full = abs((a1 - a0) - 2 * pi) < 1e-6
    n = segs if full else segs + 1
    bm = bmesh.new()
    rings = []
    for i in range(n):
        a = a0 + (a1 - a0) * i / segs
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
    k = len(prof)
    for i in range(n if full else n - 1):
        j = (i + 1) % n
        for q in range(k if closed else k - 1):
            q2 = (q + 1) % k
            try:
                bm.faces.new((rings[i][q], rings[j][q], rings[j][q2], rings[i][q2]))
            except ValueError:
                pass
    if not full and closed:
        bm.faces.new(rings[0]); bm.faces.new(list(reversed(rings[-1])))
    for f in bm.faces: f.smooth = True
    return finish(name, bm, m, grp, **kw)

def T(loc, rot=(0, 0, 0)):
    from mathutils import Euler
    return Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()

def text3d(name, body, size, M, em='sign', spacing=1.12, extrude=0.012):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.extrude = extrude
    cu.space_character = spacing; cu.resolution_u = 5
    tmp = bpy.data.objects.new(name + '_c', cu); COL.objects.link(tmp); tmp.matrix_world = M
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(M)
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new(name, me); COL.objects.link(ob)
    me.materials.clear(); me.materials.append(MAT['EM_' + em]); ob['em'] = em
    return ob
def wall_M(s, x, y, z):
    return Matrix(((0, 0, -s, x), (-s, 0, 0, y), (0, 1, 0, z), (0, 0, 0, 1)))
def tube(name, cx, cz, r, y0, y1, m, grp, n=12, **kw):
    return prism(name, [(cx + r * math.cos(2 * pi * i / n), cz + r * math.sin(2 * pi * i / n)) for i in range(n)], 'Y', y0, y1, m, grp, **kw)
def blob(name, c, r, m, grp, squash=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*squash, 1)), verts=bm.verts)
    for f in bm.faces: f.smooth = True
    return finish(name, bm, m, grp)

DOORS = []
PASSAGES = []
I4 = Matrix.Identity(4)
PROUD = 0.003
def rbox(name, size, M, m, grp, bevel=0.0, **kw):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*size, 1)), verts=bm.verts)
    return finish(name, bm, m, grp, bevel=bevel, M=M, **kw)
def boxed_cushion(name, M, w, depth, height, material, grp):
    bm = bmesh.new(); rings = []; n = 48
    for radius, lift in ((.04,-.48),(.91,-.48),(.99,-.37),(1,-.24),(1,.21),(1.009,.26),(1.009,.29),(.998,.32),(.97,.38),(.8,.46),(.53,.50),(.24,.51),(.04,.51)):
        row=[]
        for k in range(n):
            a = k*2*pi/n; co, si = math.cos(a), math.sin(a)
            x = math.copysign(abs(co)**.31,co)*w*.5*radius; y = math.copysign(abs(si)**.31,si)*depth*.5*radius
            row.append(bm.verts.new((x,y,height*lift)))
        if rings:
            prev=rings[-1]
            for j in range(n): bm.faces.new((prev[j-1], prev[j], row[j], row[j-1])).smooth=True
        rings.append(row)
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1]); return finish(name,bm,material,grp,M=M)

def glow(name, loc, watts, color=(1.0, 0.58, 0.28), r=0.12):
    l = bpy.data.lights.new(name, 'POINT'); l.energy = watts; l.color = color; l.shadow_soft_size = r
    o = bpy.data.objects.new(name, l); COL.objects.link(o); o.location = loc; return o
def torus(name, R, r, M, m=None, grp=None, segs=64, **kw):
    return lathe(name, [(R + r * math.cos(a * pi / 4), r * math.sin(a * pi / 4)) for a in range(8)], m, grp, segs=segs, M=M, **kw)
def rod(name, a, b, r, m, grp, M=I4, n=8, **kw):
    a, b = Vector(a), Vector(b); L = (b - a).length
    return lathe(name, [(0, 0), (r, 0), (r, L), (0, L)], m, grp, segs=n, closed=False, M=M @ Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4(), **kw)
def turned(name, h, r, m, grp, M=I4, segs=14):
    P = [(0, 0), (0.75, 0), (0.75, 0.04), (0.5, 0.07), (0.62, 0.1), (1.0, 0.2), (0.9, 0.32), (0.5, 0.52), (0.45, 0.7), (0.7, 0.74), (0.45, 0.78), (0.6, 0.9), (0.8, 0.93), (0.8, 1.0), (0, 1.0)]
    return lathe(name, [(x * r, z * h) for x, z in P], m, grp, segs=segs, closed=False, M=M)
def moulding(name, prof, y0, y1, m, grp, M=I4, **kw):
    return prism(name, prof, 'Y', y0, y1, m, grp, M=M, **kw)

def _strip(lo, hi, th):
    bm = bmesh.new(); n = len(lo); V4 = [[bm.verts.new(p) for p in lo], [bm.verts.new(p) for p in hi], [bm.verts.new((p[0] - th, p[1], p[2])) for p in lo], [bm.verts.new((p[0] - th, p[1], p[2])) for p in hi]]
    for i in range(n - 1):
        for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)): bm.faces.new((V4[a][i], V4[a][i + 1], V4[b][i + 1], V4[b][i]))
    for i in (0, n - 1): bm.faces.new((V4[0][i], V4[1][i], V4[3][i], V4[2][i]))
    return bm


def bench(ASSETS, place={}):
    name = os.environ.get('ASSET')
    if not name: return
    ASSETS[name](place.get(name, I4))
    graph = bpy.context.evaluated_depsgraph_get()
    parts = [obj.evaluated_get(graph) for obj in scene.objects if obj.type == 'MESH']
    pts = [o.matrix_world @ Vector(corner) for o in parts for corner in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)]); c = (lo + hi) / 2; R = (hi - lo).length / 2
    mat('studio', (0.32, 0.32, 0.33), 0.6)
    box('studio_floor', c.x - 30, c.x + 30, c.y - 30, c.y + 30, lo.z - 0.02, lo.z, 'studio', 'props')
    for i, (az, el, e, col) in enumerate(((0.9, 0.9, 700, (1, 0.93, 0.85)), (-1.8, 0.5, 260, (0.8, 0.9, 1.0)), (2.9, 0.3, 200, (1, 0.8, 0.6)))):
        l = bpy.data.lights.new(f'key{i}', 'AREA'); l.energy = 0.35 * e * R * R; l.size = R * 1.5; l.color = col; o = bpy.data.objects.new(f'key{i}', l); COL.objects.link(o)
        o.location = c + Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))) * R * 3; o.rotation_euler = (c - o.location).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('Bench'); cam.angle = math.radians(35); cam.clip_end = 500; co = bpy.data.objects.new('Bench', cam); scene.collection.objects.link(co); scene.camera = co
    scene.render.engine = 'CYCLES'; scene.cycles.samples = int(os.environ.get('SPP', 96)); scene.cycles.use_denoising = True
    device = {}
    exec(open(os.path.join(HERE,'device.py')).read(), device)
    device['cycles_device'](scene)
    scene.view_settings.view_transform = 'AgX'; scene.render.resolution_x, scene.render.resolution_y = 960, 720; scene.render.image_settings.file_format = 'PNG'
    scene.render.resolution_percentage = int(os.environ.get('BENCH_SCALE', '100'))
    frame = cam.view_frame(scene=scene)
    tx, ty = (max(abs(p[axis] / p.z) for p in frame) * .94 for axis in (0, 1))
    for i, (az, el) in enumerate(((-0.9, 0.35), (2.3, 0.2))):
        outward = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
        rot = (-outward).to_track_quat('-Z', 'Y'); inv = rot.inverted()
        dist = max(R * 3.6, max(p.z + max(abs(p.x) / tx, abs(p.y) / ty) for p in (inv @ (v - c) for v in pts)))
        co.location = c + outward * dist; co.rotation_euler = rot.to_euler()
        scene.render.filepath = os.path.join(os.environ.get('ASSET_OUT', HERE), f'asset_{name}_{i}.png'); bpy.ops.render.render(write_still=True)
    print('ASSET', name, 'MESHES', len(parts))
    raise SystemExit

def light_level(k):
    for key, (c, st) in list(EM.items()): EM[key] = (c, st * k)
    for m in bpy.data.materials:
        if m.name.startswith('EM_') or m.name in ('lum_warm', 'lum_cool'):
            b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Strength'].default_value *= k
    for l in bpy.data.lights:
        if l.type != 'SUN': l.energy *= k

exec(open(os.path.join(HERE, 'station_kit.py')).read(), globals())
exec(open(os.path.join(HERE, 'habitat.py')).read(), globals())
exec(open(os.path.join(HERE, 'botany.py')).read(), globals())
_SHARED_KIT_END = True
exec(open(os.path.join(HERE, 'assets_projection.py')).read(), globals())
if os.environ.get('ASSET'):
    exec(open(os.path.join(HERE, 'assets_tech.py')).read(), globals())
    bench({**TECH, **ATRIUM_PROJECTION, 'pressure_door': lambda M: pressure_door(
        'door', M, 'center', 'ATRIUM', 'A01  /  TRANSFER', 'lobby', w=1.6, h=2.4)})

exec(open(os.path.join(HERE, 'atrium.py')).read(), globals())

_OUTSIDE = True
def view_dir(az, el):
    return Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))

EARTH_ANG = math.radians(64.0)
EARTH_DIST = 1000.0
_d0 = (PORTAL_C - CAM_POS).normalized()
_right = _d0.cross(Vector((0, 0, 1))).normalized(); _up = _right.cross(_d0)
_phi = math.radians(259)
_o = math.cos(_phi) * _right + math.sin(_phi) * _up
_theta = EARTH_ANG - math.radians(2.15)
EARTH_C = CAM_POS + (math.cos(_theta) * _d0 + math.sin(_theta) * _o) * EARTH_DIST
EARTH_R = EARTH_DIST * math.sin(EARTH_ANG)
assert math.degrees(SUN_DIR.angle((EARTH_C - CAM_POS))) > math.degrees(EARTH_ANG) + 2.5, 'sun would be behind the planet'
TEXD = os.path.join(HERE, 'textures_dl')
E_SUN = 9.35
NIGHT_GAIN = 1.18

def earth_material():
    m = bpy.data.materials.new('earth'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); g = NT(nt)
    out = g.node('ShaderNodeOutputMaterial'); em = g.node('ShaderNodeEmission')
    geo = g.node('ShaderNodeNewGeometry'); tc = g.node('ShaderNodeTexCoord')
    P = tc.outputs['Object']; N = geo.outputs['Normal']; V = geo.outputs['Incoming']
    day = g.node('ShaderNodeTexEnvironment', image=bpy.data.images.load(os.path.join(TEXD, 'day_full.jpg')))
    night = g.node('ShaderNodeTexEnvironment', image=bpy.data.images.load(os.path.join(TEXD, 'night_hi.jpg' if os.path.exists(os.path.join(TEXD, 'night_hi.jpg')) else 'night.jpg')))
    nt.links.new(P, day.inputs[0]); nt.links.new(P, night.inputs[0])
    ndl = g.vmath('DOT_PRODUCT', N, tuple(SUN_DIR)); ndv = g.math('MAXIMUM', g.vmath('DOT_PRODUCT', N, V), 0.0)
    n1 = g.node('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 18.0; n1.inputs['Detail'].default_value = 12
    n1.inputs['Roughness'].default_value = 0.62; n1.inputs['Distortion'].default_value = 1.6
    mp = g.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 1.0, 1.9); nt.links.new(P, mp.inputs[0])
    nt.links.new(mp.outputs[0], n1.inputs['Vector'])
    n2 = g.node('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 137.0; n2.inputs['Detail'].default_value = 8
    n2.inputs['Roughness'].default_value = 0.7; n2.inputs['Distortion'].default_value = 0.8
    nt.links.new(P, n2.inputs['Vector'])
    n3 = g.node('ShaderNodeTexNoise'); n3.inputs['Scale'].default_value = 3.2; n3.inputs['Detail'].default_value = 3
    n3.inputs['Distortion'].default_value = 1.65; nt.links.new(P, n3.inputs['Vector'])
    front = g.smooth(n3.outputs['Fac'], 0.38, 0.62, -0.12, 0.1)
    cl = g.smooth(g.math('ADD', g.math('ADD', n1.outputs['Fac'], g.math('MULTIPLY', n2.outputs['Fac'], 0.35)), front), 0.6, 0.84)
    cells = g.node('ShaderNodeTexVoronoi', feature='SMOOTH_F1'); cells.inputs['Scale'].default_value = 190.0; nt.links.new(P, cells.inputs['Vector'])
    puffs = g.smooth(cells.outputs['Distance'], 0.5, 0.18)
    cl = g.math('MULTIPLY', cl, g.math('MULTIPLY_ADD', puffs, 0.35, 0.65), clamp=True)
    detail = g.node('ShaderNodeTexNoise')
    detail.inputs['Scale'].default_value = 528; detail.inputs['Detail'].default_value = 4
    nt.links.new(P, detail.inputs['Vector'])
    cl = g.smooth(g.math('ADD', cl, g.math('MULTIPLY_ADD', detail.outputs['Fac'], .39, -.195)), .133, .788)
    thick = g.math('MULTIPLY_ADD', n2.outputs['Fac'], 0.5, 0.62)
    sep = g.node('ShaderNodeSeparateColor'); nt.links.new(day.outputs['Color'], sep.inputs[0])
    ocean = g.smooth(g.math('SUBTRACT', sep.outputs[2], sep.outputs[0]), 0.0, 0.06)
    albedo = g.mix(cl, day.outputs['Color'], g.scale((0.92, 0.93, 0.95), thick))
    lambert = g.math('MAXIMUM', ndl, 0.0)
    warm = g.mix(g.smooth(ndl, 0.0, 0.11), (1.0, 0.8, 0.62, 1), (1.0, 0.985, 0.96, 1))
    surf = g.mix(1.0, g.scale(albedo, g.math('MULTIPLY', lambert, E_SUN / math.pi * 1.25)), warm, 'MULTIPLY')
    refl = g.vmath('SUBTRACT', g.scale(N, g.math('MULTIPLY', ndl, 2.0)), tuple(SUN_DIR))
    rv = g.math('MAXIMUM', g.vmath('DOT_PRODUCT', refl, V), 0.0)
    glint = g.math('MULTIPLY', g.math('MULTIPLY', g.math('POWER', rv, 36.0), ocean), g.math('SUBTRACT', 1.0, cl))
    surf = g.mix(1.0, surf, g.scale(warm, g.math('MULTIPLY', glint, .712)), 'ADD')
    rim = g.math('POWER', g.math('SUBTRACT', 1.0, ndv), 5.0)
    air = g.math('MULTIPLY', g.math('MULTIPLY_ADD', rim, .893, .148), g.smooth(ndl, -0.12, 0.22))
    surf = g.mix(1.0, surf, g.scale((0.07, 0.3, 1.0), air), 'ADD')
    nmask = g.math('MULTIPLY', g.smooth(ndl, 0.02, -0.16), g.math('MULTIPLY_ADD', cl, -0.85, 1.0))
    nsep = g.node('ShaderNodeSeparateColor'); nt.links.new(night.outputs['Color'], nsep.inputs[0])
    nlum = g.math('MAXIMUM', g.math('MAXIMUM', nsep.outputs[0], nsep.outputs[1]), nsep.outputs[2])
    pin = g.math('POWER', g.smooth(nlum, .054, .926), 2.03)
    street = g.smooth(nlum, .017, .185)
    glow = g.math('ADD', pin, g.math('MULTIPLY', street, .068))
    lamp_color = g.mix(pin, (.99, .356, .071, 1), (1., .772, .446, 1))
    lights = g.scale(lamp_color, g.math('MULTIPLY', g.math('MULTIPLY', glow, nmask), NIGHT_GAIN))
    twilight = g.smooth(ndl, -.64, .042, .037, .147)
    reflected = g.mix(1., albedo, (.298, .57, 1., 1.), 'MULTIPLY')
    moonlit = g.scale(reflected, g.math('MULTIPLY', g.smooth(ndl, .05, -.05), twilight))
    scatter = g.math('MULTIPLY', g.math('POWER', g.math('SUBTRACT', 1.0, ndv), 3.0), .073)
    moonlit = g.mix(1., moonlit, g.scale((.082, .328, .93), scatter), 'ADD')
    haze = g.scale((1.0, 0.55, 0.22), g.math('MULTIPLY', g.math('MULTIPLY', g.smooth(nlum, 0.05, 0.6), cl), g.math('MULTIPLY', g.smooth(ndl, 0.02, -0.16), 0.12)))
    moonlit = g.mix(1.0, moonlit, haze, 'ADD')
    lights = g.mix(1.0, lights, moonlit, 'ADD')
    total = g.mix(1.0, surf, lights, 'ADD')
    nt.links.new(total, em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m

def air_material():
    m = bpy.data.materials.new('air'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); g = NT(nt)
    out = g.node('ShaderNodeOutputMaterial'); em = g.node('ShaderNodeEmission'); tr = g.node('ShaderNodeBsdfTransparent')
    add = g.node('ShaderNodeAddShader'); geo = g.node('ShaderNodeNewGeometry')
    N = geo.outputs['Normal']; V = geo.outputs['Incoming']
    ndl = g.vmath('DOT_PRODUCT', N, tuple(SUN_DIR)); ndv = g.math('ABSOLUTE', g.vmath('DOT_PRODUCT', N, V))
    limb = math.sqrt(1 - (1 / AIR_SCALE) ** 2)
    dens = g.math('MULTIPLY', g.smooth(ndv, 0.0, limb), g.math('POWER', g.math('SUBTRACT', 1.0, ndv), 5.0))
    dens = g.math('MULTIPLY', dens, g.smooth(ndv, limb * 2.6, limb * 1.05, 0.12, 1.0))
    low = g.smooth(ndv, limb * 0.55, limb)
    warmth = g.math('MULTIPLY', low, g.smooth(ndl, 0.3, -0.05))
    col = g.mix(warmth, (.134, .431, 1., 1), (1., .445, .113, 1))
    col = g.mix(g.smooth(ndl, -.018, -.238), col, (.083, .349, 1., 1))
    lit = g.smooth(ndl, -.31, .24, .193, 1.)
    mu = g.math('MAXIMUM', g.vmath('DOT_PRODUCT', g.scale(V, -1.0), tuple(SUN_DIR)), 0.0)
    mie = g.math('ADD', g.math('MULTIPLY_ADD', g.math('POWER', mu, 400.0), 3.5, 1.0), g.math('MULTIPLY', g.math('POWER', mu, 40.0), 0.9))
    lit = g.math('MULTIPLY', lit, mie)
    nt.links.new(col, em.inputs['Color']); nt.links.new(g.math('MULTIPLY', g.math('MULTIPLY', dens, lit), 2.2), em.inputs['Strength'])
    nt.links.new(tr.outputs[0], add.inputs[0]); nt.links.new(em.outputs[0], add.inputs[1]); nt.links.new(add.outputs[0], out.inputs['Surface'])
    return m

AIR_SCALE = 1.007
def geo_dir(lat, lon):
    la, lo = math.radians(lat), math.radians(-lon)
    return Vector((math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)))

def shell_material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); g = NT(nt)
    out = g.node('ShaderNodeOutputMaterial'); em = g.node('ShaderNodeEmission'); tr = g.node('ShaderNodeBsdfTransparent'); add = g.node('ShaderNodeAddShader')
    nt.links.new(tr.outputs[0], add.inputs[0]); nt.links.new(em.outputs[0], add.inputs[1]); nt.links.new(add.outputs[0], out.inputs['Surface'])
    return m, nt, g, em

def aurora_material(color, gain, radius=0.5, width=0.04, seed=0.0):
    m, nt, g, em = shell_material('aurora')
    geo = g.node('ShaderNodeNewGeometry'); tc = g.node('ShaderNodeTexCoord'); P = tc.outputs['Object']
    c = g.math('ARCCOSINE', g.vmath('DOT_PRODUCT', g.vmath('NORMALIZE', P), tuple(geo_dir(80.7, -72.7))))
    def noise(scale, detail, dist=0.0):
        n = g.node('ShaderNodeTexNoise', noise_dimensions='4D'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        n.inputs['Distortion'].default_value = dist; n.inputs['W'].default_value = seed; nt.links.new(P, n.inputs['Vector']); return n.outputs['Fac']
    c = g.math('ADD', c, g.math('MULTIPLY_ADD', noise(5.0, 4), 0.11, -0.055))
    band = g.math('MULTIPLY', g.smooth(c, radius + width, radius), g.smooth(c, radius - width * 2.2, radius - width * 0.2))
    filament = g.smooth(noise(321, 3, .31), .331, .681)
    rays = g.math('MULTIPLY', g.smooth(noise(114., 2, .55), .292, .667), g.math('MULTIPLY_ADD', filament, .87, .31))
    ridge = g.math('ABSOLUTE', g.math('SUBTRACT', c, radius))
    band = g.math('MULTIPLY', band, g.smooth(ridge, width * .52, 0, .276, 1.28))
    gaps = g.smooth(noise(11.0, 3), 0.34, 0.6)
    night = g.smooth(g.vmath('DOT_PRODUCT', geo.outputs['Normal'], tuple(SUN_DIR)), 0.14, -0.08)
    k = g.math('MULTIPLY', g.math('MULTIPLY', band, g.math('MULTIPLY_ADD', rays, 1.0, 0.3)), g.math('MULTIPLY', gaps, night))
    em.inputs['Color'].default_value = (*color, 1); nt.links.new(g.math('MULTIPLY', k, gain), em.inputs['Strength'])
    return m

def airglow_material(scale):
    m, nt, g, em = shell_material('airglow')
    geo = g.node('ShaderNodeNewGeometry')
    ndv = g.math('ABSOLUTE', g.vmath('DOT_PRODUCT', geo.outputs['Normal'], geo.outputs['Incoming']))
    limb = math.sqrt(1 - (1 / scale) ** 2)
    k = g.math('MULTIPLY', g.smooth(ndv, limb * 0.25, limb * 0.6), g.smooth(ndv, limb * 1.0, limb * 0.75))
    em.inputs['Color'].default_value = (0.3, 1.0, 0.42, 1); nt.links.new(g.math('MULTIPLY', k, 0.03), em.inputs['Strength'])
    return m

MOON_DIR = view_dir(math.radians(-5.2), math.radians(12.6))
def moon_material():
    m = bpy.data.materials.new('moon'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); g = NT(nt)
    out = g.node('ShaderNodeOutputMaterial'); em = g.node('ShaderNodeEmission'); geo = g.node('ShaderNodeNewGeometry'); tc = g.node('ShaderNodeTexCoord')
    n = g.node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2.2; n.inputs['Detail'].default_value = 9; n.inputs['Distortion'].default_value = 0.6
    v = g.node('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 16.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(tc.outputs['Object'], v.inputs['Vector'])
    alb = g.mix(g.smooth(n.outputs['Fac'], 0.42, 0.62), (0.07, 0.07, 0.08, 1), (0.2, 0.19, 0.18, 1))
    alb = g.scale(alb, g.smooth(v.outputs['Distance'], 0.0, 0.35, 0.72, 1.08))
    perp = (SUN_DIR - SUN_DIR.dot(MOON_DIR) * MOON_DIR).normalized()
    L = (MOON_DIR * 0.8 + perp * 0.6).normalized()
    ndl = g.math('MAXIMUM', g.vmath('DOT_PRODUCT', geo.outputs['Normal'], tuple(L)), 0.0)
    lit = g.scale(alb, g.math('MULTIPLY', g.math('POWER', ndl, 0.7), E_SUN / math.pi * 3.0))
    shine = g.mix(1.0, g.scale(alb, 0.16), (0.6, 0.76, 1.0, 1), 'MULTIPLY')
    nt.links.new(g.mix(1.0, lit, shine, 'ADD'), em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m
def earth_orientation(lat, lon, spin):
    from mathutils import Quaternion
    aim = (math.cos(math.radians(6)) * _d0 + math.sin(math.radians(6)) * _o).normalized()
    oc = CAM_POS - EARTH_C; b = oc.dot(aim); t = -b - math.sqrt(b * b - (oc.length_squared - EARTH_R ** 2))
    global EARTH_U
    u = (CAM_POS + aim * t - EARTH_C).normalized(); EARTH_U = u.copy()
    la, lo = math.radians(lat), math.radians(-lon)
    q = Vector((math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)))
    R0 = q.rotation_difference(u)
    east = R0 @ Vector((math.sin(lo), -math.cos(lo), 0.0))
    to_sun = (SUN_DIR - SUN_DIR.dot(u) * u).normalized()
    ang = math.atan2(east.cross(to_sun).dot(u), east.dot(to_sun))
    return Quaternion(u, ang + math.radians(spin)) @ R0
import sys as _sys
if 'EARTH' in os.environ:
    _e = [float(x) for x in os.environ['EARTH'].split(',')]; EARTH_FOCUS = (_e[0], _e[1]); EARTH_SPIN = _e[2]
EARTH_Q = earth_orientation(*EARTH_FOCUS, EARTH_SPIN)
SHELLS = (('earth', 1.0, earth_material), ('air', AIR_SCALE, air_material), ('airglow', 1.0148, lambda: airglow_material(1.0148)),
          ('aurora_g', 1.017, lambda: aurora_material((.088, 1., .52), 1.37, width=.026)),
          ('aurora_g2', 1.024, lambda: aurora_material((.042, .77, .633), .698, width=.021, radius=.464)),
          ('aurora_r', 1.036, lambda: aurora_material((.66, .108, .574), .274, width=.026, radius=.49)))
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=448, v_segments=224, radius=1.0)
for f in bm.faces: f.smooth = True
globe = bpy.data.meshes.new('planet'); bm.to_mesh(globe); bm.free()
for nm, sc, mfun in SHELLS:
    me = globe.copy(); me.name = nm
    ob = bpy.data.objects.new(nm, me); OUT.objects.link(ob)
    ob.location = EARTH_C; ob.scale = (EARTH_R * sc,) * 3
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = EARTH_Q
    me.materials.append(mfun())
    ob.visible_shadow = False

bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=1.0)
for f in bm.faces: f.smooth = True
me = bpy.data.meshes.new('moon'); bm.to_mesh(me); bm.free()
moon = bpy.data.objects.new('moon', me); OUT.objects.link(moon)
moon.location = CAM_POS + MOON_DIR * 3000.0; moon.scale = (3000.0 * math.tan(math.radians(1.0)),) * 3; moon.rotation_euler = (0.4, 0.2, 1.0)
me.materials.append(moon_material()); moon.visible_shadow = False

w = bpy.data.worlds.new('Space'); scene.world = w; w.use_nodes = True
nt = w.node_tree; nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
tc = nt.nodes.new('ShaderNodeTexCoord')
vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 260
nt.links.new(tc.outputs['Generated'], vor.inputs['Vector'])
st = nt.nodes.new('ShaderNodeMapRange'); st.inputs['From Min'].default_value = 0.07; st.inputs['From Max'].default_value = 0.0
st.inputs['To Min'].default_value = 0.0; st.inputs['To Max'].default_value = 1.0
nt.links.new(vor.outputs['Distance'], st.inputs['Value'])
pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 3.0; nt.links.new(st.outputs[0], pw.inputs[0])
sepc = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(vor.outputs['Color'], sepc.inputs[0])
rb = nt.nodes.new('ShaderNodeMath'); rb.operation = 'POWER'; rb.inputs[1].default_value = 7.0; nt.links.new(sepc.outputs[1], rb.inputs[0])
pw2 = nt.nodes.new('ShaderNodeMath'); pw2.operation = 'MULTIPLY'; nt.links.new(pw.outputs[0], pw2.inputs[0]); nt.links.new(rb.outputs[0], pw2.inputs[1])
sc = nt.nodes.new('ShaderNodeMix'); sc.data_type = 'RGBA'; sc.blend_type = 'MULTIPLY'; MIXIN(sc, 'Factor').default_value = 1.0
tint = nt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'
MIXIN(tint, 'A').default_value = (1.0, 0.75, 0.55, 1); MIXIN(tint, 'B').default_value = (0.6, 0.8, 1.0, 1)
nt.links.new(vor.outputs['Color'], MIXIN(tint, 'Factor'))
bright = nt.nodes.new('ShaderNodeVectorMath'); bright.operation = 'SCALE'; bright.inputs['Scale'].default_value = 3.0
nt.links.new(MIXOUT(tint), bright.inputs[0])
nt.links.new(bright.outputs[0], MIXIN(sc, 'A')); nt.links.new(pw2.outputs[0], MIXIN(sc, 'B'))
neb = nt.nodes.new('ShaderNodeTexNoise'); neb.inputs['Scale'].default_value = 2.4; neb.inputs['Detail'].default_value = 7; neb.inputs['Roughness'].default_value = 0.62
nt.links.new(tc.outputs['Generated'], neb.inputs['Vector'])
nr = nt.nodes.new('ShaderNodeValToRGB')
nr.color_ramp.elements[0].position = 0.42; nr.color_ramp.elements[0].color = (0, 0, 0, 1)
nr.color_ramp.elements[1].position = 0.85; nr.color_ramp.elements[1].color = (0.012, 0.028, 0.075, 1)
e = nr.color_ramp.elements.new(0.62); e.color = (0.008, 0.004, 0.018, 1)
nt.links.new(neb.outputs['Fac'], nr.inputs[0])
addn = nt.nodes.new('ShaderNodeMix'); addn.data_type = 'RGBA'; addn.blend_type = 'ADD'; MIXIN(addn, 'Factor').default_value = 1.0
nt.links.new(MIXOUT(sc), MIXIN(addn, 'A')); nt.links.new(nr.outputs['Color'], MIXIN(addn, 'B'))
nt.links.new(MIXOUT(addn), bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.0
nt.links.new(bg.outputs[0], out.inputs['Surface'])

_LIGHTS_CAMERA = True
sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = 12.8; sun.color = (1.0, 0.77, 0.54); sun.angle = math.radians(0.54)
so = bpy.data.objects.new('Sun', sun); COL.objects.link(so)
so.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()

hl = bpy.data.lights.new('HoloGlow', 'POINT'); hl.energy = 26; hl.color = (0.16, 0.72, 1.0); hl.shadow_soft_size = 0.7
ho = bpy.data.objects.new('HoloGlow', hl); COL.objects.link(ho); ho.visible_glossy = False; ho.location = DAIS + Vector((0, 0, HOLO_Z))

cam = bpy.data.cameras.new('Hero'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(46); cam.clip_start = 0.1; cam.clip_end = 5000
co = bpy.data.objects.new('Hero', cam); scene.collection.objects.link(co)
co.location = CAM_POS
co.rotation_euler = (CAM_TGT - CAM_POS).to_track_quat('-Z', 'Y').to_euler()
scene.camera = co

e = bpy.data.objects.new('FX_holo', None); FXC.objects.link(e); e.location = DAIS + Vector((0, 0, HOLO_Z)); e['fx'] = 'holo'

scene.render.engine = 'CYCLES'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.0
light_level(1.16)
scene['lobby'] = dict(shafts=dict(density=0.54, dust=0.31, reach=6), cam=list(CAM_POS), tgt=list(CAM_TGT), fov=46.0, dais=list(DAIS), portal=list(PORTAL_C), portal_r=PORTAL_R,
                      sun=list(SUN_DIR), floor=dict(ior=FLOOR_IOR, rough=list(FLOOR_ROUGH), tile=FX / 4.0, noise=0.55), holo=list(DAIS + Vector((0, 0, HOLO_Z))), floor_half=FX, y0=Y0, y1=Y1,
                      doors=DOORS, room='lobby',
                      screens=[],
                      earth=dict(c=list(EARTH_C), r=EARTH_R, u=list(EARTH_U)),
                      spin=dict(axis=[0.0, 1.0, 0.0], period=120.0, sun_e=[sun.energy * c for c in sun.color]), backdrop_fov=100.0,
                      em={k: dict(color=list(c), strength=s) for k, (c, s) in EM.items()})

save_room('lobby')
print('OBJECTS', len(bpy.data.objects), 'TRIS', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
