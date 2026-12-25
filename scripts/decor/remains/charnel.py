# The walls of the ossuary. Skulls by the hundred, each a real one: its shape
# and its picture come from the same sculpt (scripts/surfaces/sets/skulls.mjs),
# unrolled from a point inside it, its heart. Between them, courses of long
# bones follow the relief of the `ossuary` surface.
import math, os, random
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
import clay
import forge as f
from bones import STOCK, a_skull, long_bone, rib_bone, vertebra
from stone import M, PALETTE, done, gather, inside, tint_faces

BORROWS = ("bones",)
PICTURES = ("ossuary.png", "skulls.png")
HERE = os.path.dirname(os.path.abspath(__file__))

PALETTE.update({
    "ossuary": ((0.94, 0.92, 0.88), 0.7, 1.0),
    # No two dead have the same colour.
    "skulls": ((1.0, 0.98, 0.94), 0.7, 1.0),
    "skulls.tea": ((0.92, 0.8, 0.62), 0.7, 1.0),
    "skulls.ash": ((0.82, 0.84, 0.84), 0.75, 1.0),
    "skulls.umber": ((0.66, 0.54, 0.41), 0.75, 1.0),
    "skulls.damp": ((0.62, 0.64, 0.5), 0.6, 1.0),
    # Long bones handled for centuries, then left to the damp.
    "bone.wall": ((0.72, 0.64, 0.51), 0.8, 0.3),
})
TINTS = (("skulls", 8), ("skulls.tea", 7), ("skulls.ash", 5), ("skulls.umber", 5), ("skulls.damp", 2))

_pictures = {}


def picture(name):
    """Heights of a surface, 0 to 1. Row 0 is the lowest: the game turns
    pictures over, so their top row lies at the foot of the wall."""
    if name not in _pictures:
        img = bpy.data.images.load(os.path.join(HERE, name))
        img.colorspace_settings.name = "Non-Color"
        w, h = img.size
        px = np.empty(w * h * img.channels, dtype=np.float32)
        img.pixels.foreach_get(px)
        _pictures[name] = px.reshape(h, w, img.channels)[::-1, :, 0]
    return _pictures[name]


