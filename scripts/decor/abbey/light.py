# Everything that burns: tallow candles, the iron that carries them, the
# brazier, and the caged bulbs strung through the church by the last convoy.
#
# The game animates the `bulb` slot of these props as fire. It bends and tints
# every separate piece by its own height, so a flame is one closed drop, and a
# bed of embers is a perfectly flat sheet, which stays still.
import math, random
import bmesh
import numpy as np
from mathutils import Matrix, Vector
import clay
import forge as f
from bones import a_skull
from stone import M, build, done, gather, loft, noise_at, tint_faces, uv_box

NEEDS = ("bones",)
TAU = math.pi * 2


# ------------------------------------------------------------------- candles
def flame(x, y, z, h=0.044, w=0.0078, sides=5):
    """Teardrop, leaning a little: air is never still in a ruin."""
    lean, a = random.uniform(0.0, 0.16) * h, random.random() * TAU
    dx, dy = lean * math.cos(a), lean * math.sin(a)
    rings = []
    for r, t in ((0.06, 0.0), (0.68, 0.1), (1.0, 0.3), (0.7, 0.58), (0.28, 0.84), (0.02, 1.0)):
        rings.append([Vector((x + dx * t * t + r * w * math.cos(TAU * k / sides), y + dy * t * t + r * w * math.sin(TAU * k / sides), z + h * t)) for k in range(sides)])
    return uv_box(loft(M("bulb"), rings, cap=(True, True), smooth=80))


def wick(x, y, z, h=0.011):
    b = Vector((x + random.uniform(-0.003, 0.003), y + random.uniform(-0.003, 0.003), z + h))
    return uv_box(f.tube(M("oldwood.char"), [(x, y, z - 0.004), b], 0.0014, 3))


def tallow(r, h, drips=5, slump=0.5, triangles=170, slot="wax", foot=0.0, lean=0.0):
    """One candle standing on z = 0, burnt down unevenly: a hollow top, a rim
    that gave way on one side, runs of wax that froze on their way down.
    Returns the wax and the point where the wick stands."""
    seed = random.random() * 60
    voxel = max(0.0021, min(r * 0.15, 0.0036))
    pad = 0.009 + foot
    a0 = random.random() * TAU
    bend = np.array((math.cos(a0 + 2), math.sin(a0 + 2)), dtype=np.float32) * lean
    reach = r * 1.1 + pad + abs(lean) * h
    g = clay.Grid((-reach, -reach, -0.005), (reach, reach, h + 0.008), voxel)
    p = g.p.copy()
    t = np.clip(p[..., 2] / h, 0, 1)
    p[..., 0] -= bend[0] * h * t * t
    p[..., 1] -= bend[1] * h * t * t
    rad, ang = np.hypot(p[..., 0], p[..., 1]), np.arctan2(p[..., 1], p[..., 0])
    body = rad - r * (1 + 0.07 * (1 - t) + 0.05 * clay.noise3(p * 34, seed))
    top = h - slump * r * (0.5 + 0.5 * np.cos(ang - a0)) - 0.12 * r * (1 + np.cos(ang * 3 + seed))
    d = clay.smax(body, p[..., 2] - top, 0.0035)
    bowl = h - slump * r * 0.55 + r * 0.42
    d = clay.smax(d, -clay.blob(p, (0, 0, bowl), (r * 0.86, r * 0.86, r * 0.8)), 0.0025)
    for k in range(drips):
        # Most of the wax left by the side that collapsed.
        a = a0 + random.gauss(0, 1.1) if k else a0
        z0 = h - slump * r * (0.5 + 0.5 * math.cos(a - a0)) - 0.003
        run = z0 * (random.uniform(0.25, 1.0) if k else 1.0)
        w = random.uniform(0.0024, 0.0042) * (1.35 if not k else 1) * min(1.2, 0.7 + r * 14)
        last = None
        for i in range(4):
            q = i / 3
            aa = a + 0.22 * noise_at(q * 2.5 + seed, k * 3.0, 1)
            e = (r * (1.0 + 0.05 * q)) + w * 0.25
            pt = (e * math.cos(aa), e * math.sin(aa), z0 - run * q)
            if last:
                d = clay.smin(d, clay.limb(p, last, pt, w * (0.75 + 0.15 * i), w * (0.9 + 0.15 * i)), 0.0025)
            last = pt
        d = clay.smin(d, clay.ball(p, last, w * 1.65), 0.003)
    if foot:
        d = clay.smin(d, clay.blob(p, (0, 0, 0), (r + foot, r + foot, 0.006 + foot * 0.35)), 0.01)
    d = np.maximum(d, -p[..., 2] - 0.002)
    ob = uv_box(clay.reduce(g.mesh(d, M(slot)), triangles, angle=75))
    return ob, (float(bend[0]) * h, float(bend[1]) * h, h - slump * r * 0.55 - r * 0.36)


