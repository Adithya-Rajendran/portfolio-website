# Cycles orbital views and the lightweight glTF assembly of Arcadia.
import ast
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from model import ORBIT, SLOTS, STRUCT, geometry, orbit
from assembly import radial
from visual import Model, V, X, Y, Z

KIT = HERE.parent / 'blender'
TEXD = str(KIT / 'textures_dl')


def definitions(source, names, scope):
    file = KIT / source
    lib = ast.parse(file.read_text(encoding='utf-8'))
    lib.body = [node for node in lib.body if isinstance(node, (ast.ClassDef, ast.FunctionDef)) and node.name in names]
    if {node.name for node in lib.body} != set(names):
        raise ValueError(file)
    exec(compile(lib, str(file), 'exec'), scope)


def surface(center, radius, q, name, material):
    mesh = bpy.data.meshes.get('Geoid')
    if mesh is None:
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=512, v_segments=256, radius=1)
        for face in bm.faces:
            face.smooth = True
        mesh = bpy.data.meshes.new('Geoid')
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = center
    obj.scale = (radius,)*3
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = q
    obj.visible_shadow = False
    obj.visible_diffuse = False
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = material


def cities(scope):
    material = scope['earth_material']()
    nodes = material.node_tree.nodes
    g = scope['NT'](material.node_tree)
    combined = nodes.get('Emission').inputs[0].links[0].from_node
    after_dark = combined.inputs[7].links[0].from_node
    mask = after_dark.inputs[6]
    city = mask.links[0].from_socket
    tc = g.node('ShaderNodeTexCoord')
    point = tc.outputs['Object']
    def noise(scale, detail=2, roughness=.6):
        field = g.node('ShaderNodeTexNoise')
        for name, value in [('Scale', scale), ('Detail', detail), ('Roughness', roughness), ('Vector', point)]:
            g._set(field.inputs[name], value)
        return field.outputs['Fac']
    blocks = g.node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    g._set(blocks.inputs['Scale'], 527)
    g._set(blocks.inputs['Vector'], point)
    streets = g.smooth(blocks.outputs['Distance'], .076, .007)
    broad = g.smooth(noise(362, 6), .35, .63, .08, .83)
    lamps = g.smooth(noise(3800), .48, .66, .09, 1.3)
    mask_lights = g.math('MULTIPLY_ADD', broad, lamps, g.math('MULTIPLY', .37, streets))
    g._set(mask, g.scale(city, g.math('ADD', mask_lights, .057)))
    return material


def veils(scope):
    def soften(mat, scale, fade, intensity, night=False):
        graph = mat.node_tree
        shader = graph.nodes.get('Emission')
        socket = shader.inputs['Strength']
        g = scope['NT'](graph)
        geo = g.node('ShaderNodeNewGeometry')
        cosine = g.vmath('DOT_PRODUCT', geo.outputs['Normal'], geo.outputs['Incoming'])
        light = g.vmath('DOT_PRODUCT', geo.outputs['Normal'], tuple(scope['SUN_DIR']))
        back = g.math('SUBTRACT', 1, geo.outputs['Backfacing'])
        vis = g.smooth(cosine, 0, math.sqrt(1 - (1/scale)**2)*fade)
        weight = g.math('MULTIPLY', back, g.math('MULTIPLY', intensity, vis))
        if night:
            weight = g.math('MULTIPLY', weight, g.smooth(light, .05, -.08))
        g._set(socket, g.math('MULTIPLY', weight, socket.links[0].from_socket))
        return mat
    for layer in [
        ('Atmosphere', 1.005, soften(scope['air_material'](), 1.005, 1.1, 1.32)),
        ('Airglow', 1.0148, soften(scope['airglow_material'](1.0148), 1.0148, .5, .72, True))
    ]:
        yield layer
    for k, (scale, color, gain) in enumerate([
        (1.015, (.12, .77, .36), .6), (1.017, (.14, .86, .66), .66),
        (1.020, (.12, .63, .58), .35), (1.024, (.07, .37, .56), .23),
        (1.029, (.76, .12, .27), .15), (1.033, (.9, .14, .3), .09)
    ]):
        mat = scope['aurora_material'](color, gain, width=.036)
        yield f'Aurora {k}', scale, soften(mat, scale, .42, 1)


