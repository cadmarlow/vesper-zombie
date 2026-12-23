# Nave: compound piers, arcade, clerestory and ribbed vaults.
#
# Plan: piers every 5 m on two lines 10 m apart. The nave wall is centred on
# the pier line (y = 0 here), its nave side toward -Y. All modules of a bay
# meet at x = +-2.5, behind the wall shafts.
import math, random
import bmesh
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from carving import boss, bundle, capital as leafy
from stone import (Arch, M, arc, arch_loft, bond, build, chip, cluster, core, done, gather, inside, leaded, loft, masonry,
                   moulding, quad, ragged, rock, sill, slab, stain, tint_faces, tracery, uv_box)

NEEDS = ("carving",)
HALF = 2.5
SPRING, APEX, STRING = 4.4, 6.9, 7.6
CLEAR = 12.2
FACE, UPPER = 0.35, 0.30  # half thickness of the arcade and of the clerestory
VAULT, CROWN = 8.6, 12.6

# Attic base and bell of the capital: (height, how much the shafts swell).
BASE = [(0.0, 0.068), (0.02, 0.085), (0.045, 0.079), (0.06, 0.055), (0.09, 0.037), (0.11, 0.049), (0.13, 0.051),
        (0.15, 0.03), (0.18, 0.0)]


# ---------------------------------------------------------------------- piers
def pier_members():
    m = []
    for k in range(4):
        b = 90 * k
        c, s = math.cos(math.radians(b)), math.sin(math.radians(b))
        m.append((0.305 * c, 0.305 * s, 0.11, 9, b))
        m.append((0, 0, 0.3, 1, b + 28))
        d = math.radians(b + 45)
        m.append((0.325 * math.cos(d), 0.325 * math.sin(d), 0.062, 6, b + 45))
        m.append((0, 0, 0.3, 1, b + 62))
    return m


def pier_shaft(material, members, z0, z1, gone=None, drum=0.62, base=True, top=None):
    """Base mouldings and drums. gone(z) -> members missing there."""
    rings, tones, joints = [], [], []
    spans, i = [], 0
    for x, y, r, seg, b in members:
        spans.append((i, i + seg + 1))
        i += seg + 1

    def ring(z, grow, turn=0.0, shift=(0, 0)):
        pts = cluster(members, grow)
        for k in gone(z) if gone else ():
            for q in range(*spans[k]):
                x, y = pts[q]
                d = math.hypot(x, y)
                pts[q] = (x / d * 0.292, y / d * 0.292)
        c, s = math.cos(turn), math.sin(turn)
        rings.append([Vector((x * c - y * s + shift[0], x * s + y * c + shift[1], z)) for x, y in pts])

    def band(t=0.0, joint=False):
        if joint:
            joints.append(len(tones))
        tones.append(t)

    z = z0
    if base:
        t = random.random() * 0.2
        for h, g in BASE:
            if rings:
                band(t)
            ring(z0 + h, g)
        z = z0 + BASE[-1][0]
    n = max(1, round((z1 - z) / drum))
    cuts = [z + (z1 - z) * k / n + (random.uniform(-0.09, 0.09) if 0 < k < n else 0) for k in range(n + 1)]
    for a, b in zip(cuts, cuts[1:]):
        turn, shift = random.uniform(-0.008, 0.008), (random.uniform(-0.003, 0.003), random.uniform(-0.003, 0.003))
        if rings:
            band(0, True)
        ring(a + 0.006, 0, turn, shift)
        band(random.random() * 0.25)
        ring(b - 0.006, 0, turn, shift)
    if top:
        top(rings, band)
    return loft(material, rings, smooth=42, tones=tones, joints=set(joints))


def plinth(material, z1, half=0.5):
    """Two squared courses under the base, bruised by eight centuries."""
    parts = []
    z = 0.0
    for h, s in ((z1 * 0.58, half), (z1 * 0.42, half - 0.022)):
        b = f.box(material, (2 * s, 2 * s, h - 0.006), (0, 0, z + h / 2), b=0.014, segments=2)
        f.dense(b, 0.26)
        f.rough(b, 0.006, 5, random.random() * 50)
        parts.append(tint_faces(chip(b, 0.3, 0.035, angle=20), random.random() * 0.2))
        z += h
    return parts


def griffe(material, bearing, z):
    """Leaf-shaped spur filling the corner of the plinth below the base."""
    a = math.radians(bearing)
    d, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    rings = []
    for s, w, h in ((0.43, 0.075, 0.075), (0.52, 0.07, 0.055), (0.58, 0.045, 0.045), (0.635, 0.012, 0.018)):
        p = d * s + Vector((0, 0, z))
        rings.append([p - side * w, p - side * w * 0.5 + Vector((0, 0, h * 0.75)), p + Vector((0, 0, h)),
                      p + side * w * 0.5 + Vector((0, 0, h * 0.75)), p + side * w])
    return loft(material, rings, closed=False, cap=(False, True), smooth=50, flip=True)


def pier_capital(material, members, z0, z1, broken=0.1, triangles=1900, wear=0.004):
    """Two rows of leaves: tall crockets under the abacus, broad ones between."""
    leaves = []
    for k in range(16):
        b = 22.5 * k + random.uniform(-2, 2)
        near = [m for m in members if m[0] or m[1]] + [(0, 0, 0.3)]
        a = math.radians(b)
        r = max((x * math.cos(a) + y * math.sin(a)) + math.sqrt(max(0, m[2] ** 2 - (x * math.sin(a) - y * math.cos(a)) ** 2))
                for m in near for x, y in [m[:2]] if abs(x * math.sin(a) - y * math.cos(a)) < m[2] and x * math.cos(a) + y * math.sin(a) >= 0)
        corner = abs((b + 45) % 90 - 45) > 30
        if k % 2 == 0:
            if random.random() < broken:
                leaves.append(dict(bearing=b, r=r, z0=z0 + 0.03, z1=z0 + (z1 - z0) * 0.7, width=0.085, out=0.03, curl=False))
            else:
                leaves.append(dict(bearing=b, r=r, z0=z0 + 0.03, z1=z1 - 0.012, width=0.098 if corner else 0.088,
                                   out=0.125 if corner else 0.075))
        else:
            leaves.append(dict(bearing=b, r=r, z0=z0 + 0.03, z1=z0 + (z1 - z0) * random.uniform(0.6, 0.7), width=0.098, out=0.045,
                               curl=False))
    bell = [(0, 0.026), (0.07, 0.026), (0.1, 0.006), (0.5, 0.01), (0.82, 0.028), (0.95, 0.07), (1, 0.075)]
    return leafy(material, members, z0, z1, leaves, bell, triangles=triangles, wear=wear)


