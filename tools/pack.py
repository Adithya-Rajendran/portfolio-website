#!/usr/bin/env python3
# Packer that turns a bake in assets-src/ into the files the site serves in public/assets/
import json, os, re, shutil, struct, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geomcheck

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OPT = os.path.expanduser(os.environ.get('PACK_TOOLS') or '~/.local/opt')
KTX, DWEBP, GLTFPACK = f'{OPT}/ktx/bin/ktx', f'{OPT}/webp/bin/dwebp', f'{OPT}/gltfpack/gltfpack'
ENV = dict(os.environ, LD_LIBRARY_PATH=f'{OPT}/ktx/lib')
UASTC = ['--encode', 'uastc', '--uastc-quality', '2', '--zstd', '18']
ETC1S = ['--encode', 'basis-lz', '--qlevel', '255', '--clevel', '3']

DROP, MIN_TAIL = 2, 64 * 1024

def small_bytes(path, drop=DROP):
    with open(path, 'rb') as f: head = f.read(80 + 24 * drop)
    if len(head) < 80 + 24 * drop or head[:12] != b'\xabKTX 20\xbb\r\n\x1a\n': return None
    if struct.unpack_from('<I', head, 40)[0] <= drop: return None
    return min(struct.unpack_from('<Q', head, 80 + 24 * i)[0] for i in range(drop))

def split(path, cut):
    with open(path, 'rb') as f: data = f.read()
    base = path[:-len('.ktx2')]
    with open(base + '.head.ktx2', 'wb') as f: f.write(data[:cut])
    with open(base + '.tail.ktx2', 'wb') as f: f.write(data[cut:])
    os.remove(path)

def write_head(glb, out):
    with open(glb, 'rb') as f:
        head = f.read(20)
        if len(head) < 20 or head[:4] != b'glTF' or head[16:20] != b'JSON': sys.exit(f'{glb}: not a binary glTF file')
        length = struct.unpack_from('<I', head, 12)[0]; data = f.read(length)
    if len(data) != length: sys.exit(f'{glb}: the file ends before its JSON chunk')
    with open(out, 'wb') as f: f.write(data)

def run(*cmd):
    r = subprocess.run(cmd, env=ENV, capture_output=True, text=True)
    if r.returncode: sys.exit('FAILED %s\n%s' % (' '.join(cmd), r.stdout + r.stderr))

def pack(room):
    src, dst = f'{ROOT}/assets-src/{room}', f'{ROOT}/public/assets/{room}'
    if room == 'lobby':
        for name in ('landmask.png', 'citylights.png'):
            if not os.path.isfile(f'{src}/tex/{name}'):
                sys.exit(f'Missing Atrium hologram input: {src}/tex/{name}. Include the tracked PNGs before packing.')
    with open(f'{src}/scene.json') as f: info = json.load(f)
    if info.get('room') != room or not os.path.isfile(f'{src}/room.glb'): sys.exit(f'Incomplete {room} geometry or manifest')
    bad = geomcheck.faults(geomcheck.check(f'{src}/room.glb'))
    if bad: sys.exit(f'{room}: {bad} overlapping or duplicate faces; see python3 tools/geomcheck.py {room}')
    needed = set(info['groups'])
    if info.get('portal'): needed.add('backdrop')
    for group in info.get('chand',{}).get('layered',[]):
        needed.update(f'{group}_c{i}' for i in range(len(info['chand']['phases'])))
    for group in info.get('spin',{}).get('layered',[]):
        needed.add(group+'_a'); needed.update(f'{group}_s{i}' for i in range(info['spin']['phases']))
    rgba = set()
    if 'finish' in info:
        if not os.path.isfile(f'{src}/probe.json'): sys.exit(f'{room}: render blender/reflection_probe.py for this bake')
        with open(f'{src}/probe.json') as f: probe = json.load(f)
        if probe.get('alpha') != 'interior' or not probe.get('probes'): sys.exit(f'{room}: probe.json predates the live-reflection format')
        missing = set(info['groups']) - set(info['finish']['groups']) - {g for g in info['groups'] if g.startswith('floor')}
        if missing: sys.exit(f'{room}: no finish atlas for {sorted(missing)}')
        needed.update(f'{g}_f' for g in info['finish']['groups']); rgba.update(f'{g}_f' for g in info['finish']['groups'])
        info['probe'] = dict(probe, groups=sorted(g for g in info['groups'] if not g.startswith('floor')), layout='mips'); rgba.add('probe_c')
    elif 'polish' in needed and 'probe' not in info: sys.exit(f'{room}: polished fittings have no reflection probe')
    if 'probe' in info:
        p = info['probe']
        if not set(p['groups']) <= set(info['groups']): sys.exit(f'{room}: unrecognised polished group')
        if p['roughness'] != [0,.25,.5,.75,1] or p['encoding'] != 'sqrt': sys.exit(f'{room}: unsupported probe encoding or roughness levels')
        needed.update(f'probe_c{i}' for i in range(len(p['roughness']) * len(p.get('probes', [0]))))
    for n in sorted(needed):
        if not os.path.isfile(f'{src}/tex/{n}.webp'): sys.exit(f'Missing {room} bake input: {n}.webp')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=f'.pack-{room}-', dir=os.path.dirname(dst)) as stage:
        new = f'{stage}/new'; os.makedirs(f'{new}/tex')
        with tempfile.TemporaryDirectory() as tmp: encode(room, src, new, tmp, needed, rgba, info)
        old = f'{stage}/old'
        if os.path.isdir(dst): os.rename(dst,old)
        try: os.rename(new,dst)
        except BaseException:
            if os.path.isdir(old): os.rename(old,dst)
            raise

