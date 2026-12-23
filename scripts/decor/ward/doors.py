# Doors and their frames. A leaf has its hinge at the origin and extends toward
# +X; a frame is centred on its opening, half inside and half outside y = 0.
import bmesh, math
from mathutils import Vector, geometry, noise
from mathutils.bvhtree import BVHTree
import forge as f
import parts as P
from parts import Prop, rnd

WALL = 0.3


def pierced(slot, x0, z0, w, h, t, holes, cell=0.16, margin=0.030, faces=(-1, 1)):
    """Thick sheet with openings, cut on a regular grid: the long slivers of a
    plain triangulation draw straight lines in the shading. `faces` tells
    which sides show (-1 toward -Y)."""
    boxes = [(min(x for x, _ in q) - margin, min(z for _, z in q) - margin, max(x for x, _ in q) + margin, max(z for _, z in q) + margin) for q in holes]

    def lines(lo, hi, cuts):
        at = sorted({round(v, 5) for v in (lo, hi, *cuts)})
        return [a + (b - a) * i / n for a, b in zip(at, at[1:]) for n in [math.ceil((b - a) / cell)] for i in range(n)] + [hi]
    xs = lines(x0, x0 + w, [b[i] for b in boxes for i in (0, 2)])
    zs = lines(z0, z0 + h, [b[i] for b in boxes for i in (1, 3)])
    bm, seen = bmesh.new(), {}

    def at(x, z, s):
        key = (round(x, 5), round(z, 5), s)
        if key not in seen:
            seen[key] = bm.verts.new((x, s * t / 2, z))
        return seen[key]
    flat = []
    for xa, xb in zip(xs, xs[1:]):
        for za, zb in zip(zs, zs[1:]):
            c = ((xa + xb) / 2, (za + zb) / 2)
            if not any(b[0] < c[0] < b[2] and b[1] < c[1] < b[3] for b in boxes):
                flat.append(((xa, za), (xb, za), (xb, zb), (xa, zb)))
    for q, (xa, za, xb, zb) in zip(holes, boxes):
        across, up = [x for x in xs if xa - 1e-6 < x < xb + 1e-6], [z for z in zs if za - 1e-6 < z < zb + 1e-6]
        edge = [(x, za) for x in across] + [(xb, z) for z in up[1:]] + [(x, zb) for x in across[-2::-1]] + [(xa, z) for z in up[-2:0:-1]]
        ring = edge + list(q)
        flat += [tuple(ring[i] for i in tri) for tri in geometry.tessellate_polygon([[Vector((x, z, 0)) for x, z in loop] for loop in (edge, q)])]
    border = {}
    for face in flat:
        for a, b in zip(face, face[1:] + face[:1]):
            key = frozenset((tuple(round(v, 5) for v in a), tuple(round(v, 5) for v in b)))
            border.setdefault(key, []).append((a, b))
        for s in faces:
            bm.faces.new([at(x, z, s) for x, z in face])
    for sides in border.values():
        if len(sides) == 1:
            a, b = sides[0]
            bm.faces.new((at(*a, -1), at(*b, -1), at(*b, 1), at(*a, 1)))
    ob = P.grain_uv(f.from_bm(bm, "sheet", P.M(slot), 40), 2)
    return ob if len(faces) == 2 else P.outward(ob, (0, faces[0], 0))


