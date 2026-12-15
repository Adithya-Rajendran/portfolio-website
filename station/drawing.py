# Vector drawing primitives, dimensioning and the A2 frame.
from __future__ import annotations

import html
import math
from xml.etree import ElementTree
from functools import lru_cache

import cairocffi as cairo
import cairosvg

from model import CONFIG, ROOT

W, H = 594, 420
SVG = ElementTree.parse(ROOT / 'blender' / 'textures_dl' / 'field-folio.svg').getroot().tag[1:].split('}')[0]
PAPER = dict(paper='#ffffff', field='#f3f6f8', shade='#e0ebf0', grid='#dce4e9', light='#98aab5',
             rule='#667d8c', dull='#486273', pen='#1d3547', bold='#08192d', fore='#006674', aft='#974117',
             foreFill='#e0f3f1', aftFill='#feeedf', signal='#974117')
NIGHT = dict(paper='#07182a', field='#092137', shade='#112e46', grid='#163149', light='#325873',
             rule='#5b849f', dull='#90b4cd', pen='#bcdaef', bold='#f4f9ff', fore='#7cf4eb', aft='#ffbd76',
             foreFill='#0c414c', aftFill='#3d3029', signal='#ffbd76')
DASH = {'hidden': '2 1.3', 'centre': '10 1.6 1.7 1.6', 'phantom': '9 1.3 1.6 1.3 1.6 1.3', 'dot': '.31 1.05'}
FONT = ('DejaVu Sans', 'DejaVu Sans Mono')
CTX = cairo.Context(cairo.ImageSurface(cairo.FORMAT_A8, 2, 2))


