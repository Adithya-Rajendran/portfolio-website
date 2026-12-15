# The static lens texture for the bloom pass, in WebGL texture row order.
from array import array
from math import ceil, floor, sqrt
from pathlib import Path
from shutil import which
from struct import pack, unpack
from subprocess import check_output

WIDTH, HEIGHT = 512, 288
IMAGE = Path(__file__).resolve().parents[1] / 'src/engine/lens.webp'
HEADER = f'P6\n{WIDTH} {HEIGHT}\n255\n'.encode()


def single(x):
    return unpack('<f', pack('<f', x))[0]


def pixels(x0, y0, x1, y1, r):
    left, right = max(0, floor(min(x0, x1) - r)), min(WIDTH, ceil(max(x0, x1) + r))
    bottom, top = max(0, floor(min(y0, y1) - r)), min(HEIGHT, ceil(max(y0, y1) + r))
    for y in range(bottom, top):
        for x in range(left, right):
            yield (y * WIDTH + x) * 3, x + 0.5 - x0, y + 0.5 - y0


def render():
    seed = 1234567

    def rnd():
        nonlocal seed
        seed = (seed * 1103515245 + 12345) & 0xffffffff
        return seed / 4294967296

    color = array('f', [11]) * (WIDTH * HEIGHT * 3)
    for _ in range(140):
        x, y = single(rnd() * WIDTH), single(rnd() * HEIGHT)
        radius, gain = single(3 + rnd() ** 3 * 46), single(0.05 + rnd() * 0.22)
        for i, dx, dy in pixels(x, y, x, y, radius):
            d = sqrt(dx * dx + dy * dy) / radius
            if d < 1:
                alpha = gain * (1 - 0.4 * d / 0.7 if d < 0.7 else 0.6 * (1 - (d - 0.7) / 0.3))
                for j, tint in enumerate((255, 248, 236), i):
                    color[j] += (tint - color[j]) * alpha

    for _ in range(10):
        radius = single(6 + rnd() * 20) / 2
        x0, y0 = rnd() * WIDTH, rnd() * HEIGHT
        cx, cy = x0 + rnd() * 160 - 80, y0 + rnd() * 90 - 45
        x1, y1 = x0 + rnd() * 240 - 120, y0 + rnd() * 120 - 60
        ax, ay = single(x0), single(y0)
        mask = {}
        for k in range(1, 17):
            t, u = k / 16, 1 - k / 16
            bx = single(u * u * x0 + 2 * u * t * cx + t * t * x1)
            by = single(u * u * y0 + 2 * u * t * cy + t * t * y1)
            ex, ey = bx - ax, by - ay
            length2 = ex * ex + ey * ey
            for i, dx, dy in pixels(ax, ay, bx, by, radius):
                f = min(1, max(0, (dx * ex + dy * ey) / length2)) if length2 else 0
                coverage = radius - sqrt((dx - f * ex) ** 2 + (dy - f * ey) ** 2)
                if coverage > mask.get(i, 0):
                    mask[i] = min(1, coverage)
            ax, ay = bx, by
        for i, coverage in mask.items():
            for j in range(i, i + 3):
                color[j] += (255 - color[j]) * 0.06 * coverage
    return bytes(round(value) for value in color)


def tool(name):
    return which(name) or Path.home() / '.local/opt/webp/bin' / name


def decode(data):
    return check_output([tool('dwebp'), '-quiet', '-ppm', '-o', '-', '--', '-'], input=data)


if __name__ == '__main__':
    raw = HEADER + render()
    image = check_output([tool('cwebp'), '-quiet', '-z', '9', '-o', '-', '--', '-'], input=raw)
    if decode(image) != raw:
        raise SystemExit('The lens image is not lossless.')
    IMAGE.write_bytes(image)
    print(f'{IMAGE.name}: {len(image)} bytes')
