# Theatre equipment and radiology.
import bmesh, math
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import bits as B
from parts import Prop, rnd
from surgery import upholstery
from technical import gauge


def even(points, pitch, steps=8):
    """Points at a constant pitch along a smooth curve."""
    path = P.spline(points, steps)
    run = [0.0]
    for a, b in zip(path, path[1:]):
        run.append(run[-1] + (b - a).length)
    n, out, k = max(3, round(run[-1] / pitch)), [], 0
    for i in range(n + 1):
        d = run[-1] * i / n
        while k < len(path) - 2 and run[k + 1] < d:
            k += 1
        out.append(path[k].lerp(path[k + 1], (d - run[k]) / max(1e-9, run[k + 1] - run[k])))
    return out


def hose(p, points, r=0.013, pitch=0.017, slot="rubber", sides=6):
    """Corrugated breathing hose."""
    pts = even(points, pitch)
    p.tube(slot, pts, r, sides, scales=[1.0 if i % 2 else 0.80 for i in range(len(pts))])


def chain(p, points, link=0.036, wire=0.0034, slot="steel"):
    """Welded chain: every link is turned a quarter from the one before."""
    pts = even(points, link * 0.74)
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        c, d = (a + b) / 2, (b - a).normalized()
        side = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized()
        if i % 2:
            side = d.cross(side)
        u, v = d * link / 2, side * link * 0.30
        p.tube(slot, [c + u, c + u * 0.5 + v, c - u * 0.5 + v, c - u, c - u * 0.5 - v, c + u * 0.5 - v], wire, 4, closed=True)


def cylinder(p, at=(0, 0, 0), rot=(0, 0, 0), r=0.105, h=1.45, body="painted.white", shoulder="painted.blue", cap=False, sides=16, words=None):
    """Steel gas cylinder on its foot ring, colour code on the shoulder."""
    with p.move(at, rot):
        top = h - r * 1.05
        p.turn(body, [(0, 0.014), (r * 0.80, 0.014), (r * 0.86, 0), (r * 0.98, 0.002), (r, 0.03), (r, top * 0.5), (r, top)], sides, smooth=40)
        p.turn(shoulder, [(r, top), (r * 0.965, top + r * 0.30), (r * 0.80, top + r * 0.64), (r * 0.50, top + r * 0.88), (r * 0.34, top + r * 0.97), (r * 0.34, h + 0.012)], sides, smooth=60)
        if words:
            p.turn("paper", [(r * 1.004, top - 0.26), (r * 1.004, top - 0.10)], 6, rot=(0, 0, -140), arc=100)
            p.text("painted.dark", words, 0.045, (0, -r * 1.012, top - 0.18), res=1)
        if cap:
            # Tulip cap with its two windows.
            p.turn("iron", [(r * 0.44, h - 0.01), (r * 0.46, h + 0.10), (r * 0.36, h + 0.135), (0, h + 0.14)], 12, smooth=50)
            for s in (-1, 1):
                p.box("plastic.black", (0.034, 0.002, 0.05), (0, s * r * 0.45, h + 0.05), b=0)
            return
        p.turn("brass", [(r * 0.24, h), (r * 0.24, h + 0.03), (r * 0.17, h + 0.04), (r * 0.17, h + 0.085), (0, h + 0.09)], 10, smooth=40)
        p.rod("brass", r * 0.15, 0.045, (0, 0, h + 0.055), (90, 0, 0), 8, b=0.002)
        with p.move((0, 0, h + 0.10), (0, 0, rnd(0, 90))):
            p.turn("painted.dark", [(0.010, 0), (0.034, 0.002), (0.037, 0.010), (0.034, 0.018), (0, 0.020)], 9, smooth=50)


def regulator(p, at, yaw=0, needles=(20, -80)):
    """Pressure reducer: body, two gauges, regulating screw, outlet."""
    with p.move(at, (0, 0, yaw)):
        p.tube("brass", [(0, 0, 0), (0, -0.07, 0)], 0.011, 8)
        p.turn("brass", [(0, -0.026), (0.030, -0.024), (0.034, -0.008), (0.034, 0.012), (0.022, 0.024), (0, 0.024)], 12, (0, -0.075, 0), (90, 0, 0), 40)
        p.rod("steel", 0.006, 0.05, (0, -0.10, 0), (90, 0, 0), 6)
        p.tube("steel", [(-0.02, -0.142, 0), (0.02, -0.142, 0)], 0.004, 5)
        for s, a in zip((-1, 1), needles):
            p.tube("brass", [(0, -0.072, 0.02), (s * 0.045, -0.072, 0.052)], 0.006, 6)
            gauge(p, (s * 0.052, -0.088, 0.082), (0, 0, 0), 0.032, a, sides=12, ticks=5)
        p.tube("brass", [(0, -0.075, -0.03), (0, -0.075, -0.066)], 0.007, 6)


def cylinders():
    """Two gas cylinders chained to their stand, a third one rolled away."""
    p = Prop("cylinders")
    # Stand: base plate, back rail, two cradles.
    p.box("painted.grey", (0.62, 0.32, 0.012), (-0.10, 0.18, 0.012), b=0.003, segments=1)
    for x in (-0.39, 0.19):
        p.tube("painted.grey", [(x, 0.30, 0.0), (x, 0.32, 1.12)], 0.015, 8, ends=True)
    for z in (0.42, 1.02):
        p.box("painted.grey", (0.61, 0.007, 0.050), (-0.10, 0.306 + 0.018 * z / 1.1, z), b=0.0015, segments=1)
        for x in (-0.245, 0.045):
            p.sweep("painted.grey", [(x + 0.108 * math.cos(a), 0.196 + 0.108 * math.sin(a), z) for a in [math.radians(18 + 24 * i) for i in range(7)]], [(-0.022, -0.002), (0.022, -0.002), (0.022, 0.002), (-0.022, 0.002)], smooth=40)
    cylinder(p, (-0.245, 0.195, 0.019), (0.6, 0, 14), h=1.42, body="ceramic.white", shoulder="painted.blue", words="N2O")
    cylinder(p, (0.045, 0.190, 0.019), (-0.5, 0.4, -20), h=1.40, body="ceramic.cream", shoulder="ceramic.white", words="O2")
    regulator(p, (0.045, 0.145, 1.474), -20)
    # Chain drawn tight around both, its end hanging.
    r = 0.112
    loop = [(-0.41, 0.300, 1.055), (-0.375, 0.20, 1.045)] + [(-0.245 + r * 1.06 * math.cos(math.radians(a)), 0.195 + r * 1.06 * math.sin(math.radians(a)), 1.035) for a in (200, 235, 270)] + \
           [(-0.10, 0.092, 1.018)] + [(0.045 + r * 1.06 * math.cos(math.radians(a)), 0.19 + r * 1.06 * math.sin(math.radians(a)), 1.030) for a in (270, 305, 340)] + [(0.178, 0.21, 1.035), (0.210, 0.292, 1.040)]
    chain(p, loop)
    chain(p, [(0.212, 0.290, 1.035), (0.225, 0.272, 0.98), (0.222, 0.268, 0.86), (0.226, 0.27, 0.78)])
    # The fallen one rolled against the stand.
    with p.move((-0.74, -0.16, 0.1055), (0, 0, -7)):
        cylinder(p, (0, 0, 0), (0, 90, 0), h=1.36, body="painted.grey", shoulder="painted.yellow", cap=True)
    return p.done(0.4)