def damp(height=0.9, strength=0.55, top=None):
    """Rising damp at the foot of a wall, soot or seepage from the top."""
    seed = Vector((random.random() * 40, random.random() * 40, 0))
    def fn(c):
        n = noise.fractal(c * 0.9 + seed, 1, 2, 3)
        k = strength * max(0, min(1, 1.25 - (c.z / height) + n * 0.55))
        if top:
            z, reach, gain = top
            k = max(k, gain * max(0, min(1, 1 - (z - c.z) / reach + n * 0.7)))
        return k
    return fn


def pier_a():
    S = M("limestone")
    m = pier_members()
    parts = plinth(S, 0.33)
    parts.append(chip(pier_shaft(S, m, 0.33, 3.7), 0.03, 0.016))
    parts += [griffe(S, b, 0.33) for b in (45, 135, 225, 315)]
    parts.append(pier_capital(S, m, 3.7, 4.16))
    parts.append(slab(S, [(4.155, 0.43), (4.19, 0.44), (4.235, 0.488), (4.25, 0.5), (4.34, 0.5), (4.358, 0.485), (SPRING, 0.485)]))
    ob = gather(parts)
    stain(ob, damp(0.8, 0.6, (4.4, 0.8, 0.25)))
    return done(ob, "pier-a")


