# Tests for tools/pack.py: where its tools are, what each room's textures are packed into, the room.head.json of each room.glb, and js/ktx2small.js.
import importlib.util, os, unittest
from unittest import mock

TOOLS = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pack', os.path.join(TOOLS, 'pack.py'))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


def fresh_pack():
    spec = importlib.util.spec_from_file_location('pack_fresh', os.path.join(TOOLS, 'pack.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ToolsDirectory(unittest.TestCase):
    def test_pack_tools_names_the_directory_of_the_three_tools(self):
        with mock.patch.dict(os.environ, {'PACK_TOOLS': '/t'}):
            m = fresh_pack()
        self.assertEqual((m.KTX, m.DWEBP, m.GLTFPACK), ('/t/ktx/bin/ktx', '/t/webp/bin/dwebp', '/t/gltfpack/gltfpack'))
        self.assertEqual(m.ENV['LD_LIBRARY_PATH'], '/t/ktx/lib')

    def test_without_pack_tools_the_tools_are_in_local_opt(self):
        with mock.patch.dict(os.environ):
            os.environ.pop('PACK_TOOLS', None)
            m = fresh_pack()
        self.assertEqual(m.OPT, os.path.expanduser('~/.local/opt'))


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

    def test_the_head_ends_where_the_two_largest_levels_start_and_head_plus_tail_is_the_file(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            path, data = self.make(d)
            self.assertEqual(pack.small_bytes(path, 2), 300)
            self.assertIsNone(pack.small_bytes(path, 3))
            pack.split(path, 300)
            self.assertFalse(os.path.exists(path))
            with open(os.path.join(d, 'x.head.ktx2'), 'rb') as f: head = f.read()
            with open(os.path.join(d, 'x.tail.ktx2'), 'rb') as f: tail = f.read()
            self.assertEqual(len(head), 300)
            self.assertEqual(head + tail, data)

    def test_not_a_ktx2_file_is_not_cut(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'y.ktx2')
            with open(path, 'wb') as f: f.write(b'not a texture' * 20)
            self.assertIsNone(pack.small_bytes(path))


class Head(unittest.TestCase):
    @staticmethod
    def glb(doc, tail=64):
        import json, struct
        text = json.dumps(doc).encode(); text += b' ' * (-len(text) % 4)
        bin_ = bytes(range(256)) * (tail // 256) + bytes(tail % 256)
        body = struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(bin_), 0x004E4942) + bin_
        return struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body

    @staticmethod
    def chunk(data):
        import struct
        n = struct.unpack_from('<I', data, 12)[0]
        return data[20:20 + n]

    def write(self, d, data):
        glb, out = os.path.join(d, 'room.glb'), os.path.join(d, 'room.head.json')
        with open(glb, 'wb') as f: f.write(data)
        pack.write_head(glb, out)
        with open(out, 'rb') as f: return f.read()

    def test_the_head_file_is_the_json_chunk_byte_for_byte(self):
        import json, tempfile
        doc = {'asset': {'version': '2.0'}, 'nodes': [{'name': 'wäll', 'extras': {'grp': 'wall'}}], 'pad': 'x' * 70001}
        with tempfile.TemporaryDirectory() as d:
            data = self.glb(doc, 5000)
            head = self.write(d, data)
            self.assertEqual(head, self.chunk(data))
            self.assertEqual(len(head) % 4, 0)
            self.assertEqual(json.loads(head), doc)

    def test_a_file_that_is_not_binary_gltf_or_ends_in_its_json_chunk_is_refused(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            for data in (b'not a model at all, just text', self.glb({'a': 'x' * 100})[:60]):
                with self.assertRaises(SystemExit): self.write(d, data)

    def test_each_packed_room_has_a_head_file_equal_to_its_json_chunk(self):
        root = os.environ.get('ASSETS') or os.path.join(TOOLS, '..', 'public', 'assets')
        rooms = [r for r in sorted(os.listdir(root)) if os.path.isfile(os.path.join(root, r, 'room.glb'))] if os.path.isdir(root) else []
        if not rooms: self.skipTest('no packed rooms')
        for room in rooms:
            with open(os.path.join(root, room, 'room.glb'), 'rb') as f: data = f.read()
            with open(os.path.join(root, room, 'room.head.json'), 'rb') as f: self.assertEqual(f.read(), self.chunk(data), room)

    def test_the_head_file_is_cached_like_the_other_room_files(self):
        import re
        rules, cur = [], None
        with open(os.path.join(TOOLS, '..', 'public', '_headers')) as f:
            for line in f:
                if not line.strip() or line.lstrip().startswith('#'): continue
                if line[0] not in ' \t':
                    pat = ''.join('[^/]+' if p.startswith(':') else '.*' if p == '*' else re.escape(p) for p in re.split(r'(:[a-z]+|\*)', line.strip()) if p)
                    cur = [re.compile(pat + '$'), []]; rules.append(cur)
                elif line.strip().startswith('Cache-Control:'): cur[1].append(line.split(':', 1)[1].strip())
        cache = lambda path: [v for rx, vs in rules if rx.match(path) for v in vs]
        for room in ('lobby', 'about', 'comms'):
            self.assertEqual(cache(f'/assets/{room}/room.head.json'), cache(f'/assets/{room}/room.glb'))
            self.assertEqual(cache(f'/assets/{room}/room.head.json'), ['public, max-age=31536000, immutable'])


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
        r = subprocess.run(['node', '--input-type=module', '-e', self.JS.replace('FILE', 'file://' + os.path.abspath(js))], capture_output=True, text=True)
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
        js = self.JS.replace('@SMALL@', 'file://' + os.path.join(root, 'src', 'engine', 'ktx2small.js')).replace('@BASIS@', os.path.join(root, 'public', 'vendor', 'basis')).replace('@FIX@', fix)
        r = subprocess.run(['node', '--input-type=module', '-e', js, json.dumps(cuts)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        out = json.loads(r.stdout)
        for name, res in out.items():
            for key in ('levels', 'dfd', 'kvd', 'end', 'transcoded'): self.assertTrue(res[key], (name, key))
        self.assertTrue(out['uastc.ktx2']['aligned'])
        self.assertTrue(out['etc1s.ktx2']['sgdTail'])


if __name__ == '__main__':
    unittest.main()
