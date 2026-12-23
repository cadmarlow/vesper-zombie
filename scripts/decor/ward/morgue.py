# Morgue, body bags, isolation cells.
import math, random
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import bits as B
from parts import Prop, rnd

# Refrigerated drawers: pitch of the cells, centre of the lowest row.
CELL_W, CELL_H, FIRST, FRONT = 0.735, 0.675, 0.455, -0.39


def cold_door(p, number, w=0.675, h=0.605, t=0.062, dents=1, slot="ceramic.white", shut=True):
    """Insulated door seen from outside, hinge at x = 0, facing -y."""
    skin = P.box(slot, (w, t, h), b=0.018, segments=2, cell=0.17 if dents else 0)
    for _ in range(dents):
        P.dent(skin, (rnd(-0.22, 0.22), -t / 2, rnd(-0.22, 0.2)), rnd(0.12, 0.2), (0, rnd(0.008, 0.016), 0))
    p.add(f.place(skin, (w / 2, 0, 0)))
    p.box("rubber", (w - 0.035, 0.016, h - 0.035), (w / 2, t / 2 + 0.006, 0), b=0 if shut else 0.006, segments=1)
    y = -t / 2
    # Raised pressed frame, strap hinges, latch.
    path = [(w / 2 - 0.27, y, -0.235), (w / 2 + 0.27, y, -0.235), (w / 2 + 0.27, y, 0.235), (w / 2 - 0.27, y, 0.235)]
    p.sweep(slot, path, [(-0.007, 0.002), (0.007, 0.002), (0.004, -0.004), (-0.004, -0.004)], closed=True, up=(0, 0, 1), smooth=70)
    for z in (-0.19, 0.19):
        p.plate("steel", [(-0.035, -0.027), (0.03, -0.030), (0.185, -0.012), (0.185, 0.012), (0.03, 0.030), (-0.035, 0.027)], 0.010, (0.0, y - 0.004, z), b=0.002)
        p.rod("steel", 0.013, 0.085, (-0.030, y - 0.002, z - 0.0425), sides=8, b=0)
        p.screws("steel", [(q, y - 0.009, z) for q in (0.04, 0.14)], (0, -1, 0), 0.0065)
    with p.move((w - 0.06, y, 0)):
        p.box("steel", (0.075, 0.022, 0.15), (0, -0.008, 0), b=0.005, segments=1)
        p.box("steel", (0.10, 0.018, 0.035), (0.045, -0.010, 0), b=0)
        p.tube("steel", [(0, -0.018, 0.030), (-0.003, -0.054, 0.018), (-0.010, -0.064, -0.045), (-0.016, -0.060, -0.17)], 0.0115, 7)
        p.screws("steel", [(0.0, -0.018, b * 0.060) for b in (-1, 1)], (0, -1, 0), 0.0065)
    # Enamelled number and the card of the tenant.
    p.plate("painted.dark", P.rrect(0.11, 0.075, 0.012, 1), 0.003, (0.20, y - 0.001, 0.105), b=0)
    p.text("paper", str(number), 0.068, (0.20, y - 0.0036, 0.103), res=1)
    p.box("steel", (0.125, 0.004, 0.082), (0.40, y - 0.001, 0.105), b=0)
    if number % 3:
        p.box("paper", (0.108, 0.001, 0.064), (0.40, y - 0.0036, 0.105), (0, rnd(-3, 3), 0), b=0)


def cell_at(column, row):
    return Vector(((column - 1) * CELL_W, FRONT, FIRST + row * CELL_H))


