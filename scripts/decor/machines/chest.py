# The Reliquary: a shrine of bog oak bound with iron, as long as whoever was put
# in it. It was buried, and dug up. A wheel of fortune is carved on its front,
# a row of candles was nailed under its lid, and it is full of earth.
import math, random
import bmesh
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
import parts as P
import technical as T
import stock as S
import archive as A
import bones as B
import altar as R
import shop as W
from parts import Prop, rnd

NEEDS = ("shop", "locker", "altar")

P.PALETTE.update({
    # Oak turns black under the ground.
    "oldwood.bog": ((0.100, 0.063, 0.039), 0.95, 1.0),
    # Where nails went through its old skin.
    "plaster.raw": ((0.330, 0.235, 0.145), 0.95, 2),
    "mud.grave": ((0.250, 0.200, 0.155), 0.95, 1.2),
    "flesh.heart": ((0.120, 0.042, 0.030), 0.9, 0.4),
    "glass.vial": ((0.020, 0.018, 0.015), 0.1, 1.0),
    "plaster.stencil": ((0.330, 0.315, 0.260), 0.95, 2),
    "plaster.gold": ((0.400, 0.270, 0.090), 0.8, 2),
    # What is left of its colours.
    "painted.field": ((0.110, 0.016, 0.012), 0.95, 0.6),
    "linen.ribbon": ((0.150, 0.016, 0.014), 0.95, 0.8),
    "linen.shroud": ((0.135, 0.112, 0.080), 0.95, 0.8),
    "leather.grave": ((0.125, 0.088, 0.060), 0.95, 0.4),
    "bark.root": ((0.300, 0.235, 0.170), 0.95, 0.6),
    "bone.nail": ((0.040, 0.029, 0.020), 0.8, 0.3),
    "wax.votive": ((0.100, 0.068, 0.036), 0.95, 0.3),
    "wax.seal": ((0.120, 0.008, 0.007), 0.7, 0.3),
})
OAK, IRON, EARTH = "oldwood.bog", "iron.cast", "mud.grave"

# Outside of the case, top of its walls, level of the earth in it.
HALF, DEEP, RIM, SOIL = 1.435, 0.675, 1.045, 0.905
# Axis of the lid. In the frame of the lid its front rail is at FRONT, its
# ridge at (RIDGE, TOP), and its two slopes start at EAVE.
HINGE = Vector((0, 0.590, 1.070))
FRONT, BACK, RIDGE, TOP, EAVE = -1.245, 0.045, -0.600, 0.357, 0.062
SLOPE = math.degrees(math.atan2(TOP - EAVE, RIDGE - FRONT))
LONG = math.hypot(TOP - EAVE, RIDGE - FRONT)
STRAPS = (-0.910, 0.910)
WHEEL, ROUND = Vector((0, -0.655, 0.585)), 0.255
NICHE = 0.583
# Candles of the hearse: height of each. They burn down from the left.
CANDLES = (0.082, 0.120, 0.058, 0.098, 0.138, 0.086, 0.064, 0.126, 0.074)
HEARSE = (-0.752, 0.916)


def aged(ob, base=0.25, gain=0.6, scale=6.0, foot=0.0):
    """Earth in the grain, and all the more toward the ground."""
    return P.sooty(ob, lambda v: base + gain * noise.noise(v * scale) + foot * max(0.0, 1 - v.z / 0.45))


def clods(p, spots, size=(0.018, 0.045)):
    """Lumps of earth that stayed where they were."""
    for x, y, z in spots:
        p.add(S.chunk(EARTH, rnd(*size), (x, y, z), 8, (1.3, 1.0, 0.65), 70))


def ribbon(slot, path, wide, across):
    """A strip with no thickness. wide, across: its width and the way it lies,
    at each point."""
    bm = bmesh.new()
    rows = [[bm.verts.new(Vector(q) + Vector(a).normalized() * (w * k / 2)) for k in (-1, 1)] for q, w, a in zip(path, wide, across)]
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    return S.raw(slot, bm, 60)


# ----------------------------------------------------------------------- carving
def mourner(p, x, seed):
    """Hooded figure under an arch, cut in the oak. Nobody is in the hood."""
    foot, tall = 0.286, 0.575
    g = clay.Grid((-0.128, -0.125, 0.0), (0.128, 0.022, tall * 1.06), 0.0040)
    turn = math.radians(20 if x < 0 else -20)
    w = (g.p - np.array((0, -0.026, 0), dtype=np.float32)) / tall
    c, s = math.cos(turn), math.sin(turn)
    w = np.stack([w[..., 0] * c + w[..., 1] * s, -w[..., 0] * s + w[..., 1] * c, w[..., 2]], axis=-1)
    m = np.stack([np.abs(w[..., 0]), w[..., 1], w[..., 2]], axis=-1)
    d = clay.limb(w, (0, 0, 0.02), (0, 0, 0.52), 0.150, 0.110)
    d = clay.smin(d, clay.limb(w, (0, -0.01, 0.52), (0, -0.02, 0.72), 0.110, 0.102), 0.04)
    d = clay.smin(d, clay.limb(m, (0, -0.02, 0.755), (0.090, -0.015, 0.735), 0.066), 0.05)
    d = clay.smin(d, clay.limb(m, (0.138, -0.02, 0.72), (0.150, -0.055, 0.565), 0.050, 0.048), 0.03)
    # Hands lost in the sleeves, the sleeves hanging.
    d = clay.smin(d, clay.limb(m, (0.150, -0.055, 0.565), (0.0, -0.150, 0.600), 0.048, 0.042), 0.016)
    d = clay.smin(d, clay.limb(m, (0.050, -0.140, 0.575), (0.064, -0.132, 0.390), 0.034, 0.012), 0.02)
    fold = np.cos(w[..., 0] * 58 + 2.4 * np.sin(w[..., 2] * 6 + seed) + seed) * np.clip((0.60 - w[..., 2]) * 2.2, 0, 1)
    d = d + 0.0120 * fold
    # The hood: a deep shell, its point falling back, and a hole.
    d = clay.smin(d, clay.blob(w, (0, -0.050, 0.880), (0.084, 0.118, 0.116), (16, 0, 0)), 0.026)
    d = clay.smin(d, clay.limb(w, (0, -0.105, 0.990), (0, 0.03, 0.950), 0.020, 0.036), 0.04)
    d = clay.smax(d, -clay.blob(w, (0, -0.160, 0.862), (0.054, 0.118, 0.078), (16, 0, 0)), 0.008)
    # Checks along the grain, blunt edges, a few bites.
    q = g.p
    d = d * tall * 0.9 + 0.0014 * np.abs(clay.noise3(q * np.array((60, 60, 5), dtype=np.float32), seed)) + 0.0014 * clay.fbm(q * 26, 3, seed + 2)
    d = d + 0.010 * np.clip(clay.noise3(q * 11, seed + 5) - 0.42, 0, 1)
    ob = clay.reduce(g.mesh(d, P.M(OAK)), 312, angle=60, spare=lambda co: (co[:, 1] < -0.045) & (co[:, 2] > 0.26))
    P.grain_uv(ob, 2)
    # Its back is inside the panel.
    P.keep_faces(ob, [k.index for k in ob.data.polygons if k.center.y < 0.010])
    f.place(ob, (x, -0.622, foot))
    p.add(aged(ob, 0.30, 0.7, 9, 0.5))
    p.box(OAK, (0.250, 0.110, 0.026), (x, -0.660, foot - 0.006), b=0.005, segments=1)
    arch = R.ogive(x, foot, 0.922, 0.296, 4)
    ob = p.add(W.flat("painted.field", [[(a, -0.6228, b) for a, b in arch]]))
    P.sooty(ob, lambda v: 0.25 + 1.3 * max(0.0, noise.noise(v * 13)) + 0.5 * max(0.0, 1 - (v.z - foot) / 0.2))
    aged(p.sweep(OAK, [(a, -0.630, b) for a, b in arch[1:-1]], [(-0.013, -0.012), (0.007, -0.012), (0.011, 0.012), (-0.013, 0.012)], up=(0, 1, 0), smooth=40), 0.3)
    # In front of the head, where the hood opens.
    return Vector((x - 0.115 * tall * s, -0.622 - 0.026 - 0.115 * tall * c, foot + 0.862 * tall))


