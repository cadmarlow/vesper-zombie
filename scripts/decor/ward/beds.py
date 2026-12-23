# Hospital beds, the child's cot and the stretcher trolleys.
import math, random
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
from parts import Prop, rnd

ANGLE = [(0, 0), (0.038, 0), (0.038, 0.004), (0.004, 0.004), (0.004, 0.038), (0, 0.038)]


def end_frame(p, y, top, rail, bars, paint, width=0.92, foot=0.135, broken=(), bent=()):
    """Bent tube with an inner frame of bars: head or foot of a bed."""
    r = 0.0165
    x = width / 2 - r
    p.tube(paint, [(-x, y, foot), (-x, y, top - r), (x, y, top - r), (x, y, foot)], r, 10, bend=0.12, steps=5)
    low, high = rail, top - 0.13
    for z in (low, high):
        p.tube(paint, [(-x, y, z), (x, y, z)], 0.0115, 8)
    for i in range(bars):
        if i in broken:
            continue
        bx = -x + 2 * x * (i + 1) / (bars + 1)
        path = [(bx, y, low), (bx, y, high)]
        if i in bent:
            s = rnd(0.03, 0.06) * random.choice((-1, 1))
            path = P.spline([(bx, y, low), (bx + s * 0.5, y - 0.02, low + (high - low) * 0.35),
                             (bx + s, y - 0.035, low + (high - low) * 0.6), (bx, y, high)], 3)
        p.tube(paint, path, 0.0072, 6)
    # Cast sockets where the bars and the rails meet the legs.
    for s in (-1, 1):
        for z in (low, high):
            p.ball(paint, 0.0215, (s * x, y, z), 8, 1.1)


def bed_frame(p, paint, castors=(1, 1, 1, 1), **ends):
    """Iron frame 0.92 × 2.05, bedhead at +Y. Rails carry the base at 0.42."""
    head, foot = 1.0, -1.0
    end_frame(p, head, 1.05, 0.47, 7, paint, broken=ends.get("head_broken", ()), bent=ends.get("head_bent", ()))
    end_frame(p, foot, 0.82, 0.47, 7, paint, broken=ends.get("foot_broken", ()), bent=ends.get("foot_bent", ()))
    for s in (-1, 1):
        profile = [(-b, s * a) for a, b in ANGLE]
        p.sweep(paint, [(s * 0.452, foot + 0.02, 0.425), (s * 0.452, 0, 0.425), (s * 0.452, head - 0.02, 0.425)], profile)
        for y in (foot, head):
            k = 1 if y < 0 else -1
            p.box(paint, (0.034, 0.05, 0.085), (s * 0.4435, y + k * 0.022, 0.405), b=0.006, segments=1)
            p.screws("iron", [(s * 0.462, y + k * 0.03, z) for z in (0.385, 0.425)], (s, 0, 0), 0.007)
    for (x, y), there in zip(((-1, -1), (1, -1), (-1, 1), (1, 1)), castors):
        if there:
            p.castor((x * 0.4435, y * 1.0, 0), 0.05, 0.14)
            p.rod("iron", 0.019, 0.016, (x * 0.4435, y * 1.0, 0.126), sides=8)


def chart(p, y, z, x=0.12):
    """Temperature chart in its tin holder, hooked on the foot rail."""
    with p.move((x, y - 0.03, z), (6, 0, rnd(-5, 5))):
        p.box("painted.grey", (0.225, 0.003, 0.31), (0, 0, -0.15), b=0.001, segments=1)
        p.box("paper", (0.2, 0.0016, 0.27), (0.004, -0.0035, -0.158), (0, 2, 0), b=0)
        p.box("steel", (0.1, 0.012, 0.024), (0, -0.006, -0.018), b=0.003, segments=1)
        for s in (-1, 1):
            p.tube("steel", [(s * 0.07, 0, -0.01), (s * 0.07, 0, 0.022), (s * 0.07, 0.03, 0.03), (s * 0.07, 0.045, 0.01)], 0.002, 4)