def worn_block(material, z0, z1, erosion=0.02, base=False, top=None, gone=None, voxel=0.016, triangles=1300, bites=0.05):
    """Length of the pier sculpted instead of turned: mouldings gnawed by the
    weather, or a broken end. top(x, y): height of the break."""
    g = clay.Grid((-0.58, -0.58, z0 - 0.04), (0.58, 0.58, z1 + 0.06), voxel)
    p = g.p
    members = [m for i, m in enumerate(pier_members()) if not gone or i not in gone]
    z = p[..., 2]
    grow = np.interp(z, [0.33 + h for h, _ in BASE], [s for _, s in BASE]) if base else 0.0
    field = bundle(p, members, grow)
    if base:
        field = np.maximum(field, 0.32 - z)
        plinth_ = np.minimum(clay.slabbox(p, (0, 0, 0.095), (0.5, 0.5, 0.097), 0.012), clay.slabbox(p, (0, 0, 0.26), (0.478, 0.478, 0.072), 0.012))
        field = np.minimum(field, plinth_)
    seed = random.random() * 40
    # Weather works from the open side; the seam with the next drum stays true.
    fade = np.clip((z1 - z) / 0.12, 0, 1) if not top else 1.0
    n = clay.fbm(p * 2.6, 4, seed)
    field = field + fade * (erosion * (0.6 + 1.6 * n + 0.7 * np.abs(clay.fbm(p * 8, 3, seed + 2)))
                            + bites * np.clip((clay.fbm(p * 1.9, 2, seed + 5) - 0.18) * 5, 0, 1))
    if top is not None:
        field = np.maximum(field, z - top(p))
    field = np.maximum(field, np.maximum(z0 - z, z - z1 - (0.05 if top is not None else 0)))
    ob = g.mesh(field, material)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    flat = [q for q in bm.faces if abs(q.normal.z) > 0.95 and (q.calc_center_median().z < z0 + 0.01 or (top is None and q.calc_center_median().z > z1 - 0.01))]
    bmesh.ops.delete(bm, geom=flat, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    clay.reduce(ob, triangles, angle=50)
    return uv_box(ob)


def pier_b():
    S = M("limestone")
    m = pier_members()
    lost = 2 * 4 + 2  # a thin shaft of the south side, torn off above the base
    parts = [worn_block(S, 0.0, 0.62, 0.022, base=True, triangles=1500)]
    gone = lambda z: (lost, 12) if 1.15 < z < 3.02 else (lost,) if 0.95 < z < 3.3 else ()
    shaft = pier_shaft(S, m, 0.62, 3.7, gone=gone, base=False, drum=0.36)
    seed = random.random() * 30

    def gnaw(co, no):
        flat = np.abs(no[:, 2]) < 0.6
        k = np.clip(clay.fbm(co * (3.1, 3.1, 1.3), 3, seed) + 0.1, 0, 1)
        return -1.0 * flat * (0.006 + 0.06 * k) * np.clip((co[:, 2] - 0.62) * 8, 0, 1) * np.clip((3.7 - co[:, 2]) * 8, 0, 1)
    clay.push(shaft, gnaw)
    parts.append(chip(shaft, 0.12, 0.03))
    parts.append(pier_capital(S, m, 3.7, 4.16, broken=0.55, triangles=1500, wear=0.016))
    abacus = slab(S, [(4.155, 0.43), (4.19, 0.44), (4.235, 0.488), (4.25, 0.5), (4.34, 0.5), (4.358, 0.485), (SPRING, 0.485)], chips=0.5)
    parts.append(abacus)
    ob = gather(parts)
    stain(ob, damp(1.3, 0.8, (4.4, 1.6, 0.5)))
    return done(ob, "pier-b")


def hoop(material, z, height=0.075, gap=None):
    """Flat iron bent around the shafts by some old repair. gap: bearing of
    the place where it burst open."""
    rings = []
    turns = [k * 22.5 for k in range(17)]
    if gap is not None:
        turns = [gap + 14 + k * 332 / 16 for k in range(17)]
    for i, b in enumerate(turns):
        a = math.radians(b)
        r = 0.421 - 0.022 * (1 - abs((b % 90) / 45 - 1)) - (0.006 if round(b / 22.5) % 2 else 0)
        spring = 0.05 * max(0, 1 - min(i, 16 - i) / 2.5) if gap is not None else 0
        c, s = math.cos(a), math.sin(a)
        rings.append([Vector((c * q, s * q, z + h + spring * 0.7 * (1 if i < 8 else -1)))
                      for q, h in ((r + spring, 0), (r + 0.012 + spring, 0), (r + 0.012 + spring, height), (r + spring, height))])
    band = loft(material, rings, cap=(gap is not None, gap is not None), smooth=25, flip=True)
    a = math.radians(turns[8])
    at = (math.cos(a) * 0.43, math.sin(a) * 0.43, z + height / 2)
    ears = [f.place(f.box(material, (0.014, 0.05, height), (0.02, s * 0.016, 0), b=0), at, (0, 0, turns[8])) for s in (-1, 1)]
    bolt = f.place(f.lathe(material, [(0, -0.045), (0.016, -0.045), (0.016, -0.03), (0.008, -0.03), (0.008, 0.03), (0.018, 0.03), (0.018, 0.045), (0, 0.045)], 6),
                   at, (90, 0, turns[8]))
    return [band, bolt, *ears]


def pier_broken():
    """Burst open by the fire: halfway up only the rubble heart is left, and
    everything above still rests on it. Two iron hoops hold what they can."""
    S, R, I = M("limestone"), M("masonry"), M("rust")
    m = pier_members()
    seed = random.random() * 40
    z0, z1 = 1.12, 3.36
    g = clay.Grid((-0.52, -0.52, z0 - 0.04), (0.52, 0.52, z1 + 0.04), 0.018)
    p = g.p
    z, r = p[..., 2], np.hypot(p[..., 0], p[..., 1])
    # The dressing fell stone by stone: each side has lost its own height.
    bearing = np.degrees(np.arctan2(p[..., 1], p[..., 0])) + 16 * clay.noise3(p * 2.4, seed)
    side = np.floor(bearing / 45 + 0.5).astype(int) % 8
    low = np.array([1.72, 2.02, 1.86, 1.6, 1.5, 1.42, 1.24, 1.36])[side]
    high = np.array([2.86, 2.62, 2.5, 2.72, 2.92, 3.12, 3.24, 3.02])[side]
    near, _ = clay.cells(p * (5.5, 5.5, 4.5), seed)
    torn = 0.17 * (near - 0.45) + 0.035 * clay.fbm(p * 8, 3, seed + 1)
    breach = np.maximum(np.maximum(low - z, z - high) + torn, 0.16 - r)
    fade = np.clip(np.minimum(z - z0, z1 - z) / 0.1, 0, 1)
    face = bundle(p, m, 0.0) + fade * 0.012 * (0.5 + 1.6 * clay.fbm(p * 2.6, 4, seed + 2))
    shell = g.mesh(np.maximum(np.maximum(face, -breach), np.maximum(z0 - z, z - z1)), S)
    parts = [worn_block(S, 0.0, 0.62, 0.014, base=True, triangles=1200, bites=0.03),
             chip(pier_shaft(S, m, 0.62, z0, base=False), 0.1, 0.025),
             uv_box(clay.reduce(shell, 2300, angle=45)),
             chip(pier_shaft(S, m, z1, 3.7, base=False), 0.1, 0.025)]
    # The beds of the two sound drums show where the worn ones shrank back.
    for h, turn in ((z0 - 0.004, 1), (z1 + 0.004, -1)):
        parts.append(tint_faces(quad(S, [(x, y, h) for x, y in cluster(m, -0.004)][::turn]), 0.3))
    # The heart: small rubble in a mortar the rain keeps washing out.
    near, second = clay.cells(p * (7, 7, 9.5), seed + 3)
    heart = r - (0.212 + 0.045 * np.clip((second - near) * 3.2, 0, 1) + 0.05 * clay.fbm(p * 2.2, 2, seed + 4))
    parts.append(uv_box(clay.reduce(g.mesh(np.maximum(heart, np.maximum(z0 + 0.05 - z, z - z1 + 0.05)), R), 800, angle=40)))
    parts.append(pier_capital(S, m, 3.7, 4.16, broken=0.5, triangles=1300, wear=0.016))
    parts.append(slab(S, [(4.155, 0.43), (4.19, 0.44), (4.235, 0.488), (4.25, 0.5), (4.34, 0.5), (4.358, 0.485), (SPRING, 0.485)], chips=0.5))
    parts += hoop(I, 1.02) + hoop(I, 3.42, gap=250)
    # What fell, caught on the plinth and around it.
    for x, y, s in ((0.62, -0.25, 0.26), (0.42, 0.66, 0.18), (-0.66, 0.2, 0.15), (0.76, 0.1, 0.12), (0.2, -0.7, 0.1), (-0.3, -0.68, 0.22)):
        q = rock(S, (s * 1.4, s, s * 0.8), 2)
        f.place(q, rot=(random.uniform(-15, 15), random.uniform(-15, 15), random.uniform(0, 360)))
        parts.append(f.place(q, (x, y, -min(v.co.z for v in q.data.vertices) - 0.01)))
    ob = gather(parts)
    stain(ob, damp(1.0, 0.7, (4.4, 1.2, 0.35)))
    return done(ob, "pier-broken")


# --------------------------------------------------------------------- arcade
def arcade_profile():
    """Section of the arch: two rolled orders and a hood mould toward the nave,
    one plain order toward the aisle."""
    p = [(0.57, -FACE), (0.555, -FACE - 0.052), (0.515, -FACE - 0.066), (0.475, -FACE - 0.05), (0.462, -FACE)]
    p += [(0.365, -FACE), (0.36, -FACE + 0.02)]
    p += arc(0.31, -0.3, 0.056, -50, -220, 5)
    p += [(0.25, -0.225), (0.2, -0.19), (0.125, -0.185)]
    p += arc(0.06, -0.135, 0.06, -40, -220, 5)
    p += [(0.0, -0.06), (0.0, 0.06)]
    p += arc(0.06, 0.135, 0.06, 220, 40, 5)
    p += [(0.14, 0.2), (0.14, 0.29), (0.2, FACE)]
    return p


def wall_shaft(material, z0, z1, face, capital=None, base=False, drum=0.7, chance=0.03):
    """Both halves of the bundle that climbs the wall at the module's edges."""
    m = [(0, -0.03, 0.11, 6, -90), (0.17, 0.0, 0.06, 5, 0)]
    out = []
    for side in (1, -1):
        rings, tones, joints = [], [], []

        def ring(z, g, dx=0.0):
            pts = cluster(m, g, ends=(-90, 60))
            rings.append([Vector((-side * HALF + side * max(0, x + dx), face + min(y, 0.04), z)) for x, y in pts])

        if base:
            for h, g in BASE:
                if rings:
                    tones.append(0.1)
                ring(z0 + h * 0.8, g * 0.8)
            z = z0 + BASE[-1][0] * 0.8
        else:
            z = z0
        end = z1 if not capital else z1 - 0.36
        n = max(1, round((end - z) / drum))
        for k in range(n):
            a, b = z + (end - z) * k / n, z + (end - z) * (k + 1) / n
            if rings:
                joints.append(len(tones))
                tones.append(0)
            dx = random.uniform(-0.003, 0.003)
            ring(a + (0.005 if k else 0), 0, dx)
            tones.append(random.random() * 0.25)
            ring(b - (0.005 if k < n - 1 else 0), 0, dx)
        s = loft(material, rings, closed=False, smooth=42, tones=tones, joints=set(joints), flip=side < 0)
        out.append(chip(s, chance, 0.015))
        if capital:
            whole = [m[0], m[1], (-0.17, 0.0, 0.06, 5, 180)]
            turn = lambda b: b if side > 0 else -180 - b
            out.append(leafy(material, whole, end, end + 0.245, [
                dict(bearing=turn(-60), r=0.135, z0=end + 0.02, z1=end + 0.235, width=0.07, out=0.05),
                dict(bearing=turn(-14), r=0.205, z0=end + 0.02, z1=end + 0.235, width=0.066, out=0.045),
                dict(bearing=turn(-37), r=0.12, z0=end + 0.02, z1=end + 0.17, width=0.06, out=0.05, curl=False),
            ], [(0, 0.022), (0.08, 0.022), (0.12, 0.004), (0.7, 0.01), (1, 0.05)], voxel=0.0095, triangles=420,
                at=(-side * HALF, face), cut=[((0, 0, 0), (-side, 0, 0)), ((0, 0.03, 0), (0, 1, 0))]))
            rings = []
            for h, w, d in ((0.24, 0.24, 0.17), (0.265, 0.255, 0.19), (0.29, 0.295, 0.235), (0.34, 0.295, 0.235), (0.36, 0.28, 0.22)):
                rings.append([Vector((-side * HALF, face - d, end + h)), Vector((-side * (HALF - w + 0.1), face - d, end + h)),
                              Vector((-side * (HALF - w), face - d + 0.1, end + h)), Vector((-side * (HALF - w), face + 0.03, end + h))])
            out.append(chip(loft(material, rings, closed=False, cap=(True, True), smooth=30, flip=side < 0), 0.2, 0.02))
    return out


def string_course(material, face, z0, z1, out=0.09, side=-1, x0=-HALF, x1=HALF):
    """Moulded band between two storeys: drip, hollow, roll."""
    h = z1 - z0
    p = [(0.0, 0.0), (0.02, 0.0), (0.035, 0.2 * h), (0.06, 0.38 * h), (out, 0.46 * h), (out, 0.78 * h), (0.0, h)]
    ob = moulding(material, [(-d, z0 + z) for d, z in p], x0, x1, 0.85)
    if side > 0:
        f.place(ob, rot=(0, 0, 180))
    return chip(f.place(ob, (0, face, 0)), 0.1, 0.02)


def arcade():
    S = M("limestone")
    arch = Arch(2.05, APEX - SPRING, SPRING)
    front, back = arch.outline(0.56, SPRING - 0.1, 10), arch.outline(0.195, SPRING - 0.1, 9)
    parts = [arch_loft(S, arch, arcade_profile(), stones=8, limit=HALF)]
    parts.append(masonry(S, bond(-HALF, HALF, SPRING, 7.44), -FACE, holes=[front]))
    parts.append(masonry(S, bond(-HALF, HALF, SPRING, STRING, (0.34, 0.46), (0.6, 1.2)), FACE, back=True, holes=[back]))
    parts.append(string_course(S, -FACE, 7.42, STRING))
    parts += wall_shaft(S, SPRING, STRING, -FACE)
    # Next to a ruined bay the end of this one is in full view.
    parts += closing(S, HALF, -FACE, FACE, SPRING, STRING)
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (STRING, 1.6, 0.35)))
    return done(ob, "arcade", ground=False)


