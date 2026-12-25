# The dead of the ossuary: one skull sculpted for good, long bones, and the
# heaps and litter built from their lighter copies. The walls they are stacked
# in have their own kit: remains/charnel.py.
import math, random
import bpy
import numpy as np
from mathutils import Vector
import clay
import forge as f
from stone import M, done, gather, loft, tint_faces, uv_box

TAU = math.pi * 2


# --------------------------------------------------------------------- skull
def arch_point(t):
    """Dental arch, t in degrees from the middle of the incisors (cm)."""
    a = math.radians(t)
    return 2.75 * math.sin(a), -4.5 - 3.7 * math.cos(a)


TEETH = (-77, -64, -52, -41, -31, -21, -11.5, -3.5, 3.5, 11.5, 21, 31, 41, 52, 64, 77)


def tooth(t, long, size, up=True, reach=1.0):
    """One tooth of the arch: a short crown, wider at its edge than at its
    neck. Lower ones point upward."""
    x, y = arch_point(t)
    front = abs(t) < 28
    w, d = size, (0.24 if front else 0.42)
    s = -1 if up else 1
    rings = []
    across = ((-1, -0.7), (-0.6, -1), (0.6, -1), (1, -0.7), (0.8, 1), (-0.8, 1))
    for h, k, deep in ((0, 0.78, 0.8), (0.55, 1.0, 1.0), (1, 0.92 if not front else 0.96, 0.55 if front else 0.85)):
        rings.append([Vector((a * w * k, b * d * deep, s * h * long)) for a, b in across])
    o = loft(M("bone"), rings, cap=(False, True), smooth=50, flip=up)
    f.place(o, rot=(random.uniform(-7, 7), random.uniform(-7, 7), t + random.uniform(-6, 6)))
    return uv_box(f.place(o, (x * reach / 100, y * reach / 100, 0), scale=0.01))