def swing_leaf(p, skin="plastic.green", glass=True):
    """Double-action leaf: laminate on a wooden core, porthole, steel plates."""
    w, h, t = 0.988, 2.135, 0.040
    x0, z0 = 0.008, 0.012
    port, r = (0.52, 1.50), 0.185
    outline = [(x0, z0), (x0 + w, z0), (x0 + w, z0 + h), (x0, z0 + h)]
    # Laminate, lipping of bare wood around it; the bottom edge is eaten away.
    core = p.plate("wood", outline, t - 0.004, b=0.003, holes=[P.disc(r, 16, port)])
    for s in (-1, 1):
        laminate = pierced(skin, x0 + 0.006, z0 + 0.004, w - 0.012, h - 0.010, 0.0025, [P.disc(r + 0.008, 16, port)], 0.28, faces=(s,))
        P.warp(laminate, lambda v: v + Vector((0, 0, max(0, 0.026 - 0.030 * v.x, (v.x - 0.94) * 0.9))) if v.z < z0 + 0.02 else v)
        p.add(f.place(laminate, (0, s * (t / 2 - 0.001), 0)))
        # Kick plate, push plate, bumper rail worn by the trolleys.
        kick = p.box("steel", (w - 0.07, 0.0018, 0.30), (x0 + w / 2, s * (t / 2 + 0.001), 0.20), b=0.0006, segments=1, cell=0.32)
        P.dent(kick, (rnd(0.3, 0.8), s * t / 2, rnd(0.1, 0.3)), 0.2, (0, s * 0.005, 0))
        p.box("steel", (0.09, 0.0018, 0.34), (x0 + w - 0.09, s * (t / 2 + 0.001), 1.12), b=0.0006, segments=1)
        p.box("rubber", (w - 0.02, 0.014, 0.10), (x0 + w / 2, s * (t / 2 + 0.006), 0.80), b=0.004)
        p.screws("steel", [(x0 + 0.05 + (w - 0.1) * i / 5, s * (t / 2 + 0.0135), 0.80) for i in range(6)], (0, s, 0), 0.006)
        p.screws("steel", [(x0 + 0.055 + (w - 0.11) * i / 5, s * (t / 2 + 0.0016), z) for i in range(6) for z in (0.066, 0.334)], (0, s, 0), 0.0042)
        p.screws("steel", [(x0 + w - 0.09 + a * 0.034, s * (t / 2 + 0.0016), 1.12 + b * 0.155) for a in (-1, 1) for b in (-1, 1)], (0, s, 0), 0.0042)
        ring = [(r + 0.030, 0), (r + 0.026, 0.007), (r + 0.004, 0.009), (r - 0.012, 0.004), (r - 0.012, -0.018)]
        p.turn("steel", ring, 28, (port[0], s * t / 2, port[1]), (-90 * s, 0, 0), 60)
        p.screws("steel", [(port[0] + (r + 0.018) * math.cos(a), s * (t / 2 + 0.008), port[1] + (r + 0.018) * math.sin(a))
                           for a in [math.tau * i / 8 for i in range(8)]], (0, s, 0), 0.0045)
    if glass:
        p.shatter("glass", P.disc(r - 0.004, 24, port), (port[0] + 0.06, port[1] - 0.05), 8, gone=(3, 6), tilt=0.8)
    # Spring hinge barrels.
    for z in (0.22, 1.92):
        p.rod("steel", 0.013, 0.16, (0.0, 0, z), sides=10)
        p.box("steel", (0.05, 0.003, 0.12), (0.03, t / 2 + 0.001, z + 0.08), b=0)
        p.box("steel", (0.05, 0.003, 0.12), (0.03, -t / 2 - 0.001, z + 0.08), b=0)
    return core


def door_swing():
    p = Prop("door-swing")
    swing_leaf(p)
    return p.done(0.35, ground=False)