def candle(x, y, z, r, h, lit=True, slot="wax", **options):
    """A candle with its wick, and its flame when it burns."""
    wax, tip = tallow(r, h, slot=slot, **options)
    turn = random.uniform(0, 360)
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    tx, ty = x + tip[0] * c - tip[1] * s, y + tip[0] * s + tip[1] * c
    parts = [tint_faces(f.place(wax, (x, y, z), (0, 0, turn)), random.random() ** 2 * 0.3), wick(tx, ty, z + tip[2])]
    if lit:
        parts.append(flame(tx, ty, z + tip[2] + 0.006, random.uniform(0.036, 0.05)))
    return parts


def puddle(spots, stems=(), height=0.011, triangles=420, slot="wax", seed=0.0, voxel=0.005):
    """Wax spread on the floor. spots: (x, y, r) lobes. stems: (x, y, r) of
    the candles, where it climbs."""
    xs = [x - r for x, _, r in spots] + [x + r for x, _, r in spots]
    ys = [y - r for _, y, r in spots] + [y + r for _, y, r in spots]
    g = clay.Grid((min(xs) - 0.03, min(ys) - 0.03, -0.006), (max(xs) + 0.03, max(ys) + 0.03, height * 4.5), voxel)
    p = g.p
    flat = None
    for x, y, r in spots:
        q = np.hypot(p[..., 0] - x, p[..., 1] - y) - r
        flat = q if flat is None else clay.smin(flat, q, 0.045)
    flat = flat + 0.012 * clay.fbm(p * np.array((14, 14, 0), dtype=np.float32), 3, seed)
    thick = height * (0.85 + 0.35 * clay.noise3(p * np.array((22, 22, 0), dtype=np.float32), seed + 2)) + 0.05 * height * np.clip(-flat / 0.02, 0, 6)
    for x, y, r in stems:
        thick = thick + height * 1.7 * np.exp(-np.clip(np.hypot(p[..., 0] - x, p[..., 1] - y) - r, 0, 1) / 0.011)
    d = clay.smax(flat, p[..., 2] - thick, height * 1.1)
    d = np.maximum(d, -p[..., 2] - 0.003)
    ob = g.mesh(d, M(slot))
    under(ob, -0.002)
    return uv_box(clay.reduce(ob, triangles, angle=75))


