# Children's ward. Nothing here is a monster: these toys were loved, then left
# alone with whatever happened in that room.
import bmesh, bpy, math, random
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
import forge as f
import parts as P
import stock as S
import heap as H
import cloth as C
import clay as K
from parts import Prop, rnd

NEEDS = ("heap",)
P.PALETTE.update({
    # Painted gesso of the horse, bisque of the doll: both craze like a glaze.
    "ceramic.gesso": ((0.56, 0.52, 0.43), 0.6, 0.45),
    "ceramic.bisque": ((0.84, 0.70, 0.58), 0.35, 0.30),
    "ceramic.eye": ((0.018, 0.013, 0.010), 0.05, 0.8),
    "ceramic.sclera": ((0.80, 0.78, 0.70), 0.12, 0.8),
    "ceramic.iris": ((0.10, 0.17, 0.22), 0.08, 0.8),
    "ceramic.lips": ((0.33, 0.055, 0.045), 0.35, 0.30),
    "linen.hair": ((0.060, 0.040, 0.027), 0.8, 0.8),
    "linen.dress": ((0.35, 0.41, 0.46), 0.95, 0.35),
    "linen.lace": ((0.78, 0.72, 0.60), 0.95, 0.35),
    "wood.red": ((0.80, 0.17, 0.10), 0.7, 1.2),
    "wood.green": ((0.34, 0.60, 0.44), 0.7, 1.2),
    "wood.blue": ((0.24, 0.48, 0.74), 0.7, 1.2),
    "wood.yellow": ((1.0, 0.66, 0.18), 0.7, 1.2),
    "wood.fresh": ((1.25, 1.02, 0.74), 0.85, 1.2),
    "paper.wax": ((0.050, 0.045, 0.045), 0.9, 0.4),
    "paper.blood": ((0.20, 0.022, 0.012), 0.9, 0.4),
    "paper.sky": ((0.10, 0.20, 0.42), 0.9, 0.4),
    "paper.sun": ((0.62, 0.36, 0.04), 0.9, 0.4),
})