def mask(slot, r, at=(0, 0, 0), rot=(0, 0, 0), teeth=True):
    """A death's head in low relief, three thumbs high, looking at -y."""
    rows = ((-1.28, 0.44), (-0.72, 0.60), (-0.42, 0.93), (0.12, 1.00), (0.66, 0.78), (1.02, 0))
    skin = lambda x, z: -0.82 * math.sqrt(max(0.0, np.interp(z, [q[0] for q in rows], [q[1] for q in rows]) ** 2 - x * x))
    rings = [[(r * w * math.cos(a), 0.82 * r * w * math.sin(a), r * z) for a in [math.pi + math.pi * i / 4 for i in range(5)]] for z, w in rows[:-1]]
    ob = P.loft(slot, [*rings, [(0, 0, r * rows[-1][0])] * 5], start=False, end=False, smooth=60, closed=False)
    P.outward(ob, (0, -1, 0))
    dark = [[(s * 0.38 + 0.25 * math.cos(a), -0.28 + 0.26 * math.sin(a) - 0.08 * s * math.cos(a)) for a in [math.tau * i / 5 + 0.3 for i in range(5)]] for s in (-1, 1)]
    dark.append([(-0.12, -0.74), (0.12, -0.74), (0, -0.46)])
    if teeth:
        dark += [[(x - 0.035, -1.20), (x + 0.035, -1.20), (x + 0.03, -0.93), (x - 0.03, -0.93)] for x in (-0.24, -0.08, 0.08, 0.24)]
    holes = W.flat("ceramic.black", [[(r * x, r * (skin(x, z) - 0.07), r * z) for x, z in q] for q in dark])
    P.sooty(holes, lambda v: 1.0)
    return [f.place(o, at, rot) for o in (ob, P.worn(holes, 0))]


def gloom(ob, spots):
    """The lamp finds nothing in there. spots: (centre, radius)."""
    me, layer = ob.data, ob.data.color_attributes["Col"].data
    k = [max((max(0.0, min(1.0, 1.7 - 1.7 * (v.co - c).length / r)) for c, r in spots)) for v in me.vertices]
    for loop in me.loops:
        q = k[loop.vertex_index]
        if q:
            r, g, b, a = layer[loop.index].color
            layer[loop.index].color = (r * (1 - q), g * (1 - q), b + (1 - b) * q, a)
    return ob


def legible(ob, slots, least=0.85):
    """What was written stays readable next to a beam."""
    me, layer = ob.data, ob.data.color_attributes["Col"].data
    for poly in me.polygons:
        if me.materials[poly.material_index].name.split("#")[0] in slots:
            for i in poly.loop_indices:
                r, g, b, a = layer[i].color
                layer[i].color = (max(r, least), g, b, a)
    return ob


# -------------------------------------------------------------------------- case
def carcase(p):
    """Posts, stiles and rails, the boards between them, what binds it all."""
    for s in (-1, 1):
        # What it was dragged on.
        aged(p.box(OAK, (0.150, 1.58, 0.105), (s * 0.985, -0.020, 0.052), (0, 0, s * 1.6), b=0, long=1), 0.5, 0.5, 5)
        for y in (-0.610, 0.610):
            aged(p.box(OAK, (0.130, 0.130, 0.880), (s * 1.370, y, 0.605), b=0.007, segments=1), foot=0.6)
        aged(p.box(OAK, (0.090, 1.09, 0.115), (s * 1.390, 0, 0.9875), b=0.006, segments=1, long=1))
        for k in range(3):
            aged(p.box(OAK, (0.030, 1.10, 0.234), (s * 1.402, 0, 0.330 + 0.240 * k), (0, s * rnd(0.4, 1.6), 0), b=0, long=1), foot=0.6)
        aged(p.box(OAK, (0.130, 0.075, 0.680), (s * 0.910, -0.6375, 0.592), b=0.005, segments=1), foot=0.6)
        # Rings to carry it by, and one of the ropes it was pulled out with.
        for y in (-0.10, 0.10):
            p.box(IRON, (0.012, 0.036, 0.130), (s * 1.424, y, 0.640), b=0)
        with p.move((s * 1.452, 0, 0.625), (0, s * 7, 0)):
            p.tube(IRON, [(0, 0.10 * math.cos(a), -0.085 * math.sin(a)) for a in [math.pi * i / 5 for i in range(6)]], 0.0115, 4)
        # Corner irons.
        for y in (-1, 1):
            for z in (0.345, 0.880):
                p.box(IRON, (0.153, 0.006, 0.070), (s * 1.3645, y * 0.6775, z), b=0)
                p.box(IRON, (0.006, 0.150, 0.070), (s * 1.4375, y * 0.603, z), b=0)
        T.rivets(p, [((s * x, -0.6805, z), (0, -1, 0)) for x in (1.315, 1.412) for z in (0.345, 0.880)], 0.0125, IRON, 5)
    for y, cell in ((-0.630, 0.5), (0.630, 0)):
        aged(p.box(OAK, (2.61, 0.090, 0.115), (0, y, 0.9875), b=0.006, segments=1, cell=cell))
    for k in range(3):
        aged(p.box(OAK, (2.62, 0.030, 0.234), (0, 0.640, 0.330 + 0.240 * k), (rnd(-1.4, -0.3), 0, 0), b=0), foot=0.6)
    front = [(-1.31, 0.20), (1.31, 0.20), (1.31, 0.95), (-1.31, 0.95)]
    ob = p.plate(OAK, front, 0.030, (0, -0.607, 0), b=0, holes=[R.ogive(s * NICHE, 0.335, 0.880, 0.400, 5) for s in (-1, 1)], long=0)
    aged(ob, 0.45, 0.6, 7)
    ob = W.moulding(p, HALF * 2, DEEP, -DEEP, 0, [(0, 0.100), (0.046, 0.100), (0.046, 0.232), (0.034, 0.246), (0.016, 0.252), (0.012, 0.268), (0, 0.268)], OAK)
    aged(ob, 0.40, 0.5, 5, 0.8)
    for x in STRAPS:
        p.box(IRON, (0.098, 0.008, 0.785), (x, -0.679, 0.648), b=0.002, segments=1)
        p.box(IRON, (0.098, 0.008, 0.785), (x, 0.679, 0.648), b=0)
        T.rivets(p, [((x + s * 0.030, -0.683, z), (0, -1, 0)) for s in (-1, 1) for z in (0.300, 0.440, 0.580)], 0.0125, IRON, 5)
        # The staple that the hasp falls over.
        p.tube(IRON, [(x - 0.016, -0.682, 0.852), (x - 0.016, -0.716, 0.852), (x + 0.016, -0.716, 0.852), (x + 0.016, -0.682, 0.852)], 0.0062, 4)


def loculus(p, x):
    """A hole in the front, behind a pane. The light of the inside comes
    through the joints of its back."""
    w, z0, z1, y0, y1 = 0.215, 0.315, 0.900, -0.594, -0.450
    dark = lambda v: 0.55 + 0.5 * noise.noise(v * 11)
    for s in (-1, 1):
        P.sooty(p.add(W.flat(OAK, [[(x + s * w, y0, z0), (x + s * w, y1, z0), (x + s * w, y1, z1), (x + s * w, y0, z1)]], (-s, 0, 0))), dark)
    P.sooty(p.add(W.flat(OAK, [[(x - w, y0, z0 + 0.022), (x + w, y0, z0 + 0.022), (x + w, y1, z0 + 0.022), (x - w, y1, z0 + 0.022)]], (0, 0, 1))), dark)
    # They shrank: here a hair is left between them, there a finger.
    joints, steps = [-w, -0.112, -0.012, 0.094, w], 7
    edge = lambda a, s: [(x + a + s * max(-0.001, 0.0010 + 0.0060 * noise.noise(Vector((a * 40, k * 0.9, s * 3 + x)))), y1, z0 + (z1 - z0) * k / steps) for k in range(steps + 1)]
    boards = []
    for a, b in zip(joints, joints[1:]):
        left, right = edge(a, 1), edge(b, -1)
        boards += [[left[k], right[k], right[k + 1], left[k + 1]] for k in range(steps)]
    P.sooty(p.add(W.flat(OAK, boards)), dark)
    arch = R.ogive(x, 0.335, 0.880, 0.400, 5)
    ob = p.sweep(OAK, [(a, -0.626, b) for a, b in arch], [(-0.024, -0.012), (0.004, -0.012), (0.012, 0.012), (-0.024, 0.012)], closed=True, up=(0, 1, 0), smooth=40)
    # Its back lies on the panel.
    P.keep_faces(ob, [k.index for k in ob.data.polygons if k.normal.y < 0.9])
    aged(ob)
    ob = p.sweep("brass.gilt", [(a, -0.640, b) for a, b in R.ogive(x, 0.327, 0.892, 0.416, 5)], [(-0.0050, 0.004), (0, -0.0045), (0.0050, 0.004)], closed=True, up=(0, 1, 0), smooth=40)
    P.sooty(ob, lambda v: 0.3 + 0.8 * noise.noise(v * 14))
    # It looks down a little: no eye above it ever finds the torch in there.
    pane = W.flat("glass.vial", [[(a - x, 0, b - 0.60) for a, b in arch]])
    p.add(f.place(pane, (x, -0.596, 0.60), (6, 0, 0)))