def mattress(w=0.86, h=1.92, t=0.125, sag=0.03, seed=0, cell=0.042):
    """Tufted ticking mattress resting at z = 0, with the hollow of a body."""
    ob = P.box("ticking", (w, h, t), b=0, cell=cell)
    r = t * 0.36
    nx, ny = 3, 8
    tufts = [((i + 0.5) / nx * w - w / 2, (j + 0.5) / ny * h - h / 2) for i in range(nx) for j in range(ny)]
    off = Vector((seed * 5.1, seed * 2.3, 0))

    def shape(v):
        inner = Vector([max(-s + r, min(s - r, c)) for c, s in zip(v, (w / 2, h / 2, t / 2))])
        d = v - inner
        v = inner + (d.normalized() * r if d.length > 1e-6 else d)
        k = max(0.0, v.z / (t / 2))
        pit = sum(math.exp(-((v.x - x) ** 2 + (v.y - y) ** 2) / 0.0028) for x, y in tufts)
        v.z -= math.copysign(min(1, pit) * 0.013, v.z)
        lie = math.exp(-(v.x / 0.24) ** 2) * (math.exp(-((v.y - 0.32) / 0.34) ** 2) + 0.8 * math.exp(-((v.y + 0.12) / 0.26) ** 2)
                                             + 0.35 * math.exp(-((v.y + 0.62) / 0.3) ** 2))
        v.z -= k * sag * lie
        n = noise.fractal(v * 4.5 + off, 1.0, 2.0, 4)
        m = noise.fractal(v * 13 + off, 1.0, 2.0, 3)
        side = Vector((d.x, d.y, 0))
        v += (side.normalized() if side.length > 1e-6 else side) * (n * 0.012 + m * 0.003) + Vector((0, 0, n * 0.008 * k + m * 0.0025))
        v.z += t / 2
        return v
    return P.warp(ob, shape)


def piping(ob_shape, w, h, z, r=0.007):
    """Rolled seam around the mattress."""
    path = [Vector((x, y, z)) for x, y in P.rrect(w, h, 0.05, 3)]
    out = []
    for a, b in zip(path, path[1:] + path[:1]):
        n = max(1, round((b - a).length / 0.16))
        out += [a.lerp(b, i / n) for i in range(n)]
    out = [q + noise.noise_vector(q * 6) * 0.006 for q in out]
    return P.sweep(ob_shape, out, P.disc(r, 4), closed=True, smooth=80)


def pillow(at, rot=(0, 0, 0), size=(0.6, 0.42), solids=(), slot="linen", pressure=16.0, triangles=460):
    """Two sheets blown up by their stuffing: the seams pucker by themselves."""
    ob = P.box(slot, (size[0], size[1], 0.07), b=0, cell=0.028)
    f.place(ob, at, rot)
    C.simulate(ob, solids, 45, pressure=pressure, fabric="sheet", floor=False, self_hit=False)
    C.relax(ob, 1, 0.3)
    c = Vector(at)
    top = max(v.co.z for v in ob.data.vertices)
    for v in ob.data.vertices:
        d = v.co - c
        k = max(0.0, (v.co.z - at[2]) / max(1e-3, top - at[2]))
        v.co.z -= k * 0.035 * math.exp(-((d.x + 0.03) / 0.15) ** 2 - (d.y / 0.11) ** 2)
        v.co += noise.noise_vector(v.co * 9) * 0.008 + noise.noise_vector(v.co * 24) * 0.003
    return C.thin(ob, triangles)


def base_straps(p, z=0.415, slot="iron"):
    """Steel strips under a mattress."""
    for i in range(9):
        y = -0.88 + i * 0.22
        p.box(slot, (0.88, 0.022, 0.0025), (0, y, z), b=0)


def on_top(bvh, x, y, lift=0.004, start=2.0):
    hit = bvh.ray_cast(Vector((x, y, start)), Vector((0, 0, -1)))
    return Vector((x, y, (hit[0].z if hit[0] else 0) + lift))


