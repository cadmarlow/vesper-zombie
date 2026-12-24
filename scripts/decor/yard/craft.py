# What the props of the churchyard share: tints, earth, moss and lichen,
# engraved letters, dead grass, and heaps settled by the physics engine.
import math, random
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
import clay
import forge as f
import stone
from stone import build, face_floats, loft, stain, tint_faces, uv_box

TAU = math.pi * 2
M = stone.M

# slot: tint (linear, multiplied with the texture), roughness, metres per tile.
# Judged under the lamp of the game, which bleaches whatever is not dark: the
# churchyard is wet, and nothing in it was washed for two hundred years.
stone.PALETTE.update({
    "limestone.grave": ((0.47, 0.465, 0.445), 0.95, 1.6),
    "limestone.old": ((0.37, 0.37, 0.355), 0.95, 1.6),
    "limestone.marble": ((0.56, 0.56, 0.545), 0.85, 1.6),
    "limestone.slate": ((0.25, 0.265, 0.28), 0.8, 1.6),
    "limestone.ledger": ((0.25, 0.244, 0.23), 0.9, 1.6),
    "limestone.wall": ((0.34, 0.332, 0.312), 0.95, 1.6),
    "limestone.shrine": ((0.27, 0.265, 0.25), 0.95, 1.6),
    "limestone.crust": ((0.62, 0.64, 0.56), 1.0, 1.6),
    "limestone.black": ((0.13, 0.13, 0.125), 1.0, 1.6),
    "bone.crust": ((0.48, 0.36, 0.16), 1.0, 0.3),
    "mud.moss": ((0.36, 0.54, 0.16), 1.0, 2.0),
    "mud.dark": ((0.5, 0.46, 0.42), 0.8, 2.0),
    # Nothing comes back from the bottom of a grave (see hollow).
    "steel.pit": ((0.004, 0.0035, 0.003), 1.0, 1.0),
    "plaster.lime": ((0.5, 0.5, 0.46), 1.0, 2.0),
    "bark.dead": ((0.42, 0.4, 0.37), 0.95, 0.8),
    "linen.straw": ((0.31, 0.265, 0.17), 0.95, 0.8),
    "linen.nettle": ((0.11, 0.115, 0.05), 0.95, 0.8),
    "linen.shroud": ((0.19, 0.172, 0.138), 0.95, 0.8),
    "linen.mired": ((0.1, 0.084, 0.061), 0.95, 0.8),
    "burlap.shroud": ((0.27, 0.25, 0.215), 0.95, 0.5),
    "burlap.rope": ((0.42, 0.35, 0.26), 0.95, 0.5),
    "burlap.sand": ((0.23, 0.215, 0.172), 0.95, 0.5),
    "flesh.dead": ((0.4, 0.38, 0.33), 0.62, 0.4),
    "oldwood.rot": ((0.43, 0.4, 0.355), 0.95, 1.0),
    "oldwood.dark": ((0.25, 0.225, 0.2), 0.95, 1.0),
    "oldwood.pale": ((0.62, 0.55, 0.45), 0.9, 1.0),
    "wood.worn": ((0.3, 0.236, 0.172), 0.9, 1.2),
    "wood.shaft": ((0.2, 0.155, 0.11), 0.9, 1.2),
    # Paint left long ago; what remains is brown and drinks the light.
    "rust.bar": ((0.21, 0.18, 0.165), 0.95, 0.6),
    "rust.dark": ((0.36, 0.3, 0.27), 0.95, 0.6),
    "rust.sheet": ((0.27, 0.225, 0.2), 0.95, 0.6),
    # Enamel gone dull. The painted set is glossy: facing the lamp, the plate
    # was a mirror.
    "plaster.plate": ((0.21, 0.2, 0.17), 1.0, 0.6),
    "mud.ink": ((0.06, 0.055, 0.05), 1.0, 1.0),
    "painted.black": ((0.05, 0.05, 0.052), 0.55, 0.6),
    "ceramic.jet": ((0.045, 0.045, 0.055), 0.55, 0.8),
})


def rand(a, b):
    return random.uniform(a, b)


POROUS = {"plaster", "concrete", "stone", "masonry", "ashlar", "limestone", "bark", "mud", "wood", "oldwood"}


