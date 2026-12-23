# Cold rooms and boiler room: a curtain of plastic strips, a bucket under a
# leak, the diesel set that was meant to take over when the current failed.
import math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import stock as S
from archive import clear_view, puddle
from drying import drag
from parts import Prop

NEEDS = ("drying", "archive", "office", "heap", "washing", "wreck")
P.PALETTE.update({
    # Soft PVC: no two strips have yellowed alike.
    "plastic.pvc": ((0.43, 0.345, 0.185), 0.03, 0.5),
    "plastic.pvc-old": ((0.34, 0.255, 0.125), 0.06, 0.5),
    "plastic.pvc-late": ((0.44, 0.40, 0.27), 0.02, 0.5),
    "ceramic.rusty": ((0.085, 0.022, 0.010), 0.05, 0.8),
    "painted.pail": ((0.86, 0.85, 0.79), 0.35, 0.6),
    "ceramic.cobalt": ((0.045, 0.065, 0.13), 0.3, 0.8),
    "painted.engine": ((0.20, 0.30, 0.22), 0.55, 0.6),
    "painted.panel": ((0.26, 0.28, 0.265), 0.55, 0.6),
    "varnish.reel": ((0.60, 0.50, 0.40), 0.85, 1.0),
})


# --------------------------------------------------------------- strip curtain
def strip(slot, path, wide, torn=(), twist=0.0):
    """Band of soft plastic: it keeps the curl of the roll it came from.
    `torn`: how far the lower edge goes at each point of its width."""
    w, m = wide / 2, len(torn) or 3
    rows = []
    for k, at in enumerate(path):
        deep = path[0][2] - at[2]
        a = twist * (deep / 2.3) ** 1.6
        row = []
        for j in range(m):
            c = w * (2 * j / (m - 1) - 1)
            # Held flat between the iron and the bar, arched below.
            y = -0.007 * (1 - (c / w) ** 2) * min(1.0, deep / 0.16)
            row.append(Vector((at[0] + c * math.cos(a) - y * math.sin(a), at[1] + c * math.sin(a) + y * math.cos(a), at[2] - (torn[j] if torn and k == len(path) - 1 else 0))))
        rows.append(row)
    return band(slot, rows, (0, -1, 0))


def band(slot, rows, toward):
    """Both faces of a strip. Its texture is drawn large: fogged plastic, not
    the fine cracks of an old casing."""
    n = Vector(toward)
    sheet = lambda deep, side: P.outward(P.loft(slot, [[q - n * deep for q in row] for row in rows], start=False, end=False, smooth=60, closed=False), side)
    ob = f.join([sheet(0, n), sheet(0.003, -n)], "strip")
    for d in ob.data.uv_layers[0].data:
        d.uv = d.uv * 0.32
    return ob