def bed_a():
    p = Prop("bed-a")
    bed_frame(p, "painted.cream", head_bent=(4,), foot_broken=(2,))
    base_straps(p)
    chart(p, -1.0, 0.69)
    m = f.place(mattress(seed=1), (0, 0, 0.42))
    pil = pillow((0.05, 0.72, 0.6), (4, 2, 7), solids=[m])
    # The sheet: thrown back from the head, sliding off one side.
    s = P.grid("linen", 1.55, 2.15, 50, 70)
    start = C.coords(s).copy()
    for v in start:
        x, y = v[0], v[1]
        q = Vector((x * 2.1, y * 2.6, 1.7))
        fold = noise.fractal(q, 1.0, 2.0, 3)
        v[0] = x * 0.72 - 0.16 + 0.07 * noise.noise(q * 1.3 + Vector((5, 0, 0)))
        v[1] = y * 0.60 - 0.30 + 0.10 * x + 0.08 * noise.noise(q * 1.3 + Vector((0, 9, 0)))
        v[2] = 0.68 + 0.07 * fold + 0.035 * math.sin(y * 21 + x * 5)
    frame = [P.box("iron", (0.05, 2.0, 0.05), (k * 0.45, 0, 0.40), b=0) for k in (-1, 1)]
    frame += [P.tube("iron", [(k * 0.4435, y, 0), (k * 0.4435, y, 0.8)], 0.02, 8) for k in (-1, 1) for y in (-1, 1)]
    C.simulate(s, [m, pil, *frame], 60, start=start, friction=80)
    C.scrap(frame)
    C.skin(C.relax(s, 2), 1100, 0.004, [m, pil])
    p.add(piping("ticking", 0.852, 1.912, 0.524))
    p.add([C.thin(m, 800), pil, s])
    return p.done()


def bed_b():
    p = Prop("bed-b")
    paint = "painted.cream"
    # Both castors of the foot are gone: the frame has pitched forward.
    bed_frame(p, paint, castors=(0, 0, 1, 1), head_broken=(5,), head_bent=(1,), foot_bent=(3, 4))
    droop = lambda x, y: 0.405 - 0.085 * (1 - (x / 0.43) ** 2) * (1 - (y / 0.95) ** 2) * (1 + 0.35 * noise.noise(Vector((x * 5, y * 3, 0))))
    for i in range(9):
        x = -0.36 + i * 0.09
        if i == 6:
            path = [Vector((x, 0.93, droop(x, 0.93))), Vector((x, 0.5, droop(x, 0.5))), Vector((x + 0.03, 0.25, 0.2)), Vector((x - 0.05, 0.12, 0.02))]
            path = P.spline(path, 4)
        else:
            path = [Vector((x + 0.008 * noise.noise(Vector((x * 9, y, 3))), y, droop(x, y))) for y in [-0.94 + 1.88 * k / 9 for k in range(10)]]
        p.tube("iron", path, 0.0024, 4)
    for j in range(17):
        y = -0.88 + j * 0.11
        if j in (5, 11):
            continue
        path = [Vector((x, y, droop(x, y) + 0.003)) for x in (-0.44, -0.3, -0.12, 0.08, 0.26, 0.44)]
        p.tube("iron", path, 0.0024, 4)
    for i in range(9):
        for s in (-1, 1):
            x = -0.36 + i * 0.09
            coil = [Vector((x + 0.008 * math.cos(a * 2.1), s * (0.945 + 0.006 * a), 0.41 + 0.008 * math.sin(a * 2.1))) for a in range(7)]
            p.tube("iron", coil, 0.0016, 3)
    # Mattress folded over itself against the bedhead.
    m = mattress(0.84, 1.86, 0.10, 0.0, seed=4)

    def fold(v):
        v.x, s, z = -v.x, v.y + 0.93, v.z - 0.05
        r, flat = 0.085, 0.74
        if s < flat:
            q = Vector((v.x, 0.90 - s, 0.0 + z))
        elif s < flat + math.pi * r:
            a = (s - flat) / r
            q = Vector((v.x, 0.90 - flat - math.sin(a) * (r + -z), r - math.cos(a) * (r - z)))
        else:
            t = s - flat - math.pi * r
            q = Vector((v.x, 0.90 - flat + t, 2 * r - z + 0.05 * (t / 0.8) ** 2))
        q.x += 0.05 * noise.noise(Vector((s * 1.3, 0, 7)))
        base = 0.46 if s < flat else 0.46 + 0.012 * noise.noise(Vector((v.x * 5, s * 4, 2)))
        q.z += base - 0.06 * (1 - (v.x / 0.43) ** 2) * (1 - ((q.y - 0.1) / 0.95) ** 2)
        return q
    P.warp(m, fold)
    p.add(C.thin(m, 1100))
    tilt = math.degrees(math.atan2(0.128, 2.0))
    for ob in p.parts:
        f.place(ob, (0, -1.0, 0))
        f.place(ob, (0, 1.0, 0), (tilt, 0, 0))
    low = min(v.co.z for ob in p.parts for v in ob.data.vertices)
    for ob in p.parts:
        f.place(ob, (0, 0, -low))
    return p.done()