def loose(material, spots):
    """Stones still lying on a broken edge: (x, y, z, size)."""
    out = []
    for x, y, z, s in spots:
        r = rock(material, (s * random.uniform(1.1, 1.7), s * random.uniform(0.8, 1.1), s * random.uniform(0.6, 0.85)), 2)
        out.append(f.place(r, (x, y, z), (random.uniform(-12, 12), random.uniform(-14, 14), random.uniform(0, 360))))
    return out


def turned(outline):
    """The same outline seen from the other side of the wall."""
    return [(-x, z) for x, z in outline]


def arcade_broken():
    S, R = M("limestone"), M("masonry")
    arch = Arch(2.05, APEX - SPRING, SPRING)
    front, back = arch.outline(0.56, SPRING - 0.1, 10), arch.outline(0.195, SPRING - 0.1, 9)
    fallen = ragged([(-0.62, 6.75), (-0.38, 7.05), (-0.75, 7.3), (-0.55, 8.2), (3.4, 8.2), (3.4, 6.3), (2.35, 6.15), (2.0, 5.75), (1.72, 5.95),
                     (1.1, 5.2), (0.2, 6.0)], 0.13)
    parts = [arch_loft(S, arch, arcade_profile(), stones=8, limit=HALF, span=(-1, -0.3)),
             arch_loft(S, arch, arcade_profile(), stones=8, limit=HALF, span=(0.72, 1))]
    edge = (-HALF, SPRING, HALF, STRING)
    parts.append(masonry(S, bond(-HALF, HALF, SPRING, 7.44), -FACE, holes=[front], fallen=[fallen], border=edge, worn=0.2))
    parts.append(masonry(S, bond(-HALF, HALF, SPRING, STRING, (0.34, 0.46), (0.6, 1.2)), FACE, back=True, holes=[back],
                         fallen=[turned(fallen)], border=edge, worn=0.2))
    soffit = arch.outline(0.32, SPRING - 0.5, 10)
    parts.append(core(R, lambda x, z: not inside(fallen, x, z) and not inside(soffit, x, z), -HALF, HALF, -FACE, FACE, SPRING, STRING,
                      bite=0.045, triangles=700))
    parts.append(string_course(S, -FACE, 7.42, STRING, x1=-0.85))
    parts += wall_shaft(S, SPRING, STRING, -FACE)[:1]
    parts += wall_shaft(S, SPRING, SPRING + 1.1, -FACE)[1:]
    parts += closing(S, HALF, -FACE, FACE, SPRING, STRING, (-1,)) + closing(S, HALF, -FACE, FACE, SPRING, 5.95, (1,))
    parts += loose(S, [(2.1, 0.02, 6.0, 0.26), (-1.2, 0.1, 7.62, 0.22)])
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (STRING, 2.2, 0.45)))
    return done(ob, "arcade-broken", ground=False)