def under(ob, z):
    """Drop the faces that lie on the floor."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.calc_center_median().z < z], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def candles_a():
    """A thick cluster that has been fed for months."""
    random.seed("candles-a")
    spots = [(0.0, 0.0, 0.031, 0.305, 1), (-0.082, 0.03, 0.025, 0.215, 1), (0.066, -0.052, 0.024, 0.165, 1), (0.03, 0.084, 0.022, 0.24, 1),
             (-0.052, -0.078, 0.027, 0.115, 1), (0.118, 0.034, 0.021, 0.09, 0), (-0.13, -0.036, 0.02, 0.062, 1), (0.012, -0.126, 0.019, 0.05, 1), (-0.035, 0.125, 0.019, 0.03, 0)]
    parts = []
    for k, (x, y, r, h, lit) in enumerate(spots):
        parts += candle(x, y, 0, r, h, bool(lit), "wax" if k % 3 else "wax.tallow", drips=7 if h > 0.15 else 4, slump=random.uniform(0.4, 1.1),
                        triangles=int(100 + 480 * h), lean=random.uniform(0, 0.09))
    parts.append(puddle([(0, 0, 0.13), (-0.12, -0.03, 0.06), (0.1, 0.03, 0.07), (0.02, -0.13, 0.055), (0.17, -0.07, 0.03), (-0.05, 0.13, 0.05)],
                        [s[:3] for s in spots], seed=2.0))
    return done(gather(parts), "candles-a", ao=0.12, wear=0.35, dirt=0.3)


def candles_b():
    """Candles around a skull that serves as a candlestick."""
    random.seed("candles-b")
    head = tint_faces(a_skull(0, 620), 0.1)
    tilt, yaw, up = -6, 14, 0.0745
    f.place(head, (0, 0, up), (tilt, 0, yaw))
    parts = [head]
    # Wax that ran over the vault, down the brow and into one orbit.
    g = clay.Grid((-0.085, -0.095, -0.02), (0.085, 0.1, 0.1), 0.0033)
    p = g.p * 100
    vault = clay.smin(clay.blob(p, (0, -1.8, 2.8), (5.6, 5.8, 5.4)), clay.blob(p, (0, 2.6, 2.8), (6.9, 6.4, 6.0)), 2.4) / 100
    ang = np.arctan2(p[..., 1], p[..., 0])
    rng = np.random.RandomState(5)
    floor = 6.9 * np.ones_like(ang)
    for k in range(13):
        a, deep, wide = rng.uniform(-math.pi, math.pi), rng.uniform(1.5, 7.5), rng.uniform(0.1, 0.2)
        away = np.abs((ang - a + math.pi) % TAU - math.pi)
        floor = np.minimum(floor, 6.9 - deep * np.exp(-(away / wide) ** 2))
    coat = np.maximum(np.abs(vault - 0.0012) - 0.0036 - 0.0016 * clay.noise3(p * 0.9, 3), (floor - p[..., 2]) / 100 * 0.8)
    wax = uv_box(clay.reduce(g.mesh(coat, M("wax")), 520, angle=75))
    parts.append(f.place(wax, (0, 0, up), (tilt, 0, yaw)))
    parts += candle(0.002, 0.004, up + 0.079, 0.026, 0.125, True, "wax", drips=8, slump=0.9, triangles=230, foot=0.016)
    around = [(-0.118, 0.02, 0.022, 0.15, 1), (0.112, 0.052, 0.023, 0.19, 1), (0.128, -0.045, 0.019, 0.07, 1), (-0.105, -0.075, 0.02, 0.05, 1),
              (-0.062, 0.125, 0.021, 0.11, 0), (0.055, 0.135, 0.02, 0.075, 1), (0.075, -0.13, 0.017, 0.035, 1)]
    for k, (x, y, r, h, lit) in enumerate(around):
        parts += candle(x, y, 0, r, h, bool(lit), "wax" if k % 2 else "wax.tallow", drips=6 if h > 0.1 else 4, slump=random.uniform(0.5, 1.1),
                        triangles=int(100 + 480 * h), lean=random.uniform(0, 0.08))
    parts.append(puddle([(0, 0.02, 0.12), (-0.12, 0.0, 0.055), (0.12, 0.0, 0.07), (0.05, -0.12, 0.05), (0.0, 0.13, 0.06), (-0.1, -0.1, 0.045)],
                        [s[:3] for s in around], seed=8.0))
    ob = gather(parts)
    return done(ob, "candles-b", ao=0.13, wear=0.4, dirt=0.4)


def candles_c():
    """Stubs burnt to the floor around two altar candlesticks, one down."""
    random.seed("candles-c")
    B = M("brass")
    prof = [(0, 0), (0.058, 0), (0.062, 0.008), (0.05, 0.018), (0.024, 0.027), (0.012, 0.04), (0.017, 0.055), (0.011, 0.068), (0.009, 0.1), (0.018, 0.112),
            (0.01, 0.124), (0.012, 0.14), (0.04, 0.152), (0.042, 0.158), (0.012, 0.156), (0, 0.156)]
    stand = lambda: uv_box(f.lathe(B, prof, 11, smooth=40))
    parts = [f.place(stand(), (0.02, 0.05, 0.002), (2, -3, 0))]
    parts += candle(0.014, 0.05, 0.157, 0.017, 0.155, True, "wax", drips=8, slump=1.0, triangles=190, foot=0.012)
    parts.append(f.place(stand(), (-0.21, -0.085, 0.06), (91, 0, 64)))
    broken, _ = tallow(0.0165, 0.1, 3, 0.2, 110)
    parts.append(f.place(broken, (-0.085, -0.17, 0.0175), (90, 0, 78)))
    stubs = [(-0.075, 0.09, 0.026, 0.06, 1), (0.12, 0.1, 0.028, 0.085, 1), (0.155, 0.0, 0.024, 0.03, 1), (0.085, -0.075, 0.027, 0.055, 1), (-0.02, -0.06, 0.022, 0.022, 0),
             (-0.13, 0.03, 0.023, 0.034, 1), (0.21, 0.075, 0.021, 0.024, 1), (0.17, -0.1, 0.022, 0.042, 1), (0.03, 0.17, 0.024, 0.05, 1), (-0.17, 0.12, 0.02, 0.02, 0)]
    for k, (x, y, r, h, lit) in enumerate(stubs):
        parts += candle(x, y, 0, r, h, bool(lit), "wax.tallow" if k % 3 == 0 else "wax", drips=4, slump=random.uniform(0.3, 0.9), triangles=int(90 + 500 * h))
    parts.append(puddle([(0.02, 0.03, 0.12), (0.15, 0.03, 0.085), (-0.12, 0.07, 0.07), (0.12, -0.08, 0.065), (0.04, 0.15, 0.06), (-0.16, 0.12, 0.04), (0.23, 0.08, 0.035), (0.21, -0.13, 0.03)],
                        [s[:3] for s in stubs], 0.009, 480, seed=14.0))
    return done(gather(parts), "candles-c", ao=0.12, wear=0.45, dirt=0.35)


# -------------------------------------------------------------- wrought iron
def drip_pan(x, y, z, r=0.05):
    """Iron saucer under a candle, with the wax hanging from its rim."""
    s = r / 0.05
    p = uv_box(f.lathe(M("iron"), [(0, 0), (0.047 * s, 0.011), (0.053 * s, 0.025), (0.046 * s, 0.019), (0, 0.009)], 9, smooth=35))
    parts = [f.place(p, (x, y, z), (random.uniform(-4, 4), random.uniform(-4, 4), random.uniform(0, 40)))]
    a = random.random() * TAU
    for _ in range(random.randint(2, 5)):
        # Runs of wax frozen in the air.
        a += random.uniform(0.18, 0.8)
        q = Vector((x + r * math.cos(a), y + r * math.sin(a), z + 0.018 * s))
        l = random.uniform(0.018, 0.075)
        parts.append(uv_box(f.tube(M("wax"), [q + Vector((0, 0, 0.006)), q + Vector((0, 0, -l * 0.45)), q + Vector((0, 0, -l * 0.86)), q + Vector((0, 0, -l))], sides=4,
                                   radii=[0.005, 0.0036, 0.0032, 0.0008])))
    return parts


def twist(material, z0, z1, half, turns, at=(0, 0)):
    """Square bar twisted hot, corners running up in a spiral."""
    rings = []
    # More than an eighth of a turn per band and the bar pinches shut.
    bands = max(4, math.ceil(abs(turns) * 8 / 0.84))
    for i in range(bands + 1):
        t = i / bands
        # Straight for a hand at both ends, as the smith held it.
        a = turns * TAU * min(1, max(0, (t - 0.08) / 0.84))
        rings.append([Vector((at[0] + half * 1.414 * math.cos(a + math.pi / 2 * k + math.pi / 4), at[1] + half * 1.414 * math.sin(a + math.pi / 2 * k + math.pi / 4), z0 + (z1 - z0) * t)) for k in range(4)])
    return uv_box(loft(material, rings, cap=(True, True), smooth=20))


def forged(material, points, bearing, r=0.011, r1=None, sides=4, at=(0, 0)):
    """Bar bent in a vertical plane. points: (distance from the axis, z)."""
    a = math.radians(bearing)
    d = Vector((math.cos(a), math.sin(a), 0))
    pts = [Vector((at[0], at[1], 0)) + d * p[0] + Vector((0, 0, p[1])) for p in points]
    n = len(pts)
    radii = [r + ((r1 or r) - r) * i / (n - 1) for i in range(n)]
    ob = f.tube(material, pts, r, sides, radii=radii)
    return uv_box(f.shade(ob, 30))


def curl(points, steps=3):
    """Smooth (r, z) path through a few points (Catmull-Rom)."""
    p = [Vector((*q, 0)) for q in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(steps):
            t = i / steps
            q = 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            out.append((q.x, q.y))
    return out + [tuple(points[-1])]


def hoop(material, r, z, high, thick, sides=24, at=(0, 0), bend=None, open_=0):
    """Flat iron band bent into a circle."""
    rings = []
    for k in range(sides + (1 if open_ else 0)):
        a = TAU * k / sides * (1 - open_)
        c, s = math.cos(a), math.sin(a)
        ring = [Vector(((r + e) * c, (r + e) * s, z + h)) for e, h in ((0, 0), (thick, 0), (thick, high), (0, high))]
        rings.append([(bend(q) if bend else q) + Vector((at[0], at[1], 0)) for q in ring])
    if not open_:
        rings.append(rings[0])
    ob = loft(material, rings, cap=(bool(open_), bool(open_)), smooth=30, flip=True)
    return uv_box(ob)


def candelabra():
    random.seed("candelabra")
    I = M("iron")
    parts = []
    for k in range(3):
        foot = curl([(0.008, 0.44), (0.07, 0.4), (0.125, 0.27), (0.175, 0.11), (0.25, 0.018), (0.305, 0.03), (0.312, 0.075), (0.278, 0.084), (0.268, 0.058)], 2)
        parts.append(forged(I, foot, 90 + 120 * k + random.uniform(-3, 3), 0.0125, 0.0085))
        # A leaf riveted where the foot leaves the stem.
        parts.append(forged(I, curl([(0.02, 0.24), (0.075, 0.27), (0.1, 0.225), (0.076, 0.195), (0.06, 0.214)], 2), 90 + 120 * k, 0.0075, 0.005))
    parts.append(twist(I, 0.2, 1.4, 0.0115, 7))
    knop = [(0, -0.03), (0.016, -0.028), (0.02, -0.018), (0.034, -0.008), (0.037, 0.002), (0.028, 0.013), (0.018, 0.022), (0.016, 0.03), (0, 0.031)]
    for z, s in ((0.455, 1.0), (0.9, 1.25), (1.12, 0.85)):
        parts.append(f.place(uv_box(f.lathe(I, knop, 9, smooth=35)), (0, 0, z), scale=s))
    parts.append(uv_box(f.lathe(I, [(0, 0.19), (0.012, 0.2), (0.02, 0.222), (0, 0.24)], 8, smooth=40)))
    parts.append(hoop(I, 0.226, 1.245, 0.018, 0.005, 24))
    parts += drip_pan(0, 0, 1.395, 0.058)
    parts += candle(0, 0, 1.402, 0.022, 0.215, True, "wax", drips=8, slump=0.8, triangles=210, foot=0.012)
    heights = [0.19, 0.075, 0.235, 0.13, 0.035, 0.17]
    for k, h in enumerate(heights):
        b = 60 * k + 30 + random.uniform(-4, 4)
        sag = random.uniform(-0.02, 0.012) - (0.05 if k == 4 else 0)
        arm = curl([(0.012, 1.1), (0.05, 1.02), (0.115, 1.0), (0.185, 1.055), (0.222, 1.15), (0.232, 1.29 + sag)], 2)
        parts.append(forged(I, arm, b, 0.0085, 0.007))
        parts.append(forged(I, curl([(0.11, 1.0), (0.155, 0.968), (0.175, 1.0), (0.15, 1.018)], 3), b, 0.006, 0.0045))
        x, y = 0.232 * math.cos(math.radians(b)), 0.232 * math.sin(math.radians(b))
        parts += drip_pan(x, y, 1.284 + sag, 0.047)
        parts += candle(x, y, 1.291 + sag, random.uniform(0.0165, 0.02), h, k != 4, "wax" if k % 3 else "wax.tallow", drips=6 if h > 0.1 else 3, slump=random.uniform(0.5, 1.2),
                        triangles=int(80 + 400 * h), foot=0.009, lean=random.uniform(0, 0.1))
    # What fell on the feet and the floor.
    parts.append(puddle([(0.03, -0.1, 0.04), (0.17, 0.05, 0.03), (-0.13, 0.11, 0.035)], height=0.005, triangles=90, seed=3))
    return done(gather(parts), "candelabra", ao=0.14, wear=0.9, dirt=0.5)


def link(material, a, b, roll, thick=0.0052, wide=0.019):
    """One forged link from a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    l = d.length / 2 + thick
    pts = [(wide * math.sin(t), 0, l * math.cos(t) * (1.0 if abs(math.cos(t)) < 0.9 else 1.02)) for t in (TAU * k / 8 for k in range(8))]
    ob = f.tube(material, pts, thick, 4, closed=True)
    rot = d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    f.place(ob, rot=(0, 0, roll))
    ob.data.transform(rot)
    ob.data.transform(Matrix.Translation((a + b) / 2))
    return uv_box(ob)