def cuff(p, at, rot, slot="leather.brown"):
    """Padded restraint cuff, open, with its buckle."""
    with p.move(at, rot):
        ring = [(0.052 * math.cos(a), 0, 0.045 + 0.043 * math.sin(a)) for a in [math.radians(-250 + 290 * i / 13) for i in range(14)]]
        p.strap(slot, ring, 0.062, 0.007, up=(1, 0, 0))
        ring = [(x * 1.12, 0, 0.045 + (z - 0.045) * 1.12) for x, _, z in ring[2:-1]]
        p.strap(slot, ring, 0.026, 0.003, up=(1, 0, 0))
        p.buckle((0.064, 0, 0.05), (90, 0, 90), 0.036, 0.03)


def bed_c():
    p = Prop("bed-c")
    bed_frame(p, "painted.green", head_bent=(2,), foot_bent=(5,), head_broken=(6,))
    base_straps(p)
    m = f.place(mattress(sag=0.036, seed=7), (0, 0, 0.42))
    pool, trail = P.blot((0.03, 0.30, 0.52), 0.21, 3, 0.7, 4.0, (0.9, 1.35, 2)), P.blot((-0.14, -0.28, 0.52), 0.10, 5, 0.8, 6.0, (1, 1.9, 2))
    run, drops = P.blot((-0.43, 0.22, 0.45), 0.10, 9, 0.7, 9.0, (1, 1, 1.4)), P.blot((0.25, -0.2, 0.52), 0.05, 2, 0.9, 12.0, (1, 3, 2))
    P.bloody(m, lambda q: max(pool(q), 0.7 * trail(q), run(q), 0.6 * drops(q)))
    bvh = C.tree([m])
    leather = "leather.brown"

    def across(y, xs, w, skew=0.0, slot=leather):
        path = [on_top(bvh, x, y + skew * x, 0.005) for x in xs]
        return path
    # Wide chest belt: one half still over the mattress, the other hanging.
    path = [Vector((0.462, 0.36, 0.40)), Vector((0.458, 0.36, 0.48)), Vector((0.44, 0.355, 0.545))]
    path += across(0.35, [0.38, 0.26, 0.13, 0.0, -0.1], 0.08, 0.12) + [on_top(bvh, -0.16, 0.30, 0.02), on_top(bvh, -0.22, 0.34, 0.006)]
    p.strap(leather, path, 0.075, 0.005)
    p.buckle(on_top(bvh, -0.235, 0.345, 0.012), (0, 6, 98), 0.095, 0.05)
    p.strap(leather, P.spline([(-0.462, 0.33, 0.40), (-0.466, 0.33, 0.47), (-0.485, 0.335, 0.44), (-0.482, 0.34, 0.30), (-0.474, 0.33, 0.17)], 3), 0.075, 0.005, up=(1, 0, 0))
    # Wrist and ankle cuffs on their tethers.
    for x, y, turn in ((0.30, 0.02, 20), (-0.29, -0.02, -35), (0.17, -0.70, 70), (-0.2, -0.66, 5)):
        s = 1 if x > 0 else -1
        top = on_top(bvh, x, y, 0.004)
        cuff(p, top, (0, 0, turn))
        path = [Vector((s * 0.462, y + 0.03, 0.40)), Vector((s * 0.46, y + 0.02, 0.48)), Vector((s * 0.44, y + 0.01, 0.547)),
                on_top(bvh, s * 0.385, y, 0.004), top.lerp(on_top(bvh, s * 0.385, y, 0.004), 0.45) + Vector((0, 0.012, 0.004)), top + Vector((s * 0.03, 0, 0.012))]
        p.strap(leather, path, 0.028, 0.004)
    p.add(piping("ticking", 0.852, 1.912, 0.524))
    p.add(C.thin(m, 1300))
    return p.done()


