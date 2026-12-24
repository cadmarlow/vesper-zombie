# West front above the portal and the outside of the church: rose, gable,
# buttress, parapet, and the walls that enclose the churchyard.
import math, random
import bmesh
import numpy as np
from mathutils import Vector
import clay
import forge as f
from nave import closing, damp, turned
from stone import (M, bond, chip, core, crocket, done, foils, gather, inside, leaded, loft, masonry, moulding, pile,
                   quad, ragged, rock, slab, stain, tint_faces, uv_box)
from walls import circle

NEEDS = ("nave", "walls", "carving")
TAU = math.pi * 2


def plate(material, outline, depth, holes, chamfer, broken=(), y=0.0):
    """Pierced and chamfered slab of stone; broken: outlines knocked out of
    it. The chamfer comes last: a boolean dislikes its thin faces."""
    ob = f.prism(material, outline, depth, (0, y, 0), b=0, holes=holes)
    for hole in broken:
        f.boolean(ob, f.prism(material, hole, depth * 6, (0, y, 0), b=0))
    if broken:
        clay.crumbs(ob, depth * 1.2)
    f.apply(f.bevel(ob, chamfer, 1))
    f.shade(ob, 32)
    return uv_box(ob)


# ---------------------------------------------------------------------- rose
def rose():
    """Fills a square opening of 4.4 m; the origin is the centre of the wheel."""
    S = M("limestone")
    R, deep = 1.94, 0.58
    tip = lambda a, p: (p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a))
    petals, rounds = [], []
    for k in range(12):
        a = TAU * (k + 0.5) / 12
        side = [(0.62, 0.115), (1.1, 0.25)] + [(1.1 + 0.36 * math.sin(t), 0.25 * (1.25 * math.cos(t) - 0.25)) for t in (0.5, 1.0)]
        shape = [(0.575, 0.0)] + side + [(1.45, 0.0)] + [(r, -w) for r, w in reversed(side)]
        petals.append([tip(a, p) for p in shape])
        c = tip(TAU * k / 12, (1.63, 0))
        rounds.append(foils(c[0], c[1], 0.24, 4, TAU * k / 12, 0.46, 3))
    eye = foils(0, 0, 0.44, 6, 0, 0.38, 3)
    # A sector knocked out by a falling beam, a second one by the wind.
    wheel = plate(S, circle(0, 0, R + 0.05, 48), 0.2, [eye, *petals, *rounds], 0.034, [
        ragged([(0.35, 0.98), (0.9, 0.62), (1.55, 0.8), (1.86, 0.34), (2.1, 0.9), (1.4, 1.7), (0.72, 1.95), (0.5, 1.5)], 0.07, 0.17),
        ragged([(-1.25, -0.62), (-0.95, -0.95), (-1.15, -1.32), (-1.6, -1.02), (-1.72, -0.7)], 0.07, 0.17)])
    parts = [chip(wheel, 0.04, 0.014)]
    lost = lambda p: 0.2 < math.degrees(math.atan2(p[1], p[0])) < 72 and random.random() < 0.8
    glazed = [q for q in [eye, *petals] if q is eye or not lost((sum(p[0] for p in q), sum(p[1] for p in q)))]
    parts += leaded(glazed, 0.0, ("glass.red", "glass.blue", "glass.blue", "glass.amber"), 0.34, (0.24, 0.32), net=0.78, bars=0)
    for s in (1, -1):
        # Moulded ring on both sides, cut in voussoirs.
        ring = [(2.17, deep - 0.02), (2.16, deep + 0.03), (2.12, deep + 0.045), (2.085, deep + 0.02)]
        ring += [(2.05 + 0.045 * math.cos(math.radians(a)), deep - 0.05 + 0.045 * math.sin(math.radians(a))) for a in (60, 120, 180, 235)]
        ring += [(2.03, deep - 0.13), (1.98, deep - 0.3), (R, 0.13), (R, 0.0)]
        n = 24
        rings, tones, joints = [], [], []
        for k in range(n):
            if rings:
                joints.append(len(tones))
                tones.append(0)
            d = random.uniform(-0.004, 0.004)
            for t in (k + 0.018, k + 0.982):
                a = TAU * t / n
                rings.append([Vector((r * math.cos(a), -s * (y + d), r * math.sin(a))) for r, y in ring])
            tones.append(random.random() * 0.25)
        parts.append(chip(loft(S, rings, closed=False, smooth=40, tones=tones, joints=set(joints), flip=s > 0), 0.03, 0.018))
        hole = circle(0, 0, 2.15, 32)
        parts.append(masonry(S, bond(-2.2, 2.2, -2.2, 2.2, (0.36, 0.5), (0.5, 0.95)), -s * (deep - 0.03), back=s < 0, holes=[hole], missing=0, border=(-2.2, -2.2, 2.2, 2.2)))
    e = deep - 0.02
    for k in range(4):
        side = quad(S, [(2.2, -e, -2.2), (2.2, e, -2.2), (2.2, e, 2.2), (2.2, -e, 2.2)])
        parts.append(f.place(side, rot=(0, 90 * k, 0)))
    ob = gather(parts)
    stain(ob, lambda c: 0.5 * max(0, min(1, 0.4 - c.z / 2.6 + 0.5 * clay_noise(c))))
    return done(ob, "rose", ao=0.5, ground=False)