def anaesthesia():
    """Anaesthetic trolley of the seventies: gas on the back, flowmeters above
    the worktop, bellows under their glass, the mask still on its hose."""
    p = Prop("anaesthesia")
    c = "painted.cream"
    for s in (-1, 1):
        x = s * 0.285
        p.sweep(c, [(x, -0.27, 0.125), (x, 0.0, 0.125), (x, 0.30, 0.125)], P.rrect(0.030, 0.036, 0.005, 1), smooth=40)
        for y in (-0.235, 0.265):
            p.castor((x, y, 0), 0.048, 0.115, "painted.dark")
        p.tube(c, [(x, -0.20, 0.13), (x, -0.20, 0.845)], 0.013, 8)
        p.tube(c, [(x, 0.17, 0.13), (x, 0.17, 1.46)], 0.013, 8)
        p.tube("steel", [(x, -0.235, 0.868), (x, -0.275, 0.90), (x, -0.275, 0.905)], 0.008, 6)
    p.tube(c, [(-0.285, 0.17, 1.46), (0.285, 0.17, 1.46)], 0.013, 8)
    p.tube("steel", [(-0.285, -0.275, 0.905), (0.285, -0.275, 0.905)], 0.010, 8)
    p.box("plastic.zinc", (0.55, 0.45, 0.018), (0, -0.01, 0.150), b=0.003, segments=1)
    # Drawer unit, one drawer forced.
    p.box("ceramic.cream", (0.54, 0.36, 0.30), (0, -0.015, 0.665), b=0.006, segments=1)
    for i, (z, h, out) in enumerate(((0.745, 0.115, 0.0), (0.605, 0.145, 0.085))):
        with p.move((0, -0.196 - out, z), (0, 0, 1.4 if out else 0)):
            p.box("ceramic.cream", (0.505, 0.018, h), b=0.005, segments=1)
            p.tube("steel", [(-0.07, -0.008, 0.02), (-0.07, -0.034, 0.02), (0.07, -0.034, 0.02), (0.07, -0.008, 0.02)], 0.005, 6, bend=0.012, steps=2)
            if out:
                for s in (-1, 1):
                    p.box("plastic.zinc", (0.004, out + 0.02, h - 0.03), (s * 0.235, out / 2 + 0.018, 0), b=0)
                p.box("plastic.black", (0.47, out + 0.01, 0.004), (0, out / 2 + 0.014, -h / 2 + 0.03), b=0)
                for k in range(4):
                    B.syringe(p, (-0.15 + 0.09 * k, 0.045, -h / 2 + 0.036), (0, 0, 88 + rnd(-14, 14)), 0.8)
    # Worktop with its lip.
    p.box("plastic.zinc", (0.60, 0.42, 0.014), (0, -0.01, 0.846), b=0.003, segments=1)
    p.tube("steel", [(x, y, 0.857) for x, y in P.rrect(0.596, 0.416, 0.02, 2, (0, -0.01))], 0.005, 5, closed=True)
    # Panel: flowmeters on the left, gauges on the right.
    y = 0.135
    p.box("ceramic.green", (0.545, 0.085, 0.37), (0, y + 0.01, 1.245), b=0.008, segments=1)
    front = y - 0.0335
    p.box("ceramic.white", (0.215, 0.004, 0.285), (-0.145, front, 1.262), b=0.001, segments=1)
    for i, tint in enumerate(("ceramic.white", "painted.blue", "painted.yellow", "plastic.black")):
        x = -0.220 + 0.050 * i
        p.box("plastic.black", (0.026, 0.0012, 0.235), (x, front - 0.0026, 1.275), b=0)
        for k in range(6):
            p.box("paper", (0.009, 0.0008, 0.0014), (x + 0.007, front - 0.0036, 1.18 + 0.036 * k), b=0)
        p.turn("glass", [(0.0065, 0), (0.0085, 0.225)], 8, (x, front - 0.014, 1.162))
        p.turn("steel", [(0, 0), (0.0062, 0.003), (0.0036, 0.016), (0, 0.016)], 7, (x, front - 0.014, 1.166 + rnd(0, 0.03)))
        for z in (1.155, 1.388):
            p.box("steel", (0.024, 0.026, 0.014), (x, front - 0.013, z), b=0.002, segments=1)
        p.turn(tint, [(0.008, 0), (0.0165, 0.004), (0.0165, 0.018), (0.013, 0.023), (0, 0.023)], 10, (x, front - 0.002, 1.098), (90, 0, 0), 40)
    for x, z, a, r in ((0.075, 1.335, -70, 0.043), (0.190, 1.335, -100, 0.043), (0.132, 1.205, 35, 0.055)):
        gauge(p, (x, front - 0.006, z), (0, 0, 0), r, a, "steel", sides=14, ticks=7)
    p.box("painted.red", (0.075, 0.005, 0.026), (0.132, front - 0.002, 1.115), b=0.001, segments=1)
    # Bellows in their cylinder, dropped to the bottom.
    x, z = 0.185, 0.858
    with p.move((x, -0.085, z)):
        p.turn("steel", [(0, 0), (0.088, 0), (0.088, 0.016), (0.080, 0.022), (0, 0.022)], 16, smooth=40)
        fold = [(0.0, 0.024)]
        for k in range(6):
            fold += [(0.050, 0.026 + 0.0165 * k), (0.066, 0.034 + 0.0165 * k)]
        fold += [(0.050, 0.126), (0.050, 0.136), (0, 0.136)]
        p.turn("rubber", fold, 14, smooth=30)
        p.rod("steel", 0.045, 0.006, (0, 0, 0.136), sides=12)
        p.turn("glass", [(0.079, 0.018), (0.079, 0.250)], 16)
        p.turn("steel", [(0.074, 0.246), (0.086, 0.246), (0.086, 0.262), (0.070, 0.268), (0, 0.268)], 16, smooth=40)
        for a in (30, 150, 270):
            q = (0.0835 * math.cos(math.radians(a)), 0.0835 * math.sin(math.radians(a)))
            p.tube("steel", [(*q, 0.01), (*q, 0.25)], 0.003, 4)
    # Vaporiser and absorber canister.
    with p.move((-0.005, -0.03, 0.853)):
        p.turn("steel", [(0, 0), (0.048, 0), (0.050, 0.01), (0.050, 0.105), (0.044, 0.118), (0, 0.118)], 14, smooth=40)
        p.turn("plastic.black", [(0.045, 0.118), (0.048, 0.122), (0.048, 0.150), (0.040, 0.156), (0, 0.156)], 14, smooth=40)
        p.turn("paper", [(0.0506, 0.040), (0.0506, 0.085)], 7, rot=(0, 0, -150), arc=120)
    with p.move((-0.285, -0.20, 0)):
        p.tube("steel", [(0, 0.0, 0.80), (-0.10, 0, 0.80)], 0.009, 7)
        at = (-0.115, 0, 0.60)
        p.turn("plaster", [(0.049, 0.012), (0.049, 0.142), (0.03, 0.150), (0, 0.146)], 12, at, smooth=60)
        p.turn("glass", [(0.054, 0.006), (0.054, 0.190)], 14, at)
        for z in (0.0, 0.190):
            p.turn("steel", [(0, 0), (0.059, 0), (0.059, 0.018), (0, 0.018)], 14, (at[0], at[1], at[2] + z), smooth=30)
        p.tube("steel", [(at[0], 0, 0.80), (at[0], 0, 0.86), (at[0], -0.05, 0.86)], 0.013, 8, bend=0.02, steps=2)
        p.tube("steel", [(at[0], 0, 0.60), (at[0], 0, 0.565), (at[0], -0.05, 0.565)], 0.013, 8, bend=0.02, steps=2)
        # Bag, collapsed, below the canister.
        bag = P.turn("rubber", [(0.013, 0), (0.014, -0.03), (0.040, -0.075), (0.056, -0.13), (0.050, -0.19), (0.026, -0.235), (0, -0.245)], 14, (at[0], 0.02, 0.578), smooth=180)
        P.warp(bag, lambda v: Vector((at[0] + (v.x - at[0]) * (1.05 + 0.12 * math.sin(v.z * 30)), 0.02 + (v.y - 0.02) * (0.42 + 0.10 * math.sin(v.z * 40 + 9 * v.x)), v.z)) + noise.noise_vector(v * 16) * 0.012)
        p.add(bag)
    # Two hoses to the Y-piece and its mask, thrown over the worktop.
    mask = Vector((-0.10, -0.300, 0.70))
    hose(p, [(-0.40, -0.255, 0.86), (-0.38, -0.36, 0.84), (-0.27, -0.40, 0.72), (-0.18, -0.36, 0.735), mask + Vector((-0.012, 0.0, 0.055))])
    hose(p, [(0.185, -0.175, 0.875), (0.16, -0.28, 0.895), (0.07, -0.335, 0.90), (-0.03, -0.345, 0.84), mask + Vector((0.015, 0.0, 0.055))])
    with p.move(tuple(mask), (18, 8, 12)):
        p.tube("steel", [(0, 0, 0.055), (0, 0, 0.012)], 0.014, 8)
        ring = lambda w, h, z, dy=0: [Vector((w * math.cos(a) * (1 - 0.22 * math.sin(a)), h * math.sin(a) + dy, z)) for a in [math.tau * i / 14 for i in range(14)]]
        p.loft("rubber", [ring(0.015, 0.015, 0.012), ring(0.030, 0.036, 0.0), ring(0.040, 0.050, -0.022), ring(0.047, 0.060, -0.040), ring(0.049, 0.063, -0.050), ring(0.042, 0.054, -0.056), ring(0.034, 0.044, -0.044), ring(0.02, 0.028, -0.012)], start=False, smooth=60)
    # Cylinders in their yokes at the back.
    for x, tint, words in ((-0.13, "painted.blue", None), (0.13, "ceramic.white", None)):
        cylinder(p, (x, 0.292, 0.152), (0, 0, 180), r=0.070, h=0.84, body="painted.white", shoulder=tint, sides=12)
        p.sweep("steel", [(x + 0.074 * math.cos(a), 0.292 + 0.074 * math.sin(a), 0.62) for a in [math.radians(-20 + 22 * i) for i in range(11)]], [(-0.012, -0.0015), (0.012, -0.0015), (0.012, 0.0015), (-0.012, 0.0015)], smooth=40)
        p.box("steel", (0.062, 0.10, 0.032), (x, 0.235, 1.030), b=0.004, segments=1)
        p.tube("brass", P.spline([(x, 0.19, 1.03), (x * 0.9, 0.195, 1.09), (x * 0.4 + 0.02, 0.19, 1.10), (x * 0.4, 0.17, 1.15)], 3), 0.0035, 5)
    # Mains lead, coiled on the lower shelf and trailing.
    coil = [(0.13 + 0.085 * math.cos(a) * (1 + 0.05 * math.sin(3 * a)), -0.03 + 0.075 * math.sin(a), 0.166 + 0.0016 * a) for a in [0.55 * i for i in range(24)]]
    p.tube("rubber", coil + P.spline([coil[-1], (0.24, -0.16, 0.185), (0.262, -0.262, 0.155), (0.24, -0.29, 0.03), (0.16, -0.36, 0.005), (0.03, -0.34, 0.005), (-0.02, -0.40, 0.005)], 3)[1:], 0.0042, 4)
    return p.done(0.4)