def heart(p, x):
    """The heart of the one it was made for, and the nails that were in it."""
    ob = A.heart()
    ob.data.materials[0] = P.M("flesh.heart")
    f.decimate(ob, 190)
    f.place(ob, (x + 0.004, -0.520, 0.475), (0, 0, 12), 1.75)
    P.sooty(ob, lambda v: 0.25 + 0.7 * noise.noise(v * 30))
    p.add(ob)
    for k, (dx, dz, a, b) in enumerate(((-0.030, 0.105, 28, -30), (0.045, 0.090, 34, 26), (0.012, 0.045, 12, 6))):
        with p.move((x + dx, -0.560, 0.475 + dz), (90 - a, 0, b)):
            p.turn(IRON, [(0.0050, -0.03), (0.0055, 0.053), (0.013, 0.055), (0, 0.066)], 5, smooth=30)
    # A foot of gilded brass, claws around it.
    ob = p.turn("brass.gilt", [(0.086, 0), (0.084, 0.014), (0.040, 0.034), (0.016, 0.055), (0.018, 0.090), (0.050, 0.128)], 8, (x, -0.522, 0.337), smooth=40)
    P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 16))
    for a in (20, 140, 260):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.tube("brass.gilt", [(x + 0.042 * c, -0.522 + 0.042 * s, 0.455), (x + 0.078 * c, -0.522 + 0.066 * s, 0.500), (x + 0.070 * c, -0.522 + 0.060 * s, 0.550)], 0.0050, 3)
    p.add(W.flat("paper.old", [[(x - 0.070, -0.607, 0.350), (x + 0.066, -0.607, 0.354), (x + 0.068, -0.607, 0.396), (x - 0.071, -0.607, 0.393)]]))
    p.add(W.scrawl("paper.print", ("COR",), 0.027, (x - 0.032, -0.6078, 0.386), stroke=0.12, seed=3, shaky=0.08))


def sheaf(p, x):
    """Long bones tied with a ribbon, on a cushion."""
    for k, (dx, dy, tilt) in enumerate(((-0.044, 0.012, 6), (0.002, -0.006, -2), (0.048, 0.010, -8))):
        ob = B.long_bone("tibia", 56, k)
        ob.data.materials[0] = P.M("bone.relic")
        f.place(ob, (x + dx, -0.505 + dy, 0.552 + 0.012 * k), (0, 90 + tilt, 0), 1.06)
        p.add(aged(ob, 0.30, 0.7, 16))
    p.turn("linen.ribbon", [(0.074, -0.020), (0.080, 0), (0.074, 0.020)], 9, (x, -0.503, 0.535), smooth=50)
    for s, long in ((-1, 0.165), (1, 0.130)):
        p.add(ribbon("linen.ribbon", [(x + 0.010 * s, -0.580, 0.535), (x + 0.030 * s, -0.588, 0.490), (x + 0.022 * s, -0.584, 0.445), (x + 0.048 * s, -0.588, 0.535 - long)], (0.022, 0.024, 0.024, 0.020), [(1, 0, 0.4 * s), (1, 0.3, 0.1), (1, -0.3, -0.1 * s), (1, 0, 0.5 * s)]))
    p.box("linen.ribbon", (0.270, 0.112, 0.030), (x, -0.525, 0.352), b=0.010, segments=1)
    p.add(W.flat("paper.old", [[(x - 0.075, -0.607, 0.350), (x + 0.071, -0.607, 0.353), (x + 0.074, -0.607, 0.396), (x - 0.074, -0.607, 0.394)]]))
    p.add(W.scrawl("paper.print", ("OSSA",), 0.027, (x - 0.046, -0.6078, 0.386), stroke=0.12, seed=7, shaky=0.08))


def hearse(p):
    """A rail of candles, like those that were set around a coffin."""
    y, z = HEARSE
    random.seed("hearse")
    p.box(IRON, (1.76, 0.020, 0.010), (0, y, z - 0.016), b=0.002, segments=1, long=0)
    for x in (-0.70, -0.30, 0.30, 0.70):
        p.sweep(IRON, [(x, -0.668, z - 0.075), (x, -0.700, z - 0.066), (x, y, z - 0.020)], [(-0.007, -0.010), (0.007, -0.010), (0.007, 0.010), (-0.007, 0.010)], up=(1, 0, 0), smooth=50)
    for i, h in enumerate(CANDLES):
        tallow(p, Vector(((i - 4) * 0.200, y, z)), h, 0.0150 + 0.0020 * (i * 7 % 3), i)


def tallow(p, at, h, r, seed):
    """Candle on its pan. It ran over on the side where the draught pushed the
    flame, filled the pan, and froze under it."""
    turn = random.Random(seed * 7 + 1)
    first = math.radians(turn.uniform(-125, -55))
    g = clay.Grid((-0.052, -0.058, -0.080), (0.052, 0.052, h + 0.006), 0.0020)
    q = g.p
    on = lambda a, wide, z: (math.cos(a) * wide, math.sin(a) * wide, z)
    lean = (turn.uniform(-0.003, 0.003), turn.uniform(-0.003, 0.003))
    d = clay.limb(q, (0, 0, 0), (*lean, h + r), r * 1.10, r)
    # Its rim is thin, and gave way once.
    d = clay.smax(d, q[..., 2] - h - 0.0020 * np.sin(np.arctan2(q[..., 1], q[..., 0]) * 3 + seed), 0.0025)
    d = clay.smax(d, -clay.blob(q, (*lean, h + 0.002), (r * 0.70, r * 0.70, 0.009)), 0.003)
    d = clay.smax(d, -clay.ball(q, on(first, r * 1.05, h + 0.004), r * 0.55), 0.004)
    d = clay.smin(d, clay.blob(q, on(first, 0.004, 0.003), (0.036, 0.036, 0.0085)), 0.010)
    for k in range(3):
        a = first + (k - 1) * turn.uniform(0.45, 0.65)
        low = h * (0.02, 0.35, 0.10)[(k + seed) % 3]
        d = clay.smin(d, clay.limb(q, on(a, r * 0.92, h - 0.010), on(a, r * 1.12, low), 0.0036, 0.0058), 0.005)
    # Nothing hangs in front of the finger that points at the wheel.
    for k in range((1, 2, 1, 1, 0, 1, 2, 1, 1)[seed]):
        a = first + 0.75 * k
        long = (0.056, 0.014)[k] * turn.uniform(0.7, 1.15)
        d = clay.smin(d, clay.limb(q, on(a, 0.030, 0.006), on(a, 0.0480, 0.001), 0.0070, 0.0066), 0.008)
        d = clay.smin(d, clay.limb(q, on(a, 0.0480, 0.001), on(a, 0.0470, -long), 0.0062, 0.0042), 0.005)
        d = clay.smin(d, clay.ball(q, on(a, 0.0470, -long), 0.0056), 0.003)
    ob = clay.reduce(g.mesh(d, P.M("wax.votive")), 83, angle=70, spare=lambda co: co[:, 2] < -0.004)
    P.grain_uv(ob, 2)
    P.sooty(ob, lambda v: 0.15 + 0.6 * noise.noise((v + at) * 24) + 0.9 * max(0.0, 1 - (h - v.z) / 0.014) + 0.6 * max(0.0, min(1.0, -v.z / 0.05)))
    p.add(f.place(ob, tuple(at)))
    wick = P.outward(P.turn("ceramic.black", [(0.0024, 0), (0, 0.021)], 3), lambda c: Vector((c.x, c.y, 0)))
    p.add(f.place(P.worn(P.sooty(wick, lambda v: 1), 0), tuple(at + Vector((*lean, h - 0.009))), (rnd(-18, 18), rnd(-18, 18), 0)))
    # Of the pan, only the rim is not under the wax.
    pan = P.outward(P.turn(IRON, [(0.034, -0.006), (0.0435, 0.008)], 7, smooth=30), lambda c: Vector((c.x, c.y, -0.02)))
    p.add(f.place(pan, tuple(at)))


def index(p):
    """The finger that says whose turn it is, pointing down at the wheel."""
    hand = [(-0.016, 0.100), (0.016, 0.100), (0.019, 0.066), (0.024, 0.050), (0.021, 0.026), (0.008, 0.022), (0.0055, -0.022), (0, -0.030), (-0.0055, -0.022), (-0.006, 0.020), (-0.020, 0.030), (-0.022, 0.056)]
    ob = p.plate("brass.gilt", hand, 0.014, (0, WHEEL.y - 0.052, WHEEL.z + ROUND + 0.006), b=0)
    P.sooty(ob, lambda v: 0.25 + 0.7 * noise.noise(v * 40))
    p.box(IRON, (0.050, 0.075, 0.026), (0, WHEEL.y - 0.016, WHEEL.z + ROUND + 0.097), b=0.004, segments=1)


# ------------------------------------------------------------------------- earth
def cut(poly, at, normal):
    """What is left of a convex outline on the side `normal` looks away from."""
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        da, db = (a - at).dot(normal), (b - at).dot(normal)
        if da <= 0:
            out.append(a)
        if da * db < 0:
            out.append(a.lerp(b, da / (da - db)))
    return out


# Where the arms come out of the ground: (x, y).
HOLES = ((-0.360, 0.090), (0.500, 0.090), (-0.800, 0.160), (0.900, 0.020))