def plan(room, images):
    jobs, layers = {}, {}
    for name in sorted(images):
        m = re.fullmatch(r'(.+)_([cs])(\d+)', name)
        if m and m[1] != 'probe':
            layers.setdefault(f'{m[1]}_{m[2]}', []).append(int(m[3])); jobs[name] = ('base', [name])
        elif m: jobs.setdefault(f'{m[1]}_{m[2]}', ('layers', []))[1].append(name)
        else: jobs[name] = ('albedo' if name.endswith('_a') or name.endswith('_f') else 'backdrop' if name == 'backdrop' else 'base', [name])
    for kind, names in jobs.values():
        names.sort(key=lambda n: int(re.search(r'(\d+)$', n)[1]) if kind == 'layers' else 0)
        if kind == 'layers' and [int(re.search(r'(\d+)$', n)[1]) for n in names] != list(range(len(names))): sys.exit(f'{room}: layers {names} are not 0..n-1')
    for group, ks in layers.items():
        if sorted(ks) != list(range(len(ks))): sys.exit(f'{room}: layers of {group} are {sorted(ks)}, not 0..n-1')
    return jobs, {g: len(ks) for g, ks in sorted(layers.items())}

def encode(room, src, dst, tmp, needed, rgba, info):
    src_dir = f'{src}/tex'
    images = []
    for f in sorted(os.listdir(f'{src}/tex')):
        name, ext = os.path.splitext(f)
        if room == 'lobby' and f in {'landmask.png', 'citylights.png'}:
            shutil.copy(f'{src}/tex/{f}', f'{dst}/tex/{f}'); continue
        if ext == '.webp' and name in needed: images.append(name)
    jobs, info['tex_layers'] = plan(room, images)
    def one(item):
        out, (kind, names) = item
        pngs = []
        if out == 'probe_c' and info.get('probe', {}).get('layout') == 'mips':
            p = info['probe']; w, h = p['width'], p['height']; n = len(p['probes']); per = len(p['roughness'])
            levels = max(w, h).bit_length()
            for lv in range(levels):
                for k in range(n):
                    layer = names[k * per + min(lv, per - 1)]; png = f'{tmp}/{layer}-{lv}.png'; pngs.append(png)
                    run(DWEBP, '-quiet', '-scale', str(max(1, w >> lv)), str(max(1, h >> lv)), f'{src_dir}/{layer}.webp', '-o', png)
            run(KTX, 'create', '--format', 'R8G8B8A8_UNORM', '--assign-tf', 'linear', '--layers', str(n), '--levels', str(levels), *UASTC, *pngs, f'{dst}/tex/{out}.ktx2')
            return
        for n in names:
            pngs.append(f'{tmp}/{n}.png')
            run(DWEBP, '-quiet', *(['-flip'] if kind == 'backdrop' else []), f'{src}/tex/{n}.webp', '-o', pngs[-1])
        run(KTX, 'create', '--format', 'R8G8B8A8_UNORM' if out in rgba else 'R8G8B8_UNORM', '--assign-tf', 'linear', '--generate-mipmap',
            *(['--layers', str(len(pngs))] if kind == 'layers' else []), *(ETC1S if kind == 'albedo' else UASTC), *pngs, f'{dst}/tex/{out}.ktx2')
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, jobs.items()))
    layered = {f'{g}{k}' for g, n in info['tex_layers'].items() for k in range(n)}
    cuts = {}
    for out, (kind, _) in sorted(jobs.items()):
        path = f'{dst}/tex/{out}.ktx2'
        if kind == 'layers' or out in layered: continue
        cut = small_bytes(path)
        if cut and os.path.getsize(path) - cut >= MIN_TAIL: cuts[out] = cut
    for out, cut in cuts.items(): split(f'{dst}/tex/{out}.ktx2', cut)
    info['tex_split'] = {'drop': DROP, 'cut': cuts}
    with open(f'{dst}/scene.json', 'w') as f: json.dump(info, f, indent=1)
    run(GLTFPACK, '-i', f'{src}/room.glb', '-o', f'{dst}/room.glb', '-cc', '-kn', '-ke', '-km', '-kv', '-vp', '16', '-vtf', '-vn', '10', '-vc', '12')
    write_head(f'{dst}/room.glb', f'{dst}/room.head.json')
    size = lambda d: sum(os.path.getsize(os.path.join(p, f)) for p, _, fs in os.walk(d) for f in fs) / 1e6
    print('%-11s %5.1f MB -> %5.1f MB   (%d files -> %d)' % (room, size(src), size(dst), sum(len(f) for *_, f in os.walk(src)), sum(len(f) for *_, f in os.walk(dst))), flush=True)

if __name__ == '__main__':
    for room in sys.argv[1:] or sorted(os.listdir(f'{ROOT}/assets-src')): pack(room)