def morgue_block(p, open_cells=()):
    """Casing of the 3 × 3 drawers; cells given in `open_cells` are hollow."""
    c = "plastic.zinc"
    w, h = 2.25, 2.25
    # Rails and stiles behind the doors: only their edges show in the gaps.
    rail, x0 = 0.11, CELL_W * 1.5
    low = FIRST - CELL_H / 2
    rows = [(0.10, low + rail / 2)] + [(low + CELL_H * k - rail / 2, low + CELL_H * k + rail / 2) for k in (1, 2)] + [(low + CELL_H * 3 - rail / 2, h)]
    for a, b in rows:
        P.wide_uv(p.box(c, (w, 0.02, b - a), (0, FRONT + 0.010, (a + b) / 2), b=0, long=0, cell=0.40))
    for (_, a), (b, _) in zip(rows, rows[1:]):
        for k in range(4):
            half = (rail / 2, (w / 2 - x0))[k in (0, 3)]
            left, right = -x0 + CELL_W * k - (half if k == 0 else rail / 2), -x0 + CELL_W * k + (half if k == 3 else rail / 2)
            p.box(c, (right - left, 0.02, b - a), ((left + right) / 2, FRONT + 0.010, (a + b) / 2), b=0, long=2, cell=0.40)
    for s in (-1, 1):
        side = p.box(c, (0.02, -FRONT - 0.018, h - 0.10), (s * (w / 2 - 0.0101), FRONT / 2 + 0.010, (h + 0.10) / 2), b=0, cell=0.45)
        P.dent(P.wide_uv(side), (s * w / 2, -0.2, rnd(0.6, 1.4)), 0.3, (-s * 0.012, 0, 0))
    p.box(c, (w - 0.041, -FRONT - 0.021, 0.02), (0, FRONT / 2 + 0.0105, h - 0.0102), b=0, long=0)
    p.box("painted.dark", (w - 0.05, 0.02, 0.105), (0, FRONT + 0.06, 0.052), b=0, long=0)
    # Louvres of the cold unit, temperature dial, pilot lamp.
    for i in range(4):
        p.plate("steel", [(0, 0), (0.012, -0.004), (0, 0.016)], 0.62, (-0.62, FRONT, 2.170 + i * 0.018), (0, 0, -90), b=0)
        p.box("painted.dark", (0.62, 0.0012, 0.006), (-0.62, FRONT - 0.0003, 2.166 + i * 0.018), b=0)
    from technical import gauge
    gauge(p, (0.12, FRONT - 0.004, 2.195), (0, 0, 0), 0.036, 95, "steel")
    p.turn("rubber.red", [(0.010, 0), (0.010, 0.006), (0, 0.012)], 8, (0.24, FRONT, 2.195), (90, 0, 0))
    p.box("steel", (0.30, 0.003, 0.045), (0.60, FRONT - 0.001, 2.195), b=0.001, segments=1)
    p.text("painted.dark", "CHAMBRE FROIDE", 0.028, (0.60, FRONT - 0.0032, 2.194))
    for q in open_cells:
        o = cell_at(*q)
        iw, ih, back = CELL_W - rail, CELL_H - rail, -0.012
        d = back - FRONT - 0.018
        y = (FRONT + 0.018 + back) / 2
        for s in (-1, 1):
            p.box("steel", (0.006, d, ih), (o.x + s * (iw / 2 + 0.002), y, o.z), b=0, cell=0.2)
            p.box("steel", (0.03, d, 0.022), (o.x + s * (iw / 2 - 0.014), y, o.z - ih / 2 + 0.085), b=0)
        for s in (-1, 1):
            p.box("steel", (iw, d, 0.006), (o.x, y, o.z + s * (ih / 2 + 0.002)), b=0, cell=0.2)
        p.box("painted.dark", (iw, 0.006, ih), (o.x, back, o.z), b=0)


def tray(p, x, y0, y1, z, w=0.53):
    """Sliding stretcher with folded edges, on its rails."""
    section = [(0, -w / 2), (0.034, -w / 2), (0.034, -w / 2 + 0.003), (0.004, -w / 2 + 0.006), (0.004, w / 2 - 0.006), (0.034, w / 2 - 0.003), (0.034, w / 2), (0, w / 2)]
    n = max(2, round(abs(y1 - y0) / 0.2))
    ob = p.sweep("steel", [(x, y0 + (y1 - y0) * i / n, z) for i in range(n + 1)], [(a, -b) for a, b in section], smooth=30)
    p.sweep("steel", [(x - w / 2, y0, z + 0.017), (x, y0, z + 0.017), (x + w / 2, y0, z + 0.017)], [(-0.017, -0.002), (0.017, -0.002), (0.017, 0.002), (-0.017, 0.002)], smooth=30)
    p.tube("steel", [(x - 0.12, y0, z + 0.012), (x - 0.12, y0 - 0.045, z + 0.012), (x + 0.12, y0 - 0.045, z + 0.012), (x + 0.12, y0, z + 0.012)], 0.007, 6, bend=0.02, steps=2)
    return ob