def chain(material, points, pitch=0.062):
    """Links along a polyline, each at right angles to the last."""
    out = []
    P = [Vector(p) for p in points]
    total = sum((b - a).length for a, b in zip(P, P[1:]))
    n = max(1, round(total / pitch))

    def at(s):
        for a, b in zip(P, P[1:]):
            l = (b - a).length
            if s <= l or b is P[-1]:
                return a + (b - a) * min(1, s / l)
            s -= l
    for k in range(n):
        out.append(link(material, at(total * k / n), at(total * (k + 1) / n), 90 * (k % 2) + random.uniform(-9, 9)))
    return out


def wheel(bend=None, lost=()):
    """Iron wheel of light, its rim at z = 0. Returns the parts and the
    places of its twelve prickets."""
    I = M("iron")
    keep = bend or (lambda q: q)
    parts = [hoop(I, 0.86, 0.0, 0.075, 0.007, 40, bend=bend), hoop(I, 0.853, 0.058, 0.012, 0.02, 40, bend=bend), hoop(I, 0.27, 0.012, 0.04, 0.007, 18, bend=bend)]
    spots = []
    for k in range(12):
        a = TAU * k / 12
        c, s = math.cos(a), math.sin(a)
        if k % 2 == 0:
            # Spoke, a rivet at each end.
            pts = [keep(Vector((r * c, r * s, 0.03))) for r in (0.07, 0.48, 0.86)]
            parts.append(uv_box(f.shade(f.tube(I, pts, 0.0105, 4), 30)))
        p = keep(Vector((0.885 * c, 0.885 * s, 0.03)))
        spots.append(p)
        if k not in lost:
            parts.append(uv_box(f.shade(f.tube(I, [p - Vector((0.028 * c, 0.028 * s, 0)), p, p + Vector((0, 0, 0.085))], 0.0075, 4), 30)))
        # Cresting: a plain fleur between two candles.
        q = keep(Vector((0.864 * math.cos(a + TAU / 24), 0.864 * math.sin(a + TAU / 24), 0.07)))
        crest = f.prism(I, [(-0.024, 0), (0.024, 0), (0.012, 0.022), (0.03, 0.044), (0.012, 0.047), (0, 0.082), (-0.012, 0.047), (-0.03, 0.044), (-0.012, 0.022)], 0.005, b=0)
        parts.append(f.place(uv_box(crest), q, (0, 0, math.degrees(a + TAU / 24) + 90)))
    hub = uv_box(f.lathe(I, [(0, -0.085), (0.018, -0.075), (0.028, -0.052), (0.014, -0.03), (0.05, -0.012), (0.085, 0.01), (0.09, 0.045), (0.05, 0.062), (0.018, 0.075), (0, 0.076)], 12, smooth=35))
    return parts + [f.place(hub, keep(Vector((0, 0, 0))))], spots


