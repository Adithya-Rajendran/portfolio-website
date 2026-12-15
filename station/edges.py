# Vector plans and longitudinal sections cut from the room geometry.
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import numpy as np
import shapely

from model import ROOT, ROOMS

sys.path.insert(0, str(ROOT / 'tools'))
import geomcheck

VERSION = '8'
PLAN_CUT = 1.45
SIDE_CUT = .025
PIXELS = 69


def triangles(file):
    gltf, buf = geomcheck.read(file)
    parts = []
    def visit(index, transform):
        node = gltf['nodes'][index]
        world = transform @ np.array(geomcheck.matrix(node))
        if 'mesh' in node:
            for primitive in gltf['meshes'][node['mesh']]['primitives']:
                if primitive.get('mode', 4) != 4:
                    continue
                v = np.array(geomcheck.values(gltf, buf, primitive['attributes']['POSITION']))
                points = v @ world[:3, :3].T + world[:3, 3]
                faces = np.array(geomcheck.values(gltf, buf, primitive['indices'])).reshape(-1, 3)
                parts.append(points[faces] * (1, 1, -1))
        for i in node.get('children', []):
            visit(i, world)
    for i in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
        visit(i, np.eye(4))
    return np.concatenate(parts)[:, :, (0, 2, 1)]


def rasterize(tris, width, height):
    zbuffer = np.full((height, width), -np.inf, dtype='float32')
    low = np.ceil(tris[:, :, :2].min(axis=1)).astype('int32')
    high = np.floor(tris[:, :, :2].max(axis=1)).astype('int32')
    dist = high-low+1
    sides = tris[:, 1:, :] - tris[:, :1, :]
    normals = np.cross(sides[:, 0], sides[:, 1])
    valid = (np.abs(normals[:, 2]) > .00001) & (dist.min(axis=1) > 0)
    sizes = np.ceil(np.log2(dist[valid])).astype('int32') @ np.array([1, 20])
    which = np.flatnonzero(valid)
    order = np.argsort(sizes)
    values, gaps, lengths = np.unique(sizes[order], return_index=True, return_counts=True)
    for key, start, count in zip(values, gaps, lengths):
        sub = which[order[start:start+count]]
        nx, ny = dist[sub].max(axis=0)
        step = max(1, 390000//(nx*ny))
        x0 = np.arange(nx).reshape(1, 1, -1)
        y0 = np.arange(ny).reshape(1, -1, 1)
        for i in range(0, count, step):
            pick = sub[i:i+step]
            p = tris[pick, 0, :]
            x = x0+low[pick, 0, None, None]
            y = y0+low[pick, 1, None, None]
            dx = x-p[:, 0, None, None]
            dy = y-p[:, 1, None, None]
            a, b = sides[pick].transpose(1, 2, 0)[:, :, :, None, None]
            scale = 1/normals[pick, 2, None, None]
            u = (dx*b[1]-dy*b[0])*scale
            v = (dy*a[0]-dx*a[1])*scale
            z = p[:, 2, None, None] + u*a[2] + v*b[2]
            t, row, col = np.where((v >= 0) & (u >= 0) & (u+v <= 1) & (z <= 0))
            np.maximum.at(zbuffer, (y[t, row, 0], x[t, 0, col]), z[t, row, col])
    return zbuffer


def sharp(tris):
    ids = np.unique(np.round(tris.reshape(-1, 3) * 2000).astype('int32'), axis=0, return_inverse=True)[1].reshape(-1, 3)
    normals = np.cross(tris[:, 1]-tris[:, 0], tris[:, 2]-tris[:, 0])
    normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1, keepdims=True))
    a = np.array([0, 1, 2])
    b = np.array([1, 2, 0])
    first, last = np.minimum(ids[:, a], ids[:, b]), np.maximum(ids[:, a], ids[:, b])
    keys = (first.astype('int64') << 32 | last).ravel()
    sort = np.argsort(keys)
    starts, lengths = np.unique(keys[sort], return_index=True, return_counts=True)[1:]
    p = sort[starts]
    q = sort[starts+lengths-1]
    cosine = (normals[p//3]*normals[q//3]).sum(axis=1)
    edge = p[(lengths != 2) | (np.abs(cosine) < math.cos(math.radians(28)))]
    i, j = edge//3, edge%3
    segment = np.stack([tris[i, j], tris[i, (j+1)%3]], axis=1)
    segment = segment[(segment[:, :, 2].min(axis=1) < 0) & (np.linalg.norm(segment[:, 1, :2]-segment[:, 0, :2], axis=1) >= .034)]
    for k in (0, 1):
        sel = segment[:, k, 2] > 0
        m, n = segment[sel, k], segment[sel, 1-k]
        segment[sel, k] = m+(n-m)*(m[:, 2:]/(m[:, 2:]-n[:, 2:]))
    return segment


def sliced(tris):
    both = (tris[:, :, 2] <= 0)
    t = tris[both.any(axis=1) & ~both.all(axis=1)]
    u = t[:, (1, 2, 0)]
    i, j = np.where((t[:, :, 2] <= 0) != (u[:, :, 2] <= 0))
    m, n = t[i, j, :], u[i, j, :]
    p = m+(n-m)*(m[:, 2:]/(m[:, 2:]-n[:, 2:]))
    return p.reshape(-1, 2, 3)[:, :, :2]


def project(tris, seg):
    corner = tris[:, :, :2].min(axis=(0, 1))
    p = tris.copy()
    p[:, :, :2] = (p[:, :, :2]-corner)*PIXELS+3
    w, h = np.ceil(p[:, :, :2].max(axis=(0, 1))).astype('int32')+4
    depth = rasterize(p, w, h)
    delta = seg[:, 1]-seg[:, 0]
    steps = np.ceil(np.linalg.norm(delta[:, :2], axis=1)*PIXELS).astype('int32').clip(min=1)
    end = np.cumsum(steps+1)
    start = end-steps-1
    i = np.repeat(np.arange(len(seg)), steps+1)
    t = (np.arange(len(i))-start[i])/steps[i]
    points = seg[i, 0]+t[:, None]*delta[i]
    x, y = np.floor((points[:, :2]-corner)*PIXELS+3).astype('int32').T
    nearest = np.minimum.reduce([depth[y, x], depth[y+1, x], depth[y, x+1], depth[y+1, x+1]])
    visible = nearest < points[:, 2]+.018
    edge0 = np.flatnonzero(visible & ((np.arange(len(i)) == start[i]) | ~np.roll(visible, 1)))
    edge1 = np.flatnonzero(visible & ((np.arange(len(i)) == end[i]-1) | ~np.roll(visible, -1)))
    sel = edge1-edge0 >= 1
    return np.stack([points[edge0[sel], :2], points[edge1[sel], :2]], axis=1)


def join(seg, least):
    p = np.round(seg, 3)
    order = (p[:, 0, 0] > p[:, 1, 0]) | ((p[:, 0, 0] == p[:, 1, 0]) & (p[:, 0, 1] > p[:, 1, 1]))
    p[order] = p[order, ::-1]
    p = np.unique(p, axis=0)
    p = p[np.any(p[:, 0] != p[:, 1], axis=1)]
    merged = shapely.line_merge(shapely.multilinestrings(shapely.linestrings(p)))
    curves = shapely.get_parts(merged)
    curves = shapely.simplify(curves[shapely.length(curves) >= least], .011)
    return [shapely.get_coordinates(line).tolist() for line in curves]


def view(pts, axes, cut):
    p = pts[:, :, axes]
    p[:, :, 2] -= cut
    p = p[p[:, :, 2].min(axis=1) < 0]
    inside = sliced(p)
    visible = project(p, sharp(p))
    return {'cut': join(inside, .035), 'edges': join(visible, .079)}


def room(name, directory):
    file = ROOT / 'assets-src' / name / 'room.glb'
    key = hashlib.sha256(file.read_bytes()).hexdigest()[:16]
    out = directory / f'{name}-{VERSION}-{key}.json'
    directory.mkdir(parents=True, exist_ok=True)
    if out.is_file():
        return json.loads(out.read_text(encoding='utf-8'))
    pts = triangles(file)
    result = {'plan': view(pts, (0, 1, 2), PLAN_CUT), 'side': view(pts, (1, 2, 0), SIDE_CUT)}
    out.write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
    return result


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('directory', type=Path)
    cli.add_argument('rooms', nargs='*')
    args = cli.parse_args()
    for name in args.rooms or ROOMS.keys():
        data = room(name, args.directory)
        print(name, {k: {j: len(q) for j, q in v.items()} for k, v in data.items()}, flush=True)
