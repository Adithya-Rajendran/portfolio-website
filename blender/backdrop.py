# Render of the view through the portal (planet, rings, stars) to a backdrop image for three.js
import bpy, sys, os, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
size = int(a[0]) if a else 4096
scope = 'eyepiece' in a
HERE = os.path.dirname(os.path.abspath(__file__))
s = bpy.context.scene; L = s['lobby'].to_dict()
for c in ('Lobby', 'FX'): bpy.data.collections[c].hide_render = True
exec(open(os.path.join(HERE, 'device.py')).read(), globals())
cycles_device(s); s.cycles.samples = 48 if scope else 32; s.cycles.use_denoising = False
cam = s.camera; cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(L.get('backdrop_fov', 80))
cam.location = L['cam']
aim = Vector(L['spin']['axis']) if 'spin' in L else Vector(L['portal']) - Vector(L['cam'])
def highlight_rim():
    for name in ('aurora_g', 'aurora_g2', 'aurora_r'):
        nt = bpy.data.objects[name].active_material.node_tree
        source = next(n for n in nt.nodes if n.type == 'EMISSION').inputs['Strength']
        energy = source.links[0].from_socket
        edge = nt.nodes.new('ShaderNodeLayerWeight')
        edge.inputs['Blend'].default_value = .5
        fade = nt.nodes.new('ShaderNodeMapRange')
        fade.interpolation_type = 'SMOOTHSTEP'
        nt.links.new(edge.outputs['Facing'], fade.inputs['Value'])
        fade.inputs['From Min'].default_value = 1.
        fade.inputs['From Max'].default_value = .937
        strength = nt.nodes.new('ShaderNodeMath'); strength.operation = 'MULTIPLY'
        nt.links.new(energy, strength.inputs[0]); nt.links.new(fade.outputs['Result'], strength.inputs[1])
        nt.links.new(strength.outputs[0], source)

if scope:
    highlight_rim()
    cam.data.angle_y = math.radians(41.5)
    aim = Vector((-.029, 1., -.012))
cam.rotation_euler = aim.to_track_quat('-Z', 'Y').to_euler()
s.render.resolution_x = s.render.resolution_y = size; s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '32'
import tempfile
tmp = os.path.join(tempfile.gettempdir(), 'arcadia_' + ('eyepiece' if scope else 'backdrop') + '.exr'); s.render.filepath = tmp
bpy.ops.render.render(write_still=True)
import numpy as np
R = 8.
img = bpy.data.images.load(tmp); w, h = img.size
px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px); px = np.nan_to_num(px.reshape(-1, 4))
buf = np.ones((w * h, 4), np.float32)
linear = np.clip(px[:, :3], 0, R)
buf[:, :3] = np.log2(linear * 256 + 1) / 11 if scope else np.sqrt(linear / R)
out = bpy.data.images.new('enc', w, h, alpha=False, float_buffer=False); out.colorspace_settings.name = 'Non-Color'
out.pixels.foreach_set(buf.ravel())
ROOM = L.get('room', 'lobby')
OUTT = os.path.join(HERE, '..', 'assets-src', ROOM, 'tex'); os.makedirs(OUTT, exist_ok=True)
out.filepath_raw = os.path.join(OUTT, 'eyepiece.webp' if scope else 'backdrop.webp'); out.file_format = 'WEBP'; out.save(quality=98 if scope else 96)
print('BACKDROP saved')
