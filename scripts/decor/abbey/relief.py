# Low relief on flat faces: pointed niches, foils, outlines, for panels, tomb
# chests and stone fronts; cloth dropped on furniture; books.
import math, random
import bmesh, bpy
import numpy as np
from mathutils import Vector
import clay
import forge as f
from stone import M, build, noise_at, tint_faces, uv_box

TAU = math.pi * 2


# ------------------------------------------------------------------ outlines
def flat(u, v, outline):
    """Signed distance to a closed outline of the plane, negative inside."""
    d = np.full(u.shape, 1e9, dtype=np.float32)
    s = np.ones(u.shape, dtype=np.float32)
    for (au, av), (bu, bv) in zip(outline, outline[-1:] + outline[:-1]):
        eu, ev, wu, wv = bu - au, bv - av, u - au, v - av
        t = np.clip((wu * eu + wv * ev) / (eu * eu + ev * ev + 1e-12), 0, 1)
        d = np.minimum(d, (wu - eu * t) ** 2 + (wv - ev * t) ** 2)
        up, down, left = v >= av, v < bv, eu * wv > ev * wu
        s = np.where((up & down & left) | ~(up | down | left), -s, s)
    return s * np.sqrt(d)


def lancet(u, v, a, spring, rise, foot=-9.0):
    """Pointed opening of half width a."""
    c = (rise * rise - a * a) / (2 * a)
    head = np.hypot(np.abs(u) + c, v - spring) - (a + c)
    return np.maximum(np.where(v > spring, head, np.abs(u) - a), foot - v)


def trefoil(u, v, a, spring, rise, foot=-9.0):
    """Pointed opening with two cusps."""
    s = np.abs(u)
    low = np.hypot(s - 0.44 * a, v - spring - 0.1 * rise) - 0.55 * a
    top = np.hypot(s, v - spring - 0.52 * rise) - 0.5 * a
    leg = np.maximum(s - 0.92 * a, v - spring - 0.06 * rise)
    return np.maximum(np.maximum(np.minimum(np.minimum(low, top), leg), lancet(u, v, a, spring, rise)), foot - v)


def foil(u, v, r, count=4, turn=0.0):
    """Quatrefoil and its cousins, centred."""
    d = np.full(u.shape, 9.0, dtype=np.float32)
    for k in range(count):
        a = turn + TAU * k / count
        d = np.minimum(d, np.hypot(u - 0.52 * r * math.cos(a), v - 0.52 * r * math.sin(a)) - 0.48 * r)
    return np.minimum(d, np.hypot(u, v) - 0.4 * r)


def eaten(p, seed, amount=1.0):
    """What to add to a field for old carved stone: pitting and blunt edges."""
    n = clay.fbm(p * 6, 3, seed)
    bite = np.clip((clay.noise3(p * 3.1, seed + 9) - 0.35) * 5, 0, 1)
    return amount * (0.0035 * n + 0.0025 * np.abs(clay.fbm(p * 24, 2, seed + 3)) + 0.012 * bite * (0.6 + n))


def hewn(size, at=(0, 0, 0), rot=(0, 0, 0), seed=None, triangles=140, slot="limestone", voxel=None, worn=1.0, soft=0.014, shape=None):
    """Slab cut by hand and eaten by time. shape(p, d): carves the block in
    its own frame, whose origin is its centre."""
    seed = random.random() * 60 if seed is None else seed
    h = [s / 2 for s in size]
    voxel = voxel or max(0.0095, min(0.022, max(size) / 95))
    g = clay.Grid([-s - 0.03 for s in h], [s + 0.03 for s in h], voxel)
    p = g.p
    q = np.abs(p) - (np.array(h, dtype=np.float32) - soft)
    d = np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - soft
    two = np.sort(q, axis=-1)[..., 1]
    rim = np.exp(-(np.clip(two, None, 0) / 0.05) ** 2)
    n = clay.fbm(p * 5 + 3, 3, seed)
    d = d + worn * (0.003 * clay.fbm(p * 21, 2, seed + 3) + 0.0035 * n + 0.02 * rim * np.clip(n + 0.05, 0, 1) + 0.05 * rim * np.clip(clay.noise3(p * 6.5, seed + 6) - 0.42, 0, 1))
    if shape:
        d = shape(p, d)
    ob = uv_box(clay.reduce(g.mesh(d, M(slot)), triangles, angle=45))
    return f.place(tint_faces(ob, random.random() ** 1.6 * 0.22), at, rot)