def skull(teeth=0.7, seed=1.0, hole=None, voxel=0.0021, blobs=True):
    """Dense human skull, face toward -Y, origin between the ear holes. All
    measures below in centimetres. hole: (centre, radius) of a wound. blobs:
    teeth melted into the clay, for the light versions."""
    rng = random.Random(seed)
    g = clay.Grid((-0.079, -0.1, -0.088), (0.079, 0.106, 0.104), voxel)
    warp = 0.22 * np.stack([clay.noise3(g.p * 13, seed), clay.noise3(g.p * 13, seed + 4), clay.noise3(g.p * 13, seed + 8)], axis=-1)
    p = g.p * 100 + warp
    q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    # Vault: narrow at the brow, widest behind the ears, with an occiput.
    d = clay.smin(clay.blob(p, (0, -1.8, 2.8), (5.6, 5.8, 5.4)), clay.blob(p, (0, 2.6, 2.8), (6.9, 6.4, 6.0)), 2.4)
    d = clay.smin(d, clay.blob(p, (0, 6.0, 0.6), (3.8, 3.0, 3.0)), 2.0)
    d = clay.smax(d, -(z + 3.1 + 0.12 * (y - 1)), 1.2)
    d = clay.smax(d, -clay.blob(q, (8.0, -4.0, -0.2), (2.6, 3.0, 4.0)), 1.0)
    vault = d
    # The orbits first, as walls: rounded squares, drooping outward and
    # narrowing toward the brain.
    a, b = Vector((3.35, -8.0, -1.0)), Vector((1.7, -2.9, -0.5))
    n = (b - a).normalized()
    s = n.cross(Vector((0, 0, 1))).normalized()
    u = s.cross(n)
    c, k = math.cos(math.radians(9)), math.sin(math.radians(9))
    s, u = s * c - u * k, u * c + s * k
    r = q - np.array(a, dtype=np.float32)
    along = np.clip((r @ np.array(n, dtype=np.float32)) / (b - a).length, -0.3, 1.3)
    e = ((np.abs(r @ np.array(s, dtype=np.float32)) / 2.05) ** 2.7 + (np.abs(r @ np.array(u, dtype=np.float32)) / 1.78) ** 2.7) ** (1 / 2.7)
    orbit = (e - np.interp(along, [-0.3, 0, 0.35, 1.0, 1.3], [1.16, 1.0, 0.9, 0.3, 0.0])) * 1.75
    d = clay.smin(d, np.maximum(orbit - 0.36, np.maximum(0.13 - along, along - 1.05) * 5.4), 0.5)
    # Face: maxilla, brow, frontal process, cheekbone and its free arch.
    d = clay.smin(d, clay.blob(p, (0, -5.1, -3.5), (3.75, 2.8, 3.0)), 1.0)
    ring = (np.sqrt((x / 2.75) ** 2 + ((y + 4.5) / 3.7) ** 2) - 1) * 3.0
    d = clay.smin(d, clay.smax(np.abs(ring + 0.1) - 0.62, np.maximum(np.abs(z + 5.5) - 1.15, y + 2.4), 0.7), 0.9)
    d = clay.smin(d, clay.limb(q, (0.8, -7.45, 0.8), (4.6, -6.0, 0.75), 0.72, 0.62), 0.8)
    d = clay.smin(d, clay.limb(q, (4.95, -5.8, 0.5), (5.0, -5.6, -2.3), 0.62, 0.8), 0.45)
    d = clay.smin(d, clay.limb(q, (3.3, -6.1, -3.6), (5.2, -5.1, -2.7), 1.1, 1.0), 0.8)
    d = clay.smin(d, clay.limb(q, (5.3, -5.0, -2.6), (6.75, -1.9, -1.9), 0.72, 0.42), 0.3)
    d = clay.smin(d, clay.limb(q, (6.75, -1.9, -1.9), (6.3, 0.9, -1.2), 0.42, 0.62), 0.3)
    d = clay.smin(d, clay.blob(q, (5.0, 1.9, -2.7), (1.05, 1.5, 1.7)), 1.3)
    d = clay.smin(d, clay.limb(q, (1.5, -2.8, -3.0), (1.7, -2.2, -5.4), 0.45, 0.3), 0.3)
    # Nose: short bones over a pear-shaped opening.
    d = clay.smin(d, clay.limb(p, (0, -7.4, 0.7), (0, -8.25, -1.0), 0.62, 0.45), 0.7)
    d = clay.smin(d, clay.limb(q, (0.7, -7.5, 0.0), (1.8, -7.3, -3.6), 0.52, 0.72), 0.7)
    wide = np.interp(z, [-4.55, -4.2, -3.6, -2.6, -1.7, -1.2], [0.0, 0.95, 1.12, 0.8, 0.42, 0.0])
    d = clay.smax(d, -np.maximum(np.maximum(x - wide, y + 4.9), np.abs(z + 2.9) - 1.75), 0.18)
    d = np.minimum(d, np.maximum(np.maximum(np.abs(p[..., 0] - 0.12 - 0.05 * z) - 0.1, np.abs(y + 6.0) - 1.3), np.abs(z + 3.0) - 1.6))
    d = clay.smin(d, clay.limb(p, (0, -7.4, -4.6), (0, -8.3, -4.5), 0.3, 0.12), 0.2)
    d = clay.smax(d, -orbit, 0.22)
    # Palate, great hole of the base, ears.
    d = clay.smax(d, -clay.blob(p, (0, -4.5, -6.9), (1.95, 2.9, 1.9)), 0.3)
    d = clay.smax(d, -clay.limb(p, (0, 2.6, -7), (0, 2.2, -1.5), 1.5), 0.3)
    d = clay.smax(d, -clay.ball(q, (6.9, 0.5, -1.25), 0.45), 0.15)
    if hole:
        # The brain case is a shell: a wound opens on the dark.
        d = np.maximum(d, -(vault + 0.62))
        (hx, hy, hz), hr = hole
        d = np.maximum(d, -(clay.ball(p, (hx, hy, hz), hr) + 0.35 * clay.fbm(p * 0.9, 3, seed)))
    # Teeth, or the empty sockets of those that fell.
    for t in TEETH if blobs else ():
        tx, ty = arch_point(t)
        size = 0.44 if abs(t) > 45 else 0.33 if abs(t) > 6 else 0.4
        near = (np.abs(p[..., 0] - tx) < 1.1) & (np.abs(y - ty) < 1.1) & (z < -5)
        w = p[near]
        if rng.random() < teeth:
            long = rng.uniform(0.75, 1.0)
            d[near] = np.minimum(d[near], clay.blob(w, (tx, ty, -6.75), (size, size, long), (0, 0, t)))
        else:
            d[near] = np.maximum(d[near], -clay.limb(w, (tx, ty, -7.2), (tx, ty, -6.0), size * 0.8))
    d = d + 0.07 * clay.fbm(p * 0.7, 4, seed) + 0.05 * np.clip(clay.fbm(p * 0.33, 2, seed + 7) - 0.3, 0, 1) * 6
    # Sutures: thin wandering seams between the plates of the vault.
    wig = 0.35 * np.sin(p[..., 0] * 5.1) * np.sin(y * 4.3 + z * 3.7)
    seam = np.minimum(np.abs(y + 1.9 - 0.14 * (z - 9) ** 1 + wig * 0.7), np.where(y > -1.9, np.abs(p[..., 0] + wig), 9))
    d = d + np.where(z > 2.5, 0.075 * np.exp(-(seam / 0.17) ** 2), 0)
    return g.mesh(d / 100, M("bone"))