def frame(p, width, height, slot, stop=False, guard=True):
    """Pressed steel lining of an opening in a 0.3 m wall, mitred corners."""
    d, lip, t = WALL / 2, 0.062, 0.014
    e = -0.005
    section = [(e, -d - t + 0.004), (e + 0.004, -d - t), (lip - 0.004, -d - t), (lip, -d - t + 0.004), (lip, -d + 0.004), (0.03, -d + 0.004),
               (0.03, d - 0.004), (lip, d - 0.004), (lip, d + t - 0.004), (lip - 0.004, d + t), (e + 0.004, d + t), (e, d + t - 0.004)]
    if stop:
        section += [(e, 0.056), (e - 0.014, 0.052), (e - 0.014, 0.028), (e, 0.024)]
    x = width / 2
    path = []
    for a, b in (((-x, 0, -0.005), (-x, 0, height)), ((-x, 0, height), (x, 0, height)), ((x, 0, height), (x, 0, -0.005))):
        a, b = Vector(a), Vector(b)
        n = max(2, round((b - a).length / 0.4))
        path += [a.lerp(b, i / n) for i in range(n)]
    path.append(Vector((x, 0, -0.005)))
    ob = p.sweep(slot, path, section, up=(-1, 0, 0), smooth=30)
    if guard:
        for s in (-1, 1):
            for y in (-1, 1):
                h = 1.15
                k = -1 if y * s < 0 else 1
                section = [(-0.008, k * -0.003), (0.05, k * -0.003), (0.05, 0.0), (-0.0045, 0.0), (-0.0045, k * 0.05), (-0.008, k * 0.05)]
                p.sweep("steel", [(s * x, y * (d + t), 0.02), (s * x, y * (d + t), h / 2), (s * x, y * (d + t), h)], section, up=(s, 0, 0), smooth=30)
    return ob


def door_frame_double():
    p = Prop("door-frame-double")
    frame(p, 2.0, 2.2, "painted.cream")
    # Closer box over the leaves, a torn cable, a number plate.
    p.box("steel", (0.30, 0.02, 0.035), (-0.55, -0.02, 2.182), b=0.003, segments=1)
    p.box("steel", (0.30, 0.02, 0.035), (0.55, -0.02, 2.182), b=0.003, segments=1)
    return p.done(0.4)


def door_frame_single():
    p = Prop("door-frame-single")
    frame(p, 0.95, 2.13, "painted.cream", stop=True)
    for z in (0.28, 1.08, 1.86):
        p.box("iron", (0.004, 0.035, 0.09), (-0.468, -0.0, z), b=0)
    p.box("brass", (0.003, 0.03, 0.12), (0.4685, 0.002, 1.02), b=0)
    return p.done(0.4)


def lever(p, at, side, slot="brass"):
    """Lever handle on its long plate; `side`: which face of the door."""
    with p.move(at):
        p.box(slot, (0.045, 0.004, 0.23), (0, side * 0.002, -0.02), b=0.0018, segments=1)
        p.rod(slot, 0.011, 0.045, (0, 0, 0.045), (-90 * side, 0, 0), 8)
        p.tube(slot, P.spline([(0, side * 0.042, 0.045), (-0.03, side * 0.048, 0.047), (-0.075, side * 0.048, 0.043), (-0.115, side * 0.040, 0.034)], 3), 0.0085, 7, scales=None, ends=True)
        p.turn("iron", [(0.0085, 0), (0.0085, 0.001), (0, 0.001)], 8, (0, side * 0.0042, -0.075), (-90 * side, 0, 0))
        p.screws(slot, [(0, side * 0.004, z) for z in (0.085, -0.125)], (0, side, 0), 0.0045)


def moulding(p, slot, x0, z0, x1, z1, y, side, w=0.022, t=0.011):
    """Quarter-round bead around a panel."""
    path = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    section = [(0, 0), (0, side * t), (w * 0.35, side * t * 0.95), (w * 0.8, side * t * 0.45), (w, 0)]
    if side > 0:
        section = section[::-1]
    p.sweep(slot, path, [(a, -b) for a, b in section], closed=True, up=(0, 0, 1), smooth=50)


