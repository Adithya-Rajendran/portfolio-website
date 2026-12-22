# Compare the JS plan and byte fixture with the original, digest-pinned Python production planner.
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys
import tempfile
import textwrap

ROOMS = ['lobby', 'projects', 'writing', 'about', 'experience', 'comms']


def sha(data):
    return hashlib.sha256(data).hexdigest()


def parts(code):
    def fixed(start, end, expected):
        i = code.index(start)
        content = code[i:code.index(end, i)]
        if sha(content.encode()) != expected:
            raise ValueError('Unreviewed packing code in ' + start)
        return content

    stream = fixed('BUNDLE_SIZE =', 'def run(',
                   '6541006a14170aece4ea9e639c95fe6ad9e4fd814dac01dfffec6a2a55765326')
    pack = fixed('def pack(room):', 'def texture_codec(',
                 '052f54e4605b2ed67d363dbd4f34c3e062bd5d846e39b4f0cc7f122c93685855')
    needed = textwrap.dedent(pack[pack.index('    needed ='):pack.index('    for n in sorted(needed):')])
    return stream + '\n' + pack[pack.index('def plan('):], needed


def fixture(index):
    data = bytearray(400 + 13 * 16)
    data[:12] = b'\xabKTX 20\xbb\r\n\x1a\n'
    struct.pack_into('<II', data, 20, 4096, 4096)
    struct.pack_into('<II', data, 36, 1, 13)
    for i in range(13):
        at = 400 + (12 - i) * 16
        struct.pack_into('<QQQ', data, 80 + 24 * i, at, 16, 16)
        data[at:at + 2] = bytes((index, i))
    return data


def reproduce(inputs, room, folder):
    functions, needed = parts(inputs['tools/pack.py'])
    original = inputs['assets-src/' + room + '/scene.json']
    probe = inputs['assets-src/' + room + '/probe.json']
    (folder / 'probe.json').write_text(probe, encoding='utf8')
    namespace = dict(json=json, os=os, re=re, struct=struct, sys=sys,
                     room=room, info=json.loads(original), src=str(folder))
    exec(functions, namespace)
    exec(needed, namespace)
    jobs, layers = namespace['plan'](room, namespace['needed'])
    for i, name in enumerate(sorted(jobs)):
        if not re.fullmatch(r'[A-Za-z0-9_]+', name):
            raise ValueError('Invalid texture key')
        (folder / (name + '.ktx2')).write_bytes(fixture(i + 1))
    index = namespace['stream_pack'](str(folder), jobs, room)
    count = 1 + max(entry[0] for entry in index.values())
    digests = [sha((folder / f'stream-{i}.ktx2').read_bytes()) for i in range(count)]
    data = json.dumps([sorted(index.items()), digests], separators=(',', ':')).encode()
    return dict(name=room, jobs=sorted(jobs), layers=layers, probeSlices=len(jobs['probe_c'][1]),
                indexDigest=sha(data), streams=count, spans=len(index))


def check(folder):
    page = (folder / 'source.html').read_text(encoding='utf8')
    raw = page.split('<script type="application/json" id="inputs">', 1)[1].split('</script>', 1)[0]
    snapshot = json.loads(raw)
    inputs = snapshot['primary']
    combined = inputs | snapshot['changes']
    if parts(inputs['tools/pack.py']) != parts(combined['tools/pack.py']):
        raise ValueError('Different packing functions across commits')
    results = json.loads((folder / 'results.json').read_bytes())
    expected = next(t['facts']['plans'] for t in results['theories'] if t['id'] == 'texture-manifests')
    plans = []
    for room in ROOMS:
        with tempfile.TemporaryDirectory(dir=folder) as temp:
            plans.append(reproduce(inputs, room, Path(temp)))
    if plans != expected:
        raise ValueError('The Python plan differs from the JavaScript texture replay')
    print('Original packing functions matched', sum(len(p['jobs']) for p in plans),
          'jobs and', sum(p['spans'] for p in plans), 'byte spans in', len(plans), 'rooms.')


if __name__ == '__main__':
    check(Path(sys.argv[1]).resolve())
