# « La Transfiguration »: a monstrance as tall as a man, set on an altar that is
# also a furnace. Its rays are arms. In the place of the host, behind a thick
# glass, there is somebody, and the light comes through his face.
import math, random
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import technical as T
import stock as S
import bones as B
import locker as L
import shop as W
from parts import Prop, rnd

NEEDS = ("shop", "locker")

P.PALETTE.update({
    "limestone.altar": ((0.150, 0.138, 0.120), 0.95, 1.4),
    "brass.gilt": ((0.250, 0.152, 0.062), 0.85, 0.4),
    "leather.arm": ((0.225, 0.168, 0.122), 1.0, 0.4),
    "flesh.vein": ((0.060, 0.026, 0.026), 0.9, 0.4),
    "plaster.leaf": ((0.300, 0.205, 0.075), 0.8, 2),
    "glass.soot": ((0.020, 0.016, 0.012), 1.0, None),
    "glass.vial": ((0.020, 0.018, 0.015), 0.1, 1.0),
    "wax.tallow": ((0.200, 0.150, 0.088), 0.9, 0.3),
    "bone.relic": ((0.185, 0.145, 0.090), 0.95, 0.3),
})

# Middle of the glass, its radius and the outside of the ring around it.
HOST, GLASS, RING = Vector((0, -0.060, 1.930)), 0.285, 0.395
# The pane leans back, in degrees: the torch of whoever stands there must not
# shine on the face behind it. Its middle is that far in front of HOST.
LEAN, PANE = 5, 0.030
SLAB = 1.010
BACK = 0.140
# Rays, in degrees from the right of whoever looks: arms and flames in turn.
ARMS = [-38 + 256 * i / 9 for i in range(10)]


def ogive(x, z0, z1, w, n=5):
    """Pointed arch, from its lower left corner, clockwise."""
    r, high = w / 2, z1 - z0
    rise = min(0.95 * w, high * 0.6)
    spring = z1 - rise
    # Each side is an arc whose centre lies on the springing line.
    k = (rise * rise - r * r) / (2 * r)
    left = [(x + k - (r + k) * math.cos(a), spring + (r + k) * math.sin(a)) for a in [math.asin(min(1, rise / (r + k))) * i / n for i in range(n + 1)]]
    right = [(2 * x - a, b) for a, b in reversed(left[:-1])]
    return [(x - r, z0), *left, *right, (x + r, z0)]


# ----------------------------------------------------------------------- altar
def table(p):
    """The altar: a front of stone with three arches, a slab, a step."""
    stone = "limestone.altar"
    ob = p.box(stone, (1.56, 0.84, 0.100), (0, -0.020, 0.050), b=0.012, segments=1, cell=0.40)
    P.sooty(ob, lambda v: 0.6 + 0.4 * noise.noise(v * 5))
    front = [(-0.735, 0.10), (0.735, 0.10), (0.735, 0.935), (-0.735, 0.935)]
    holes = [ogive(-0.505, 0.285, 0.760, 0.260, 4), ogive(0, 0.165, 0.800, 0.500, 5), ogive(0.505, 0.285, 0.760, 0.260, 4)]
    ob = p.plate(stone, front, 0.080, (0, -0.360, 0), b=0.006, holes=holes)
    burnt = P.blot((0, -0.40, 0.80), 0.30, 7, 0.8, 6, (1.1, 1, 0.8))
    P.sooty(ob, lambda v: 0.25 + 0.5 * noise.noise(v * 4) + 0.5 * max(0.0, 1 - (v.z - 0.1) / 0.25) + burnt(v))
    for s in (-1, 1):
        ob = p.box(stone, (0.060, 0.640, 0.835), (s * 0.705, 0.0, 0.5175), b=0, long=1, cell=0.32)
        P.sooty(ob, lambda v: 0.25 + 0.5 * noise.noise(v * 4) + 0.5 * max(0.0, 1 - (v.z - 0.1) / 0.25))
    p.box(stone, (1.44, 0.040, 0.835), (0, 0.330, 0.5175), b=0, long=0)
    ob = p.box(stone, (1.590, 0.880, 0.075), (0, -0.030, SLAB - 0.0375), b=0.010, segments=2, cell=0.26)
    # It has been used.
    P.sooty(ob, lambda v: 0.30 + 0.5 * noise.noise(v * 5))
    P.bloody(ob, lambda v: 0.62 * P.blot((0.05, -0.34, SLAB), 0.26, 5, 0.8, 6, (1.5, 1, 1))(v))
    # The verse of that day, in gilded letters: his face shone like the sun.
    p.add(W.scrawl("plaster.leaf", ("RESPLENDUIT FACIES EIUS SICUT SOL",), 0.043, (-0.555, -0.4712, SLAB - 0.016), stroke=0.15, seed=4, shaky=0.015))