# --------------------------------------------------------------------- cloth
def dropped(size, cells_, at, colliders, slot, frames=60, rot=0.0, bend=0.6, seed=0, torn=0.0, triangles=900, pins=(), lift=0.004):
    """Sheet that fell on furniture and came to rest: Blender's own cloth.
    colliders: closed meshes. torn: how much of the hem is gone. pins:
    fn(x, y) -> bool on the flat sheet, for the points that hold it up."""
    nx, ny = cells_
    rng = random.Random(seed)
    verts = [((i / nx - 0.5) * size[0], (k / ny - 0.5) * size[1], 0.004 * rng.random()) for k in range(ny + 1) for i in range(nx + 1)]
    faces = [[k * (nx + 1) + i, k * (nx + 1) + i + 1, (k + 1) * (nx + 1) + i + 1, (k + 1) * (nx + 1) + i] for k in range(ny) for i in range(nx)]
    held = [i for i, v in enumerate(verts) if any(pin(v[0], v[1]) for pin in pins)]
    ob = build(verts, faces, M(slot), uvs=[(verts[q][0], verts[q][1]) for fc in faces for q in fc])
    f.place(ob, at, (0, 0, rot))
    for c in colliders:
        c.modifiers.new("hit", "COLLISION")
        c.collision.thickness_outer = 0.006
        c.collision.cloth_friction = 25
    m = ob.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality, s.mass, s.air_damping = 7, 0.35, 1.5
    s.tension_stiffness = s.compression_stiffness = 18
    s.shear_stiffness, s.bending_stiffness = 6, bend
    m.collision_settings.distance_min = 0.006
    m.collision_settings.use_self_collision = False
    if held:
        g = ob.vertex_groups.new(name="held")
        g.add(held, 1.0, "REPLACE")
        s.vertex_group_mass = "held"
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, frames
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for k in range(1, frames + 1):
        scene.frame_set(k)
    f.apply(ob)
    ob.vertex_groups.clear()
    for c in colliders:
        c.modifiers.clear()
    scene.frame_set(1)
    if torn:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.faces.ensure_lookup_table()
        gone = []
        for i, fc in enumerate(bm.faces):
            u, v = (i % nx + 0.5) / nx, (i // nx + 0.5) / ny
            edge = min(u * size[0], (1 - u) * size[0], v * size[1], (1 - v) * size[1])
            n = 0.5 + 0.8 * noise_at(u * size[0] * 5 + seed, v * size[1] * 5, seed)
            if edge < torn * n * 0.35:
                gone.append(fc)
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        # A torn hem does not follow the threads of the grid.
        rim = [(w, w.co.lerp(sum((e.other_vert(w).co for e in w.link_edges), Vector()) / len(w.link_edges), rng.uniform(-0.5, 0.9))) for w in bm.verts if w.is_boundary]
        for w, co in rim:
            w.co = co
        bm.to_mesh(ob.data)
        bm.free()
    if lift:
        co = clay.coords(ob)
        co[:, 2] += lift
        clay.move(ob, co)
    return clay.reduce(ob, triangles, angle=80)


def drape(at, rows, columns, slot="burlap.rot", seed=0.0, rot=0.22):
    """Rotten cloth. at(u, t): point of the sheet, u along the hem, t down.
    rot: share of it that moths and time took, most of it at the bottom."""
    verts = [at(k / columns, i / rows) for i in range(rows + 1) for k in range(columns + 1)]
    gone = set()
    for i in range(rows):
        for k in range(columns):
            u, t = (k + 0.5) / columns, (i + 0.5) / rows
            hole = 0.5 + 0.9 * noise_at(u * columns * 0.31 + seed, t * rows * 0.27, seed)
            if hole < rot * (0.35 + 1.5 * t * t) or (i == rows - 1 and random.random() < 0.45):
                gone.add((i, k))
    faces = []
    for i in range(rows):
        for k in range(columns):
            if (i, k) in gone:
                continue
            a = i * (columns + 1) + k
            quad_ = [a, a + 1, a + columns + 2, a + columns + 1]
            # Cloth tears on the bias: the corner between two holes goes too.
            open_ = [(i - 1, k) in gone, (i, k + 1) in gone, (i + 1, k) in gone, (i, k - 1) in gone]
            corner = [c for c in range(4) if open_[c - 1] and open_[c]]
            if corner and random.random() < 0.85:
                quad_.pop(corner[0])
            faces.append(quad_)
    used = sorted({q for fc in faces for q in fc})
    index = {q: i for i, q in enumerate(used)}
    faces = [[index[q] for q in fc] for fc in faces]
    # A torn edge pulls its threads: the corner of every hole hangs lower.
    count = {}
    for fc in faces:
        for q in fc:
            count[q] = count.get(q, 0) + 1
    pts = [Vector(verts[q]) for q in used]
    for q, n in count.items():
        if n < 4 and used[q] > columns:
            pts[q] += Vector((random.uniform(-0.009, 0.009), random.uniform(-0.007, 0.007), random.uniform(-0.026, 0.008)))
    return uv_box(f.shade(build(pts, faces, M(slot)), 80))


def folds(u, seed, count=9):
    """Uneven pleats across a hanging sheet, -1..1."""
    return math.sin(TAU * count * (u + 0.05 * math.sin(u * 7 + seed)) / 2 + seed) * (0.65 + 0.6 * noise_at(u * 4 + seed, 2, 2))


# --------------------------------------------------------------------- books
COVERS = ("leather", "leather.red", "leather.green", "leather.tan", "leather")


def volume(h, d, t, cover=None, whole=False, burnt=0.0):
    """Closed book standing on its foot, spine toward -Y at y = 0. whole: all
    six sides, for the ones that fell. burnt: how far the fire ate the top."""
    cover = cover or random.choice(COVERS)
    r = min(0.008, t * 0.35)
    out = [(-t / 2, d), (-t / 2, r), (-t / 4, 0), (t / 4, 0), (t / 2, r), (t / 2, d)]
    e = min(0.0035, t * 0.2)
    into = [(-t / 2 + e, d - 0.004), (-t / 2 + e, r + e), (-t / 4, e * 1.4), (t / 4, e * 1.4), (t / 2 - e, r + e), (t / 2 - e, d - 0.004)]
    eat = [burnt * h * random.uniform(0.2, 1.0) for _ in out]
    parts = []
    v = [(x, y, 0) for x, y in out] + [(x, y, h - q) for (x, y), q in zip(out, eat)]
    fc = [[i, i + 1, i + 7, i + 6] for i in range(5)]
    n = len(v)
    v += [(x, y, h - q - 0.004) for (x, y), q in zip(into, eat)]
    fc += [[6 + i, 7 + i, n + 1 + i, n + i] for i in range(5)]
    parts.append(f.shade(build(v, fc, M(cover)), 50))
    page = M("paper.burnt" if burnt else "paper")
    top = [(x, y, h - q - 0.0045) for (x, y), q in zip(into, eat)]
    parts.append(build(top, [[0, 1, 2, 3, 4, 5]], page))
    if whole:
        low = [(x, y, 0.004) for x, y in into]
        parts.append(build(low, [[5, 4, 3, 2, 1, 0]], page))
        rim = [(x, y, 0) for x, y in out] + low
        parts.append(build(rim, [[6 + i, 7 + i, 1 + i, i] for i in range(5)], M(cover)))
        a, b = top[0], top[5]
        parts.append(build([(b[0], b[1], 0.004), (a[0], a[1], 0.004), a, b], [[0, 1, 2, 3]], page))
        # The boards are thick along the fore-edge too.
        for i, order in ((0, [1, 0, 3, 2]), (5, [0, 1, 2, 3])):
            o, p = v[6 + i], top[i]
            parts.append(build([(o[0], o[1], 0), (p[0], p[1], 0.004), p, o], [order], M(cover)))
    shade = random.random() * 0.45
    return [tint_faces(uv_box(o), shade) for o in parts]


def spread(w, h, t, slot="paper", cover="leather", loose=2):
    """Open book lying on its back, text up, spine along Y. w: one page."""
    n = 6
    curve = [(k / n * w, t * (0.25 + 0.75 * math.sin(math.pi * min(1, 0.18 + 0.62 * (k / n) ** 0.55))) * (1 - 0.35 * (k / n) ** 3)) for k in range(n + 1)]
    parts = []
    for s in (-1, 1):
        v, fc = [], []
        for y in (-h / 2, h / 2):
            v += [(s * x, y, z + 0.004) for x, z in curve] + [(s * x * 1.0, y, 0.004) for x, z in curve]
        m = n + 1
        for k in range(n):
            fc.append([k, k + 1, 2 * m + k + 1, 2 * m + k])
            fc.append([m + k, m + k + 1, k + 1, k])
            fc.append([2 * m + k, 2 * m + k + 1, 3 * m + k + 1, 3 * m + k])
        fc.append([n, m + n, 3 * m + n, 2 * m + n])
        if s < 0:
            fc = [q[::-1] for q in fc]
        parts.append(f.shade(build(v, fc, M(slot)), 50))
    parts.append(f.box(M(cover), (2 * w + 0.03, h + 0.024, 0.007), (0, 0, 0.0025), b=0.002, segments=1))
    for k in range(loose):
        # Pages that lift.
        s = random.choice((-1, 1))
        up = random.uniform(0.25, 0.7)
        v = []
        for y in (-h / 2 + 0.004, h / 2 - 0.004):
            v += [(s * w * q * (1 - 0.35 * up * q), y + random.uniform(-0.006, 0.006), t + 0.004 + up * w * q ** 1.7 * 0.55) for q in (0.04, 0.3, 0.55, 0.8, 1.0)]
        parts.append(f.shade(build(v, [[i, i + 1, i + 6, i + 5] for i in range(4)], M(slot)), 80))
    return [uv_box(o) for o in parts]
