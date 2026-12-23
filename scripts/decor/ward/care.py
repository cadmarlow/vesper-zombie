# Around the patients: wheelchair, drip stand, night table, screens, trolley.
import bmesh, math, random
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import bits as B
from parts import Prop, rnd


def circle(r, n, plane="yz", at=(0, 0, 0)):
    out = []
    for i in range(n):
        a = math.tau * i / n
        c, s = math.cos(a) * r, math.sin(a) * r
        out.append(Vector(at) + Vector({"yz": (0, c, s), "xy": (c, s, 0), "xz": (c, 0, s)}[plane]))
    return out


def spoked_wheel(p, r, side, spokes=18, bent=0.0):
    """Wheel in the yz plane; `side`: +1 when the push rim is toward +x."""
    wave = lambda v: v + Vector((bent * (v.z / r) * (v.y / r) * 2, 0, 0))
    first = len(p.parts)
    p.tube("rubber", circle(r - 0.013, 28), 0.0135, 5, closed=True)
    rim = [(-0.007, -0.011), (0.004, -0.011), (0.007, -0.004), (0.007, 0.004), (0.004, 0.011), (-0.007, 0.011)]
    p.sweep("steel", circle(r - 0.029, 28), rim, closed=True, up=(1, 0, 0), smooth=40)
    p.tube("steel", circle(r - 0.040, 24, at=(side * 0.034, 0, 0)), 0.0082, 5, closed=True)
    for i in range(5):
        a = math.tau * i / 5 + 0.2
        c, s = math.cos(a), math.sin(a)
        p.tube("steel", [(side * 0.004, c * (r - 0.030), s * (r - 0.030)), (side * 0.034, c * (r - 0.040), s * (r - 0.040))], 0.004, 4)
    p.turn("steel", [(0, -0.034), (0.010, -0.034), (0.022, -0.026), (0.022, -0.020), (0.013, -0.014), (0.013, 0.014), (0.022, 0.020), (0.022, 0.026), (0.010, 0.034), (0, 0.034)], 10, (0, 0, 0), (0, 90, 0), 40)
    for i in range(spokes):
        if i in (4, 11) and bent:
            continue
        a = math.tau * i / spokes
        b = a + (0.55 if i % 4 < 2 else -0.55)
        x = 0.023 if i % 2 else -0.023
        p.tube("steel", [(x, math.cos(b) * 0.020, math.sin(b) * 0.020), (0, math.cos(a) * (r - 0.034), math.sin(a) * (r - 0.034))], 0.0013, 3)
    for ob in p.parts[first:]:
        P.warp(ob, wave)