def relic(p, x, kind, seed):
    """Skull behind a glass nobody washed, its label below."""
    with p.move((x, -0.318, 0.525)):
        W.niche(p, "iron.soot", 0.30, 0.52, 0.170)
    ob = B.a_skull(kind, 230, False)
    for i in range(len(ob.data.materials)):
        ob.data.materials[i] = P.M("bone.relic")
    low = min(v.co.z for v in ob.data.vertices)
    f.place(ob, (0, 0, -low), (0, 0, 0), 1.12)
    # Tilted back: he is looked at from above.
    f.place(ob, (x, -0.250, 0.352), (-20, rnd(-4, 4), seed * 9))
    P.sooty(ob, lambda v: 0.35 + 0.7 * noise.noise(v * 25))
    p.add(ob)
    p.box("wax.red", (0.180, 0.120, 0.034), (x, -0.232, 0.328), b=0.010, segments=1)
    arch = ogive(x, 0.285, 0.760, 0.260, 4)
    glass = p.add(W.flat("glass.filth", [[(a, -0.352, b) for a, b in arch]]))
    P.sooty(glass, lambda v: 0.5 + 0.8 * noise.noise(v * 9))
    p.sweep("brass.gilt", [(a, -0.398, b) for a, b in arch], [(-0.010, -0.008), (0.006, -0.008), (0.010, 0.008), (-0.010, 0.008)], closed=True, up=(0, 1, 0), smooth=40)
    p.add(W.flat("paper.old", [[(x - 0.085, -0.4012, 0.205), (x + 0.082, -0.4012, 0.209), (x + 0.085, -0.4012, 0.258), (x - 0.083, -0.4012, 0.255)]]))
    p.add(W.scrawl("paper.print", ("SCTI M",) if seed > 0 else ("IGNOTI",), 0.026, (x - 0.062, -0.4018, 0.246), stroke=0.10, seed=seed, shaky=0.08))


def furnace(p):
    """Door of the hearth, its slits, its hinges, the wheel that locks it."""
    y = -0.385
    ob = p.plate("iron.cast", ogive(0, 0.170, 0.792, 0.488, 5), 0.030, (0, y, 0), b=0.004)
    P.sooty(ob, lambda v: 0.35 + 0.6 * noise.noise(v * 8))
    # Pierced like the grille of a confessional: a hole in it is a lit lozenge
    # inside a black one.
    lit, dark = [], []
    for row in range(7):
        for k in range(-3, 4):
            x, z = k * 0.040 + 0.020 * (row % 2), 0.355 + row * 0.036
            if abs(x) > 0.135 - max(0, row - 3) * 0.026 or (abs(x) < 0.074 and abs(z - 0.465) < 0.074):
                continue
            for out, r, at in ((dark, 0.0135, y - 0.0160), (lit, 0.0085, y - 0.0166)):
                out.append([(x - r, at, z), (x, at, z - r * 1.25), (x + r, at, z), (x, at, z + r * 1.25)])
    p.add(P.worn(W.flat("ceramic.black", dark), 0))
    p.add(W.flat("bulb", lit))
    p.sweep("iron.cast", [(a, y - 0.018, b) for a, b in ogive(0, 0.170, 0.792, 0.470, 5)], [(-0.013, -0.009), (0.008, -0.009), (0.013, 0.009), (-0.013, 0.009)], closed=True, up=(0, 1, 0), smooth=40)
    for z in (0.290, 0.625):
        p.box("iron.cast", (0.400, 0.012, 0.036), (-0.030, y - 0.021, z), b=0.003, segments=1, long=0)
        p.rod("iron.cast", 0.014, 0.070, (-0.246, y - 0.022, z - 0.035), sides=7, b=0)
    T.rivets(p, [((x, y - 0.027, z), (0, -1, 0)) for x in (-0.16, 0.0, 0.13) for z in (0.290, 0.625)], 0.0095, "iron.cast", 6)
    with p.move((0, y - 0.050, 0.465), (90, 0, 0)):
        p.tube("iron.cast", [(0.062 * math.cos(a), 0.062 * math.sin(a), 0) for a in [math.tau * i / 14 for i in range(14)]], 0.0085, 5, closed=True)
        for i in range(2):
            p.box("iron.cast", (0.118, 0.012, 0.010), (0, 0, 0), (0, 0, 35 + 90 * i), b=0)
        p.rod("iron.cast", 0.013, 0.050, (0, 0, -0.045), sides=7, b=0)