# ------------------------------------------------------------------- sculpting
def mirrored(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


def side_of(p, at, normal):
    """Signed distance to a plane, positive on the side of its normal."""
    n = np.array(normal, np.float32)
    return (p - np.array(at, np.float32)) @ (n / np.linalg.norm(n))


def chain(p, points, radii, k=0.02):
    """Limb with joints."""
    out = None
    for a, b, ra, rb in zip(points, points[1:], radii, radii[1:]):
        d = K.limb(p, a, b, ra, rb)
        out = d if out is None else K.smin(out, d, k)
    return out


def carved(grid, field, slot, triangles, spare=None, angle=60):
    return P.grain_uv(K.reduce(grid.mesh(field, P.M(slot)), triangles, angle=angle, spare=spare))


def tree_of(ob):
    return BVHTree.FromPolygons([v.co for v in ob.data.vertices], [g.vertices[:] for g in ob.data.polygons])


def painted_on(p, bvh, lines, slot, toward=(0, 1, 0), lift=0.0004):
    """Fine lines that follow a surface: cracks, lashes, brows. Each line is a
    list of (x, z, width) aimed along `toward`."""
    d = Vector(toward)
    bm = bmesh.new()
    for line in lines:
        rows = []
        for i, (x, z, w) in enumerate(line):
            hit, n, _, _ = bvh.ray_cast(Vector((x, 0, z)) - d * 0.3, d)
            if hit is None:
                continue
            a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
            along = Vector((b[0] - a[0], 0, b[1] - a[1])).normalized()
            across = n.cross(along).normalized() * w / 2
            rows.append((hit + n * lift - across, hit + n * lift + across, n))
        for A, B in zip(rows, rows[1:]):
            q = [bm.verts.new(v) for v in (A[0], A[1], B[1], B[0])]
            face = bm.faces.new(q)
            face.normal_update()
            if face.normal.dot(A[2]) < 0:
                face.normal_flip()
    return p.add(S.raw(slot, bm))


def lock(p, path, width, toward, slot="linen.hair", tip=0.2, steps=3):
    """Flat strand of real hair; `toward`: the side that is seen."""
    pts = P.spline(path, steps)
    n = len(pts)
    bm = bmesh.new()
    rows = []
    for i, q in enumerate(pts):
        t = i / (n - 1)
        d = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        out = toward(q) if callable(toward) else Vector(toward)
        out = (out - d * out.dot(d)).normalized()
        w = width / 2 * (1 - (1 - tip) * t ** 1.6) * (0.75 + 0.25 * math.sin(math.pi * min(1, t * 2.5)))
        s = d.cross(out)
        rows.append([bm.verts.new(v) for v in (q - s * w, q + out * w * 0.45, q + s * w)])
    for A, B in zip(rows, rows[1:]):
        for j in range(2):
            bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
    ob = S.raw(slot, bm, 180)
    return p.add(P.worn(P.outward(ob, toward if callable(toward) else Vector(toward)), 0.0))


# ----------------------------------------------------------------- rocking horse
def toy_horse():
    """Carved horse of the 1930s with a mane of real hair. An eye is gone, the
    paint has crazed, and it was given its teeth by a careful craftsman."""
    p = Prop("toy-horse")
    g = K.Grid((-0.175, -0.665, 0.105), (0.175, 0.54, 1.075), 0.0065)
    a = g.p
    q = mirrored(a)
    trunk = K.blob(a, (0, 0.03, 0.605), (0.108, 0.265, 0.116))
    trunk = K.smin(trunk, K.blob(a, (0, -0.165, 0.625), (0.096, 0.115, 0.128)), 0.07)
    trunk = K.smin(trunk, K.blob(q, (0.040, 0.215, 0.640), (0.073, 0.130, 0.120)), 0.05)
    trunk = K.smin(trunk, K.limb(a * np.array((1.32, 1, 1), np.float32), (0, -0.195, 0.69), (0, -0.372, 0.940), 0.112, 0.064) / 1.16, 0.06)
    fore = chain(q, [(0.060, -0.175, 0.57), (0.082, -0.340, 0.415), (0.099, -0.440, 0.240), (0.108, -0.490, 0.170)], (0.056, 0.031, 0.0215, 0.025))
    hind = chain(q, [(0.066, 0.225, 0.585), (0.090, 0.290, 0.415), (0.101, 0.425, 0.290), (0.110, 0.470, 0.180)], (0.070, 0.037, 0.0235, 0.025))
    for y in (-0.507, 0.486):
        hoof = K.slabbox(q, (0.111, y, 0.172), (0.029, 0.040, 0.030), 0.016, (12, 0, 0))
        if y < 0:
            fore = K.smin(fore, hoof, 0.012)
        else:
            hind = K.smin(hind, hoof, 0.012)
    trunk = K.smin(K.smin(trunk, fore, 0.045), hind, 0.045)
    # Head: skull, jaw, brow, lips drawn back over the teeth.
    head = K.limb(a * np.array((1.14, 1, 1), np.float32), (0, -0.382, 0.950), (0, -0.560, 0.802), 0.056, 0.037) / 1.05
    head = K.smin(head, K.blob(q, (0.022, -0.418, 0.880), (0.030, 0.052, 0.048), (40, 0, 0)), 0.02)
    head = K.smin(head, K.blob(q, (0.039, -0.432, 0.946), (0.015, 0.030, 0.012), (40, 0, 0)), 0.012)
    head = K.smin(head, K.blob(a, (0, -0.572, 0.798), (0.036, 0.036, 0.040)), 0.015)
    head = K.smin(head, K.blob(q, (0.020, -0.586, 0.826), (0.013, 0.015, 0.014)), 0.010)
    head = K.smax(head, -K.blob(q, (0.025, -0.600, 0.831), (0.0085, 0.013, 0.0085)), 0.004)
    ears = K.limb(q, (0.027, -0.366, 0.985), (0.033, -0.388, 1.046), 0.016, 0.005)
    ears = K.smax(ears, -K.limb(q, (0.031, -0.384, 0.996), (0.035, -0.402, 1.046), 0.0085, 0.003), 0.003)
    snapped = a[..., 2] - 1.006 + 0.35 * (a[..., 1] + 0.38) + 0.006 * K.noise3(a * 60)
    ears = np.where(a[..., 0] > 0, np.maximum(ears, snapped), ears)
    head = K.smin(head, ears, 0.010)
    ahead, below = Vector((0, -0.768, -0.640)), Vector((0, 0.640, -0.768))
    lips = Vector((0, -0.572, 0.798)) + below * 0.013 - ahead * 0.004
    head = K.smax(head, -K.slabbox(a, lips, (0.06, 0.044, 0.0078), 0.002, (39.8, 0, 0)), 0.004)
    socket = Vector((0.0475, -0.436, 0.920))
    head = K.smax(head, -K.ball(q, socket, 0.0150), 0.003)
    head = np.where(a[..., 0] > 0, K.smax(head, -K.ball(a, (0.034, -0.430, 0.915), 0.0150), 0.003), head)
    body = K.smin(trunk, head, 0.022)
    # Strokes of the gouge, splits of the wood along the barrel.
    body = body + 0.0016 * K.noise3(a * np.array((26, 11, 26), np.float32), 3) + 0.0009 * K.noise3(a * 70, 5)
    split = np.abs(side_of(a, (0, 0, 0.66), (0, 0.05, 1)) + 0.010 * K.noise3(a * np.array((9, 7, 9), np.float32), 8)) - 0.0022
    body = K.smax(body, -np.maximum(split, np.maximum(-(body + 0.014), np.maximum(a[..., 0], np.abs(a[..., 1] + 0.16) - 0.15))), 0.002)
    horse = carved(g, body, "ceramic.gesso", 3600, lambda co: (co[:, 2] > 0.80) & (co[:, 1] < -0.33))

    def grey(v):
        """Dapples on the quarters, black feet, hands on the neck and muzzle."""
        near, _ = K.cells(np.array([[v.x * 15 + 3, v.y * 15, v.z * 15]], np.float32), 4)
        where = max(0.0, 1 - (v - Vector((0, 0.22, 0.68))).length / 0.26, 0.8 - (v - Vector((0, -0.18, 0.68))).length / 0.26)
        spots = min(1.0, max(0.0, (float(near[0]) - 0.30) / 0.22)) * min(1.0, where * 2.2)
        foot = min(1.0, max(0.0, (0.225 - v.z) / 0.03))
        return max(0.75 * spots, foot, 0.30 + 0.7 * noise.noise(v * 7) if v.z > 0.5 else 0.55)
    P.sooty(horse, grey)
    small = P.blot((0.075, -0.25, 0.77), 0.040, 3, 0.8, 16.0, (1, 1, 1.5))
    drip = P.blot((0.046, -0.452, 0.892), 0.022, 7, 0.8, 26.0, (1, 0.8, 2.4))
    P.bloody(horse, lambda v: max(small(v), drip(v)))
    p.add(horse)
    p.ball("ceramic.eye", 0.0148, (-socket.x + 0.003, socket.y, socket.z), 12)
    # Teeth, a few too many.
    for row in (-1, 1):
        for i in range(8):
            w = math.radians(-66 + 132 * (i + 0.5) / 8)
            at = lips + ahead * (0.004 + 0.027 * math.cos(w)) + below * (0.0040 * row) + Vector((0.0275 * math.sin(w), 0, 0))
            if row == 1 and i == 5:
                continue
            p.box("bone", (0.0068, 0.005, 0.0088), at, (39.8 + rnd(-4, 4), rnd(-3, 3), math.degrees(w)), b=0.0010, segments=1)
    # Harness, taken from the same volumes.
    tack = K.Grid((-0.16, -0.62, 0.44), (0.16, 0.24, 1.0), 0.0055)
    b = tack.p
    t2 = K.blob(b, (0, 0.03, 0.605), (0.108, 0.265, 0.116))
    t2 = K.smin(t2, K.blob(b, (0, -0.165, 0.625), (0.096, 0.115, 0.128)), 0.07)
    t2 = K.smin(t2, K.blob(mirrored(b), (0.040, 0.215, 0.640), (0.073, 0.130, 0.120)), 0.05)
    seat = K.smin(K.smin(t2, K.blob(b, (0, 0.140, 0.735), (0.075, 0.030, 0.042)), 0.04), K.blob(b, (0, -0.085, 0.745), (0.045, 0.026, 0.040)), 0.04)
    flap = np.abs(b[..., 1] - 0.025) - (0.128 - 0.42 * np.maximum(0, 0.680 - b[..., 2]))
    hide = K.smax(K.smax(seat - 0.012 + 0.0015 * K.noise3(b * 30), -(t2 - 0.001), 0.003), np.maximum(flap, 0.535 - b[..., 2]), 0.008)
    saddle = carved(tack, hide, "leather.brown", 900)
    P.bloody(saddle, P.blot((0.03, 0.02, 0.73), 0.085, 9, 0.7, 9.0, (1, 1, 1.6)))
    p.add(saddle)
    girth = K.smax(K.smax(t2 - 0.0065, -(t2 - 0.0005), 0.002), np.maximum(np.abs(b[..., 1] - 0.02) - 0.017, b[..., 2] - 0.56), 0.002)
    p.add(carved(tack, girth, "linen.webbing", 260))
    skull = K.limb(b * np.array((1.14, 1, 1), np.float32), (0, -0.382, 0.950), (0, -0.560, 0.802), 0.056, 0.037) / 1.05
    skull = K.smin(skull, K.blob(mirrored(b), (0.022, -0.418, 0.880), (0.030, 0.052, 0.048), (40, 0, 0)), 0.02)
    for at, normal in (((0, -0.520, 0.832), ahead), ((0, -0.400, 0.925), (0, -0.55, -0.80))):
        band = K.smax(K.smax(skull - 0.0055, -(skull - 0.0005), 0.002), np.abs(side_of(b, at, normal)) - 0.0075, 0.002)
        p.add(carved(tack, band, "leather.black", 170))
    for s in (-1, 1):
        p.strap("leather.black", [(s * 0.050, -0.516, 0.836), (s * 0.0565, -0.470, 0.872), (s * 0.058, -0.425, 0.888)], 0.013, 0.003, up=(s, 0, 0))
    p.tube("leather.black", P.spline([(-0.050, -0.512, 0.828), (-0.085, -0.40, 0.800), (-0.078, -0.25, 0.790), (-0.025, -0.095, 0.792)], 4), 0.0036, 5)
    p.tube("leather.black", P.spline([(0.050, -0.512, 0.828), (0.062, -0.505, 0.760), (0.055, -0.500, 0.660), (0.070, -0.508, 0.585)], 4), 0.0036, 5)
    # One stirrup is left.
    p.strap("leather.brown", P.spline([(-0.113, 0.0, 0.660), (-0.126, 0.0, 0.590), (-0.128, 0.004, 0.500)], 2), 0.018, 0.003, up=(-1, 0, 0))
    p.tube("steel", [(-0.128, -0.030, 0.428), (-0.128, -0.026, 0.478), (-0.128, 0.004, 0.502), (-0.128, 0.034, 0.478), (-0.128, 0.038, 0.428)], 0.0036, 6, closed=True, bend=0.012, steps=2)
    p.strap("leather.brown", P.spline([(0.113, 0.0, 0.660), (0.127, 0.0, 0.600), (0.122, -0.006, 0.552)], 2), 0.018, 0.003, up=(1, 0, 0))
    # Mane and forelock, torn out in places; tail.
    pick = random.Random(6)
    crest = P.spline([(0, -0.392, 1.004), (0, -0.330, 0.990), (0, -0.262, 0.915), (0, -0.205, 0.830), (0, -0.165, 0.760)], 6)
    for i, c in enumerate(crest):
        if i in (9, 10, 11, 16):
            continue
        for s in (-1, 1) if i % 3 else (1,):
            long = pick.uniform(0.085, 0.165) * (0.75 if s < 0 else 1)
            x = 0.052 + 0.045 * i / len(crest)
            path = [c + Vector((0, 0.004, -0.004)), c + Vector((s * x * 0.62, pick.uniform(-0.012, 0.018), 0.004)), c + Vector((s * (x + 0.013), pick.uniform(-0.02, 0.02), -long * 0.45)), c + Vector((s * (x + pick.uniform(0.012, 0.026)), pick.uniform(-0.035, 0.015), -long))]
            lock(p, path, pick.uniform(0.016, 0.030), Vector((s, 0, 0.35)))
    for x in (-0.016, 0.004, 0.018):
        lock(p, [(x * 0.6, -0.385, 1.008), (x, -0.425, 1.008), (x * 1.4, -0.468, 0.965), (x * 1.6, -0.500 - abs(x), 0.917)], 0.019, (0, -0.7, 0.7))
    for k in range(13):
        a_ = math.tau * k / 13
        out = Vector((math.cos(a_), math.sin(a_) * 0.6 + 0.3, 0.1))
        root = Vector((0.008 * math.cos(a_), 0.335 + 0.006 * math.sin(a_), 0.705))
        long = pick.uniform(0.26, 0.40)
        path = [root, root + Vector((out.x * 0.015, 0.045, 0.012)), root + Vector((out.x * 0.035, 0.085 + 0.02 * out.y, -long * 0.42)), root + Vector((out.x * 0.045, 0.080 + 0.03 * out.y, -long))]
        lock(p, path, pick.uniform(0.020, 0.030), out)
    # Bows and the boards that join them.
    bow = 1.35
    path = [(0, y, y * y / (2 * bow) + 0.0275) for y in [-0.60 + 1.2 * i / 14 for i in range(15)]]
    for s in (-1, 1):
        ob = p.sweep("wood.red", [(s * 0.111, y, z) for _, y, z in path], [(-0.0275, -0.011), (-0.0245, -0.014), (0.0245, -0.014), (0.0275, -0.011), (0.0275, 0.011), (0.0245, 0.014), (-0.0245, 0.014), (-0.0275, 0.011)], up=(0, 0, 1), smooth=40)
        f.rough(ob, 0.0015, 22, s)
        for y in (-0.507, 0.486):
            z = y * y / (2 * bow) + 0.055
            p.box("iron", (0.040, 0.030, 0.003), (s * 0.111, y - math.copysign(0.052, y), z + 0.001), (math.degrees(math.atan(y / bow)), 0, 0), b=0.0006, segments=1)
            p.screws("steel", [(s * 0.111 + 0.011 * j, y - math.copysign(0.054, y), z + 0.003) for j in (-1, 1)], (0, 0, 1), 0.0042)
    for y, w in ((-0.345, 0.070), (0.0, 0.105), (0.335, 0.070)):
        z = y * y / (2 * bow) + 0.055
        ob = p.box("wood.red", (0.262, w, 0.014), (0, y, z + 0.0068), (math.degrees(math.atan(y / bow)), 0, 0), b=0.003, segments=1, cell=0.09, long=0)
        P.worn(ob, lambda v, y=y: 0.75 if y == 0 and abs(v.x) < 0.09 else 0.25)
        p.screws("iron", [(s * 0.111, y + j * w * 0.28, z + 0.0142) for s in (-1, 1) for j in (-1, 1)], (0, 0, 1), 0.0042)
    return p.done(0.4)


# ------------------------------------------------------------------------ doll
def doll_head(p):
    """Bisque head about its own centre, face toward -y. The hollow shell is
    broken at the temple; one eye still looks at whoever comes in."""
    g = K.Grid((-0.056, -0.062, -0.060), (0.056, 0.062, 0.070), 0.00115)
    a = g.p
    q = mirrored(a)
    face = K.blob(a, (0, 0.005, 0.013), (0.0415, 0.046, 0.045))
    face = K.smin(face, K.blob(a, (0, -0.011, -0.012), (0.0325, 0.034, 0.036)), 0.012)
    face = K.smin(face, K.blob(q, (0.0190, -0.0305, -0.0145), (0.0140, 0.0120, 0.0125)), 0.012)
    face = K.smin(face, K.blob(a, (0, -0.0345, -0.0405), (0.0105, 0.0085, 0.0075)), 0.010)
    face = K.smin(face, K.blob(q, (0.0165, -0.0360, 0.0140), (0.0135, 0.0060, 0.0040)), 0.010)
    face = K.smin(face, K.limb(a, (0, -0.0430, 0.0035), (0, -0.0480, -0.0080), 0.0030, 0.0044), 0.006)
    face = K.smin(face, K.blob(q, (0.0042, -0.0452, -0.0095), (0.0030, 0.0034, 0.0026)), 0.003)
    face = K.smax(face, -K.ball(q, (0.0026, -0.0490, -0.0125), 0.0013), 0.001)
    # Eyes: deep almonds under heavy lids.
    eye = Vector((0.0166, -0.0395, 0.0030))
    face = K.smin(face, K.blob(q, eye + Vector((0, 0.0010, 0.0052)), (0.0106, 0.0052, 0.0030)), 0.004)
    face = K.smin(face, K.blob(q, eye + Vector((0, 0.0016, -0.0058)), (0.0096, 0.0046, 0.0022)), 0.004)
    face = K.smax(face, -K.blob(q, eye + Vector((0, -0.0030, 0)), (0.0092, 0.0095, 0.0058)), 0.0015)
    # Parted lips.
    face = K.smin(face, K.blob(q, (0.0035, -0.0442, -0.0228), (0.0056, 0.0042, 0.0025)), 0.003)
    face = K.smin(face, K.blob(a, (0, -0.0436, -0.0293), (0.0070, 0.0042, 0.0027)), 0.003)
    face = K.smax(face, -K.blob(a, (0, -0.0470, -0.0258), (0.0066, 0.0070, 0.0017)), 0.001)
    face = K.smin(face, K.blob(q, (0.0415, 0.0030, -0.0045), (0.0042, 0.0085, 0.0115)), 0.004)
    face = K.smin(face, K.limb(a, (0, 0.002, -0.030), (0, 0.004, -0.060), 0.0165, 0.0150), 0.010)
    solid = face
    face = K.smax(face, -(solid + 0.0030), 0.0008)
    # The empty socket and the hole at the temple open on the hollow inside.
    ragged = 0.0035 * K.noise3(a * 190, 2) + 0.0020 * K.noise3(a * 420, 4)
    face = K.smax(face, -(K.blob(a, eye + Vector((0, 0.004, 0)), (0.0092, 0.018, 0.0060)) + ragged * 0.35), 0.0008)
    face = K.smax(face, -(K.blob(a, (0.0350, -0.0240, 0.0300), (0.0140, 0.0170, 0.0115), (0, 0, 20)) + ragged), 0.0006)
    face = K.smax(face, a[..., 2] * -1 - 0.0585, 0.0005)
    dense = g.mesh(face, P.M("ceramic.bisque"))
    head = P.grain_uv(K.reduce(dense, 2600, angle=60, spare=lambda co: (co[:, 1] < -0.018) & (co[:, 2] < 0.028) & (co[:, 2] > -0.045)))
    weep = P.blot(eye + Vector((0.001, -0.002, -0.016)), 0.0090, 3, 0.7, 90.0, (0.55, 2, 2.3))
    P.bloody(head, lambda v: weep(v) if v.y < -0.012 else 0.0)
    P.sooty(head, lambda v: 0.10 + 0.55 * max(0.0, noise.noise(v * 42)) + (0.75 * math.exp(-((abs(v.x) - 0.0166) / 0.0105) ** 2 - ((v.z - 0.001) / 0.0085) ** 2) if v.y < -0.02 else 0) + (0.35 if v.z < -0.045 else 0))
    p.add(head)
    bvh = tree_of(head)
    # Painted lips, brows, lashes; hairline cracks run from the wound.
    lips = [g_.index for g_ in head.data.polygons if g_.center.y < -0.0425 and abs(g_.center.x) < 0.0095 and -0.0325 < g_.center.z < -0.0200]
    if lips:
        rose = f.copy(head)
        P.keep_faces(rose, lips)
        rose.data.materials.clear()
        rose.data.materials.append(P.M("ceramic.lips"))
        for v in rose.data.vertices:
            v.co.y -= 0.00025
        p.add(rose)
    for s in (-1, 1):
        painted_on(p, bvh, [[(s * (0.0085 + 0.0030 * i), 0.0145 + 0.0013 * math.sin(math.pi * i / 6), 0.0013 - 0.00012 * i) for i in range(7)]], "linen.hair")
        painted_on(p, bvh, [[(s * (0.0085 + 0.0028 * i), 0.0064 + 0.0034 * math.sin(math.pi * i / 6), 0.0009) for i in range(7)]], "plastic.black")
    pick = random.Random(9)

    def crack(x, z, heading, steps, long=0.0052):
        line = []
        for i in range(steps):
            line.append((x, z, 0.00075 * (1 - 0.7 * i / steps)))
            heading += pick.uniform(-0.55, 0.55)
            x, z = x + math.cos(heading) * long, z + math.sin(heading) * long
        return line
    painted_on(p, bvh, [crack(0.0250, 0.0230, 3.5, 7), crack(0.0270, 0.0200, 4.3, 6), crack(0.0230, 0.0310, 2.7, 7), crack(0.0090, -0.0010, 3.9, 3), crack(0.0200, -0.0045, 4.6, 8), crack(-0.0290, -0.0180, 1.2, 4, 0.004)], "plastic.black")
    # The eye that is left, turned up a little.
    with p.move(tuple(Vector((-eye.x, eye.y + 0.0068, eye.z))), (-9, 0, 7)):
        r = 0.0092
        p.turn("ceramic.sclera", [(r * math.sin(math.radians(t)), r * math.cos(math.radians(t))) for t in (100, 80, 60, 42, 30)], 14, rot=(90, 0, 0), smooth=80)
        p.turn("ceramic.iris", [(r * 1.004 * math.sin(math.radians(t)), r * 1.004 * math.cos(math.radians(t))) for t in (31, 24, 15)], 14, rot=(90, 0, 0), smooth=80)
        p.turn("ceramic.eye", [(r * 1.008 * math.sin(math.radians(t)), r * 1.008 * math.cos(math.radians(t))) for t in (15.5, 8, 0)], 12, rot=(90, 0, 0), smooth=80)
    # Two small upper teeth, as such dolls had.
    for x in (-0.0017, 0.0017):
        p.box("bone", (0.0029, 0.0016, 0.0024), (x, -0.0418, -0.0249), b=0.0004, segments=1)
    # Hair on its cloth cap, worn away around the wound.
    h = K.blob(a, (0, 0.0075, 0.0165), (0.0470, 0.0500, 0.0490))
    flow = a * np.array((230, 60, 60), np.float32)
    h = h + 0.0022 * K.noise3(flow, 7) + 0.0016 * K.noise3(a * np.array((80, 26, 26), np.float32), 1)
    h = K.smax(h, side_of(q, (0.0, -0.0250, 0.0370), (0, -1, 0.10)), 0.004)
    h = K.smax(h, side_of(q, (0.0350, -0.0130, 0.0000), (0.25, -1, -0.15)), 0.004)
    h = K.smax(h, -0.034 - a[..., 2] + 0.006 * K.noise3(a * 120, 3), 0.003)
    h = K.smax(h, -(K.blob(a, (0.0330, -0.0200, 0.0400), (0.0220, 0.0240, 0.0200)) + ragged * 1.4), 0.002)
    p.add(P.worn(carved(g, h, "linen.hair", 1100, angle=80), 0.0))
    for k in range(20):
        t = math.radians(-205 + 230 * k / 19)
        c, s = math.cos(t), math.sin(t)
        if 0.55 < c and s < -0.1:
            continue
        top = Vector((0.0465 * c, 0.0085 - 0.0480 * s * 1.0, 0.004))
        out = Vector((c, -s, 0.1)).normalized()
        long = pick.uniform(0.050, 0.085)
        path = [top + Vector((0, 0, 0.020)) - out * 0.004, top + out * 0.0025, top + out * pick.uniform(0.003, 0.008) + Vector((pick.uniform(-0.006, 0.006), 0, -long * 0.55)), top + out * pick.uniform(-0.004, 0.006) + Vector((pick.uniform(-0.01, 0.01), 0, -long))]
        lock(p, path, pick.uniform(0.009, 0.015), out)


def hand(p, at, rot, side):
    """Small hand with its fingers half closed."""
    g = K.Grid((-0.014, -0.034, -0.012), (0.014, 0.022, 0.012), 0.0010)
    a = g.p
    d = K.blob(a, (0, -0.004, 0), (0.0082, 0.0095, 0.0045))
    d = K.smin(d, K.limb(a, (0, 0.022, 0.001), (0, 0.004, 0), 0.0062, 0.0050), 0.004)
    for i in range(4):
        x = -0.0060 + 0.0040 * i
        d = K.smin(d, chain(a, [(x, -0.010, 0), (x * 1.15, -0.0185 + 0.001 * abs(i - 1.5), -0.0020), (x * 1.15, -0.0235 + 0.001 * abs(i - 1.5), -0.0065)], (0.0021, 0.0019, 0.0015), 0.001), 0.0012)
    d = K.smin(d, chain(a, [(side * 0.0065, -0.001, 0), (side * 0.0110, -0.009, -0.0020), (side * 0.0105, -0.0140, -0.0045)], (0.0026, 0.0021, 0.0017), 0.001), 0.002)
    ob = carved(g, d, "ceramic.bisque", 420)
    P.sooty(ob, lambda v: 0.35 + 0.5 * max(0.0, noise.noise(v * 90)))
    return p.add(f.place(ob, at, rot))


def doll():
    """Sits with its legs straight out, head on one side. It is posed the same
    way wherever it is found."""
    p = Prop("doll")
    dress = "linen.dress"
    trunk = P.turn("linen.body", [(0, 0.004), (0.036, 0.006), (0.047, 0.026), (0.043, 0.055), (0.034, 0.078), (0.039, 0.105), (0.042, 0.128), (0.034, 0.148), (0.016, 0.160), (0.014, 0.176), (0, 0.176)], 18, smooth=80)
    f.place(trunk, (0, 0.012, 0), (4, 0, 0), (1, 0.8, 1))
    legs, shins = [], []
    for s, spread in ((-1, 0.014), (1, 0.030)):
        hip, knee, ankle = Vector((s * 0.023, -0.010, 0.028)), Vector((s * (0.027 + spread * 0.5), -0.100, 0.031)), Vector((s * (0.030 + spread), -0.186, 0.020))
        legs.append(P.tube("linen.body", [hip, hip.lerp(knee, 0.5) + Vector((0, 0, 0.004)), knee], 0.0185, 10, scales=[1.15, 1.0, 0.82]))
        shins.append(P.tube("linen.lace", P.spline([knee, knee.lerp(ankle, 0.35) + Vector((0, 0, 0.003)), ankle], 3), 0.0145, 10, scales=[1.0, 1.05, 1.08, 1.0, 0.86, 0.74, 0.68]))
        toe = ankle + Vector((s * 0.008, -0.012, 0.018))
        if s < 0:
            # Shoe with its bar and button.
            shoe = K.Grid(tuple(ankle + Vector((-0.024, -0.030, -0.021))), tuple(ankle + Vector((0.024, 0.024, 0.050))), 0.0014)
            d = K.smin(K.blob(shoe.p, ankle + Vector((0, -0.003, 0.001)), (0.0115, 0.0135, 0.0125)), K.blob(shoe.p, ankle + Vector((s * 0.004, -0.010, 0.022)), (0.0110, 0.0110, 0.0200), (12, 0, 0)), 0.008)
            p.add(carved(shoe, d, "leather.black", 300))
            p.tube("leather.black", [ankle + Vector((s * 0.013, -0.001, 0.006)), ankle + Vector((s * 0.004, 0.010, 0.012)), ankle + Vector((-s * 0.011, 0.000, 0.007))], 0.0018, 4)
            p.ball("bone", 0.0020, ankle + Vector((s * 0.0135, -0.001, 0.007)), 6)
        else:
            # The other foot is bare bisque, its toes broken off.
            foot = K.Grid(tuple(ankle + Vector((-0.020, -0.026, -0.018))), tuple(ankle + Vector((0.026, 0.020, 0.046))), 0.0014)
            d = K.smin(K.blob(foot.p, ankle, (0.0090, 0.0100, 0.0095)), K.limb(foot.p, ankle + Vector((0, -0.004, 0.004)), toe, 0.0080, 0.0068), 0.006)
            d = K.smax(d, side_of(foot.p, toe + Vector((0, 0, 0.001)), (0.2, -0.2, 1)) + 0.0018 * K.noise3(foot.p * 260, 1), 0.0005)
            ob = carved(foot, d, "ceramic.bisque", 220)
            P.sooty(ob, lambda v: 0.5 + 0.5 * noise.noise(v * 80))
            p.add(ob)
    # Skirt: a flat ring of cloth five times too large, so that the collisions
    # have room, falls on the lap and on the floor.
    big = 5.0
    solids = [f.copy(ob, scale=(big,) * 3) for ob in (trunk, *legs, *shins)]
    waist = 0.072
    nu, nv = 60, 15
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")
    rows = []
    for j in range(nv + 1):
        s = 0.138 * j / nv
        ring = []
        for i in range(nu):
            t = math.tau * i / nu
            r = 0.040 + s
            z = waist + 0.004 + 0.012 * (s / 0.138) * math.sin(9 * t + 1.5 * math.sin(2 * t))
            ring.append(bm.verts.new(Vector((math.cos(t) * r, 0.012 + math.sin(t) * r * (0.85 + 0.15 * s / 0.138), z)) * big))
        rows.append(ring)
    for j in range(nv):
        for i in range(nu):
            k = (i + 1) % nu
            face = bm.faces.new((rows[j][i], rows[j + 1][i], rows[j + 1][k], rows[j][k]))
            for loop, (u, v) in zip(face.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                loop[layer].uv = (u / nu * 0.8, v / nv * 0.138)
    skirt = f.from_bm(bm, "skirt", P.M(dress), 180)
    C.simulate(skirt, solids, 60, pins={i: 1.0 for i in range(nu)}, friction=25, gravity=1.4, quality=7, gap=0.006)
    C.relax(skirt, 1, 0.4)
    C.scrap(solids)
    f.place(skirt, scale=(1 / big,) * 3)
    heart, tide = P.blot((0.018, -0.080, 0.045), 0.030, 4, 0.7, 30.0), P.blot((0.015, -0.085, 0.045), 0.052, 4, 0.4, 26.0)
    P.bloody(skirt, lambda v: max(0.62 * heart(v), 0.36 * tide(v)))
    P.sooty(skirt, lambda v: 0.25 + 0.6 * max(0.0, 1 - v.z / 0.03) + 0.6 * max(0.0, noise.noise(v * 32)))
    p.add(C.skin(skirt, 1300, 0.0016, [trunk, *legs]))
    p.add([trunk, *legs, *shins])
    for ob in (*legs, *shins):
        P.sooty(ob, lambda v: 0.35 + 0.6 * max(0.0, noise.noise(v * 40)))
    # Bodice, puffed sleeves, lace.
    with p.move((0, 0.012, 0), (4, 0, 0), (1, 0.8, 1)):
        bodice = p.turn(dress, [(0.0445, 0.066), (0.0400, 0.074), (0.0385, 0.082), (0.0430, 0.106), (0.0455, 0.130), (0.0370, 0.150), (0.0200, 0.160)][::1], 22, smooth=80)
        f.dense(bodice, 0.016)
        f.rough(bodice, 0.0030, 60, 3)
        p.turn(dress, [(0.0425, 0.068), (0.0450, 0.071), (0.0450, 0.077), (0.0420, 0.080)], 20, smooth=60)
        lace = [(0.0165, 0.166), (0.0180, 0.163), (0.0330, 0.1575), (0.0345, 0.1545)]
        p.turn("linen.lace", lace[::-1], 26, smooth=60)
    bib = P.blot((0.016, -0.026, 0.138), 0.021, 8, 0.6, 46.0, (1, 1, 1.9))
    P.bloody(bodice, lambda v: 0.58 * bib(v))
    P.sooty(bodice, lambda v: 0.25 + 0.6 * max(0.0, noise.noise(v * 38)))
    for k in range(3):
        p.ball("bone", 0.0028, (0.0015, -0.0265 - 0.0035 * math.sin(k + 0.6), 0.094 + 0.019 * k), 7, 0.6, (90, 0, 0))
    for s in (-1, 1):
        puff = P.ball(dress, 0.0205, (s * 0.047, 0.010, 0.137), 12, 1.05, (0, s * 30, 0))
        f.rough(puff, 0.004, 70, s)
        P.sooty(puff, lambda v: 0.3 + 0.6 * max(0.0, noise.noise(v * 40)))
        p.add(puff)
    # Right arm on the lap; the left one hangs, broken at the wrist.
    arm = p.tube("ceramic.bisque", P.spline([(0.052, 0.008, 0.128), (0.071, -0.004, 0.096), (0.055, -0.045, 0.076)], 4), 0.0092, 10, scales=[1.0, 1.04, 1.0, 0.96, 0.92, 0.86, 0.78, 0.72, 0.66])
    hand(p, (0.046, -0.066, 0.0695), (10, 0, -24), -1)
    stump = p.tube("ceramic.bisque", P.spline([(-0.052, 0.012, 0.128), (-0.074, 0.018, 0.090), (-0.079, 0.004, 0.047)], 4), 0.0092, 10, scales=[1.0, 1.04, 1.0, 0.96, 0.92, 0.86, 0.80, 0.76, 0.74])
    P.warp(stump, lambda v: v + Vector((0, 0, 0.006 * noise.noise(v * 260))) if v.z < 0.050 else v)
    p.turn("plastic.black", [(0.0052, 0), (0, 0.001)], 8, (-0.0792, 0.0035, 0.0445), (180, 0, 0))
    for ob in (arm, stump):
        P.worn(ob, 0.1)
        P.sooty(ob, lambda v: 0.25 + 0.6 * max(0.0, noise.noise(v * 50)))
    with p.move((0.004, 0.002, 0.2265), (-13, 11, 9)):
        doll_head(p)
    return p.done(0.12)


# ---------------------------------------------------------------------- blocks
def cube(letter, paint, s=0.046, seed=0):
    """Alphabet block: painted squares, a letter on three of them."""
    body = P.box("wood", (s, s, s), b=0.0028, segments=1)
    f.rough(body, 0.0008, 40, seed)
    out = [body]
    h = s / 2 + 0.0004
    for k, rot in enumerate(((0, 0, 0), (0, 0, 90), (0, 0, 180), (0, 0, 270), (-90, 0, 0), (90, 0, 0))):
        face = [S.marks(paint, [((0, -h, 0), (s * 0.385, 0, 0), (0, 0, s * 0.385))])]
        if letter and k in (0, 2, 4):
            face.append(P.text("bone", letter, s * 0.84, (0, -h - 0.0005, -s * 0.01), res=1))
        for ob in face:
            out.append(f.place(ob, rot=rot))
    return out


def blocks():
    """Most were scattered. Five were set in line, after the others fell."""
    p = Prop("blocks")
    pick = random.Random(13)
    paints = ("wood.red", "wood.blue", "wood.yellow", "wood.green")
    loose = []
    for k, letter in enumerate("RDEKOSUTLB"):
        g = cube(letter, paints[k % 4], seed=k)
        a, r = pick.uniform(0, math.tau), pick.uniform(0.14, 0.40)
        at, rot = (math.cos(a) * r, 0.10 + math.sin(a) * r * 0.8, 0.10 + 0.07 * k), [pick.uniform(0, 360) for _ in range(3)]
        loose.append([f.place(ob, at, rot) for ob in g])
    keep = P.box("iron", (0.34, 0.12, 0.6), (0.0, -0.20, 0.30), b=0)
    H.drop(loose, [keep], frames=150, friction=0.6, fence=(0.56, 0.50))
    C.scrap([keep])
    p.add([ob for g in loose for ob in g])
    for k, letter in enumerate("MAMAN"):
        for ob in cube(letter, paints[(k * 3 + 1) % 4], seed=20 + k):
            p.add(f.place(ob, (-0.104 + 0.052 * k, -0.205 + pick.uniform(-0.002, 0.002), 0.0232), (0, 0, pick.uniform(-3.5, 3.5))))
    return p.done(0.12)


# ------------------------------------------------------------------- furniture
def leg(p, slot, a, b, r0, r1, sides=8):
    """Tapered turned leg from a (top) to b (floor)."""
    a, b = Vector(a), Vector(b)
    return p.tube(slot, [a, a.lerp(b, 0.12), a.lerp(b, 0.5), b.lerp(a, 0.1), b], r0, sides, scales=[0.9, 1.0, 1.0, (r1 / r0) * 1.05, r1 / r0])


def chair_child():
    """Small painted chair. The strap is of the kind used on the adult beds."""
    p = Prop("chair-child")
    paint = "wood.green"
    h = 0.32
    seat = p.add(S.prism_z(paint, P.rrect(0.31, 0.285, 0.035, 3), h - 0.020, h, bottom=True))
    f.dense(seat, 0.09)
    P.worn(seat, lambda v: 0.65 if v.z > h - 0.002 and math.hypot(v.x, v.y) < 0.12 else 0.35)
    for s in (-1, 1):
        leg(p, paint, (s * 0.122, -0.108, h - 0.018), (s * 0.142, -0.135, 0), 0.0155, 0.0115)
        # Back legs run up into the posts.
        p.tube(paint, [(s * 0.140, 0.160, 0), (s * 0.126, 0.118, h - 0.02), (s * 0.128, 0.132, h + 0.14), (s * 0.130, 0.152, h + 0.275)], 0.0145, 8, scales=[0.8, 1.0, 0.95, 0.80], ends=False)
        p.ball(paint, 0.0150, (s * 0.130, 0.1525, h + 0.283), 9)
        p.tube(paint, [(s * 0.133, -0.122, 0.135), (s * 0.133, 0.142, 0.135)], 0.0075, 6)
    p.tube(paint, [(-0.134, -0.126, 0.175), (0.134, -0.126, 0.175)], 0.0080, 6)
    # Back: two bent slats, a heart cut in the upper one.
    heart = [(0.0, -0.016), (0.012, -0.003), (0.0165, 0.007), (0.0125, 0.0145), (0.0055, 0.0145), (0.0, 0.008), (-0.0055, 0.0145), (-0.0125, 0.0145), (-0.0165, 0.007), (-0.012, -0.003)]
    for z, tall, y, holes in ((h + 0.225, 0.074, 0.146, [heart]), (h + 0.115, 0.040, 0.131, [])):
        slat = [(-0.128, -tall / 2), (-0.06, -tall / 2 + 0.004), (0.06, -tall / 2 + 0.004), (0.128, -tall / 2), (0.128, tall / 2 - 0.006), (0.06, tall / 2 + 0.006), (-0.06, tall / 2 + 0.006), (-0.128, tall / 2 - 0.006)]
        ob = p.plate(paint, slat, 0.011, b=0.0015, holes=holes, long=0)
        P.warp(ob, lambda v: v + Vector((0, 0.020 * (1 - (v.x / 0.128) ** 2), 0)))
        f.place(ob, (0, y, z), (-7, 0, 0))
    # Webbing: once around the back, hanging open with its buckle.
    z = h + 0.165
    p.strap("linen.webbing", P.spline([(0.148, 0.138, z), (0.115, 0.166, z), (0, 0.174, z - 0.003), (-0.115, 0.166, z), (-0.148, 0.138, z - 0.002), (-0.152, 0.108, z - 0.020), (-0.156, 0.088, z - 0.075), (-0.158, 0.080, z - 0.170), (-0.153, 0.086, z - 0.300)], 2), 0.030, 0.0026)
    p.strap("linen.webbing", P.spline([(0.148, 0.138, z), (0.153, 0.106, z - 0.022), (0.157, 0.088, z - 0.080), (0.158, 0.084, z - 0.150)], 2), 0.030, 0.0026)
    p.buckle((0.159, 0.083, z - 0.170), (90, 0, 86), 0.046, 0.036)
    p.add(S.marks("wood.fresh", [((-0.05 + 0.016 * k + rnd(-0.003, 0.003), -0.075 + rnd(-0.008, 0.008), h + 0.0006), (0.0010, 0.0003, 0), (0.0035, 0.019, 0)) for k in range(5)]))
    return p.done(0.3)


def strokes(p, shape, lines, slot, width=0.0022):
    """Wax crayon on a sheet: polylines of (x, y) that follow its curl."""
    bm = bmesh.new()
    for line in lines:
        pts = [Vector(q) for q in line]
        for a, b in zip(pts, pts[1:]):
            d = b - a
            if d.length < 1e-6:
                continue
            side = Vector((-d.y, d.x)).normalized() * width * rnd(0.35, 0.65)
            quad = []
            for q in (a - side, b - side, b + side, a + side):
                v = shape(q.x, q.y)
                quad.append(bm.verts.new(v + Vector((0, 0, 0.0011))))
            bm.faces.new(quad)
    ob = S.raw(slot, bm)
    return p.add(P.outward(ob, (0, 0, 1)))


def around(x, y, r, n=9, squash=1.0):
    return [(x + r * math.cos(math.tau * k / n) + rnd(-1, 1) * r * 0.08, y + r * squash * math.sin(math.tau * k / n) + rnd(-1, 1) * r * 0.08) for k in range(n + 1)]


def figure(x, y, h, arms=0.5):
    """The way a child draws somebody."""
    r = h * 0.15
    neck, hips = y + h - 2 * r, y + h * 0.36
    return [around(x, y + h - r, r), [(x, neck), (x + rnd(-0.001, 0.001), hips)], [(x - h * 0.13, y), (x, hips), (x + h * 0.12, y)],
            [(x - h * arms * 0.5, neck - h * 0.20), (x, neck - h * 0.07), (x + h * arms * 0.5, neck - h * 0.18)]]


def scribble(x, y, w, h, n):
    """Filling in, pressed hard."""
    return [[(x + (w / 2 * (1 if k % 2 else -1)) * rnd(0.7, 1.05), y + h * k / n + rnd(-0.002, 0.002)) for k in range(n + 1)]]


def table_child():
    """The low table where they drew what they saw."""
    p = Prop("table-child")
    paint = "wood.blue"
    w, d, h = 0.96, 0.56, 0.50
    top = p.add(S.prism_z(paint, P.rrect(w, d, 0.05, 3), h - 0.024, h, bottom=True))
    f.dense(top, 0.13)
    f.rough(top, 0.0015, 5, 2)
    P.worn(top, lambda v: 0.35 + 0.5 * max(0.0, noise.noise(v * 6)))
    P.sooty(top, lambda v: 0.25 + 0.7 * max(0.0, noise.noise(v * 8 + Vector((4, 0, 0)))))
    for s in (-1, 1):
        p.box("wood.blue", (w - 0.16, 0.016, 0.062), (0, s * (d / 2 - 0.055), h - 0.055), b=0.002, segments=1, long=0)
        p.box("wood.blue", (0.016, d - 0.15, 0.062), (s * (w / 2 - 0.075), 0, h - 0.055), b=0.002, segments=1, long=1)
        for t in (-1, 1):
            leg(p, paint, (s * (w / 2 - 0.080), t * (d / 2 - 0.060), h - 0.024), (s * (w / 2 - 0.045), t * (d / 2 - 0.030), 0), 0.0215, 0.0135)
    z = h + 0.0012

    def sheet(at, turn, size=(0.297, 0.21), slot="paper"):
        shape = S.curled(size, 0.0045)
        S.page(p, (*at, z), turn, size, shape=shape, nx=5, ny=4, slot=slot)
        return shape

    class On:
        """Draw in the frame of a sheet."""

        def __init__(self, at, turn):
            self.at, self.turn = at, turn

        def __call__(self, shape, lines, slot, width=0.0022):
            with p.move((*self.at, z), (0, 0, self.turn)):
                strokes(p, shape, lines, slot, width)
    # A house, a sun, a family; one of them was crossed out.
    pen = On((-0.235, -0.115), 9)
    s = sheet(pen.at, pen.turn)
    pen(s, [[(-0.115, -0.075), (-0.115, -0.010), (-0.080, 0.028), (-0.045, -0.010), (-0.045, -0.075)], [(-0.115, -0.010), (-0.045, -0.010)], [(-0.090, -0.075), (-0.090, -0.045), (-0.074, -0.045), (-0.074, -0.075)]], "paper.red")
    pen(s, [around(0.105, 0.070, 0.016), *[[(0.105 + 0.021 * math.cos(a), 0.070 + 0.021 * math.sin(a)), (0.105 + 0.034 * math.cos(a), 0.070 + 0.034 * math.sin(a))] for a in [math.tau * k / 8 for k in range(8)]]], "paper.sun", 0.0026)
    pen(s, [*figure(0.000, -0.078, 0.066), *figure(0.034, -0.078, 0.058), *figure(0.064, -0.078, 0.036), *figure(0.088, -0.078, 0.030)], "paper.sky")
    pen(s, [*scribble(0.034, -0.082, 0.032, 0.066, 17), *scribble(0.030, -0.080, 0.026, 0.064, 13)], "paper.wax", 0.0030)
    # Beds in a row, and the one who stands beside them at night.
    pen = On((0.115, -0.085), -13)
    s = sheet(pen.at, pen.turn)
    beds = []
    for k in range(4):
        x = -0.118 + 0.052 * k
        beds += [[(x, -0.080), (x, -0.045)], [(x, -0.062), (x + 0.040, -0.062)], [(x + 0.040, -0.080), (x + 0.040, -0.054)], around(x + 0.007, -0.055, 0.0052, 7)]
    pen(s, beds, "paper.sky")
    tall = [*scribble(0.105, -0.082, 0.020, 0.120, 26), *scribble(0.103, -0.030, 0.026, 0.068, 15), *scribble(0.104, 0.044, 0.026, 0.030, 9),
            [(0.094, 0.030), (0.060, 0.000), (0.046, -0.044), (0.040, -0.052)], [(0.093, 0.026), (0.058, -0.006), (0.044, -0.050)], [(0.040, -0.052), (0.035, -0.044)], [(0.040, -0.052), (0.034, -0.055)], [(0.040, -0.052), (0.040, -0.062)],
            [(0.117, 0.028), (0.136, -0.020), (0.138, -0.074)]]
    pen(s, tall, "paper.wax", 0.0036)
    # The same, again, on a page that got wet; only red was left.
    pen = On((0.300, 0.130), 31)
    s = sheet(pen.at, pen.turn, (0.21, 0.297))
    pen(s, [*scribble(0.0, -0.110, 0.030, 0.150, 24), *scribble(0.0, 0.050, 0.040, 0.045, 11), [(-0.012, 0.030), (-0.070, -0.010), (-0.082, -0.080)], [(0.012, 0.030), (0.070, -0.005), (0.080, -0.085)]], "paper.blood", 0.0044)
    # Crayons, worn to stubs.
    for k, (x, y, a, slot, long) in enumerate(((0.005, 0.110, 24, "wood.red", 0.052), (-0.055, 0.145, -48, "plastic.black", 0.030), (0.080, 0.185, 72, "wood.blue", 0.060), (0.245, -0.215, -12, "wood.yellow", 0.041), (0.020, 0.150, 99, "plastic.black", 0.022))):
        with p.move((x, y, h + 0.0056), (0, 90, a)):
            p.turn(slot, [(0, 0), (0.0045, 0), (0.0050, 0.002), (0.0050, long - 0.008), (0.0015, long), (0, long)], 7, smooth=40)
    # Plate: what was on it dried a long time ago.
    with p.move((-0.285, 0.130, h), (0, 0, 40)):
        plate = p.turn("ceramic.white", [(0, 0.0015), (0.045, 0.0015), (0.050, 0.004), (0.066, 0.012), (0.082, 0.017), (0.084, 0.0195), (0.081, 0.0205), (0.064, 0.0155), (0.050, 0.0085), (0.030, 0.0068), (0, 0.0068)][::-1][::-1], 26, smooth=50)
        f.dense(plate, 0.022)
        P.bloody(plate, P.blot((0.012, -0.006, 0.008), 0.040, 6, 0.6, 30.0))
        P.sooty(plate, lambda v: 0.2 + 0.6 * max(0.0, noise.noise(v * 50)))
        # Spoon.
        with p.move((0.030, 0.010, 0.0150), (0, -10, 24)):
            p.turn("steel", [(0, -0.0035), (0.008, -0.0025), (0.0125, 0.0010), (0.0128, 0.0016), (0.0080, -0.0014), (0, -0.0024)][::1], 12, (0, 0, 0), smooth=70)
            p.sweep("steel", P.spline([(0.0115, 0, 0.0010), (0.030, 0, 0.0040), (0.060, 0, 0.0045), (0.088, 0, 0.0030)], 2), [(-0.0008, -0.0032), (0.0008, -0.0032), (0.0008, 0.0032), (-0.0008, 0.0032)], up=(0, 0, 1), smooth=60, scales=[0.7, 0.75, 0.8, 0.95, 1.2, 1.5, 1.3])
    # Tin cup on its side.
    with p.move((-0.105, 0.195, h + 0.0305), (90, 0, 64)):
        cup = p.turn("ceramic.ice", [(0, 0), (0.0285, 0), (0.0300, 0.003), (0.0305, 0.062), (0.0318, 0.064), (0.0300, 0.0655), (0.0290, 0.062), (0.0285, 0.004), (0, 0.004)], 18, smooth=45)
        P.dent(cup, (0.02, 0.022, 0.04), 0.03, (-0.004, -0.005, 0))
        p.tube("ceramic.ice", P.spline([(0.0300, 0, 0.052), (0.0480, 0, 0.049), (0.0500, 0, 0.030), (0.0300, 0, 0.018)], 3), 0.0026, 6)
    # Days counted in the wood, then nothing.
    tally = []
    for g_ in range(5):
        x = 0.255 + 0.034 * g_ - (0.170 if g_ > 2 else 0)
        y = -0.150 - (0.045 if g_ > 2 else 0)
        n = 4 if g_ < 4 else 2
        for k in range(n):
            tally.append(((x + 0.0058 * k + rnd(-0.0008, 0.0008), y + rnd(-0.002, 0.002), h + 0.0014), (0.00085, 0, 0), (rnd(-0.0012, 0.0012), 0.0125, 0)))
        if n == 4:
            tally.append(((x + 0.0088, y, h + 0.0016), (0.0004, 0.0008, 0), (0.0145, -0.0065, 0)))
    p.add(S.marks("wood.fresh", tally))
    return p.done(0.25)


PROPS = {"toy-horse": toy_horse, "doll": doll, "blocks": blocks, "chair-child": chair_child, "table-child": table_child}