def filled(name, small, reach, deep):
    """The same relief, reduced `small` times, its holes no deeper than `deep`.
    A mesh that follows every pit to its bottom tears the picture that lies on
    it: the picture is dark enough down there. reach: of a hole, in texels."""
    key = (name, small, reach, deep)
    if key not in _pictures:
        a = picture(name)
        h, w = a.shape
        a = a.reshape(h // small, small, w // small, small).mean(axis=(1, 3))
        disc = [(j, i) for j in range(-reach, reach + 1) for i in range(-reach, reach + 1) if i * i + j * j <= reach * reach + 1]
        spread = lambda b, pick: pick.reduce([np.roll(b, d, axis=(0, 1)) for d in disc])
        closed = spread(spread(a, np.maximum), np.minimum)
        soft = sum(np.roll(a, d, axis=(0, 1)) for d in ((0, 0), (0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))) / 6
        _pictures[key] = np.maximum(soft, closed - deep)
    return _pictures[key]


def sampled(a, u, v):
    """Value of a relief at (u, v), one repeat being 1."""
    h, w = a.shape
    u, v = u * w - 0.5, v * h - 0.5
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    s, t = u - i, v - j
    at = lambda q, p: a[q % h, p % w]
    return (at(j, i) * (1 - s) + at(j, i + 1) * s) * (1 - t) + (at(j + 1, i) * (1 - s) + at(j + 1, i + 1) * s) * t


def within(outline, x, z):
    """Signed distance to a polygon, positive inside, for arrays."""
    best, odd = np.full(x.shape, 1e9), np.zeros(x.shape, dtype=bool)
    for (ax, az), (bx, bz) in zip(outline, outline[1:] + outline[:1]):
        dx, dz = bx - ax, bz - az
        t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
        best = np.minimum(best, np.hypot(x - ax - t * dx, z - az - t * dz))
        with np.errstate(divide="ignore", invalid="ignore"):
            odd ^= ((az > z) != (bz > z)) & (x < ax + (z - az) * dx / dz)
    return np.where(odd, best, -best)


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ one skull
# As in scripts/surfaces/sculpt.mjs and sets/skulls.mjs, in metres.
HEART, SIGHT, INNER, DEEP = np.array((0, -0.006, -0.004)), 1.96, 0.038, 0.072


def unrolled(kind, co):
    """Where some points of a skull are on its sheet."""
    d = co - HEART
    away = np.arccos(np.clip(-d[:, 1] / np.maximum(1e-6, np.linalg.norm(d, axis=1)), -1, 1))
    turn = np.arctan2(d[:, 2], d[:, 0])
    r = 0.25 * away / SIGHT
    return np.stack([0.25 + 0.5 * (kind % 2) + r * np.cos(turn), 0.25 + 0.5 * (kind // 2) + r * np.sin(turn)], axis=1)


def face(kind, triangles, wide=1.72):
    """What the wall lets out of a skull: everything up to `wide` radians from
    straight ahead. The rest is in the mortar."""
    def make():
        rings, spokes = 46, 84
        a, t = np.meshgrid(wide * (np.arange(1, rings + 1) / rings) ** 0.9, np.arange(spokes) * math.tau / spokes, indexing="ij")
        out = np.stack([np.sin(a) * np.cos(t), -np.cos(a), np.sin(a) * np.sin(t)], axis=-1).reshape(-1, 3)
        out = np.concatenate([[(0, -1, 0)], out])
        uv = unrolled(kind, HEART + out)
        # An eye is a thumb deep, a nose half of that.
        r = INNER + DEEP * sampled(filled("skulls.png", 2, 9, 0.011 / DEEP), uv[:, 0], uv[:, 1])
        k = lambda i, j: 1 + i * spokes + j % spokes
        faces = [(0, k(0, j), k(0, j + 1), k(0, j + 1)) for j in range(spokes)]
        faces += [(k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)) for i in range(rings - 1) for j in range(spokes)]
        me = bpy.data.meshes.new("face")
        me.from_pydata([tuple(p) for p in HEART + out * r[:, None]], [], [q[:3] if q[2] == q[3] else q for q in faces])
        me.materials.append(M("skulls"))
        ob = f.link(bpy.data.objects.new("face", me))
        if sum(p.normal.dot(p.center - Vector(HEART)) for p in me.polygons) < 0:
            me.flip_normals()
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = triangles / f.count(ob)
        f.apply(ob)
        me = ob.data
        co = clay.coords(ob)
        loops = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", loops)
        me.uv_layers.new(name="uv").data.foreach_set("uv", unrolled(kind, co)[loops].astype(np.float32).ravel())
        return ob
    return STOCK.take(("face", kind, triangles, wide), make)


def set_skull(kind, triangles, at, rot, scale=1.0, slot="skulls", tone=0.0):
    """A skull of the wall in its place. Its normals are those of a ball round
    its heart: the picture knows the rest."""
    ob = face(kind, triangles)
    m = Matrix.LocRotScale(Vector(at), Euler([math.radians(a) for a in rot]), Vector((scale,) * 3))
    ob.data.transform(m)
    heart = np.array(m @ Vector(HEART))
    out = clay.coords(ob) - heart
    out /= np.linalg.norm(out, axis=1)[:, None]
    for q in ob.data.polygons:
        q.use_smooth = True
    ob.data.materials[0] = M(slot)
    ob.data.normals_split_custom_set_from_vertices(out.tolist())
    return tint_faces(ob, tone)


# --------------------------------------------------------------- the long bones
# Depth of the relief (scripts/surfaces/sets/ossuary.mjs), and where the
# foremost bones stand, from the masonry behind the wall.
RELIEF, CREST = 0.078, -0.088


def courses(holes, taken, collapse, x0, x1, top, triangles):
    """The ends of the long bones. The mesh follows the relief and keeps the
    normals of the wall. holes: (z0, z1) bands that belong to the skulls, where
    it steps back into the dark. taken: skulls (x, z, radius) elsewhere."""
    step = 0.007
    nx, nz = int(round((x1 - x0) / step)) + 1, int(round(top / step)) + 1
    xs, zs = np.linspace(x0, x1, nx), np.linspace(0, top, nz)
    x, z = np.meshgrid(xs, zs)
    # The picture starts again somewhere else behind every band of skulls.
    cuts = [(a + b) / 2 for a, b in holes]
    shift = [(random.random(), random.random()) for _ in range(len(cuts) + 1)]
    band = np.searchsorted(cuts, z)
    du, dv = (np.array([s[k] for s in shift])[band] for k in (0, 1))
    seed = random.random() * 40
    p = np.stack([x * 1.6 + seed, z * 1.4, np.full(x.shape, 3.3)], axis=-1)
    slow = -0.02 * clay.fbm(p, 2, 5)
    for d in (x - x0, x1 - x, top - z):
        slow += 0.075 * (1 - np.sqrt(1 - (1 - np.clip(d / 0.05, 0, 1)) ** 2))
    hollow = np.zeros(x.shape)
    for c in collapse:
        ragged = within(c, x, z) + 0.035 * clay.fbm(p * 5, 3, 11)
        hollow = np.maximum(hollow, ease(-0.05, 0.12, ragged))
    slow += 0.165 * hollow
    y = CREST + slow + RELIEF * (1 - sampled(filled("ossuary.png", 2, 5, 0.03 / RELIEF), x + du, z + dv))
    back = np.zeros(x.shape)
    for a, b in holes:
        back = np.maximum(back, ease(-0.035, 0.03, np.minimum(z - a, b - z)))
    for a, b, r in taken:
        back = np.maximum(back, 1 - ease(0.7, 1.05, np.hypot((x - a) / r, (z - b - 0.006) / (r * 1.1))))
    back *= 1 - hollow
    y += 0.07 * back

    def sheet(depth):
        points = np.stack([x, depth, z], axis=-1).reshape(-1, 3)
        k = np.arange(nx * nz).reshape(nz, nx)
        quads = np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]], axis=-1).reshape(-1, 4)
        return clay.from_arrays(points, quads, M("ossuary"))
    calm = sheet(CREST + slow)
    lean = clay.normals(calm).reshape(nz, nx, 3)
    bpy.data.objects.remove(calm)
    # Behind the skulls the wall is only a dark cloth: it can be smooth.
    still = 0.75 * back
    ob = sheet(y * (1 - still) + (CREST + slow + 0.115) * still)
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = triangles / f.count(ob)
    f.apply(ob)
    me = ob.data
    co = clay.coords(ob)
    i = np.clip(np.rint((co[:, 0] - x0) / (x1 - x0) * (nx - 1)).astype(int), 0, nx - 1)
    j = np.clip(np.rint(co[:, 2] / top * (nz - 1)).astype(int), 0, nz - 1)
    loops = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", loops)
    uv = np.empty((len(loops), 2), dtype=np.float32)
    for q in me.polygons:
        own = slice(q.loop_start, q.loop_start + q.loop_total)
        uv[own] = co[loops[own]][:, (0, 2)] + shift[int(np.searchsorted(cuts, q.center.z))]
        q.use_smooth = True
    me.uv_layers.new(name="uv").data.foreach_set("uv", uv.ravel())
    me.normals_split_custom_set_from_vertices(lean[j, i].tolist())
    dark = 0.86 * hollow[j, i] + 0.78 * back[j, i] + 0.25 * ease(0.5, 0, co[:, 2]) + 0.2 * np.clip(clay.fbm(np.stack([co[:, 0] * 2 + seed, co[:, 2] * 2, co[:, 2] * 0], axis=-1), 2, 23), 0, 1)
    first = np.array([q.loop_start for q in me.polygons])
    tone = me.attributes.new("tone", "FLOAT", "FACE")
    tone.data.foreach_set("value", np.clip(dark[loops[first]], 0, 0.93).astype(np.float32))
    return ob