def crust(p):
    """The earth in the case: it dried, it cracked, it was broken from below."""
    random.seed("crust")
    w, d = 1.345, 0.585
    box = [Vector(q) for q in ((-w, -d), (w, -d), (w, d), (-w, d))]
    sites = []
    while len(sites) < 28:
        q = Vector((rnd(-w, w), rnd(-d, d)))
        if all((q - Vector(h)).length > 0.115 for h in HOLES) and all((q - s).length > 0.182 for s in sites):
            sites.append(q)
        elif rnd(0, 1) < 0.002:
            break
    bm = bmesh.new()
    for i, s in enumerate(sites):
        poly = box
        for o in (*sites, *(Vector(h) for h in HOLES)):
            if o is not s and (o - s).length > 1e-6:
                poly = cut(poly, (s + o) / 2, (o - s).normalized())
        c = sum(poly, Vector((0, 0))) / len(poly)
        near = min((Vector(h) - c).length for h in HOLES)
        lift = max(0.0, 1 - near / 0.24)
        away = (c - min((Vector(h) for h in HOLES), key=lambda h: (h - c).length)).normalized()
        height = lambda q: SOIL + 0.030 * noise.noise(Vector((q.x * 2.2, q.y * 2.2, 4))) + 0.040 * (abs(q.y) / d) ** 3 + lift * (0.045 - 0.42 * (q - c).dot(away)) + 0.010 * math.sin(i * 7.3) + rnd(-0.004, 0.004)
        # Joints of a finger's width where it burst, of a hair elsewhere.
        gap = 0.0028 + 0.0025 * lift + 0.003 * abs(math.sin(i * 3.1))
        rim = [c + (q - c) * (1 - gap / max(0.04, (q - c).length)) for q in poly]
        top = [bm.verts.new((q.x, q.y, height(q) - 0.008)) for q in rim]
        mid = bm.verts.new((c.x, c.y, height(c) + 0.012))
        low = [bm.verts.new((c.x + (q.x - c.x) * 0.94, c.y + (q.y - c.y) * 0.94, SOIL - 0.060)) for q in rim]
        for k in range(len(rim)):
            j = (k + 1) % len(rim)
            bm.faces.new((top[k], top[j], mid))
            bm.faces.new((low[k], low[j], top[j], top[k]))
    ob = p.add(S.raw(EARTH, bm, 40))
    P.sooty(ob, lambda v: 0.2 + 0.6 * noise.noise(v * 9))
    # Loose earth where the hands went through, a little lower.
    for x, y in HOLES:
        r = [rnd(0.140, 0.185) for _ in range(9)]
        spot = [(x + r[k] * math.cos(math.tau * k / 9), y + r[k] * math.sin(math.tau * k / 9), SOIL - 0.034 + rnd(-0.008, 0.010)) for k in range(9)]
        P.sooty(p.add(W.flat(EARTH, [[(x, y, SOIL - 0.012), a, b] for a, b in zip(spot, spot[1:] + spot[:1])], (0, 0, 1))), lambda v: 0.35 + 0.6 * noise.noise(v * 14))
    clods(p, [(h[0] + 0.105 * math.cos(a), h[1] + 0.105 * math.sin(a), SOIL + 0.030) for h in HOLES for a in (2.3, 5.2)], (0.022, 0.038))
    # He was not alone in there.
    ob = B.a_skull(2, 170, False)
    for i in range(len(ob.data.materials)):
        ob.data.materials[i] = P.M("bone.relic")
    f.place(ob, (0, 0, 0), (-52, 14, 0), 1.05)
    f.place(ob, (-1.085, -0.180, SOIL + 0.045), (0, 0, 24))
    p.add(aged(ob, 0.35, 0.8, 25))
    for k in range(2):
        ob = B.rib_bone(1.15)
        ob.data.materials[0] = P.M("bone.relic")
        f.place(ob, (0, 0, 0), (74, 0, 0))
        f.place(ob, (1.030 + 0.080 * k, -0.330 + 0.020 * k, SOIL - 0.015 + 0.010 * (k % 2)), (0, 0, 78 + 6 * k))
        p.add(aged(ob, 0.35, 0.8, 25))


def spoil(p):
    """What came out of the hole with it."""
    random.seed("spoil")
    for i, (x, y, rx, ry, h) in enumerate(((-1.22, -0.80, 0.44, 0.27, 0.15), (-0.30, -0.80, 0.52, 0.21, 0.09), (0.72, -0.82, 0.38, 0.25, 0.12), (1.56, -0.50, 0.30, 0.44, 0.17),
                                          (1.54, 0.42, 0.24, 0.34, 0.10), (-1.55, 0.10, 0.25, 0.46, 0.13), (-0.60, 0.78, 0.62, 0.22, 0.11), (0.95, 0.80, 0.46, 0.25, 0.14))):
        ob = S.mound(EARTH, rx, ry, h, i, 3, 9, 0.45, 1.2, (x, y, 0))
        # No earth where nobody can see it.
        P.keep_faces(ob, [k.index for k in ob.data.polygons if abs(k.center.x) > 1.40 or abs(k.center.y) > 0.62])
        p.add(P.sooty(ob, lambda v: 0.25 + 0.7 * noise.noise(v * 5)))
    clods(p, [(rnd(-1.5, 1.5), -rnd(0.80, 0.98), rnd(0.01, 0.05)) for _ in range(3)] + [(-1.62, 0.18, 0.03)], (0.030, 0.065))
    # In the corners, where no rain ever washed it out.
    clods(p, [(-0.79, -0.660, 0.290), (-0.30, -0.650, 0.292), (0.36, -0.655, 0.288), (1.26, -0.668, 0.300), (-0.02, -0.668, 1.046), (1.18, -0.660, 1.046)], (0.026, 0.044))


def links(p, path, long, wire):
    """Hand-forged chain, every link a quarter turn from the one before."""
    pts = [Vector(q) for q in path]
    run, spots, due = 0.0, [pts[0]], long * 0.76
    for a, b in zip(pts, pts[1:]):
        span = (b - a).length
        while run + span >= due:
            spots.append(a.lerp(b, (due - run) / span))
            due += long * 0.76
        run += span
    for i, (a, b) in enumerate(zip(spots, spots[1:])):
        c, d = (a + b) / 2, (b - a).normalized()
        side = d.cross(Vector((0, 1, 0))).normalized()
        if i % 2:
            side = d.cross(side)
        u, v = d * long / 2, side * long * 0.29
        p.add(P.worn(P.sweep(IRON, [c + u, c + u * 0.45 + v, c - u * 0.45 + v, c - u, c - u * 0.45 - v, c + u * 0.45 - v], P.disc(wire, 3), closed=True, smooth=100), 0.25))


def tools(p):
    """The spade, left where the digging stopped, and a chain that gave way."""
    with p.move((1.600, -0.330, 0.050), (0, -9, 24)):
        ob = p.turn(OAK, [(0.019, 0.22), (0.016, 0.60), (0.019, 1.03)], 5, smooth=80)
        aged(ob, 0.2)
        p.rod(OAK, 0.016, 0.130, (0, 0.065, 1.030), (90, 0, 0), 5, b=0)
        blade = [(-0.085, 0.245), (-0.090, 0.05), (-0.055, -0.055), (0, -0.085), (0.055, -0.055), (0.090, 0.05), (0.085, 0.245), (0.024, 0.262), (0.020, 0.360), (-0.020, 0.360), (-0.024, 0.262)]
        aged(p.plate(IRON, blade, 0.006, b=0), 0.4, 0.6, 9)
    x = STRAPS[0]
    p.tube(IRON, [(x - 0.03, -0.684, 0.500), (x - 0.03, -0.722, 0.492), (x + 0.03, -0.722, 0.492), (x + 0.03, -0.684, 0.500)], 0.0075, 5)
    path = P.spline([(-1.372, -0.700, 0.745), (-1.23, -0.752, 0.560), (-1.03, -0.752, 0.468), (x - 0.01, -0.735, 0.492), (x + 0.045, -0.752, 0.330), (x + 0.060, -0.782, 0.165), (x + 0.115, -0.850, 0.088), (x + 0.235, -0.880, 0.058)], 4)
    links(p, path, 0.158, 0.0125)


def body():
    p = Prop("reliquaire")
    random.seed("reliquaire")
    carcase(p)
    hoods = [mourner(p, s * 1.135, 3.0 + s) for s in (-1, 1)]
    for s in (-1, 1):
        ob = p.turn(OAK, [(0.031, 0.268), (0.029, 0.302), (0.018, 0.322), (0.018, 0.880), (0.034, 0.914)], 7, (s * 0.330, -0.630, 0), smooth=45)
        aged(ob, 0.3, 0.6, 12)
        loculus(p, s * NICHE)
    heart(p, -NICHE)
    sheaf(p, NICHE)
    index(p)
    hearse(p)
    crust(p)
    spoil(p)
    tools(p)
    return gloom(W.finished(p, 0.42, wear=0.25), [(q, 0.046) for q in hoods])