def soak(ob, fn):
    """Water: the free mask of what drinks it. On iron, cloth and skin the
    same mask is blood, so those are left alone."""
    me = ob.data
    names = [s.material.name.split(".")[0] in POROUS for s in ob.material_slots]
    wet = {v for p in me.polygons if names[p.material_index] for v in p.vertices}
    a = me.attributes.get("mask") or me.attributes.new("mask", "FLOAT", "POINT")
    for i in wet:
        a.data[i].value = max(a.data[i].value, min(1.0, max(0.0, fn(me.vertices[i].co))))
    return ob


# ------------------------------------------------------------------- sculpting
def close(field, p, band, fn):
    """Add fn(positions) near the surface only: noise is the slow part."""
    m = np.abs(field) < band
    out = field.copy()
    out[m] += np.asarray(fn(p[m]), dtype=np.float32)
    return out


def sample(g, values, points):
    """Trilinear reading of a grid at any point."""
    q = (np.asarray(points, dtype=np.float32) - g.lo) / g.voxel
    i = np.clip(np.floor(q).astype(np.int32), 0, np.array(values.shape) - 2)
    r = np.clip(q - i, 0, 1)
    out = np.zeros(len(q), dtype=np.float32)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (r[:, 0] if dx else 1 - r[:, 0]) * (r[:, 1] if dy else 1 - r[:, 1]) * (r[:, 2] if dz else 1 - r[:, 2])
                out += w * values[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
    return out


def grimed(ob, g, field, reach=0.018, much=1.7):
    """Soot held by the hollows of a carving, read from the field it was cut
    from. The lamp of the player shines along his eyes and flattens every
    relief: only this makes a face or a moulding readable."""
    me = ob.data
    c = np.array([p.center + p.normal * reach for p in me.polygons], dtype=np.float32)
    held = np.clip((1 - sample(g, field, c) / reach) * much, 0, 1)
    face_floats(me, "joint").data.foreach_set("value", held.astype(np.float32))
    return ob


def drop_faces(ob, test):
    """Delete the faces whose centre passes test(centres, normals) -> bools."""
    me = ob.data
    n = len(me.polygons)
    c, no = np.empty(n * 3, dtype=np.float32), np.empty(n * 3, dtype=np.float32)
    me.polygons.foreach_get("center", c)
    me.polygons.foreach_get("normal", no)
    gone = test(c.reshape(-1, 3), no.reshape(-1, 3))
    if gone.any():
        stone.turn_faces(me, gone, delete=True)
    return ob


def moss(g, field, cover, thick=0.013, triangles=380, slot="mud.moss", seed=0.0, floor=0.0):
    """Cushions growing out of a sculpted stone: the same field, swollen where
    cover(positions) -> 0..1 says that the place is damp enough. The cushions
    dive back into the stone, so their edge is never a cut."""
    band = np.abs(field) < 0.05
    p = g.p[band]
    grows = np.asarray(cover(p), dtype=np.float32) + 0.95 * clay.fbm(p * 6.5, 2, seed) + 0.4 * clay.fbm(p * 21, 2, seed + 2) - 0.55
    swell = np.full(field.shape, -0.02, dtype=np.float32)
    swell[band] = np.clip(grows * 2.4, -1, 1) * thick + 0.004 * clay.fbm(p * 42, 2, seed + 4) * (grows > 0)
    ob = g.mesh(field - swell, M(slot))
    under = lambda c, n: (sample(g, swell, c) < -0.0012) | (c[:, 2] < floor - 0.02)
    drop_faces(ob, under)
    clay.crumbs(ob, 0.022)
    if not len(ob.data.polygons):
        bpy.data.objects.remove(ob)
        return None
    clay.reduce(ob, triangles, angle=70)
    return uv_box(ob)


class Skin:
    """Finished surface that thin things are laid on."""

    def __init__(self, *obs):
        self.trees = [BVHTree.FromPolygons([v.co.copy() for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons]) for o in obs]

    def cast(self, origin, direction, reach=4.0):
        best = None
        for t in self.trees:
            at, n, _, d = t.ray_cast(Vector(origin), Vector(direction), reach)
            if at is not None and (best is None or d < best[2]):
                best = (at, n if n.dot(Vector(direction)) < 0 else -n, d)
        return best

    def front(self, x, z, y=-2.0):
        return self.cast((x, y, z), (0, 1, 0))

    def near(self, point):
        return min((t.find_nearest(Vector(point)) for t in self.trees), key=lambda q: q[3])


def lichen(skin, spots, slot="limestone.crust", lift=0.0014):
    """Crusts: flat rosettes with a lobed rim, laid on the stone. spots:
    (origin, direction, radius); the ray finds the surface."""
    verts, faces, normals = [], [], []
    for origin, direction, r in spots:
        hit = skin.cast(origin, direction)
        if not hit:
            continue
        at, n, _ = hit
        u = n.orthogonal().normalized()
        w = n.cross(u)
        count = max(8, min(13, int(r * 420)))
        seed, lobes = rand(0, 90), random.randrange(3, 6)
        rim = []
        for k in range(count):
            a = TAU * k / count
            q = r * (0.75 + 0.16 * math.cos(lobes * a + seed) + 0.5 * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, seed))) + rand(-0.12, 0.12))
            o = at + u * q * math.cos(a) + w * q * math.sin(a) + n * 0.04
            h = skin.cast(o, -n, 0.09)
            rim.append((h[0] + h[1] * lift * 0.5, h[1]) if h else None)
        if any(q is None or q[1].dot(n) < 0.5 for q in rim):
            continue
        i = len(verts)
        verts.append(at + n * lift * 1.5)
        normals.append(n)
        for c, m in rim:
            verts.append(c)
            normals.append((m * 0.8 + (c - at).normalized() * 0.4).normalized())
        faces += [(i, i + 1 + k, i + 1 + (k + 1) % count) for k in range(count)]
    if not faces:
        return None
    ob = build(verts, faces, M(slot))
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
    return uv_box(ob)