# ------------------------------------------------------------------ the panels
PITCH, ROW = 0.152, 0.143


def lines(z0, rows, x0, x1):
    """Skulls in rows, each row in the hollows of the one below."""
    out = []
    for r in range(rows):
        x = x0 + 0.074 + (r % 2) * PITCH * 0.5 + random.uniform(-0.01, 0.012)
        while x < x1 - 0.06:
            out.append((x + random.gauss(0, 0.005), z0 + r * ROW + random.gauss(0, 0.005)))
            x += PITCH * random.uniform(0.96, 1.06)
    return out


def skulls_at(spots, triangles, gone=0.025, collapse=()):
    """The skulls themselves, none like its neighbour."""
    parts, last = [], None
    for x, z in spots:
        if any(inside(c, x, z) for c in collapse) or random.random() < gone:
            continue
        kind = random.choices(range(4), (5, 3, 5, 3))[0]
        if kind == last and random.random() < 0.6:
            kind = random.randrange(4)
        last = kind
        # Most look straight ahead. Some have turned to their neighbour.
        turned = random.random() < 0.16
        rot = (random.gauss(-5, 6), random.gauss(0, 13 if turned else 5), random.gauss(0, 24 if turned else 9))
        slot = random.choices([t for t, _ in TINTS], [n for _, n in TINTS])[0]
        # Damp climbs from the floor, soot hangs under the vault.
        tone = 0.04 + 0.42 * random.random() ** 1.8 + 0.14 * max(0, 1 - z / 0.5)
        at = (x, -0.078 + random.gauss(0, 0.008) - (0.012 if turned else 0), z)
        parts.append(set_skull(kind, triangles, at, rot, random.uniform(0.93, 1.05), slot, tone))
    return parts


