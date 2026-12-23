# What the liturgy left in stone and bronze: the high altar, the slab that
# replaced it, the font and the eagle of the lectern.
import math, random
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector
import clay
import forge as f
from light import candle, puddle
from portal import saint
from relief import dropped, eaten, flat, foil, hewn, spread, trefoil
from stone import PALETTE, M, done, gather, loft, noise_at, stain, uv_box

NEEDS = ("relief", "light", "bones", "portal", "carving", "joinery", "nave", "walls")
TAU = math.pi * 2
# Blood that dried in the channels of the slab: a skin of its own, because the
# free mask means damp on stone.
PALETTE["wax.blood"] = ((0.085, 0.008, 0.006), 0.3, 0.3)


def climbing(height=0.35, amount=0.8):
    """Damp from the floor, for stain()."""
    return lambda c: amount * max(0.0, min(1.0, 1.1 - c.z / height + 0.9 * noise_at(c.x * 3, c.y * 3, c.z * 3)))


# ------------------------------------------------------------------ altar
def arcade_front(w, h, bays, figure, triangles, seed=0.0, thick=0.17, voxel=0.0095, foot=0.1):
    """Slab carved with niches and their saints, face at y = 0 toward -Y,
    standing on z = 0. figure(i) -> options of saint(), or None."""
    S = M("limestone")
    g = clay.Grid((-w / 2 - 0.02, -0.075, -0.02), (w / 2 + 0.02, thick, h + 0.02), voxel)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    d = clay.slabbox(p, (0, thick / 2 + 0.1, h / 2), (w / 2, thick / 2 + 0.1, h / 2), 0.012)
    step = w / bays
    a, spring, rise = step * 0.4, h * 0.62, step * 0.5
    for i in range(bays):
        u = x - (i - (bays - 1) / 2) * step
        mouth = trefoil(u, z, a, spring, rise, foot)
        d = clay.smax(d, -np.maximum(mouth, y - 0.105), 0.006)
        # Roll moulding round the opening.
        roll = np.hypot(np.maximum(np.abs(mouth - 0.012), 0), y + 0.002) - 0.011
        d = clay.smin(d, np.where(z > spring - 0.02, roll, 9), 0.006)
    for i in range(bays + 1):
        c = min(w / 2 - 0.035, max(-w / 2 + 0.035, (i - bays / 2) * step))
        d = clay.smin(d, clay.limb(p, (c, -0.012, foot), (c, -0.012, spring), 0.019), 0.005)
        d = clay.smin(d, clay.blob(p, (c, -0.012, spring - 0.005), (0.034, 0.034, 0.026)), 0.006)
        d = clay.smin(d, clay.blob(p, (c, -0.012, foot + 0.005), (0.032, 0.032, 0.02)), 0.006)
        # Spandrels: a small leaf boss between two gables.
        d = clay.smin(d, clay.blob(p, (c, 0.0, spring + rise * 0.92), (0.03, 0.02, 0.034)) + 0.004 * np.cos(np.arctan2(z - spring - rise * 0.92, x - c) * 5), 0.006)
    d = clay.smin(d, clay.slabbox(p, (0, 0.01, foot - 0.045), (w / 2, 0.04, 0.026), 0.016), 0.012)
    d = clay.smin(d, clay.slabbox(p, (0, 0.01, h - 0.03), (w / 2, 0.035, 0.022), 0.014), 0.012)
    for i in range(bays):
        options = figure(i)
        if options:
            tall = options.pop("tall", 0.83) * (spring + rise - foot)
            d = saint(p, d, ((i - (bays - 1) / 2) * step, 0.048, foot + 0.004), tall, seed + i * 1.7, **options)
    d = np.maximum(d + eaten(p, seed + 3, 1.15), y - thick + 0.008)
    # The back is never seen.
    ob = g.mesh(d, S)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.calc_center_median().y > thick - 0.02 and q.normal.y > 0.7], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    return uv_box(clay.reduce(ob, triangles, angle=55))


def table_edge(half, low=0.07, cove=0.055):
    """Underside of an altar table: hollowed toward the block."""
    def shape(p, d):
        out = np.maximum(np.abs(p[..., 0]) - half[0], np.abs(p[..., 1]) - half[1])
        z = p[..., 2] + half[2]
        cut = out + cove * np.clip(1 - z / low, 0, 1) ** 0.6
        return clay.smax(d, cut, 0.006)
    return shape