def scattered(count, x, z, r=(0.012, 0.045), clusters=4, reach=0.12):
    """Rays toward the front of a stone, gathered in colonies."""
    heads = [(rand(*x), rand(*z)) for _ in range(clusters)]
    out = []
    for _ in range(count):
        cx, cz = random.choice(heads)
        px, pz = random.gauss(cx, reach), random.gauss(cz, reach)
        out.append(((px, -2.0, pz), (0, 1, 0), rand(*r) * (0.6 + 0.8 * random.random() ** 2)))
    return out


def hollow(faces):
    """Black nothing behind an opening. Its normals look away from whoever
    looks in: no lamp, flame or moon can then draw a highlight on it, which
    would turn the hole into a sheet of steel."""
    ob = tint_faces(uv_box(faces), 1.0)
    me = ob.data
    me.normals_split_custom_set([tuple(-p.normal) for p in me.polygons for _ in p.vertices])
    return ob


def seen_from(ob, point):
    """Turn an open sheet of stone toward the place it is looked at from."""
    me = ob.data
    if sum(p.area * p.normal.dot(Vector(point) - p.center) for p in me.polygons) < 0:
        me.flip_normals()
    return ob


# --------------------------------------------------------------------- letters
def _ring(cx, cz, rx, rz, a0, a1, n):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + rz * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