# ----------------------------------------------------------------- clerestory
def window_profile(y0, y1, glass, splay=0.26, out=0.16):
    """Reveal of a window: roll on the inner arris, splay to the glass, hollow
    splay outside. u is measured from the edge of the lights."""
    p = [(splay + 0.12, y0)] + arc(splay + 0.045, y0 + 0.02, 0.05, -60, -200, 4)
    p += [(splay - 0.02, y0 + 0.07), (0.05, glass - 0.1), (0.05, glass - 0.06), (0.0, glass - 0.06), (0.0, glass + 0.06),
          (0.05, glass + 0.06), (out * 0.55, glass + 0.12), (out, y1 - 0.02), (out + 0.03, y1)]
    return p


def cheeks(material, arch, profile, base, ground):
    """The jambs carried on below base, down to the sloping sill: without them
    one looks into the wall at both ends of the sill. ground(y): its height."""
    parts = []
    for side in (1, -1):
        rings = [[Vector((side * (arch.a + u), y, min(base, ground(y) - 0.02) if low else base)) for u, y in profile] for low in (True, False)]
        parts.append(uv_box(loft(material, rings, closed=False, smooth=35, flip=side > 0)))
    return parts


def window(material, arch, base, y0, y1, glass, tints, left=0.35, splay=0.26, out=0.16, stones=6, net=0.75, bar=0.05):
    """Moulded reveal, sloped sills, tracery and what is left of the glass."""
    profile = window_profile(y0, y1, glass, splay, out)
    parts = [arch_loft(material, arch, profile, base=base, stones=stones)]
    a = arch.a
    parts += sill(material, a + splay + 0.04, y0, base - 0.3, glass, base + 0.03)
    parts += [f.place(q, rot=(0, 0, 180)) for q in sill(material, a + out + 0.03, -y1, base - 0.16, -glass, base + 0.03)]
    parts += cheeks(material, arch, profile, base, lambda y: float(np.interp(y, [y0, glass, y1], [base - 0.3, base + 0.03, base - 0.16])))
    stone, lights = tracery(material, arch, base, glass, bar=bar)
    parts.append(chip(stone, 0.05, 0.014))
    return parts + leaded(lights, glass, tints, left, net=net)


def closing(material, x, y0, y1, z0, z1, sides=(-1, 1)):
    """Ends of a module, in courses with their joints: in full view wherever
    the next bay is lower or gone."""
    # Its own dice: the rest of the piece must not change with the ends.
    dice = random.Random(f"{x} {y0} {z0} {z1}")
    verts, faces, uvs, tone, joint = [], [], [], [], []

    def face(s, a, b, lo, hi, t, j):
        ring = [(a, lo), (b, lo), (b, hi), (a, hi)]
        ring = ring if s > 0 else ring[::-1]
        faces.append([len(verts) + k for k in range(4)])
        verts.extend((s * x, y, z) for y, z in ring)
        du, dv = dice.random() * 3, dice.random() * 3
        uvs.extend((y + du, z + dv) for y, z in ring)
        tone.append(t)
        joint.append(j)

    g = 0.01
    for s in sides:
        z = z0
        while z < z1 - 1e-6:
            top = z + dice.uniform(0.28, 0.42)
            top = z1 if z1 - top < 0.2 else top
            cuts = [y0, y1]
            if y1 - y0 > 0.3 and dice.random() < 0.6:
                cuts.insert(1, y0 + (y1 - y0) * dice.uniform(0.32, 0.68))
            for a, b in zip(cuts, cuts[1:]):
                last = b == y1
                face(s, a, b if last else b - g, z, top - g, dice.random() ** 1.5 * 0.4, 0)
                if not last:
                    face(s, b - g, b, z, top - g, 0, 1)
            face(s, y0, y1, top - g, top, 0, 1)
            z = top
    return [build(verts, faces, material, uvs, None, tone, joint)]


CLERE = dict(a=0.85, h=1.35, z=10.05)
SILL = 8.2


def clerestory():
    S = M("limestone")
    arch = Arch(**CLERE)
    parts = window(S, arch, SILL, -UPPER, UPPER, 0.04, ("glass.blue", "glass.red"), left=0.3)
    front, back = arch.outline(0.375, SILL - 0.3, 9), arch.outline(0.185, SILL - 0.16, 9)
    parts.append(masonry(S, bond(-HALF, HALF, STRING, CLEAR, (0.32, 0.44), (0.55, 1.05)), -UPPER, holes=[front]))
    parts.append(masonry(S, bond(-HALF, HALF, STRING, CLEAR, (0.4, 0.55), (0.8, 1.5)), UPPER, back=True, holes=[back]))
    parts += wall_shaft(S, STRING, VAULT, -UPPER - 0.05, capital=True)
    parts += closing(S, HALF, -UPPER, UPPER, STRING, CLEAR)
    parts.append(quad(S, [(-HALF, -UPPER, CLEAR), (HALF, -UPPER, CLEAR), (HALF, UPPER, CLEAR), (-HALF, UPPER, CLEAR)]))
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (CLEAR + 0.6, 3.2, 0.6)))
    return done(ob, "clerestory", ground=False)