def altar():
    """High altar, still dressed for the last mass."""
    random.seed("altar")
    parts = []

    def figure(i):
        if i == 2:
            return dict(seated=True, tall=0.8)
        return dict(headless=i in (0, 3), turn=(24, 12, 0, -10, -26)[i], tall=0.86)
    parts.append(f.place(arcade_front(2.14, 0.8, 5, figure, 3000, seed=4.0), (0, -0.42, 0.09)))
    for s in (-1, 1):
        parts.append(hewn((0.42, 0.8, 0.8), (s * 0.85, 0.03, 0.49), seed=7.0 + s, triangles=170))
    parts.append(hewn((1.32, 0.3, 0.8), (0, 0.27, 0.49), seed=12.0, triangles=110))
    parts.append(hewn((2.36, 1.02, 0.1), (0, 0.0, 0.05), seed=3.0, triangles=200))
    parts.append(hewn((2.6, 1.1, 0.16), (0, 0, 0.97), seed=9.0, triangles=420, shape=table_edge((1.3, 0.55, 0.08))))
    # The cloth slid to the left and was never put back.
    solid = [f.box(None, (2.6, 1.1, 0.16), (0, 0, 0.97), b=0.02), f.box(None, (2.2, 0.86, 0.9), (0, 0.01, 0.45), b=0.02), f.box(None, (9, 9, 0.02), (0, 0, -0.012), b=0)]
    for o in solid:
        f.dense(o, 0.4)
    cloth = dropped((3.0, 1.56), (76, 40), (-0.42, -0.07, 1.06), solid, "linen.altar", frames=60, rot=-3.5, bend=0.8, seed=5, torn=0.2, triangles=1200,
                    pins=[lambda x, y: -0.65 < x < 1.4 and -0.3 < y < 0.5 and math.sin(x * 9 + y * 5) > -0.3])
    for o in solid:
        bpy.data.objects.remove(o)
    uv_box(cloth, shift=False)
    wine = ((0.22, -0.1, 0.3), (0.34, -0.42, 0.24), (-0.55, -0.3, 0.16))
    stain(cloth, lambda c: max(
        *(min(1.0, 1.6 * max(0, 1 - math.hypot(c.x - x, c.y - y) / r + 0.45 * noise_at(c.x * 9, c.y * 9, 1))) if c.z > 1.03 else 0 for x, y, r in wine),
        max(0, 1.2 - abs(c.x - 0.3) / 0.3) * (0.25 + 1.5 * noise_at(c.x * 15, 2, c.z * 1.4)) if c.y < -0.5 else 0))
    parts.append(cloth)
    # Step at the back, with what stood on it.
    parts.append(hewn((2.2, 0.2, 0.15), (0.06, 0.43, 1.125), seed=21.0, triangles=130, worn=0.45, soft=0.008))
    B = M("brass")
    cross = [f.box(B, (0.034, 0.018, 0.5), (0, 0, 0.36), b=0.005, segments=1), f.box(B, (0.28, 0.018, 0.034), (0, 0, 0.45), b=0.005, segments=1),
             f.lathe(B, [(0, 0), (0.085, 0), (0.08, 0.02), (0.045, 0.035), (0.022, 0.06), (0.03, 0.085), (0.016, 0.115), (0, 0.12)], 10)]
    for o in cross:
        # Knocked over, face down on the cloth.
        parts.append(uv_box(f.place(f.place(o, rot=(98, 0, 0)), (0.62, 0.27, 1.146), (0, 0, 24))))
    stick = [(0, 0), (0.07, 0), (0.066, 0.016), (0.03, 0.03), (0.014, 0.05), (0.02, 0.075), (0.012, 0.1), (0.012, 0.19), (0.021, 0.205), (0.012, 0.22), (0.04, 0.238), (0.041, 0.246), (0.012, 0.248), (0, 0.248)]
    for x, h, lit in ((-0.86, 0.17, 1), (-0.52, 0.1, 1), (0.94, 0.2, 1)):
        turn = random.uniform(-3, 3)
        parts.append(uv_box(f.place(f.lathe(B, stick, 12), (x, 0.42, 1.198), (turn, 0, 0))))
        parts += candle(x, 0.42, 1.198 + 0.243, 0.019, h, bool(lit), drips=6, slump=0.9, triangles=130)
    # Candles set straight on the cloth, in their own wax.
    ground = 1.062
    stubs = [(-1.02, 0.02, 0.028, 0.14, 1), (-0.93, -0.08, 0.024, 0.075, 1), (-1.1, -0.1, 0.022, 0.05, 1), (-0.84, 0.05, 0.02, 0.03, 0)]
    for k, (x, y, r, h, lit) in enumerate(stubs):
        parts += candle(x, y, ground, r, h, bool(lit), "wax" if k % 2 else "wax.tallow", drips=5, slump=0.9, triangles=110)
    parts.append(f.place(puddle([(0, 0, 0.1), (0.1, -0.08, 0.06), (-0.09, -0.1, 0.06), (0.17, 0.05, 0.045)], [(x + 1.0, y, r) for x, y, r, _, _ in stubs], 0.009, 240, seed=6.0), (-1.0, 0, ground)))
    book = spread(0.17, 0.25, 0.03, "paper", "leather.red", loose=3)
    for o in book:
        stain(o, lambda c: 1.3 * max(0, 1 - math.hypot(c.x - 0.1, c.y + 0.06) / 0.14 + 0.5 * noise_at(c.x * 20, c.y * 20, 3)))
    parts += [f.place(o, (-0.22, -0.02, ground), (0, 0, 8)) for o in book]
    for o in parts:
        if o.data.materials[0].name.startswith("limestone"):
            stain(o, climbing(0.3))
    return done(gather(parts), "altar", ao=0.35, least=0.05)


