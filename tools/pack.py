#!/usr/bin/env python3
# Packer that turns a bake in assets-src/ into the files the site serves in public/assets/
import gzip, hashlib, json, os, re, shutil, struct, subprocess, sys, tempfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geomcheck

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OPT = os.path.expanduser(os.getenv('ARCADIA_OPT', '~/.local/opt'))
KTX, DWEBP, GLTFPACK = f'{OPT}/ktx/bin/ktx', f'{OPT}/webp/bin/dwebp', f'{OPT}/gltfpack/gltfpack'
if os.name == 'nt':
    KTX, DWEBP, GLTFPACK = (tool + '.exe' for tool in (KTX, DWEBP, GLTFPACK))
ENV = dict(os.environ, LD_LIBRARY_PATH=f'{OPT}/ktx/lib')
UASTC = ['--encode', 'uastc', '--uastc-quality', '2', '--zstd', '18']
ETC1S = ['--encode', 'basis-lz', '--qlevel', '255', '--clevel', '3']
GEOMETRY = ['-cc', '-kn', '-ke', '-km', '-kv', '-vp', '16', '-vtf']
FULL = ['-vn', '10', '-vc', '12']
MOBILE = ['-vn', '8', '-vc', '8']
SIMPLIFY = ['-si', '0.5', '-se', '0.00032', '-slb']

BUNDLE_SIZE = 768 * 1024

def small_bytes(path, drop=2):
    with open(path, 'rb') as f: head = f.read(80 + 24 * drop)
    if len(head) < 80 + 24 * drop or head[:12] != b'\xabKTX 20\xbb\r\n\x1a\n': return None
    if struct.unpack_from('<I', head, 40)[0] <= drop: return None
    return min(struct.unpack_from('<Q', head, 80 + 24 * i)[0] for i in range(drop))

def stream_sizes(name, room):
    phase = re.search(r'_([cs]\d+)$', name)
    if phase: return 256, 512, phase[1]
    if name == 'backdrop': return 1024, 2048, 'sky'
    if name.endswith('_f'): return 256, 512, 'materials'
    if room == 'about' and name == 'folio_a': return 512, 1024, 'materials'
    if name.endswith('_a'): return 256, 1024, 'materials'
    return 512, 1024, 'light'