def planet(cam, sun, forward, down, sky_angle, focus):
    distance = 160000.0
    radius = distance * ORBIT['earthRadiusKm'] / orbit()['semimajorKm']
    def eye(a):
        return math.cos(math.radians(a))*forward + math.sin(math.radians(a))*down
    center = cam.location + eye(sky_angle)*distance
    aim = sky_angle - orbit()['earthHalfAngleDeg']
    scope = dict(globals(), E_SUN=4.1, NIGHT_GAIN=2.25, SUN_DIR=sun, AIR_SCALE=1.005,
                 EARTH_C=center, EARTH_R=radius, CAM_POS=cam.location,
                 _d0=eye(aim), _o=eye(aim+90))
    definitions('build_scene.py', ['NT', 'earth_material', 'earth_orientation', 'air_material',
                                    'geo_dir', 'shell_material', 'aurora_material', 'airglow_material'], scope)
    q = scope['earth_orientation'](*focus)
    for name, scale, mat in [('Earth', 1, cities(scope)), *veils(scope)]:
        surface(center, radius*scale, q, name, mat)


def space(scene, sun):
    world = bpy.data.worlds.new('Sky')
    scene.world = world
    world.use_nodes = True
    props = {'bpy': bpy}
    definitions('build_scene.py', ['NT'], props)
    tree = world.node_tree
    tree.nodes.clear()
    g = props['NT'](tree)
    tc = g.node('ShaderNodeTexCoord')
    p = tc.outputs['Generated']
    def stars(scale, radius):
        vor = g.node('ShaderNodeTexVoronoi')
        g._set(vor.inputs['Scale'], scale)
        g._set(vor.inputs['Vector'], p)
        val = g.node('ShaderNodeSeparateColor')
        g._set(val.inputs[0], vor.outputs['Color'])
        fade = g.smooth(vor.outputs['Distance'], radius, 0)
        return g.math('MULTIPLY', fade, g.math('POWER', val.outputs[1], 6))
    faint, bright = stars(413, .052), stars(121, .07)
    fog = g.node('ShaderNodeTexNoise')
    g._set(fog.inputs['Vector'], p)
    g._set(fog.inputs['Scale'], 3.1)
    g._set(fog.inputs['Detail'], 6)
    field = g.mix(g.smooth(fog.outputs['Fac'], .36, .75), (.002, .0045, .012, 1), (.005, .029, .07, 1))
    lights = g.math('MULTIPLY_ADD', bright, 8.3, g.math('MULTIPLY', faint, 2.5))
    tint = g.mix(1, field, g.scale((.79, .88, 1), lights), 'ADD')
    geo = g.node('ShaderNodeNewGeometry')
    cosine = g.math('MAXIMUM', g.vmath('DOT_PRODUCT', geo.outputs['Incoming'], tuple(-sun)), 0)
    for color, gain, power in [((1, .29, .12), .09, 89), ((1, .46, .17), .61, 688), ((1, .69, .38), 3.9, 5200)]:
        halo = g.scale(color, g.math('MULTIPLY', gain, g.math('POWER', cosine, power)))
        tint = g.mix(1, tint, halo, 'ADD')
    disc = g.smooth(cosine, math.cos(math.radians(.27)), math.cos(math.radians(.264)))
    disc = g.math('MULTIPLY', disc, g.node('ShaderNodeLightPath').outputs['Is Camera Ray'])
    tint = g.mix(1, tint, g.scale((1, .66, .35), g.math('MULTIPLY', 3600, disc)), 'ADD')
    bg = g.node('ShaderNodeBackground')
    g._set(bg.inputs['Color'], tint)
    g._set(g.node('ShaderNodeOutputWorld').inputs['Surface'], bg.outputs[0])


def light(scene, name, direction, watts, tint, diameter):
    lamp = bpy.data.lights.new(name, 'SUN')
    lamp.angle = math.radians(diameter)
    lamp.energy, lamp.color = watts, tint
    obj = bpy.data.objects.new(name, lamp)
    obj.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(obj)