def wall(bands, collapse=(), pattern=(), x0=-1.0, x1=1.0, top=2.36, triangles=9500, each=210, bare=()):
    """bands: (z of the first row, rows). pattern: more skulls (x, z). bare:
    outlines without skulls."""
    spots, holes = [], []
    for z, rows in bands:
        spots += lines(z, rows, x0, x1)
        holes.append((max(-0.1, z - 0.078), min(top + 0.1, z + (rows - 1) * ROW + 0.088)))
    spots = [(x, z) for x, z in spots if not any(inside(c, x, z) for c in bare)]
    parts = skulls_at([*spots, *pattern], each, collapse=collapse)
    parts.append(courses(holes, [(x, z, 0.083) for x, z in pattern], collapse, x0, x1, top, triangles))
    return parts


def bone(kind, at, rot, triangles=110, tone=(0.12, 0.6)):
    """A long bone of the wall. It never sticks out past the panel's edges."""
    o = f.place(long_bone(kind, triangles), rot=(rot[0], rot[1], 0))
    o.data.materials[0] = M("bone.wall")
    f.place(o, at, (0, 0, rot[2]))
    x = clay.coords(o)[:, 0]
    shift = max(0, -1.01 - x.min()) - max(0, x.max() - 1.01)
    return tint_faces(f.place(o, (shift, 0, 0)), random.uniform(*tone))


def loose(xs, z=2.372):
    """Bones thrown on top of the wall when there was no more room."""
    kinds = ("femur", "tibia", "femur", "humerus")
    return [bone(random.choice(kinds), (x, random.uniform(-0.03, 0.06), z + random.uniform(0, 0.03)), (random.uniform(0, 360), 0, random.uniform(-28, 28))) for x in xs]


def ossuary_a():
    """Two rows of dead, four courses of their thighs, and again."""
    random.seed("charnel-a")
    parts = wall([(0.335, 2), (0.9, 2), (1.465, 2), (2.03, 2)])
    parts += loose((-0.7, -0.42, -0.1, 0.2, 0.46, 0.74))
    return done(gather(parts), "ossuary-a", ao=0.2, wear=0.0)