# --------------------------------------------------------------------- retable
def retable(p):
    """A pointed arch of iron with the pipes of an organ in it: they are what
    the furnace breathes through."""
    arch = ogive(0, SLAB, 3.020, 1.420, 7)
    ob = p.plate("iron.soot", arch, 0.012, (0, BACK + 0.030, 0), b=0)
    P.sooty(ob, lambda v: 0.5 + 0.4 * noise.noise(v * 5))
    inner = [(a, b) for a, b in arch]
    ob = p.sweep("iron.cast", [(a, BACK - 0.010, b) for a, b in inner], [(-0.032, -0.045), (0.032, -0.045), (0.032, 0.045), (0.012, 0.062), (-0.012, 0.062), (-0.032, 0.045)], up=(0, 1, 0), smooth=30)
    P.sooty(ob, lambda v: 0.3 + 0.5 * noise.noise(v * 6))
    # Leaves of iron along the arch, gone here and there.
    for i, (a, b) in enumerate(inner[2:-2]):
        if i in (3, 10):
            continue
        out = Vector((a, 0, b - 1.95)).normalized()
        at = Vector((a, BACK - 0.012, b)) + out * 0.040
        p.sweep("iron.cast", [at, at + out * 0.045 + Vector((0.012 * (1 if a > 0 else -1), 0, 0.012)), at + out * 0.062 + Vector((0, 0, 0.040))], [(-0.013, 0), (0, 0.008), (0.013, 0), (0, -0.008)], up=(0, 1, 0), smooth=50, scales=[1, 1.25, 0.35])
    apex = Vector((0, BACK - 0.010, 3.020))
    p.turn("brass.gilt", [(0.020, 0), (0.044, 0.030), (0.020, 0.062), (0.012, 0.085), (0.030, 0.115), (0.022, 0.140), (0, 0.235)], 8, tuple(apex + Vector((0, 0, 0.010))), smooth=45)
    # Pipes: their mouths look at the arms.
    for i in range(11):
        x = (i - 5) * 0.112
        under_ = next(b0 + (b1 - b0) * (x - a0) / (a1 - a0) for (a0, b0), (a1, b1) in zip(inner, inner[1:]) if a0 <= x <= a1 and a1 > a0 and b0 > SLAB)
        z0 = SLAB if abs(x) > 0.30 else HOST.z + 0.24
        top = under_ - 0.10 - 0.05 * (i % 2) - (0.16 if i == 7 else 0)
        ob = p.turn("steel.lead", [(0.043, z0), (0.043, top), (0.036, top), (0.036, top - 0.06), (0, top - 0.06)], 8, (x, BACK - 0.036, 0), (0, 0, 22.5), 40)
        P.sooty(ob, lambda v: 0.35 + 0.5 * noise.noise(v * 7) + 0.6 * max(0.0, 1 - (top - v.z) / 0.25))
        # Its mouth and its pointed lip, on the face that looks at us.
        y, z = BACK - 0.0765, z0 + 0.13 + 0.035 * abs(i - 5)
        p.add(P.worn(W.flat("ceramic.black", [[(x - 0.0155, y, z), (x + 0.0155, y, z), (x + 0.0155, y, z + 0.022), (x - 0.0155, y, z + 0.022)]]), 0))
        p.add(P.worn(W.flat("iron.soot", [[(x - 0.0155, y, z + 0.022), (x + 0.0155, y, z + 0.022), (x + 0.001, y, z + 0.100), (x - 0.001, y, z + 0.100)]]), 0))
    # Two spires for the shoulders.
    for s in (-1, 1):
        x = s * 0.752
        with p.move((x, BACK - 0.010, 0), (0, 0, 45)):
            p.turn("iron.cast", [(0.050, SLAB), (0.050, SLAB + 0.05), (0.036, SLAB + 0.07), (0.036, 2.16), (0.054, 2.19), (0.054, 2.23), (0.032, 2.27), (0, 2.66)], 4, smooth=20)
        for z in (2.36, 2.48):
            for q in (-1, 1):
                p.turn("iron.cast", [(0, -0.018), (0.016, 0), (0, 0.018)], 4, (x + q * (0.028 - (z - 2.36) * 0.06), BACK - 0.014, z))