def scrub_sink():
    """Surgeons' trough, taps worked with the elbows."""
    p = Prop("scrub-sink", "wall")
    c, w, rim = "ceramic.white", 1.50, 0.92
    ring = lambda a, d, z, r, y=None: [Vector((x, yy - 0.012 - d / 2 if y is None else yy + y, z)) for x, yy in P.rrect(a, d, r, 3)]
    p.loft(c, [ring(1.20, 0.36, 0.665, 0.05), ring(1.32, 0.42, 0.680, 0.07), ring(1.44, 0.48, 0.755, 0.06), ring(1.485, 0.515, rim - 0.055, 0.045), ring(w, 0.525, rim - 0.045, 0.045), ring(w, 0.525, rim - 0.012, 0.045)], end=False, smooth=50)
    holes = [P.rrect(0.62, 0.345, 0.07, 4, (s * 0.355, -0.285)) for s in (-1, 1)]
    top = P.plate(c, P.rrect(w, 0.525, 0.045, 3, (0, -0.2745)), 0.012, b=0.004, holes=holes)
    p.add(f.place(top, (0, 0, rim - 0.006), (-90, 0, 0)))
    for s in (-1, 1):
        bowl = lambda k, z, r: [Vector((s * 0.355 + x, -0.285 + y, z)) for x, y in P.rrect(0.62 * k, 0.345 * k, r, 4)]
        basin = P.loft(c, [bowl(1.0, rim - 0.004, 0.07), bowl(0.975, rim - 0.03, 0.07), bowl(0.94, 0.80, 0.07), bowl(0.80, 0.722, 0.08), bowl(0.45, 0.708, 0.06), bowl(0.12, 0.702, 0.018)], start=False, smooth=60)
        basin.data.flip_normals()
        if s > 0:
            P.bloody(basin, lambda v: 0.85 * max(P.blot((0.44, -0.25, 0.71), 0.13, 3, 0.8, 8.0, (1.3, 1, 2))(v), P.blot((0.30, -0.14, 0.82), 0.06, 5, 0.9, 12.0, (0.6, 1, 2.4))(v)))
        p.add(P.sooty(basin, lambda v: 0.55 * max(0, 0.35 + noise.noise(v * 8)) * (1 if v.z < 0.74 else 0.35)))
        p.turn("steel", [(0.030, 0.0015), (0.026, 0.004), (0.020, 0.0), (0, -0.002)], 12, (s * 0.355, -0.285, 0.7045), smooth=40)
        for k in range(3):
            p.box("plastic.black", (0.030 - 0.008 * abs(k - 1), 0.005, 0.0008), (s * 0.355, -0.285 + (k - 1) * 0.011, 0.7046), b=0)
        # Trap and waste.
        p.turn("steel", [(0.028, 0.640), (0.034, 0.645), (0.034, 0.668), (0.024, 0.672)], 10, (s * 0.355, -0.24, 0), smooth=40)
        p.tube("steel", [(s * 0.355, -0.24, 0.665), (s * 0.355, -0.24, 0.40), (s * 0.355, -0.135, 0.40), (s * 0.355, -0.135, 0.53), (s * 0.355, 0.0, 0.53)], 0.019, 9, bend=0.05, steps=4)
        p.turn("steel", [(0.019, 0), (0.036, 0.002), (0.036, 0.006), (0.021, 0.012)], 10, (s * 0.355, 0, 0.53), (90, 0, 0), 40)
        # Cast bracket.
        p.plate("painted.white", [(-0.47, 0.660), (-0.47, 0.630), (-0.16, 0.560), (-0.045, 0.40), (0, 0.38), (0, 0.660)], 0.034, (s * 0.60, 0, 0), (0, 0, 90), b=0.006, holes=[[(-0.30, 0.628), (-0.15, 0.595), (-0.055, 0.50), (-0.04, 0.628)]])
    # Splash back with its cove, one corner knocked off.
    back = p.plate(c, [(-0.75, rim - 0.02), (0.75, rim - 0.02), (0.75, 1.40), (-0.69, 1.40), (-0.715, 1.365), (-0.75, 1.34)], 0.030, (0, -0.0165, 0), b=0.007, segments=2)
    P.sooty(back, lambda v: 0.5 * max(0, 1 - abs(v.x + 0.355) / 0.035 if v.x < 0 else 1 - abs(v.x - 0.36) / 0.05) * (v.z < 1.10) + 0.25 * (v.z < 0.96))
    # Mixers: two long levers each, one of them bent down.
    for s in (-1, 1):
        x0, z = s * 0.355, 1.185
        p.tube("steel", [(x0 - 0.11, -0.075, z), (x0 + 0.11, -0.075, z)], 0.015, 9, ends=True)
        for t in (-1, 1):
            x = x0 + t * 0.10
            p.turn("steel", [(0.030, 0), (0.030, 0.006), (0.017, 0.016), (0.015, 0.05)], 12, (x, -0.0315, z), (90, 0, 0), 50)
            p.turn("steel", [(0.016, -0.022), (0.021, -0.014), (0.021, 0.020), (0.014, 0.030), (0, 0.032)], 10, (x, -0.075, z), smooth=50)
            fall = -30 if (s, t) == (1, 1) else rnd(2, 9)
            with p.move((x, -0.075, z + 0.028), (fall, 0, t * -22 + rnd(-8, 8))):
                p.sweep("steel", P.spline([(0, 0.012, 0), (0, -0.05, 0.010), (0, -0.13, 0.016), (0, -0.215, 0.010)], 3), P.rrect(0.008, 0.020, 0.0035, 1), up=(0, 0, 1), smooth=60, scales=[1.2, 1.1, 1.0, 0.95, 0.9, 0.9, 0.95, 1.05, 1.2, 1.35])
        p.tube("steel", [(x0, -0.075, z), (x0, -0.075, z + 0.115), (x0, -0.255, z + 0.115), (x0, -0.255, z + 0.055)], 0.011, 9, bend=0.055, steps=4)
        p.turn("steel", [(0.011, 0), (0.014, -0.002), (0.014, -0.018), (0.010, -0.018)], 9, (x0, -0.255, z + 0.058), smooth=40)
    # Soap bottle on its lever, brush and a used pair of gloves in between.
    p.box("steel", (0.075, 0.012, 0.11), (0, -0.038, 1.20), b=0.003, segments=1)
    B.bottle(p, (0, -0.090, 1.10), 0.034, 0.155, "glass", label=True, cork="steel", sides=12)
    p.tube("steel", [(0, -0.04, 1.085), (0, -0.09, 1.075), (0, -0.23, 1.055)], 0.005, 6, bend=0.02, steps=2)
    p.box("steel", (0.060, 0.045, 0.003), (0, -0.248, 1.052), (6, 0, 0), b=0.001, segments=1)
    p.box("oldwood", (0.10, 0.040, 0.016), (-0.02, -0.075, rim + 0.026), (0, 0, 14), b=0.005, segments=1)
    p.box("bone", (0.092, 0.034, 0.018), (-0.02, -0.075, rim + 0.009), (0, 0, 14), b=0)
    # Supplies coming out of the wall.
    for s in (-1, 1):
        p.tube("brass", [(s * 0.07, 0, 0.60), (s * 0.07, -0.045, 0.60), (s * 0.07, -0.045, 0.72)], 0.009, 7, bend=0.02, steps=2)
    return p.done(0.4)