def clerestory_broken():
    S, R = M("limestone"), M("masonry")
    arch = Arch(**CLERE)
    # What is left: two horns on both sides of the lost window.
    fallen = ragged([(-2.75, 10.55), (-2.2, 10.35), (-1.75, 9.75), (-1.32, 9.6), (-1.12, 8.9), (-1.1, SILL - 0.28), (-0.2, SILL - 0.3),
                     (0.6, SILL - 0.42), (1.12, SILL - 0.2), (1.2, 8.75), (1.62, 9.0), (1.85, 9.6), (2.3, 9.75), (2.75, 10.2), (2.75, 12), (-2.75, 12)], 0.1)
    edge = (-HALF, STRING, HALF, 11)
    parts = []
    for y, back, hole in ((-UPPER, False, fallen), (UPPER, True, turned(fallen))):
        parts.append(masonry(S, bond(-HALF, HALF, STRING, 11, (0.32, 0.44), (0.5, 0.95)), y, back=back, fallen=[hole], border=edge, worn=0.22))
    parts.append(core(R, lambda x, z: not inside(fallen, x, z), -HALF, HALF, -UPPER, UPPER, STRING, 11, triangles=900))
    # One jamb of the window still climbs, with a stump of its arch.
    parts.append(arch_loft(S, arch, window_profile(-UPPER, UPPER, 0.04), base=SILL - 0.34, stones=7, span=(-1, -0.99)))
    # Its bed, where the wall fell away behind it.
    a, b = (-arch.a - 0.38, -UPPER), (-arch.a - 0.19, UPPER)
    bed = f.dense(quad(R, [(*a, SILL - 0.4), (*a, CLERE["z"]), (*b, CLERE["z"]), (*b, SILL - 0.4)]), 0.5)
    parts.append(tint_faces(bed, 0.3))
    parts += wall_shaft(S, STRING, VAULT, -UPPER - 0.05, capital=True)[:3]
    parts += wall_shaft(S, STRING, VAULT - 0.35, -UPPER - 0.05)[1:]
    parts += closing(S, HALF, -UPPER, UPPER, STRING, 9.6)
    parts += loose(S, [(-1.5, 0, 9.62, 0.28), (0.5, 0.1, SILL - 0.4, 0.34)])
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (10.4, 2.0, 0.5)))
    return done(ob, "clerestory-broken", ground=False)


# --------------------------------------------------------------------- vaults
_C = 0.345


def curve(s):
    """Pointed profile of a cell: 1 at the ridge (s = 0), 0 at the springing."""
    s = min(1.0, abs(s))
    return math.sqrt(max(0.0, (1 + _C) ** 2 - (s + _C) ** 2)) / 1.3


class Vault:
    """Quadripartite vault. a, b: where the web meets the springing line; the
    ribs hang below it. edge: how much the ridges climb or sink toward the
    side walls (x) and toward the transverse arches (y)."""

    def __init__(self, x, y, a, b, z, crown, edge):
        self.x, self.y, self.a, self.b, self.z, self.h, self.edge = x, y, a, b, z, crown - z, edge

    def height(self, x, y):
        u, v = min(1, abs(x) / self.a), min(1, abs(y) / self.b)
        hi, lo = max(u, v), min(u, v)
        k = (hi - lo) / max(1e-6, 1 - lo) if hi < 1 else 1.0
        return self.z + curve(lo) * (self.h + self.edge[0 if u > v else 1] * k * k)

    def diagonal(self, s):
        return Vector((self.a * s, self.b * s, self.height(self.a * s, self.b * s)))


# Section of a rib: (lateral, depth below the web), chamfers then a big roll.
RIB = [(-0.125, -0.04), (-0.125, 0.1), (-0.085, 0.15)]
RIB += [(0.078 * math.cos(math.radians(a)), 0.235 + 0.078 * math.sin(math.radians(a))) for a in (205, 165, 125, 90, 55, 15, -25)]
RIB += [(0.085, 0.15), (0.125, 0.1), (0.125, -0.04)]


def rib(material, points, profile=RIB, scale=1.0, gap=0.012, half=0, tone=0.25, keep=None, shut=False):
    """Rib hung under a vault along a path lying in a vertical plane, one pair
    of points per voussoir. half: +-1 keeps the side toward +-lateral only,
    for the transverse arches shared by two bays. shut: closes both ends."""
    pts = [Vector(p) for p in points]
    run = pts[-1] - pts[0]
    flat = Vector((run.x, run.y, 0)).normalized()
    side = Vector((-flat.y, flat.x, 0))
    prof = [(w * scale, d * scale) for w, d in profile if w * half >= -1e-6]
    if half:
        # The cut side is closed: next to an open bay it is in full view.
        shut = (0, -0.04 * scale)
        prof = [shut] + prof if half > 0 else prof + [shut]
    middle = sum((p for p in pts), Vector()) / len(pts)
    middle.z = min(p.z for p in pts) - 1

    def down(k):
        t = (pts[min(len(pts) - 1, k + 1)] - pts[max(0, k - 1)]).normalized()
        d = side.cross(t)
        return d if d.dot(middle - pts[k]) > 0 else -d

    out, rings, tones, joints = [], [], [], []

    def flush(end):
        if len(rings) > 1:
            out.append(loft(material, list(rings), closed=False, cap=(shut or bool(out) or end == 2, shut or bool(end)), smooth=40,
                            tones=list(tones), joints=set(joints), uv=(random.random(), random.random())))
        rings.clear(), tones.clear(), joints.clear()

    started = True
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        if keep and not keep((a + b) / 2):
            flush(1)
            started = False
            continue
        t = (b - a).normalized() * gap / 2
        jw, jd = (0 if half else random.uniform(-0.004, 0.004)), random.uniform(-0.004, 0.004)
        if rings:
            joints.append(len(tones))
            tones.append(0)
        for p, d in ((a + t, down(i)), (b - t, down(i + 1))):
            rings.append([p + side * (w + jw) + d * (h + jd) for w, h in prof])
        tones.append(random.random() * tone)
    flush(0 if started else 2)
    return [chip(o, 0.04, 0.015) for o in out]