def chandelier():
    random.seed("chandelier")
    I = M("iron")
    low = -2.5
    sway = lambda q: q + Vector((0, 0, 0.012 * q.x / 0.86 + 0.01 * math.sin(3 * math.atan2(q.y, q.x)) * math.hypot(q.x, q.y)))
    parts, spots = wheel(sway)
    for k, p in enumerate(spots):
        parts += drip_pan(p.x, p.y, p.z + 0.08, 0.044)
        h = random.choice((0.03, 0.07, 0.11, 0.16, 0.2))
        parts += candle(p.x, p.y, p.z + 0.087, random.uniform(0.016, 0.021), h, k not in (3, 8), "wax" if k % 3 else "wax.tallow", drips=6 if h > 0.1 else 3,
                        slump=random.uniform(0.5, 1.2), triangles=int(76 + 330 * h), foot=0.008, lean=random.uniform(0, 0.12))
    for o in parts:
        f.place(o, (0, 0, low + 0.09))
    # Four rods gather under a ring; the chain takes over.
    knot = Vector((0, 0, low + 1.2))
    for k in range(4):
        a = TAU * (k / 4 + 1 / 24)
        foot = sway(Vector((0.864 * math.cos(a), 0.864 * math.sin(a), 0.075))) + Vector((0, 0, low + 0.09))
        top = knot + Vector((0.03 * math.cos(a), 0.03 * math.sin(a), -0.02))
        mid = foot.lerp(top, 0.5) + Vector((0, 0, -0.012))
        parts.append(uv_box(f.tube(I, [foot, mid, top], 0.0055, 5)))
        parts.append(link(I, foot - Vector((0, 0, 0.03)), foot + (top - foot).normalized() * 0.035, 90 * k + 45, 0.005, 0.014))
    parts.append(f.place(uv_box(f.tube(I, [(0.042 * math.cos(t), 0.042 * math.sin(t), 0) for t in (TAU * i / 10 for i in range(10))], 0.0075, 5, closed=True)), knot - Vector((0, 0, 0.015))))
    # A pin across the ring goes through the last link.
    parts.append(uv_box(f.tube(I, [(0, -0.043, low + 1.185), (0, 0.043, low + 1.185)], 0.0065, 5)))
    parts += chain(I, [(0, 0, -0.012), (0, 0, low + 1.182)])
    return done(gather(parts), "chandelier", ao=0.16, ground=False, wear=0.9, dirt=0.5)