def clay_noise(c, scale=1.1):
    return float(clay.fbm(np.array([[c.x * scale, c.y * scale, c.z * scale]], dtype=np.float32), 3, 4)[0])


# --------------------------------------------------------------------- gable
def gable():
    S, R = M("limestone"), M("masonry")
    w, h, deep = 6.0, 6.0, 0.4
    rake = lambda x: h - abs(x) * h / w
    # The south slope came down, with the finial.
    fallen = ragged([(-0.35, 6.4), (-0.25, 5.6), (0.15, 5.3), (0.05, 4.3), (0.75, 4.05), (0.85, 3.3), (1.75, 3.35), (2.05, 3.9), (2.5, 3.75), (2.4, 2.2),
                     (2.0, 1.55), (2.75, 1.2), (3.7, 1.6), (4.05, 1.2), (3.95, 0.55), (6.3, 0.3), (6.3, 6.4)], 0.22, 0.24)
    cut = [(-6.2, 0.0), (-w, 0.0), (0.0, h), (0.0, 6.6), (-6.2, 6.6)]
    cut2 = [(0.0, h), (w, 0.0), (6.2, 0.0), (6.2, 6.6), (0.0, 6.6)]
    oz, r = 2.35, 0.78
    eye = circle(0, oz, r + 0.16, 20)
    parts = []
    for back in (False, True):
        o = lambda q: turned(q) if back else q
        parts.append(masonry(S, bond(-w, w, 0, h, (0.36, 0.5), (0.65, 1.25)), deep if back else -deep, back=back, holes=[o(cut), o(cut2), o(eye)],
                             fallen=[o(fallen)], border=(-w, 0, w, 9), worn=0.16))
    parts.append(core(R, lambda x, z: not inside(fallen, x, z) and z < rake(x) + 0.05, -w, w, -deep, deep, 0, h, voxel=0.085, bite=0.12, triangles=1100))
    section = [(r + 0.2, 0.0), (r + 0.19, 0.045), (r + 0.12, 0.05), (r + 0.09, 0.0), (r + 0.02, -0.12), (r, -0.3), (r, -0.5), (r + 0.09, -0.68), (r + 0.12, -0.8), (r + 0.19, -0.85), (r + 0.2, -0.8)]
    rings = [[Vector((q * math.cos(TAU * k / 20), -deep - y, oz + q * math.sin(TAU * k / 20))) for q, y in section] for k in range(21)]
    parts.append(loft(S, rings, closed=False, smooth=40, flip=True, tones=[random.random() * 0.22 for _ in range(20)]))
    tre = foils(0, oz, r - 0.07, 3, math.pi / 2, 0.47, 6)
    parts.append(chip(plate(S, circle(0, oz, r + 0.03, 24), 0.16, [tre], 0.03, [ragged([(-0.2, oz + 0.35), (0.7, oz + 0.1), (0.95, oz + 0.9), (0.0, oz + 1.0)], 0.06, 0.2)]), 0.04, 0.02))
    # Coping of the standing slope, one stone per crocket, climbing in steps.
    slope = Vector((w, 0, h)).normalized()
    out = Vector((-slope.z, 0, slope.x))
    run = math.hypot(w, h)
    n = 11
    for k in range(n):
        a, b = run * k / n + 0.006, run * (k + 1) / n - 0.006
        if k == 7:
            continue
        s = [Vector((-w, 0, 0)) + slope * t for t in (a, b)]
        lift = random.uniform(0, 0.014)
        prof = [(-0.46, -0.06), (-0.56, 0.0), (-0.58, 0.16), (-0.4, 0.27), (0.4, 0.27), (0.58, 0.16), (0.56, 0.0), (0.46, -0.06)]
        parts.append(chip(tint_faces(loft(S, [[p + Vector((0, y, 0)) + out * (q + lift) for y, q in prof] for p in s], cap=(True, True), smooth=30, flip=True), random.random() * 0.25), 0.2, 0.04))
        if k % 2 and k < 10:
            leaf = crocket(S, 0, 0.0, 0.0, 0.5, 0.26, 0.24, free=True)
            parts.append(f.place(leaf, (s[0] + s[1]) / 2 + out * 0.22, (0, -45, 0)))
    for x, y, z, s in ((0.42, 0.0, 4.3, 0.4), (2.25, 0.08, 3.95, 0.3), (4.9, 0.0, 0.5, 0.42), (3.5, -0.1, 1.55, 0.3), (1.3, 0.05, 3.42, 0.36)):
        q = rock(S, (s * 1.5, s, s * 0.8), 2)
        parts.append(f.place(q, (x, y, z), (random.uniform(-14, 14), random.uniform(-16, 16), random.uniform(-40, 40))))
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (6.2, 3.4, 0.55)))
    return done(ob, "gable", ground=False)