def web(material, vault, courses=16, stone=0.72, keep=None, thick=0.13):
    """Stone shells between the ribs, laid course by course parallel to the
    ridges, facing down: nobody sees their back. keep(x, y) opens the hole of
    a broken vault, whose edge then shows the thickness of the web."""
    verts, faces, uvs, tone, joint = [], [], [], [], []
    g = 0.012 / vault.b

    def spot(front, sx, sy, s, t):
        """t: 0 on the diagonal, 1 on the edge of the bay, inside the wall."""
        r = s + (1 - s) * t
        if front:
            x, y = vault.a * s, vault.y if t == 1 else vault.b * r
        else:
            # A little into the wall, or the moon draws a line along it.
            x, y = vault.x + 0.07 if t == 1 else vault.a * r, vault.b * s
        return Vector((sx * x, sy * y, vault.height(x, y)))

    for front in (True, False):
        for sx in (1, -1):
            for sy in (1, -1):
                size = vault.b if front else vault.a
                turned = (sx * sy > 0) == front
                rows = []
                for k in range(courses):
                    n = max(1, round((1 - k / courses) * size / stone))
                    rows.append([0] + [(q + random.uniform(-0.28, 0.28)) / n for q in range(1, n)] + [1])
                for k, cuts in enumerate(rows):
                    s0, s1 = k / courses, (k + 1) / courses
                    below, above = rows[k - 1] if k else [], rows[k + 1] if k + 1 < courses else []
                    for t0, t1 in zip(cuts, cuts[1:]):
                        mid = spot(front, sx, sy, (s0 + s1) / 2, (t0 + t1) / 2)
                        if keep and not keep(mid.x, mid.y):
                            continue
                        dark = random.random() ** 1.5 * 0.4
                        du, dv = random.random() * 2, random.random() * 2
                        for lo, hi, j in ((s0, s1 - g, 0), (s1 - g, s1, 1)):
                            # The joints of the neighbouring course are points of
                            # this edge too: no daylight between two courses.
                            low = [t0] + [t for t in below if not j and t0 < t < t1] + [t1]
                            high = [t0] + [t for t in above if j and t0 < t < t1] + [t1]
                            ring = [(lo, t) for t in low] + [(hi, t) for t in reversed(high)]
                            c = [spot(front, sx, sy, s, t) for s, t in ring]
                            i = len(verts)
                            verts += c
                            w, h = (c[len(low) - 1] - c[0]).length, (c[-1] - c[0]).length
                            tex = [(du + w * (t - t0) / (t1 - t0), dv + (h if s == hi else 0)) for s, t in ring]
                            order = list(range(len(ring)))[::1 if turned else -1]
                            faces.append([i + q for q in order])
                            uvs += [tex[q] for q in order]
                            tone.append(dark)
                            joint.append(j)
    ob = build(verts, faces, material, uvs, None, tone, joint)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    if keep:
        edge = []
        for e in bm.edges:
            if len(e.link_faces) != 1:
                continue
            m = (e.verts[0].co + e.verts[1].co) / 2
            o = m + (m - e.link_faces[0].calc_center_median()).normalized() * 0.15
            if abs(m.x) < vault.x - 0.02 and abs(m.y) < vault.y - 0.02 and not keep(o.x, o.y):
                edge.append(e)
        rims = {e: e.link_faces[0].calc_center_median() for e in edge}
        ex = bmesh.ops.extrude_edge_only(bm, edges=edge)["geom"]
        for v in ex:
            if isinstance(v, bmesh.types.BMVert):
                v.co += Vector((random.uniform(-0.04, 0.04), random.uniform(-0.04, 0.04), thick * random.uniform(0.8, 1.2)))
        layer = bm.loops.layers.uv["uv"]
        for fc in ex:
            if isinstance(fc, bmesh.types.BMFace):
                for lp in fc.loops:
                    lp[layer].uv = (lp.vert.co.x + lp.vert.co.y, lp.vert.co.z)
                # The broken edge looks into the hole, away from its stone.
                stone_ = next(rims[e] for e in fc.edges if e in rims)
                fc.normal_update()
                if fc.normal.dot(fc.calc_center_median() - stone_) < 0:
                    fc.normal_flip()
    bm.to_mesh(ob.data)
    bm.free()
    return f.shade(ob, 25)


def path(at, stones):
    """Points at equal distances along at(s), from the springing (s = 1) up to
    the crown: voussoirs are cut to one length."""
    fine = [at(1 - i / 200) for i in range(201)]
    run = [0.0]
    for a, b in zip(fine, fine[1:]):
        run.append(run[-1] + (b - a).length)
    out, k = [], 0
    for i in range(stones + 1):
        want = run[-1] * i / stones
        while k < 199 and run[k + 1] < want:
            k += 1
        q = (want - run[k]) / max(1e-9, run[k + 1] - run[k])
        out.append(fine[k].lerp(fine[k + 1], min(1, q)))
    return out


