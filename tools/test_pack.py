# Tests for room models, visibility bounds, texture packs and the KTX2 prefix decoder.
import importlib.util, os, unittest
from pathlib import Path

TOOLS = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pack', os.path.join(TOOLS, 'pack.py'))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


class Models(unittest.TestCase):
    def test_compression_retains_the_original_models_and_versions(self):
        import gzip, json, tempfile
        from pathlib import Path
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as root, patch.object(pack, 'ROOT', root), patch('builtins.print'):
            dst = Path(root, 'public/assets/writing')
            dst.mkdir(parents=True)
            scene = dst / 'scene.json'
            info = {'v': 7, 'model_v': 'v2', 'mobile_model': True, 'tex_stream': {'arch': [0, 0, 4, 2]}}
            scene.write_text(json.dumps(info))
            models = {'room.glb': b'complete' * 200, 'mobile.glb': b'small' * 100}
            for name, data in models.items(): (dst / name).write_bytes(data)
            pack.refresh_models()
            self.assertEqual(json.loads(scene.read_text()), {**info, 'model_gzip': True})
            snapshot = {f.name: f.read_bytes() for f in dst.iterdir()}
            for name, data in models.items():
                self.assertEqual(snapshot[name], data)
                self.assertEqual(gzip.decompress(snapshot[name + '.gz']), data)
                self.assertEqual(snapshot[name + '.gz'][4:8], bytes(4))
            pack.refresh_models()
            self.assertEqual(snapshot, {f.name: f.read_bytes() for f in dst.iterdir()})
            (dst / 'room.glb').write_bytes(b'changed')
            pack.write_models(dst, {**info, 'model_v': 'v3'})
            self.assertEqual(gzip.decompress((dst / 'room.glb.gz').read_bytes()), b'changed')
            self.assertEqual(json.loads(scene.read_text())['model_v'], 'v3')

    def test_optional_compression_only_replaces_a_model_with_a_smaller_exact_copy(self):
        import gzip, subprocess, tempfile
        from pathlib import Path
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as root, patch.object(pack, 'ROOT', root), patch('builtins.print'):
            raw = b'geometry' * 2048
            before = gzip.compress(raw, compresslevel=0, mtime=0)
            after = gzip.compress(raw, compresslevel=9, mtime=0)
            paths = [Path(root, 'public', name) for name in ('flight/approach.arc', 'station/arcadia.glb.gz', 'assets/writing/mobile.glb.gz')]
            for path in paths:
                path.parent.mkdir(parents=True)
                path.write_bytes(before)
                if path.suffix == '.gz': path.with_suffix('').write_bytes(raw)
            with patch.object(pack.shutil, 'which', return_value='pigz'), patch.object(pack.subprocess, 'run') as run:
                run.return_value = subprocess.CompletedProcess([], 0, after)
                pack.squeeze_assets()
                self.assertEqual(run.call_count, len(paths))
                self.assertTrue(all(item.kwargs['input'] == raw for item in run.call_args_list))
                run.return_value.stdout = before
                pack.squeeze_assets()
                run.return_value.stdout = gzip.compress(b'wrong')
                with self.assertRaisesRegex(SystemExit, 'model changed'): pack.squeeze_assets()
                self.assertTrue(all(path.read_bytes() == after for path in paths))
                paths[-1].with_suffix('').write_bytes(b'new bake')
                with self.assertRaisesRegex(SystemExit, 'needs an update'): pack.squeeze_assets()

    def test_a_room_without_a_mobile_model_keeps_one_geometry(self):
        import gzip, tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as dst:
            Path(dst, 'room.glb').write_bytes(b'glTF')
            pack.write_models(dst, {'v': 1})
            self.assertEqual(gzip.decompress(Path(dst, 'room.glb.gz').read_bytes()), b'glTF')
            self.assertFalse(Path(dst, 'mobile.glb.gz').exists())