def xray():
    """Bucky table and floor column; the tube still aims at the table."""
    p = Prop("xray")
    c, k = "ceramic.cream", "painted.cream"
    # Pedestal, foot plate, moving top.
    p.box("painted.dark", (1.10, 0.52, 0.045), (-0.10, -0.12, 0.0225), b=0.010, segments=1)
    p.box(c, (0.92, 0.42, 0.50), (-0.10, -0.12, 0.295), b=0.020, cell=0.25)
    p.box("steel", (0.86, 0.004, 0.012), (-0.10, -0.331, 0.47), b=0)
    p.plate("plastic.black", P.rrect(0.20, 0.08, 0.008, 1), 0.006, (-0.35, -0.333, 0.36), b=0.001)
    for i, slot in enumerate(("ceramic.green", "painted.red", "plastic.cream")):
        p.rod(slot, 0.011, 0.010, (-0.40 + 0.05 * i, -0.335, 0.36), (90, 0, 0), 9)
    p.box(k, (1.30, 0.50, 0.050), (-0.05, -0.12, 0.575), b=0.008, segments=1)
    z = 0.735
    for s in (-1, 1):
        p.sweep("steel", [(-1.03, -0.12 + s * 0.335, z - 0.012), (0, -0.12 + s * 0.335, z - 0.012), (1.03, -0.12 + s * 0.335, z - 0.012)], P.rrect(0.050, 0.022, 0.004, 1), smooth=40)
        p.box(k, (1.7, 0.030, 0.060), (0, -0.12 + s * 0.235, z - 0.065), b=0.005, segments=1)
    for x in (-0.55, 0.45):
        p.box(k, (0.07, 0.46, 0.075), (x, -0.12, 0.635), b=0.006, segments=1)
    top = P.box("plastic.black", (2.06, 0.65, 0.026), (0, -0.12, z), b=0.006, segments=1, cell=0.34, long=0)
    P.bloody(top, P.blot((0.42, -0.06, z), 0.17, 8, 0.7, 6.0, (1.5, 1, 1)))
    p.add(top)
    # Film tray half out of its slot.
    p.box("plastic.zinc", (0.46, 0.46, 0.010), (0.12, -0.31, z - 0.060), (0, 0, -4), b=0.002, segments=1)
    p.box("painted.dark", (0.36, 0.40, 0.014), (0.12, -0.34, z - 0.048), (0, 0, -2), b=0.003, segments=1)
    p.tube("steel", [(0.02, -0.535, z - 0.058), (0.02, -0.565, z - 0.058), (0.20, -0.575, z - 0.058), (0.20, -0.548, z - 0.058)], 0.006, 6, bend=0.01, steps=2)
    # Cracked pad under the head, compression band with its crank.
    upholstery(p, 0.42, 0.56, 0.045, (-0.73, -0.40, z + 0.008), (0, 0, 2), 4, plate=False, slot="leather.brown")
    band = [(0.30, -0.470, z - 0.02), (0.30, -0.468, z + 0.035), (0.305, -0.40, z + 0.030), (0.31, -0.28, z + 0.017), (0.31, -0.10, z + 0.017), (0.315, 0.05, z + 0.018), (0.31, 0.19, z + 0.032), (0.305, 0.230, z + 0.030), (0.30, 0.232, z - 0.02)]
    p.strap("linen", P.spline(band, 3), 0.20, 0.003)
    P.bloody(p.parts[-1], P.blot((0.33, -0.10, z), 0.11, 2, 0.7, 9.0))
    p.box("steel", (0.24, 0.028, 0.055), (0.30, -0.484, z - 0.02), b=0.005, segments=1)
    p.tube("steel", [(0.43, -0.49, z - 0.02), (0.47, -0.49, z - 0.02), (0.47, -0.55, z - 0.055)], 0.007, 6)
    p.rod("plastic.black", 0.012, 0.045, (0.47, -0.545, z - 0.052), (0, 90, 0), 8)
    # Column on its floor rail, counterweight cable.
    x, y = 0.42, 0.385
    p.box("iron", (2.0, 0.115, 0.022), (0, y, 0.011), b=0.004, segments=1)
    for s in (-1, 1):
        p.tube("steel", [(-1.0, y + s * 0.036, 0.027), (1.0, y + s * 0.036, 0.027)], 0.009, 6)
    p.box(k, (0.36, 0.185, 0.115), (x, y, 0.092), b=0.014)
    col = p.sweep(c, [(x, y, 0.14), (x, y, 1.1), (x, y, 2.14)], P.rrect(0.125, 0.155, 0.016, 2), up=(0, 1, 0), smooth=40)
    P.sooty(col, lambda v: 0.4 * max(0, noise.noise(Vector((v.x * 9, v.y * 9, v.z * 2)))))
    for s in (-1, 1):
        p.box("steel", (0.014, 0.010, 1.86), (x + s * 0.050, y - 0.066, 1.16), b=0.002, segments=1)
    p.box(k, (0.185, 0.155, 0.075), (x, y, 2.165), b=0.012, segments=1)
    p.turn("painted.dark", [(0.012, -0.012), (0.048, -0.012), (0.042, 0), (0.048, 0.012), (0.012, 0.012)], 14, (x, y - 0.066, 2.155), (0, 90, 0), 30)
    # Carriage, arm, tube head: a lead-lined cylinder and its collimator.
    h = 1.62
    p.box(k, (0.215, 0.205, 0.255), (x, y - 0.005, h), b=0.018)
    p.tube("steel", [(x, y - 0.115, h + 0.12), (x, y - 0.095, h + 0.25), (x, y - 0.112, 2.15)], 0.0035, 5)
    p.tube("steel", [(x, y - 0.10, h), (x, -0.045, h)], 0.031, 12)
    p.rod("iron", 0.044, 0.05, (x, -0.02, h), (90, 0, 0), 12, b=0.006)
    with p.move((x, -0.135, h), (0, 9, 0)):
        p.turn(k, [(0, -0.265), (0.055, -0.262), (0.078, -0.235), (0.082, -0.225), (0.082, -0.09), (0.098, -0.075), (0.098, 0.075), (0.082, 0.09), (0.082, 0.225), (0.078, 0.235), (0.055, 0.262), (0, 0.265)], 18, (0, 0, 0), (0, 90, 0), 40)
        for s in (-1, 1):
            p.turn("steel", [(0.0835, -0.007), (0.0865, -0.005), (0.0865, 0.005), (0.0835, 0.007)], 18, (s * 0.20, 0, 0), (0, 90, 0), 30)
            p.turn("rubber", [(0.024, 0), (0.026, 0.05), (0.018, 0.09), (0.017, 0.12)], 9, (s * 0.205, 0.035, 0.065), (-32, s * 12, 0), 60)
        p.turn(k, [(0.060, -0.092), (0.066, -0.10), (0.066, -0.118), (0.05, -0.12)], 14, smooth=40)
        p.box(c, (0.185, 0.185, 0.125), (0, 0, -0.182), b=0.010, segments=1)
        p.box("plastic.black", (0.155, 0.155, 0.012), (0, 0, -0.250), b=0.002, segments=1)
        for s in (-1, 1):
            p.turn("plastic.black", [(0.006, 0), (0.017, 0.002), (0.019, 0.016), (0, 0.019)], 9, (s * 0.093, -0.02, -0.18), (0, 90 * s, 0), 40)
        p.box("steel", (0.15, 0.004, 0.060), (0, -0.0945, -0.175), b=0.001, segments=1)
        # Handle bar with its brake button, warning plate.
        p.tube("steel", [(-0.15, -0.07, 0.02), (-0.15, -0.165, -0.01), (0.15, -0.165, -0.01), (0.15, -0.07, 0.02)], 0.009, 7, bend=0.03, steps=3)
        p.plate("painted.yellow", [(-0.045, -0.035), (0.045, -0.035), (0, 0.045)], 0.002, (0.0, -0.0995, 0.012), (-2, 0, 0), b=0)
        p.plate("painted.dark", P.disc(0.010, 8, (0, -0.008)), 0.001, (0.0, -0.1012, 0.012), (-2, 0, 0), b=0)
    # High tension cables, looping up behind the column.
    for s in (-1, 1):
        a = Vector((x + s * 0.225, -0.045, h + 0.165 - s * 0.03))
        p.tube("rubber", P.spline([a, a + Vector((s * 0.035, 0.07, 0.12)), a + Vector((s * 0.06, 0.19, 0.20)), (x + s * 0.17, y - 0.02, h - 0.12), (x + s * 0.12, y + 0.08, 1.05), (x + s * 0.13, y + 0.06, 0.45), (x + s * 0.24, y + 0.02, 0.06), (x + s * 0.40, y + 0.05, 0.016)], 4), 0.0155, 7)
    # Foot switch forgotten on the floor.
    p.box("painted.dark", (0.16, 0.12, 0.040), (0.62, -0.46, 0.020), (0, 0, 24), b=0.010, segments=1)
    p.box("rubber", (0.055, 0.085, 0.016), (0.60, -0.47, 0.046), (6, 0, 24), b=0.004, segments=1)
    p.tube("rubber", P.spline([(0.66, -0.41, 0.012), (0.72, -0.28, 0.006), (0.60, -0.16, 0.006), (0.45, -0.13, 0.008)], 4), 0.006, 5)
    return p.done(0.45)