def toe_tag(p, toe, size=(0.052, 0.09)):
    """Card tied to a toe that points up; `toe`: centre of the string loop."""
    with p.move(toe, (0, 0, 14)):
        p.tube("burlap", [(0.0172 * math.cos(q), 0.0172 * math.sin(q), 0.002 * math.sin(2 * q)) for q in [math.tau * i / 9 for i in range(9)]], 0.0013, 3, closed=True)
        p.tube("burlap", P.spline([(0, -0.017, 0), (0.003, -0.024, -0.016), (0.0, -0.026, -0.034)], 2), 0.0010, 3)
        w, h = size
        card = P.plate("paper.card", [(-w / 2, -h), (w / 2, -h), (w / 2, -0.012), (w / 2 - 0.012, 0), (-w / 2 + 0.012, 0), (-w / 2, -0.012)], 0.0012, b=0)
        p.add(f.place(card, (0, -0.026, -0.028), (4, 7, 0)))
        for k in range(3):
            p.box("painted.dark", (0.034 - 0.006 * k, 0.0004, 0.0016), (-0.002 - 0.003 * k, -0.0278 + 0.0009 * k, -0.062 - 0.013 * k), (4, 7, 0), b=0)


def drawer_body(p, x, y_feet, z):
    """Dead man on his tray, sheet up to the ankles, tag on the toe. What
    lies behind the wall plane is cut off."""
    body = C.corpse({"Bip01 L Foot": (10, 0, 0), "Bip01 R Foot": (10, 0, 0)}, voxel=0.016)
    low = min(v.co.y for v in body.data.vertices)
    shift = Vector((x, y_feet - low, z + 0.012))
    # The shoes of the avatar give way to real feet.
    f.place(body, shift)
    for v in body.data.vertices:
        if v.co.y < y_feet + 0.20:
            v.co.z = z + 0.012 + (v.co.z - z - 0.012) * 0.45
            v.co.y = max(v.co.y, y_feet + 0.10)
    feet, toe = [], None
    for side, fx, out in ((1, 0.115, 26), (-1, -0.112, -34)):
        foot = C.foot(side, 480)
        x0, y0, z0, _ = C.TOES[0][1]
        mark = P.box("paper", (0.001,) * 3, (x0, y0, z0), b=0)
        for o in (foot, mark):
            f.place(o, rot=(0, 0, out * 0.4))
            f.place(o, rot=(-76, 0, 0))
            f.place(o, rot=(0, out * 0.75, 0))
            f.place(o, (x + fx, y_feet + 0.085, z + 0.050))
        toe = toe or sum((v.co for v in mark.data.vertices), Vector()) / 8
        C.scrap([mark])
        feet.append(foot)
    s = P.grid("linen.body", 1.02, 1.62, 46, 72)
    start = C.coords(s).copy()
    start[:, 2] = z + 0.36 + 0.012 * np.sin(start[:, 1] * 19 + 3 * start[:, 0]) + 0.010 * np.sin(start[:, 0] * 33)
    start[:, 0] = x + start[:, 0] * 0.92
    start[:, 1] = y_feet + 0.17 + 0.81 + start[:, 1] * 0.97
    wall = [P.box("iron", (0.55, 2.4, 0.03), (x, y_feet + 1.15, z - 0.012), b=0)]
    wall += [P.box("iron", (0.012, 2.4, 0.05), (x + s2 * 0.27, y_feet + 1.15, z + 0.012), b=0) for s2 in (-1, 1)]
    C.simulate(s, [body, *wall, *feet], 55, start=start, friction=30, gravity=1.6, floor=False)
    C.scrap(wall + [body])
    P.bloody(s, P.blot((x - 0.08, y_feet + 0.98, z + 0.2), 0.08, 3, 1.1, 7.0, (1, 1.5, 3)))
    C.skin(C.relax(s, 1), 1000, 0.003, feet[:1], floor=False)
    keep = [g.index for g in s.data.polygons if g.center.y < -0.016]
    P.keep_faces(s, keep)
    P.warp(s, lambda v: Vector((v.x, min(v.y, -0.014), v.z)))
    p.add([s, *feet])
    toe_tag(p, toe)