# ------------------------------------------------------------------ buttress
def wedge(material, outline, width, at=(0, 0, 0)):
    """Stone whose (y, z) outline runs across the buttress, along X."""
    ob = f.prism(material, outline, width, b=0.012, segments=1)
    return uv_box(f.place(ob, at, (0, 0, 90)))


def buttress():
    S = M("limestone")
    parts = pile(S, 1.0, 1.8, 0, 0.5, (0.48, 0.52), (0.5, 0.75))
    parts.append(chip(slab(S, [(0.5, 0.5), (0.6, 0.462)], cut=0.0, chips=0.2), 0.2, 0.03))
    f.place(parts[-1], scale=(1, 1.8, 1))
    stages = ((0.6, 3.1, -0.84, 0.94), (3.62, 5.45, -0.42, 0.9), (5.98, 6.62, -0.02, 0.86))
    for z0, z1, y0, w in stages:
        parts += pile(S, w, 0.9 - y0, z0, z1, (0.3, 0.44), (0.5, 0.9), at=(0, (0.9 + y0) / 2), chips=0.2)
    for (z0, z1, y0, y1, w) in ((3.1, 3.62, -0.84, -0.42, 0.94), (5.45, 5.98, -0.42, -0.02, 0.9)):
        # Weathering: two sloped stones, the lower one overhanging as a drip.
        m, h = (y0 + y1) / 2, (z1 - z0) / 2
        parts.append(chip(wedge(S, [(y0 - 0.055, z0 + 0.0), (y0 - 0.055, z0 + 0.075), (m - 0.02, z0 + h), (m + 0.12, z0 + h), (0.9, z0 + h), (0.9, z0)], w + 0.05), 0.18, 0.035))
        parts.append(chip(wedge(S, [(m - 0.045, z0 + h), (m - 0.045, z0 + h + 0.05), (y1, z1), (0.9, z1), (0.9, z0 + h)], w + 0.02), 0.18, 0.035))
    # Gabled head, its point broken.
    roof = f.prism(S, [(-0.49, 6.62), (-0.49, 6.72), (-0.06, 7.44), (0.05, 7.5), (0.1, 7.36), (0.49, 6.72), (0.49, 6.62)], 1.0, (0, 0.4, 0), b=0.016, segments=1)
    parts.append(chip(uv_box(roof), 0.4, 0.05))
    parts.append(uv_box(f.place(f.prism(S, foils(0, 6.93, 0.15, 3, math.pi / 2), 0.03, b=0.008, segments=1), (0, -0.105, 0))))
    ob = gather(parts)
    stain(ob, damp(1.0, 0.6, (7.7, 3.0, 0.5)))
    return done(ob, "buttress")