# ----------------------------------------------------------- the other altar
def ribbon(material, points, width, thick=0.005, side=(0, 1, 0)):
    """Leather strap along points; `side` is the direction of its width."""
    P = f.rounded([Vector(q) for q in points], 0.04, steps=3)
    s = Vector(side).normalized()
    rings = []
    for i, q in enumerate(P):
        d = (P[min(len(P) - 1, i + 1)] - P[max(0, i - 1)]).normalized()
        w = (s - d * s.dot(d)).normalized()
        n = d.cross(w)
        rings.append([q + w * a * width / 2 + n * b * thick / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return uv_box(loft(material, rings, cap=(True, True), smooth=40))


def buckle(at, rot=(0, 0, 0), size=0.032):
    I = M("iron")
    pts = [(-size, -size * 0.75, 0), (size, -size * 0.75, 0), (size, size * 0.75, 0), (-size, size * 0.75, 0)]
    parts = [f.tube(I, pts, 0.0038, 5, closed=True), f.tube(I, [(-size, 0, 0.001), (size * 1.1, 0, 0.007)], 0.003, 4)]
    return [uv_box(f.place(o, at, rot)) for o in parts]


def altar_ritual():
    """A tomb slab on two blocks, reworked by those who stayed: channels to
    lead the blood away, rings and straps for whoever was laid on it."""
    random.seed("altar-ritual")
    parts, half, top = [], (1.16, 0.5, 0.11), 0.86

    def carved(p, d):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        wobble = 0.006 * clay.noise3(p * 9, 2)
        frame = clay.slabbox(np.stack([x, y, 0 * z], axis=-1), (0, 0, 0), (0.97, 0.37, 1), 0.12)
        line = np.abs(frame + wobble) - 0.017
        for c in (-0.52, 0.02, 0.5):
            line = np.minimum(line, np.maximum(np.abs(x - c - 0.1 * np.abs(y) + wobble) - 0.012, np.abs(y) - 0.37))
        d = clay.smax(d, -np.maximum(line, half[2] - 0.026 - z), 0.007)
        drain = np.maximum(np.abs(x - 0.02) - 0.021 + 0.02 * np.clip((z - half[2]) * 10 + 0.4, 0, 1), y + 0.35)
        d = clay.smax(d, -np.maximum(drain, half[2] - 0.036 - 0.03 * np.clip(-(y + 0.4) * 9, 0, 1) - z), 0.008)
        # Hollow worn by the bodies.
        d = d + 0.012 * np.exp(-(x / 0.75) ** 2 - (y / 0.22) ** 2) * (z > 0)
        return d
    slab = hewn((2.32, 1.0, 0.22), (0, 0, 0), seed=5.0, triangles=2300, voxel=0.0095, worn=1.25, shape=carved)
    parts.append(f.place(slab, (0, 0, top - half[2])))
    for s in (-1, 1):
        parts.append(hewn((0.46, 0.82, 0.62), (s * 0.72, 0.02, 0.32), (0, 0, s * 1.5), seed=30.0 + s, triangles=210, worn=1.4))
    parts.append(hewn((2.7, 1.32, 0.09), (0, 0, 0.02), seed=33.0, triangles=230, worn=1.3))
    # Blood: a dry skin in the channels, runs under the spout.
    W = M("wax.blood")
    g = clay.Grid((-0.4, -0.62, 0.02), (0.44, -0.3, 0.87), 0.0075)
    p = g.p
    runs = np.full(p.shape[:-1], 9.0, dtype=np.float32)
    for k in range(11):
        x0 = 0.02 + random.gauss(0, 0.045) if k > 1 else 0.02
        low = random.uniform(0.665, 0.79) if k > 1 else 0.628
        last = (x0 * 0.4 + 0.012, -0.47, top - 0.055)
        for i in range(4):
            q = (i + 1) / 4
            pt = (x0 + 0.02 * noise_at(k, q * 3, 1), -0.497 - 0.004 * math.sin(q * 3), top - 0.06 - (top - 0.06 - low) * q)
            runs = clay.smin(runs, clay.limb(p, last, pt, 0.011 - 0.0015 * i, 0.009 - 0.001 * i), 0.012)
            last = pt
        runs = clay.smin(runs, clay.ball(p, last, 0.01), 0.008)
    parts.append(uv_box(clay.reduce(g.mesh(runs, W), 420, angle=75)))
    loop = []
    for cx, cy, a0 in ((0.85, 0.25, 0), (-0.85, 0.25, 90), (-0.85, -0.25, 180), (0.85, -0.25, 270)):
        loop += [(cx + 0.12 * math.cos(math.radians(a0 + 30 * k)), cy + 0.12 * math.sin(math.radians(a0 + 30 * k)), top - 0.021) for k in range(4)]
    film = [f.tube(W, loop, 0.0145, 4, closed=True)]
    for c in (-0.52, 0.02, 0.5):
        film.append(f.tube(W, [(c + 0.1 * abs(y), y, top - 0.022) for y in (-0.36, -0.18, 0.0, 0.18, 0.36)], 0.0105, 4))
    film.append(f.tube(W, [(0.02, -0.35, top - 0.025), (0.02, -0.44, top - 0.032), (0.02, -0.5, top - 0.052)], 0.017, 5))
    parts += [uv_box(o) for o in film]
    pool = puddle([(0, 0, 0.16), (0.14, -0.03, 0.09), (-0.13, 0.03, 0.08), (0.03, -0.15, 0.09), (-0.05, -0.22, 0.04)], (), 0.006, 260, "wax.blood", 3.0, voxel=0.0058)
    parts.append(f.place(pool, (0.03, -0.5, 0.066)))
    for o in parts[-len(film) - 2:]:
        stain(o, lambda c: 1.0)
    # Bucket under the spout, long since full.
    R, I = M("rust"), M("iron")
    pail = [(0.0, 0.004), (0.1, 0.004), (0.104, 0.0), (0.108, 0.01), (0.133, 0.23), (0.139, 0.235), (0.139, 0.243), (0.13, 0.243), (0.127, 0.2), (0.12, 0.16)]
    parts.append(uv_box(f.place(f.lathe(R, pail, 18), (0.03, -0.585, 0.066))))
    parts.append(stain(uv_box(f.place(f.lathe(W, [(0.1235, 0.19), (0.06, 0.191), (0, 0.1905)], 18), (0.03, -0.585, 0.066))), lambda c: 1.0))
    if parts[-1].data.polygons[0].normal.z < 0:
        parts[-1].data.flip_normals()
    handle = [(0.03 + 0.137 * math.cos(a), -0.585 - 0.14 * math.sin(a), 0.066 + 0.225 + 0.02 * math.sin(a)) for a in (math.pi * k / 8 for k in range(9))]
    parts.append(uv_box(f.tube(I, handle, 0.0035, 5)))
    # Rings let into the slab, straps with their buckles.
    L = M("leather")
    for x, y, reach, tip in ((-0.36, -1, 0.3, (0.05, -0.05)), (-0.32, 1, 0.26, (0.1, 0.06)), (0.78, -1, 0.2, (0.0, 0.1)), (0.74, 1, 0.3, (-0.08, -0.02))):
        edge = y * 0.455
        parts.append(uv_box(f.tube(I, [(x - 0.03, edge, top - 0.01), (x - 0.03, edge, top + 0.018), (x + 0.03, edge, top + 0.018), (x + 0.03, edge, top - 0.01)], 0.006, 5)))
        parts.append(uv_box(f.tube(I, [(x + 0.036 * math.cos(a), edge + y * 0.012 + 0.012 * math.sin(a), top + 0.022 + 0.03 * math.sin(a) - 0.0) for a in (TAU * k / 10 for k in range(10))], 0.0048, 5, closed=True)))
        inner = edge - y * reach
        strap_ = [(x, edge - y * 0.0, top + 0.03), (x + 0.01, edge - y * 0.06, top + 0.012), (x + tip[0] * 0.5, edge - y * reach * 0.6, top + 0.006), (x + tip[0], inner, top + 0.007)]
        parts.append(ribbon(L, strap_, 0.042, 0.005, (1, 0, 0)))
        hang = [(x + 0.004, edge + y * 0.0, top + 0.028), (x, edge + y * 0.05, top + 0.016), (x - 0.005, edge + y * 0.066, top - 0.05), (x - 0.02, edge + y * 0.07, top - 0.2 - 0.1 * random.random())]
        parts.append(ribbon(L, hang, 0.04, 0.005, (1, 0, 0)))
        parts += buckle((x + tip[0], inner, top + 0.013), (0, random.uniform(-8, 8), random.uniform(60, 110)))
    chest = [(-0.08, 0.53, top - 0.24), (-0.075, 0.515, top - 0.02), (-0.07, 0.48, top + 0.007), (-0.05, 0.2, top + 0.006), (0.0, -0.05, top + 0.008), (0.03, -0.18, top + 0.022), (0.07, -0.24, top + 0.007)]
    parts.append(ribbon(L, chest, 0.06, 0.006, (1, 0, 0)))
    parts += buckle((0.075, -0.25, top + 0.014), (0, 0, 70), 0.04)
    # Candles at the corners, one cluster fallen into its wax.
    for k, (x, y, r, h, lit) in enumerate(((-1.05, 0.4, 0.027, 0.16, 1), (-1.0, 0.31, 0.022, 0.07, 1), (1.06, 0.39, 0.026, 0.11, 1), (1.07, -0.4, 0.028, 0.06, 1), (-1.07, -0.41, 0.024, 0.12, 1))):
        parts += candle(x, y, top - 0.004, r, h, bool(lit), "wax" if k % 2 else "wax.tallow", drips=6, slump=0.9, triangles=120)
    for x, y in ((-1.04, 0.37), (1.05, 0.38), (1.06, -0.4), (-1.06, -0.4)):
        parts.append(f.place(puddle([(0, 0, 0.055), (0.03, 0.03 if y < 0 else -0.04, 0.035)], (), 0.008, 90, seed=x), (x, y, top - 0.004)))
    for o in parts:
        if o.data.materials[0].name.startswith("limestone"):
            stain(o, climbing(0.35))
        elif o.data.materials[0].name == "leather":
            stain(o, lambda c: 0.9 * max(0, 0.4 + 1.6 * noise_at(c.x * 6, c.y * 6, c.z * 6)))
    return done(gather(parts), "altar-ritual", ao=0.35, least=0.04)


# ------------------------------------------------------------------- font
def font():
    """Baptismal font, split by the frost or by a blow, and what fills it."""
    random.seed("font")
    S, W = M("limestone"), M("wax.blood")
    g = clay.Grid((-0.52, -0.52, -0.02), (0.52, 0.52, 1.06), 0.0105)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    # Eight-sided "radius", so that one profile makes the whole bowl.
    rho = np.maximum(np.maximum(np.abs(x), np.abs(y)), (np.abs(x) + np.abs(y)) / math.sqrt(2))
    profile = [(-0.1, 0), (0.43, 0), (0.43, 0.085), (0.365, 0.1), (0.365, 0.165), (0.3, 0.2), (0.2, 0.25), (0.155, 0.31), (0.15, 0.46), (0.19, 0.5), (0.195, 0.53), (0.3, 0.58),
               (0.4, 0.67), (0.435, 0.72), (0.435, 0.945), (0.465, 0.965), (0.465, 1.02), (0.375, 1.02), (0.365, 0.97), (0.34, 0.86), (0.2, 0.8), (-0.1, 0.785)]
    d = flat(rho, z, profile[::-1])
    turn = np.round(np.arctan2(y, x) / (math.pi / 4)) * (math.pi / 4)
    u = -x * np.sin(turn) + y * np.cos(turn)
    v = z - 0.835
    sunk = np.where(np.round(turn / (math.pi / 4)) % 2 == 0, foil(u, v, 0.092, 4, math.pi / 4), trefoil(u, v, 0.075, 0.01, 0.075, -0.085))
    d = clay.smax(d, -np.maximum(sunk, 0.413 - rho), 0.005)
    d = clay.smin(d, clay.blob(np.stack([rho - 0.416, u, v], axis=-1), (0, 0, 0), (0.014, 0.027, 0.027)), 0.008)
    # Shafts against the stem.
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        c, s = 0.165 * math.cos(a), 0.165 * math.sin(a)
        d = clay.smin(d, clay.limb(p, (c, s, 0.25), (c, s, 0.52), 0.024), 0.008)
    d = d + eaten(p, 5.0, 0.7)
    # The crack runs down from the rim, forks, and dies in the stem.
    side = x * math.cos(0.5) + y * math.sin(0.5)
    line = -x * math.sin(0.5) + y * math.cos(0.5) + 0.035 * clay.fbm(p * 7, 3, 2) + 0.05
    crack = np.abs(line) - 0.0125 * np.clip((z - 0.42) / 0.5, 0, 1.2)
    crack = np.maximum(crack, np.maximum(0.44 - z, -0.05 - side))
    fork = np.maximum(np.abs(line - 0.25 * (0.8 - z)) - 0.007, np.maximum(np.abs(z - 0.68) - 0.12, 0.2 - side))
    d = clay.smax(d, -np.minimum(crack, fork), 0.004)
    # Corner of the bowl knocked off.
    lost = (x * 0.52 - y * 0.78 + z * 0.62) - 0.945 + 0.05 * clay.fbm(p * 8, 3, 7)
    d = clay.smax(d, lost, 0.004)
    parts = [uv_box(clay.reduce(g.mesh(d, S), 3000, angle=50))]
    stain(parts[0], lambda c: max(climbing(0.3)(c), 0.75 * max(0, 1 - abs(-c.x * math.sin(0.5) + c.y * math.cos(0.5) + 0.05) / 0.1) * (c.x > 0) * (c.z < 0.95)))
    pool = f.lathe(W, [(0.375, 0.9), (0.2, 0.901), (0, 0.9)], 20)
    if pool.data.polygons[0].normal.z < 0:
        pool.data.flip_normals()
    parts.append(stain(uv_box(pool), lambda c: 1.0))
    # It leaked through the crack.
    g = clay.Grid((0.02, -0.12, 0.0), (0.5, 0.36, 0.84), 0.0085)
    q = g.p
    a, runs = 0.5, None
    path = [(0.436, 0.83), (0.44, 0.72), (0.4, 0.66), (0.3, 0.575), (0.2, 0.52), (0.185, 0.4), (0.2, 0.26), (0.31, 0.21), (0.37, 0.165), (0.37, 0.11), (0.43, 0.09), (0.435, 0.01)]
    for shift, stop, r in ((0.0, 12, 0.0105), (0.022, 6, 0.008), (-0.02, 8, 0.0085)):
        pts = []
        for rr, h in path[:stop]:
            off = shift - 0.05 + 0.012 * noise_at(h * 6, shift * 90, 1)
            # On an octagon the face at 0.5 rad is not at the nominal radius.
            face = round(a / (math.pi / 4)) * math.pi / 4
            reach = rr / max(math.cos(a - face), 0.924)
            pts.append((reach * math.cos(a) - off * math.sin(a) * 1.0, reach * math.sin(a) + off * math.cos(a), h))
        for b, c in zip(pts, pts[1:]):
            limb = clay.limb(q, b, c, r)
            runs = limb if runs is None else clay.smin(runs, limb, 0.01)
    parts.append(stain(uv_box(clay.reduce(g.mesh(runs, W), 330, angle=75)), lambda c: 1.0))
    parts.append(stain(f.place(puddle([(0, 0, 0.09), (0.09, 0.05, 0.07), (0.05, -0.07, 0.05), (0.15, 0.1, 0.04)], (), 0.005, 150, "wax.blood", 8.0), (0.43, 0.2, 0.0)), lambda c: 1.0))
    chunk = hewn((0.24, 0.15, 0.13), (0.42, -0.42, 0.06), (18, 8, 40), seed=8.0, triangles=130, worn=1.6)
    parts += [chunk, hewn((0.1, 0.08, 0.06), (0.2, -0.53, 0.028), (5, 0, 12), seed=2.0, triangles=60, worn=1.2)]
    return done(gather(parts), "font", ao=0.35, least=0.05)


# --------------------------------------------------------------- lectern
def lectern():
    """Eagle lectern in tarnished bronze. The bird faces the nave (-Y); the
    reader stands behind it and lays the book on its wings."""
    random.seed("lectern")
    B = M("brass.bronze")
    c, s = math.cos(math.radians(43)), math.sin(math.radians(43))
    T, N, C = np.array((0, -s, c)), np.array((0, c, s)), np.array((0, 0.02, 1.27))
    g = clay.Grid((-0.37, -0.34, 0.93), (0.37, 0.29, 1.56), 0.0068)
    p = g.p
    q = p - C.astype(np.float32)
    x, t, n = np.abs(q[..., 0]), q @ T.astype(np.float32), q @ N.astype(np.float32)
    # Wings: a feathered plate that bends away toward its tips.
    wing = [(-0.02, 0.12), (0.05, 0.19), (0.13, 0.235), (0.22, 0.245), (0.29, 0.215), (0.33, 0.14), (0.335, 0.04), (0.315, -0.055), (0.28, -0.12), (0.225, -0.17), (0.16, -0.19), (0.1, -0.175), (0.05, -0.15), (-0.02, -0.12)]
    ang = np.arctan2(t - 0.2, x - 0.035)
    far = np.hypot(t - 0.2, x - 0.035)
    long_ = np.abs(np.sin(ang * 13 + 0.4))
    plate = flat(x, t + 0.012 * np.cos(ang * 26 + 0.8) * np.clip(far * 6 - 1.2, 0, 1), wing[::-1])
    bend = n + 0.9 * np.clip(x - 0.1, 0, 1) ** 2 + 0.02
    quills = 0.0045 * long_ ** 0.5 * np.clip(far * 9 - 1.5, 0, 1)
    near, _ = clay.cells(np.stack([x * 26, t * 20, 0 * x], axis=-1), 3)
    scales = 0.006 * (1 - near) * np.clip(1.9 - far * 9, 0, 1)
    d = np.maximum(plate, np.abs(bend) - 0.0095 - quills - scales) * 0.8
    # Shoulders thicken toward the leading edge.
    d = clay.smin(d, clay.limb(np.stack([x, t, bend], axis=-1), (0.03, 0.15, -0.008), (0.24, 0.225, -0.002), 0.024, 0.012), 0.02)
    b = np.stack([q[..., 0], t, n], axis=-1)
    breast = clay.blob(b, (0, 0.03, -0.075), (0.078, 0.165, 0.075))
    feather, _ = clay.cells(np.stack([q[..., 0] * 30, t * 24, n * 14], axis=-1), 8)
    d = clay.smin(d, breast - 0.0065 * (1 - feather), 0.018)
    d = clay.smin(d, clay.blob(b, (0, -0.2, -0.07), (0.062, 0.1, 0.016)) - 0.004 * np.abs(np.cos(q[..., 0] * 160)), 0.02)
    # Neck, flat skull, heavy brow, hooked beak.
    d = clay.smin(d, clay.limb(p, (0, -0.14, 1.36), (0, -0.2, 1.465), 0.052, 0.037) - 0.004 * (1 - feather), 0.03)
    e = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    d = clay.smin(d, clay.blob(p, (0, -0.215, 1.485), (0.037, 0.054, 0.035)), 0.012)
    d = clay.smin(d, clay.limb(e, (0.014, -0.257, 1.499), (0.031, -0.215, 1.505), 0.0085), 0.006)
    d = clay.smax(d, -clay.ball(e, (0.034, -0.243, 1.487), 0.0095), 0.004)
    d = clay.smin(d, clay.ball(e, (0.029, -0.241, 1.487), 0.0078), 0.001)
    d = clay.smin(d, clay.limb(p, (0, -0.255, 1.484), (0, -0.3, 1.474), 0.019, 0.0125), 0.01)
    d = clay.smin(d, clay.limb(p, (0, -0.3, 1.474), (0, -0.313, 1.445), 0.0125, 0.004), 0.006)
    # Legs and talons on the globe.
    for k in (-1, 1):
        d = clay.smin(d, clay.limb(p, (k * 0.045, -0.06, 1.2), (k * 0.045, -0.045, 1.1), 0.036, 0.02), 0.02)
        for a in (-0.55, 0.0, 0.55):
            tip = (k * 0.045 + 0.05 * math.sin(a), -0.045 - 0.055 * math.cos(a), 1.075)
            d = clay.smin(d, clay.limb(p, (k * 0.045, -0.045, 1.1), tip, 0.014, 0.0095), 0.008)
            d = clay.smin(d, clay.limb(p, tip, (tip[0] * 1.02, tip[1] - 0.014, 1.052), 0.0095, 0.004), 0.005)
    d = clay.smin(d, clay.ball(p, (0, 0.0, 1.02), 0.08), 0.004)
    # Rail that keeps the book from sliding.
    d = clay.smin(d, clay.slabbox(b, (0, -0.165, 0.013), (0.2, 0.0085, 0.022), 0.006), 0.006)
    bird = clay.reduce(g.mesh(d + 0.0007 * clay.fbm(p * 60, 2, 2), B), 3000, angle=60, spare=lambda co: (co[:, 2] > 1.42) & (co[:, 1] < -0.15))
    parts = [uv_box(bird)]
    column = [(0, 0.1), (0.2, 0.1), (0.205, 0.115), (0.205, 0.14), (0.18, 0.155), (0.12, 0.175), (0.085, 0.21), (0.06, 0.26), (0.045, 0.31), (0.042, 0.42), (0.06, 0.445), (0.074, 0.475), (0.06, 0.505),
              (0.042, 0.53), (0.038, 0.72), (0.055, 0.745), (0.066, 0.77), (0.055, 0.795), (0.04, 0.82), (0.042, 0.88), (0.075, 0.925), (0.084, 0.945), (0.06, 0.965), (0, 0.97)]
    parts.append(uv_box(f.lathe(B, column, 18, smooth=75)))
    for k in range(4):
        # Lion feet.
        a = math.pi / 4 + k * math.pi / 2
        r = clay.Grid((-0.055, -0.075, -0.005), (0.055, 0.075, 0.125), 0.0062)
        h = clay.limb(r.p, (0, 0.035, 0.12), (0, 0.0, 0.055), 0.03, 0.028)
        for u in (-0.024, 0.0, 0.024):
            h = clay.smin(h, clay.limb(r.p, (u * 0.6, 0.0, 0.045), (u, -0.045, 0.018), 0.022, 0.0155), 0.006)
        paw = uv_box(clay.reduce(r.mesh(np.maximum(h, 0.001 - r.p[..., 2]), B), 130, angle=60))
        parts.append(f.place(paw, (0.165 * math.cos(a), 0.165 * math.sin(a), 0), (0, 0, math.degrees(a) + 90)))
    book = spread(0.15, 0.24, 0.026, "paper", "leather", loose=2)
    frame = Matrix([[-1, 0, 0], [0, T[1], N[1]], [0, T[2], N[2]]]).to_4x4()
    for o in book:
        stain(o, lambda c: 1.2 * max(0, 1 - math.hypot(c.x + 0.08, c.y - 0.03) / 0.1 + 0.5 * noise_at(c.x * 20, c.y * 20, 3)))
        o.data.transform(frame)
        parts.append(f.place(o, C + N * 0.0235 - T * 0.027))
    return done(gather(parts), "lectern", ao=0.25, wear=0.9, least=0.06)


PROPS = {
    "font": font,
    "lectern": lectern,
    "altar": altar,
    "altar-ritual": altar_ritual,
}