# ------------------------------------------------------------------ monstrance
def monstrance(p):
    with p.move(tuple(HOST), (90, 0, 0)):
        ring = [(GLASS, -0.140), (GLASS, 0.040), (0.298, 0.056), (0.312, 0.050), (0.345, 0.052), (0.362, 0.066), (0.380, 0.052), (RING, 0.030), (RING, -0.060), (0.330, -0.140)]
        ob = p.turn("brass.gilt", ring, 26, smooth=32)
        P.sooty(ob, lambda v: 0.30 + 0.6 * noise.noise(v * 9))
        p.turn("glass.vial", [(GLASS + 0.012, 0), (0, 0)], 26, (0, 0, PANE), (-LEAN, 0, 0))
    # What settled around its edge, winter after winter.
    grime = []
    for k, (r, rough) in enumerate(((0.235, 0.060), (0.175, 0.075), (0.262, 0.030))):
        n = 30
        inner = [r - rough * noise.noise(Vector((math.cos(math.tau * i / n) * 1.9, math.sin(math.tau * i / n) * 1.9, 5 + k * 3))) for i in range(n)]
        # On the pane itself, a hair in front of it.
        at = lambda i, q: (HOST.x + q * math.cos(math.tau * i / n), HOST.y - PANE - 0.0012 * (k + 1) + q * math.sin(math.tau * i / n) * math.tan(math.radians(LEAN)), HOST.z + q * math.sin(math.tau * i / n))
        grime += [[at(i, inner[i % n]), at(i, GLASS), at(i + 1, GLASS), at(i + 1, inner[(i + 1) % n])] for i in range(n)]
    p.add(P.worn(W.flat("glass.soot", grime), 0))
    around = [HOST + Vector((0.329 * math.cos(a), -0.050, 0.329 * math.sin(a))) for a in [math.tau * (i + 0.5) / 18 for i in range(18)]]
    T.rivets(p, [(tuple(q), (0, -1, 0)) for q in around[::2]], 0.0125, "iron.cast", 6)
    # Garnets, one of them stolen.
    for q in around[1:-2:2]:
        ob = p.turn("ceramic.clot", [(0.0165, 0), (0.0125, 0.0095), (0, 0.0135)], 7, tuple(q), (90, 0, 0), 60)
        P.worn(ob, 0)
    # Flames of gilded brass between the arms.
    mids = [(a + b) / 2 for a, b in zip(ARMS, ARMS[1:])] + [ARMS[0] - 15, ARMS[-1] + 15]
    for i, deg in enumerate(mids):
        long = 0.300 + 0.050 * (i % 2)
        flame = [(-0.030, 0.0), (0.030, 0.0), (0.020, long * 0.30), (0.030, long * 0.52), (0.008, long * 0.78), (0.004, long), (-0.010, long * 0.80), (-0.004, long * 0.55), (-0.028, long * 0.32)]
        turn = math.radians(deg - 90)
        c, s = math.cos(turn), math.sin(turn)
        pts = [(HOST.x + x * c - (z + 0.375) * s, HOST.z + x * s + (z + 0.375) * c) for x, z in flame]
        ob = p.plate("brass.gilt", pts, 0.010, (0, HOST.y + 0.028, 0), b=0)
        P.sooty(ob, lambda v: 0.25 + 0.6 * noise.noise(v * 12))
    # Its foot.
    stem = [(0.170, 0), (0.175, 0.014), (0.130, 0.036), (0.058, 0.076), (0.046, 0.150), (0.080, 0.190), (0.084, 0.232), (0.048, 0.272), (0.044, 0.400), (0.084, 0.470), (0.096, 0.545)]
    ob = p.turn("brass.gilt", stem, 11, (0, HOST.y, SLAB), smooth=45)
    P.sooty(ob, lambda v: 0.30 + 0.6 * noise.noise(v * 9))