class Visibility(unittest.TestCase):
    def test_bound_files_and_cached_packed_models(self):
        import contextlib, io, json, struct, tempfile
        from pathlib import Path
        from unittest.mock import patch

        def read(file):
            raw = file.read_bytes()
            n = struct.unpack_from('<I', raw, 12)[0]
            self.assertEqual(struct.unpack_from('<I', raw, 8)[0], len(raw))
            self.assertEqual(n % 4, 0)
            return json.loads(raw[20:20+n])['nodes'][0]['extras'].get('cull'), raw[20+n:]

        with tempfile.TemporaryDirectory() as d:
            src, dst = Path(d, 'src'), Path(d, 'out')
            src.mkdir()
            dst.mkdir()
            raw = b'{"nodes":[{"extras":{"grp":"archL","cull":{"old":true}}}]}'
            raw += b' ' * (-len(raw) % 4)
            payload = struct.pack('<I4s4s', 4, b'BIN\0', b'abcd')
            header = struct.pack('<4sIII4s', b'glTF', 2, 20 + len(raw) + len(payload), len(raw), b'JSON')
            full, mobile = dst / 'room.glb', dst / 'mobile.glb'
            for f in (full, mobile): f.write_bytes(header + raw + payload)
            table = src / 'visibility.json'
            groups = {'archL': {'size': 768, 'count': 768, 'data': 'AAAA////'}}
            with patch.object(pack, 'run', return_value=json.dumps(groups)):
                version = pack.visibility(src, dst, True)
                snapshot = [f.read_bytes() for f in (full, mobile, table)]
                self.assertEqual(read(full), (groups['archL'], payload))
                self.assertEqual(version, pack.visibility(src, dst, True))
            with patch.object(pack, 'run', side_effect=AssertionError('normal packing needs no decoder')):
                self.assertEqual(version, pack.visibility(src, dst))
            self.assertEqual(snapshot, [f.read_bytes() for f in (full, mobile, table)])
            full.write_bytes(full.read_bytes()[:-1] + b'e')
            mobile.write_bytes(mobile.read_bytes().replace(b'archL', b'archR'))
            with contextlib.redirect_stderr(io.StringIO()) as warnings:
                self.assertNotEqual(version, pack.visibility(src, dst))
            self.assertEqual(warnings.getvalue().count('stale'), 2)
            self.assertEqual(read(full), (None, payload[:-1] + b'e'))
            self.assertEqual(read(mobile), (None, payload))
            for f in (full, mobile): f.write_bytes(snapshot[0])
            with contextlib.redirect_stderr(io.StringIO()) as warnings:
                pack.visibility(src / 'missing', dst)
            self.assertIn('missing', warnings.getvalue())
            self.assertEqual(read(full), (None, payload))
            self.assertEqual(read(mobile), (None, payload))


class Plan(unittest.TestCase):
    IMAGES = ['archC', 'archC_a', 'archC_f', 'archC_c0', 'archC_c1', 'archC_c2', 'archC_s0', 'archC_s1', 'archC_s2',
              'backdrop', 'probe_c0', 'probe_c1', 'probe_c10', 'probe_c2', 'probe_c3', 'probe_c4', 'probe_c5', 'probe_c6',
              'probe_c7', 'probe_c8', 'probe_c9']

    def test_each_sky_and_orrery_layer_is_a_file_named_as_its_image(self):
        jobs, layers = pack.plan('lobby', self.IMAGES)
        for name in ('archC_c0', 'archC_c1', 'archC_c2', 'archC_s0', 'archC_s1', 'archC_s2'):
            self.assertEqual(jobs[name], ('base', [name]))
        self.assertNotIn('archC_c', jobs)
        self.assertNotIn('archC_s', jobs)
        self.assertEqual(layers, {'archC_c': 3, 'archC_s': 3})

    def test_the_probe_stays_one_array_in_layer_order(self):
        jobs, layers = pack.plan('lobby', self.IMAGES)
        self.assertEqual(jobs['probe_c'], ('layers', [f'probe_c{i}' for i in range(11)]))
        self.assertNotIn('probe_c', layers)

    def test_the_other_kinds_are_unchanged(self):
        jobs, _ = pack.plan('lobby', self.IMAGES)
        self.assertEqual(jobs['archC'], ('base', ['archC']))
        self.assertEqual(jobs['archC_a'], ('albedo', ['archC_a']))
        self.assertEqual(jobs['archC_f'], ('albedo', ['archC_f']))
        self.assertEqual(jobs['backdrop'], ('backdrop', ['backdrop']))

    def test_the_plan_does_not_depend_on_the_order_of_the_images(self):
        self.assertEqual(pack.plan('lobby', self.IMAGES), pack.plan('lobby', list(reversed(self.IMAGES))))

    def test_a_missing_layer_stops_the_pack(self):
        with self.assertRaises(SystemExit):
            pack.plan('lobby', ['archC_s0', 'archC_s2'])

    def test_a_room_without_layers_has_none(self):
        self.assertEqual(pack.plan('projects', ['props', 'props_f', 'probe_c0'])[1], {})