VIEWS = {
    'ascent': ((.99, -.8, .35), (0, 0, 0), 1285, 44, -13, 68.65, -15, (53, -6, 97)),
    'pole': ((1, -.75, -.28), (0, 0, 0), 1190, 41, 22, 68.65, -15, (53, -6, 97)),
    'glow': ((1, -.94, -.34), (0, 0, 0), 1250, 43, 27, 68.65, -15, (53, -6, 97)),
    'zenith': ((1, -.71, .27), (0, 0, 0), 1240, 42, -14, 68.65, -15, (53, -6, 97)),
    'daybreak': ((1, -.84, .36), (0, 0, 0), 1240, 42, -18, 68.65, -15, (53, -6, 97)),
    'blue': ((1, -.84, .36), (0, 0, 0), 1240, 42, -18, 68.65, -15, (50, -155, 35)),
    'polar': ((1, -.79, .33), (0, 0, 0), 1260, 42, -16, 68.65, -15, (55, -110, 85)),
    'anthem': ((.99, -.84, .39), (0, 0, 0), 1285, 44, -17, 69, -12, (38, -122, 30)),
    'meridian': ((1, -.77, -.15), (0, 0, 0), 1190, 41, 18, 68.65, -15, (53, -6, 97)),
    'halo': ((1, -.64, .42), (0, 0, 0), 1370, 45, -8, 68, -16, (49, 9, 125)),
    'aurora': ((1, -.87, .29), (0, 0, 0), 1290, 43, -17, 67, -17, (50, 0, -46)),
    'sight': ((.84, -.58, .47), (42, 0, 218), 135, 33, 26, 65, -27, (41, -117, 10)),
    'sunrise': ((.94, -.76, .4), (0, 0, 0), 1410, 46, -16, 69, -14, (36, -120, -16)),
    'horizon': ((.96, -.93, .41), (0, 0, 0), 1250, 43, -8, 68.46, 12, (46, 8, -18)),
    'eclipse': ((.93, -.78, -.42), (0, 0, 0), 1250, 41, -29, 72, 25, (66, -92, -23)),
    'lunar': ((.92, -.73, .53), (0, 0, 0), 1340, 45, 28, 70, -25, (57, -8, 10)),
    'watch': ((1, -.62, .42), (0, 0, 0), 1330, 43, -12, 68, -8, (39, -119, 15)),
    'orbit': ((1.0, -.91, .39), (0, 0, 0), 1520, 51, -13, 67.6, 10, (50, 14, 48)),
    'arrival': ((.79, -.51, .51), (0, 0, 0), 1230, 45, 16, 66.5, -18, (33, -120, -61)),
    'dawn': ((1, -.82, -.22), (0, 0, 0), 1250, 42, -25, 65.0, 36, (68, -93, -24)),
    'axis': ((1, -.22, .14), (0, 0, 0), 1010, 37, -16, 69, 15, (58, -5, 70)),
    'transit': ((.59, -.81, .54), (42, 0, 144), 655, 38, 24, 65.8, -12, (45, 124, 45)),
    'approach': ((.73, -.37, .6), (42, 0, 221), 165, 33, 30, 65, -28, (47, -116, 12)),
    'assembly': ((1, -.78, .58), (0, 0, 0), 1350, 45, -18, 0, 0, (0, 0, 0))
}

SUNRISE = {
    'ascent': (-10.9, 1.22), 'pole': (-10.8, 1.25), 'glow': (-10.8, 1.25),
    'zenith': (-12.95, 1.87), 'daybreak': (11.3, 1.55), 'blue': (11.52, 1.13), 'polar': (12.01, 1.55),
    'anthem': (11.75, 1.41), 'meridian': (-10.8, .8), 'halo': (11.3, 1.78), 'aurora': (-9.95, 1.68),
    'sunrise': (-14.2, 1.82), 'horizon': (12.8, .96), 'eclipse': (-8.6, 2.03),
    'lunar': (8.4, 1.35), 'watch': (-26, 2.2)
}