def single_leaf(p, paint="painted.cream", broken=True):
    """1935 joinery: stiles, rails, two lower panels, wired glass above."""
    w, h, t, x0, z0 = 0.915, 2.085, 0.042, 0.0045, 0.012
    stile = 0.115
    zs = [(z0, 0.24), (0.86, 0.17), (z0 + h - 0.12, 0.12)]
    for x in (x0 + stile / 2, x0 + w - stile / 2):
        p.box(paint, (stile, t, h), (x, 0, z0 + h / 2), b=0.003, cell=0.3)
    for z, high in zs:
        p.box(paint, (w - 2 * stile + 0.004, t - 0.001, high), (x0 + w / 2, 0, z + high / 2), b=0.002, segments=1, long=0)
    p.box(paint, (0.10, t - 0.001, 0.62), (x0 + w / 2, 0, 0.555), b=0.002, segments=1)
    for cx in (x0 + stile + 0.146, x0 + w - stile - 0.146):
        wide = 0.292
        p.box(paint, (wide + 0.01, 0.014, 0.63), (cx, 0, 0.555), b=0, cell=0.3)
        for s in (-1, 1):
            moulding(p, paint, cx - wide / 2 + 0.001, 0.2525, cx + wide / 2 - 0.001, 0.8595, s * 0.007, s)
    gx0, gx1, gz0, gz1 = x0 + stile, x0 + w - stile, 1.03, z0 + h - 0.12
    for s in (-1, 1):
        moulding(p, paint, gx0, gz0, gx1, gz1, s * 0.004, s, 0.018, 0.012)
    # Wired glass: shards still held by the mesh, one corner punched out.
    rim = []
    corners = [(gx0, gz0), (gx1, gz0), (gx1, gz1), (gx0, gz1)]
    for (ax, az), (bx, bz) in zip(corners, corners[1:] + corners[:1]):
        rim += [(ax + (bx - ax) * i / 5, az + (bz - az) * i / 5) for i in range(5)]
    hole = Vector((gx1 - 0.17, gz0 + 0.24))
    if broken:
        p.shatter("glass", rim, hole, 9, 0.005, gone=(0, 4, 6, 7), rings=0.42, tilt=0.5)
    n = 12
    for i in range(1, n):
        x = gx0 + (gx1 - gx0) * i / n
        path = [Vector((x, 0, gz0 + (gz1 - gz0) * k / 6)) for k in range(7)]
        path = [q + Vector((0, 0.05, 0)) * max(0, 1 - (Vector((q.x, q.z)) - hole).length / 0.16) for q in path]
        p.sweep("iron", path, [(0.0005, -0.0008), (0.0005, 0.0008), (-0.0005, 0.0)], up=(0, 1, 0), caps=False)
    n = 17
    for i in range(1, n):
        z = gz0 + (gz1 - gz0) * i / n
        path = [Vector((gx0 + (gx1 - gx0) * k / 5, 0, z)) for k in range(6)]
        path = [q + Vector((0, 0.05, 0)) * max(0, 1 - (Vector((q.x, q.z)) - hole).length / 0.16) for q in path]
        p.sweep("iron", path, [(0.0005, -0.0008), (0.0005, 0.0008), (-0.0005, 0.0)], up=(0, 1, 0), caps=False)
    for s in (-1, 1):
        lever(p, (x0 + w - 0.055, s * t / 2, 0.98), s)
        p.box("steel", (w - 0.05, 0.0016, 0.20), (x0 + w / 2, s * (t / 2 + 0.0008), 0.135), b=0, long=0)
        p.screws("steel", [(x0 + 0.05 + (w - 0.1) * i / 4, s * (t / 2 + 0.0014), z) for i in range(5) for z in (0.05, 0.22)], (0, s, 0), 0.004)
    for z in (0.28, 1.08, 1.86):
        p.rod("iron", 0.0085, 0.10, (0, -t / 2 - 0.004, z - 0.05), sides=8)
        p.ball("iron", 0.0085, (0, -t / 2 - 0.004, z + 0.052), 6)


def door_single():
    p = Prop("door-single")
    single_leaf(p)
    return p.done(0.35, ground=False)