def bed_child():
    """High-sided cot, one side slid down on its rods."""
    p = Prop("bed-child")
    paint = "painted.white"
    x, y0 = 0.308, 0.655
    for y in (-y0, y0):
        top = 1.0 if y > 0 else 0.97
        p.tube(paint, [(-x, y, 0.1), (-x, y, top - 0.014), (x, y, top - 0.014), (x, y, 0.1)], 0.014, 8, bend=0.10, steps=4)
        for z in (0.36, 0.84):
            p.tube(paint, [(-x, y, z), (x, y, z)], 0.009, 6)
        for i in range(6):
            bx = -x + 2 * x * (i + 1) / 7
            if (y > 0 and i == 3) or (y < 0 and i == 1):
                continue
            lean = rnd(-0.012, 0.012)
            p.tube(paint, [(bx, y, 0.36), (bx + lean, y - rnd(0, 0.012), 0.6), (bx, y, 0.84)], 0.0055, 5)
        # Tin plate with a faded transfer on the head end.
        if y > 0:
            p.plate(paint, P.rrect(0.30, 0.17, 0.03, 3), 0.004, (0, y - 0.012, 0.66), (0, 3, 0))
    for s, low, top in ((-1, 0.40, 0.90), (1, 0.10, 0.56)):
        lean = 0.0 if s < 0 else 1.6
        with p.move((s * (x + 0.012), 0, 0), (0, 0, lean)):
            for z in (low, top):
                p.tube(paint, [(0, -y0 + 0.03, z), (0, y0 - 0.03, z)], 0.0095, 6)
            for i in range(12):
                y = -y0 + 0.1 + (2 * y0 - 0.2) * i / 11
                if s > 0 and i in (4,):
                    p.tube(paint, P.spline([(0, y, top), (0.03, y + 0.02, top - 0.17), (0.075, y + 0.06, top - 0.32)], 3), 0.0055, 5)
                    continue
                bow = rnd(-0.01, 0.01) if i != 8 else 0.035
                p.tube(paint, [(0, y, low), (bow, y + bow, (low + top) / 2), (0, y, top)], 0.0055, 5)
        for y in (-y0 + 0.02, y0 - 0.02):
            p.tube("steel", [(s * (x + 0.012), y, 0.12), (s * (x + 0.012), y, 0.93)], 0.0045, 5)
            p.box("brass", (0.02, 0.02, 0.03), (s * (x + 0.014), y, top + 0.012), b=0.003, segments=1)
        p.sweep(paint, [(s * 0.296, -y0, 0.385), (s * 0.296, y0, 0.385)], [(-b, s * a) for a, b in ANGLE])
    for i in range(6):
        p.box("iron", (0.59, 0.018, 0.002), (0, -0.5 + i * 0.2, 0.38), b=0)
    for sx in (-1, 1):
        for y in (-y0, y0):
            p.castor((sx * x, y, 0), 0.036, 0.105)
    m = f.place(mattress(0.57, 1.24, 0.09, 0.02, seed=11), (0, 0, 0.385))
    stand = [P.box("iron", (0.02, 1.3, 0.5), (-x - 0.012, 0, 0.65), b=0)]
    stand += [P.box("iron", (0.62, 0.02, 0.6), (0, s * (y0 + 0.004), 0.66), b=0) for s in (-1, 1)]
    s = P.grid("linen", 0.95, 1.2, 38, 48)
    start = C.coords(s).copy()
    for v in start:
        x1, y1 = v[0], v[1]
        q = Vector((x1 * 3.1, y1 * 3.4, 4.4))
        v[0], v[1] = x1 * 0.55 + 0.06 + 0.05 * noise.noise(q), y1 * 0.42 - 0.26 + 0.06 * noise.noise(q + Vector((0, 7, 0))) + 0.12 * x1
        v[2] = 0.56 + 0.07 * noise.fractal(q, 1.0, 2.0, 3) + 0.03 * math.sin(x1 * 26 + y1 * 9)
    C.simulate(s, [m, *stand], 60, start=start, friction=60)
    C.scrap(stand)
    C.skin(C.relax(s, 1), 750, 0.004, [m])
    p.add([pillow((-0.03, 0.44, 0.50), (3, 0, -9), (0.36, 0.25), [m], pressure=14, triangles=260), C.thin(m, 420), s])
    return p.done()


