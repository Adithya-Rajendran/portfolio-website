# Named STEP envelope assembly, parts schedule and exchange checks for the station study.
from __future__ import annotations

import csv
import io
import math
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_GTransform
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakeSphere
from OCP.Bnd import Bnd_Box
from OCP.IFSelect import IFSelect_RetDone
from OCP.Interface import Interface_Static
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_DocumentTool
from OCP.gp import gp_GTrsf, gp_Mat, gp_Pnt, gp_Trsf, gp_XYZ

from assembly import Part, X, Y, delta, parts, scale
from model import CONFIG, OUT, geometry

FINISH = {'porcelain': (0.82, 0.87, 0.88), 'alloy': (0.42, 0.50, 0.57), 'graphite': (0.06, 0.09, 0.12),
          'amber': (0.97, 0.27, 0.05), 'gold': (0.78, 0.47, 0.13), 'cells': (0.03, 0.09, 0.22), 'ceramic': (0.65, 0.78, 0.89)}
UNIT = 1000


def cross(a, b):
    x, y, z = a
    i, j, k = b
    return y*k-z*j, z*i-x*k, x*j-y*i


def normalize(a):
    return scale(a, 1 / math.hypot(*a))


def pose(part):
    if part.shape == 'box':
        a, b, c = part.axes
    else:
        c = part.b if part.shape == 'head' else normalize(delta(part.a, part.b))
        a = normalize(cross(Y if abs(c[0]) > .8 else X, c))
        b = cross(c, a)
    matrix = gp_Trsf()
    matrix.SetValues(*(value for row in zip(a, b, c, scale(part.a, UNIT)) for value in row))
    return TopLoc_Location(matrix)


def body(kind, dims):
    a, b, *other = (d * UNIT for d in dims)
    if kind == 'box':
        c = other[0]
        return BRepPrimAPI_MakeBox(gp_Pnt(-a/2, -b/2, -c/2), a, b, c).Shape()
    if kind == 'head':
        hemi = BRepPrimAPI_MakeSphere(a, 0, math.pi/2).Shape()
        transform = gp_GTrsf(gp_Mat(1, 0, 0, 0, 1, 0, 0, 0, b/a), gp_XYZ(0, 0, 0))
        return BRepBuilderAPI_GTransform(hemi, transform, True).Shape()
    length = other[0]
    solid = BRepPrimAPI_MakeCylinder(a, length).Shape()
    return BRepAlgoAPI_Cut(solid, BRepPrimAPI_MakeCylinder(b, length).Shape()).Shape() if b else solid


def dimensions(p: Part):
    return p.sizes + ((round(math.dist(p.a, p.b), 8),) if p.shape in ('rod', 'tube') else ())


def label(target, name):
    TDataStd_Name.Set_s(target, TCollection_ExtendedString(name))
    return target


def make_step(file):
    doc = TDocStd_Document(TCollection_ExtendedString('XmlXCAF'))
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    top = label(shapes.NewShape(), 'Arcadia Station - design envelopes only')
    groups, cache = {}, {}
    schedule = io.StringIO()
    writer = csv.writer(schedule, lineterminator='\n')
    writer.writerow(['ID', 'System', 'Item', 'Shape', 'Display finish', 'Local origin X (m)', 'Y (m)', 'Z (m)',
                     'Dimensions (m): box local XYZ / cylinder OD radius, ID radius and length / head radius and depth'])
    for i, part in enumerate(parts(), 1):
        if part.group not in groups:
            groups[part.group] = label(shapes.NewShape(), part.group)
            label(shapes.AddComponent(top, groups[part.group], TopLoc_Location()), part.group)
        dims = dimensions(part)
        key = part.shape, part.finish, dims
        if key not in cache:
            solid = body(part.shape, dims)
            if not BRepCheck_Analyzer(solid).IsValid():
                raise RuntimeError(f'Invalid solid {key}')
            desc = ' x '.join(f'{n:.4f}' for n in dims)
            marker = label(shapes.AddShape(solid, False), f'{part.finish} {part.shape} {desc} m')
            colors.SetColor(marker, Quantity_Color(*FINISH[part.finish], Quantity_TOC_RGB), XCAFDoc_ColorGen)
            cache[key] = marker
        ident = f'ARC-{i:04}'
        label(shapes.AddComponent(groups[part.group], cache[key], pose(part)), ident + ' ' + part.name)
        writer.writerow([ident, part.group, part.name, part.shape, part.finish, *[f'{v:.4f}' for v in part.a],
                         ' x '.join(f'{d:.5f}' for d in dims)])
    shapes.UpdateAssemblies()
    step = STEPCAFControl_Writer()
    step.SetNameMode(True)
    step.SetColorMode(True)
    Interface_Static.SetCVal_s('write.step.schema', 'AP214IS')
    Interface_Static.SetCVal_s('write.step.unit', 'MM')
    if not step.Transfer(doc) or step.Write(str(file)) != IFSelect_RetDone:
        raise RuntimeError('STEP writer failed')
    print('Assemblies', len(groups), 'unique shapes', len(cache))
    return schedule.getvalue().encode()


def inspect(path):
    reader = STEPControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_RetDone or reader.TransferRoots() < 1:
        raise RuntimeError('STEP exchange failed')
    result = reader.OneShape()
    solids = TopExp_Explorer(result, TopAbs_SOLID)
    count = 0
    while solids.More():
        count += 1
        solids.Next()
    if count != len(list(parts())):
        raise ValueError(f'Expected {len(list(parts()))} solids but imported {count}')
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(result, box, False, False)
    bounds = [c / UNIT for point in (box.CornerMin(), box.CornerMax()) for c in (point.X(), point.Y(), point.Z())]
    width, diameter = geometry()['axialLength'], geometry()['rimDiameter']
    extents = [bounds[i+3] - bounds[i] for i in range(3)]
    if any(abs(d - t) > .02 for d, t in zip(extents, (width, diameter, diameter))):
        raise ValueError(f'Unexpected station extents {extents}')
    print('Verified solids', count, 'extents (m)', extents)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    name = 'arcadia-' + CONFIG['issue'].lower()
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / (name + '.step')
        schedule = make_step(path)
        raw = path.read_bytes()
        data = re.sub(rb"FILE_NAME\(.*?\);", ("FILE_NAME('Arcadia concept envelopes in millimetres','" + CONFIG['issued']
                      + "T00:00:00',('Arcadia'),('Independent study'),'Open CASCADE','Arcadia','Study only');").encode(),
                      raw, count=1, flags=re.DOTALL)
        path.write_bytes(data)
        inspect(path)
        with ZipFile(OUT / (name + '-cad.zip'), 'w') as package:
            for filename, content in [(path.name, data), (name + '-parts.csv', schedule)]:
                member = ZipInfo(filename, tuple(map(int, CONFIG['issued'].split('-'))) + (0, 0, 0))
                package.writestr(member, content, compress_type=ZIP_DEFLATED, compresslevel=9)
        print('STEP bytes', len(data), 'schedule bytes', len(schedule))


if __name__ == '__main__':
    main()