def vessels(p):
    """What feeds him: two hoses, two pipes, and something that grew."""
    y = HOST.y + 0.05
    for s in (-1, 1):
        p.tube("rubber.hose", P.spline([(s * 0.250, 0.060, SLAB - 0.01), (s * 0.262, 0.020, SLAB + 0.16), (s * 0.150, -0.020, SLAB + 0.30), (s * 0.205, y, HOST.z - 0.315)], 3), 0.021, 6)
        p.turn("brass.old", [(0.034, 0), (0.034, 0.018), (0.024, 0.030)], 8, (s * 0.250, 0.060, SLAB), smooth=30)
        p.tube("brass.copper", P.spline([(s * 0.335, 0.075, SLAB - 0.01), (s * 0.340, 0.070, SLAB + 0.22), (s * 0.300, 0.040, SLAB + 0.36), (s * 0.290, y, HOST.z - 0.245)], 2), 0.011, 5)
    random.seed("vessels")
    for k, (a, b) in enumerate((((-0.075, -0.180, SLAB), (-0.130, HOST.y - 0.045, HOST.z - 0.330)), ((0.090, -0.200, SLAB), (0.060, HOST.y - 0.050, HOST.z - 0.352)), ((-0.010, -0.215, SLAB), (-0.035, HOST.y - 0.048, HOST.z - 0.355)))):
        a, b = Vector(a), Vector(b)
        path = [a + Vector((0.05 * rnd(-1, 1), -0.05, 0.002)), a] + [a.lerp(b, t) + Vector((0.045 * math.sin(t * 9 + k * 2), -0.045 * math.sin(math.pi * t), 0)) for t in (0.2, 0.4, 0.6, 0.8)] + [b]
        ob = p.tube("flesh.vein", P.spline(path, 2), 0.0115 - 0.002 * k, 5, ends=True)
        P.sooty(ob, lambda v: 0.2 + 0.6 * noise.noise(v * 20))