# --------------------------------------------------------------------------- lid
def board(p, x0, x1, v0, v1, seed, thick=0.026, b=0.004, torn=None, stations=5):
    """Roof board, split along the grain: x along the ridge, v up the slope.
    torn: (end, reach), +1 for its right end."""
    wave = lambda x, k: 0.0065 * noise.noise(Vector((x * 1.7, seed * 3.1, k * 5.3)))
    xs = [x0 + (x1 - x0) * i / (stations - 1) for i in range(stations)]
    low = [(x, v0 + wave(x, 0)) for x in xs]
    high = [(x, v1 + wave(x, 1)) for x in reversed(xs)]
    if torn:
        end, reach = torn
        # Oak breaks along its fibres: a few long splinters, square steps.
        if end > 0:
            split = [(0.0, 0.42), (0.13, 0.38), (0.16, 0.95), (0.25, 0.30), (0.47, 0.22), (0.52, 0.60), (0.60, 0.10), (0.86, 0.02), (0.92, 0.50), (1.0, 0.44)]
            low, high = low[:-1], high[1:]
            low += [(x1 - reach * (1 - r), v0 + (v1 - v0) * t) for t, r in split]
        else:
            split = [(0.0, 0.16), (0.24, 0.20), (0.30, 0.72), (0.38, 0.28), (0.63, 0.34), (0.72, 1.0), (0.78, 0.55), (1.0, 0.62)]
            low, high = low[1:], high[:-1]
            high += [(x0 + reach * (1 - r), v0 + (v1 - v0) * t) for t, r in reversed(split)]
    return aged(p.plate(OAK, low + high, thick, b=b, long=0), 0.64, 0.9, 5)


HOLE = (0.200, 0.480)
RAFTERS = (-1.16, -0.62, 0.07, 0.60, 1.16)


def lid():
    """House of the shrine: two slopes, a crest of gilded brass. Origin on its
    hinges."""
    p = Prop("reliquaire-couvercle")
    random.seed("couvercle")
    middle = (FRONT + BACK) / 2
    for y, cell in ((FRONT + 0.030, 0.7), (BACK - 0.030, 0)):
        aged(p.box(OAK, (2.80, 0.060, 0.085), (0, y, 0.0245), b=0.005, segments=1, cell=cell))
    for s in (-1, 1):
        aged(p.box(OAK, (0.060, 1.17, 0.085), (s * 1.370, middle, 0.0245), b=0.005, segments=1, long=1))
    third = LONG / 3
    with p.move((0, FRONT, EAVE), (SLOPE - 90, 0, 0)):
        board(p, -1.400, 1.400, 0.004, third - 0.007, 1)
        # Somebody went through this one with a pick.
        board(p, -1.400, HOLE[0] + 0.05, third + 0.006, 2 * third - 0.005, 2, torn=(1, 0.170))
        board(p, HOLE[1] - 0.05, 1.400, third + 0.004, 2 * third - 0.006, 3, torn=(-1, 0.150), stations=4)
        board(p, -1.400, 1.400, 2 * third + 0.007, LONG - 0.006, 4)
        # The hand that wrote its number did not care what it was.
        p.add(W.scrawl("plaster.stencil", ("PROJET IX",), 0.110, (-0.800, -0.0142, 0.214), stroke=0.15, seed=2, shaky=0.02))
    with p.move((0, BACK, EAVE), (90 - SLOPE, 0, 0)):
        for k in range(3):
            board(p, -1.400, 1.400, k * third + 0.005, (k + 1) * third - 0.005, 6 + k, b=0, stations=3)
    for s in (-1, 1):
        ends = [(FRONT + 0.030, EAVE), (BACK - 0.030, EAVE), (RIDGE, TOP - 0.014)]
        lobes = [(RIDGE + 0.034 * math.sin(a) * (1.45 + 0.75 * math.cos(3 * a)), 0.180 + 0.034 * math.cos(a) * (1.45 + 0.75 * math.cos(3 * a))) for a in [math.tau * i / 15 for i in range(15)]]
        flip = lambda pts: [(q * s, z) for q, z in (pts if s > 0 else reversed(pts))]
        aged(p.plate(OAK, flip(ends), 0.028, (s * 1.382, 0, 0), (0, 0, 90 * s), b=0, holes=[flip(lobes)]))
    # Rafters: the ribs of the thing, when it is open.
    for x in RAFTERS:
        for turn, y in ((SLOPE - 90, FRONT), (90 - SLOPE, BACK)):
            with p.move((x + rnd(-0.01, 0.01), y, EAVE), (turn, 0, 0)):
                aged(p.box(OAK, (0.062, 0.034, LONG - 0.05), (0, 0.030 if turn < 0 else -0.030, LONG / 2), b=0))
    irons(p)
    crest(p)
    nails(p)
    # The verse of its front rail: here lies one who does not sleep.
    p.add(W.scrawl("plaster.gold", ("HIC IACET QUI NON DORMIT",), 0.054, (-0.560, FRONT - 0.0008, 0.052), stroke=0.16, seed=6, shaky=0.02))
    overgrown(p)
    return legible(W.finished(p, 0.30, False, 0.25), ("plaster.raw", "plaster.stencil", "plaster.gold"))


def irons(p):
    """Straps over the roof, all the way to the hinges."""
    out = 0.019
    c, s = math.cos(math.radians(SLOPE)), math.sin(math.radians(SLOPE))
    for x, w in ((-1.352, 0.070), (STRAPS[0], 0.098), (STRAPS[1], 0.098), (1.352, 0.070)):
        path = [(x, FRONT - 0.005, -0.014), (x, FRONT - 0.005, EAVE + 0.006), (x, RIDGE, TOP + out / c), (x, BACK + 0.005, EAVE + 0.006), (x, BACK + 0.005, -0.014)]
        p.strap(IRON, path, w, 0.008)
        up = Vector((0, -s, c))
        spots = [Vector((x + q * w * 0.28, FRONT, EAVE)) + Vector((0, c, s)) * t + up * (out + 0.003) for q in (-1, 1) for t in (0.10, 0.42)]
        T.rivets(p, [(tuple(q), tuple(up)) for q in spots], 0.0125, IRON, 5)
    for x in STRAPS:
        p.rod(IRON, 0.0165, 0.150, (x - 0.075, BACK + 0.012, -0.012), (0, 90, 0), 7, b=0)


def crest(p):
    """Openwork along the ridge. The best pieces were taken."""
    p.box("brass.gilt", (2.70, 0.030, 0.018), (0, RIDGE, TOP + 0.014), b=0.003, segments=1, long=0)
    leaf = [(-0.014, 0), (0.014, 0), (0.011, 0.034), (0.050, 0.044), (0.038, 0.074), (0.014, 0.066), (0, 0.120), (-0.014, 0.066), (-0.038, 0.074), (-0.050, 0.044), (-0.011, 0.034)]
    for i in range(12):
        if i in (3, 7, 8):
            continue
        lean = {2: 38, 9: -24}.get(i, rnd(-4, 4))
        ob = p.plate("brass.gilt", leaf, 0.010, (-1.265 + 0.230 * i, RIDGE, TOP + 0.020), (rnd(-9, 9), lean, 0), b=0)
        P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 14))
    for s in (-1, 1):
        ob = p.turn("brass.gilt", [(0.024, 0), (0.020, 0.022), (0.046, 0.060), (0.018, 0.100), (0, 0.150)], 7, (s * 1.375, RIDGE, TOP + 0.008), smooth=50)
        P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 14))


def nails(p):
    """Inside of the lid: what ten fingers did to it, and then what they wrote.
    Its front edge is the top of the page once it stands open."""
    random.seed("nails")
    with p.move((0, FRONT, EAVE), (90 + SLOPE, 0, 0)):
        # Here z climbs back to the front edge, -y looks into the case.
        face = -0.0146
        p.add(W.scrawl("plaster.raw", ("JE RESPIRE",), 0.076, (-0.555, face, -0.072), stroke=0.13, seed=5, shaky=0.05))
        p.add(W.scrawl("plaster.raw", ("ENCORE",), 0.098, (-0.530, face, -0.262), stroke=0.12, seed=9, shaky=0.08))
        gouges, ends = [], []
        for x, z, turn, long in ((-0.86, -0.12, 14, 0.27), (-0.70, -0.33, -10, 0.23), (-1.03, -0.36, 22, 0.20), (0.50, -0.14, -16, 0.26), (0.72, -0.30, 8, 0.25), (0.98, -0.15, -20, 0.22), (0.40, -0.42, 26, 0.17), (-0.33, -0.44, -24, 0.18)):
            for k in range(4):
                a, bow = math.radians(turn + rnd(-3, 3)), rnd(-0.02, 0.02)
                n, l = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
                top = Vector((x, face, z)) + n * (k * 0.021 + rnd(-0.003, 0.003)) - l * rnd(0, 0.04)
                mid, low = top - l * long * 0.45 + n * bow, top - l * long * rnd(0.8, 1.1)
                w = rnd(0.0022, 0.0042)
                gouges += [[tuple(top - n * w * 0.6), tuple(mid - n * w), tuple(mid + n * w), tuple(top + n * w * 0.6)], [tuple(mid - n * w), tuple(low), tuple(mid + n * w)]]
        ob = p.add(P.worn(W.flat("plaster.raw", gouges), 0))
        # The wood kept what the nails left.
        P.bloody(ob, lambda v: 0.55 * max(0.0, noise.noise(v * 9 + Vector((4, 0, 0))) + 0.35))