def engine(scene, samples):
    scene.render.engine = 'CYCLES'
    device = os.environ.get('LOBBY_DEVICE', 'OPTIX')
    if device == 'CPU':
        scene.cycles.device = 'CPU'
    else:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = device
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == device
        selected = [d.name for d in prefs.devices if d.use]
        if not selected:
            raise RuntimeError('No device for ' + device)
        print('Render device', device, selected, flush=True)
        scene.cycles.device = 'GPU'
    scene.cycles.samples = samples


def occlusion(scene, samples, collect=None):
    engine(scene, samples)
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    meshes = [obj for obj in scene.objects if obj.type == 'MESH']
    mat = bpy.data.materials.new('Hemisphere')
    mat.use_nodes = True
    for obj in meshes:
        obj.select_set(True)
        m = obj.data
        m.materials.append(mat)
        colors = m.color_attributes
        colors.new(name='Exposure', type='FLOAT_COLOR', domain='CORNER')
        colors.active_color_index = colors.find('Exposure')
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS', use_clear=True)
    for obj in meshes:
        m = obj.data
        layer = m.color_attributes
        color = np.empty((len(m.loops), 4), dtype=np.float32)
        ao = np.empty_like(color)
        layer['Color'].data.foreach_get('color', color.ravel())
        layer['Exposure'].data.foreach_get('color', ao.ravel())
        print('AO', obj.name, len(color), np.round(np.percentile(ao[:, 0], [0, 10, 50, 90, 100]), 2), flush=True)
        if ao[:, 0].max() < .25:
            raise ValueError('Empty vertex bake for ' + obj.name)
        if collect is not None:
            collect(obj.name, ao[:, 0])
        emit = ((color[:, 0] > .98) | (color[:, 2] > .98)) & (color[:, 1] > .035)
        shade = .15 + .85 * np.round(8 * ao[:, 0].clip(0, 1)) / 8
        color[~emit, :3] *= shade[~emit, None]
        layer['Color'].data.foreach_set('color', color.ravel())
        layer.remove(layer['Exposure'])
        layer.active_color_index = layer.find('Color')
        m.materials.clear()


def setup(view):
    name = view.removeprefix('clean-')
    offset = name == 'portal'
    if offset or name == 'plate':
        name = 'daybreak'
    eye, target, distance, lens, roll, sky, tilt, focus = VIEWS[name]
    location = V(target) + V(eye).normalized()*distance
    forward = -V(eye).normalized()
    q = Quaternion(forward, math.radians(roll)) @ forward.to_track_quat('-Z', 'Y')
    right, up = q @ X, q @ Y
    down = Quaternion(forward, math.radians(tilt)) @ -up
    sun = (-.73*right + .62*up - .29*forward).normalized()
    if name == 'dawn':
        sun = (-.54*right + .28*up + .79*forward).normalized()
    if name in SUNRISE:
        east = Quaternion(forward, math.radians(tilt)) @ right
        def angle(a):
            return math.cos(math.radians(a))*forward + math.sin(math.radians(a))*down
        longitude, rise = SUNRISE[name]
        longitude = math.radians(longitude)
        north = math.cos(longitude)*angle(sky-90) + math.sin(longitude)*east
        phi = math.radians(orbit()['earthHalfAngleDeg'] + rise)
        sun = (angle(sky)*math.cos(phi) + north*math.sin(phi)).normalized()
    return location, q, lens, -.18 if offset else 0, down, sun, sky, focus