def lower_jaw(teeth=0.7, seed=1.0, voxel=0.0024, blobs=True):
    """Mandible in the frame of the skull, mouth closed."""
    rng = random.Random(seed)
    g = clay.Grid((-0.075, -0.098, -0.122), (0.075, 0.03, -0.004), voxel)
    p = g.p * 100
    q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    d = clay.limb(q, (0, -7.9, -10.2), (2.6, -6.6, -10.0), 0.85, 0.75)
    d = clay.smin(d, clay.limb(q, (2.6, -6.6, -10.0), (4.7, -1.4, -8.9), 0.75, 0.62), 0.6)
    d = clay.smin(d, clay.limb(q, (2.2, -6.9, -9.0), (4.3, -2.2, -8.0), 0.62, 0.6), 0.8)
    d = clay.smin(d, clay.limb(q, (0, -7.7, -9.0), (2.2, -6.9, -9.0), 0.6, 0.62), 0.6)
    d = clay.smin(d, clay.blob(p, (0, -8.4, -10.5), (1.5, 0.6, 0.6)), 0.6)
    d = clay.smin(d, clay.limb(q, (4.8, -1.3, -8.8), (5.5, 0.4, -2.6), 0.75, 0.45), 0.5)
    d = clay.smin(d, clay.limb(q, (4.6, -2.0, -7.5), (4.9, -2.3, -2.9), 0.6, 0.25), 0.7)
    d = clay.smin(d, clay.blob(q, (5.6, 0.5, -2.0), (1.0, 0.5, 0.5)), 0.3)
    for t in TEETH if blobs else ():
        if rng.random() < teeth:
            tx, ty = arch_point(t)
            size = 0.44 if abs(t) > 40 else 0.3
            d = np.minimum(d, clay.blob(p, (tx * 0.95, ty * 0.95, -8.0), (size, size, 0.75), (0, 0, t)))
    return g.mesh((d + 0.06 * clay.fbm(p * 0.7, 3, seed)) / 100, M("bone"))