class Split(unittest.TestCase):
    def make(self, d):
        import struct
        head = bytearray(80 + 24 * 3); head[:12] = b'\xabKTX 20\xbb\r\n\x1a\n'
        struct.pack_into('<I', head, 40, 3)
        offs = [(400, 300), (300, 100), (200, 100)]
        for i, (o, n) in enumerate(offs): struct.pack_into('<QQQ', head, 80 + 24 * i, o, n, n)
        data = bytes(head) + bytes(200 - len(head)) + bytes(range(256)) * 2
        data = data[:700]
        path = os.path.join(d, 'x.ktx2')
        with open(path, 'wb') as f: f.write(data)
        return path, data

    def test_a_prefix_ends_where_the_larger_levels_start(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            path, _ = self.make(d)
            self.assertEqual(pack.small_bytes(path, 1), 400)
            self.assertEqual(pack.small_bytes(path, 2), 300)
            self.assertIsNone(pack.small_bytes(path, 3))

    def test_not_a_ktx2_file_is_not_cut(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'y.ktx2')
            with open(path, 'wb') as f: f.write(b'not a texture' * 20)
            self.assertIsNone(pack.small_bytes(path))


class Streaming(unittest.TestCase):
    def texture(self, folder, name, width=1024, height=512, payload=0):
        import struct
        from pathlib import Path
        header = bytearray(200)
        header[:12] = b'\xabKTX 20\xbb\r\n\x1a\n'
        struct.pack_into('<II', header, 20, width, height)
        struct.pack_into('<I', header, 40, 4)
        for i, (offset, size) in enumerate([(460, 960 + payload), (300, 160), (220, 80), (200, 20)]):
            struct.pack_into('<QQQ', header, 80 + 24 * i, offset, size, size)
        data = bytes(header) + (name.encode() * (1221 + payload))[:1220 + payload]
        (Path(folder) / (name + '.ktx2')).write_bytes(data)
        return data

    def test_the_tiers_reassemble_every_original_mip_level_once(self):
        from pathlib import Path
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            names = ['archC', 'archC_a', 'archC_f', 'archC_s1', 'archC_s0', 'archC_c0', 'archR_s0', 'floorN', 'probe_c']
            originals = {name: self.texture(folder, name) for name in names}
            spans = pack.stream_pack(folder, names)
            self.assertNotIn('probe_c', spans)
            self.assertEqual(spans, pack.stream_pack(folder, reversed(names)))
            self.assertEqual(spans['archC_s0'][0], spans['archR_s0'][0])
            self.assertNotEqual(spans['archC_s0'][0], spans['archC_s1'][0])
            groups = [{spans[name+s][0] for name in names if name+s in spans} for s in ('', '.mid', '.tail')]
            self.assertEqual(sum(map(len, groups)), len(set.union(*groups)))
            def read(key):
                file, offset, size, drop = spans[key]
                data = (Path(folder) / f'stream-{file}.ktx2').read_bytes()
                return data[offset:offset+size], drop
            self.assertEqual(read('archC'), (originals['archC'][:460], 1))
            self.assertEqual(read('archC.mid'), (originals['archC'][460:], 0))
            self.assertNotIn('archC.tail', spans)
            self.assertEqual(read('archC_a'), (originals['archC_a'][:300], 2))
            self.assertEqual(read('archC_a.mid'), (originals['archC_a'][300:], 0))
            self.assertEqual(read('archC_f'), (originals['archC_f'][:300], 2))
            self.assertEqual(read('archC_f.mid'), (originals['archC_f'][300:460], 1))
            self.assertEqual(read('archC_f.tail'), (originals['archC_f'][460:], 0))
            self.assertEqual(read('archC_s0'), (originals['archC_s0'][:300], 2))
            originals.pop('probe_c')
            for name, data in originals.items():
                self.assertEqual(b''.join(read(name+s)[0] for s in ('', '.mid', '.tail') if name+s in spans), data)
            self.assertEqual(sum(f.stat().st_size for f in Path(folder).glob('stream-*.ktx2')), sum(map(len, originals.values())))

    def test_the_largest_dimension_controls_the_number_of_levels(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            self.texture(folder, 'arch', 512, 2048)
            spans = pack.stream_pack(folder, ['arch'])
            self.assertEqual(spans['arch'][2:], [300, 2])
            self.assertEqual(spans['arch.mid'][2:], [160, 1])
            self.assertEqual(spans['arch.tail'][2:], [960, 0])

    def test_only_separate_irradiance_maps_use_the_surface_color_codec(self):
        info = {'irradiance': ['folio']}
        for name in ('folio', 'folio_s0', 'folio_s5'):
            self.assertIs(pack.texture_codec('base', name, info), pack.ETC1S)
            self.assertIs(pack.texture_codec('base', name, {}), pack.UASTC)
        self.assertIs(pack.texture_codec('base', 'props_s2', info), pack.UASTC)
        self.assertIs(pack.texture_codec('albedo', 'folio_a', info), pack.ETC1S)

    def test_phase_maps_preserve_large_gradients_and_keep_probe_and_base_quality(self):
        compressed = [*pack.ETC1S, '--threads', '2']
        for room in ('writing', 'about', 'comms', 'lobby'):
            info = {'room': room}
            for name in ('foliage_s0', 'center_s3', 'floorN_s4'):
                self.assertEqual(pack.texture_codec('base', name, info), compressed)
            for name in ('foliage', 'floorF', 'props', 'center', 'probe_c1', 'probe_c', 'backdrop'):
                self.assertIs(pack.texture_codec('base', name, info), pack.UASTC)
        for name in ('archC_s1', 'archC_c0', 'archL_c3', 'archR_c5', 'props_c0'):
            self.assertIs(pack.texture_codec('base', name, {'room': 'lobby'}), pack.UASTC)
        for name in ('archL_s3', 'archR_s5', 'archC_s0', 'back_s4', 'props_s4'):
            self.assertIs(pack.texture_codec('base', name, {'room': 'about'}), pack.UASTC)
        for room in ('projects', 'experience'):
            self.assertIs(pack.texture_codec('base', 'props_s4', {'room': room}), pack.UASTC)
        self.assertEqual(pack.texture_codec('base', 'floorF_c3', {'room': 'lobby'}), compressed)

    def test_printed_pages_get_an_extra_albedo_level_in_the_same_bundle(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            for name in ('folio_a', 'wall_a'): self.texture(folder, name)
            spans = pack.stream_pack(folder, ['folio_a', 'wall_a'], 'about')
            self.assertEqual(pack.stream_sizes('folio_a', 'writing')[0], 256)
            self.assertEqual(spans['folio_a'][3], 1)
            self.assertEqual(spans['wall_a'][3], 2)
            self.assertEqual(spans['folio_a'][0], spans['wall_a'][0])
            self.assertEqual(spans['folio_a.mid'][0], spans['wall_a.mid'][0])

    def test_first_view_splits_the_shell_floor_and_backdrop_and_keeps_every_source_byte(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            images = {'archL': 1024, 'backdrop': 2048, 'floorN': 1024, 'center': 2048, 'archL_f': 1024,
                      'props': 1024, 'archR': 512, 'folio': 1024, 'foliage_s0': 1024}
            data = {key: self.texture(folder, key, side) for key, side in images.items()}
            index = pack.stream_pack(folder, images, 'about')
            self.assertEqual({key for key in index if key.endswith('.start')}, {'archL.start', 'backdrop.start', 'floorN.start', 'archL_f.start'})
            for key in ('archL', 'backdrop', 'floorN', 'archL_f'):
                small, rest = index[key + '.start'], index[key]
                self.assertEqual(small[3], rest[3] + 1)
                self.assertEqual(small[0], index['props'][0])
                self.assertNotEqual(small[0], rest[0])
            files = {f: Path(folder, f'stream-{f}.ktx2').read_bytes() for f, *_ in index.values()}
            self.assertEqual(sum(map(len, files.values())), sum(map(len, data.values())))
            for key, original in data.items():
                spans = [index[key + suffix] for suffix in ('.start', '', '.mid', '.tail') if key + suffix in index]
                self.assertEqual(b''.join(files[f][at:at + n] for f, at, n, _ in spans), original)
            self.assertNotIn('archL.start', pack.stream_pack(folder, images, 'experience'))
            for room in ('projects', 'lobby', 'writing'):
                spans = pack.stream_pack(folder, images, room)
                self.assertIn('props.start', spans)
                self.assertNotIn('center.start', spans)

    def test_a_small_texture_needs_one_span(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            data = self.texture(folder, 'button', 128, 256)
            self.assertEqual(pack.stream_pack(folder, ['button']), {'button': [0, 0, len(data), 0]})

    def test_a_layer_array_requires_matching_dimensions(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            self.texture(folder, 'arch_s0')
            self.texture(folder, 'arch_s1', 1024, 1024)
            with self.assertRaisesRegex(ValueError, 'inconsistent layer dimensions'):
                pack.stream_pack(folder, ['arch_s0', 'arch_s1'])

    def test_the_served_layout_keeps_the_probe_and_models_without_a_second_copy_of_each_atlas(self):
        import json, tempfile
        from pathlib import Path
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as folder:
            src, dst = Path(folder, 'in'), Path(folder, 'out')
            for path in [src, dst]: (path / 'tex').mkdir(parents=True)
            names = {'wall', 'wall_s0', 'wall_s1', 'probe_c0'}
            for name in names | {'unused'}: (src / 'tex' / (name + '.webp')).touch()
            (src / 'tex' / 'other.png').touch()
            def encode(cmd, *args):
                if cmd == pack.KTX:
                    name = Path(args[-1]).stem
                    self.texture(dst / 'tex', name, 4096 if name == 'wall' else 1024)
                elif cmd == pack.GLTFPACK:
                    Path(args[args.index('-o') + 1]).touch()
            with patch.object(pack, 'run', encode), patch('builtins.print'):
                pack.encode('test', src, dst, folder, names, set(), {'tex_split': {}, 'tex_mobile': {}})
            info = json.loads((dst / 'scene.json').read_text())
            self.assertEqual(info['tex_layers'], {'wall_s': 2})
            self.assertTrue(info['mobile_model'])
            self.assertTrue(info['model_gzip'])
            self.assertEqual({f.name for f in dst.glob('*.glb.gz')}, {'room.glb.gz', 'mobile.glb.gz'})
            self.assertNotIn('tex_split', info)
            self.assertNotIn('tex_mobile', info)
            self.assertEqual({f.name for f in dst.glob('*.glb')}, {'room.glb', 'mobile.glb'})
            spans = info['tex_stream']
            self.assertEqual([spans[key][3] for key in ('wall', 'wall.mid', 'wall.tail')], [3, 2, 0])
            self.assertNotIn('unused', spans)
            self.assertNotIn('other', spans)
            expected = {f'stream-{f}.ktx2' for f, *_ in spans.values()} | {'probe_c.ktx2'}
            self.assertEqual({f.name for f in (dst / 'tex').iterdir()}, expected)

    def test_the_next_texture_starts_a_new_file_at_the_size_limit(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            for name in ['left', 'right']:
                self.texture(folder, name, 512, 512, 400000)
            spans = pack.stream_pack(folder, ['left', 'right'])
            self.assertNotEqual(spans['left'][0], spans['right'][0])

    def test_a_missing_level_fails_the_build(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            self.texture(folder, 'arch', 16384, 8192)
            with self.assertRaisesRegex(ValueError, 'no KTX2 level'):
                pack.stream_pack(folder, ['arch'])


class SmallKTX2(unittest.TestCase):
    JS = r'''
import { smallKTX2 } from 'FILE';
const make = (scheme) => {
  const n = 3, sgdLen = scheme === 1 ? 20 + n * 20 + 8 : 0, levels = [[300, 40], [260, 20], [240, 10]];
  const buf = new Uint8Array(400), dv = new DataView(buf.buffer);
  buf.set([0xAB,0x4B,0x54,0x58,0x20,0x32,0x30,0xBB,0x0D,0x0A,0x1A,0x0A]);
  dv.setUint32(20, 64, true); dv.setUint32(24, 32, true); dv.setUint32(36, 1, true); dv.setUint32(40, n, true); dv.setUint32(44, scheme, true);
  dv.setUint32(48, 152, true); dv.setUint32(52, 8, true); dv.setUint32(56, 160, true); dv.setUint32(60, 4, true);
  if (sgdLen) { dv.setBigUint64(64, 168n, true); dv.setBigUint64(72, BigInt(sgdLen), true); for (let i = 0; i < n; i++) buf.fill(10 + i, 168 + 20 + i * 20, 168 + 40 + i * 20); }
  levels.forEach(([o, l], i) => { dv.setBigUint64(80 + 24 * i, BigInt(o), true); dv.setBigUint64(88 + 24 * i, BigInt(l), true); buf.fill(100 + i, o, o + l); });
  return buf;
};
const out = [];
for (const scheme of [2, 1]) {
  const full = make(scheme), small = new Uint8Array(smallKTX2(full.slice(0, 300).buffer, 2)), dv = new DataView(small.buffer);
  const lo = Number(dv.getBigUint64(80, true)), ln = Number(dv.getBigUint64(88, true)), sg = Number(dv.getBigUint64(64, true)), sl = Number(dv.getBigUint64(72, true));
  out.push({ scheme, w: dv.getUint32(20, true), h: dv.getUint32(24, true), levels: dv.getUint32(40, true), level: [...small.subarray(lo, lo + ln)].every((x) => x === 102) && ln === 10,
    sgd: sl ? [sl, small[sg + 20]] : null });
}
console.log(JSON.stringify(out));
'''
    def test_rewrite(self):
        import json, shutil, subprocess
        if not shutil.which('node'): self.skipTest('no node')
        js = os.path.join(TOOLS, '..', 'src', 'engine', 'ktx2small.js')
        r = subprocess.run(['node', '--input-type=module', '-e', self.JS.replace('FILE', Path(js).resolve().as_uri())], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        zstd, basis = json.loads(r.stdout)
        self.assertEqual((zstd['w'], zstd['h'], zstd['levels'], zstd['level'], zstd['sgd']), (16, 8, 1, True, None))
        self.assertEqual((basis['levels'], basis['level'], basis['sgd']), (1, True, [48, 12]))


class SmallKTX2RealFiles(unittest.TestCase):
    JS = "\nimport { smallKTX2 } from '@SMALL@';\nimport { readFileSync } from 'node:fs';\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nconst code = readFileSync('@BASIS@/basis_transcoder.js', 'utf8');\nconst BASIS = new Function('module', 'exports', 'require', '__dirname', code + ';return BASIS;')({}, {}, require, '@BASIS@');\nconst B = await BASIS({ wasmBinary: readFileSync('@BASIS@/basis_transcoder.wasm') }); B.initializeBasis();\nconst head = (b) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (o) => v.getUint32(o, true), u64 = (o) => Number(v.getBigUint64(o, true));\n  return { scheme: u32(44), n: u32(40), dfd: [u32(48), u32(52)], kvd: [u32(56), u32(60)], sgd: [u64(64), u64(72)], lv: [...Array(u32(40)).keys()].map((i) => [u64(80 + 24 * i), u64(88 + 24 * i)]) }; };\nconst out = {};\nfor (const [name, cut] of JSON.parse(process.argv.at(-1))) {\n  const full = new Uint8Array(readFileSync('@FIX@/' + name)), drop = 2, small = new Uint8Array(smallKTX2(full.slice(0, cut).buffer, drop)), F = head(full), S = head(small);\n  const same = (a, b, n) => n === 0 || Buffer.compare(Buffer.from(full.subarray(a, a + n)), Buffer.from(small.subarray(b, b + n))) === 0;\n  const r = { levels: S.n === F.n - drop, dfd: S.dfd[1] === F.dfd[1] && same(F.dfd[0], S.dfd[0], F.dfd[1]), kvd: S.kvd[1] === F.kvd[1] && same(F.kvd[0], S.kvd[0], F.kvd[1]),\n    end: small.length === Math.max(...S.lv.map(([o, l]) => o + l)), aligned: S.lv.every(([o]) => o % 16 === 0) };\n  if (F.scheme === 1) { const per = 20, tail = F.sgd[1] - 20 - F.n * per; r.sgdTail = S.sgd[1] === 20 + S.n * per + tail && same(F.sgd[0] + 20 + F.n * per, S.sgd[0] + 20 + S.n * per, tail) && same(F.sgd[0] + 20 + drop * per, S.sgd[0] + 20, S.n * per); }\n  const k = new B.KTX2File(small), kf = new B.KTX2File(full); k.startTranscoding(); kf.startTranscoding();\n  r.transcoded = k.isValid() && S.lv.every((_, lv) => { const a = new Uint8Array(k.getImageTranscodedSizeInBytes(lv, 0, 0, 13)), b = new Uint8Array(kf.getImageTranscodedSizeInBytes(lv + drop, 0, 0, 13));\n    k.transcodeImage(a, lv, 0, 0, 13, 0, -1, -1); kf.transcodeImage(b, lv + drop, 0, 0, 13, 0, -1, -1); return a.length === b.length && a.every((x, i) => x === b[i]); });\n  k.close(); k.delete(); kf.close(); kf.delete();\n  out[name] = r;\n}\nconsole.log(JSON.stringify(out));\n"

    def test_heads_of_real_files(self):
        import json, shutil, subprocess
        if not shutil.which('node'): self.skipTest('no node')
        root = os.path.abspath(os.path.join(TOOLS, '..'))
        fix = os.path.join(TOOLS, 'testdata', 'ktx2')
        cuts = [[n, pack.small_bytes(os.path.join(fix, n))] for n in ('uastc.ktx2', 'uastc-zstd.ktx2', 'etc1s.ktx2')]
        js = self.JS.replace('@SMALL@', Path(root, 'src', 'engine', 'ktx2small.js').as_uri())
        js = js.replace('@BASIS@', Path(root, 'public', 'vendor', 'basis').as_posix()).replace('@FIX@', Path(fix).as_posix())
        r = subprocess.run(['node', '--input-type=module', '-e', js, json.dumps(cuts)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        out = json.loads(r.stdout)
        for name, res in out.items():
            for key in ('levels', 'dfd', 'kvd', 'end', 'transcoded'): self.assertTrue(res[key], (name, key))
        self.assertTrue(out['uastc.ktx2']['aligned'])
        self.assertTrue(out['etc1s.ktx2']['sgdTail'])


if __name__ == '__main__':
    unittest.main()