# Capitals of a village mason: (width, [(weight, points)]), cap height 1.
_S = [(0.52, 0.8)] + _ring(0.3, 0.745, 0.225, 0.235, 40, 262, 6)[1:] + _ring(0.3, 0.27, 0.25, 0.26, 82, -140, 6)[1:]
GLYPHS = {
    "A": (0.74, [(0.6, [(0.02, 0), (0.37, 1)]), (1, [(0.37, 1), (0.72, 0)]), (0.6, [(0.16, 0.34), (0.6, 0.34)])]),
    "B": (0.6, [(1, [(0.1, 0), (0.1, 1)]), (0.8, [(0.1, 1), (0.3, 1), (0.47, 0.9), (0.47, 0.65), (0.3, 0.54), (0.1, 0.54)]), (0.8, [(0.3, 0.54), (0.53, 0.43), (0.55, 0.14), (0.34, 0), (0.1, 0)])]),
    "C": (0.7, [(0.9, _ring(0.42, 0.5, 0.36, 0.5, 48, 312, 8))]),
    "D": (0.74, [(1, [(0.1, 0), (0.1, 1)]), (0.9, [(0.1, 1), (0.36, 0.98), (0.6, 0.8), (0.68, 0.5), (0.6, 0.2), (0.36, 0.02), (0.1, 0)])]),
    "E": (0.56, [(1, [(0.1, 0), (0.1, 1)]), (0.7, [(0.1, 1), (0.52, 1)]), (0.7, [(0.1, 0.52), (0.44, 0.52)]), (0.7, [(0.1, 0), (0.54, 0)])]),
    "F": (0.53, [(1, [(0.1, 0), (0.1, 1)]), (0.7, [(0.1, 1), (0.5, 1)]), (0.7, [(0.1, 0.5), (0.42, 0.5)])]),
    "G": (0.74, [(0.9, _ring(0.42, 0.5, 0.36, 0.5, 48, 300, 8)), (1, [(0.67, 0.04), (0.67, 0.42)]), (0.6, [(0.45, 0.42), (0.67, 0.42)])]),
    "H": (0.72, [(1, [(0.1, 0), (0.1, 1)]), (1, [(0.62, 0), (0.62, 1)]), (0.6, [(0.1, 0.52), (0.62, 0.52)])]),
    "I": (0.22, [(1, [(0.11, 0), (0.11, 1)])]),
    "J": (0.42, [(1, [(0.32, 1), (0.32, 0.22), (0.2, 0.02), (0.03, 0.08)])]),
    "K": (0.66, [(1, [(0.1, 0), (0.1, 1)]), (0.6, [(0.58, 1), (0.1, 0.42)]), (1, [(0.26, 0.58), (0.64, 0)])]),
    "L": (0.54, [(1, [(0.1, 1), (0.1, 0)]), (0.7, [(0.1, 0), (0.52, 0)])]),
    "M": (0.86, [(0.7, [(0.08, 0), (0.14, 1)]), (1, [(0.14, 1), (0.43, 0.12)]), (0.6, [(0.43, 0.12), (0.72, 1)]), (1, [(0.72, 1), (0.78, 0)])]),
    "N": (0.74, [(0.7, [(0.1, 0), (0.1, 1)]), (1, [(0.1, 1), (0.64, 0)]), (0.7, [(0.64, 0), (0.64, 1)])]),
    "O": (0.8, [(0.9, _ring(0.4, 0.5, 0.36, 0.5, 90, 450, 10))]),
    "P": (0.58, [(1, [(0.1, 0), (0.1, 1)]), (0.8, [(0.1, 1), (0.34, 1), (0.52, 0.88), (0.52, 0.62), (0.34, 0.48), (0.1, 0.48)])]),
    "Q": (0.8, [(0.9, _ring(0.4, 0.5, 0.36, 0.5, 90, 450, 10)), (0.8, [(0.44, 0.24), (0.8, -0.12)])]),
    "R": (0.64, [(1, [(0.1, 0), (0.1, 1)]), (0.8, [(0.1, 1), (0.34, 1), (0.5, 0.88), (0.5, 0.64), (0.34, 0.52), (0.1, 0.52)]), (1, [(0.3, 0.52), (0.64, 0)])]),
    "S": (0.58, [(0.9, _S)]),
    "T": (0.64, [(1, [(0.32, 0), (0.32, 1)]), (0.7, [(0.02, 1), (0.62, 1)])]),
    "U": (0.7, [(1, [(0.1, 1), (0.1, 0.3), (0.2, 0.06), (0.35, 0), (0.5, 0.06), (0.6, 0.3), (0.6, 1)])]),
    "V": (0.7, [(1, [(0.02, 1), (0.35, 0)]), (0.6, [(0.35, 0), (0.68, 1)])]),
    "X": (0.7, [(1, [(0.04, 1), (0.66, 0)]), (0.6, [(0.62, 1), (0.04, 0)])]),
    "Y": (0.66, [(1, [(0.02, 1), (0.33, 0.48)]), (0.6, [(0.64, 1), (0.33, 0.48)]), (1, [(0.33, 0.48), (0.33, 0)])]),
    "Z": (0.62, [(0.7, [(0.06, 1), (0.58, 1)]), (1, [(0.58, 1), (0.04, 0)]), (0.7, [(0.04, 0), (0.58, 0)])]),
    "0": (0.62, [(0.9, _ring(0.31, 0.5, 0.26, 0.5, 90, 450, 8))]),
    "1": (0.34, [(1, [(0.2, 0), (0.2, 1), (0.05, 0.84)])]),
    "2": (0.58, [(0.9, [(0.06, 0.78), (0.14, 0.95), (0.32, 1), (0.48, 0.88), (0.48, 0.66), (0.05, 0), (0.56, 0)])]),
    "3": (0.56, [(0.9, [(0.08, 0.98), (0.48, 0.98), (0.24, 0.6), (0.46, 0.5), (0.5, 0.24), (0.36, 0.02), (0.06, 0.06)])]),
    "4": (0.62, [(0.9, [(0.42, 0), (0.42, 1), (0.03, 0.3), (0.6, 0.3)])]),
    "5": (0.56, [(0.9, [(0.48, 1), (0.14, 1), (0.1, 0.58), (0.34, 0.6), (0.5, 0.42), (0.48, 0.16), (0.3, 0), (0.05, 0.05)])]),
    "6": (0.58, [(0.9, [(0.44, 0.96), (0.2, 0.8), (0.07, 0.46), (0.08, 0.16), (0.28, 0), (0.48, 0.12), (0.5, 0.38), (0.32, 0.54), (0.09, 0.4)])]),
    "7": (0.56, [(0.9, [(0.04, 1), (0.53, 1), (0.2, 0)])]),
    "8": (0.58, [(0.9, _ring(0.29, 0.76, 0.18, 0.24, -90, 270, 7)), (0.9, _ring(0.29, 0.27, 0.23, 0.27, 90, 450, 8))]),
    "9": (0.58, [(0.9, [(0.13, 0.04), (0.38, 0.2), (0.5, 0.54), (0.5, 0.84), (0.3, 1), (0.1, 0.88), (0.08, 0.62), (0.26, 0.46), (0.49, 0.6)])]),
    "-": (0.5, [(0.7, [(0.08, 0.46), (0.42, 0.46)])]),
    ".": (0.24, [(1.3, [(0.12, 0), (0.12, 0.1)])]),
    ",": (0.24, [(1.1, [(0.14, 0.08), (0.06, -0.14)])]),
    "'": (0.2, [(0.9, [(0.1, 1), (0.08, 0.78)])]),
    "+": (0.6, [(1, [(0.3, -0.05), (0.3, 1.05)]), (0.9, [(0.04, 0.68), (0.56, 0.68)])]),
    " ": (0.34, []),
}
ACCENTS = {"É": ("E", [(0.26, 1.13), (0.44, 1.3)]), "È": ("E", [(0.18, 1.3), (0.36, 1.13)]), "Ê": ("E", [(0.14, 1.13), (0.3, 1.27), (0.46, 1.13)]),
           "Î": ("I", [(-0.03, 1.13), (0.11, 1.27), (0.25, 1.13)]), "Ç": ("C", [(0.44, 0.0), (0.36, -0.2)]), "À": ("A", [(0.24, 1.3), (0.42, 1.13)])}