class Stock:
    """Reduced copies of the sculpted bones, made once per session."""

    def __init__(self):
        self.store = {}

    def take(self, key, make):
        if key not in self.store:
            ob = make()
            if not ob.data.uv_layers:
                uv_box(ob)
            self.store[key] = ob.data.copy()
            bpy.data.objects.remove(ob)
        return f.link(bpy.data.objects.new("bone", self.store[key].copy()))


STOCK = Stock()
SKULLS = [dict(teeth=0.75, seed=1.0), dict(teeth=0.35, seed=2.0, hole=((5.6, -1.6, 5.4), 2.2)), dict(teeth=0.5, seed=3.0), dict(teeth=0.1, seed=5.0, hole=((-3.2, -6.4, 5.2), 1.3))]


def a_skull(kind=0, triangles=420, jaw=False):
    def make():
        fine = triangles >= 380
        ob = skull(voxel=0.0019 if triangles > 900 else 0.0027, blobs=not fine, **SKULLS[kind])
        # The face is worth more triangles than the vault.
        clay.reduce(ob, triangles, angle=75, spare=None if triangles > 900 else lambda c: (c[:, 1] < -0.03) & (c[:, 2] < 0.02))
        parts = [uv_box(ob)]
        chance = SKULLS[kind]["teeth"]
        if fine:
            for t in TEETH:
                if random.random() < chance:
                    size = 0.45 if abs(t) > 45 else 0.31 if abs(t) > 6 else 0.4
                    parts.append(f.place(tooth(t, random.uniform(0.75, 1.0), size), (0, 0, -0.0655)))
        if jaw:
            j = [uv_box(clay.reduce(lower_jaw(0.6, kind + 1.0, blobs=not fine), max(110, triangles // 4), angle=75))]
            for t in TEETH if fine else ():
                if random.random() < 0.7:
                    j.append(f.place(tooth(t, 0.75, 0.42 if abs(t) > 45 else 0.27, up=False, reach=0.95), (0, 0, -0.084)))
            # Dropped open: the ligaments are long gone.
            parts += [f.place(o, (0, -0.004, -0.004), (-9, 0, 0)) for o in j]
        return gather(parts)
    return STOCK.take(("skull", kind, triangles, jaw), make)


# ---------------------------------------------------------------- long bones
def long_bone(kind="femur", triangles=110, seed=0.0):
    """Bone lying along X, its middle at the origin."""
    L, _, hi = {"femur": (0.44, 0.05, 0.075), "tibia": (0.37, 0.045, 0.05), "humerus": (0.31, 0.04, 0.05), "radius": (0.24, 0.028, 0.03)}[kind]

    def make():
        g = clay.Grid((-L / 2 - 0.03, -hi, -hi), (L / 2 + 0.03, hi, hi), 0.0042)
        p = g.p * 100
        h = L * 50
        x = p[..., 0]
        bow = 0.9 * (1 - (x / h) ** 2) if kind == "femur" else 0.4 * np.sin(x / h * 2)
        w = np.stack([x, p[..., 1], p[..., 2] - bow], axis=-1)
        if kind == "femur":
            d = clay.limb(w, (-h + 4, 0, 0), (h - 3, 0, 0), 1.25, 1.35)
            for s in (-1, 1):
                d = clay.smin(d, clay.blob(w, (h - 1.6, s * 2.05, -0.8), (2.5, 1.7, 2.6)), 1.4)
            d = clay.smax(d, -clay.limb(w, (h + 1.8, 0, 1.4), (h - 1, 0, 2.4), 1.0), 0.6)
            d = clay.smin(d, clay.blob(w, (-h + 2.8, -1.3, 0.2), (3.0, 1.8, 1.7)), 1.2)
            d = clay.smin(d, clay.limb(w, (-h + 3.4, 0, 0), (-h + 0.8, 3.0, 0.5), 1.5, 1.35), 0.9)
            d = clay.smin(d, clay.ball(w, (-h + 0.3, 4.1, 0.6), 2.3), 0.4)
        elif kind == "tibia":
            d = clay.limb(w, (-h + 3, 0, 0), (h - 3, 0, 0), 1.2, 1.0)
            d = clay.smin(d, clay.blob(w, (-h + 1.3, 0, 0), (1.9, 3.5, 2.5)), 2.0)
            d = clay.smin(d, clay.blob(w, (h - 1.2, 0.4, 0), (1.9, 2.1, 1.7)), 1.4)
            d = clay.smin(d, clay.limb(w, (-h + 3, 0, 1.4), (h - 9, 0, 0.9), 0.5, 0.3), 0.8)
        elif kind == "humerus":
            d = clay.limb(w, (-h + 3, 0, 0), (h - 2.5, 0, 0), 1.15, 0.9)
            d = clay.smin(d, clay.ball(w, (-h + 1.6, 0.7, 0.5), 2.1), 1.0)
            d = clay.smin(d, clay.blob(w, (h - 1.0, 0, 0), (1.3, 2.9, 1.0)), 1.2)
        else:
            d = clay.limb(w, (-h + 1.5, 0, 0), (h - 1.5, 0, 0), 0.62, 0.7)
            d = clay.smin(d, clay.blob(w, (h - 0.9, 0, 0), (1.1, 1.6, 0.95)), 0.8)
            d = clay.smin(d, clay.blob(w, (-h + 0.8, 0, 0), (0.7, 1.1, 1.1)), 0.5)
        d = d + 0.12 * clay.fbm(p * 0.5, 3, seed + len(kind))
        return clay.reduce(g.mesh(d / 100, M("bone")), triangles, angle=80)
    return STOCK.take((kind, triangles, seed), make)


def rib_bone(size=1.0):
    """Flat curved blade, lying on its edge."""
    pts = []
    for i in range(8):
        a = math.radians(200 * i / 7 - 10)
        r = 0.115 * size * (1 + 0.35 * math.cos(a))
        pts.append(Vector((r * math.cos(a), r * math.sin(a) * 0.8, 0.05 * size * (i / 7 - 0.5))))
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(7, i + 1)] - pts[max(0, i - 1)]).normalized()
        out = Vector((t.y, -t.x, 0)).normalized()
        w = 0.0085 * (1 if 0 < i < 7 else 0.7)
        rings.append([p + out * 0.0032, p + Vector((0, 0, w)), p - out * 0.0032, p - Vector((0, 0, w))])
    return uv_box(loft(M("bone"), rings, cap=(True, True), smooth=80, flip=True))


def vertebra(size=1.0):
    B = M("bone")
    parts = [f.lathe(B, [(0, 0), (0.02, 0.0), (0.0175, 0.011), (0.02, 0.022), (0, 0.022)], 7, smooth=60)]
    parts.append(f.place(f.box(B, (0.009, 0.045, 0.014), b=0.003, segments=1), (0, 0.045, 0.009), (-24, 0, 0)))
    parts.append(f.place(f.box(B, (0.075, 0.014, 0.012), b=0.003, segments=1), (0, 0.026, 0.012)))
    ob = f.join(parts)
    uv_box(ob)
    return f.place(ob, scale=size)


def lying(kind, x, y, z, yaw, roll=0.0, pitch=0.0, triangles=150):
    o = f.place(long_bone(kind, triangles), rot=(roll, pitch, 0))
    return tint_faces(f.place(o, (x, y, z), (0, 0, yaw)), 0.12 + random.random() ** 1.5 * 0.5)


def resting(ob, x, y, rot):
    """Drop a piece on the floor at (x, y)."""
    f.place(ob, rot=rot)
    return f.place(ob, (x, y, -min(v.co.z for v in ob.data.vertices) - 0.002))


def skull_prop():
    random.seed("skull")
    ob = resting(a_skull(0, 2300), 0, 0, (-12, 3, 0))
    return done(gather([ob]), "skull", ao=0.1, wear=0.6)


def bones_pile():
    random.seed("bones-pile")
    parts = []
    height = lambda x, y: 0.42 * max(0, 1 - math.hypot(x / 0.82, y / 0.62)) ** 0.85
    for _ in range(46):
        a, r = random.random() * TAU, math.sqrt(random.random())
        x, y = 0.72 * r * math.cos(a), 0.52 * r * math.sin(a)
        kind = random.choices(("femur", "tibia", "humerus", "radius"), (4, 3, 3, 2))[0]
        yaw = random.uniform(0, 180)
        # Each bone lies along the slope of the heap.
        d = 0.12
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        pitch = -math.degrees(math.atan2(height(x + d * c, y + d * s) - height(x - d * c, y - d * s), 2 * d))
        parts.append(lying(kind, x, y, height(x, y) * random.uniform(0.55, 1.0) + 0.025, yaw, random.uniform(0, 360), pitch, 84))
    for x, y, yaw, tilt, kind in ((0.05, -0.1, 12, 6, 0), (-0.32, -0.2, -40, 20, 2), (0.36, -0.16, 48, -14, 1), (-0.08, 0.24, 160, 10, 3), (0.62, 0.2, 100, 30, 2), (-0.66, 0.06, -75, 0, 0), (0.22, -0.52, 25, 24, 1)):
        o = f.place(a_skull(kind, 520 if y < 0 else 300, jaw=kind == 2 and y < 0), rot=(tilt, random.uniform(-14, 14), yaw))
        parts.append(tint_faces(f.place(o, (x, y, height(x, y) + 0.075)), random.random() * 0.25))
    for k in range(12):
        a = random.random() * TAU
        x, y = 0.78 * math.cos(a) * random.uniform(0.6, 1.1), 0.6 * math.sin(a) * random.uniform(0.6, 1.1)
        parts.append(f.place(rib_bone(random.uniform(0.8, 1.15)), (x, y, height(x, y) + 0.025), (random.uniform(-30, 30), random.uniform(-20, 20), random.uniform(0, 360))))
    for k in range(9):
        a = random.random() * TAU
        parts.append(resting(vertebra(random.uniform(0.9, 1.3)), 0.85 * math.cos(a), 0.68 * math.sin(a), (random.uniform(0, 90), 0, random.uniform(0, 360))))
    ob = gather(parts)
    return done(ob, "bones-pile", ao=0.25, wear=0.4)


def bone_scatter():
    random.seed("bone-scatter")
    parts = []
    for kind, x, y, yaw in (("femur", -0.5, 0.2, 24), ("tibia", 0.3, -0.45, 100), ("humerus", 0.72, 0.38, -30), ("radius", -0.15, -0.7, 60), ("radius", 0.05, 0.62, 10), ("femur", -0.8, -0.5, 130)):
        parts.append(resting(long_bone(kind, 96), x, y, (random.uniform(0, 360), 0, yaw)))
    for x, y, s in ((0.1, 0.05, 1.1), (0.2, 0.12, 1.05), (0.02, 0.2, 1.0), (-0.32, -0.2, 0.9), (0.5, -0.1, 1.0)):
        parts.append(resting(rib_bone(s), x, y, (random.uniform(-8, 8), 0, random.uniform(0, 360))))
    for _ in range(8):
        parts.append(resting(vertebra(random.uniform(0.9, 1.25)), random.uniform(-0.9, 0.9), random.uniform(-0.8, 0.8), (random.uniform(0, 100), 0, random.uniform(0, 360))))
    parts.append(resting(a_skull(1, 620), 0.42, 0.2, (24, 68, 140)))
    parts.append(resting(clay.reduce(uv_box(lower_jaw(0.5, 4.0)), 190, angle=75), 0.18, -0.12, (170, 0, 40)))
    ob = gather(parts)
    return done(ob, "bone-scatter", ao=0.12, wear=0.5)


PROPS = {
    "skull": skull_prop,
    "bones-pile": bones_pile,
    "bone-scatter": bone_scatter,
}