def wheelchair():
    p = Prop("wheelchair")
    skin = "leather.brown"
    half = 0.212
    for s in (-1, 1):
        x = s * half
        # Arm loop, uprights and rails of a side frame.
        p.tube("steel", [(x, 0.262, 0.705), (x, -0.205, 0.705), (x, -0.215, 0.15)], 0.011, 8, bend=0.07, steps=5)
        p.tube("steel", [(x, 0.235, 0.13), (x, 0.262, 0.62), (x, 0.275, 0.905), (x, 0.395, 0.925)], 0.011, 8, bend=0.05, steps=4)
        p.tube("rubber", [(x, 0.305, 0.914), (x, 0.405, 0.9265)], 0.0145, 8, ends=True)
        p.tube("steel", [(x, -0.212, 0.455), (x, 0.25, 0.435)], 0.0105, 8)
        p.tube("steel", [(x, -0.214, 0.175), (x, 0.237, 0.175)], 0.0105, 8)
        # Rear wheels lean a little; the left one has met a wall.
        with p.move((s * (half + 0.058), 0.205, 0.302), (0, -s * 2.2, 0)):
            spoked_wheel(p, 0.302, s, bent=0.012 if s < 0 else 0)
        p.rod("steel", 0.009, 0.05, (x, 0.205, 0.302), (0, 90 * s, 0), 8)
        p.box("steel", (0.008, 0.05, 0.20), (x, 0.222, 0.29), b=0.002, segments=1)
        # Front castors.
        with p.move((x, -0.235, 0), (0, 0, 28 if s < 0 else -52)):
            r = 0.095
            p.tube("rubber", circle(r - 0.011, 18, at=(0, 0.035, r)), 0.0115, 6, closed=True)
            p.turn("steel", [(0, -0.012), (0.012, -0.012), (0.014, -0.004), (r - 0.018, -0.005), (r - 0.018, 0.005), (0.014, 0.004), (0.012, 0.012), (0, 0.012)], 14, (0, 0.035, r), (0, 90, 0), 30)
            for k in (-1, 1):
                p.plate("steel", [(-0.012, -0.012), (0.012, -0.012), (-0.022, 0.118), (-0.050, 0.118)], 0.003, (k * 0.018, 0.035, r), (0, 0, 90), b=0)
            p.box("steel", (0.04, 0.036, 0.004), (0, 0.0, r + 0.118), b=0)
            p.rod("steel", 0.013, 0.035, (0, 0, r + 0.112), sides=8)
        # Side panel, arm pad, brake.
        guard = p.plate(skin, [(-0.185, 0.475), (0.235, 0.46), (0.245, 0.685), (-0.17, 0.685)], 0.004, (s * (half - 0.001), 0, 0), (0, 0, 90), b=0)
        f.rough(f.dense(guard, 0.14), 0.006, 9, s + 2)
        pad = P.box(skin, (0.048, 0.30, 0.03), (x, 0.03, 0.728), b=0.010, segments=1, cell=0.08)
        p.add(f.rough(pad, 0.005, 16, s + 5))
        p.tube("steel", [(x + s * 0.016, -0.135, 0.44), (x + s * 0.028, -0.115, 0.50), (x + s * 0.03, -0.155, 0.60)], 0.005, 5)
        p.box("steel", (0.012, 0.03, 0.05), (x + s * 0.012, -0.125, 0.45), b=0.002, segments=1)
        # Footrest hangers. One plate is gone, its tube ends in the air.
        end = 0.135 if s < 0 else 0.215
        p.tube("steel", P.spline([(x, -0.212, 0.43), (x, -0.30, 0.42), (x * 0.98, -0.385, 0.33), (x * 0.95, -0.44, end)], 4), 0.0095, 8)
        if s < 0:
            with p.move((x * 0.95, -0.44, 0.13), (14, 0, 6)):
                p.plate("steel", P.rrect(0.15, 0.17, 0.02, 2), 0.006, (0.062, -0.02, 0), (90, 0, 0), b=0.0015)
                for k in range(4):
                    p.box("steel", (0.12, 0.006, 0.003), (0.062, -0.075 + k * 0.035, 0.0035), b=0)
                p.strap(skin, P.spline([(-0.01, 0.055, 0.0), (0.0, 0.10, 0.045), (0.07, 0.125, 0.05), (0.135, 0.09, 0.03), (0.135, 0.055, 0.0)], 3), 0.03, 0.003)
    # Folding cross under the seat.
    for s, y in ((-1, 0.0), (1, 0.018)):
        p.tube("steel", [(-s * half, y, 0.18), (s * half, y, 0.445)], 0.0095, 7)
    p.rod("iron", 0.007, 0.05, (0, -0.014, 0.312), (-90, 0, 0), 6)
    # Hammock seat, burst along one edge; the back hangs by three corners.
    def seat(x, y):
        k = 1 - (x / 0.215) ** 2
        q = Vector((x * 9, y * 9, 2))
        return (x, y + 0.012, 0.462 - 0.045 * y - 0.040 * k * (1 - 0.5 * (y / 0.22) ** 2) + 0.005 * noise.noise(q) + 0.003 * noise.noise(q * 3))
    s = P.grid(skin, 0.43, 0.42, 14, 14, seat)
    p.add(C.skin(s, 170, 0.005, floor=False))
    def back(x, z):
        t = (z + 0.2) / 0.4
        k = 1 - (x / 0.215) ** 2
        loose = max(0.0, (x / 0.215)) ** 2 * max(0.0, (t - 0.55) / 0.45) ** 2
        q = Vector((x * 8, z * 8, 6))
        return (x - 0.09 * loose, 0.262 + 0.016 * t + 0.050 * k * (0.5 + 0.5 * t) - 0.13 * loose + 0.006 * noise.noise(q), 0.675 + z - 0.13 * loose + 0.004 * noise.noise(q * 3))
    s = P.grid(skin, 0.43, 0.40, 14, 14, back)
    p.add(C.skin(s, 190, 0.005, floor=False))
    return p.done()