def _glyph(c):
    if c in ACCENTS:
        base, mark = ACCENTS[c]
        w, strokes = GLYPHS[base]
        return w, [*strokes, (0.7, mark)]
    return GLYPHS[c]


def measure(text, size, gap=0.17):
    return sum(_glyph(c)[0] + gap for c in text) * size - gap * size


def engrave(skin, lines, material, eaten=None, depth=0.75, cut=None, fine=0.045, rakes=()):
    """Letters cut in a stone. A groove is a ribbon laid a hair above the
    surface: it carries the slopes and the dirt of a V cut, for few triangles.
    lines: (text, cap height, centre x, baseline z). eaten(x, z) -> 0..1: how
    far the weather got; above 0.75 nothing is left. cut(x, z) -> hit: how
    to find the surface, the front face by default. rakes: other cuts,
    ((x, z) points, half width)."""
    hit = cut or skin.front
    verts, faces, loops, dirt = [], [], [], []

    def ribbon(points, half, wide):
        """points: (x, z) on the stone."""
        run = []

        def flush():
            if len(run) > 1:
                i = len(verts)
                for k, (x, z, w, h, e) in enumerate(run):
                    a, b = run[max(0, k - 1)], run[min(len(run) - 1, k + 1)]
                    d = Vector((b[0] - a[0], b[1] - a[1]))
                    d = d.normalized() if d.length > 1e-9 else Vector((0, 1))
                    s = Vector((-d.y, d.x))
                    out = h[1]
                    base = h[0] + out * 0.0011
                    side = Vector((s.x, 0, s.y))
                    side = (side - out * side.dot(out)).normalized()
                    verts.extend((base + side * w, base - side * w) if not wide else (base + side * w, base, base - side * w))
                    run[k] = (*run[k][:4], e, side, out)
                step = 3 if wide else 2
                for k in range(len(run) - 1):
                    a, b = i + k * step, i + (k + 1) * step
                    e = (run[k][4] + run[k + 1][4]) / 2
                    lane = [(a, a + 1, b + 1, b, 1), (a + 1, a + 2, b + 2, b + 1, -1)] if wide else [(a, a + 1, b + 1, b, 0)]
                    for q in lane:
                        n = (run[k][6] - run[k][5] * 0.85 * q[4] * (1 - e)).normalized()
                        c = verts[q[0]], verts[q[1]], verts[q[2]]
                        ring = list(q[:4])
                        if (c[1] - c[0]).cross(c[2] - c[1]).dot(run[k][6]) < 0:
                            ring.reverse()
                        faces.append(ring)
                        loops.extend([tuple(n)] * 4)
                        dirt.append(depth * (1 - 0.8 * e))
            run.clear()
        for x, z in points:
            e = eaten(x, z) if eaten else 0.0
            h = hit(x, z) if e < 0.75 else None
            if not h or (run and (h[0] - run[-1][3][0]).length > 0.05):
                flush()
            if h:
                run.append((x, z, half * (1 - 0.45 * e), h, e))
        flush()

    for text, size, cx, z in lines:
        x = cx - measure(text, size) / 2
        wide = size >= fine
        for c in text:
            w, strokes = _glyph(c)
            dz, turn, grow = rand(-0.012, 0.012) * size, rand(-0.02, 0.02), rand(0.97, 1.03)
            for weight, pts in strokes:
                pts = [(x + (px - w / 2) * grow * size + w * size / 2 + pz * turn * size, z + dz + pz * grow * size) for px, pz in pts]
                fineness = 0.03
                line = [pts[0]]
                for a, b in zip(pts, pts[1:]):
                    n = max(1, round(math.dist(a, b) / fineness))
                    line += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
                ribbon(line, size * 0.066 * weight, wide)
                if wide:
                    # Roman capitals: a short stroke of the chisel closes the stems.
                    for a, b in ((pts[0], pts[1]), (pts[-1], pts[-2])):
                        if abs(a[1] - b[1]) > 0.25 * size and min(abs(a[1] - z - dz), abs(a[1] - z - dz - size)) < 0.05 * size:
                            ribbon([(a[0] - 0.12 * size, a[1]), (a[0] + 0.12 * size, a[1])], size * 0.03, False)
            x += (w + 0.17) * size
    for points, half in rakes:
        ribbon(points, half, False)
    if not faces:
        return None
    ob = build(verts, faces, material, joint=dirt)
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.normals_split_custom_set(loops)
    return uv_box(ob)