def chandelier_fallen():
    random.seed("chandelier-fallen")
    I = M("iron")

    def bend(q):
        # One side hit the slabs first: the rim folded up there.
        x, y, z = q
        k = max(0, (-x - 0.25) / 0.6)
        return Vector((x + 0.16 * k * k, y * (1 + 0.05 * k), z + 0.34 * k * k + 0.02 * math.sin(2.5 * math.atan2(y, x))))
    parts, spots = wheel(bend, lost=(5, 7))
    for k, p in enumerate(spots):
        if k in (5, 7):
            continue
        parts += drip_pan(p.x, p.y, p.z + 0.08, 0.044)
        if k in (0, 2, 4, 9, 11):
            parts += candle(p.x, p.y, p.z + 0.087, 0.018, random.choice((0.025, 0.05, 0.09)), False, "wax", drips=4, slump=random.uniform(0.3, 1.4), triangles=84, foot=0.008, lean=random.uniform(0, 0.3))
    # Rods torn off at the top, thrown across the wheel.
    for a, b, c in (((0.83, 0.25, 0.078), (0.3, 0.26, 0.24), (-0.3, 0.1, 0.05)), ((0.1, -0.85, 0.078), (0.06, -0.25, 0.27), (-0.12, 0.4, 0.05)), ((-0.42, 0.74, 0.1), (-0.2, 0.3, 0.2), (0.14, -0.3, 0.05))):
        pts = f.rounded([Vector(a), Vector(b), Vector(c)], 0.3, steps=4)
        parts.append(uv_box(f.tube(I, pts, 0.0055, 5)))
    # It rests on the knob of its hub and on one side of the rim.
    for o in parts:
        f.place(o, (0, 0, 0.088), (1.2, 5.4, 0))
    path = [(0.05, 0.02, 0.175), (0.24, 0.1, 0.1), (0.55, 0.2, 0.075), (0.85, 0.28, 0.1), (0.95, 0.32, 0.04), (1.05, 0.33, 0.008), (1.24, 0.18, 0.008), (1.13, -0.12, 0.008), (1.3, -0.34, 0.008)]
    parts += chain(I, path, 0.066)
    for k in range(7):
        a = random.uniform(0, TAU)
        d = random.uniform(0.95, 1.25)
        wax, _ = tallow(random.uniform(0.015, 0.02), random.uniform(0.04, 0.13), 2, 0.4, 70, foot=0.004)
        parts.append(f.place(wax, (d * math.cos(a), d * math.sin(a), 0.016), (90, 0, random.uniform(0, 360))))
    parts.append(puddle([(-0.7, -0.1, 0.09), (-0.82, 0.12, 0.05), (0.5, -0.5, 0.05)], height=0.005, triangles=120, seed=6))
    return done(gather(parts), "chandelier-fallen", ao=0.2, wear=0.9, dirt=0.6)


