# Animated service equipment and the physical envelopes of the three work areas
from pathlib import Path
from importlib import import_module
import hashlib
import json
import os
import shutil
import subprocess
import sys
import numpy as np
import arcadia_tools
from arcadia_tools.render import Job, run
from arcadia_tools.rig import Skin

home = Path(__file__).resolve().parents[2]
scenes = json.loads((home/'blender/production.json').read_text())['scenes']
fleet = {room: info['robots'] for room,info in scenes.items() if info.get('robots')}
out = home / 'public/machines'
levels = dict(near=['-si','0.88','-se','0.00046','-af','15','-vp','16','-vn','10','-vc','10','-at','16','-ar','14'],
              far=['-si','0.42','-se','0.0025','-af','10','-vp','15','-vn','8','-vc','8','-at','15','-ar','12'])

def model(name,folder):
    item = import_module(name)
    times = np.linspace(0,item.period,item.period*15+1)
    frames = [item.motion(t) for t in times]
    skin = Skin(frames[0])
    item.geometry(skin)
    print(name,skin.export(folder/(name+'.glb'),frames,times,label=name))
    return skin

def publish(work, panels, rebuild=True):
    names = [name for units in fleet.values() for name in units]
    tool = os.environ.get('GLTFPACK') or shutil.which('gltfpack') or Path.home() / '.local/opt/gltfpack/gltfpack'
    if rebuild:
        (work/'models').mkdir(parents=True, exist_ok=True)
        for name in names:
            model(name,work/'models')
        script = Path(arcadia_tools.__file__).with_name('occlusion.py')
        args = ('lit', *(f'models/{n}.glb' for n in names))
        outputs = tuple(f'lit/{n}.glb' for n in names)
        run(Job('finish',str(script),args=args,outputs=outputs),work,work/'logs',threads=3,blender=os.environ.get('BLENDER','blender'))
    out.mkdir(parents=True,exist_ok=True)
    panels.mkdir(parents=True,exist_ok=True)
    manifest = {}
    for room, units in fleet.items():
        manifest[room] = []
        for name in units:
            data=import_module(name)
            shutil.copyfile(work/f'models/{name}.glb',panels/f'{room}-robot-{name}.glb')
            item = dict(name=name,foot=data.foot,extent=data.extent)
            if 'datum' in data.motion(0):
                item['datum']=data.motion(0)['datum'][:3,3].tolist()
            for level, settings in levels.items():
                path = out / f'{name}-{level}.glb'
                subprocess.run([tool,'-i',work/f'lit/{name}.glb','-o',path,'-cc','-kn','-km','-kv','-ke','-vtf',*settings],check=True)
                item[level] = f'machines/{path.name}?v=' + hashlib.sha256(path.read_bytes()).hexdigest()[:12]
                print(path.name,path.stat().st_size)
            manifest[room].append(item)
    (home/'src/engine/room/machines.json').write_text(json.dumps(manifest,indent=2)+'\n')

if __name__=='__main__':
    publish(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),'--pack' not in sys.argv)