def stream_pack(folder, names, room=None):
    packs, active, spans, layers = [], {}, {}, {}
    def append(key, family, data, drop):
        index = active.get(family)
        if index is None or len(packs[index]) + len(data) > BUNDLE_SIZE:
            active[family] = index = len(packs)
            packs.append(bytearray())
        spans[key] = [index, len(packs[index]), len(data), drop]
        packs[index].extend(data)

    for name in sorted(names):
        if name == 'probe_c': continue
        path = os.path.join(folder, name + '.ktx2')
        with open(path, 'rb') as file: data = file.read()
        dims = struct.unpack_from('<II', data, 20)
        size = max(dims)
        group = re.fullmatch(r'(.+_[cs])\d+', name)
        if group and layers.setdefault(group[1], dims) != dims: raise ValueError(f'{name}: inconsistent layer dimensions')
        low, high, family = stream_sizes(name, room)
        def end(limit):
            drop = 0
            while size >> drop > limit: drop += 1
            if not drop: return len(data), 0
            cut = small_bytes(path, drop)
            if not cut or cut >= len(data): raise ValueError(f'{name}: no KTX2 level at {limit}')
            return cut, drop
        first, coarse = end(low)
        last, detail = end(high)
        if coarse and first >= last: raise ValueError(f'{name}: KTX2 levels are out of order')
        early = room in ('lobby', 'projects', 'about', 'writing', 'comms') and name in ('archL', 'archR', 'archC', 'back', 'foliage', 'backdrop', 'floorN', 'floorF')
        early |= room in ('lobby', 'writing', 'projects') and name == 'props'
        early |= bool(room) and name.endswith('_f')
        if early and coarse and size >> coarse > low // 2:
            start, level = end(low // 2)
            if start >= first: raise ValueError(f'{name}: no smaller first view')
            append(name + '.start', ('light', 0), data[:start], level)
            append(name, (family, 'rest'), data[start:first], coarse)
        else:
            append(name, (family, 0), data[:first], coarse)
        if first < last: append(name + '.mid', (family, 1), data[first:last], detail)
        if last < len(data): append(name + '.tail', (family, 2), data[last:], 0)
    for i, data in enumerate(packs):
        with open(os.path.join(folder, f'stream-{i}.ktx2'), 'wb') as file: file.write(data)
    return spans

def run(*cmd):
    r = subprocess.run(cmd, env=ENV, capture_output=True, text=True)
    if r.returncode: sys.exit('FAILED %s\n%s' % (' '.join(cmd), r.stdout + r.stderr))
    return r.stdout


def visibility(src, dst, refresh=False):
    path = Path(src, 'visibility.json')
    entries = {}
    if not refresh:
        try:
            entries = json.loads(path.read_text())
            if not isinstance(entries, dict): raise ValueError('expected a model table')
        except (OSError, ValueError) as error:
            print(f'{path}: visibility file unavailable ({error})', file=sys.stderr)
            entries = {}
    outputs = {}
    version = hashlib.sha256()
    for name in ('room.glb', 'mobile.glb'):
        file = Path(dst, name)
        raw = file.read_bytes()
        if len(raw) < 28 or struct.unpack_from('<4sII', raw) != (b'glTF', 2, len(raw)) or raw[16:20] != b'JSON':
            sys.exit(f'{file} is not a binary glTF 2.0 model')
        first = 20 + struct.unpack_from('<I', raw, 12)[0]
        if raw[first+4:first+8] != b'BIN\0' or struct.unpack_from('<I', raw, first)[0] + first + 8 != len(raw):
            sys.exit(f'{file} must contain one complete binary chunk')
        doc = json.loads(raw[20:first])
        payload = raw[first:]
        for node in doc['nodes']:
            if isinstance(node.get('extras'), dict): node['extras'].pop('cull', None)
        record = entries.get(name)
        groups = record.get('groups') if isinstance(record, dict) else None
        if refresh:
            groups = json.loads(run('node', f'{ROOT}/tools/pack-visibility.mjs', str(file)))
        digest = hashlib.sha256(payload)
        digest.update(json.dumps([doc, groups], sort_keys=True, separators=(',', ':')).encode())
        stamp = digest.hexdigest()
        if refresh: entries[name] = record = {'sha256': stamp, 'groups': groups}
        if groups and isinstance(groups, dict) and record.get('sha256') == stamp:
            for node in doc['nodes']:
                extras = node.get('extras')
                group = extras.get('grp') if isinstance(extras, dict) else None
                if group in groups: extras['cull'] = dict(sorted(groups[group].items()))
        else:
            why = 'stale' if groups else 'missing'
            print(f'{file}: bounds are {why}. Using all triangles. Run python3 tools/pack.py --visibility {Path(src).name} to refresh.', file=sys.stderr)
        meta = json.dumps(doc, separators=(',', ':')).encode()
        meta += b' ' * (-len(meta) % 4)
        header = struct.pack('<4sIII4s', b'glTF', 2, 20 + len(meta) + len(payload), len(meta), b'JSON')
        outputs[file] = header + meta + payload
        version.update(outputs[file])
    if refresh: path.write_text(json.dumps(entries, indent=1, sort_keys=True) + '\n')
    for file, data in outputs.items(): file.write_bytes(data)
    return version.hexdigest()[:16]


def write_models(dst, info):
    names = ('room.glb', 'mobile.glb') if info.get('mobile_model') else ('room.glb',)
    for name in names:
        data = Path(dst, name).read_bytes()
        Path(dst, name + '.gz').write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    info['model_gzip'] = True
    Path(dst, 'scene.json').write_bytes(json.dumps(info, indent=1).encode())


def models(room, src, dst, info, refresh=False):
    for name, options in [('room', FULL), ('mobile', MOBILE + SIMPLIFY)]:
        run(GLTFPACK, '-i', f'{src}/room.glb', '-o', f'{dst}/{name}.glb', *GEOMETRY, *options)
    info['mobile_model'] = True
    if room in BOUNDED_ROOMS:
        info['model_v'] = visibility(src, dst, refresh)
    else:
        stamp = hashlib.sha256()
        for name in ('room.glb', 'mobile.glb'):
            stamp.update(Path(dst, name).read_bytes())
        info['model_v'] = stamp.hexdigest()[:16]
    write_models(dst, info)


def refresh_models():
    scenes = sorted(Path(ROOT, 'public/assets').glob('*/scene.json'))
    if not scenes: sys.exit('Pack the rooms first with python3 tools/pack.py')
    for scene in scenes:
        write_models(scene.parent, json.loads(scene.read_text()))
        print(f'Compressed the models in {scene.parent.name}')


def squeeze_assets():
    pigz = shutil.which('pigz')
    if not pigz: sys.exit('Install pigz with Zopfli support to use --zopfli')
    public = Path(ROOT, 'public')
    files = [*public.glob('flight/*.arc'), *public.glob('station/arcadia.glb.gz'), *public.glob('assets/*/*.glb.gz')]
    if not files: sys.exit('No packed models to compress')
    for path in sorted(files):
        previous = path.read_bytes()
        data = gzip.decompress(previous)
        if path.suffix == '.gz' and path.with_suffix('').read_bytes() != data:
            sys.exit(f'{path}: the gzip copy needs an update')
        result = subprocess.run([pigz, '-n', '-c', '-p', '1', '-11', '-I', '5', '-b', '256'], input=data, stdout=subprocess.PIPE, check=True)
        if gzip.decompress(result.stdout) != data: sys.exit(f'{path}: the model changed during compression')
        if len(result.stdout) >= len(previous): continue
        path.write_bytes(result.stdout)
        print(f'{path.relative_to(public)}: saved {len(previous) - len(result.stdout)} bytes', flush=True)


BOUNDED_ROOMS = ('writing', 'projects')


def refresh_visibility(room='writing'):
    if room not in BOUNDED_ROOMS: sys.exit(f"Choose a room from {', '.join(BOUNDED_ROOMS)}")
    dst = Path(ROOT, 'public/assets', room)
    scene = dst / 'scene.json'
    if not all((dst / name).is_file() for name in ('room.glb', 'mobile.glb', 'scene.json')):
        sys.exit(f'Pack the room first with python3 tools/pack.py {room}')
    if not shutil.which('node') or not Path(ROOT, 'node_modules/three').is_dir():
        sys.exit('Refreshing the bounds needs Node and the installed site dependencies')
    info = json.loads(scene.read_text())
    info['model_v'] = visibility(Path(ROOT, 'assets-src', room), dst, True)
    write_models(dst, info)
    print(f"Refreshed {room} bounds for model version {info['model_v']}")


def pack(room):
    src, dst = f'{ROOT}/assets-src/{room}', f'{ROOT}/public/assets/{room}'
    with open(f'{src}/scene.json') as f: info = json.load(f)
    if info.get('room') != room or not os.path.isfile(f'{src}/room.glb'): sys.exit(f'Incomplete {room} geometry or manifest')
    bad = geomcheck.faults(geomcheck.check(f'{src}/room.glb'))
    if bad: sys.exit(f'{room}: {bad} overlapping or duplicate faces; see python3 tools/geomcheck.py {room}')
    needed = set(info['groups'])
    if not set(info.get('irradiance', [])) <= needed.intersection(info.get('spin', {}).get('layered', [])):
        sys.exit(f'{room}: each irradiance group requires a surface color and sky layers')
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
        if info.get('telescope'): shutil.copyfile(f'{src}/tex/eyepiece.webp', f'{new}/tex/eyepiece.webp')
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

def texture_codec(kind, name, info):
    group = re.sub(r'_s\d+$', '', name)
    if kind == 'albedo' or group in info.get('irradiance', []): return ETC1S
    room = info.get('room')
    phase = re.fullmatch(r'(.+)_([cs])\d+', name)
    if not phase or phase[1] == 'probe' or room not in ('lobby', 'writing', 'about', 'comms'): return UASTC
    surface, layer = phase.groups()
    if room == 'about' and surface in ('archL', 'archR', 'archC', 'back', 'props'): return UASTC
    if room == 'lobby' and (surface == 'archC' or layer == 'c' and surface in ('archL', 'archR', 'props')): return UASTC
    return [*ETC1S, '--threads', '2']

def encode(room, src, dst, tmp, needed, rgba, info):
    src_dir = f'{src}/tex'
    images = []
    for f in sorted(os.listdir(f'{src}/tex')):
        name, ext = os.path.splitext(f)
        if ext == '.webp' and name in needed: images.append(name)
    jobs, info['tex_layers'] = plan(room, images)
    cache = None
    if folder := os.getenv('ARCADIA_TEXTURE_CACHE'):
        from arcadia_tools.cache import Cache, key
        cache = Cache(folder)
        library = 'bin/ktx.dll' if os.name == 'nt' else 'lib/libktx.so.4'
        recipe = key([], [__file__, DWEBP, KTX, f'{OPT}/ktx/{library}'])
    def one(item):
        out, (kind, names) = item
        if cache is None: return create(item)
        params = [recipe, out, kind, out in rgba, texture_codec(kind, out, info), info.get('probe') if out == 'probe_c' else None]
        stamp = key(params, [Path(src_dir, layer + '.webp') for layer in names])
        path = Path(dst, 'tex', out + '.ktx2')
        if cache.restore(stamp, path): return
        create(item)
        run(KTX, 'validate', str(path))
        cache.save(stamp, path)
    def create(item):
        out, (kind, names) = item
        pngs = []
        if out == 'probe_c' and info.get('probe', {}).get('layout') == 'mips':
            p = info['probe']; w, h = p['width'], p['height']; n = len(p['probes']); per = len(p['roughness'])
            levels = max(w, h).bit_length()
            for lv in range(levels):
                for k in range(n):
                    layer = names[k * per + min(lv, per - 1)]; png = f'{tmp}/{layer}-{lv}.png'; pngs.append(png)
                    run(DWEBP, '-quiet', '-scale', str(max(1, w >> lv)), str(max(1, h >> lv)), f'{src_dir}/{layer}.webp', '-o', png)
            run(KTX, 'create', '--threads', '3', '--format', 'R8G8B8A8_UNORM', '--assign-tf', 'linear', '--layers', str(n), '--levels', str(levels), *UASTC, *pngs, f'{dst}/tex/{out}.ktx2')
            return
        for n in names:
            pngs.append(f'{tmp}/{n}.png')
            run(DWEBP, '-quiet', *(['-flip'] if kind == 'backdrop' else []), f'{src}/tex/{n}.webp', '-o', pngs[-1])
        run(KTX, 'create', '--threads', '3', '--format', 'R8G8B8A8_UNORM' if out in rgba else 'R8G8B8_UNORM', '--assign-tf', 'linear', '--generate-mipmap',
            *(['--layers', str(len(pngs))] if kind == 'layers' else []), *texture_codec(kind, out, info), *pngs, f'{dst}/tex/{out}.ktx2')
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, jobs.items()))
    info.pop('tex_split', None)
    info.pop('tex_mobile', None)
    info['tex_stream'] = stream_pack(f'{dst}/tex', jobs, room)
    for out in jobs:
        if out != 'probe_c': os.remove(f'{dst}/tex/{out}.ktx2')
    models(room, src, dst, info)
    size = lambda d: sum(os.path.getsize(os.path.join(p, f)) for p, _, fs in os.walk(d) for f in fs) / 1e6
    print('%-11s %5.1f MB -> %5.1f MB   (%d files -> %d)' % (room, size(src), size(dst), sum(len(f) for *_, f in os.walk(src)), sum(len(f) for *_, f in os.walk(dst))), flush=True)

if __name__ == '__main__':
    if sys.argv[1:2] == ['--visibility']:
        if len(sys.argv) > 3: sys.exit('Usage: python3 tools/pack.py --visibility [room]')
        refresh_visibility(*sys.argv[2:])
    elif sys.argv[1:] == ['--gzip']: refresh_models()
    elif sys.argv[1:] == ['--zopfli']: squeeze_assets()
    else:
        for room in sys.argv[1:] or sorted(os.listdir(f'{ROOT}/assets-src')): pack(room)