def strip_curtain():
    """Door of a cold room. A third of the strips was torn off, by something
    that did not stop."""
    p = Prop("strip-curtain")
    pick = random.Random(12)
    top, half, n = 2.365, 1.10, 13
    pitch = (2 * half - 0.20) / (n - 1)
    # Angle iron, clamping bar, one bolt for each strip.
    p.sweep("painted.white", [(-half - 0.02, 0, 0), (0, 0, 0), (half + 0.02, 0, 0)], [(top - 0.030, 0.006), (top + 0.035, 0.006), (top + 0.035, 0.050), (top + 0.030, 0.050), (top + 0.030, 0.011), (top - 0.030, 0.011)][::-1], up=(0, 0, 1), smooth=30)
    p.box("steel.zinc", (2 * half, 0.004, 0.038), (0, -0.0105, top - 0.006), b=0.001, segments=1, long=0)
    for s in (-1, 1):
        p.box("iron", (0.006, 0.080, 0.110), (s * (half + 0.023), 0.012, top - 0.010), b=0.002, segments=1)
        p.screws("iron", [(s * (half + 0.026), 0.030 * k + 0.010, top - 0.045 + 0.06 * (k > 0)) for k in (-1, 1)], (s, 0, 0), 0.009)
    bolts, bands = [], []
    for i in range(n):
        x = -half + 0.10 + pitch * i
        y = -0.0045 if i % 2 else 0.0010
        bolts.append((x, -0.0125, top - 0.006))
        seed, front = i * 1.37, 1 if i % 2 else -1
        long = {7: 1.02, 8: 0.15, 9: 0.36, 10: 0.09}.get(i, 2.30 + pick.uniform(-0.02, 0.02))
        stained = 3 <= i <= 6
        # Rings where something happens: near the floor, on the stained ones.
        cuts = [0.0]
        while cuts[-1] < long - 0.03:
            cuts.append(min(long, cuts[-1] + (0.065 if stained and cuts[-1] > 1.5 else 0.165)))
        # Front and back ones part from each other as they hang.
        twist = {3: 0.42, 11: -0.55}.get(i, pick.uniform(-0.06, 0.06))
        drift, curl = pick.uniform(-0.018, 0.018), front * pick.uniform(0.02, 0.11)
        belly = -0.055 if abs(twist) > 0.1 else -front * pick.uniform(0.004, 0.030)
        path = []
        for z in cuts:
            t = z / long
            out = belly * math.sin(math.pi * min(1, z / 2.6)) + 0.010 * noise.noise(Vector((seed, z * 1.8, 0))) * min(1, z * 3) - curl * max(0.0, (z - 1.75) / 0.55) ** 2
            path.append((x + drift * t * t + 0.008 * noise.noise(Vector((seed, z, 5))), y + out, top + 0.010 - z))
        slot = ("plastic.pvc", "plastic.pvc-old", "plastic.pvc", "plastic.pvc-late")[(i * 5 + i // 4) % 4]
        torn = {7: (0.05, 0.01, 0.03, -0.09, -0.13), 8: (0.04, 0.05, 0.0, 0.015, -0.05), 9: (-0.12, -0.06, 0.02, 0.0, 0.09), 10: (0.0, 0.035, 0.02, 0.03, -0.03)}.get(i, (0.0,) * 5 if stained else ())
        ob = strip(slot, path, 0.20, torn, twist)
        gore = P.blot((-0.12, 0, 0.10), 0.42, 3, 0.8, 7.0, (1.0, 6, 0.9))
        P.bloody(ob, (lambda v: 0.34 * gore(v)) if stained else (lambda v: 0.0))
        P.sooty(ob, lambda v: min(0.85, 0.08 + 0.75 * max(0.0, 1 - v.z / 0.50) ** 1.5 + 0.55 * max(0.0, noise.fractal(Vector((v.x * 6, seed, v.z * 1.2)), 1.0, 2.0, 3))))
        bands.append(p.add(ob))
    p.screws("steel", bolts, (0, -1, 0), 0.010)
    # Hands that pushed through, and were pulled back lower each time.
    whole = f.join([f.copy(ob) for ob in bands], "bands")
    drag(p, whole, -0.27, 1.38, 5, 1, "ceramic.gore", 0.9, 0.85, palm=False)
    drag(p, whole, 0.02, 1.16, 9, -1, "ceramic.gore", 1.3, 0.80)
    drag(p, whole, -0.19, 0.84, 14, 1, "ceramic.gore", 1.2, 0.85, palm=False)
    C.scrap([whole])
    # What was torn off lies in front, still trying to roll itself up.
    for x, y, turn, long, loop, slot in ((0.52, -0.33, 18, 1.15, 0.085, "plastic.pvc"), (0.18, -0.50, -34, 0.80, 0.0, "plastic.pvc-old")):
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        pts = []
        for k in range(24):
            t = k / 23
            u = (t - 0.5) * long
            rise = 0.004 + 0.022 * abs(math.sin(t * 7.0 + x * 9)) * (0.3 + t)
            if loop and t > 0.72:
                a = (t - 0.72) / 0.28 * 4.4
                u = (0.72 - 0.5) * long + loop * math.sin(a)
                rise = 0.012 + loop * (1 - math.cos(a))
            pts.append((x + u * c, y + u * s, rise))
        rows = []
        for k, q in enumerate(pts):
            rows.append([Vector((q[0] - s * 0.10 * j, q[1] + c * 0.10 * j, q[2] + 0.004 * (1 - abs(j)))) for j in (-1, 0, 1)])
        ob = band(slot, rows, (0, 0, 1))
        P.bloody(ob, P.blot((x - 0.2, y, 0), 0.16, 6, 0.8, 9.0))
        P.sooty(ob, lambda v: 0.30 + 0.5 * noise.noise(v * 7))
        p.add(ob)
    return p.done(0.4)


# ---------------------------------------------------------------------- bucket
def drip_bucket():
    """Enamel pail under a leak: nobody has emptied it for years."""
    p = Prop("drip-bucket")
    e, h = "painted.pail", 0.300
    low, high = 0.106, 0.160
    r = lambda z: low + (high - low) * z / h
    pail = p.turn(e, [(0, 0.012), (low - 0.010, 0.012), (low - 0.006, 0.0), (low, 0.001), (low + 0.001, 0.014), (r(0.10), 0.10), (r(0.20), 0.20), (high, h - 0.006)], 24, smooth=50)
    inner = p.turn(e, [(high - 0.002, h - 0.004), (r(0.25) - 0.004, 0.25), (r(0.20) - 0.004, 0.20)], 24, smooth=50)
    P.outward(inner, (0, 0, 1))
    for ob in (pail, inner):
        P.dent(ob, (0.112, -0.080, 0.10), 0.085, (-0.014, 0.010, 0))
        P.dent(ob, (-0.14, 0.03, 0.23), 0.06, (0.009, -0.002, 0))
    # Rust runs down from the rim; the foot has stood in it.
    runs = lambda v: 0.9 * max(0.0, noise.noise(Vector((math.atan2(v.y, v.x) * 4.2, 3, v.z * 1.1))) * 1.7 - 0.25)
    P.sooty(pail, lambda v: max(runs(v) * (0.35 + v.z / h), 0.8 * max(0.0, 1 - v.z / 0.045)))
    P.sooty(inner, lambda v: 0.9 * max(0.0, 1 - (v.z - 0.215) / 0.050))
    circle = [math.tau * i / 24 for i in range(24)]
    p.tube("ceramic.cobalt", [((high + 0.001) * math.cos(a), (high + 0.001) * math.sin(a), h) for a in circle], 0.0048, 6, closed=True)
    # Water the colour of the pipes, and the rings of the last drop.
    z = 0.222
    rr = r(z) - 0.004
    ring = lambda k, d: [Vector((rr * k * math.cos(a) + 0.02 * (1 - k), rr * k * math.sin(a) - 0.012 * (1 - k), z + d)) for a in circle]
    water = P.loft("ceramic.rusty", [ring(1.0, 0.0012), ring(0.93, -0.0004), ring(0.62, 0.0), ring(0.52, 0.0016), ring(0.42, -0.0014), ring(0.31, 0.0020), ring(0.20, -0.0016), ring(0.09, 0.0024)], start=False, smooth=180)
    p.add(P.outward(water, (0, 0, 1)))
    # Ears, and the bail that fell against the side.
    for s in (-1, 1):
        x = s * (high - 0.003)
        p.box("iron", (0.004, 0.034, 0.030), (x + s * 0.003, 0, h - 0.026), (0, s * 10, 0), b=0.001, segments=1)
        p.tube("iron", [(x + s * 0.005 + s * 0.0065 * math.cos(a), 0.0065 * math.sin(a), h - 0.018) for a in [math.tau * i / 8 for i in range(8)]], 0.0022, 4, closed=True)
    bail = []
    for i in range(17):
        a = math.pi * i / 16
        out = 0.176 * math.sin(a)
        bail.append((0.167 * math.cos(a), -out * 0.857, h - 0.018 - out * 0.515))
    p.tube("iron", bail, 0.0024, 5)
    p.tube("oldwood", bail[6:11], 0.0095, 8, ends=True, scales=[0.8, 1.05, 1.1, 1.05, 0.8])
    # It has overflowed more than once.
    P.sooty(puddle(p, 0.035, -0.045, 0.235, 0.200, 11, "ceramic.rusty"), lambda v: 0.15)
    return p.done(0.25)


# ------------------------------------------------------------------- generator
GREEN = "painted.engine"


def cast(p, slot, size, at, seed=0, b=0.012, grime=0.4):
    """Casting: soft edges, a skin that is never flat, oil in the hollows."""
    ob = f.rough(f.dense(P.box(slot, size, b=b, segments=1), 0.18), 0.0018, 9, seed)
    f.place(ob, at)
    P.sooty(ob, lambda v: grime * max(0.0, 0.35 + noise.fractal(v * 5 + Vector((seed, 0, 0)), 1.0, 2.0, 3)) + 0.5 * max(0.0, 1 - v.z / 0.34))
    return p.add(ob)


def lengthwise(p, slot, profile, x, y, z, sides=16, smooth=40):
    """Turned part whose axis runs along the engine."""
    return p.turn(slot, profile, sides, (x, y, z), (0, 90, 0), smooth)


def dial(p, at, r, needle, red=False):
    """Round instrument on the panel, facing the player."""
    x, y, z = at
    p.turn("painted.dark", [(r * 1.12, 0), (r * 1.12, 0.008), (r * 0.98, 0.011), (r * 0.94, 0.006)], 12, at, (90, 0, 0), 40)
    p.turn("ceramic.white", [(r * 0.96, 0.0045), (0, 0.0045)], 12, at, (90, 0, 0), 40)
    ticks = []
    for i in range(9):
        a = math.radians(225 - 270 * i / 8)
        c = Vector((x + math.cos(a) * r * 0.76, y - 0.0058, z + math.sin(a) * r * 0.76))
        d = Vector((math.cos(a), 0, math.sin(a)))
        ticks.append((c, d.cross(Vector((0, -1, 0))) * 0.0007, d * r * (0.13 if i % 2 == 0 else 0.07)))
    p.add(P.outward(S.marks("painted.dark", ticks), (0, -1, 0)))
    a = math.radians(needle)
    d = Vector((math.cos(a), 0, math.sin(a)))
    p.add(P.outward(S.marks("painted.red" if red else "painted.dark", [(Vector((x, y - 0.0068, z)) + d * r * 0.28, d.cross(Vector((0, -1, 0))) * 0.0011, d * r * 0.42)]), (0, -1, 0)))
    p.add(P.outward(P.turn("glass", [(r * 0.97, 0.0095), (0, 0.0095)], 12, at, (90, 0, 0)), (0, -1, 0)))


def cable_drum(p, at, turn):
    """Wooden reel, a third of its cable left, one end trailing."""
    with p.move(at, (0, 0, turn)):
        r, w = 0.255, 0.30
        edge = lambda q: math.sqrt(max(0.0, r * r - q * q))
        for s in (-1, 1):
            for k in range(5):
                a, b = -r + 0.4 * r * k + 0.0015, -r + 0.4 * r * (k + 1) - 0.0015
                if s > 0 and k == 4:
                    b -= 0.050           # a broken plank
                steps = [a + (b - a) * i / 4 for i in range(5)]
                ob = P.plate("varnish.reel", [(edge(q), q) for q in steps] + [(-edge(q), q) for q in steps[::-1]], 0.024, (0, s * w / 2, r), b=0)
                P.sooty(ob, lambda v: 0.35 + 0.5 * max(0.0, 1 - v.z / 0.12))
                p.add(ob)
            p.box("varnish.reel", (0.40, 0.020, 0.058), (0, s * (w / 2 + 0.022), r), (0, 24 + 40 * s, 0), b=0.003, segments=1, long=0)
            p.turn("iron", [(0.050, 0), (0.048, 0.005), (0.022, 0.006), (0.022, 0.016), (0.013, 0.016), (0.012, -0.010)], 10, (0, s * (w / 2 + 0.032), r), (-90 * s, 0, 0), 40)
        # Windings: every groove is a turn of the cable.
        n, a = 8, 0.0165
        prof = []
        for i in range(n):
            y = -w / 2 + 0.013 + (i + 0.5) * (w - 0.026) / n
            prof += [(0.150 + a * math.cos(math.radians(q)), y + a * math.sin(math.radians(q))) for q in (-62, 0, 62)]
        p.turn("rubber", prof, 16, (0, 0, r), (-90, 0, 0), 50)
        p.tube("rubber", P.spline([(0.02, -0.06, r + 0.172), (0.125, -0.07, r + 0.125), (0.19, -0.085, r + 0.01), (0.262, -0.135, 0.145), (0.262, -0.20, 0.03), (0.20, -0.275, 0.014), (0.07, -0.30, 0.014), (-0.05, -0.27, 0.014), (-0.13, -0.31, 0.014)], 3), 0.0145, 6, ends=True)
        for k, slot in enumerate(("painted.red", "brass", "painted.blue")):
            p.tube(slot, P.spline([(-0.128, -0.309, 0.014), (-0.165, -0.330 - 0.010 * k, 0.017), (-0.190 + 0.012 * k, -0.352 - 0.014 * k, 0.010 + 0.011 * k)], 2), 0.0034, 3, ends=True)


def generator_old():
    """Three-cylinder diesel on skids. It ran for eleven days."""
    p = Prop("generator-old")
    # Skids: two channels, cross members, lifting eyes.
    for s in (-1, 1):
        y = s * 0.285
        prof = [(a, s * b) for a, b in ((0.0, 0.0), (0.0, 0.052), (0.007, 0.052), (0.007, 0.008), (0.093, 0.008), (0.093, 0.052), (0.100, 0.052), (0.100, 0.0))]
        rail = p.sweep("painted.dark", [(-0.85, y, 0.0), (-0.3, y, 0.0), (0.3, y, 0.0), (0.85, y, 0.0)], prof if S.area(prof) > 0 else prof[::-1], up=(0, 0, 1), smooth=25)
        P.sooty(rail, S.damp(0.12, s + 2, 0.9))
        for x in (-0.80, 0.80):
            p.tube("iron", [(x - 0.028, y, 0.098), (x - 0.024, y, 0.130), (x, y, 0.146), (x + 0.024, y, 0.130), (x + 0.028, y, 0.098)], 0.0075, 5)
    for x in (-0.79, -0.52, -0.02, 0.25, 0.475, 0.79):
        p.box("painted.dark", (0.060, 0.569, 0.030), (x, 0, 0.085), b=0, long=1)
    for x in (-0.52, -0.02):
        cast(p, GREEN, (0.075, 0.44, 0.060), (x, 0.01, 0.129), x * 9, 0.006)
    # Crankcase, block, head.
    cast(p, GREEN, (0.66, 0.35, 0.29), (-0.27, 0.01, 0.255), 1, 0.018, 0.55)
    cast(p, GREEN, (0.70, 0.40, 0.030), (-0.27, 0.01, 0.300), 2, 0.006, 0.6)
    cast(p, "iron", (0.56, 0.26, 0.075), (-0.27, 0.01, 0.120), 3, 0.020, 0.8)
    cast(p, GREEN, (0.58, 0.255, 0.27), (-0.27, 0.03, 0.525), 4, 0.014)
    cast(p, "iron", (0.60, 0.270, 0.085), (-0.27, 0.03, 0.700), 5, 0.008, 0.6)
    for k in range(3):
        x = -0.455 + 0.185 * k
        # Rocker covers, injectors and their pipes.
        cast(p, GREEN, (0.155, 0.150, 0.075), (x, 0.055, 0.775), 6 + k, 0.020, 0.5)
        p.turn("steel", [(0.012, 0), (0.012, 0.010), (0.005, 0.014), (0.004, 0.032), (0, 0.032)], 6, (x, 0.055, 0.811), smooth=40)
        p.turn("iron", [(0.017, 0), (0.017, 0.022), (0.010, 0.026), (0.008, 0.062), (0, 0.062)], 7, (x + 0.05, -0.062, 0.740), smooth=40)
        p.tube("steel", P.spline([(-0.335 + 0.036 * k, -0.150, 0.512), (-0.345 + 0.036 * k, -0.156, 0.590), (x + 0.03, -0.158 + 0.010 * k, 0.690), (x + 0.050, -0.120, 0.800), (x + 0.050, -0.062, 0.800)], 2), 0.0040, 4)
        # Inspection doors of the crankcase.
        plate = p.box(GREEN, (0.150, 0.012, 0.130), (x, -0.169, 0.235), b=0.005, segments=1)
        P.sooty(plate, lambda v: 0.7 * max(0.0, 1 - (v.z - 0.17) / 0.10))
        p.screws("steel", [(x + a * 0.060, -0.1755, 0.235 + b * 0.050) for a in (-1, 1) for b in (-1, 1)], (0, -1, 0), 0.008)
    p.screws("steel", [(-0.555 + 0.095 * k, -0.1055, 0.700) for k in range(7)], (0, -1, 0), 0.010)
    # Injection pump, fuel filter with its glass bowl, dipstick.
    cast(p, "iron", (0.150, 0.080, 0.120), (-0.300, -0.146, 0.455), 11, 0.008, 0.6)
    lengthwise(p, "iron", [(0, 0), (0.034, 0), (0.038, 0.008), (0.038, 0.050), (0.026, 0.058), (0.026, 0.11), (0, 0.11)], -0.484, -0.143, 0.445, 10)
    p.box("iron", (0.045, 0.105, 0.010), (-0.115, -0.146, 0.562), b=0.002, segments=1)
    p.turn("painted.dark", [(0.030, 0), (0.034, 0.006), (0.034, 0.030), (0.012, 0.038), (0, 0.038)], 10, (-0.115, -0.190, 0.520), smooth=40)
    p.turn("glass.amber", [(0.0, -0.060), (0.020, -0.060), (0.028, -0.050), (0.029, 0.0)], 10, (-0.115, -0.190, 0.520), smooth=50)
    p.tube("brass", P.spline([(-0.115, -0.190, 0.556), (-0.120, -0.200, 0.600), (-0.170, -0.205, 0.580), (-0.228, -0.150, 0.505)], 2), 0.0044, 4)
    p.tube("steel", [(-0.060, -0.182, 0.300), (-0.055, -0.205, 0.400), (-0.055, -0.205, 0.455), (-0.040, -0.205, 0.468), (-0.055, -0.205, 0.480)], 0.0035, 4)
    # Exhaust: manifold behind, silencer above, all of it burnt.
    for k in range(3):
        p.tube("rust", [(-0.455 + 0.185 * k, 0.150, 0.690), (-0.455 + 0.185 * k, 0.225, 0.690), (-0.440 + 0.185 * k, 0.232, 0.715)], 0.024, 6)
    p.tube("rust", [(-0.530, 0.232, 0.720), (-0.10, 0.232, 0.720), (0.010, 0.232, 0.760), (0.020, 0.232, 0.870)], 0.032, 9, bend=0.06, steps=3, ends=True)
    muffler = p.turn("rust", [(0.034, 0), (0.034, 0.010), (0.078, 0.030), (0.080, 0.045), (0.080, 0.215), (0.078, 0.230), (0.034, 0.250), (0.027, 0.262), (0.027, 0.335), (0.022, 0.335), (0.022, 0.300)], 13, (0.020, 0.232, 0.850), (0, -7, 0), 40)
    P.dent(muffler, (0.06, 0.16, 0.99), 0.075, (-0.012, 0.014, 0))
    # Rain cap on its hinge.
    p.turn("rust", [(0.0, 0.0), (0.033, 0.001), (0.034, 0.005), (0, 0.007)], 11, (-0.0225, 0.232, 1.204), (0, -40, 0), 40)
    p.box("rust", (0.020, 0.018, 0.014), (-0.052, 0.232, 1.180), (0, -20, 0), b=0.002, segments=1)
    # Radiator at the cold end, its fan behind a guard.
    for s in (-1, 1):
        p.box(GREEN, (0.085, 0.030, 0.620), (-0.775, s * 0.270, 0.430), b=0.004, segments=1, long=2)
    for z, h in ((0.765, 0.085), (0.130, 0.060)):
        cast(p, GREEN, (0.100, 0.585, h), (-0.775, 0, z), z * 10, 0.012, 0.3)
    p.box("painted.dark", (0.052, 0.512, 0.570), (-0.775, 0, 0.440), b=0, cell=0.2)
    p.add(P.outward(S.marks("steel.zinc", [((-0.8018, 0, 0.180 + 0.0225 * k), (0, 0.250, 0), (0, 0, 0.0022)) for k in range(24)]), (-1, 0, 0)))
    p.add(P.outward(S.marks("iron", [((-0.8024, -0.215 + 0.0717 * k, 0.440), (0, 0.004, 0), (0, 0, 0.272)) for k in range(7)]), (-1, 0, 0)))
    p.turn("brass", [(0.026, 0), (0.026, 0.014), (0.022, 0.020), (0, 0.021)], 10, (-0.775, 0.12, 0.806), smooth=40)
    for k in range(6):
        blade = P.plate("iron", [(-0.030, 0.045), (0.024, 0.045), (0.046, 0.185), (0.020, 0.205), (-0.040, 0.190)], 0.0025, b=0)
        f.place(blade, (0, 0, 0), (0, 0, 26))
        f.place(blade, (0, 0, 0), (0, 60 * k + 17, 0))
        p.add(f.place(blade, (-0.672, 0, 0.445), (0, 0, 90)))
    lengthwise(p, "iron", [(0, -0.030), (0.040, -0.030), (0.048, -0.020), (0.048, 0.020), (0.030, 0.050), (0.030, 0.122)], -0.672, 0, 0.445, 10)
    for r in (0.110, 0.222):
        p.tube("iron", [(-0.722, r * math.cos(a), 0.445 + r * math.sin(a)) for a in [math.tau * i / 16 for i in range(16)]], 0.0030, 3, closed=True)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        p.tube("iron", [(-0.722, 0.110 * math.cos(a), 0.445 + 0.110 * math.sin(a)), (-0.735, 0.300 * math.cos(a), 0.445 + 0.300 * math.sin(a))], 0.0030, 3)
    p.tube("rubber", P.spline([(-0.735, -0.12, 0.745), (-0.690, -0.12, 0.752), (-0.625, -0.10, 0.760), (-0.560, -0.06, 0.745), (-0.545, -0.03, 0.725)], 2), 0.026, 8)
    p.tube("rubber", P.spline([(-0.735, -0.18, 0.165), (-0.680, -0.20, 0.170), (-0.630, -0.21, 0.240), (-0.600, -0.18, 0.330), (-0.560, -0.12, 0.390)], 2), 0.023, 7)
    for x, y, z, t in ((-0.722, -0.12, 0.746, 0), (-0.565, -0.064, 0.748, 28)):
        p.turn("steel", [(0.0275, -0.007), (0.0295, -0.006), (0.0295, 0.006), (0.0275, 0.007)], 9, (x, y, z), (0, 90, t), 40)
    # Bell housing and alternator.
    lengthwise(p, GREEN, [(0.0, 0), (0.200, 0), (0.234, 0.012), (0.236, 0.085), (0.205, 0.120)], 0.055, 0.01, 0.370, 20)
    p.screws("steel", [(0.150, 0.01 + 0.221 * math.cos(math.tau * k / 9 + 0.3), 0.370 + 0.221 * math.sin(math.tau * k / 9 + 0.3)) for k in range(9)], (1, 0, 0), 0.010)
    ribs = [(0.180, 0.0)]
    for k in range(4):
        x = 0.056 + 0.058 * k
        ribs += [(0.184, x), (0.200, x + 0.005), (0.200, x + 0.020), (0.184, x + 0.025)]
    ribs += [(0.184, 0.300), (0.206, 0.304), (0.206, 0.350), (0.190, 0.366), (0.150, 0.392), (0.085, 0.402), (0.080, 0.425), (0, 0.430)]
    alternator = lengthwise(p, GREEN, ribs, 0.172, 0.01, 0.370, 18, 35)
    P.sooty(alternator, lambda v: 0.35 * max(0.0, 0.4 + noise.fractal(v * 5, 1.0, 2.0, 3)) + 0.5 * max(0.0, 1 - (v.z - 0.16) / 0.12))
    p.add(P.outward(S.marks("paper.dark", [((0.5692, 0.01 + 0.128 * math.cos(a), 0.370 + 0.128 * math.sin(a)), Vector((0, -math.sin(a), math.cos(a))) * 0.012, Vector((-0.154, math.cos(a), math.sin(a))).normalized() * 0.021) for a in [math.tau * k / 12 for k in range(12)]]), (1, 0, 0)))
    for x in (0.250, 0.475):
        for s in (-1, 1):
            p.box(GREEN, (0.055, 0.120, 0.120), (x, 0.01 + s * 0.120, 0.155), b=0)
    # Fuel tank on its cradle, over the alternator.
    for x in (0.250, 0.560):
        p.box("painted.dark", (0.032, 0.300, 0.006), (x, 0.02, 0.785), b=0)
        for s in (-1, 1):
            p.box("painted.dark", (0.032, 0.006, 0.690), (x, 0.02 + s * 0.205, 0.440), (s * 9, 0, 0), b=0, long=2)
    tank = lengthwise(p, GREEN, [(0, -0.004), (0.105, -0.001), (0.130, 0.016), (0.130, 0.225), (0.130, 0.435), (0.105, 0.451), (0, 0.454)], 0.180, 0.02, 0.910, 18)
    P.warp(tank, lambda v: Vector((v.x, 0.02 + (v.y - 0.02) * 1.22, 0.910 + (v.z - 0.910) * 0.92)))
    P.dent(tank, (0.52, -0.13, 0.95), 0.12, (0, 0.022, -0.006))
    P.sooty(tank, lambda v: 0.75 * P.blot((0.32, -0.02, 1.0), 0.16, 4, 0.4, 7.0, (0.6, 1.5, 1.4))(v))
    for x in (0.250, 0.560):
        p.sweep("steel.zinc", [(x, 0.02 + 0.161 * math.cos(a), 0.910 + 0.1225 * math.sin(a)) for a in [math.tau * i / 18 for i in range(18)]], [(-0.0012, -0.013), (0.0012, -0.013), (0.0012, 0.013), (-0.0012, 0.013)], closed=True, up=(0, 1, 0), smooth=50)
    p.turn("brass", [(0.030, 0), (0.032, 0.006), (0.032, 0.022), (0.026, 0.028), (0, 0.030)], 11, (0.320, 0.02, 1.022), smooth=40)
    p.tube("brass", P.spline([(0.215, -0.06, 0.812), (0.205, -0.09, 0.770), (0.120, -0.17, 0.700), (-0.020, -0.215, 0.600), (-0.085, -0.195, 0.548)], 2), 0.0044, 4)
    # Panel on two posts, at the height of a hand.
    for x in (0.440, 0.700):
        p.box("painted.dark", (0.030, 0.030, 0.560), (x, -0.302, 0.370), b=0.002, segments=1, long=2)
    with p.move((0.570, -0.315, 0.770), (-9, 0, 0)):
        box = p.box("painted.panel", (0.380, 0.120, 0.270), (0, 0, 0), b=0.007, segments=1, cell=0.2)
        P.dent(box, (0.19, -0.05, -0.10), 0.09, (-0.013, 0.006, 0))
        dial(p, (-0.122, -0.061, 0.055), 0.042, 212)
        dial(p, (-0.012, -0.061, 0.055), 0.042, 238, True)
        dial(p, (0.082, -0.061, 0.070), 0.026, 226)
        for k, slot in enumerate(("glass.amber", "plastic.red", "plastic.red")):
            p.turn(slot, [(0.0095, 0), (0.0095, 0.007), (0, 0.013)], 8, (0.142, -0.060, 0.092 - 0.030 * k), (90, 0, 0), 60)
        p.turn("plastic.black", [(0.022, 0), (0.021, 0.010), (0.015, 0.012), (0.015, 0.022), (0, 0.023)], 11, (-0.130, -0.060, -0.055), (90, 0, 0), 40)
        p.turn("plastic.red", [(0.010, 0), (0.010, 0.012), (0.026, 0.015), (0.026, 0.024), (0, 0.030)], 12, (-0.050, -0.060, -0.055), (90, 0, 0), 40)
        p.box("painted.dark", (0.110, 0.022, 0.090), (0.080, -0.068, -0.045), b=0.004, segments=1)
        p.box("painted.red", (0.018, 0.052, 0.020), (0.080, -0.098, -0.022), (24, 0, 0), b=0.004, segments=1)
        p.box("steel", (0.120, 0.0015, 0.026), (-0.090, -0.0612, -0.108), b=0, long=0)
        p.add(P.outward(S.marks("painted.dark", [((-0.090 + 0.006 * k, -0.0625, -0.1015 - 0.0062 * k), (0.046 - 0.012 * (k % 2), 0, 0), (0, 0, 0.0013)) for k in range(3)]), (0, -1, 0)))
        p.screws("steel", [(a * 0.176, -0.060, b * 0.121) for a in (-1, 1) for b in (-1, 1)], (0, -1, 0), 0.007)
    # Battery, its terminals eaten by the acid.
    p.box("painted.dark", (0.200, 0.190, 0.006), (0.285, -0.250, 0.1032), b=0)
    with p.move((0.285, -0.252, 0.106), (0, 0, -3)):
        p.box("plastic.black", (0.170, 0.150, 0.165), (0, 0, 0.083), b=0.004, segments=1)
        p.box("plastic.grey", (0.174, 0.154, 0.018), (0, 0, 0.170), b=0.004, segments=1)
        for i in range(3):
            p.turn("plastic.orange", [(0.013, 0), (0.013, 0.008), (0, 0.009)], 8, (-0.050 + 0.050 * i, 0.012, 0.179), smooth=40)
        for s in (-1, 1):
            p.add(f.rough(P.turn("plaster.ash", [(0.017, 0), (0.014, 0.018), (0.006, 0.026), (0, 0.026)], 8, (s * 0.062, -0.045, 0.178)), 0.004, 60, s))
    p.tube("rubber", P.spline([(0.223, -0.294, 0.298), (0.195, -0.308, 0.352), (0.120, -0.285, 0.402), (0.045, -0.236, 0.398)], 2), 0.0075, 5)
    p.tube("rubber", P.spline([(0.347, -0.300, 0.298), (0.378, -0.318, 0.332), (0.412, -0.324, 0.262), (0.437, -0.316, 0.165)], 2), 0.0075, 5)
    lengthwise(p, "iron", [(0, 0), (0.044, 0), (0.048, 0.008), (0.048, 0.150), (0.030, 0.160), (0.030, 0.19), (0, 0.19)], -0.125, -0.205, 0.360, 11)
    # Output cables run to the drum.
    for k in range(2):
        p.tube("rubber", P.spline([(0.600 + 0.045 * k, -0.315, 0.650), (0.620 + 0.05 * k, -0.352, 0.500), (0.660 + 0.05 * k, -0.388, 0.200), (0.735 + 0.05 * k, -0.405 - 0.02 * k, 0.018), (0.870, -0.345 - 0.045 * k, 0.014), (0.990, -0.195 - 0.030 * k, 0.014)], 3), 0.0130, 6, ends=True)
    cable_drum(p, (1.180, 0.04, 0), 35)
    # Oil: it has been leaking since.
    P.sooty(puddle(p, -0.330, -0.230, 0.300, 0.190, 5, "ceramic.water"), lambda v: 0.3)
    return clear_view(p, 0.45)


PROPS = {"strip-curtain": strip_curtain, "drip-bucket": drip_bucket, "generator-old": generator_old}