def overgrown(p):
    """Earth that dried on the slope, and the roots that held the whole thing."""
    random.seed("roots")
    c, s = math.cos(math.radians(SLOPE)), math.sin(math.radians(SLOPE))
    on = lambda x, v, h=0.0: Vector((x, FRONT + v * c - h * s, EAVE + v * s + h * c))
    for x, v, rx, ry, h in ((-0.30, 0.040, 0.30, 0.048, 0.028), (0.66, 0.050, 0.26, 0.060, 0.030), (1.14, 0.260, 0.13, 0.110, 0.030), (-1.16, 0.420, 0.12, 0.120, 0.026)):
        ob = S.mound(EARTH, rx, ry, h, x * 7, 3, 8, 0.4, 1.0)
        f.place(ob, tuple(on(x, v, 0.012)), (SLOPE, 0, 0))
        p.add(P.sooty(ob, lambda q: 0.2 + 0.6 * noise.noise(q * 9)))
    for x, reach, seed in ((0.560, 0.62, 1), (0.615, 0.50, 2), (0.490, 0.40, 3), (-0.98, 0.42, 5)):
        pts, side = [Vector((x, RIDGE + 0.12, TOP - 0.03)), Vector((x, RIDGE, TOP + 0.030))], x
        for k in range(1, 6):
            side += 0.070 * noise.noise(Vector((k * 1.3, seed * 4.1, 2)))
            pts.append(on(side, LONG - reach * k / 5, 0.020 + 0.006 * math.sin(k * 2 + seed)))
        ob = p.tube("bark.root", pts, 0.0110 - 0.0008 * seed, 3, scales=[1, 1, 0.92, 0.80, 0.64, 0.44, 0.2])
        P.sooty(ob, lambda v: 0.3 + 0.6 * noise.noise(v * 12))


# ------------------------------------------------------------------------- parts
def wheel():
    """Fortune: eight ways to end, one of them with a crown. Origin at its
    middle, the crown at the top."""
    p = Prop("reliquaire-roue")
    random.seed("roue")
    with p.move((0, 0, 0), (90, 0, 0)):
        aged(p.turn(OAK, [(0.176, -0.022), (0.176, 0.014), (0.184, 0.024), (0.244, 0.024), (ROUND, 0.012), (ROUND, -0.022)], 22, smooth=35), 0.25, 0.6, 12)
        for r in (0.187, 0.240):
            ob = p.turn("brass.gilt", [(r - 0.005, 0.023), (r, 0.029), (r + 0.005, 0.023)], 22, smooth=60)
            P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 14))
        ob = p.turn("brass.gilt", [(0.062, -0.010), (0.062, 0.016), (0.046, 0.030), (0.022, 0.032), (0, 0.046)], 10, smooth=40)
        P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 14))
    for i in range(8):
        with p.move((0, 0, 0), (0, 45 * i, 0)):
            spoke = P.outward(P.turn(OAK, [(0.010, 0.055), (0.0170, 0.082), (0.0085, 0.106), (0.0150, 0.180)], 5, smooth=70), lambda c: Vector((c.x, c.y, 0)))
            aged(p.add(spoke), 0.25, 0.6, 14)
            king = i == 0
            for ob in mask("brass.gilt" if king else "bone.relic", 0.027 if king else 0.0235, (0, -0.020, 0.216), (rnd(-4, 4), rnd(-9, 9) * (not king), 0), king):
                p.add(ob)
            if king:
                crown = [(-0.026, 0), (0.026, 0), (0.032, 0.030), (0.015, 0.015), (0, 0.035), (-0.015, 0.015), (-0.032, 0.030)]
                p.plate("brass.gilt", crown, 0.022, (0, -0.034, 0.236), b=0)
    return W.finished(p, 0.10, False)


def hasp():
    """Falls from the lid over the staple of the case. Origin on its pin."""
    p = Prop("reliquaire-moraillon")
    random.seed("moraillon")
    p.rod(IRON, 0.013, 0.116, (-0.058, 0, 0), (0, 90, 0), 7, b=0)
    plate = [(-0.044, 0), (0.044, 0), (0.044, -0.150), (0.034, -0.172), (0.034, -0.260), (0.018, -0.296), (-0.018, -0.296), (-0.034, -0.260), (-0.034, -0.172), (-0.044, -0.150)]
    slot = [(-0.011, -0.250), (0.011, -0.250), (0.011, -0.186), (-0.011, -0.186)]
    aged(p.plate(IRON, plate, 0.009, (0, -0.010, 0), b=0, holes=[slot]), 0.3, 0.6, 12)
    return W.finished(p, 0.05, False)


def seal():
    """Whoever closed it last put this on the hasp: a strip of parchment under
    a cake of wax, and a death's head in it. Frame of the hasp."""
    p = Prop("reliquaire-sceau")
    random.seed("sceau")
    ob = p.add(ribbon("paper.old", [(0.004, -0.0165, -0.050), (0.000, -0.018, -0.140), (-0.004, -0.022, -0.225), (-0.010, -0.018, -0.310), (-0.006, -0.028, -0.365), (-0.012, -0.036, -0.392)], (0.040, 0.044, 0.042, 0.044, 0.040, 0.018), [(1, 0, 0), (1, 0.05, 0), (1, -0.1, 0.05), (1, 0.05, -0.05), (1, 0.2, 0.1), (1, 0.2, 0.5)]))
    P.sooty(ob, lambda v: 0.55 + 0.9 * noise.noise(v * 26) + 0.6 * max(0.0, (-0.30 - v.z) / 0.09))
    n = 11
    rim = [0.041 + 0.006 * noise.noise(Vector((math.cos(math.tau * i / n) * 2, math.sin(math.tau * i / n) * 2, 7))) for i in range(n)]
    at = lambda i, k, y: (rim[i % n] * k * math.cos(math.tau * i / n), y, -0.112 + rim[i % n] * k * math.sin(math.tau * i / n))
    ob = p.loft("wax.seal", [[at(i, k, y) for i in range(n)] for k, y in ((1.0, -0.014), (1.0, -0.024), (0.80, -0.031), (0.70, -0.026), (0.30, -0.027))], start=False, smooth=60)
    P.sooty(ob, lambda v: 0.15 + 0.6 * noise.noise(v * 30))
    p.add(mask("wax.seal", 0.0165, (0, -0.0225, -0.108))[0])
    return W.finished(p, 0.05, False)


# Fingers of a hand, index first: root along and across the palm, bones.
FINGERS = ((0.094, 0.031, (0.052, 0.032, 0.026)), (0.099, 0.010, (0.058, 0.037, 0.027)),
           (0.094, -0.012, (0.053, 0.035, 0.027)), (0.084, -0.031, (0.042, 0.026, 0.024)))


def finger(q, root, aim, palm, long, bends, thick=1.0):
    """Skin on three bones, all knuckles. Field, tip and frame of the nail."""
    pts, turn, way = [root], 0.0, aim
    for l, bend in zip(long, bends):
        turn += math.radians(bend)
        way = aim * math.cos(turn) + palm * math.sin(turn)
        pts.append(pts[-1] + way * l)
    d = None
    for (a, b), (ra, mid, rb) in zip(zip(pts, pts[1:]), ((0.0104, 0.0068, 0.0092), (0.0092, 0.0058, 0.0076), (0.0076, 0.0062, 0.0050))):
        m = a.lerp(b, 0.45)
        bone = clay.smin(clay.limb(q, a, m, ra * thick, mid * thick), clay.limb(q, m, b, mid * thick, rb * thick), 0.003)
        d = bone if d is None else clay.smin(d, bone, 0.003)
    back = palm * math.cos(turn) - aim * math.sin(turn)
    return d, pts[-1], way, -back