def candles(p):
    """Burnt out long ago, and all of their wax still there."""
    random.seed("candles")
    tallow = "wax.tallow"
    for x, y, h, r in ((-0.640, -0.170, 0.120, 0.026), (-0.560, -0.080, 0.205, 0.021), (-0.700, -0.040, 0.075, 0.030), (0.600, -0.120, 0.165, 0.024), (0.680, -0.200, 0.055, 0.031), (0.520, -0.020, 0.100, 0.022)):
        ob = p.turn(tallow, [(r * 1.9, 0), (r * 1.25, 0.010), (r, 0.030), (r * 0.97, h), (r * 0.55, h - 0.010), (0, h - 0.013)], 7, (x, y, SLAB), (0, 0, rnd(0, 50)), 60)
        P.warp(ob, lambda v: v + Vector((0.006 * noise.noise(v * 30), 0.006 * noise.noise(v * 30 + Vector((3, 0, 0))), 0)))
        P.sooty(ob, lambda v: 0.2 + 0.6 * noise.noise(v * 22) + 0.9 * max(0.0, 1 - (SLAB + h - v.z) / 0.02))
        p.rod("ceramic.black", 0.0022, 0.016, (x, y, SLAB + h - 0.013), (rnd(-20, 20), rnd(-20, 20), 0), 3, b=0)
    # It ran over the edge of the slab, and froze where it was.
    edge = -0.470
    for x, long, r in ((-0.640, 0.19, 0.013), (-0.607, 0.10, 0.010), (-0.690, 0.30, 0.015), (-0.725, 0.12, 0.011), (0.630, 0.14, 0.012), (0.668, 0.24, 0.014), (0.592, 0.06, 0.010)):
        low = SLAB - 0.075
        path = [(x * 0.99, edge + 0.17, SLAB + 0.002), (x, edge + 0.012, SLAB + 0.003), (x + rnd(-0.004, 0.004), edge - 0.004, SLAB - 0.012), (x + rnd(-0.005, 0.005), edge - 0.003, low + 0.004)]
        if long > 0.075:
            path += [(x + rnd(-0.004, 0.004), edge + 0.001, low - (long - 0.075) * 0.55), (x + rnd(-0.005, 0.005), edge + 0.001, low - (long - 0.075))]
        n = len(path)
        ob = p.tube(tallow, path, r, 6, scales=[1.7, 1.35, 1.1, 0.8, 0.5, 0.8][:n - 1] + [0.75], ends=True)
        P.sooty(ob, lambda v: 0.25 + 0.7 * noise.noise(v * 22))


def altar():
    p = Prop("autel-transfiguration")
    random.seed("autel")
    table(p)
    relic(p, -0.505, 1, -1)
    relic(p, 0.505, 3, 1)
    furnace(p)
    retable(p)
    monstrance(p)
    vessels(p)
    candles(p)
    return W.finished(p, 0.42)


# ------------------------------------------------------------------------ flesh
H = "Bip01 R "


def reach(seed, side, triangles, curl=1.0):
    """Withered forearm and its open hand, straight up from the elbow at the
    origin, palm toward -y. `side`: -1 for a left one."""
    r = random.Random(seed)
    up = Vector((0, 0, 1))
    turns = {H + b: up for b in ("UpperArm", "Forearm", "Hand")}
    for k, n in enumerate("1234"):
        bend = curl * r.uniform(4, 34)
        turns[f"{H}Finger{n}"] = (0, -bend * 0.6, (k - 1.5) * r.uniform(2, 9))
        turns[f"{H}Finger{n}1"] = (0, -bend * r.uniform(0.7, 1.3), 0)
        turns[f"{H}Finger{n}2"] = (0, -bend * 0.7, 0)
    turns[H + "Finger0"] = (0, -curl * r.uniform(-14, 22), 0)
    ob = C.limb([H + "Forearm", H + "Hand", H + "Finger"], turns, triangles=0)
    co = [v.co.copy() for v in ob.data.vertices]
    base = min(q.z for q in co)
    root = [q for q in co if q.z < base + 0.05]
    x, y = sum(q.x for q in root) / len(root), sum(q.y for q in root) / len(root)
    f.place(ob, (-x, -y, -base))
    # Nothing but skin on the bone.
    P.warp(ob, lambda v: Vector((v.x * (0.68 + 0.30 * min(1.0, v.z / 0.30)), v.y * (0.68 + 0.30 * min(1.0, v.z / 0.30)), v.z * 1.04)))
    if side < 0:
        f.place(ob, scale=(-1, 1, 1))
    f.decimate(ob, triangles)
    f.shade(ob, 65)
    ob.data.materials[0] = P.M("leather.arm")
    P.grain_uv(ob)
    P.sooty(ob, lambda v: 0.35 + 0.7 * noise.noise(v * 14 + Vector((seed, 0, 0))) + 0.5 * max(0.0, 1 - v.z / 0.12))
    return ob


def cuff(p):
    """Brass sleeve of an arm reliquary."""
    ob = p.turn("brass.gilt", [(0.050, -0.030), (0.054, -0.010), (0.047, 0.004), (0.046, 0.058), (0.053, 0.068), (0.044, 0.078)], 8, smooth=35)
    P.sooty(ob, lambda v: 0.3 + 0.5 * noise.noise(v * 14))