def trolley_frame(p, metal="painted.grey", rail_up=(1, 0)):
    """Stretcher trolley 0.62 × 1.95: crossed folding legs, deck at 0.68."""
    x, end = 0.286, 0.955
    p.tube(metal, [(-x, -end, 0.70), (x, -end, 0.70), (x, end, 0.70), (-x, end, 0.70)], 0.0145, 8, closed=True, bend=0.09, steps=4)
    for y in (-0.62, -0.2, 0.22, 0.64):
        p.box(metal, (2 * x, 0.03, 0.004), (0, y, 0.70), b=0)
    # Push bars at both ends.
    for s in (-1, 1):
        p.tube("steel", [(-x + 0.03, s * (end - 0.05), 0.705), (-x + 0.03, s * (end + 0.005), 0.80), (x - 0.03, s * (end + 0.005), 0.80),
                         (x - 0.03, s * (end - 0.05), 0.705)], 0.009, 6, bend=0.05, steps=3)
    for s, dx in ((1, 0.0), (-1, 0.026)):
        for side in (-1, 1):
            hip, foot = Vector((side * (x - 0.022 - dx), s * 0.70, 0.675)), Vector((side * (x - 0.022 - dx), -s * 0.70, 0.185))
            p.tube(metal, [hip, foot], 0.0125, 8)
            p.box(metal, (0.006, 0.06, 0.05), hip + Vector((side * 0.012, 0, 0.008)), b=0)
        y = -s * 0.70
        p.tube(metal, [(-x, y, 0.185), (x, y, 0.185)], 0.0145, 8, ends=True)
        for side in (-1, 1):
            p.castor((side * (x - 0.012), y, 0), 0.066, 0.18, tyre="rubber")
    for side in (-1, 1):
        p.tube("steel", [(side * (x - 0.05), 0, 0.43), (side * (x + 0.006), 0, 0.43)], 0.009, 6)
        p.tube(metal, [(side * (x - 0.03), -0.70, 0.19), (side * (x - 0.03), 0.70, 0.19)], 0.008, 6)
    for side, up in zip((-1, 1), rail_up):
        if up is None:
            continue
        top, low = (0.905, 0.73) if up else (0.66, 0.485)
        with p.move((side * (x + 0.022), 0.05, 0), (0, rnd(-2, 2), rnd(-0.8, 0.8))):
            p.tube("steel", [(0, -0.52, low), (0, -0.52, top), (0, 0.52, top), (0, 0.52, low)], 0.0085, 6, bend=0.06, steps=3)
            for y in (-0.26, 0, 0.26):
                p.tube("steel", [(0, y, low), (0, y, top)], 0.006, 5)
            p.tube("steel", [(0, -0.52, (low + top) / 2), (0, 0.52, (low + top) / 2)], 0.005, 5)
        for y in (-0.47, 0.57):
            p.box("steel", (0.035, 0.03, 0.05), (side * (x + 0.012), y, 0.70), b=0.004, segments=1)


def pad(w, h, t, seed=0, slot="leather.black", cell=0.05):
    """Thin upholstered pad with welted edges."""
    ob = P.box(slot, (w, h, t), b=0, cell=cell)
    r, off = t * 0.42, Vector((seed * 3.3, 0, seed))

    def shape(v):
        inner = Vector([max(-s + r, min(s - r, c)) for c, s in zip(v, (w / 2, h / 2, t / 2))])
        d = v - inner
        v = inner + (d.normalized() * r if d.length > 1e-6 else d)
        k = max(0.0, v.z / (t / 2))
        n, m = noise.fractal(v * 4 + off, 1.0, 2.0, 3), noise.fractal(v * 16 + off, 1.0, 2.0, 3)
        v.z += k * (n * 0.007 + m * 0.002 - 0.012 * math.exp(-(v.x / (w * 0.27)) ** 2)) + t / 2
        v.x += 0.004 * n
        return v
    return P.warp(ob, shape)


def hanging_strap(p, x, y, low, slot="leather.brown", w=0.045, side=1, swing=0.02):
    """Loose end of a strap falling from the deck."""
    path = [(x - side * 0.05, y, 0.775), (x - side * 0.01, y, 0.782), (x + side * 0.012, y, 0.76), (x + side * (0.018 + swing), y + 0.006, (0.76 + low) / 2),
            (x + side * (0.012 + swing * 0.4), y + 0.012, low)]
    p.strap(slot, path, w, 0.004, up=(0, 0, 1), smooth=3)
    p.buckle((x + side * (0.014 + swing * 0.4), y + 0.012, low - 0.012), (90, 0, 90), w + 0.012, 0.035)