def door_broken():
    """A swing leaf torn off its hinges, one corner propped on its own rubble."""
    p = Prop("door-broken")
    swing_leaf(p, glass=False)
    for ob in p.parts:
        # The hinge side has split: the leaf is twisted.
        P.warp(ob, lambda v: v + Vector((0, 0.035 * (v.z / 2.1) ** 2 * (1 - v.x) + 0.012 * math.sin(v.x * 3 + v.z), 0)))
        f.place(ob, (-0.5, 0, -1.07))
        f.place(ob, (0, 0, 0), (90 - 3.4, 1.2, 0))
        f.place(ob, (0, 0, 0), (0, 0, 17))
    low = min(v.co.z for ob in p.parts for v in ob.data.vertices)
    for ob in p.parts:
        f.place(ob, (0, 0, -low))
    # What it fell on: a brick on edge holds the raised end, another lies flat.
    under = BVHTree.FromPolygons([v.co.copy() for v in p.parts[0].data.vertices], [tuple(g.vertices) for g in p.parts[0].data.polygons])
    x, tall = 0.30, 0.105
    y = next(y for y in (-0.2 - 0.01 * i for i in range(90)) if (under.ray_cast(Vector((x, y, -0.01)), Vector((0, 0, 1)))[0] or Vector()).z >= tall - 0.004)
    for at, size, a in (((x, y, tall / 2), (0.22, 0.06, tall), 24), ((x - 0.36, y + 0.03, 0.03), (0.22, 0.105, 0.06), -31)):
        p.add(f.rough(P.box("rust", size, at, (0, 0, a), b=0.006, segments=1, cell=0.06), 0.003, 20, 3))
    # Splinters where the hinges were.
    q = Vector((-0.55, 0.55, 0.06))
    for i in range(7):
        a = rnd(-40, 40)
        p.box("wood", (0.012, rnd(0.08, 0.26), 0.008), q + Vector((rnd(-0.1, 0.05), rnd(-0.35, 0.3), rnd(-0.055, -0.03))), (rnd(-8, 8), 0, a), b=0)
    for i in range(16):
        r = rnd(0.02, 0.06)
        at = (0.05 + rnd(-0.28, 0.28) - 0.55 * (i % 2), 0.45 + rnd(-0.3, 0.3) - 1.1 * (i % 3 > 0), 0.004)
        p.plate("glass", [(0, 0), (r, rnd(0, 0.01)), (r * rnd(0.3, 0.9), r * rnd(0.4, 1.1))], 0.004, at, (90, 0, rnd(0, 360)), b=0)
    for i in range(9):
        s = rnd(0.02, 0.05)
        ob = P.box("plaster", (s, s * rnd(0.6, 1), s * 0.7), (x - 0.1 + rnd(-0.3, 0.3), y + rnd(-0.16, 0.16), s * 0.3), (rnd(0, 40), rnd(0, 40), rnd(0, 90)), b=0.004, segments=1)
        p.add(ob)
    return p.done(0.4)