def rays(name, first):
    """Every other arm of the monstrance, around its middle."""
    p = Prop(name)
    for i in range(first, 10, 2):
        turn = math.radians(ARMS[i] - 90)
        out = Vector((-math.sin(turn), 0, math.cos(turn)))
        # On the left of the glass, left hands: the thumbs all point up.
        side = -1 if ARMS[i] > 90 else 1
        with p.move(tuple(out * 0.385 + Vector((0, 0.016 + 0.018 * (i % 2), 0))), (rnd(2, 9), -math.degrees(turn), 0)):
            cuff(p)
            p.add(reach(i + 1, side, 205, 1.0 if i % 3 else 1.9))
    return W.finished(p, 0.10, False, 0.25)


def givers():
    """Two arms laid over the slab, palms up: they are waiting for the weapon.
    Origin at the back of the slab, where they come out."""
    p = Prop("transfig-mains")
    for s in (-1, 1):
        with p.move((s * 0.405, 0, 0), (93, 0, -s * 21)), p.move((0, 0, 0), (0, 0, 180)):
            cuff(p)
            p.add(reach(20 + s, -s, 330, 1.35))
    return W.finished(p, 0.10, False, 0.25)


def scream(who, triangles, whole=False):
    """Face of somebody with his mouth too wide open. Nothing is left behind
    his eyes nor in his throat: whatever burns there is seen through them.
    Origin between the eyes. `whole`: with the rest of his head."""
    rest, tris, rig = C.pose({}, who)
    verts = C.pose({"Bip01 MJaw": (38, 0, 0)}, who)[0]
    share = rig["weights"][:, L.under(rig, "Bip01 Head")].sum(1)
    part = L.islands(rest, tris)
    eye = verts[np.unique(tris[part == 1])].mean(0)
    apart = abs(eye[0])
    x, y, z = (verts[tris].mean(1) - np.array([0, eye[1], eye[2]])).T
    throat = (abs(x) < 0.040) & (y > 0.004) & (z < -0.035) & (z > -0.135)
    lids = (((abs(x) - apart) / 0.0185) ** 2 + (z / 0.0145) ** 2 < 1) & (y < 0.070)
    face = (part == 0) & (share[tris].min(1) > 0.35) & ~lids
    if not whole:
        face &= (y < 0.070) & ~throat
    ob = L.piece("leather.arm", verts, tris[face], triangles)
    f.place(ob, (0, -eye[1], -eye[2]))

    def starve(q):
        q = q.copy()
        for s in (-1, 1):
            d = Vector((q.x - s * apart, 0, q.z))
            k = math.exp(-(d.length / 0.022) ** 2)
            q.z += d.z * 0.35 * k
        # The jaw hangs lower than it can, the cheeks are gone.
        q.z *= 1 + 0.35 * max(0.0, min(1.0, -q.z / 0.09))
        q.x *= 1 - 0.20 * math.exp(-((q.z + 0.055) / 0.030) ** 2) * min(1.0, abs(q.x) / 0.05)
        return q
    P.warp(ob, starve)
    skin = [v.co.copy() for v in ob.data.vertices]
    made = [ob]
    for s in (-1, 1):
        rim = []
        for i in range(11):
            a = math.tau * i / 11
            at = Vector((s * apart + 0.0190 * math.cos(a), 0, 0.0180 * math.sin(a) - 0.001))
            near = min(skin, key=lambda q: (q.x - at.x) ** 2 + (q.z - at.z) ** 2 + 0.1 * max(0.0, q.y) ** 2)
            rim.append((at.x, near.y + 0.001, at.z))
        made.append(P.tube("leather.arm", rim, 0.0042, 5, closed=True))
    teeth = []
    for up, top, row in ((-1, -0.0890, (-4, -3, -1, 0, 1, 2, 4)), (1, -0.1880, (-2, 0, 1))):
        for i in row:
            c, long = i * 0.0062, 0.0125 - 0.0005 * i * i + 0.0016 * (i * 7 % 3)
            back = 0.8 * abs(c) ** 1.2 - (0.014 if up < 0 else 0.004)
            teeth.append([(c - 0.0029, back, top), (c + 0.0029, back, top), (c + 0.0020, back, top + up * long), (c - 0.0020, back, top + up * long)])
    made.append(W.flat("bone.relic", teeth))
    ob = f.join(made)
    f.shade(ob, 70)
    return P.grain_uv(ob)