def cut(slot, outline, y=0.0):
    """Flat shape facing -y, without thickness."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, z)) for x, z in outline])
    ob = f.from_bm(bm, "cut", P.M(slot))
    if ob.data.polygons[0].normal.y > 0:
        ob.data.flip_normals()
    return P.grain_uv(ob)


def margins(w, h, body):
    """What surrounds a silhouette on its film: two outlines, left and right,
    because a face with a hole does not always fill."""
    n = len(body)
    low, high = min(range(n), key=lambda i: body[i][1]), max(range(n), key=lambda i: body[i][1])
    walk = lambda a, b: [body[(a + k) % n] for k in range((b - a) % n + 1)]
    sides = sorted((walk(low, high), walk(high, low)[::-1]), key=lambda side: sum(x for x, _ in side) / len(side))
    return [side + [(side[-1][0], h / 2), (s * w / 2, h / 2), (s * w / 2, -h / 2), (side[0][0], -h / 2)] for side, s in zip(sides, (-1, 1))]


def film(p, at, rot, w, h, body, bones):
    """Radiograph over the light. Black film around the body; the flesh lets
    a glimmer through two dark panes, the bones shine through one."""
    with p.move(at, rot):
        for outline in margins(w, h, body):
            p.add(cut("plastic.black", outline, -0.0006))
        p.add(cut("glass.film", body, 0.0004))
        for i, bone in enumerate(bones):
            p.add(cut("bulb", bone, 0.0002 - 0.00004 * (i % 4)))
        p.add(cut("glass.film", body, -0.0009))


def blob(points, steps=3):
    """Smooth closed outline through (x, z) points."""
    return [(q.x, q.y) for q in P.spline([(x, y, 0) for x, y in points], steps, closed=True)]


def shaft(a, b, r0, r1, knob=1.35):
    """Long bone from a to b with swollen ends."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    n = Vector((-d.y, d.x))
    L = (b - a).length
    rows = [(0.0, r0 * 0.7), (0.04, r0 * knob), (0.14, r0), (0.5, (r0 + r1) * 0.42), (0.86, r1), (0.96, r1 * knob), (1.0, r1 * 0.7)]
    left = [a + d * L * t + n * r for t, r in rows]
    right = [a + d * L * t - n * r for t, r in reversed(rows)]
    return [tuple(q) for q in right + left]