def ossuary_b():
    """Nothing but skulls, round a cross of long bones."""
    random.seed("charnel-b")
    cross = [
        [(-0.135, 0.46), (0.135, 0.46), (0.135, 1.95), (-0.135, 1.95)],
        [(-0.64, 1.305), (0.64, 1.305), (0.64, 1.575), (-0.64, 1.575)],
    ]
    parts = wall([(0.085, 16)], triangles=4200, each=186, bare=cross)
    # Five abreast, head to foot, each knee against the shaft of the next.
    nudge = lambda: random.uniform(-0.012, 0.012)
    for z in (0.625, 1.05, 1.765):
        for k in range(5):
            up = 90 if k % 2 else -90
            o = f.place(long_bone(("femur", "tibia", "femur")[k % 3], 120), rot=(random.uniform(0, 360), up, 0))
            o.data.materials[0] = M("bone.wall")
            tint_faces(o, random.uniform(0.1, 0.5))
            parts.append(f.place(o, (-0.106 + 0.053 * k, -0.088 + nudge(), z + nudge()), (0, random.gauss(0, 1.6), 0)))
    for side in (-1, 0, 1):
        for k in range(5):
            o = bone(("tibia", "femur", "femur")[k % 3], (0.418 * side + nudge(), -0.094 + nudge(), 1.334 + 0.053 * k), (random.uniform(0, 360), 0, 180 * (k % 2)), 120, (0.1, 0.5))
            parts.append(o)
    # One skull where they meet.
    parts.append(set_skull(0, 420, (0, -0.16, 1.44), (-6, 3, 4), 1.04, "skulls", 0.0))
    parts += loose((-0.6, -0.3, 0.1, 0.5))
    return done(gather(parts), "ossuary-b", ao=0.2, wear=0.0)


def ossuary_c():
    """Caved in: the bones behind show, the rest slid to the floor."""
    random.seed("charnel-c")
    cave = [(0.12, 0.7), (0.3, 0.42), (0.78, 0.34), (1.1, 0.5), (1.1, 1.72), (0.72, 1.7), (0.5, 1.44), (0.2, 1.38), (0.02, 1.05)]
    parts = wall([(0.085, 3), (0.8, 3), (1.52, 3), (2.2, 1)], collapse=[cave], each=200)
    kinds = ("femur", "tibia", "humerus")
    # Whole bones showing in the cave, across each other.
    for k in range(34):
        x, z = random.uniform(0.1, 0.98), random.uniform(0.4, 1.66)
        if inside(cave, x, z):
            lean, deep = random.uniform(-52, 52), random.uniform(-0.03, 0.1)
            parts.append(bone(random.choice(kinds), (x, deep, z), (random.uniform(0, 360), lean, random.uniform(-30, 30) + 180 * (k % 2)), tone=(0.3 + 3.2 * max(0, deep), 0.6 + 3.2 * max(0, deep))))
    # The slide at the foot of it, highest against the wall.
    for k in range(24):
        x, y = random.uniform(-0.1, 1.0), -0.1 - 0.42 * random.random() ** 1.2
        high = 0.26 * max(0, 1 + (y + 0.1) / 0.42) * max(0.2, 1 - abs(x - 0.55) / 0.75)
        parts.append(bone(random.choice((*kinds, "radius")), (x, y, 0.03 + high * random.uniform(0.3, 1)), (random.uniform(0, 360), random.uniform(-10, 10), random.uniform(0, 180))))
    for x, y, z, yaw, tilt in ((0.42, -0.3, 0.13, 24, 14), (0.76, -0.24, 0.2, -38, -20), (0.14, -0.42, 0.075, 150, 65), (0.6, -0.42, 0.08, 62, -12), (0.55, -0.16, 0.3, -14, 24)):
        o = f.place(a_skull(random.randrange(4), 380), rot=(tilt, random.uniform(-20, 20), yaw))
        parts.append(tint_faces(f.place(o, (x, y, z)), random.uniform(0.1, 0.4)))
    # Two that hang on at the edge of the hole.
    for x, z, roll in ((0.26, 1.28, 38), (0.86, 1.64, -30)):
        parts.append(set_skull(2, 320, (x, -0.085, z), (14, roll, 16), 1.0, "skulls.tea", 0.15))
    for x, y in ((0.55, -0.42), (0.2, -0.24), (0.8, -0.5)):
        parts.append(f.place(rib_bone(random.uniform(0.9, 1.1)), (x, y, 0.02), (random.uniform(-15, 15), 0, random.uniform(0, 360))))
    for _ in range(4):
        o = vertebra(random.uniform(0.9, 1.2))
        parts.append(f.place(o, (random.uniform(0, 0.95), -random.uniform(0.3, 0.6), 0.01), (random.uniform(0, 40), 0, random.uniform(0, 360))))
    parts += loose((-0.62, -0.3, 0.05))
    return done(gather(parts), "ossuary-c", ao=0.2, wear=0.0)


PROPS = {
    "ossuary-a": ossuary_a,
    "ossuary-b": ossuary_b,
    "ossuary-c": ossuary_c,
}