# ------------------------------------------------------------------- brazier
def coal(size, at, slot="oldwood.char"):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.5)
    for v in bm.verts:
        v.co = Vector((v.co.x * random.uniform(0.7, 1.25), v.co.y * random.uniform(0.7, 1.2), v.co.z * random.uniform(0.6, 1.05)))
    ob = f.place(f.from_bm(bm, "coal", M(slot), 20), at, [random.uniform(0, 360) for _ in range(3)], size)
    return tint_faces(uv_box(ob), random.random() * 0.45)


def tongue(x, y, z, h, w):
    """Flame of a wood fire: full at the foot, then a long bent lick."""
    a, phase = random.random() * TAU, random.random() * TAU
    c, s = math.cos(a), math.sin(a)
    rings = []
    for i in range(9):
        t = i / 8
        wide = w * (0.7 + 1.1 * t if t < 0.27 else (1 - (t - 0.27) / 0.73) ** 1.35) + 0.0008
        sway = h * t * (0.1 * math.sin(3.4 * t + phase) - 0.02)
        lift = h * t * 0.07 * math.sin(2.6 * t + phase * 2)
        rings.append([Vector((x + sway * c - lift * s + wide * math.cos(TAU * k / 6 + a), y + sway * s + lift * c + 0.62 * wide * math.sin(TAU * k / 6 + a), z + h * t)) for k in range(6)])
    return uv_box(loft(M("bulb"), rings, cap=(True, True), smooth=80))


def brazier():
    random.seed("brazier")
    I, R = M("iron"), M("rust")
    parts = []
    r_at = lambda z: 0.165 + 0.105 * ((z - 0.46) / 0.47) ** 0.85 if z > 0.46 else 0.165
    for k in range(3):
        b = 30 + 120 * k
        parts.append(forged(I, [(0.31, 0.0), (0.272, 0.012), (0.215, 0.26), (0.178, 0.47), (0.2, 0.6)], b, 0.0135, 0.0115))
    parts.append(hoop(R, 0.228, 0.2, 0.026, 0.005, 18))
    for z, high in ((0.455, 0.034), (0.64, 0.028), (0.86, 0.036)):
        parts.append(hoop(R, r_at(z + 0.015) - 0.003, z, high, 0.0055, 20))
    for k in range(14):
        b = 360 * k / 14 + random.uniform(-2, 2)
        if k == 5:
            continue
        tip = random.uniform(0.0, 0.03)
        flare = random.uniform(0.01, 0.045)
        pts = [(r_at(z) - 0.009, z) for z in (0.46, 0.56, 0.7, 0.88)] + [(r_at(0.9) + flare, 0.93 + tip)]
        parts.append(forged(R, pts, b, 0.0075, 0.0065))
    # Grate, then a bed of embers under a crust of dead coals.
    grate = f.lathe(R, [(0, 0.462), (0.165, 0.462), (0.165, 0.474), (0, 0.474)], 14)
    parts.append(uv_box(grate))
    n = 16
    bed = build([Vector((0.232 * math.cos(TAU * k / n), 0.232 * math.sin(TAU * k / n), 0.79)) for k in range(n)], [list(range(n))], M("bulb"))
    parts.append(uv_box(bed))
    # The fire shows only between the coals, deep in the basket.
    rings = [[Vector(((r_at(z) - 0.078) * math.cos(TAU * k / 12), (r_at(z) - 0.078) * math.sin(TAU * k / 12), z)) for k in range(12)] for z in (0.49, 0.63, 0.775)]
    parts.append(uv_box(loft(M("bulb"), rings, smooth=60)))
    for z, count in ((0.505, 10), (0.572, 11), (0.642, 13), (0.715, 14), (0.785, 15)):
        for k in range(count):
            a = TAU * (k + 0.5 * (count % 2) + random.uniform(-0.2, 0.2)) / count
            r = r_at(z) - 0.05
            parts.append(coal(random.uniform(0.084, 0.112), (r * math.cos(a), r * math.sin(a), z + random.uniform(-0.01, 0.01))))
    for k in range(24):
        a, r = random.random() * TAU, 0.19 * math.sqrt(random.random())
        parts.append(coal(random.uniform(0.06, 0.1), (r * math.cos(a), r * math.sin(a), 0.805 + 0.035 * (1 - r / 0.2) + random.uniform(-0.01, 0.012))))
    for at, rot, l in (((0.05, -0.02, 0.88), (0, -34, 24), 0.42), ((-0.07, 0.04, 0.87), (0, -28, 158), 0.38), ((0.0, 0.07, 0.86), (0, -22, 262), 0.36)):
        log = f.box(M("oldwood.char"), (l, 0.05, 0.045), b=0.01, segments=1)
        f.rough(f.dense(log, 0.07), 0.014, 9, l)
        parts.append(tint_faces(f.place(uv_box(f.shade(log, 25)), at, rot), 0.1))
    for x, y, h, w in ((0.03, 0.02, 0.38, 0.05), (-0.075, -0.04, 0.28, 0.042), (0.1, -0.075, 0.2, 0.034), (-0.02, 0.12, 0.25, 0.038), (-0.13, 0.06, 0.15, 0.026), (0.13, 0.07, 0.17, 0.03), (0.0, -0.13, 0.13, 0.026)):
        parts.append(tongue(x, y, 0.8, h, w))
    # Ash and dead embers under it.
    g = clay.Grid((-0.3, -0.3, -0.01), (0.3, 0.3, 0.06), 0.014)
    rad = np.hypot(g.p[..., 0], g.p[..., 1])
    heap = g.p[..., 2] - 0.036 * np.clip(1 - (rad / 0.27) ** 1.5, -1, 1) - 0.005 * clay.fbm(g.p * 9, 3, 4)
    ash = under(g.mesh(np.maximum(heap, -g.p[..., 2] - 0.006), M("plaster.ash")), -0.004)
    parts.append(uv_box(clay.reduce(ash, 150, angle=70)))
    for _ in range(7):
        a, r = random.random() * TAU, random.uniform(0.08, 0.33)
        parts.append(coal(random.uniform(0.022, 0.05), (r * math.cos(a), r * math.sin(a), 0.014)))
    return done(gather(parts), "brazier", ao=0.16, wear=0.8)