def hand_film():
    """Right hand and wrist, two fingers missing."""
    palm = blob([(-0.045, -0.13), (0.035, -0.13), (0.045, -0.05), (0.062, 0.0), (0.060, 0.075), (0.046, 0.082), (0.040, 0.02), (0.034, 0.105), (0.018, 0.118), (0.010, 0.03), (0.0, 0.055), (-0.012, 0.052), (-0.020, 0.025), (-0.030, 0.04), (-0.046, 0.030), (-0.050, -0.02), (-0.082, 0.02), (-0.098, 0.008), (-0.070, -0.05), (-0.052, -0.085)])
    bones = [shaft((-0.024, -0.13), (-0.020, -0.072), 0.012, 0.014), shaft((0.018, -0.13), (0.020, -0.075), 0.009, 0.009)]
    rays = (((0.034, -0.045), (0.050, 0.0), (0.054, 0.034), (0.054, 0.066)), ((0.012, -0.040), (0.022, 0.012), (0.027, 0.056), (0.027, 0.098)), ((-0.008, -0.040), (-0.004, 0.012), (-0.005, 0.040)), ((-0.026, -0.044), (-0.034, 0.004), (-0.036, 0.026)), ((-0.040, -0.055), (-0.068, -0.018), (-0.086, 0.004)))
    for ray in rays:
        for a, b in zip(ray, ray[1:]):
            a, b = Vector(a), Vector(b)
            bones.append(shaft(a.lerp(b, 0.06), a.lerp(b, 0.94), 0.0062, 0.0052))
    bones += [blob([(x - 0.007, z - 0.006), (x + 0.007, z - 0.007), (x + 0.008, z + 0.006), (x - 0.006, z + 0.007)], 2) for x, z in ((-0.024, -0.062), (-0.006, -0.064), (0.012, -0.062), (0.004, -0.050))]
    return palm, bones