def bay(name, vault, stones, courses, r=0.3, scale=1.0, keep=None, rib_keep=None, crown=True, leaves=420, burnt=0.55, extra=()):
    S = M("limestone")
    parts = [web(S, vault, courses, keep=keep), *extra]
    diagonal = path(vault.diagonal, stones)
    cross = path(lambda q: Vector((vault.a * q, vault.y, vault.height(vault.a * q, vault.y))), stones)
    for sx in (1, -1):
        for sy in (1, -1):
            turn = lambda pts: [Vector((p.x * sx, p.y * sy, p.z)) for p in pts]
            parts += rib(S, turn(diagonal), scale=scale, keep=rib_keep)
            # Transverse arches are shared: each bay carries the half on its side.
            parts += rib(S, turn(cross), scale=scale * 1.12, half=1 if sx * sy > 0 else -1)
    if crown:
        parts.append(boss(S, r, vault.z + vault.h - 0.24 * scale, leaves))
    ob = gather(parts)
    seed = random.random() * 40

    def soot(c):
        n = noise.fractal(Vector((c.x * 0.5 + seed, c.y * 0.5, c.z * 0.4)), 1, 2, 4)
        return burnt * max(0, min(1, 0.25 + 0.7 * (c.z - vault.z) / vault.h + n * 0.9))
    stain(ob, soot)
    return done(ob, name, ao=0.8, ground=False)


def ruin(holes, seed, bite=0.5):
    """keep(x, y) for a vault with ragged holes: [(x, y, radius)]."""
    def keep(x, y, slack=0.0):
        n = noise.fractal(Vector((x * 0.9, y * 0.9, seed)), 1, 2, 3) + 0.35 * noise.noise(Vector((x * 3, y * 3, seed)))
        return all(math.hypot(x - hx, (y - hy) * 1.15) > r - slack + bite * n for hx, hy, r in holes)
    return keep


def nave_vault():
    return Vault(5.0, HALF, 4.7, HALF, VAULT, CROWN, (-0.3, -0.25))


def vault_nave():
    return bay("vault-nave", nave_vault(), 9, 15)


def vault_nave_broken():
    keep = ruin([(1.5, -0.35, 2.15), (-2.9, 1.5, 0.7)], 3.0, 0.75)
    # The ribs outlive the web: they cross the hole, one of them is snapped.
    rib_keep = lambda p: not (p.x > 0 and p.y < 0 and 0.9 < p.x < 3.4)
    return bay("vault-nave-broken", nave_vault(), 9, 15, keep=keep, rib_keep=rib_keep, burnt=0.6)


def haunch(v, sx, sy, reach, seed):
    """Rubble packed behind the springing of a vault: it stays on the wall
    long after the webs have gone."""
    xs, ys = sorted((sx * (v.x + 0.06), sx * (v.x - 2.0))), sorted((sy * v.y, sy * (v.y - 1.7)))
    g = clay.Grid((xs[0], ys[0], v.z - 0.1), (xs[1], ys[1], v.z + 2.9), 0.055)
    p = g.p
    x, y, z = np.abs(p[..., 0]), np.abs(p[..., 1]), p[..., 2]
    hi, lo = np.maximum(x / v.a, y / v.b), np.minimum(np.minimum(1, x / v.a), np.minimum(1, y / v.b))
    k = np.where(hi < 1, (np.minimum(hi, 1) - lo) / np.maximum(1e-6, 1 - lo), 1)
    rise = np.sqrt(np.maximum(0, (1 + _C) ** 2 - (lo + _C) ** 2)) / 1.3
    under = v.z + rise * (v.h + np.where(x / v.a > y / v.b, *v.edge) * k * k)
    near, second = clay.cells(p * 4.5, seed)
    away = np.hypot(v.x - x, 1.3 * (v.y - y))
    top = v.z + 2.5 * (reach - away) + 0.35 * clay.fbm(p * 1.6, 3, seed) + 0.16 * np.clip((second - near) * 3, 0, 1)
    field = np.maximum(np.maximum(under + 0.03 - z, z - np.minimum(top, v.z + 2.6)), np.maximum(x - v.x - 0.05, y - v.y + 0.01))
    return tint_faces(uv_box(clay.reduce(g.mesh(field, M("masonry")), 260, angle=40)), 0.15)


def rib_nave():
    """Bay open to the sky. The transverse arches still span the nave, each
    bay carrying its half of them; the rest is torn off near the walls."""
    v = nave_vault()
    seed = random.random() * 40
    reach = {(1, 1): 1.5, (1, -1): 1.05, (-1, 1): 1.2, (-1, -1): 1.65}

    def left(x, y):
        return reach[1 if x > 0 else -1, 1 if y > 0 else -1]

    def keep(x, y):
        n = noise.noise(Vector((x * 1.3, y * 1.3, seed)))
        near = math.hypot(v.x - abs(x), 1.3 * (v.y - abs(y))) < left(x, y) + 0.45 * n
        # Stones of the web still bonded into the arches.
        return near or (v.y - abs(y) < 0.42 and noise.noise(Vector((x * 1.1, y, seed + 9))) > 0.05)

    def rib_keep(p):
        return v.a - abs(p.x) < left(p.x, p.y) * 0.95
    rubble = [haunch(v, sx, sy, r - 0.1, seed + sx + 2 * sy) for (sx, sy), r in reach.items()]
    return bay("rib-nave", v, 9, 15, keep=keep, rib_keep=rib_keep, crown=False, burnt=0.4, extra=rubble)


def aisle():
    # The side cells climb toward the walls, to clear the arch of the arcade.
    return Vault(HALF, HALF, 2.42, HALF, SPRING, 6.6, (0.42, 0.0))


def vault_aisle():
    return bay("vault-aisle", aisle(), 7, 11, r=0.21, scale=0.82, leaves=320, burnt=0.45)


def vault_aisle_broken():
    keep = ruin([(-0.35, 0.5, 1.35), (1.7, -1.6, 0.45)], 8.0, 0.5)
    rib_keep = lambda p: not (p.x < 0 and p.y > 0 and -1.9 < p.x < -0.15)
    return bay("vault-aisle-broken", aisle(), 7, 11, r=0.21, scale=0.82, leaves=320, keep=keep, rib_keep=rib_keep, burnt=0.55)


PROPS = {
    "pier-a": pier_a,
    "pier-b": pier_b,
    "pier-broken": pier_broken,
    "arcade": arcade,
    "arcade-broken": arcade_broken,
    "clerestory": clerestory,
    "clerestory-broken": clerestory_broken,
    "vault-nave": vault_nave,
    "vault-nave-broken": vault_nave_broken,
    "rib-nave": rib_nave,
    "vault-aisle": vault_aisle,
    "vault-aisle-broken": vault_aisle_broken,
}