# ----------------------------------------------------------------------- earth
def skirt(outline, reach=0.09, height=0.05, slot="mud", deep=0.06, seed=0.0):
    """Earth heaped by the rain around the foot of a standing stone. outline:
    (x, y) of the foot, counter-clockwise."""
    n = len(outline)
    cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    rings = [[], [], [], []]
    for x, y in outline:
        d = Vector((x - cx, y - cy)).normalized()
        k = noise.noise(Vector((x * 6 + seed, y * 6, seed)))
        h, r = height * (0.75 + 0.9 * k), reach * (1 + 0.55 * noise.noise(Vector((x * 5, y * 5 + seed, 3))))
        inner = Vector((x, y)) - d * 0.03
        rings[0].append(Vector((*(Vector((x, y)) + d * (r + 0.03)), -deep)))
        rings[1].append(Vector((*(Vector((x, y)) + d * r), 0.004)))
        rings[2].append(Vector((*(Vector((x, y)) + d * r * rand(0.35, 0.55)), max(0.008, h * rand(0.55, 0.8)))))
        rings[3].append(Vector((*inner, max(0.012, h))))
    return uv_box(loft(M(slot), rings, smooth=70))


def rectangle(w, d, step=0.12, at=(0, 0)):
    """Counter-clockwise outline of a rectangle, cut in short steps."""
    c = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    out = []
    for a, b in zip(c, c[1:] + c[:1]):
        n = max(1, round(math.dist(a, b) / step))
        out += [(at[0] + a[0] + (b[0] - a[0]) * i / n, at[1] + a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return out


# ----------------------------------------------------------------------- grass
class Blades:
    """Thin leaves gathered in one mesh, drawn from both sides by the game."""

    def __init__(self, slot):
        self.slot, self.verts, self.faces, self.normals, self.uvs, self.tones = slot, [], [], [], [], []

    def strip(self, path, widths, side, tone=0.0):
        """Ribbon along a path; the last width may be 0 for a point."""
        n = len(path)
        v = random.random()
        rows = []
        for k, (p, w) in enumerate(zip(path, widths)):
            t = (path[min(n - 1, k + 1)] - path[max(0, k - 1)]).normalized()
            s = (side - t * side.dot(t)).normalized()
            m = (s.cross(t) + Vector((0, 0, 0.35))).normalized()
            row = []
            for e in ((0,) if w < 1e-5 else (-1, 1)):
                row.append(len(self.verts))
                self.verts.append(p + s * e * w / 2)
                self.normals.append(m)
                self.uvs.append((v + e * w, v + k * 0.11))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            self.faces.append([a[0], a[-1], b[-1], b[0]] if len(b) == 2 and len(a) == 2 else [a[0], a[-1], b[0]])
            self.tones.append(tone)
        return self

    def blade(self, root, yaw, lean, length, width, droop=0.5, cuts=3, fold=None, tone=0.0):
        """Grass blade: rises, leans, bends over under its own weight. fold:
        place (0..1) where it was snapped."""
        out = Vector((math.cos(yaw), math.sin(yaw), 0))
        side = Vector((-out.y, out.x, 0))
        side = (side + out * rand(-0.5, 0.5)).normalized()
        a, step = math.radians(lean), length / cuts
        p, path = Vector(root), [Vector(root)]
        for k in range(cuts):
            t = (k + 0.5) / cuts
            b = a + droop * 1.9 * t * t
            if fold is not None and t > fold:
                b += rand(1.3, 2.0)
            p = p + (out * math.sin(b) + Vector((0, 0, math.cos(b)))) * step
            p.z = max(p.z, 0.006)
            path.append(p.copy())
        return self.strip(path, [width * (1 - 0.35 * k / cuts) for k in range(cuts)] + [0], side, tone)

    def done(self):
        flat = [self.uvs[i] for q in self.faces for i in q]
        ob = build(self.verts, self.faces, M(self.slot), flat, tone=self.tones)
        for p in ob.data.polygons:
            p.use_smooth = True
        ob.data.normals_split_custom_set_from_vertices([tuple(n) for n in self.normals])
        return ob


def tuft(count, reach, height, at=(0, 0), slot="linen.straw", width=0.006, cuts=2, away=None):
    """A few dead blades at the foot of something. away: direction in degrees
    they are pushed to by what stands behind them."""
    g = Blades(slot)
    for _ in range(count):
        yaw = math.radians(away + random.gauss(0, 50)) if away is not None else rand(0, TAU)
        r = reach * math.sqrt(random.random())
        root = Vector((at[0] + r * math.cos(yaw), at[1] + r * math.sin(yaw), -0.01))
        g.blade(root, yaw + random.gauss(0, 0.5), rand(4, 38), height * rand(0.45, 1.1), width * rand(0.7, 1.2), rand(0.2, 0.9), cuts, tone=rand(0, 0.45),
                fold=rand(0.4, 0.8) if random.random() < 0.2 else None)
    return g.done()


# --------------------------------------------------------------------- physics
def settle(loose, fixed=(), frames=110, friction=0.9, margin=0.002, floor=True, reach=(4, 4)):
    """Let heavy pieces fall and come to rest, then bake where they lie. Each
    piece is a convex hull whose mesh is centred on its own origin; its start
    is read from location and rotation_euler. Returns the pieces that stayed
    within reach: one squeezed through a wall rolls away, or falls for ever."""
    scene = bpy.context.scene
    if not scene.rigidbody_world:
        bpy.ops.rigidbody.world_add()
    world = scene.rigidbody_world
    world.enabled = True
    if not world.collection:
        world.collection = bpy.data.collections.new("bodies")
    world.substeps_per_frame, world.solver_iterations = 12, 20
    world.point_cache.frame_start, world.point_cache.frame_end = 1, frames
    scene.frame_start, scene.frame_end = 1, frames
    scene.frame_set(1)
    ground = f.box(None, (12, 12, 1), (0, 0, -0.5), b=0) if floor else None
    still = [*fixed, *([ground] if ground else [])]
    for ob, kind in [(o, "ACTIVE") for o in loose] + [(o, "PASSIVE") for o in still]:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.rigidbody.object_add(type=kind)
        b = ob.rigid_body
        b.collision_shape = "CONVEX_HULL" if kind == "ACTIVE" else "MESH"
        b.friction, b.restitution, b.use_margin, b.collision_margin = friction, 0.0, True, margin
        b.linear_damping, b.angular_damping = 0.1, 0.25
        if kind == "ACTIVE":
            d = ob.dimensions
            b.mass = max(0.5, d.x * d.y * d.z * 1500)
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    where = [ob.evaluated_get(dg).matrix_world.copy() for ob in loose]
    for ob in [*loose, *still]:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.rigidbody.object_remove()
    kept = []
    for ob, m in zip(loose, where):
        at = m.translation
        if at.z < -0.2 or abs(at.x) > reach[0] or abs(at.y) > reach[1]:
            print("NOTE lost a piece at", [round(v, 1) for v in at], flush=True)
            bpy.data.objects.remove(ob)
            continue
        ob.data.transform(m)
        ob.matrix_world = Matrix()
        kept.append(ob)
    if ground:
        bpy.data.objects.remove(ground)
    bpy.ops.rigidbody.world_remove()
    scene.frame_set(1)
    return kept


def shaded(ob, value):
    """Darken a whole part (0..1)."""
    return tint_faces(ob, value)


def crusted(ob, fn):
    """Dirt per vertex, fn(position) -> 0..1, so with soft edges, where the
    "joint" of a face would draw its triangles. Applied by done()."""
    crust = ob.data.attributes.new("crust", "FLOAT", "POINT")
    crust.data.foreach_set("value", np.array([min(1, max(0, fn(v.co))) for v in ob.data.vertices], dtype=np.float32))
    return ob


def bloodied(ob, fn):
    """Blood some days old; fn comes from bodies.blood. A full mask is wet, and
    wet blood that faces the lamp mirrors it and turns pink: the mask stays
    low, over a brown crust."""
    return stain(crusted(ob, lambda c: 2.4 * fn(c)), lambda c: min(0.33, 1.5 * fn(c)))


# The game paints a worn edge in one pale colour, whatever the tint below. Right
# for an arris; but every pleat of a shroud, and the whole skin of a twig or a
# pole, would count as edges and come out bleached.
UNWORN = ("linen", "burlap", "bark.twig", "wood.shaft")
# It also lets pale dust settle on top of everything, as far as the occlusion
# allows: on charcoal that turned white in front of the lamp.
SOOTY = ("oldwood.char",)


def done(ob, name, **how):
    """stone.done, then no worn edges nor dust on the slots above, and the
    crusts."""
    co = clay.coords(ob)
    lo, hi = co.min(axis=0), co.max(axis=0)
    # The game takes its collisions and its culling from these bounds.
    if lo[2] < -1 or np.abs([lo[:2], hi[:2]]).max() > 6 or hi[2] > 11:
        raise ValueError(f"{name}: a piece got away, {lo.round(2)} to {hi.round(2)}")
    stone.done(ob, name, **how)
    me = ob.data
    soft = np.array([m.name.startswith(UNWORN) for m in me.materials])
    sooty = np.array([m.name.startswith(SOOTY) for m in me.materials])
    slot, total = np.empty(len(me.polygons), dtype=np.int32), np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("material_index", slot)
    me.polygons.foreach_get("loop_total", total)
    layer = me.color_attributes["Col"]
    col = np.empty(len(layer.data) * 4, dtype=np.float32)
    layer.data.foreach_get("color", col)
    col = col.reshape(-1, 4)
    col[np.repeat(soft[slot], total), 1] = 0
    col[np.repeat(sooty[slot], total), :2] *= 0.25
    crust = me.attributes.get("crust")
    if crust:
        held, vert = np.empty(len(me.vertices), dtype=np.float32), np.empty(len(me.loops), dtype=np.int32)
        crust.data.foreach_get("value", held)
        me.loops.foreach_get("vertex_index", vert)
        held = held[vert]
        col[:, 0] *= 1 - 0.4 * held
        col[:, 1] *= 1 - held
        col[:, 2] = np.maximum(col[:, 2], held)
        me.attributes.remove(crust)
    me.color_attributes["Col"].data.foreach_set("color", col.ravel())
    return ob


def tones(ob, fn, name="tone"):
    """Darkness per face: fn(centre) -> 0..1. name "joint": caked dirt."""
    a = face_floats(ob.data, name)
    a.data.foreach_set("value", np.array([fn(p.center) for p in ob.data.polygons], dtype=np.float32))
    return ob