def morgue_wall():
    p = Prop("morgue-wall", "wall")
    out, ajar = (1, 1), (0, 2)
    morgue_block(p, (out, ajar))
    n = 0
    for row in range(3):
        for column in range(3):
            n += 1
            o = cell_at(column, row)
            hinge = o + Vector((-0.675 / 2, -0.031 - 0.012, 0))
            angle = {out: -112, ajar: -31}.get((column, row), 0)
            with p.move(hinge, (0, 0, angle)):
                cold_door(p, n, dents=random.choice((0, 1, 1, 2)), shut=not angle)
    o = cell_at(*out)
    z = o.z - 0.53 / 2 + 0.10
    y0 = FRONT - 1.10
    tray(p, o.x, y0, -0.014, z)
    for s in (-1, 1):
        # Telescopic rails still carrying it.
        p.box("steel", (0.012, 1.02, 0.030), (o.x + s * 0.274, FRONT - 0.42, z + 0.004), b=0.002, segments=1)
    drawer_body(p, o.x, y0 + 0.03, z)
    o = cell_at(*ajar)
    tray(p, o.x, FRONT + 0.03, -0.014, o.z - 0.53 / 2 + 0.10)
    return p.done(0.5)


def morgue_wall_b():
    p = Prop("morgue-wall-b", "wall")
    morgue_block(p)
    n = 9
    for row in range(3):
        for column in range(3):
            n += 1
            o = cell_at(column, row)
            loose = -2.2 if (column, row) == (2, 1) else 0
            with p.move(o + Vector((-0.675 / 2, -0.031 - 0.012, 0)), (0, 0, loose)):
                cold_door(p, n, dents=random.choice((0, 1, 2)))
    return p.done(0.5)


def bone_saw(p, at, rot):
    with p.move(at, rot):
        p.plate("steel", [(-0.02, -0.030), (0.21, -0.036), (0.215, 0.030), (0.02, 0.030)], 0.0016, (0, 0, 0.004), (-90, 0, 0), b=0)
        p.box("steel", (0.205, 0.008, 0.008), (0.115, 0.032, 0.004), b=0.002, segments=1)
        p.tube("steel", [(-0.015, -0.026, 0.006), (-0.075, -0.040, 0.006), (-0.105, -0.005, 0.006), (-0.075, 0.034, 0.006), (-0.015, 0.026, 0.006)], 0.0065, 6, closed=True)