@lru_cache(None)
def face_width(text, bold=False, mono=False):
    CTX.select_font_face(FONT[int(mono)], cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
    CTX.set_font_size(256)
    return CTX.text_extents(text)[4]/256


def n(x):
    return str(round(float(x), 2)).rstrip('0').rstrip('.')


def xy(p):
    return n(p[0])+','+n(p[1])


def dist(a, b):
    return math.hypot(b[0]-a[0], b[1]-a[1])


def at(c, radius, angle):
    a = math.radians(angle)
    return c[0] + radius*math.cos(a), c[1] - radius*math.sin(a)


def offset(p, x=0, y=0):
    return p[0]+x, p[1]+y


def pair(t):
    return f'{t:02d}'


def truncate(value, precision=2):
    return f'{value:.{precision}f}'.rstrip('0').rstrip('.')


def attr(key, value, show=True):
    return f' {key}="{value}"' if show else ''


def style(line='pen', weight=.36, fill=None, dash=None):
    fill_attr = ' fill="@'+fill+'"' if fill else ''
    stroke = f' stroke="@{line}" stroke-width="{n(weight)}"' if line else ''
    return fill_attr+stroke+attr('stroke-dasharray', DASH.get(dash, dash), dash is not None)


def segment(points):
    return 'M'+' '.join(map(xy, points))


class Drawing:
    def __init__(self, code, title, group, detail, scale, index, total):
        self.code, self.title, self.group, self.detail = code, title, group, detail
        self.scale, self.index, self.total = scale, index, total
        self.items, self.labels, self.links = [], [], []
        self.warnings = []
        self.rect(0, 0, W, H, None, fill='paper')

    def svg(self, colors=NIGHT):
        mm = colors == PAPER
        size = 'width="594mm" height="420mm"' if mm else 'width="100%"'
        text = ''.join(self.items)
        for name in sorted(colors, key=len, reverse=True):
            text = text.replace('@'+name, colors[name])
        return (f'<svg xmlns="{SVG}" {size} viewBox="0 0 {W} {H}" fill="none" stroke-linejoin="round" '
                'stroke-linecap="round" role="img" aria-labelledby="name desc">'
                f'<title id="name">AR-{self.code} / {html.escape(self.title)}</title>'
                f'<desc id="desc">{html.escape(self.detail)}. Independent concept drawing, sheet {self.index} of {self.total}.</desc>'
                + text + '</svg>\n')

    def pdf(self):
        return cairosvg.svg2pdf(bytestring=self.svg(PAPER).encode('utf-8'))

    def path(self, d, line='pen', weight=.36, fill=None, dash=None):
        if d:
            self.items.append(f'<path d="{d}"{style(line, weight, fill, dash)}/>')

    def line(self, p, q, line='pen', weight=.36, dash=None):
        self.path(segment([p, q]), line, weight, dash=dash)

    def poly(self, points, line='pen', weight=.36, dash=None, fill=None):
        self.path(segment(points), line, weight, fill, dash)

    def multi(self, lines, line='pen', weight=.26, dash=None):
        self.path(''.join(segment(p) for p in lines if len(p) > 1), line, weight, dash=dash)

    def polygon(self, points, line='pen', weight=.36, fill=None, dash=None):
        self.path(segment(points)+'Z', line, weight, fill, dash)

    def rect(self, x, y, w, h, line='pen', weight=.32, fill=None, dash=None, radius=0):
        x, y = min(x, x+w), min(y, y+h)
        corner = attr('rx', n(radius), bool(radius))
        self.items.append(f'<rect x="{n(x)}" y="{n(y)}" width="{n(abs(w))}" height="{n(abs(h))}"'
                          f'{corner}{style(line, weight, fill, dash)}/>')

    def circle(self, p, r, line='pen', weight=.35, fill=None, dash=None):
        self.items.append(f'<circle cx="{n(p[0])}" cy="{n(p[1])}" r="{n(r)}"{style(line, weight, fill, dash)}/>')

    def ellipse(self, p, rx, ry, line='pen', weight=.35, fill=None, dash=None, rot=0):
        turn = attr('transform', f'rotate({n(rot)} {n(p[0])} {n(p[1])})', rot != 0)
        self.items.append(f'<ellipse cx="{n(p[0])}" cy="{n(p[1])}" rx="{n(rx)}" ry="{n(ry)}"'
                          f'{turn}{style(line, weight, fill, dash)}/>')

    def arc(self, p, r, start, end, line='pen', weight=.32, dash=None, arrow=0):
        a, b = at(p, r, start), at(p, r, end)
        arc = f'M{xy(a)}A{n(r)},{n(r)} 0 {int(abs(end-start)>180)} {int(end<start)} {xy(b)}'
        self.path(arc, line, weight, dash=dash)
        if arrow:
            self.tip(at(p, r, end-math.copysign(.1, end-start)), b, line, arrow)

    def hatch(self, x, y, w, h, line='rule', weight=.22, pitch=2, flip=False):
        segments = []
        for k in range(1, math.ceil((w+h)/pitch)):
            c = k*pitch
            a, b = (max(0, c-h), min(c, h)), (min(c, w), max(0, c-w))
            segments.append([(x+(w-u if flip else u), y+v) for u, v in [a, b]])
        self.multi(segments, line, weight)

    def label(self, x, y, text, size=3.7, ink='pen', align='left', bold=False, mono=False, max_width=None,
              turn=0, backdrop=False, quiet=False):
        text = str(text)
        if not text:
            return
        width = face_width(text, bold, mono)*size
        if max_width is not None and width > max_width:
            size *= max_width/width
            width = max_width
        size = round(size, 2)
        if size < 2.73:
            self.warnings.append(f'Glyph size {size} in {text}')
        anchor = {'left': 'start', 'center': 'middle', 'right': 'end'}[align]
        x0 = x - {'left': 0, 'center': .5, 'right': 1}[align]*width
        if not quiet and not turn:
            bounds = (x0, y-.75*size, x0+width, y+.17*size)
            if x0 < 0 or x0+width > W or y-.8*size < 0 or y > H:
                self.warnings.append('Outside frame '+text)
            for (left, top, right, bottom), old in self.labels:
                dx = min(right, bounds[2])-max(left, x0)
                dy = min(bottom, bounds[3])-max(top, bounds[1])
                if dx > .4 and dy > .32:
                    self.warnings.append(f'Text overlap {dx:.1f} × {dy:.1f} | {old} / {text}')
            self.labels.append((bounds, text))
        if turn:
            self.items.append(f'<g transform="rotate({n(turn)} {n(x)} {n(y)})">')
        if backdrop:
            self.rect(x0-1.15, y-size*.92, width+2.3, size*1.19, None, fill='paper')
        family = FONT[int(mono)]+(', monospace' if mono else ', sans-serif')
        weight = ' font-weight="bold"' if bold else ''
        attrs = f'textLength="{n(width)}" lengthAdjust="spacingAndGlyphs"'
        self.items.append(f'<text x="{n(x)}" y="{n(y)}" font-family="{family}" font-size="{n(size)}" xml:space="preserve" '
                          f'fill="@{ink}" text-anchor="{anchor}" {attrs}{weight}>{html.escape(text)}</text>')
        if turn:
            self.items.append('</g>')

    def words(self, x, y, width, text, size=3.65, ink='pen', line=5.7, bold=False):
        for paragraph in text.split('\n'):
            current = ''
            for word in paragraph.split():
                candidate = current+' '+word if current else word
                if current and face_width(candidate, bold)*size > width:
                    self.label(x, y, current, size, ink, bold=bold)
                    y += line
                    current = word
                else:
                    current = candidate
            if current:
                self.label(x, y, current, size, ink, bold=bold, max_width=width)
            y += line
        return y

    def cross(self, p, size, ink='rule', weight=.23, dash=None):
        self.multi([(offset(p, -size), offset(p, size)), (offset(p, 0, -size), offset(p, 0, size))], ink, weight, dash)

    def grid(self, x, y, w, h, step=10):
        verticals = [[(x+step*i, y), (x+step*i, y+h)] for i in range(int(w/step)+1)]
        horizontals = [[(x, y+step*i), (x+w, y+step*i)] for i in range(int(h/step)+1)]
        self.multi(verticals+horizontals, 'grid', .15)
        for i in range(0, int(w/step)+1, 5):
            for j in range(0, int(h/step)+1, 5):
                self.cross((x+step*i, y+step*j), .81, 'light', .18)

    def tip(self, p, q, ink='fore', size=3):
        length = dist(p, q)
        if not length:
            return
        ux, uy = (p[0]-q[0])*size/length, (p[1]-q[1])*size/length
        self.polygon([q, offset(q, ux+uy*.17, uy-ux*.17), offset(q, ux-uy*.17, uy+ux*.17)], ink, .14, ink)

    def arrow(self, p, q, ink='fore', weight=.31, tip=3, dash=None):
        self.line(p, q, ink, weight, dash)
        self.tip(p, q, ink, tip)

    def dh(self, x1, x2, source, target, text, ink='fore', second=None, label_x=None, size=3.55):
        if second is None:
            second = source
        for x, y in ((x1, source), (x2, second)):
            if y == target:
                continue
            d = math.copysign(1, target-y)
            self.line((x, y+.97*d), (x, target+1.8*d), ink, .21)
        self.line((x1, target), (x2, target), ink, .23)
        if abs(x2-x1) < 10:
            for x, sign in ((x1, -1), (x2, 1)):
                self.arrow((x+sign*6, target), (x, target), ink, .25, 2.7)
        else:
            self.tip((x1, target), (x2, target), ink, 3.05)
            self.tip((x2, target), (x1, target), ink, 3.05)
        xx = (x1+x2)/2 if label_x is None else label_x
        self.label(xx, target-1.24, text, size, ink, 'center', True, True, backdrop=True)

    def dv(self, y1, y2, source, target, text, ink='fore', second=None, label_y=None, size=3.55):
        if second is None:
            second = source
        for y, x in ((y1, source), (y2, second)):
            if x == target:
                continue
            d = math.copysign(1, target-x)
            self.line((x+.97*d, y), (target+1.8*d, y), ink, .21)
        self.line((target, y1), (target, y2), ink, .23)
        if abs(y2-y1) < 10:
            for y, sign in ((y1, -1), (y2, 1)):
                self.arrow((target, y+sign*6), (target, y), ink, .25, 2.7)
        else:
            self.tip((target, y1), (target, y2), ink, 3.05)
            self.tip((target, y2), (target, y1), ink, 3.05)
        yy = (y1+y2)/2 if label_y is None else label_y
        self.label(target-1.22, yy, text, size, ink, 'center', True, True, turn=-90, backdrop=True)

    def marker(self, p, text, ink='aft', r=4.5):
        self.circle(p, r, ink, .46, 'paper')
        self.label(p[0], p[1]+1.12, text, 3.25, ink, 'center', True, True, max_width=r*1.62)

    def point(self, p, text, q, ink='aft', size=4.5):
        self.line(p, q, ink, .28)
        self.circle(p, .65, None, fill=ink)
        self.marker(q, text, ink, size)

    def leader(self, p, q, text, ink='pen', align='left', size=3.55, tail=7):
        shift = -1 if align == 'right' else 1
        end = offset(q, tail*shift)
        self.line(q, end, ink, .27)
        self.arrow(q, p, ink, .27, 2.8)
        self.label(end[0]+1.4*shift, end[1]+size*.34, text, size, ink, align, True, True, backdrop=True)

    def section(self, x, y, w, code, title, scale=None, ink='fore'):
        self.line((x, y+3.15), (x+w, y+3.15), 'rule', .28)
        self.line((x, y+3.15), (x+14, y+3.15), ink, .87)
        self.label(x, y, code, 3.8, ink, bold=True, mono=True, max_width=14)
        self.label(x+17, y, title.upper(), 4.31, 'bold', bold=True, max_width=w-(44 if scale else 17))
        if scale:
            self.label(x+w, y, scale, 3.54, 'dull', 'right', True, True, max_width=29)

    def field(self, x, y, key, value, width=60, ink='bold'):
        self.label(x, y, key.upper(), 3.12, 'dull', bold=True, mono=True, max_width=width)
        self.label(x, y+8.2, value, 6.65, ink, bold=True, mono=True, max_width=width)

    def table(self, x, y, widths, headers, rows, step=8.4, align=None, ink='fore', size=3.52):
        width = sum(widths)
        self.rect(x, y, width, step, None, fill='shade')
        self.multi([[(x, y+i*step), (x+width, y+i*step)] for i in range(len(rows)+2)], 'light', .22)
        for i, vals in enumerate([headers, *rows]):
            if not i and not headers:
                continue
            if len(vals) != len(widths):
                raise ValueError(vals)
            xx = x
            for j, (val, w) in enumerate(zip(vals, widths)):
                where = align[j] if align else 'left'
                if isinstance(val, tuple):
                    text, color = val
                else:
                    text, color = val, ('bold' if not i else ink if not j else 'pen')
                ax = {'left': xx+1.85, 'right': xx+w-1.85, 'center': xx+w/2}[where]
                self.label(ax, y+(i+.5)*step+size*.33, text, size if i else size*.94, color, where, not i or not j,
                           where == 'right' or not i, max_width=w-3.7)
                xx += w
        return y+(len(rows)+1)*step

    def bar(self, x, y, scale, meters, qty=4, ink='pen'):
        width = meters*1000/scale/qty
        for i in range(qty):
            self.rect(x+i*width, y, width, 2.15, ink, .27, ink if i%2 == 0 else 'paper')
        for i in [0, qty//2, qty]:
            text = truncate(i*meters/qty)+(' m' if i == qty else '')
            self.label(x+width*i, y-1.6, text, 3, ink, 'center', mono=True)

    def emblem(self, x, y, r):
        for i, ink in ((-1, 'aft'), (1, 'fore')):
            p = x+i*.19*r, y-.03*r*i
            self.ellipse(p, .59*r, r, ink, .67, rot=27)
        for i in range(3):
            p = at((x, y), r*.77, 72+120*i)
            self.line((x, y), p, 'bold', .68)
            self.circle(p, .96, 'bold', .25, fill='bold')
        self.circle((x, y), 1.69, 'bold', .42, fill='paper')

    def frame(self):
        self.rect(12, 12, W-24, H-24, 'pen', .54)
        for side in [1, -1]:
            y = 12 if side == 1 else H-12
            for i in range(9):
                x = 12+i*(W-24)/8
                self.line((x, y), (x, y-4.6*side), 'pen', .28)
                if i < 8:
                    self.label(x+(W-24)/16, y-5.1*side+1, str(i+1), 3.1, 'dull', 'center', mono=True)
            x = 12 if side == 1 else W-12
            for i in range(7):
                y = 12+i*(H-24)/6
                self.line((x, y), (x-4.6*side, y), 'pen', .28)
                if i < 6:
                    self.label(x-5.1*side, y+(H-24)/12+1, 'ABCDEF'[i], 3.1, 'dull', 'center', mono=True)
        y = 367
        self.line((12, y), (582, y), 'pen', .61)
        self.multi([[(x, y), (x, 408)] for x in [108, 333, 443, 516, 553]], 'rule', .31)
        self.line((333, 386), (582, 386), 'rule', .31)
        self.emblem(29, 386, 12)
        self.label(46, 385.6, 'ARCADIA', 9.65, 'bold', bold=True, max_width=58)
        self.label(46.3, 392.8, 'ORBITAL LABORATORY', 4.12, 'fore', bold=True, mono=True, max_width=57)
        self.label(115, 377, self.group.upper(), 3.76, 'fore', bold=True, mono=True, max_width=208)
        self.label(114.5, 391, self.title, 10.3, 'bold', bold=True, max_width=210)
        self.label(115, 401, self.detail, 3.84, 'pen', max_width=210)
        for x, w, top, value, base, other in [
            (338, 100, 'Project', 'Adithya Rajendran', 'Status', 'Concept / No flight approval'),
            (448, 63, 'Drawing', 'AR-'+self.code, 'First issue', CONFIG['issued']),
            (521, 27, 'Scale', self.scale, 'Units', 'm / kg'),
            (557, 21, 'Rev', CONFIG['issue'], 'A2', f'{self.index:02}/{self.total:02}')
        ]:
            self.label(x, 373, top.upper(), 3, 'dull', bold=True, mono=True, max_width=w)
            self.label(x, 382, value, 5.6, 'bold', bold=True, mono=x>400, max_width=w)
            self.label(x, 393, base.upper(), 3, 'dull', bold=True, mono=True, max_width=w)
            self.label(x, 402, other, 5.06, 'aft' if x==338 else 'pen', bold=x==338, mono=x>400, max_width=w)
        self.links.append(((12, 367, 108, 408), '000'))