def gurney_a():
    p = Prop("gurney-a")
    trolley_frame(p)
    # Two pads: the head end is still raised on its ratchet.
    low = f.place(pad(0.545, 1.24, 0.055, 1), (0, -0.30, 0.708))
    high = f.place(pad(0.545, 0.62, 0.055, 2), (0, 0.31, 0))
    f.place(high, (0, 0.325, 0.712), (24, 0, 0))
    for s in (-1, 1):
        p.tube("steel", [(s * 0.2, 0.36, 0.72), (s * 0.2, 0.90, 0.955)], 0.008, 6)
        p.tube("steel", [(s * 0.2, 0.74, 0.885), (s * 0.2, 0.62, 0.70)], 0.006, 5)
    s = P.grid("linen", 1.35, 1.75, 45, 58)
    start = C.coords(s).copy()
    for v in start:
        x, y = v[0], v[1]
        q = Vector((x * 2.6, y * 2.8, 8.2))
        v[0] = x * 0.55 + 0.17 + 0.08 * noise.noise(q) + 0.10 * y
        v[1] = y * 0.52 - 0.32 + 0.09 * noise.noise(q + Vector((0, 5, 0))) - 0.10 * x
        v[2] = 0.87 + 0.08 * noise.fractal(q, 1.0, 2.0, 3) + 0.035 * math.sin(x * 23 - y * 11)
    bars = [P.box("iron", (0.03, 1.9, 0.03), (k * 0.286, 0, 0.70), b=0) for k in (-1, 1)]
    bars.append(P.box("iron", (0.02, 1.05, 0.19), (-0.31, 0.05, 0.82), b=0))
    C.simulate(s, [low, high, *bars], 65, start=start, friction=70)
    C.scrap(bars)
    P.bloody(s, P.blot(tuple(C.coords(s)[1500]), 0.10, 4, 0.8, 7.0))
    C.skin(C.relax(s, 2), 950, 0.004, [low, high])
    p.add([C.thin(low, 420), C.thin(high, 300), s])
    hanging_strap(p, -0.29, -0.55, 0.42, side=-1)
    hanging_strap(p, 0.29, 0.22, 0.36, side=1, swing=0.035)
    hanging_strap(p, -0.29, 0.20, 0.52, side=-1, swing=0.01)
    return p.done()


def gurney_b():
    p = Prop("gurney-b")
    trolley_frame(p, rail_up=(None, None))
    base = f.place(pad(0.545, 1.88, 0.055, 5), (0, 0, 0.708))
    hang = {"Bip01 L UpperArm": Vector((0.80, -0.58, -0.10)), "Bip01 L Forearm": Vector((0.16, -0.10, -0.98)), "Bip01 L Hand": Vector((0.02, 0.06, -1.0)),
            "Bip01 Head": (-6, 0, -16)}
    body = f.place(C.corpse(hang), (-0.05, 0.02, 0.748))
    arm = f.place(C.limb(["Bip01 L Forearm", "Bip01 L Hand", "Bip01 L Finger"], hang, triangles=520), (-0.05, 0.02, 0.748))
    # Slack in both directions: the weight of the cloth then finds the face,
    # the arms, the gap between the legs and the feet.
    s = P.grid("linen.body", 1.45, 2.42, 64, 106)
    start = C.coords(s).copy()
    start[:, 2] = 1.09 + 0.010 * np.sin(start[:, 0] * 31 + 2 * np.sin(start[:, 1] * 3)) + 0.008 * np.sin(start[:, 1] * 24 + start[:, 0] * 5)
    start[:, 0] = start[:, 0] * 0.93 - 0.10
    start[:, 1] = start[:, 1] * 0.965 + 0.02
    bars = [P.box("iron", (0.03, 1.9, 0.03), (k * 0.286, 0, 0.70), b=0) for k in (-1, 1)]
    bars += [P.box("iron", (0.56, 0.03, 0.11), (0, k * 0.955, 0.755), b=0) for k in (-1, 1)]
    C.simulate(s, [base, body, *bars], 75, start=start, friction=25, quality=8, gravity=1.8)
    C.scrap(bars)
    face, chest, halo = P.blot((-0.06, 0.74, 1.0), 0.055, 6, 1.2, 9.0, (1, 1.2, 3)), P.blot((-0.13, 0.34, 1.0), 0.07, 2, 1.1, 7.0, (1, 1.5, 3)), P.blot((-0.12, 0.30, 1.0), 0.14, 8, 0.8, 5.0, (1, 1.3, 3))
    P.bloody(s, lambda q: max(face(q), 0.9 * chest(q), 0.35 * halo(q)))
    C.skin(C.relax(s, 1), 1700, 0.004, [base, body])
    C.scrap([body])
    p.add([C.thin(base, 300), s, arm])
    return p.done()


PROPS = {"bed-a": bed_a, "bed-b": bed_b, "bed-c": bed_c, "bed-child": bed_child, "gurney-a": gurney_a, "gurney-b": gurney_b}