def autopsy():
    """Dissection table: a shallow tray that falls toward the drain, a sink at
    the feet, everything left where it was."""
    p = Prop("autopsy")
    z, w, y0, y1 = 0.86, 0.78, -1.05, 1.05
    # Pedestal and plinth in glazed ware, waste pipe.
    p.box("ceramic.white", (0.50, 0.92, 0.10), (0, 0.02, 0.05), b=0.014, segments=1)
    ring = lambda a, b, h: [Vector((x, y + 0.02, h)) for x, y in P.rrect(a, b, 0.07, 3)]
    p.loft("ceramic.white", [ring(0.42, 0.80, 0.10), ring(0.34, 0.66, 0.17), ring(0.31, 0.60, 0.40), ring(0.33, 0.66, 0.60), ring(0.50, 1.10, 0.755)], start=False, end=False, smooth=50).data.flip_normals()
    p.tube("steel", [(0.0, -0.80, 0.62), (0.0, -0.80, 0.40), (0.0, -0.60, 0.33), (0.0, -0.46, 0.33)], 0.024, 9, bend=0.06, steps=3)
    p.turn("steel", [(0.024, 0), (0.040, 0.003), (0.040, 0.010), (0.026, 0.016)], 12, (0.0, -0.44, 0.33), (90, 0, 0), 40)

    # Tray: folded sheet, rolled edge, slope of 3 cm to the drain.
    def rim(k, dz, r):
        return [Vector((x * k, (y0 + y1) / 2 + y * (1 - (1 - k) * 0.36), z + dz)) for x, y in P.rrect(w, y1 - y0, r, 3)]
    fall = lambda v: Vector((v.x, v.y, v.z - 0.012 - 0.022 * (0.5 - v.y / 2.1)))
    under = P.loft("plastic.zinc", [rim(0.55, -0.118, 0.05), rim(0.90, -0.072, 0.06), rim(0.985, -0.012, 0.06), rim(1.0, 0.0, 0.06)], end=False, smooth=50)
    p.add(under)
    p.tube("steel", [q + Vector((0, 0, 0.004)) for q in rim(1.0, 0.0, 0.06)], 0.0125, 6, closed=True)
    hole = [(q[0], q[1]) for q in P.rrect(0.42, 0.34, 0.05, 3, (0, -0.80))]
    wall = P.loft("plastic.zinc", [rim(0.985, 0.004, 0.055), rim(0.955, -0.030, 0.05), rim(0.930, -0.036, 0.045)], start=False, end=False, smooth=50)
    P.warp(wall, lambda v: fall(v) if v.z < z - 0.01 else v)
    floor = P.plate("plastic.zinc", [(q.x, q.y) for q in rim(0.930, 0, 0.045)], 0.004, b=0, holes=[hole])
    f.place(floor, (0, 0, z - 0.038), (-90, 0, 0))
    f.dense(floor, 0.16)
    P.warp(floor, fall)
    run = P.blot((0.03, 0.30, z), 0.24, 4, 0.8, 4.0, (0.9, 1.9, 1))
    lines = lambda v: max(run(v), 0.75 * P.blot((-0.12, -0.25, z), 0.16, 7, 0.9, 5.0, (0.7, 2.2, 1))(v), 0.55 * P.blot((0.0, -0.62, z), 0.13, 3, 1.0, 7.0, (1.6, 0.8, 1))(v))
    for ob in (wall, floor):
        P.bloody(ob, lines)
        p.add(P.sooty(ob, lambda v: 0.35 * max(0, noise.noise(v * 6))))
    # Sink at the feet, slotted drain, blood dried on its wall.
    bowl = lambda k, dz, r: [Vector((x, -0.80 + y, z + dz)) for x, y in P.rrect(0.42 * k, 0.34 * k, r, 3)]
    sink = P.loft("plastic.zinc", [bowl(1.0, -0.066, 0.05), bowl(0.96, -0.10, 0.05), bowl(0.86, -0.225, 0.05), bowl(0.30, -0.240, 0.04)], start=False, smooth=50)
    sink.data.flip_normals()
    p.add(P.bloody(sink, P.blot((0.05, -0.72, z - 0.2), 0.15, 8, 0.9, 7.0, (1, 1, 1.3))))
    p.loft("plastic.zinc", [[q + Vector((0, 0, -0.004)) for q in bowl(k * 1.02, dz, r)] for k, dz, r in ((0.30, -0.244, 0.04), (0.88, -0.229, 0.05), (1.0, -0.10, 0.05))], start=False, end=False, smooth=50)
    p.turn("steel", [(0.030, 0.0), (0.026, 0.003), (0, 0.001)], 12, (0, -0.80, z - 0.2395), smooth=40)
    for k in range(4):
        p.box("plastic.black", (0.006, 0.030 - 0.008 * abs(k - 1.5), 0.0008), (-0.015 + 0.010 * k, -0.80, z - 0.2368), b=0)
    # Perforated slats the body lay on, one pulled out of line.
    for i in range(8):
        y = -0.50 + i * 0.185
        with p.move((0.018 if i == 3 else 0, y, fall(Vector((0, y, z - 0.036))).z + 0.016), (0, 0, -7 if i == 3 else rnd(-0.5, 0.5))):
            slat = P.box("plastic.zinc", (0.66, 0.085, 0.004), b=0.001, segments=1, cell=0.17, long=0)
            for s in (-1, 1):
                p.box("plastic.zinc", (0.010, 0.080, 0.018), (s * 0.31, 0, -0.009), b=0)
            p.add(P.bloody(slat, lambda v, y=y: lines(Vector((v.x, v.y + y, z)))))
    # Head block of turned wood.
    block = p.box("oldwood", (0.30, 0.13, 0.115), (0.02, 0.88, z + 0.040), (0, 0, 6), b=0.016)
    P.warp(block, lambda v: v - Vector((0, 0, 0.040 * math.exp(-((v.x - 0.02) / 0.075) ** 2) * (v.z > z + 0.06))))
    P.bloody(block, P.blot((0.02, 0.86, z + 0.07), 0.07, 2, 0.9, 10.0))
    # Mixer on the edge of the sink, its rubber hose thrown over the table.
    p.tube("steel", [(-0.075, -0.985, z + 0.075), (0.075, -0.985, z + 0.075)], 0.013, 8, ends=True)
    for s in (-1, 1):
        p.tube("steel", [(s * 0.06, -0.985, z - 0.02), (s * 0.06, -0.985, z + 0.075)], 0.010, 7)
        with p.move((s * 0.075, -0.985, z + 0.075), (0, s * 90, 0)):
            p.turn("steel", [(0.013, 0), (0.018, 0.006), (0.018, 0.022), (0, 0.026)], 9, smooth=40)
            p.box("steel", (0.012, 0.062, 0.008), (0, -0.020, 0.018), b=0.003, segments=1)
    p.tube("steel", [(0, -0.985, z + 0.075), (0, -0.985, z + 0.16), (0, -0.92, z + 0.20)], 0.009, 7, bend=0.03, steps=3)
    p.tube("rubber.red", P.spline([(0, -0.925, z + 0.198), (0.01, -0.86, z + 0.222), (0.05, -0.76, z + 0.16), (0.15, -0.66, z + 0.02), (0.26, -0.54, z - 0.024), (0.30, -0.38, z - 0.018), (0.22, -0.27, z - 0.008), (0.10, -0.30, z - 0.010), (0.04, -0.42, z - 0.016)], 4), 0.0105, 7)
    p.tube("brass", [(0.045, -0.41, z - 0.016), (0.022, -0.475, z - 0.018)], 0.0085, 7, ends=True)
    # Instruments, on a towel over the edge and in the tray.
    towel = P.grid("linen", 0.52, 0.44, 26, 22)
    start = C.coords(towel).copy()
    start = np.c_[0.36 + start[:, 0] * 0.95, 0.34 + start[:, 1] * 0.96, z + 0.07 + 0.012 * np.sin(start[:, 1] * 26) + 0.008 * np.sin(start[:, 0] * 31)]
    stand = [P.box("iron", (0.76, 2.0, 0.04), (0, 0, z - 0.036), b=0)] + [P.box("iron", (0.025, 2.1, 0.06), (0.385, 0, z - 0.014), b=0.010)]
    C.simulate(towel, stand, 50, start=start, friction=70, floor=False)
    C.scrap(stand)
    P.bloody(C.relax(towel, 1), P.blot((0.25, 0.30, z), 0.10, 5, 0.9, 9.0))
    lay = C.tree([towel, floor, *[q for q in p.parts if q.name.startswith("box")]])
    p.add(C.skin(towel, 420, 0.004, floor=False))

    def on(x, y):
        hit = lay.ray_cast(Vector((x, y, z + 0.3)), Vector((0, 0, -1)))
        return (x, y, hit[0].z + 0.004)
    bone_saw(p, on(0.255, 0.42), (0, 0, 74))
    B.forceps(p, on(0.215, 0.26), (0, 0, 20), 0.18, 9)
    B.forceps(p, on(0.30, 0.225), (0, 0, -35), 0.15, 4)
    B.scalpel(p, on(0.255, 0.165), (0, 0, 52))
    B.kidney(p, on(-0.21, 0.60), (0, 0, 24), 0.25, "ceramic.white")
    p.parts[-1] = P.bloody(p.parts[-1], lambda v: 0.8 if v.z < on(-0.21, 0.60)[2] + 0.030 else 0.0)
    # Bucket under the overflow.
    p.turn("ceramic.white", [(0, 0.004), (0.098, 0), (0.105, 0.008), (0.140, 0.255), (0.150, 0.258), (0.148, 0.266), (0.136, 0.262), (0.100, 0.014), (0, 0.012)], 18, (0.17, -0.84, 0), smooth=50)
    p.tube("steel", P.spline([(0.17 - 0.145, -0.84, 0.235), (0.17 - 0.13, -0.93, 0.225), (0.17, -0.992, 0.21), (0.17 + 0.13, -0.93, 0.225), (0.17 + 0.145, -0.84, 0.235)], 3), 0.0032, 4)
    slop = P.turn("ceramic.water", [(0.126, 0.150), (0, 0.150)], 18, (0.17, -0.84, 0))
    p.add(P.bloody(slop, lambda v: 0.95))
    return p.done(0.4)


PROPS = {"morgue-wall": morgue_wall, "morgue-wall-b": morgue_wall_b, "autopsy": autopsy}