def iv_stand():
    p = Prop("iv-stand")
    for i in range(5):
        a = math.tau * i / 5 + 0.3
        c, s = math.cos(a), math.sin(a)
        p.sweep("painted.cream", [(c * 0.02, s * 0.02, 0.105), (c * 0.13, s * 0.13, 0.098), (c * 0.265, s * 0.265, 0.075)], P.rrect(0.022, 0.026, 0.006, 1), smooth=50, scales=[1.2, 1, 0.72])
        p.castor((c * 0.255, s * 0.255, 0), 0.026, 0.07)
    first = len(p.parts)
    p.turn("painted.cream", [(0, 0.075), (0.036, 0.075), (0.042, 0.095), (0.034, 0.125), (0.017, 0.150), (0.015, 0.17)], 14)
    p.tube("steel", [(0, 0, 0.12), (0.002, 0, 0.6), (0, 0, 1.12)], 0.0125, 10)
    p.tube("steel", [(0, 0, 1.10), (0.004, 0.002, 1.6), (0.012, 0.004, 1.98)], 0.0078, 8)
    p.rod("steel", 0.0185, 0.05, (0, 0, 1.085), sides=10)
    p.tube("steel", [(0.015, 0, 1.11), (0.048, 0, 1.11)], 0.004, 6)
    p.ball("plastic.black", 0.013, (0.055, 0, 1.11), 8)
    top = Vector((0.012, 0.004, 1.97))
    for i in range(4):
        a = math.tau * i / 4 + 0.5
        d = Vector((math.cos(a), math.sin(a), 0))
        droop = 0.05 if i == 2 else 0
        p.tube("steel", P.spline([top, top + d * 0.05 + Vector((0, 0, 0.012)), top + d * 0.105 + Vector((0, 0, -0.004 - droop)), top + d * 0.128 + Vector((0, 0, 0.018 - droop)), top + d * 0.118 + Vector((0, 0, 0.034 - droop))], 3), 0.004, 5)
    # Glass flask upside down in its wire cradle, tubing trailing.
    hook = top + Vector((math.cos(0.5), math.sin(0.5), 0)) * 0.108 + Vector((0, 0, -0.004))
    base = hook + Vector((0, 0, -0.035))
    with p.move(base, (4, -3, 25)):
        p.turn("glass", [(0, 0), (0.038, 0), (0.042, -0.006), (0.042, -0.125), (0.034, -0.148), (0.014, -0.162), (0.0135, -0.185), (0, -0.185)], 14, smooth=50)
        p.turn("paper", [(0.0425, -0.04), (0.0425, -0.10)], 6, rot=(0, 0, 40), arc=150)
        for z in (-0.02, -0.115):
            p.tube("steel", circle(0.0445, 14, "xy", (0, 0, z)), 0.0014, 3, closed=True)
        for s in (-1, 1):
            p.tube("steel", [(s * 0.0445, 0, -0.115), (s * 0.0445, 0, 0.0), (0, 0, 0.033)], 0.0014, 3)
        p.rod("rubber.red", 0.016, 0.022, (0, 0, -0.203), sides=10)
        p.turn("glass", [(0.004, 0), (0.009, -0.01), (0.009, -0.05), (0.003, -0.06)], 8, (0, 0, -0.212))
    drip = base + Vector((0.0, 0.0, -0.268))
    path = [drip, drip + Vector((0.004, 0.0, -0.15)), Vector((0.07, 0.05, 1.12)), Vector((0.03, 0.03, 0.88)), Vector((-0.025, 0.02, 0.76)), Vector((0.02, -0.03, 0.70)),
            Vector((0.04, 0.02, 0.62)), Vector((0.10, 0.09, 0.34)), Vector((0.13, 0.13, 0.14)), Vector((0.19, 0.12, 0.012)), Vector((0.27, 0.03, 0.006)), Vector((0.24, -0.06, 0.006))]
    p.tube("rubber.red", P.spline(path, 4), 0.0032, 5)
    p.box("steel", (0.012, 0.02, 0.03), drip + Vector((0.006, 0, -0.20)), b=0.002, segments=1)
    for ob in p.parts[first:]:
        P.warp(ob, lambda v: v + Vector((0.020 * (v.z / 2) ** 2, 0.012 * (v.z / 2) ** 2, 0)) if v.z > 0.1 else v)
    return p.done()


