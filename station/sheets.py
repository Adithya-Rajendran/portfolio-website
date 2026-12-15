# Arcadia drawing register, vector pages and linked print set.
from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path

import pymupdf

from drawing import Drawing, H, W
from model import CONFIG, OUT, ROOMS, SLOTS
from plans import room_sheet, SCALES

INDEX = [
    ('000', 'Drawing register', 'General arrangement, interfaces, crew spaces and first-order studies', 'NTS'),
    ('101', 'General arrangement', 'Orthographic projections, overall envelope and docking axis', '1:2000'),
    ('102', 'Counter-rotating wheels', 'Station numbering, wheel phase, spoke and rim geometry', 'As shown'),
    ('103', 'Spin transfer interface', 'Transfer from the pressurized car to the radial lift', 'As shown'),
    ('104', 'Fixed spine and utilities', 'Wing positions and clearance for the wheels', 'As shown'),
    ('105', 'Pressure module', 'Common shell, service galleries, light-field wall and deck coordinates', 'As shown'),
    ('106', 'Orbital assembly sequence', 'Assembly in orbit and checks before crew entry', 'NTS'),
    *[(str(201+i), slot['id']+'   /   '+ROOMS[key]['name'], ROOMS[key]['technical']+'  •  Deck plan and longitudinal section',
       '1:'+str(SCALES[key])) for i, (key, slot) in enumerate(SLOTS.items())],
    ('301', 'Orbit and apparent gravity', 'Orbit geometry, artificial gravity and crew motion', 'NTS'),
    ('302', 'Mass and rotation', 'Mass allocation, momentum matching and load paths', 'NTS'),
    ('303', 'Electrical balance', 'Solar generation, stored energy and loss of one wing', 'NTS'),
    ('304', 'Heat and water', 'Cooling capacity, loss of one radiator and water recovery', 'NTS'),
    ('305', 'Verification register', 'Clearances, limits of the model and necessary tests', 'NTS'),
    ('306', 'Basis of the design', 'Coordinate systems, interpretation and references', 'NTS')
]
GROUPS = ['Configuration   /   Independent study', 'Arrangement   /   AR-100', 'Room installation   /   AR-200', 'Engineering study   /   AR-300']


def draw(index, cache, fits):
    code, title, detail, scale = INDEX[index]
    group = int(code[0])
    d = Drawing(code, title, GROUPS[group], detail, scale, index+1, len(INDEX))
    if group == 2:
        name = list(SLOTS)[int(code)-201]
        room_sheet(d, name, fits['roomFit'][name], cache)
    elif group == 3:
        from studies import study
        study(d, fits)
    else:
        from layout import sheet
        sheet(d, INDEX, fits, cache)
    d.frame()
    return d


def proof(pdf, target, width):
    with pymupdf.open(stream=pdf, filetype='pdf') as doc:
        page = doc[0]
        scale = width/page.rect.width
        page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False).save(target)


def merge(pages, pdfs, title='Arcadia Station / Configuration '):
    book = pymupdf.open()
    positions = {page.code: i for i, page in enumerate(pages)}
    for data in pdfs:
        with pymupdf.open(stream=data, filetype='pdf') as doc:
            book.insert_pdf(doc)
    book.set_toc([[1, 'AR-'+d.code+'     '+d.title, i+1] for i, d in enumerate(pages)])
    mm = 72/25.4
    for i, d in enumerate(pages):
        page = book[i]
        for bounds, tag in d.links:
            if tag not in positions or positions[tag] == i:
                continue
            page.insert_link({'kind': pymupdf.LINK_GOTO, 'from': pymupdf.Rect(*[v*mm for v in bounds]),
                              'page': positions[tag], 'to': pymupdf.Point(0, 0)})
    book.set_metadata({'title': title+CONFIG['issue'],
                       'subject': CONFIG['status'], 'author': 'Adithya Rajendran', 'creator': 'Arcadia drawing system'})
    result = book.tobytes(garbage=4, clean=True, deflate=True, no_new_id=True)
    book.close()
    return result


def generate(cache, review, keys, width=1600, svg=False):
    if keys and not review:
        raise ValueError('Select a proof directory for a partial run')
    fits = json.loads((OUT/'clearances.json').read_text(encoding='utf-8'))
    base = review if review else OUT
    drawings = base/'drawings'
    drawings.mkdir(exist_ok=True, parents=True)
    pages, pdfs, manifest = [], [], []
    for index, (code, title, detail, scale) in enumerate(INDEX):
        if keys and code not in keys:
            continue
        d = draw(index, cache, fits)
        for message in d.warnings:
            print(code, message, flush=True)
        source = d.svg()
        file = drawings/('ar-'+code+'.svg')
        file.write_text(source, encoding='utf-8')
        pages.append(d)
        pdfs.append(d.pdf())
        manifest.append(dict(code=code, title=title, detail=detail, group=GROUPS[int(code[0])], scale=scale,
                             sheet=index+1, bytes=file.stat().st_size))
        if review:
            proof(pdfs[-1], base/(code+'.png'), width)
            if svg:
                import cairosvg
                cairosvg.svg2png(bytestring=source.encode('utf-8'), write_to=str(base/(code+'-screen.png')),
                                 output_width=width, output_height=round(width*H/W))
        print(code, len(d.labels), 'labels', len(d.warnings), 'warnings', file.stat().st_size, 'bytes', flush=True)
    if not pages:
        raise ValueError('No drawing selected')
    pdf = merge(pages, pdfs)
    output = base/'arcadia-a.pdf'
    output.write_bytes(pdf)
    (base/'drawings.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(len(pages), 'sheets', len(pdf), 'bytes', flush=True)
    if any(d.warnings for d in pages) and not review:
        raise ValueError('Inspect drawing warnings')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--proof', type=Path)
    parser.add_argument('--width', type=int, default=1650)
    parser.add_argument('--screen', action='store_true')
    parser.add_argument('drawings', nargs='*')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as cache:
        generate(args.cache or Path(cache), args.proof, args.drawings, args.width, args.screen)