def claw(q, wrist, aim, palm, side, bends, leans, thumb):
    """Withered hand. aim: where the fingers point when they are straight, palm:
    normal of the palm, side: 1 for a right hand. bends: three angles for each
    finger, leans: how they spread, thumb: its two ends from the wrist, along
    (aim, thumb side, palm)."""
    out = aim.cross(palm) * side
    at = lambda a, b, c: wrist + aim * a + out * b + palm * c
    d, fingers, nails = clay.blob(q, at(0.050, 0, 0), (0.020, 0.020, 0.012)), None, []
    for (along, across, long), bend, lean in zip(FINGERS, bends, leans):
        # The knuckles make an arch, the tendons stand out on the back.
        root = at(along, across, -0.004 * abs(across) / 0.03)
        d = clay.smin(d, clay.limb(q, at(0.006, across * 0.55, 0), root, 0.0110, 0.0100), 0.011)
        d = clay.smin(d, clay.limb(q, at(0.010, across * 0.4, -0.0095), root - palm * 0.0075, 0.0030, 0.0034), 0.004)
        a = math.radians(lean)
        one, tip, way, back = finger(q, root, aim * math.cos(a) + out * math.sin(a), palm, long, bend)
        fingers = one if fingers is None else np.minimum(fingers, one)
        nails.append((tip, way, back))
    a, b, c = at(0.014, 0.022, 0.004), at(*thumb[0]), at(*thumb[1])
    d = clay.smin(d, clay.limb(q, a, b, 0.0135, 0.0105), 0.016)
    m = b.lerp(c, 0.52)
    one = clay.smin(clay.limb(q, b, m, 0.0100, 0.0088), clay.limb(q, m, c, 0.0092, 0.0062), 0.003)
    way = (c - m).normalized()
    side_on = way.cross(palm).cross(way).normalized()
    nails.append((c, way, -side_on))
    return clay.smin(clay.smin(d, fingers, 0.007), one, 0.008), nails


def nail(tip, way, back, wide=0.0050, long=0.018):
    """Long, split and black: it dug."""
    across = way.cross(back).normalized()
    at = lambda a, b, c: tuple(tip + way * a + across * b + back * c)
    r = rnd(-0.002, 0.002)
    return [[at(-0.007, -wide, 0.0040), at(-0.007, 0, 0.0064), at(0.004, 0, 0.0062), at(0.004, -wide * 0.95, 0.0036), ],
            [at(-0.007, 0, 0.0064), at(-0.007, wide, 0.0040), at(0.004, wide * 0.95, 0.0036), at(0.004, 0, 0.0062)],
            [at(0.004, -wide * 0.95, 0.0036), at(0.004, 0, 0.0062), at(long - 0.004, r, 0.0036), at(0.010, -wide * 0.5, 0.0030)],
            [at(0.004, 0, 0.0062), at(0.004, wide * 0.95, 0.0036), at(long - 0.004, r, 0.0036)]]


def dried(d, q, seed):
    """Creases of a skin with nothing under it."""
    w = q * np.array((1, 1, 0.35), dtype=np.float32)
    return d + 0.0010 * clay.fbm(w * 55, 3, seed) + 0.0010 * np.abs(clay.noise3(w * 120, seed + 3))


def shank(p, wrist, elbow, shoulder, out, back, seed, soil, n=10, stations=(-0.05, 0.14, 0.52, 0.80, 0.94, 1.04, 1.14, 1.45, 2.0)):
    """Forearm and arm: two bones, the skin stretched between them, one more
    bone. out: thumb side, back: the side of the elbow's point. The volume is
    felt all around at a few stations, so that every hollow gets a vertex.
    Returns over(k, turn): where something wound around it would lie."""
    along = lambda k: wrist.lerp(elbow, k)
    mid = elbow.lerp(shoulder, 0.5)
    capsules = []
    for s, r in ((1, 0.0140), (-1, 0.0125)):
        rail = [(along(k) + out * (w * s) + back * h, t) for k, w, h, t in ((-0.10, 0.0110, 0, r), (0.02, 0.0135, 0.001, r), (0.16, 0.0185, 0, 0.0100), (0.52, 0.0215, 0.002, 0.0092), (0.80, 0.0190, 0.002, 0.0125), (1.0, 0.0150, 0, 0.0175))]
        capsules += [(a, b, ra, rb, 0.003) for (a, ra), (b, rb) in zip(rail, rail[1:])]
    capsules += [(along(-0.1) + out * w, along(0.98) + out * w, 0.0032, 0.0032, 0.003) for w in (-0.007, 0, 0.007)]
    capsules += [(along(0.62) - back * 0.007, along(0.97) - back * 0.010, 0.0050, 0.0190, 0.010),
                 (elbow + back * 0.015, elbow + back * 0.004 + (wrist - elbow).normalized() * 0.032, 0.0150, 0.0120, 0.010),
                 (elbow, mid, 0.0190, 0.0130, 0.012), (mid, shoulder, 0.0130, 0.0230, 0.012), (elbow.lerp(shoulder, 0.22) - back * 0.020, shoulder - back * 0.012, 0.0065, 0.0190, 0.014)]

    def felt(q):
        d = None
        for a, b, ra, rb, k in capsules:
            one = clay.limb(q, a, b, ra, rb)
            d = one if d is None else clay.smin(d, one, k)
        return d
    reach = np.linspace(0.075, 0.0, 61, dtype=np.float32)
    rings, hollow, sizes, frames = [], [], [], []
    lower, upper = (elbow - wrist).normalized(), (shoulder - elbow).normalized()
    for k in stations:
        c = along(k) if k <= 1 else elbow.lerp(shoulder, k - 1)
        way = lower.lerp(upper, max(0.0, min(1.0, (k - 0.92) / 0.20))).normalized()
        side = (out - way * out.dot(way)).normalized()
        rear = way.cross(side)
        rear = rear if rear.dot(back) > 0 else -rear
        rays = [rear * math.cos(math.tau * i / n) + side * math.sin(math.tau * i / n) for i in range(n)]
        q = np.array([[c + v * float(r) for r in reach] for v in rays], dtype=np.float32)
        first = (felt(q) < 0).argmax(1)
        r = [float(reach[i]) * (1 + 0.07 * noise.noise(Vector((j * 1.7, k * 9, seed)))) for j, i in enumerate(first)]
        rings.append([tuple(c + v * x) for v, x in zip(rays, r)])
        sizes.append(r)
        frames.append((c, rear, side))
        hollow.append([max(0.0, (r[j - 2] + r[(j + 2) % n]) / 2 - x) / 0.012 for j, x in enumerate(r)])
    ob = P.loft("leather.grave", rings, start=False, end=False, smooth=110)
    pit = {tuple(round(c, 4) for c in q): h for ring, row in zip(rings, hollow) for q, h in zip(ring, row)}
    P.grain_uv(ob, 2)
    p.add(P.sooty(ob, lambda v: 0.38 + 0.8 * noise.noise(v * 15 + Vector((seed, 0, 0))) + 1.1 * min(1.0, pit.get(tuple(round(c, 4) for c in v), 0)) + 0.5 * max(0.0, min(1.0, (soil - v.z) / 0.2))))

    def over(k, turn):
        i = max(0, min(len(stations) - 2, sum(s <= k for s in stations) - 1))
        t = (k - stations[i]) / (stations[i + 1] - stations[i])
        # Cloth bridges the hollows.
        wide = [max((row[int(turn / math.tau * n + e) % n] for e in (-1.6, -0.8, 0, 0.8, 1.6))) for row in sizes[i:i + 2]]
        c, rear, side = (u.lerp(v, t) for u, v in zip(frames[i], frames[i + 1]))
        away = rear.normalized() * math.cos(turn) + side.normalized() * math.sin(turn)
        return c + away * (wide[0] + (wide[1] - wide[0]) * t), away
    return over


def skinned(p, g, d, nails, triangles, seed):
    ob = clay.reduce(g.mesh(dried(d, g.p, seed), P.M("leather.grave")), triangles, angle=75)
    P.grain_uv(ob, 2)
    p.add(P.sooty(ob, lambda v: 0.45 + 0.8 * noise.noise(v * 22 + Vector((seed, 0, 0)))))
    ob = p.add(W.flat("bone.nail", [q for n in nails for q in nail(*n)]))
    P.sooty(P.worn(ob, 0), lambda v: 0.8)


def shroud(p, over, wraps):
    """What it was wrapped in, still wound around the bones."""
    n = 8
    for start, turns, wide, tail, first in wraps:
        path, wide_, across = [], [], []
        for i in range(int(turns * n) + 1):
            a = math.tau * i / n + first
            at, away = over(start + 0.045 * i / n + 0.012 * math.sin(i * 2.6), a)
            path.append(at + away * (0.0022 + 0.0014 * i / n))
            wide_.append(wide * (1 + 0.22 * math.sin(i * 1.7)))
            across.append(Vector((0, 0, 1)) + away * 0.12 * math.sin(i * 2.9))
        end = path[-1]
        way = (path[-1] - path[-2]).normalized()
        # The loose end hangs, and frays.
        for k, (drop, w) in enumerate(((0.14, 0.95), (0.42, 0.85), (0.74, 0.65), (1.0, 0.15))):
            path.append(end + away * (0.006 + 0.003 * k) + way * (0.012 + 0.004 * k) + Vector((0.005 * math.sin(k * 2.0 + start * 20), 0, -tail * drop)))
            wide_.append(wide * w)
            across.append(way + Vector((0, 0, 0.6 - 0.2 * k)))
        P.sooty(p.add(ribbon("linen.shroud", path, wide_, across)), lambda v: 0.40 + 0.9 * noise.noise(v * 18))