def skull_film():
    """Head in profile, looking left, with what killed him: a long nail."""
    head = blob([(-0.080, -0.115), (-0.040, -0.150), (0.030, -0.155), (0.055, -0.090), (0.100, -0.030), (0.108, 0.050), (0.070, 0.110), (0.0, 0.130), (-0.070, 0.105), (-0.098, 0.045), (-0.100, 0.0), (-0.118, -0.035), (-0.098, -0.055), (-0.100, -0.090)])
    vault = blob([(-0.088, 0.010), (-0.086, 0.055), (-0.060, 0.098), (0.0, 0.118), (0.062, 0.100), (0.096, 0.048), (0.090, -0.020), (0.062, -0.042), (0.050, -0.030), (0.078, 0.0), (0.082, 0.045), (0.054, 0.088), (0.0, 0.104), (-0.052, 0.086), (-0.074, 0.050), (-0.074, 0.012)])
    face = blob([(-0.092, 0.004), (-0.050, 0.012), (0.0, -0.006), (0.050, -0.026), (0.030, -0.040), (-0.012, -0.034), (-0.030, -0.052), (-0.084, -0.058), (-0.078, -0.036), (-0.060, -0.022), (-0.066, -0.006)])
    jaw = blob([(-0.092, -0.072), (-0.040, -0.074), (0.004, -0.058), (0.012, -0.036), (0.024, -0.040), (0.016, -0.086), (-0.020, -0.106), (-0.080, -0.108), (-0.094, -0.094)])
    neck = [blob([(0.016, z), (0.044, z - 0.004), (0.046, z + 0.014), (0.018, z + 0.016)], 2) for z in (-0.148, -0.124, -0.100, -0.076)]
    nail = [(-0.030, 0.150), (-0.020, 0.150), (-0.022, 0.143), (0.012, 0.036), (0.008, 0.034), (-0.028, 0.143)]
    return head, [vault, face, jaw, *neck, nail]


def chest_film():
    """Rib cage; the lungs stay black."""
    trunk = blob([(-0.115, -0.150), (0.115, -0.150), (0.128, -0.02), (0.140, 0.085), (0.075, 0.120), (0.030, 0.128), (0.026, 0.155), (-0.026, 0.155), (-0.030, 0.128), (-0.075, 0.120), (-0.140, 0.085), (-0.128, -0.02)])
    bones = [[(-0.0075 - 0.0012 * (i % 2), z - 0.0075), (0.0080, z - 0.0070), (0.0085, z + 0.0065), (-0.0080, z + 0.0070)] for i, z in enumerate([-0.146 + 0.0185 * i for i in range(16)])]
    for s in (-1, 1):
        # Collar bone, shoulder blade, then the ribs behind the lungs.
        bones.append(shaft((s * 0.012, 0.098), (s * 0.112, 0.116 - 0.004 * s), 0.0042, 0.0050))
        bones.append(blob([(s * 0.084, 0.098), (s * 0.122, 0.094), (s * 0.118, 0.070), (s * 0.104, 0.020), (s * 0.098, 0.022), (s * 0.090, 0.068)], 2))
        for i in range(9):
            z = 0.104 - 0.0235 * i
            wide = 0.046 + 0.030 * math.sin(math.pi * min(1, (i + 1) / 8) * 0.62) + 0.026 * min(1, i / 4)
            rib = [(s * 0.010, z), (s * wide * 0.45, z + 0.010 - 0.0012 * i), (s * wide * 0.82, z - 0.002 - 0.001 * i), (s * wide, z - 0.022 - 0.0015 * i), (s * wide * 0.98, z - 0.040 - 0.002 * i)]
            curve = [Vector((q.x, q.y)) for q in P.spline([(x, y, 0) for x, y in rib], 3)]
            side = []
            for j, q in enumerate(curve):
                d = (curve[min(j + 1, len(curve) - 1)] - curve[max(j - 1, 0)]).normalized()
                side.append(Vector((-d.y, d.x)) * (0.0022 + 0.0016 * math.sin(math.pi * j / (len(curve) - 1))))
            bones.append([tuple(q + n) for q, n in zip(curve, side)] + [tuple(q - n) for q, n in reversed(list(zip(curve, side)))])
    return trunk, bones


def lightbox():
    """Viewer still showing the last three patients. Origin: on the wall, at
    its lower edge; the switch hangs below."""
    p = Prop("lightbox", "wall")
    c, w, h, z, d = "ceramic.white", 0.90, 0.50, 0.25, 0.095
    p.plate(c, P.rrect(w, h, 0.012, 2), d - 0.012, (0, -(d - 0.012) / 2, z), b=0.004)
    p.plate(c, P.rrect(w + 0.006, h + 0.006, 0.014, 2), 0.016, (0, -d + 0.008, z), b=0.004, holes=[P.rrect(0.405, 0.405, 0.006, 1, (s * 0.216, 0.018)) for s in (-1, 1)])
    for s in (-1, 1):
        p.plate("bulb", P.rrect(0.410, 0.410, 0.004, 1), 0.003, (s * 0.216, -d + 0.012, z + 0.018), b=0)
        # Clip rail over each screen.
        p.box("steel", (0.40, 0.012, 0.020), (s * 0.216, -d - 0.005, z + 0.217), b=0.003, segments=1)
        for k in range(4):
            p.rod("steel", 0.006, 0.016, (s * 0.216 - 0.15 + 0.10 * k, -d - 0.004, z + 0.205), (0, 90, 0), 6, b=0)
        p.box("plastic.black", (0.020, 0.010, 0.030), (s * 0.40, -d - 0.004, z - 0.219), (14 * s, 0, 0), b=0.003, segments=1)
        p.rod("painted.red", 0.006, 0.005, (s * 0.365, -d, z - 0.219), (90, 0, 0), 8, b=0.001)
    p.box("steel", (0.10, 0.002, 0.018), (0, -d - 0.001, z - 0.219), b=0)
    y = -d - 0.0045
    film(p, (-0.302, y, z + 0.036), (0, 0, 0), 0.235, 0.345, *skull_film())
    film(p, (-0.098, y, z + 0.022), (0, -1.5, 0), 0.160, 0.372, *hand_film())
    film(p, (0.204, y - 0.002, z + 0.020), (0, 6.0, 0), 0.340, 0.370, *chest_film())
    # Conduit down to its switch.
    p.tube("painted.cream", [(-0.30, -0.018, 0.0), (-0.30, -0.018, -0.20)], 0.0095, 7)
    p.box("plastic.cream", (0.070, 0.036, 0.085), (-0.30, -0.018, -0.24), b=0.006)
    p.box("plastic.black", (0.014, 0.012, 0.026), (-0.30, -0.040, -0.24), (16, 0, 0), b=0.003, segments=1)
    return p.done(0.3, ground=False)