def shoot(scene, out, view, samples, width, aspect):
    background = view == 'plate' or view.startswith('clean-')
    for obj in scene.objects:
        obj.hide_render = background
    location, q, lens, shift, down, sun, sky, focus = setup(view)
    cam_data = bpy.data.cameras.new('Approach camera')
    cam = bpy.data.objects.new(view, cam_data)
    scene.collection.objects.link(cam)
    cam_data.clip_start, cam_data.clip_end = .2, 450000
    cam_data.lens = lens
    cam_data.sensor_fit = 'HORIZONTAL'
    cam_data.shift_x = shift
    cam.location = location
    cam.rotation_euler = q.to_euler()
    scene.camera = cam
    right, up, forward = q @ X, q @ Y, q @ -Z
    space(scene, sun)
    if sky:
        planet(cam, sun, forward, down, sky, focus)
    else:
        scene.render.film_transparent = True
        scene.render.image_settings.color_mode = 'RGBA'
    light(scene, 'Solar illumination', sun, 13.6, (1, .81, .57), .54)
    light(scene, 'Earthshine', down, 1.38, (.32, .68, 1), 75)
    light(scene, 'Reflected light', (right+.2*up).normalized(), 1.6, (.43, .63, 1), 58)
    light(scene, 'Bounce', (-right*1.2-forward+up*.6).normalized(), .78, (.74, .86, 1), 64)
    engine(scene, samples)
    scene.cycles.adaptive_threshold = .0024
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 8
    scene.cycles.transparent_max_bounces = 24
    scene.cycles.sample_clamp_indirect = 10
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = -.34
    scene.render.resolution_x = width
    scene.render.resolution_y = round(width / aspect)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = str(out)
    if sky:
        functions = {'bpy': bpy}
        definitions('arrival.py', ['glare'], functions)
        functions['glare'](scene)
        glow = next(node for node in scene.compositing_node_group.nodes if node.type == 'GLARE')
        glow.inputs['Strength'].default_value = .21
        glow.inputs['Size'].default_value = .47
    bpy.ops.render.render(write_still=True)


class Exterior(Model):
    def stencil(self, code, center, n, u, v, light):
        if self.simple:
            self.tag = code + ('_fore' if n.x > 0 else '_aft')
        super().stencil(code, center, n, u, v, light)
        self.tag = code

    def pressure_modules(self):
        super().pressure_modules()
        if self.simple and not self.detail:
            return
        for slot in SLOTS.values():
            self.tag = slot['id']
            center = X*slot['x'] + V(radial(slot['angle']))*geometry()['moduleAxisRadius']
            light = 'ice' if slot['sign'] == 1 else 'sunlit'
            for side in (-1, 1):
                end = center + X*side*STRUCT['barrel']/2
                self.band(end + X*side*6.49, X, 3.49, .18, light, 36, 3.19)
                self.plate(end, side, light)


def instances(scene):
    source = {}
    for data in SLOTS.values():
        name = data['id']
        obj = scene.objects[name]
        obj.name = name + '_vessel'
        parent = bpy.data.objects.new(name, None)
        scene.collection.objects.link(parent)
        obj.parent = parent
        if name[0] not in source:
            source[name[0]] = obj, data['angle']
        peer, angle = source[name[0]]
        obj.data = peer.data
        obj.rotation_euler.x = math.radians(data['angle'] - angle)
        for suffix in ('_fore', '_aft'):
            scene.objects[name + suffix].parent = parent
    for tag in ('PV', 'HX'):
        for num in (1, 2):
            original = scene.objects[tag + '0' + str(num)]
            obj = scene.objects[tag + '0' + str(num+2)]
            obj.data = original.data
            obj.location.x = 40
    bpy.context.view_layer.update()


def build(path, view='orbit', samples='32', width='1440', aspect='1.77777778'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out = Path(path).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    simple = view in ('glb', 'inspector')
    if view != 'plate' and not view.startswith('clean-'):
        Exterior(simple=simple, detail=view == 'inspector').build()
    if simple:
        if int(samples) > 0:
            occlusion(bpy.context.scene, int(samples))
        if view == 'inspector':
            instances(bpy.context.scene)
        bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_yup=True, export_materials='NONE',
                                  export_vertex_color='ACTIVE', export_all_vertex_colors=True)
    else:
        scene = bpy.context.scene
        existing = set(scene.objects)
        for angle in view.split(','):
            target = out.with_name(angle + '.png') if ',' in view else out
            shoot(scene, target, angle, int(samples), int(width), float(aspect))
            for obj in set(scene.objects) - existing:
                bpy.data.objects.remove(obj, do_unlink=True)
            scene.render.film_transparent = False


if __name__ == '__main__':
    build(*sys.argv[sys.argv.index('--')+1:])