def soul():
    """Whoever is in there: larger than a man, and he fills the glass. Origin
    at the middle of it."""
    p = Prop("transfig-hostie")
    ob = scream("Sports_Male_04", 640)
    f.place(ob, scale=1.32)
    # His nose all but touches the glass.
    f.place(ob, (0, 0.034, 0.090))
    P.sooty(ob, lambda v: 0.25 + 0.6 * noise.noise(v * 18) + 0.4 * max(0.0, -v.z / 0.14 - 0.3))
    p.add(ob)
    return W.finished(p, 0.08, False, 0.15)


def palms():
    """His hands, flat against the glass. They stay there when his head turns.
    Same origin as his face."""
    p = Prop("transfig-paumes")
    for s in (-1, 1):
        ob = reach(40 + s, s, 235, 0.12)
        f.place(ob, (s * 0.196, 0.030, -0.415 - 0.03 * s), (0, -s * 3, 0))
        p.add(ob)
    return W.finished(p, 0.08, False, 0.15)


def light():
    """The far wall of the vessel: a lit membrane, and what runs through it."""
    p = Prop("transfig-lueur")
    random.seed("lueur")
    p.turn("bulb", [(GLASS + 0.01, 0), (0, 0)], 22, rot=(90, 0, 0))
    dark, rim = [], []
    n = 40
    deep = [0.035 + 0.055 * abs(noise.noise(Vector((math.cos(math.tau * i / n) * 2.4, math.sin(math.tau * i / n) * 2.4, 3)))) + rnd(0, 0.010) for i in range(n)]
    at = lambda i, r, y: (r * math.cos(math.tau * i / n), y, r * math.sin(math.tau * i / n))
    for i in range(n):
        j = (i + 1) % n
        rim.append([at(i, GLASS + 0.01, -0.004), at(j, GLASS + 0.01, -0.004), at(j, GLASS - deep[j], -0.004), at(i, GLASS - deep[i], -0.004)])

    def branch(a, heading, r, wide, depth):
        """One vessel, and the two it splits into."""
        for _ in range(3 if depth else 4):
            heading += rnd(-0.45, 0.45)
            b = (a[0] + math.cos(heading) * r, a[1] + math.sin(heading) * r)
            side = (-math.sin(heading), math.cos(heading))
            thin = wide * 0.78
            y = -0.007 - 0.0015 * depth
            dark.append([(a[0] + side[0] * wide, y, a[1] + side[1] * wide), (a[0] - side[0] * wide, y, a[1] - side[1] * wide), (b[0] - side[0] * thin, y, b[1] - side[1] * thin), (b[0] + side[0] * thin, y, b[1] + side[1] * thin)])
            a, wide = b, thin
        if depth < 1:
            for k in (-1, 1):
                branch(a, heading + k * rnd(0.35, 0.8), r * 0.8, wide * 0.8, depth + 1)
    for i in range(9):
        t = math.tau * (i + rnd(-0.25, 0.25)) / 9
        branch((math.cos(t) * GLASS, math.sin(t) * GLASS), t + math.pi + rnd(-0.4, 0.4), 0.034, 0.0062, 0)
    # Matt, or a torch would draw them in white.
    for polys in (rim, dark):
        P.sooty(p.add(W.flat("ceramic.black", polys)), lambda v: 1.0)
    return W.finished(p, 0.02, False, 0)


PROPS = {
    "autel-transfiguration": altar,
    "transfig-rayons-a": lambda: rays("transfig-rayons-a", 0),
    "transfig-rayons-b": lambda: rays("transfig-rayons-b", 1),
    "transfig-mains": givers,
    "transfig-hostie": soul,
    "transfig-paumes": palms,
    "transfig-lueur": light,
}