def bedside():
    """Enamel night table: drawer half out, door ajar, tray top."""
    p = Prop("bedside")
    c, tubes, w, d = "ceramic.white", "painted.white", 0.40, 0.37
    z0, z1, t = 0.115, 0.745, 0.012
    for s in (-1, 1):
        side = p.box(c, (t, d, z1 - z0), (s * (w - t) / 2, 0, (z0 + z1) / 2), b=0.004, cell=0.2)
        P.dent(side, (s * w / 2, -0.05, 0.42), 0.16, (-s * 0.007, 0, 0))
    p.box(c, (w - 2 * t, 0.006, z1 - z0), (0, d / 2 - 0.004, (z0 + z1) / 2), b=0)
    for z in (z0 + 0.006, 0.415, 0.575):
        p.box(c, (w - 2 * t + 0.002, d - 0.012, 0.010), (0, 0.002, z), b=0, long=0)
    for z in (z0 + 0.012, 0.415, 0.575, z1 - 0.01):
        p.box(c, (w - 2 * t + 0.002, 0.016, 0.022), (0, -d / 2 + 0.010, z), b=0.003, segments=1, long=0)
    # Top with a rolled gallery on three sides.
    p.box(c, (0.42, 0.40, 0.018), (0, 0, z1 + 0.009), b=0.006, long=0)
    p.tube(tubes, [(-0.202, -0.12, z1 + 0.018), (-0.202, -0.08, z1 + 0.050), (-0.202, 0.19, z1 + 0.050), (0.202, 0.19, z1 + 0.050), (0.202, -0.08, z1 + 0.050), (0.202, -0.12, z1 + 0.018)], 0.006, 6, bend=0.03, steps=3)
    for s in (-1, 1):
        for y in (-0.155, 0.155):
            p.tube(tubes, [(s * 0.182, y, z0 + 0.02), (s * 0.186, y * 1.03, 0.062)], 0.012, 8)
            p.castor((s * 0.186, y * 1.03, 0), 0.027, 0.072)
        p.tube("steel", [(s * 0.200, -0.12, 0.64), (s * 0.225, -0.12, 0.64), (s * 0.225, 0.12, 0.64), (s * 0.200, 0.12, 0.64)], 0.005, 6, bend=0.015, steps=2)
    # Drawer.
    with p.move((0.004, -0.135, 0.657), (2.2, 0, 1.6)):
        dw, dh, dd = w - 2 * t - 0.012, 0.118, 0.32
        p.box(c, (dw + 0.006, 0.016, dh + 0.014), (0, -d / 2 + 0.002, 0), b=0.004)
        for s in (-1, 1):
            p.box(c, (0.004, dd, dh - 0.02), (s * dw / 2 - s * 0.004, -d / 2 + dd / 2, -0.004), b=0)
        p.box(c, (dw - 0.01, 0.004, dh - 0.02), (0, -d / 2 + dd, -0.004), b=0)
        p.box("painted.dark", (dw - 0.01, dd, 0.004), (0, -d / 2 + dd / 2, -dh / 2 + 0.010), b=0)
        p.tube("steel", [(-0.045, -d / 2 - 0.006, 0), (-0.045, -d / 2 - 0.028, -0.004), (0.045, -d / 2 - 0.028, -0.004), (0.045, -d / 2 - 0.006, 0)], 0.0045, 6, bend=0.010, steps=2)
        z = -dh / 2 + 0.013
        B.sheet_of_paper(p, (0.04, -0.10, z + 0.002), 12, (0.15, 0.2), 0.03, 3)
        B.syringe(p, (-0.09, -0.12, z), (0, 0, 30))
        B.bottle(p, (0.11, -0.085, z + 0.017), 0.016, 0.06, rot=(90, 0, 70), sides=8)
    # Door, hinged on the right, open.
    with p.move((w / 2 - t - 0.004, -d / 2 + 0.002, 0.262), (0, 0, 62)):
        leaf = p.box(c, (w - 2 * t - 0.008, 0.015, 0.275), (-(w - 2 * t - 0.008) / 2, 0, 0), b=0.004, cell=0.15)
        P.dent(leaf, (-0.2, -0.01, 0.03), 0.13, (0, 0.006, 0))
        p.tube("steel", [(-0.325, -0.008, 0.045), (-0.325, -0.030, 0.045), (-0.325, -0.030, -0.045), (-0.325, -0.008, -0.045)], 0.0045, 6, bend=0.010, steps=2)
        for z in (-0.09, 0.09):
            p.rod("steel", 0.005, 0.04, (0.003, -0.006, z - 0.02), sides=6)
    # In the cupboard and on top.
    with p.move((-0.02, 0.0, z0 + 0.012), (0, 0, 20)):
        p.turn("ceramic", [(0, 0), (0.075, 0), (0.105, 0.03), (0.112, 0.07), (0.122, 0.074), (0.105, 0.082), (0.075, 0.068), (0.095, 0.03), (0, 0.008)], 18, smooth=50)
    top = z1 + 0.018
    B.kidney(p, (0.07, 0.06, top), (0, 0, 25), 0.21, "ceramic.white")
    p.turn("ceramic.white", [(0, 0), (0.034, 0), (0.040, 0.008), (0.042, 0.075), (0.045, 0.078), (0.040, 0.078), (0.037, 0.010), (0, 0.006)], 14, (-0.11, 0.085, top), smooth=50)
    B.bottle(p, (-0.10, -0.06, top + 0.021), 0.021, 0.085, rot=(90, 0, 115))
    return p.done(0.35)