# ---------------------------------------------------------------- caged bulb
def lamp_cage():
    """Site bulb on its flex, hook at the origin, filament 0.4 m below."""
    random.seed("lamp-cage")
    K, W, Z = M("rubber"), M("rust"), M("steel")
    flex = [(0.0, 0.0, 0.012), (0.004, 0.0, -0.05), (-0.005, 0.003, -0.12), (0.002, 0.0, -0.19), (0.0, 0.0, -0.225)]
    parts = [uv_box(f.tube(K, flex, 0.0048, 6)), uv_box(f.tube(K, [(0.014 * math.cos(t), 0.0, 0.004 + 0.014 * math.sin(t)) for t in (TAU * i / 7 for i in range(7))], 0.0044, 4, closed=True))]
    # Tape around the splice.
    parts.append(uv_box(f.lathe(M("linen"), [(0.005, -0.076), (0.0088, -0.08), (0.0095, -0.108), (0.005, -0.113)], 7, at=(-0.0035, 0.002, 0), smooth=60)))
    parts.append(uv_box(f.lathe(K, [(0, -0.21), (0.009, -0.212), (0.012, -0.228), (0.021, -0.236), (0.0225, -0.27), (0.02, -0.274), (0.02, -0.302), (0, -0.302)], 10, smooth=35)))
    parts.append(uv_box(f.lathe(Z, [(0.021, -0.262), (0.0255, -0.264), (0.0255, -0.282), (0.021, -0.284)], 10, smooth=30)))
    parts.append(uv_box(f.box(Z, (0.012, 0.014, 0.012), (0.0295, 0, -0.273), b=0.002, segments=1)))
    glass = [(0.0135, -0.298), (0.0145, -0.318), (0.0215, -0.342), (0.0295, -0.366), (0.0315, -0.386), (0.0275, -0.407), (0.016, -0.42), (0, -0.424)]
    parts.append(uv_box(f.lathe(M("bulb.electric"), [(0, -0.298)] + glass, 10, smooth=70)))
    for k in range(6):
        bend = (0.013, -0.006) if k == 2 else (0, 0)
        path = [(0.0235, -0.27), (0.031, -0.288), (0.047, -0.33), (0.052 + bend[0], -0.375), (0.044 + bend[0], -0.425), (0.024, -0.462), (0.012, -0.468)]
        parts.append(forged(W, path, 60 * k + 12, 0.00185, sides=3))
    for r, z in ((0.0505, -0.352), (0.05, -0.402), (0.0135, -0.468)):
        n = 12 if r > 0.03 else 8
        parts.append(uv_box(f.tube(W, [(r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z) for i in range(n)], 0.0019, 3, closed=True)))
    return done(gather(parts), "lamp-cage", ao=0.05, ground=False, wear=0.7)


PROPS = {
    "candles-a": candles_a,
    "candles-b": candles_b,
    "candles-c": candles_c,
    "candelabra": candelabra,
    "brazier": brazier,
    "lamp-cage": lamp_cage,
    "chandelier": chandelier,
    "chandelier-fallen": chandelier_fallen,
}