def parapet():
    S = M("limestone")
    parts = [chip(moulding(S, [(-0.2, 0), (-0.2, 0.07), (-0.17, 0.09), (-0.13, 0.13), (-0.12, 0.15)], -2.5, 2.5, 0.9), 0.15, 0.02),
             f.place(moulding(S, [(-0.2, 0), (-0.2, 0.07), (-0.17, 0.09), (-0.13, 0.13), (-0.12, 0.15)], -2.5, 2.5, 0.9), rot=(0, 0, 180))]
    pitch = 5.0 / 7
    holes = [foils(-2.5 + pitch * (k + 0.5), 0.43, 0.26, 4, math.pi / 4, 0.47, 5) for k in range(7)]
    gap = ragged([(0.72, 0.42), (1.0, 0.3), (1.5, 0.36), (1.82, 0.52), (1.9, 1.0), (0.6, 1.0)], 0.05, 0.14)
    parts.append(chip(plate(S, [(-2.5, 0.12), (2.5, 0.12), (2.5, 0.75), (-2.5, 0.75)], 0.2, holes, 0.024, [gap]), 0.02, 0.012))
    prof = [(-0.12, 0.74), (-0.19, 0.76), (-0.2, 0.8), (-0.17, 0.845), (0.0, 0.9), (0.17, 0.845), (0.2, 0.8), (0.19, 0.76), (0.12, 0.74)]
    for a, b in ((-2.5, 0.62), (1.9, 2.5)):
        parts.append(chip(moulding(S, [(0, 0.74), *prof, (0, 0.74)], a, b, 0.8), 0.18, 0.03))
        parts += [quad(S, [(x, y, z) for y, z in (prof if x == a else prof[::-1])]) for x in (a, b)]
    parts += closing(S, 2.5, -0.1, 0.1, 0, 0.75)
    q = rock(S, (0.34, 0.24, 0.16), 2)
    parts.append(f.place(q, (1.3, 0.02, 0.402), (4, -9, 20)))
    ob = gather(parts)
    stain(ob, damp(0.01, 0, (0.95, 0.6, 0.5)))
    return done(ob, "parapet", ao=0.3)


# ----------------------------------------------------------------- enclosure
def rubble_wall(material, w, d, top, seed, voxel=0.045, triangles=1500, bite=0.03, lean=0.0):
    """Dry wall of field stones: every stone bulges out of the face.
    top(x): height of the wall there."""
    half = w / 2
    hi = max(top(x) for x in np.linspace(-half, half, 30))
    g = clay.Grid((-half - 0.15, -d / 2 - 0.12, -0.08), (half + 0.15, d / 2 + 0.12, hi + 0.15), voxel)
    p = g.p
    # Flat stones: cells stretched along the courses, shifted row by row.
    q = np.stack([p[..., 0] * 2.7, p[..., 1] * 3.2, p[..., 2] * 5.2], axis=-1)
    near, second = clay.cells(q + 0.35 * clay.noise3(q * 0.8, seed)[..., None], seed)
    face = np.clip((second - near) * 2.2, 0, 1)
    crest = np.array([top(float(x)) for x in p[:, 0, 0, 0]], dtype=np.float32)[:, None, None]
    thick = d / 2 - lean * (p[..., 2] / hi) - 0.035
    field = np.maximum(np.abs(p[..., 1]) - thick, p[..., 2] - crest + 0.05)
    field = field - 0.05 * np.sqrt(face) + bite * clay.fbm(p * 7, 3, seed + 3)
    field = np.maximum(field, np.abs(p[..., 0]) - half)
    field = np.maximum(field, -0.03 - p[..., 2])
    ob = g.mesh(field, material)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.calc_center_median().z < -0.02], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    clay.reduce(ob, triangles, angle=50)
    return uv_box(ob)