def cell_door():
    """Isolation cell: plate steel on a frame, hatch, spy hole, clawed inside."""
    p = Prop("cell-door")
    w, h, t, x0, z0 = 0.95, 2.085, 0.046, 0.005, 0.01
    cx = x0 + w / 2
    hatch = (cx, 1.08)
    paint = "painted.green"
    holes = [P.rrect(0.32, 0.17, 0.012, 2, hatch), P.disc(0.045, 14, (cx, 1.60))]
    body = p.add(pierced(paint, x0, z0, w, h, t, holes))
    P.dent(body, (0.62, -t / 2, 0.55), 0.26, (0, 0.012, 0))
    P.dent(body, (0.35, t / 2, 0.75), 0.30, (0, -0.013, 0))
    P.dent(body, (0.5, t / 2, 1.32), 0.2, (0, -0.007, 0))
    # Straps of thick plate around the leaf, held by domed rivets.
    for s in (-1, 1):
        y = s * (t / 2 + 0.003)
        band = 0.075
        for x in (x0 + band / 2, x0 + w - band / 2):
            p.box(paint, (band, 0.007, h - 0.004), (x, y, z0 + h / 2), b=0.002, segments=1)
        for z in (z0 + band / 2, 0.845, z0 + h - band / 2):
            p.box(paint, (w - 2 * band, 0.007, band), (cx, y, z), b=0.002, segments=1, long=0)
        rivets = [(x, y + s * 0.0034, z0 + 0.05 + (h - 0.1) * i / 11) for x in (x0 + band / 2, x0 + w - band / 2) for i in range(12)]
        rivets += [(x0 + 0.14 + (w - 0.28) * i / 5, y + s * 0.0034, z) for i in range(6) for z in (z0 + band / 2, 0.845, z0 + h - band / 2)]
        p.screws(paint, rivets, (0, s, 0), 0.0085)
    # Food hatch: frame, flap hanging open on the corridor side.
    for s in (-1, 1):
        path = [(hatch[0] + a * 0.172, s * (t / 2 + 0.002), hatch[1] + b * 0.097) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        p.sweep("steel", path, [(-0.012, -0.004), (0.012, -0.004), (0.012, 0.004), (-0.012, 0.004)], closed=True, up=(0, 0, 1), smooth=30)
    with p.move((hatch[0], -t / 2 - 0.008, hatch[1] - 0.088), (-74, 0, 0)):
        flap = p.box("steel", (0.325, 0.005, 0.178), (0, 0, 0.089), b=0.0015, segments=1, cell=0.1)
        P.dent(flap, (0.05, 0, 0.1), 0.09, (0, 0.006, 0))
        p.box("steel", (0.05, 0.016, 0.022), (0, -0.01, 0.155), b=0.003, segments=1)
    p.rod("steel", 0.006, 0.30, (hatch[0] - 0.15, -t / 2 - 0.009, hatch[1] - 0.092), (0, 90, 0), 7)
    # Spy hole: collar, thick lens and a swivelling cover.
    for s in (-1, 1):
        p.turn("steel", [(0.062, 0), (0.062, 0.008), (0.044, 0.014), (0.040, 0.004), (0.040, -0.02)], 18, (cx, s * t / 2, 1.60), (-90 * s, 0, 0), 50)
    p.turn("glass", [(0, -0.004), (0.041, -0.004), (0.041, 0.004), (0, 0.006)], 14, (cx, 0, 1.60), (90, 0, 0))
    with p.move((cx, -t / 2 - 0.017, 1.665), (0, 38, 0)):
        p.plate("steel", P.disc(0.05, 14, (0, -0.062)) + [], 0.003, b=0)
        p.box("steel", (0.016, 0.004, 0.06), (0, 0, -0.02), b=0)
        p.rod("steel", 0.009, 0.008, (0, 0.002, 0), (90, 0, 0), 8)
    # Two draw bolts and the lock case, corridor side.
    for z in (0.42, 1.80):
        p.box("iron", (0.20, 0.012, 0.075), (x0 + w - 0.13, -t / 2 - 0.012, z), b=0.003, segments=1)
        p.rod("steel", 0.011, 0.25, (x0 + w - 0.245, -t / 2 - 0.032, z), (0, 90, 0), 10)
        for dx in (-0.2, -0.07):
            p.box("iron", (0.028, 0.034, 0.046), (x0 + w + dx, -t / 2 - 0.028, z), b=0.004, segments=1)
        p.tube("steel", [(x0 + w - 0.15, -t / 2 - 0.036, z), (x0 + w - 0.15, -t / 2 - 0.075, z), (x0 + w - 0.15, -t / 2 - 0.085, z - 0.05)], 0.007, 6, bend=0.012, steps=2, ends=True)
    p.box("iron", (0.15, 0.034, 0.20), (x0 + w - 0.10, -t / 2 - 0.022, 1.08), b=0.005)
    p.turn("brass", [(0.019, 0), (0.017, 0.004), (0, 0.004)], 12, (x0 + w - 0.10, -t / 2 - 0.039, 1.05), (90, 0, 0))
    p.box("rubber", (0.005, 0.002, 0.018), (x0 + w - 0.10, -t / 2 - 0.0435, 1.047), b=0)
    p.tube("steel", [(x0 + w - 0.10, -t / 2 - 0.036, 1.13), (x0 + w - 0.10, -t / 2 - 0.08, 1.13), (x0 + w - 0.21, -t / 2 - 0.08, 1.125)], 0.009, 7, bend=0.015, steps=3, ends=True)
    # Scratches: grooves ploughed through the paint, on the cell side, clear of
    # the openings; the last ones were made from the floor.
    for group, (gx, gz, reach, lean) in enumerate(((0.12, 1.58, 0.44, 0.05), (0.72, 1.74, 0.50, -0.04), (0.69, 1.24, 0.34, 0.10), (0.36, 1.49, 0.24, 0.03), (0.13, 1.17, 0.30, 0.12), (0.45, 0.74, 0.42, -0.10))):
        for i in range(4):
            x, length = gx + i * 0.019 + rnd(-0.003, 0.003), reach * rnd(0.8, 1.05) * (1 - 0.18 * abs(i - 1.4))
            path = [Vector((x + lean * length * k + 0.004 * noise.noise(Vector((x * 40, k * 3, group))), t / 2 + 0.0006, gz - length * k)) for k in (0, 0.3, 0.65, 1)]
            p.sweep("steel", path, [(0.0009, 0), (0, 0.0017), (0, -0.0017)], up=(0, 1, 0), scales=[0.2, 1, 0.8, 0.15], caps=False)
    for z in (0.30, 1.04, 1.80):
        p.rod("iron", 0.016, 0.17, (-0.004, -t / 2 - 0.006, z - 0.085), sides=10)
        p.box(paint, (0.13, 0.008, 0.09), (0.07, -t / 2 - 0.009, z), b=0.003, segments=1)
    return p.done(0.35, ground=False)


def cell_frame():
    """Steel channel frame of a cell door, set in 0.3 m of masonry."""
    p = Prop("cell-frame")
    x, h, d = 0.48, 2.11, WALL / 2
    section = [(-0.004, -d - 0.006), (0.09, -d - 0.006), (0.09, -d + 0.003), (0.02, -d + 0.003), (0.02, d - 0.003), (0.09, d - 0.003), (0.09, d + 0.006),
               (-0.004, d + 0.006), (-0.004, 0.056), (-0.030, 0.056), (-0.030, 0.028), (-0.004, 0.028)]
    path = [(-x, 0, -0.005), (-x, 0, 0.7), (-x, 0, 1.4), (-x, 0, h), (0, 0, h), (x, 0, h), (x, 0, 1.4), (x, 0, 0.7), (x, 0, -0.005)]
    p.sweep("painted.dark", path, section, up=(-1, 0, 0), smooth=30)
    for s in (-1, 1):
        for y in (-1, 1):
            p.screws("iron", [(s * (x + 0.05), y * (d + 0.006), 0.14 + i * 0.44) for i in range(5)], (0, y, 0), 0.011)
    p.screws("iron", [(-0.36 + i * 0.24, y * (d + 0.006), h + 0.05) for i in range(4) for y in (-1, 1)], (0, 1, 0), 0.011)
    for z in (0.42, 1.08, 1.80):
        p.box("iron", (0.006, 0.05, 0.10), (x - 0.006, -0.03, z), b=0)
    # Threshold plate, worn hollow.
    sill = p.box("steel", (2 * x, 0.2, 0.012), (0, 0, 0.004), b=0.003, segments=1, cell=0.16, long=0)
    P.dent(sill, (0, 0, 0.01), 0.3, (0, 0, -0.005))
    return p.done(0.4)


PROPS = {"door-swing": door_swing, "door-frame-double": door_frame_double, "door-single": door_single, "door-frame-single": door_frame_single,
         "door-broken": door_broken, "cell-door": cell_door, "cell-frame": cell_frame}