def lead_screen():
    """Lead-lined screen on castors, an apron thrown over its corner."""
    p = Prop("lead-screen")
    c, w = "ceramic.cream", 0.86
    z0, z1 = 0.13, 1.985
    for s in (-1, 1):
        x = s * (w / 2 + 0.004)
        p.tube("painted.cream", [(x, 0, 0.10), (x, 0, z1)], 0.017, 9)
        p.sweep("painted.cream", [(x, -0.17, 0.112), (x, 0, 0.125), (x, 0.17, 0.112)], P.rrect(0.032, 0.040, 0.006, 1), smooth=40)
        for y in (-0.155, 0.155):
            p.castor((x, y, 0), 0.044, 0.105, "painted.dark")
        p.turn("painted.cream", [(0.017, 0), (0.019, 0.004), (0.012, 0.016), (0, 0.019)], 9, (x, 0, z1), smooth=60)
    p.tube("painted.cream", [(-w / 2, 0, z1 - 0.018), (w / 2, 0, z1 - 0.018)], 0.015, 8)
    # Two sheets of enamelled steel around the lead, riveted on the edges.
    hole = P.rrect(0.50, 0.32, 0.02, 2, (0.0, 1.52))
    sheet = p.plate(c, [(-w / 2 + 0.016, z0), (w / 2 - 0.016, z0), (w / 2 - 0.016, z1 - 0.036), (-w / 2 + 0.016, z1 - 0.036)], 0.026, b=0.004, holes=[hole])
    P.sooty(sheet, lambda v: 0.5 * max(0, 0.45 - v.z) / 0.35 + 0.25 * max(0, noise.noise(Vector((v.x * 4, v.z * 2, 7)))))
    for y in (-0.016, 0.016):
        for z in (0.72, 1.24):
            p.box("steel", (w - 0.036, 0.003, 0.030), (0, y * 0.90, z), b=0.0008, segments=1)
        frame = P.plate("steel", P.rrect(0.565, 0.385, 0.03, 2, (0, 1.52)), 0.012, (0, y * 1.15, 0), b=0.003, holes=[P.rrect(0.470, 0.290, 0.012, 2, (0, 1.52))])
        p.add(frame)
        n = math.copysign(1, y)
        p.screws("steel", [(x, y * 1.15 + n * 0.0055, 1.52 + zz) for x in (-0.25, -0.085, 0.085, 0.25) for zz in (-0.168, 0.168)] + [(x, y * 1.15 + n * 0.0055, 1.52) for x in (-0.260, 0.260)], (0, n, 0), 0.0055)
        p.screws("steel", [(s * (w / 2 - 0.030), n * 0.0125, 0.22 + 0.235 * i) for s in (-1, 1) for i in range(8)], (0, n, 0), 0.006)
    p.plate("glass", P.rrect(0.49, 0.31, 0.012, 1, (0, 1.52)), 0.014, b=0)
    p.plate("painted.yellow", [(-0.075, 0.97), (0.075, 0.97), (0, 1.10)], 0.002, (-0.22, -0.0142, 0), b=0)
    p.plate("painted.dark", P.disc(0.015, 9, (0, 1.008)), 0.001, (-0.22, -0.0156, 0), b=0)
    # Lead apron hanging by its shoulder loops from two hooks.
    apron = P.grid("leather.green", 0.62, 1.02, 34, 56)
    f.place(apron, (0, -0.51, 0))
    C.tear(apron, lambda c: abs(c.x) > (0.17 if c.y > -0.22 else 0.17 + 0.14 * min(1, (-0.22 - c.y) / 0.13) ** 0.6), rounds=8, crumbs=0)
    flat = C.coords(apron).copy()
    top, x0, y0 = 1.80, 0.13, -0.052
    start = np.c_[flat[:, 0] * 0.72 + x0, y0 + 0.030 * np.sin(flat[:, 0] * 26 + 1), top + flat[:, 1]]
    pins = {i: 1.0 for i, q in enumerate(flat) if q[1] > -0.012 and 0.095 < abs(q[0]) < 0.155}
    for i in pins:
        start[i] = (x0 + math.copysign(0.100, flat[i][0]) + 0.10 * (abs(flat[i][0]) - 0.125) * math.copysign(1, flat[i][0]), y0, top + flat[i][1])
    solids = [P.box("steel", (w, 0.052, 1.9), (0, 0, 1.03), b=0)]
    C.simulate(apron, solids, 50, start=start, pins=pins, fabric="vinyl", friction=20)
    C.scrap(solids)
    C.relax(apron, 1)
    P.sooty(apron, lambda v: 0.30 + 0.5 * noise.noise(v * 5))
    hung = C.coords(apron).copy()
    p.add(C.skin(apron, 700, 0.006, [sheet]))
    for s in (-1, 1):
        x = x0 + s * 0.100
        p.strap("leather.brown", P.spline([(x - s * 0.004, y0 - 0.005, top - 0.030), (x, y0 - 0.006, top + 0.03), (x + s * 0.004, y0 + 0.003, top + 0.060), (x + s * 0.006, y0 + 0.011, top + 0.03), (x + s * 0.004, y0 + 0.008, top - 0.02)], 2), 0.034, 0.003, up=(0, 1, 0))
        p.tube("steel", [(x + s * 0.004, -0.014, top + 0.052), (x + s * 0.004, y0 - 0.004, top + 0.052), (x + s * 0.004, y0 - 0.018, top + 0.070)], 0.0042, 6)
    # Its belt, loose on one side.
    q = Vector(hung[int(np.argmin(np.abs(flat[:, 1] + 0.42) + np.abs(flat[:, 0] - 0.30)))])
    p.strap("leather.brown", P.spline([q + Vector((-0.02, -0.006, 0)), q + Vector((0.022, -0.012, -0.03)), q + Vector((0.030, -0.006, -0.16)), q + Vector((0.020, -0.010, -0.33))], 3), 0.030, 0.003, up=(0, 1, 0))
    return p.done(0.4)


PROPS = {"anaesthesia": anaesthesia, "cylinders": cylinders, "scrub-sink": scrub_sink, "xray": xray, "lightbox": lightbox, "lead-screen": lead_screen}