def wall_low():
    S = M("masonry")
    top = lambda x: 0.92 - 0.42 * max(0, min(1, (x - 0.35) / 1.0)) ** 1.4 + 0.07 * math.sin(x * 5.1) - 0.1 * max(0, -x - 2.0)
    parts = [rubble_wall(S, 2.5, 0.46, top, 3.0, triangles=1100, lean=0.05)]
    for x, y, s in ((1.0, -0.42, 0.24), (0.6, 0.46, 0.2), (-0.7, -0.36, 0.16)):
        q = rock(M("limestone"), (s * 1.4, s, s * 0.7), 2)
        parts.append(f.place(q, (x, y, s * 0.24), (random.uniform(-14, 14), random.uniform(-14, 14), random.uniform(0, 180))))
    for x in (-1.02, -0.58, -0.05, 0.42):
        q = rock(M("limestone.dark"), (random.uniform(0.34, 0.52), 0.48, random.uniform(0.09, 0.15)), 2)
        f.rough(f.dense(q, 0.16), 0.02, 4, x)
        parts.append(f.place(q, (x, random.uniform(-0.03, 0.03), top(x) + 0.02), (random.uniform(-5, 5), random.uniform(-6, 6), random.uniform(-9, 9))))
    ob = gather(parts)
    stain(ob, damp(0.7, 0.6))
    return done(ob, "wall-low", ao=0.4)


def wall_high():
    """Enclosure of the churchyard: rubble between dressed piers, coping."""
    S, R = M("limestone"), M("masonry")
    parts = [rubble_wall(R, 5.0, 0.5, lambda x: 3.1 + 0.02 * math.sin(x * 3), 7.0, voxel=0.07, triangles=1700)]
    prof = [(-0.23, 3.04), (-0.3, 3.05), (-0.3, 3.13), (-0.27, 3.17), (0.0, 3.38), (0.27, 3.17), (0.3, 3.13), (0.3, 3.05), (0.23, 3.04)]
    for a, b in ((-2.5, 0.9), (1.55, 2.5)):
        # Closed below: the drip hangs over the wall, right above the eye.
        parts.append(chip(moulding(S, [(0, 3.04), *prof, (0, 3.04)], a, b, 0.62, gap=0.014, jitter=0.012), 0.2, 0.035))
        parts += [quad(S, [(x, y, z) for y, z in (prof if x == a else prof[::-1])]) for x in (a, b)]
    # The missing coping stone lies broken at the foot of the wall.
    for x, y, s, z in ((1.1, -0.5, 0.3, 0.1), (1.5, -0.62, 0.22, 0.07)):
        q = rock(S, (s * 1.3, s * 1.1, s * 0.7), 2)
        parts.append(f.place(q, (x, y, z), (12, 8, random.uniform(0, 180))))
    ob = gather(parts)
    stain(ob, damp(1.0, 0.65, (3.5, 1.5, 0.55)))
    return done(ob, "wall-high")


def fence_post():
    S = M("limestone")
    parts = pile(S, 0.56, 0.56, 0, 0.32, (0.3, 0.34), (0.8, 1.0), chips=0.3)
    parts.append(slab(S, [(0.32, 0.28), (0.4, 0.23)], cut=0.0))
    parts += pile(S, 0.44, 0.44, 0.4, 1.72, (0.28, 0.4), (0.8, 1.0), chips=0.3)
    parts.append(slab(S, [(1.72, 0.22), (1.76, 0.24), (1.8, 0.3), (1.88, 0.3), (1.93, 0.26), (2.12, 0.05), (2.14, 0.0499)], cut=0.0, chips=0.5))
    parts.append(f.place(chip(f.lathe(S, [(0, 2.08), (0.05, 2.1), (0.055, 2.14), (0.085, 2.19), (0.07, 2.25), (0, 2.27)], 9, smooth=60), 0.2, 0.02)))
    ob = gather(parts)
    stain(ob, damp(0.7, 0.6, (2.3, 0.8, 0.5)))
    return done(ob, "fence-post", ao=0.3)


PROPS = {
    "rose": rose,
    "gable": gable,
    "buttress": buttress,
    "parapet": parapet,
    "wall-low": wall_low,
    "wall-high": wall_high,
    "fence-post": fence_post,
}