def giver(name, side, seed, bends, leans, thumb):
    """Whole arm of the one who lies there, upright, its hand laid flat to carry
    something. Origin on the palm; the fingers point at whoever is in front."""
    p = Prop(name)
    random.seed(name)
    g = clay.Grid((-0.105, -0.115, -0.058), (0.105, 0.125, 0.100), 0.0026)
    wrist, elbow, shoulder = Vector((0, 0.084, -0.0125)), Vector((0.030 * side, 0.034, -0.330)), Vector((-0.020 * side, 0.105, -0.735))
    d, nails = claw(g.p, wrist, Vector((0, -1, 0)), Vector((0, 0, 1)), side, bends, leans, thumb)
    # The heel of the hand, folded over the bones of the forearm.
    out, low = Vector((-side, 0, 0)), wrist + Vector((0, 0.008, -0.022))
    d = clay.smin(d, clay.limb(g.p, wrist + out * 0.012, low + out * 0.011 - Vector((0, 0, 0.016)), 0.0125, 0.0135), 0.012)
    d = clay.smin(d, clay.limb(g.p, wrist - out * 0.012, low - out * 0.011 - Vector((0, 0, 0.016)), 0.0125, 0.0120), 0.012)
    skinned(p, g, d, nails, 330, seed)
    over = shank(p, low, elbow, shoulder, out, Vector((0, -1, 0)), seed, -0.45)
    shroud(p, over, ((0.03, 1.6, 0.026, 0.13, 2.2), (0.78, 1.3, 0.036, 0.24, 1.2)))
    return W.finished(p, 0.10, False, 0.25)


HOLD = ((30, 62, 54), (27, 66, 52), (31, 63, 56), (36, 60, 50))


def left_giver():
    return giver("reliquaire-bras-g", 1, 3, HOLD, (5, 1, -3, -8), ((0.050, 0.052, 0.012), (0.082, 0.071, 0.046)))


def right_giver():
    return giver("reliquaire-bras-d", -1, 8, [(a + 6, b - 9, c + 4) for a, b, c in HOLD], (7, 2, -4, -11), ((0.054, 0.050, 0.010), (0.098, 0.066, 0.040)))


def beggar(name, side, seed, tilt, bends, leans, thumb, triangles):
    """Another arm out of the earth, clawing at what is offered. Origin where
    it leaves the ground, palm toward whoever is in front."""
    p = Prop(name)
    random.seed(name)
    g = clay.Grid((-0.110, -0.140, 0.262), (0.130, 0.070, 0.505), 0.0030)
    wrist, elbow, shoulder = Vector((0.020 * side, -0.010, 0.290)), Vector((-0.022 * side, 0.028, 0.030)), Vector((0.012 * side, -0.034, -0.190))
    a = math.radians(tilt)
    d, nails = claw(g.p, wrist, Vector((0, -math.sin(a), math.cos(a))), Vector((0, -math.cos(a), -math.sin(a))), side, bends, leans, thumb)
    skinned(p, g, d, nails, triangles, seed)
    over = shank(p, wrist, elbow, shoulder, Vector((-side, 0, 0)), Vector((0, 1, 0)), seed, 0.12, 8, (-0.05, 0.14, 0.52, 0.82, 1.04, 1.5, 2.0))
    shroud(p, over, ((0.30, 1.4, 0.034, 0.15, 2.0),))
    return W.finished(p, 0.10, False, 0.25)


def clutch():
    return beggar("reliquaire-main-a", 1, 5, 12, ((12, 38, 30), (6, 26, 22), (14, 44, 34), (24, 52, 36)), (16, 4, -7, -20), ((0.046, 0.062, 0.010), (0.080, 0.096, 0.040)), 180)


def grope():
    return beggar("reliquaire-main-b", -1, 11, 34, ((-8, 30, 34), (2, 46, 40), (-4, 34, 26), (6, 28, 30)), (22, 7, -8, -26), ((0.040, 0.066, 0.004), (0.066, 0.104, 0.026)), 180)


def fingers():
    """Two hands through the gap of the lid, resting on the rim of the case.
    Frame of the case."""
    p = Prop("reliquaire-doigts")
    random.seed("doigts")
    g = clay.Grid((-0.640, -0.720, 1.000), (-0.210, -0.545, 1.095), 0.0024)
    d, nails = None, []
    for x, long, lift, reach in ((-0.590, 0.92, 3, 0.000), (-0.566, 1.04, 6, 0.006), (-0.541, 1.0, 4, 0.004), (-0.517, 0.88, 2, -0.004),
                                 (-0.312, 1.02, 5, 0.002), (-0.286, 1.06, 8, 0.008), (-0.258, 0.96, 3, -0.002)):
        root = Vector((x, -0.558, 1.0560))
        aim = Vector(((x + 0.430) * 0.30 if x < -0.430 else (x + 0.285) * -0.9, -1, 0)).normalized()
        one, tip, way, back = finger(g.p, root, aim, Vector((0, 0, -1)), (0.060 * long, (0.056 + reach) * long, 0.031), (-lift, 2 * lift, 74 - lift), 1.05)
        d = one if d is None else np.minimum(d, one)
        nails.append((tip, way, back))
    skinned(p, g, d, nails, 210, 4)
    return W.finished(p, 0.05, False, 0.25)


def flame():
    """One flame, its foot on the wick."""
    p = Prop("candles-voeu")
    n = 5
    p.loft("bulb", [[(w * math.cos(math.tau * i / n) + 0.006 * t * t, w * math.sin(math.tau * i / n), 0.060 * t) for i in range(n)] for w, t in ((0.0010, 0), (0.0090, 0.22), (0.0066, 0.56), (0.0002, 1))], end=False, smooth=80)
    return W.finished(p, 0.05, False, 0)


def seep():
    """What the case holds back: joints of the two loculi."""
    p = Prop("reliquaire-lueur")
    p.add(W.flat("bulb", [[(s * NICHE - 0.205, -0.436, 0.32), (s * NICHE + 0.205, -0.436, 0.32), (s * NICHE + 0.205, -0.436, 0.895), (s * NICHE - 0.205, -0.436, 0.895)] for s in (-1, 1)]))
    return W.finished(p, 0.02, False, 0)


def under_lid():
    """Light under the closed lid: what shows through the joints of the roof,
    and along the rim when it is held ajar. The hole of the roof has nothing
    behind it, one looks right in. Frame of the lid; it is put out as soon as
    the lid stands open."""
    p = Prop("reliquaire-lueur-toit")
    random.seed("lueur")
    third, x, low = LONG / 3, 1.330, -0.075
    for y, turn in ((FRONT, SLOPE - 90), (BACK, 90 - SLOPE)):
        with p.move((0, y, EAVE), (turn, 0, 0)):
            s = 1 if y == FRONT else -1
            for k in (1, 2):
                for a, b in ((-x, HOLE[0] - 0.14), (HOLE[1] + 0.14, x)) if s > 0 else ((-x, x),):
                    p.add(W.flat("bulb", [[(a, s * 0.0155, k * third - 0.011), (b, s * 0.0155, k * third - 0.011), (b, s * 0.0155, k * third + 0.011), (a, s * 0.0155, k * third + 0.011)]], (0, -s, 0)))
    # Things lie in the way of it.
    a = -x
    while a < x - 0.06:
        b = min(x, a + rnd(0.10, 0.34))
        p.add(W.flat("bulb", [[(a, FRONT + 0.075, low), (b, FRONT + 0.075, low), (b, FRONT + 0.075, rnd(-0.012, 0.010)), (a, FRONT + 0.075, rnd(-0.014, 0.010))]]))
        a = b + rnd(0.015, 0.075)
    p.add(W.flat("bulb", [[(-x, BACK - 0.075, low), (x, BACK - 0.075, low), (x, BACK - 0.075, 0), (-x, BACK - 0.075, 0)]], (0, 1, 0)))
    for s in (-1, 1):
        p.add(W.flat("bulb", [[(s * x, FRONT + 0.075, low), (s * x, BACK - 0.075, low), (s * x, BACK - 0.075, 0), (s * x, FRONT + 0.075, 0)]], (s, 0, 0)))
    return W.finished(p, 0.02, False, 0)


def under_earth():
    """Light under the crust, seen through its cracks once the lid is open."""
    p = Prop("reliquaire-lueur-terre")
    p.add(W.flat("bulb", [[(-1.34, -0.58, SOIL - 0.048), (1.34, -0.58, SOIL - 0.048), (1.34, 0.58, SOIL - 0.048), (-1.34, 0.58, SOIL - 0.048)]], (0, 0, 1)))
    return W.finished(p, 0.02, False, 0)


PROPS = {
    "reliquaire": body,
    "reliquaire-couvercle": lid,
    "reliquaire-roue": wheel,
    "reliquaire-moraillon": hasp,
    "reliquaire-sceau": seal,
    "reliquaire-bras-g": left_giver,
    "reliquaire-bras-d": right_giver,
    "reliquaire-main-a": clutch,
    "reliquaire-main-b": grope,
    "reliquaire-doigts": fingers,
    "candles-voeu": flame,
    "reliquaire-lueur": seep,
    "reliquaire-lueur-toit": under_lid,
    "reliquaire-lueur-terre": under_earth,
}