def screen_frame(p, a, b, height=1.75, slot="painted.white"):
    """One leaf of a ward screen between two points of the floor plan."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    up = Vector((0, 0, 1))
    d = (b - a).normalized()
    a2, b2 = a + d * 0.016, b - d * 0.016
    p.tube(slot, [a2 + up * 0.10, a2 + up * (height - 0.011), b2 + up * (height - 0.011), b2 + up * 0.10], 0.011, 8, bend=0.06, steps=4)
    p.tube(slot, [a2 + up * 0.22, b2 + up * 0.22], 0.0085, 6)
    for z in (0.27, height - 0.085):
        p.tube("steel", [a2 + up * z, b2 + up * z], 0.0035, 5)
    return a2, b2, d


def pleats(a, b, z0, z1, folds, seed, slot="linen", ny=10, slack=1.0):
    """Cloth gathered on two rods. Grid with u along the panel, v up."""
    a, b = Vector(a), Vector(b)
    d = b - a
    n = Vector((-d.y, d.x, 0)).normalized()
    nx = folds * 4

    def shape(x, y):
        u, v = x + 0.5, y + 0.5
        gather = 0.45 + 0.55 * math.sin(math.pi * min(1, max(0, v))) ** 0.6
        phase = math.tau * folds * u + 1.3 * math.sin(u * 11 + seed) + 0.9 * noise.noise(Vector((u * 5, v * 2.2, seed)))
        depth = 0.021 * gather * (1 + 0.6 * noise.noise(Vector((u * 9, v * 1.5, seed + 4)))) * slack
        q = a + d * (u + 0.006 * math.sin(phase * 2) * gather)
        belly = 0.018 * math.sin(math.pi * v) * noise.noise(Vector((u * 2, 1, seed)))
        return q + n * (math.sin(phase) * depth + belly) + Vector((0, 0, z0 + (z1 - z0) * v))
    ob = P.grid(slot, 1, 1, nx, ny, shape)
    layer = ob.data.uv_layers[0].data
    long = d.length * 1.6
    for q in layer:
        q.uv = (q.uv[0] * long, q.uv[1] * (z1 - z0))
    return ob


def hang(ob, slack=0.03, frames=26):
    """Let a gathered panel settle between its two rods: the lower hem is
    raised a little, so the pleats buckle and lean like real cotton."""
    start = C.coords(ob).copy()
    z0, z1 = start[:, 2].min(), start[:, 2].max()
    pins = {int(i): 1.0 for i in np.nonzero((start[:, 2] < z0 + 1e-4) | (start[:, 2] > z1 - 1e-4))[0]}
    start[:, 2] += slack * (1 - (start[:, 2] - z0) / (z1 - z0))
    C.simulate(ob, [], frames, start=start, pins=pins, self_hit=False, floor=False, fabric="sheet", quality=6)
    return C.relax(ob, 1, 0.4)


PLAN = [(-0.885, -0.125), (-0.30, 0.150), (0.30, -0.135), (0.885, 0.130)]


def screen_feet(p):
    for i, (x, y) in enumerate(PLAN):
        lean = 80 if i in (0, 3) else 90
        with p.move((x, y, 0), (0, 0, lean)):
            p.tube("painted.white", [(-0.12, 0, 0.082), (0, 0, 0.098), (0.12, 0, 0.082)], 0.010, 6)
            for s in (-1, 1):
                p.castor((s * 0.115, 0, 0), 0.026, 0.078)
        p.tube("painted.white", [(x, y, 0.09), (x, y, 0.16)], 0.010, 6)
        if i in (1, 2):
            for z in (0.45, 1.35):
                p.rod("steel", 0.0085, 0.05, (x, y, z), sides=8)


def curtain_a():
    p = Prop("curtain-a")
    screen_feet(p)
    for i in range(3):
        a, b, d = screen_frame(p, PLAN[i], PLAN[i + 1])
        ob = hang(pleats(a + d * 0.02, b - d * 0.02, 0.262, 1.678, 9, i * 3 + 1, ny=22, slack=rnd(0.8, 1.3)), rnd(0.025, 0.06))
        stains = P.blot((a + (b - a) * 0.55 + Vector((0, 0, 1.0))), 0.10, 4, 1.0, 5.0, (1, 1, 2.2)) if i == 1 else None
        if stains:
            P.bloody(ob, lambda q: 0.85 * stains(q))
        p.add(C.skin(ob, 560, 0.003, floor=False))
    return p.done(0.35)


def rip(ob, columns, column, r0, r1, normal, along, width=0.075):
    """Tear a pleated grid along a wandering line and pull the lips apart."""
    n = columns + 1
    line, x = {}, column
    for r in range(r0, r1 + 1):
        line[r] = x
        x += random.choice((-1, 0, 0, 1))
    path = []
    for r in range(r0, r1):
        a, b = line[r], line[r + 1]
        path += [r * n + k for k in range(a, b + (1 if b >= a else -1), 1 if b >= a else -1)]
    path.append(r1 * n + line[r1])
    path = list(dict.fromkeys(path))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    home = {tuple(round(c, 5) for c in v.co): divmod(v.index, n) for v in bm.verts}
    cut = [bm.edges.get((bm.verts[i], bm.verts[j])) for i, j in zip(path, path[1:])]
    bmesh.ops.split_edges(bm, edges=[e for e in cut if e])
    for v in bm.verts:
        r, k = home[tuple(round(c, 5) for c in v.co)]
        if not r0 < r < r1:
            continue
        side = sum(g.index % columns + 0.5 for g in v.link_faces) / len(v.link_faces) - line[r]
        gape = width * math.sin(math.pi * (r - r0) / (r1 - r0)) ** 0.8 * math.exp(-abs(k - line[r]) / 3.5)
        v.co += (along * math.copysign(1, side) + normal * 0.45) * gape * rnd(0.75, 1.15)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def curtain_b():
    """Same screen after a struggle: a panel torn from its rod, another slit."""
    p = Prop("curtain-b")
    screen_feet(p)
    for i in range(3):
        a, b, d = screen_frame(p, PLAN[i], PLAN[i + 1])
        a, b = a + d * 0.02, b - d * 0.02
        if i == 1:
            # Held by the first quarter of the top hem only.
            ob = pleats(a, b, 0.262, 1.678, 9, 7, ny=26)
            nx = 9 * 4 + 1
            pins = {26 * nx + k: 1.0 for k in range(11)}
            post = [P.box("iron", (0.02, 0.02, 1.7), (*q, 0.85), b=0) for q in PLAN[1:3]] + [P.tube("iron", [a + Vector((0, 0, 0.22)), b + Vector((0, 0, 0.22))], 0.014, 6)]
            C.simulate(ob, post, 70, pins=pins, friction=20)
            C.scrap(post)
            C.relax(ob, 1)
            smear = P.blot((*(a + d * 0.2)[:2], 0.8), 0.12, 5, 1.1, 6.0, (1.2, 1.2, 2.6))
            P.bloody(ob, smear)
            p.add(C.skin(ob, 1000, 0.003))
            continue
        ob = pleats(a, b, 0.262, 1.678, 9, i * 3 + 20, ny=30)
        if i == 2:
            rip(ob, 36, 17, 5, 22, Vector((-d.y, d.x, 0)), d)
        hang(ob, 0.035)
        p.add(C.skin(ob, 700, 0.003, floor=False))
    return p.done(0.35)


def trolley():
    """Dressing trolley: two stainless trays, instruments left as they fell."""
    p = Prop("trolley")
    w, d = 0.70, 0.44
    x, y = w / 2 - 0.012, d / 2 - 0.012
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.tube("steel", [(sx * x, sy * y, 0.10), (sx * x, sy * y, 0.885)], 0.0115, 8, ends=True)
            p.castor((sx * x, sy * y, 0), 0.042, 0.115)
    for z, lip in ((0.255, 0.03), (0.80, 0.026)):
        tray = p.box("steel", (w - 0.02, d - 0.02, 0.006), (0, 0, z), b=0.002, segments=1, cell=0.20, long=0)
        P.dent(tray, (rnd(-0.2, 0.2), rnd(-0.1, 0.1), z), 0.2, (0, 0, -0.006))
        path = [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        p.sweep("steel", path, [(-0.004, -0.001), (lip, -0.001), (lip + 0.003, 0.001), (lip, 0.004), (-0.004, 0.002)], closed=True, up=(0, 0, 1), smooth=40)
    p.tube("steel", [(-x, -y, 0.872), (-x - 0.055, -y, 0.885), (-x - 0.055, y, 0.885), (-x, y, 0.872)], 0.0095, 7, bend=0.04, steps=3)
    p.tube("steel", [(x, -y, 0.868), (x, y, 0.868)], 0.006, 6)
    p.tube("steel", [(-x, y, 0.868), (x, y, 0.868)], 0.006, 6)
    # Stained cloth half pulled off the top.
    z = 0.8035
    cloth = P.grid("linen.green", 0.50, 0.46, 26, 24)
    start = C.coords(cloth).copy()
    for v in start:
        a, b = v[0], v[1]
        v[0], v[1] = 0.09 + a * 0.90, -0.105 + b * 0.92
        v[2] = z + 0.045 + 0.010 * noise.noise(Vector((a * 9, b * 9, 1))) + 0.006 * math.sin(a * 40 + b * 10)
    deck = [P.box("iron", (w, d, 0.03), (0, 0, z - 0.015), b=0), P.box("iron", (w, 0.012, 0.036), (0, -y, z + 0.010), b=0)]
    C.simulate(cloth, deck, 50, start=start, friction=60)
    C.scrap(deck)
    P.bloody(cloth, P.blot((0.06, -0.06, z), 0.065, 3, 0.9, 12.0))
    bvh = C.tree([cloth])
    p.add(C.skin(cloth, 330, 0.003, [tray]))

    def on(x, y):
        hit = bvh.ray_cast(Vector((x, y, 1.2)), Vector((0, 0, -1)))[0]
        return Vector((x, y, (hit.z if hit else z) + 0.003))
    for i, (ix, iy, a, kind) in enumerate(((0.02, -0.03, 12, "f"), (0.07, -0.02, -4, "f"), (0.115, -0.05, 20, "s"), (0.165, 0.0, -15, "f"), (0.21, -0.04, 8, "s"), (-0.04, -0.06, 72, "f"))):
        at = on(ix, iy)
        if kind == "f":
            B.forceps(p, at, (0, 0, a), rnd(0.14, 0.19), rnd(4, 11))
        else:
            B.scalpel(p, at, (0, 0, a))
    B.kidney(p, (-0.20, 0.08, z), (0, 0, 12), 0.25)
    B.syringe(p, (-0.20, 0.075, z + 0.004), (6, 0, 74))
    B.jar(p, (0.10, 0.145, z), 0.042, 0.105)
    B.jar(p, (0.205, 0.15, z), 0.036, 0.085, filled=None)
    B.bottle(p, (0.29, 0.13, z), 0.029, 0.15)
    B.bottle(p, (-0.27, -0.12, z + 0.026), 0.026, 0.12, rot=(90, 0, 200))
    # Lower tray: basin of dirty water marks, folded linen, a saw.
    z = 0.2585
    B.bowl(p, (-0.17, 0.02, z), 0.135, 0.075)
    for k in range(3):
        ob = P.box("linen", (0.24, 0.19, 0.030), (0.15 + rnd(-0.01, 0.01), 0.05 + rnd(-0.01, 0.01), z + 0.016 + k * 0.029), (0, 0, rnd(-7, 7)), b=0.012, cell=0.10)
        p.add(f.rough(ob, 0.006, 11, k))
    with p.move((0.14, -0.145, z + 0.002), (0, 0, 95)):
        p.plate("steel", [(-0.03, -0.13), (0.028, -0.13), (0.02, 0.15), (-0.03, 0.15)], 0.0016, (0, 0, 0.004), (-90, 0, 0), b=0)
        p.box("steel", (0.007, 0.28, 0.010), (0.024, 0.01, 0.005), b=0)
        p.tube("steel", [(0.0, -0.125, 0.006), (-0.035, -0.17, 0.006), (-0.02, -0.225, 0.006), (0.025, -0.215, 0.006), (0.024, -0.125, 0.006)], 0.007, 6, bend=0.02, steps=2)
    return p.done(0.35)


def cabinet_glass():
    """Medicine cabinet: glazed upper doors, one shattered, bottles inside."""
    p = Prop("cabinet-glass", "wall")
    c, posts, w, d, h = "ceramic.white", "painted.white", 0.90, 0.38, 1.80
    foot, mid, t = 0.14, 0.62, 0.022
    y0 = -d
    for s in (-1, 1):
        x = s * (w - t) / 2
        for y in (y0 + t / 2, -t / 2):
            p.box(posts, (t, t, h - 0.03), (x, y, (h - 0.03) / 2), b=0.003, segments=1)
        p.box(c, (0.006, d - 2 * t, mid - foot), (x, -d / 2, (mid + foot) / 2), b=0, cell=0.25)
        for z in (foot, mid, h - 0.045):
            p.box(c, (t, d - 2 * t, t), (x, -d / 2, z), b=0, long=1)
        p.box("glass", (0.003, d - 2 * t, h - 0.05 - mid), (x, -d / 2, (h - 0.045 + mid) / 2), b=0)
    p.box(c, (w - 0.01, 0.005, h - foot - 0.02), (0, -0.0035, (h + foot) / 2 - 0.01), b=0, cell=0.3)
    p.box(c, (w + 0.02, d + 0.012, 0.030), (0, -d / 2 - 0.004, h - 0.015), b=0.008, long=0, cell=0.25)
    for z in (foot, mid):
        p.box(c, (w - 0.02, d - 0.01, 0.014), (0, -d / 2, z), b=0, long=0, cell=0.25)
    for z in (foot, mid, h - 0.045):
        p.box(c, (w - 2 * t, 0.016, t), (0, y0 + 0.012, z), b=0.002, segments=1, long=0)
    # Lower doors, sheet steel; one ajar.
    for s, a in ((-1, 0), (1, 24)):
        with p.move((s * (w / 2 - t), y0 + 0.004, (foot + mid) / 2), (0, 0, a)):
            lw, lh = w / 2 - t - 0.002, mid - foot - t - 0.004
            leaf = p.box(c, (lw, 0.016, lh), (-s * lw / 2, 0, 0), b=0.004, cell=0.22)
            P.dent(leaf, (-s * lw * 0.55, 0, -0.05), 0.16, (0, 0.007, 0))
            p.turn("steel", [(0.006, 0), (0.006, 0.012), (0.013, 0.018), (0.013, 0.024), (0, 0.027)], 10, (-s * (lw - 0.035), -0.008, 0.10), (90, 0, 0), 40)
    # Glazed doors: frame and pane; the right one is smashed and hangs open.
    gh = h - 0.045 - mid - t - 0.006
    zc = (h - 0.045 + mid) / 2
    for s, a in ((-1, 0), (1, 47)):
        with p.move((s * (w / 2 - t), y0 + 0.004, zc), (0, 0, a)):
            lw = w / 2 - t - 0.002
            cx = -s * lw / 2
            path = [(cx - lw / 2 + 0.014, 0, -gh / 2 + 0.014), (cx + lw / 2 - 0.014, 0, -gh / 2 + 0.014), (cx + lw / 2 - 0.014, 0, gh / 2 - 0.014), (cx - lw / 2 + 0.014, 0, gh / 2 - 0.014)]
            p.sweep(posts, path, [(-0.014, -0.009), (0.014, -0.009), (0.014, 0.009), (-0.014, 0.009)], closed=True, up=(0, 0, 1), smooth=30)
            if s < 0:
                p.box("glass", (lw - 0.054, 0.003, gh - 0.054), (cx, 0, 0), b=0)
            else:
                rx, rz = lw / 2 - 0.027, gh / 2 - 0.027
                rim = [(cx + a * rx, b * rz) for a, b in [(-1 + 0.5 * i, -1) for i in range(4)] + [(1, -1 + 0.25 * i) for i in range(8)] + [(1 - 0.5 * i, 1) for i in range(4)] + [(-1, 1 - 0.25 * i) for i in range(8)]]
                p.shatter("glass", rim, (cx + 0.05, 0.08), 9, 0.003, gone=(0, 2, 4, 5, 6, 8, 10, 12, 14, 9, 16), rings=0.5, tilt=0.6)
            p.turn("steel", [(0.006, 0), (0.006, 0.012), (0.013, 0.018), (0.013, 0.024), (0, 0.027)], 10, (-s * (lw - 0.015), -0.009, -0.1), (90, 0, 0), 40)
            for z in (-0.4, 0.4):
                p.rod("steel", 0.0045, 0.05, (0, -0.006, z - 0.025), sides=6, b=0)
    # Glass shelves and what is left of the pharmacy.
    for k, z in enumerate((0.92, 1.20, 1.48)):
        p.box("glass", (w - 2 * t, d - 0.06, 0.006), (0, -d / 2 + 0.012, z), (0, 0 if k != 1 else 2.2, 0), b=0, long=0)
        for s in (-1, 1):
            for y in (-0.08, -0.30):
                p.box("steel", (0.012, 0.012, 0.006), (s * (w / 2 - t - 0.006), y, z - 0.006), b=0)
    z = mid + 0.007
    for i in range(7):
        r, hh = rnd(0.022, 0.036), rnd(0.10, 0.19)
        B.bottle(p, (-0.37 + i * 0.105, rnd(-0.27, -0.10), z), r, hh, random.choice(("glass", "glass.amber", "glass.amber")), sides=7, cork=random.choice(("rubber", None)))
    for i in range(5):
        r, hh = rnd(0.02, 0.032), rnd(0.08, 0.15)
        B.bottle(p, (-0.36 + i * 0.09, rnd(-0.27, -0.10), 0.923), r, hh, random.choice(("glass", "glass.amber")), sides=7)
    B.bottle(p, (0.15, -0.16, 0.923 + 0.028), 0.028, 0.14, rot=(90, 0, 63), sides=9)
    B.bottle(p, (0.30, -0.22, 0.923 + 0.022), 0.022, 0.10, "glass", rot=(90, 0, 130), sides=9)
    for i in range(4):
        p.box(("paper.card", "paper", "painted.green")[i % 3], (rnd(0.05, 0.09), rnd(0.05, 0.09), rnd(0.05, 0.12)), (-0.33 + i * 0.11, -0.15 + rnd(-0.03, 0.03), 1.205 + 0.045), (0, 0, rnd(-20, 20)), b=0.001, segments=1)
    B.jar(p, (-0.30, -0.17, 1.484), 0.05, 0.13)
    B.jar(p, (-0.16, -0.14, 1.484), 0.042, 0.11, filled=None)
    B.kidney(p, (0.17, -0.18, 1.484), (0, 0, 10), 0.24, "ceramic.white", n=14)
    B.bowl(p, (-0.18, -0.19, foot + 0.008), 0.13, 0.08, sides=14)
    for k in range(3):
        p.add(f.rough(P.box("linen", (0.26, 0.2, 0.035), (0.20, -0.18, foot + 0.026 + k * 0.034), (0, 0, rnd(-8, 8)), b=0.012, cell=0.13), 0.006, 9, k))
    return p.done(0.35)


def scale_column():
    """Doctor's beam scale."""
    p = Prop("scale-column")
    c = "painted.cream"
    p.box(c, (0.30, 0.42, 0.055), (0, -0.06, 0.045), b=0.012)
    p.box("rubber", (0.26, 0.32, 0.008), (0, -0.09, 0.076), b=0.002, segments=1, cell=0.12)
    for x in (-0.13, 0.13):
        for y in (-0.25, 0.13):
            p.rod("iron", 0.014, 0.02, (x, y, 0), sides=8)
    p.box(c, (0.12, 0.10, 0.12), (0, 0.10, 0.13), b=0.02)
    p.box(c, (0.052, 0.042, 1.18), (0, 0.10, 0.75), b=0.008, cell=0.3)
    p.box(c, (0.09, 0.07, 0.05), (0, 0.10, 1.35), b=0.012)
    with p.move((0, 0.075, 1.42), (0, 5, 0)):
        for z in (0.0, 0.055):
            p.box("steel", (0.46, 0.006, 0.020), (0, 0, z), b=0.001, segments=1)
        for i in range(21):
            p.box("plastic.black", (0.0012, 0.001, 0.012 if i % 5 == 0 else 0.007), (-0.21 + i * 0.021, -0.0036, 0.055), b=0)
        p.box("iron", (0.036, 0.022, 0.045), (0.07, 0, 0.002), b=0.004)
        p.box("steel", (0.018, 0.016, 0.032), (-0.09, 0, 0.056), b=0.003)
        p.rod("iron", 0.02, 0.04, (-0.23, 0.0, 0.028), (0, -90, 0), 10)
        for s in (-1, 1):
            p.box("steel", (0.008, 0.008, 0.085), (s * 0.225, 0, 0.028), b=0)
    p.box(c, (0.010, 0.05, 0.10), (0.245, 0.09, 1.42), b=0.002, segments=1)
    p.box(c, (0.25, 0.012, 0.014), (0.12, 0.10, 1.37), b=0.002, segments=1)
    # Height rod with its folding arm.
    p.box("steel", (0.016, 0.006, 0.62), (0, 0.128, 1.62), b=0.001, segments=1)
    p.box("steel", (0.014, 0.16, 0.004), (0, 0.045, 1.86), (0, 0, 14), b=0)
    return p.done(0.35)


PROPS = {"wheelchair": wheelchair, "iv-stand": iv_stand, "bedside": bedside, "curtain-a": curtain_a, "curtain-b": curtain_b, "trolley": trolley, "cabinet-glass": cabinet_glass, "scale-column": scale_column}
