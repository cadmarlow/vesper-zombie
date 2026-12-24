# Headstones. Each one is sculpted as a distance field: an outline, a relief
# on the front, then two centuries of frost and rain. The letters come last
# and vanish where the face of the stone has flaked away.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from craft import M, TAU, Skin, close, done, drop_faces, engrave, grimed, lichen, moss, rand, rectangle, scattered, skirt, tuft
from stone import gather, stain, uv_box


# ------------------------------------------------------------------- outlines
def axes(g):
    return g.p[:, 0, :, 0], g.p[:, 0, :, 2]


def box2(X, Z, cx, cz, hx, hz, r=0.0):
    qx, qz = np.abs(X - cx) - hx + r, np.abs(Z - cz) - hz + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def disc(X, Z, cx, cz, r):
    return np.hypot(X - cx, Z - cz) - r


def lancet(X, Z, a, h, z):
    """Pointed arch of half span a rising h above z, straight below."""
    c = (h * h - a * a) / (2 * a)
    return np.where(Z > z, np.maximum(np.hypot(X + c, Z - z), np.hypot(X - c, Z - z)) - a - c, np.abs(X) - a)


def step(x, w=0.006):
    t = np.clip(x / w + 0.5, 0, 1)
    return t * t * (3 - 2 * t)


def roll(s, at, w, h):
    """Half-round moulding that follows an outline at a given distance."""
    return h * np.sqrt(np.maximum(0, 1 - ((s - at) / w) ** 2))


def dome(s, r, h):
    """Swollen relief inside an outline: rises over r to the height h."""
    t = np.clip(-s / r, 0, 1)
    return h * np.sqrt(1 - (1 - t) ** 2) * (s < 0)


def slab(g, shape, t, relief=0.0, r=0.01, back=0.0):
    """Stone of half thickness t cut along an outline (distance, negative
    inside); relief, in metres, stands out of the front face."""
    y = g.p[0, :, 0, 1][None, :, None]
    lift = lambda v: np.broadcast_to(v, shape.shape)[:, None, :]
    a = shape[:, None, :] + r
    b = np.maximum(-y - t - lift(relief), y - t - lift(back)) + r
    return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - r


class Weather:
    """What the years took from the front of a stone, as a height map, and how
    much of the letters they left."""

    def __init__(self, g, seed, spall=0.3, depth=0.009, salt=1.0, rough=1.0):
        X, Z = axes(g)
        self.g = g
        q = np.stack([X, Z, 0 * X + seed], axis=-1)
        f0 = clay.fbm(q * (3.6, 2.7, 1), 3, seed)
        flake = step(f0 - spall, 0.03)
        low = np.exp(-((Z - 0.17) / 0.13) ** 2) * salt
        pits = np.maximum(0, clay.fbm(q * (19, 19, 1), 3, seed + 2) + 0.12)
        rain = clay.noise3(np.stack([X * 26, Z * 1.8, 0 * X], axis=-1), seed + 5)
        self.relief = rough * (0.0045 * clay.fbm(q * (7, 7, 1), 3, seed + 1) + 0.0016 * rain) - low * 0.012 * pits
        self.relief -= flake * (depth + 0.006 * clay.fbm(q * (14, 14, 1), 2, seed + 3))
        self.worn = np.clip(flake * 1.2 + low * 0.55 + 0.9 * np.maximum(0, f0 - spall + 0.18) + 0.25 * np.maximum(0, rain), 0, 1)
        self.flake = flake

    def eaten(self, x, z):
        i, k = (x - self.g.lo[0]) / self.g.voxel, (z - self.g.lo[2]) / self.g.voxel
        n, m = self.worn.shape
        return float(self.worn[int(min(n - 1, max(0, round(i)))), int(min(m - 1, max(0, round(k))))])


def bites(d, g, shape, t, count, seed, size=(0.018, 0.05), low=0.1):
    """Blows and frost take the arrises first."""
    X, Z = axes(g)
    rng = random.Random(seed)
    spots = np.argwhere((np.abs(shape) < g.voxel) & (Z > low))
    for _ in range(count):
        i, k = spots[rng.randrange(len(spots))]
        r = rng.uniform(*size) * (0.6 + rng.random() ** 2)
        c = (X[i, k], rng.choice((-1, 1)) * t * rng.uniform(0.75, 1.1), Z[i, k])
        near = np.linalg.norm(g.p - np.array(c, dtype=np.float32), axis=-1)
        m = near < r * 2.2
        q = g.p[m]
        hole = clay.blob(q, c, (r * rng.uniform(0.7, 1.4), r * rng.uniform(0.7, 1.2), r * rng.uniform(0.7, 1.6)), (rng.uniform(-50, 50), rng.uniform(-50, 50), 0))
        hole += r * 0.35 * clay.fbm(q * (0.9 / r), 2, seed + r * 90)
        d[m] = np.maximum(d[m], -hole)
    return d


# --------------------------------------------------------------------- reliefs
def wreath(X, Z, cx, cz, r, h=0.014, w=0.024, leaves=17):
    rho, a = np.hypot(X - cx, Z - cz), np.arctan2(X - cx, Z - cz)
    side = np.sign(rho - r)
    leaf = 0.55 + 0.45 * np.abs(np.sin(leaves * a / 2 * np.sign(a) + side * 0.7 + (rho - r) * 60))
    return roll(rho, r, w, h) * leaf


def cross_relief(X, Z, cx, cz, s, h=0.012, w=0.16):
    """Cross with flared ends."""
    x, z = (X - cx) / s, (Z - cz) / s
    flare = lambda t: w * (0.6 + 0.9 * np.clip(np.abs(t), 0, 1) ** 2)
    d = np.minimum(np.maximum(np.abs(x) - flare(z), np.abs(z) - 1), np.maximum(np.abs(z - 0.18) - flare(x), np.abs(x) - 0.72)) * s
    return dome(d, 0.012, h)


def skull(X, Z, cx, cz, s, h=0.03):
    """Death's head over two crossed bones, as village masons cut them."""
    x, z = (X - cx) / s, (Z - cz) / s
    out = np.zeros_like(X)
    for a in (0.62, -0.62):
        u, v = x * math.cos(a) + (z + 0.5) * math.sin(a), -x * math.sin(a) + (z + 0.5) * math.cos(a)
        bone = np.minimum(np.maximum(np.abs(v) - 0.085, np.abs(u) - 1.05), np.minimum.reduce([np.hypot(np.abs(u) - 1.07, v - k) - 0.125 for k in (0.09, -0.09)]))
        out = np.maximum(out, dome(bone * s, 0.1 * s, h * 0.5))
    head = clay.smin(np.hypot(x, (z - 0.16) * 1.04) - 0.56, np.maximum(np.abs(x) - 0.29, np.abs(z + 0.42) - 0.24), 0.16)
    out = np.where(head < 0, np.maximum(out, 0.2 * h) + dome(head * s, 0.42 * s, h), out)
    for side in (-1, 1):
        eye = np.hypot((x - side * 0.235) * 1.0, (z - 0.03) * 1.12) - 0.165
        out -= 0.72 * h * step(-eye, 0.12)
    nose = np.maximum(np.abs(x) - 0.09 * np.clip((0.0 - z) / 0.2, 0, 1), np.abs(z + 0.2) - 0.12)
    out -= 0.6 * h * step(-nose, 0.05)
    teeth = (np.abs(x) < 0.25) & (np.abs(z + 0.5) < 0.1)
    out -= teeth * h * 0.3 * (np.abs(np.sin(x * 26)) < 0.4)
    out -= h * 0.4 * (np.abs(x) < 0.25) * np.exp(-((z + 0.48) / 0.022) ** 2)
    return out


def urn(X, Z, cx, cz, s, h=0.024):
    """Draped funeral urn."""
    x, z = np.abs(X - cx) / s, (Z - cz) / s
    half = np.interp(z, [-1, -0.92, -0.86, -0.7, -0.55, -0.2, 0.15, 0.35, 0.42, 0.5, 0.56, 0.7, 0.86, 1.0], [0.34, 0.34, 0.2, 0.09, 0.16, 0.42, 0.5, 0.4, 0.2, 0.2, 0.42, 0.3, 0.08, 0.03])
    d = np.maximum(x - half, np.abs(z) - 1) * s
    out = dome(d, 0.3 * s, h)
    flute = (np.abs(z + 0.12) < 0.3) * np.abs(np.sin((X - cx) / s / np.maximum(half, 0.1) * 6)) * 0.18
    drape = roll(z + 0.55 * x, 0.22, 0.09, h * 0.35) * (d < 0)
    return out * (1 - flute) + drape


def heart(X, Z, cx, cz, s, h=0.022):
    """Flaming heart: two souls in one."""
    x, z = np.abs(X - cx) / s, (Z - cz) / s
    d = np.maximum(np.minimum(np.hypot(x - 0.43, z - 0.38) - 0.47, np.maximum(x + (0.38 - z) * 0.72 - 0.98 + 0.12 * (z < 0.3), z - 0.4)), 0.72 * x - z - 0.92) * s
    fire = np.maximum(x - 0.26 * np.clip((1.55 - z) / 0.9, 0, 1) - 0.05 * np.sin(z * 11), np.abs(z - 1.1) - 0.45) * s
    return np.maximum(dome(d, 0.4 * s, h), dome(fire, 0.12 * s, h * 0.5) * (0.7 + 0.3 * np.sin(x * 26)))


# ------------------------------------------------------------------- finishing
def damp(top, seed, foot=0.55, streak=0.55):
    """The foot drinks from the ground, the rain leaves streaks from the top."""
    def fn(c):
        low = 1.15 - c.z / foot + 0.7 * noise.noise(Vector((c.x * 5, c.z * 5, seed)))
        run = noise.noise(Vector((c.x * 15, c.y * 6, c.z * 0.9 + seed))) * 1.5 - 0.25 + 0.5 * (c.z / top - 0.6)
        return max(0.85 * min(1, low), streak * min(1, run))
    return fn


def standing(g, d, slot, triangles, art=None, detail=0, angle=52):
    """Mesh of the field, reduced. art(centres) -> distance, negative on the
    carved part, which is reduced apart with its own budget: on its own the
    decimation would melt a relief to save the edges of the slab. The two
    skins overlap by a centimetre."""
    ob = g.mesh(d, M(slot))
    drop_faces(ob, lambda c, n: (c[:, 2] < g.lo[2] + 0.035) & (n[:, 2] < -0.5))
    clay.crumbs(ob, 0.06)
    if not art:
        return uv_box(grimed(clay.reduce(ob, triangles, angle=angle), g, d, 0.012, 1.4))
    relief = f.copy(ob)
    drop_faces(relief, lambda c, n: art(c) > 0)
    drop_faces(ob, lambda c, n: art(c) < -0.01)
    parts = [grimed(clay.reduce(ob, triangles, angle=angle), g, d, 0.012, 1.4), grimed(clay.reduce(relief, detail, angle=70), g, d, 0.012, 2.0)]
    return uv_box(f.join(parts, "stone"))


def round_art(x, z, r):
    """Disc on the front face."""
    return lambda c: np.maximum(np.hypot(c[:, 0] - x, c[:, 2] - z) - r, c[:, 1] + 0.02)


def growth(g, d, shape, top, seed, triangles=300, crown=0.75, foot=0.2):
    """Moss at the foot, along the top edge and down the back."""
    def cover(p):
        i = np.clip(np.round((p[:, 0] - g.lo[0]) / g.voxel).astype(int), 0, shape.shape[0] - 1)
        k = np.clip(np.round((p[:, 2] - g.lo[2]) / g.voxel).astype(int), 0, shape.shape[1] - 1)
        edge = np.clip(1.15 + shape[i, k] / 0.02, 0, 1) * np.clip((p[:, 2] - top * 0.55) / (top * 0.25), 0, 1)
        behind = np.clip(p[:, 1] / 0.05, 0, 1) * 0.15
        return np.maximum(1.0 - p[:, 2] / foot, edge * crown) + behind
    return moss(g, d, cover, 0.011, triangles, seed=seed, floor=-0.03)


def crusts(skin, x, z, pale=13, gold=7, black=5):
    return [lichen(skin, scattered(pale, x, z, (0.008, 0.026), 4, 0.07)),
            lichen(skin, scattered(gold, x, z, (0.006, 0.02), 3, 0.05), "bone.crust"),
            lichen(skin, scattered(black, x, z, (0.008, 0.024), 3, 0.08), "limestone.black")]


def planted(half, t, seed, blades=12, height=0.045, at=(0, 0)):
    """Mud splashed and heaped round the foot, and what the scythe missed."""
    return [skirt(rectangle(2 * half, 2 * t, 0.15, at), 0.07, height, seed=seed, deep=0.09),
            tuft(blades, 0.06, 0.34, (at[0] - half * rand(0.6, 0.95), at[1] - t - 0.03)),
            tuft(blades * 2 // 3, 0.05, 0.26, (at[0] + half * rand(0.3, 0.95), at[1] - t - 0.03)),
            tuft(blades // 2, 0.05, 0.3, (at[0] + half * rand(-0.5, 0.95), at[1] + t + 0.03))]


def carved(ob, w, text, slot, extra=()):
    """Stone with its letters and crusts, still upright."""
    skin = Skin(ob)
    return gather([ob, engrave(skin, text, M(slot), w.eaten), *extra])


def grain(X, Z, f0=11, seed=8.0):
    return 0.006 * clay.fbm(np.stack([X * f0, Z * f0, 0 * X], -1), 3, seed)


def tomb_a():
    """Round-headed stone with shoulders, on a plinth; a cross in a wreath."""
    random.seed("tomb-a")
    t, top = 0.068, 1.3
    g = clay.Grid((-0.45, -0.2, -0.12), (0.45, 0.2, top + 0.05), 0.0066)
    X, Z = axes(g)
    head = np.minimum(disc(X, Z, 0, 1.03, 0.27), np.maximum(np.abs(X) - 0.27, np.abs(Z - 0.9) - 0.13))
    body = box2(X, Z, 0, 0.43, 0.345, 0.55, 0.01)
    hollow = np.minimum.reduce([disc(X, Z, s * 0.345, 1.045, 0.075) for s in (-1, 1)])
    shape = np.maximum(np.minimum(head, body), -hollow)
    w = Weather(g, 4.6, 0.3)
    art = step(0.2 - np.hypot(X, Z - 1.03), 0.05)
    relief = w.relief * (1 - 0.55 * art) - 0.012 * step(-shape - 0.055, 0.01) + roll(shape, -0.034, 0.016, 0.009)
    relief = relief + (wreath(X, Z, 0, 1.03, 0.135, 0.023, 0.03, 13) + cross_relief(X, Z, 0, 1.03, 0.1, 0.02, 0.2)) * (1 - w.flake)
    d = slab(g, shape, t, relief, back=grain(X, Z))
    bites(d, g, shape, t, 13, 5)
    foot = clay.slabbox(g.p, (0, 0, 0.02), (0.4, 0.125, 0.155), 0.012)
    foot = np.maximum(foot, (g.p[..., 2] - 0.155 + np.abs(g.p[..., 1]) * 0.35 - 0.02) * 0.94)
    foot = close(foot, g.p, 0.03, lambda q: 0.008 * clay.fbm(q * 13, 3, 4))
    d = np.minimum(d, foot)
    ob = standing(g, d, "limestone.grave", 1000, round_art(0, 1.03, 0.178), 520)
    text = [("ICI REPOSE", 0.036, 0, 0.805), ("JEANNE MARIE", 0.05, 0, 0.715), ("LE GOFF", 0.058, 0, 0.625), ("DÉCÉDÉE LE 9", 0.036, 0, 0.555),
            ("NOVEMBRE 1831", 0.036, 0, 0.493), ("DANS SA 27E ANNÉE", 0.034, 0, 0.431), ("PRIEZ POUR ELLE", 0.036, 0, 0.34)]
    ob = stain(carved(ob, w, text, "limestone.grave"), damp(top, 4.0))
    ob = gather([ob, growth(g, d, shape, top, 2.0), *crusts(Skin(ob), (-0.3, 0.3), (0.2, 1.2)), *planted(0.4, 0.125, 1.0)])
    return done(ob, "tomb-a", ao=0.35, samples=32)


def tomb_b():
    """Budded cross on a die and two steps, one arm lost."""
    random.seed("tomb-b")
    top = 1.5
    g = clay.Grid((-0.42, -0.31, -0.12), (0.42, 0.31, top + 0.04), 0.0075)
    X, Z = axes(g)
    p, x, y, z = g.p, g.p[..., 0], g.p[..., 1], g.p[..., 2]
    cz, arm, b = 1.2, 0.255, 0.046
    ends = [((0, top - 0.09), (0, 1)), ((-arm, cz), (-1, 0)), ((arm, cz), (1, 0))]
    shape = np.minimum(box2(X, Z, 0, 1.05, b, 0.4), box2(X, Z, 0, cz, arm, b))
    for (ex, ez), (ux, uz) in ends:
        for k, o in ((0.045, 0), (0.0, 0.048), (0.0, -0.048)):
            shape = clay.smin(shape, disc(X, Z, ex + ux * k - uz * o, ez + uz * k + ux * o, 0.043), 0.012)
    w = Weather(g, 9.3, 0.34, salt=0.6)
    cross = slab(g, shape, 0.034, dome(shape, 0.045, 0.02) + 0.7 * w.relief, 0.012, dome(shape, 0.045, 0.02))
    # Crown of thorns round the crossing: two withies twisted together.
    rho, a = np.hypot(x, z - cz), np.arctan2(z - cz, x)
    for s in (0, math.pi):
        ring = np.hypot(rho - 0.098 - 0.012 * np.cos(9 * a + s), y + 0.05 + 0.012 * np.sin(9 * a + s)) - 0.0115
        cross = clay.smin(cross, ring, 0.006)
    # The right arm broke off behind its bud.
    cross = np.maximum(cross, (x * 0.93 + z * 0.36 - 0.632) + 0.02 * clay.fbm(p * 24, 2, 5) * (np.abs(x - 0.21) < 0.1))
    die = clay.slabbox(p, (0, 0, 0.43), (0.215, 0.14, 0.2), 0.008)
    panel = box2(X, Z, 0, 0.43, 0.185, 0.155, 0.02)
    sunk = (w.relief - 0.009 * step(-panel, 0.008) + roll(panel, 0.0, 0.009, 0.006))[:, None, :]
    die = np.where(y < 0, np.maximum(die, -y - 0.14 - sunk), die) - np.where(y < -0.1, np.maximum(sunk, 0), 0)
    for half, z0, z1 in (((0.375, 0.27), -0.12, 0.115), ((0.295, 0.2), 0.1, 0.245), ((0.238, 0.163), 0.615, 0.665)):
        die = np.minimum(die, clay.slabbox(p, (0, 0, (z0 + z1) / 2), (*half, (z1 - z0) / 2), 0.01))
    roof = np.maximum(np.maximum((np.abs(x) - 0.225) * 0.45 + (z - 0.665) * 0.89, (np.abs(y) - 0.15) * 0.5 + (z - 0.665) * 0.87), 0.64 - z)
    die = clay.smin(die, roof, 0.01)
    die = close(die, p, 0.03, lambda q: 0.006 * clay.fbm(q * 12, 3, 4) + 0.004 * np.maximum(0, clay.noise3(q * 34, 7)))
    d = clay.smin(die, cross, 0.012)
    square = np.minimum(np.minimum(box2(X, Z, 0, 0.0, 0.375, 0.115), box2(X, Z, 0, 0.17, 0.295, 0.075)), box2(X, Z, 0, 0.45, 0.238, 0.21))
    bites(d, g, np.minimum(square, shape), 0.17, 12, 8, (0.016, 0.045), 0.05)
    bites(d, g, shape, 0.05, 6, 3, (0.01, 0.024), 0.7)
    ob = standing(g, d, "limestone.grave", 1000, lambda c: 0.72 - c[:, 2], 1050)
    text = [("FAMILLE", 0.043, 0, 0.51), ("MOREL", 0.062, 0, 0.415), ("1789-1846", 0.042, 0, 0.335)]
    ob = stain(carved(ob, w, text, "limestone.grave"), damp(top, 14.0, 0.7))
    ob = gather([ob, growth(g, d, np.minimum(shape, -0.02 + 0 * shape), top, 5.0, 300, 0.7, 0.3), *crusts(Skin(ob), (-0.3, 0.3), (0.05, 1.3), 12, 7, 4), *planted(0.375, 0.27, 3.0)])
    return done(ob, "tomb-b", ao=0.35, samples=32)


def tomb_c():
    """Death's head stone snapped in two; its upper half lies at its foot."""
    random.seed("tomb-c")
    t, top, slot = 0.066, 1.28, "limestone.old"
    g = clay.Grid((-0.46, -0.13, -0.14), (0.46, 0.13, top + 0.05), 0.007)
    X, Z = axes(g)
    whole = np.maximum(np.maximum(disc(X, Z, 0, 0.5, 0.78), np.abs(X) - 0.415), -0.2 - Z)
    w = Weather(g, 6.2, 0.27, rough=1.15)
    art = step(0.24 - np.hypot(X, Z - 1.0), 0.05)
    relief = w.relief * (1 - 0.5 * art) - 0.012 * step(-whole - 0.052, 0.01) + roll(whole, -0.03, 0.016, 0.009)
    relief = relief + skull(X, Z, 0, 1.01, 0.19, 0.05) * (1 - 0.35 * w.flake)
    line = Z - 0.6 - 0.3 * X - 0.07 * clay.fbm(np.stack([X * 6, 0 * X, 0 * X + 4.0], -1), 3, 2)
    y = g.p[..., 1]
    crack = line[:, None, :] + 0.28 * y + 0.018 * clay.fbm(g.p * 26, 2, 6)
    stone_ = slab(g, whole, t, relief, back=grain(X, Z))
    bites(stone_, g, whole, t, 10, 15)
    low, high = np.maximum(stone_, crack), np.maximum(stone_, 0.012 - crack)
    stump = standing(g, low, slot, 900)
    text = [("CI GÎT", 0.045, 0, 0.755), ("ANTOINE", 0.055, 0, 0.665), ("DELACOURT", 0.055, 0, 0.445), ("CURÉ DE CE LIEU", 0.034, 0, 0.375), ("MORT DU MAL", 0.034, 0, 0.312), ("1712-1768", 0.045, 0, 0.225)]
    stump = stain(carved(stump, w, text, slot), damp(0.8, 24.0, 0.6))
    skin = Skin(stump)
    parts = [stump, growth(g, low, np.maximum(whole, line), 0.75, 7.0, 220, 0.7), *crusts(skin, (-0.35, 0.35), (0.1, 0.55), 8, 5, 3)]
    fallen = standing(g, high, slot, 520, lambda c: np.maximum(np.maximum(np.abs(c[:, 0]) - 0.225, np.abs(c[:, 2] - 1.0) - 0.2), c[:, 1] + 0.02), 760)
    fallen = carved(fallen, w, text, slot)
    stain(fallen, lambda c: 0.75 * max(0, 0.5 + noise.noise(c * 5.5)))
    fallen = gather([fallen, *crusts(Skin(fallen), (-0.35, 0.35), (0.7, 1.2), 8, 5, 3)])
    # Face to the sky, its head against the stump, one corner in the mud.
    f.place(fallen, (0, 0, -0.93))
    f.place(fallen, rot=(-79, 4, 9))
    f.place(fallen, (0.03, -0.27, 0.075))
    for q in parts:
        if q:
            f.place(q, (0, 0.24, 0), (3, 0, 0))
    rim = [(0.03 + 0.47 * math.cos(TAU * k / 18) * (1 + 0.1 * math.sin(k * 2.3)), -0.27 + 0.36 * math.sin(TAU * k / 18)) for k in range(18)]
    ob = gather([*parts, fallen, skirt(rim, 0.07, 0.03, seed=4.0, deep=0.08), *planted(0.415, 0.07, 6.0, at=(0, 0.24))])
    return done(ob, "tomb-c", ao=0.35, samples=32)


def tomb_d():
    """Gothic slate pushed over by the frost, half swallowed by the ground."""
    random.seed("tomb-d")
    t, top, slot = 0.05, 1.12, "limestone.slate"
    g = clay.Grid((-0.38, -0.13, -0.24), (0.38, 0.13, top + 0.05), 0.0066)
    X, Z = axes(g)
    shape = lancet(X, Z, 0.32, 0.5, top - 0.5)
    w = Weather(g, 12.7, 0.33, 0.007, salt=0.7)
    inner = lancet(X, Z, 0.245, 0.4, top - 0.52)
    lobes = np.minimum.reduce([disc(X, Z, 0, 0.87, 0.105), disc(X, Z, -0.115, 0.735, 0.115), disc(X, Z, 0.115, 0.735, 0.115), box2(X, Z, 0, 0.3, 0.225, 0.42)])
    art = step(0.17 - np.hypot(X, Z - 0.76), 0.05)
    relief = w.relief * (1 - 0.5 * art) - 0.012 * step(-np.maximum(lobes, inner), 0.008) + roll(shape, -0.022, 0.013, 0.007)
    relief = relief + urn(X, Z, 0, 0.765, 0.145, 0.026) * (1 - w.flake)
    d = slab(g, shape, t, relief, back=grain(X, Z, seed=3.0))
    bites(d, g, shape, t, 12, 25, (0.015, 0.045))
    ob = standing(g, d, slot, 950, round_art(0, 0.765, 0.165), 480)
    text = [("ÉLISE", 0.06, 0, 0.495), ("VAUTRIN", 0.06, 0, 0.4), ("1804-1822", 0.042, 0, 0.32), ("REGRETS", 0.036, 0, 0.235), ("ÉTERNELS", 0.036, 0, 0.165)]
    ob = stain(carved(ob, w, text, slot), damp(top, 34.0, 0.5, 0.7))
    ob = gather([ob, growth(g, d, shape, top, 9.0, 330, 0.85, 0.3), *crusts(Skin(ob), (-0.25, 0.25), (0.1, 1.0), 14, 7, 0)])
    f.place(ob, rot=(-13, 8.5, 0))
    f.place(ob, (0, 0.02, -0.04))
    ob = gather([ob, *planted(0.33, 0.075, 8.0, 15, 0.06, (0.0, 0.01))])
    return done(ob, "tomb-d", ao=0.35, samples=32)


def tomb_e():
    """Husband and wife under twin arches, a flaming heart between them."""
    random.seed("tomb-e")
    t, top, slot = 0.07, 1.06, "limestone.old"
    g = clay.Grid((-0.52, -0.2, -0.12), (0.52, 0.2, top + 0.05), 0.0072)
    X, Z = axes(g)
    U = np.abs(X) - 0.217
    shape = np.minimum(disc(U, Z, 0, top - 0.215, 0.215), box2(X, Z, 0, 0.36, 0.432, 0.485))
    w = Weather(g, 21.4, 0.32)
    door = np.minimum(disc(U, Z, 0, 0.785, 0.165), box2(U, Z, 0, 0.62, 0.165, 0.165))
    art = step(0.13 - np.hypot(X, Z - 0.36), 0.05)
    relief = w.relief * (1 - 0.4 * art) - 0.014 * step(-door, 0.008) + roll(door, 0.018, 0.014, 0.01) + roll(shape, -0.016, 0.012, 0.006)
    relief = relief + heart(X, Z, 0, 0.32, 0.088, 0.034) * (1 - 0.5 * w.flake)
    # A small cross over each name.
    relief = relief + cross_relief(U, Z, 0, 0.875, 0.045, 0.012, 0.2) * (1 - w.flake)
    d = slab(g, shape, t, relief, back=grain(X, Z, seed=5.0))
    bites(d, g, shape, t, 15, 35)
    foot = clay.slabbox(g.p, (0, 0, 0.0), (0.475, 0.125, 0.14), 0.014)
    foot = close(foot, g.p, 0.03, lambda q: 0.009 * clay.fbm(q * 12, 3, 9))
    d = np.minimum(d, foot)
    ob = standing(g, d, slot, 1250, round_art(0, 0.35, 0.15), 380)
    text = [("HENRI", 0.043, -0.217, 0.75), ("ROUSSEL", 0.043, -0.217, 0.685), ("1771", 0.04, -0.217, 0.615), ("1839", 0.04, -0.217, 0.555),
            ("ANNE", 0.043, 0.217, 0.75), ("ROUSSEL", 0.043, 0.217, 0.685), ("1779", 0.04, 0.217, 0.615), ("1840", 0.04, 0.217, 0.555), ("RÉUNIS", 0.05, 0, 0.175)]
    ob = stain(carved(ob, w, text, slot), damp(top, 44.0))
    ob = gather([ob, growth(g, d, shape, top, 12.0, 320, 0.85), *crusts(Skin(ob), (-0.38, 0.38), (0.2, 0.95), 14, 8, 6)])
    f.place(ob, rot=(2.5, 0, 0))
    ob = gather([ob, *planted(0.475, 0.125, 11.0)])
    return done(ob, "tomb-e", ao=0.35, samples=32)


def _lamb(slot, seed=2.0):
    """Sleeping lamb of a child's grave, its fleece worn smooth on the back."""
    g = clay.Grid((-0.26, -0.13, -0.03), (0.23, 0.13, 0.25), 0.0043)
    p = g.p
    body = clay.blob(p, (0.02, 0, 0.075), (0.15, 0.078, 0.072))
    for c, r in (((0.105, 0.0, 0.068), 0.074), ((-0.075, 0, 0.08), 0.07)):
        body = clay.smin(body, clay.ball(p, c, r), 0.04)
    body = clay.smin(body, clay.limb(p, (-0.085, 0, 0.1), (-0.13, -0.015, 0.155), 0.052, 0.042), 0.035)
    near, second = clay.cells(p * 46, seed)
    body = close(body, p, 0.02, lambda q: 0) - 0.0075 * np.clip((second - near) * 1.5, 0, 1) * (body < 0.02)
    head = clay.blob(p, (-0.163, -0.035, 0.158), (0.055, 0.034, 0.036), (0, -24, 22))
    head = clay.smin(head, clay.blob(p, (-0.205, -0.055, 0.136), (0.026, 0.02, 0.021), (0, -24, 22)), 0.022)
    for c, rot in (((-0.147, -0.078, 0.162), (28, 0, 12)), ((-0.125, 0.018, 0.172), (-28, 0, 12))):
        head = clay.smin(head, clay.blob(p, c, (0.013, 0.032, 0.009), rot), 0.01)
    legs = clay.limb(p, (-0.1, -0.062, 0.026), (-0.185, -0.07, 0.014), 0.022, 0.015)
    legs = np.minimum(legs, clay.limb(p, (-0.1, 0.055, 0.026), (-0.175, 0.05, 0.014), 0.022, 0.015))
    legs = np.minimum(legs, clay.limb(p, (0.13, -0.066, 0.03), (0.035, -0.092, 0.015), 0.03, 0.015))
    d = np.minimum(clay.smin(body, head, 0.008), clay.smin(body, legs, 0.012))
    d = close(d, p, 0.012, lambda q: 0.0028 * clay.fbm(q * 30, 3, 6))
    # The eyes are shut, the mouth is a cut.
    for side in (-1, 1):
        d = np.maximum(d, -clay.limb(p, (-0.186, -0.046 + side * 0.028, 0.158), (-0.17, -0.038 + side * 0.034, 0.156), 0.0055))
    d = np.minimum(d, clay.slabbox(p, (-0.01, 0, -0.012), (0.215, 0.105, 0.02), 0.006) + 0.003 * clay.noise3(p * 22, 3))
    ob = g.mesh(d, M(slot))
    drop_faces(ob, lambda c, n: (c[:, 2] < -0.022) & (n[:, 2] < -0.5))
    clay.crumbs(ob, 0.03)
    head = f.copy(ob)
    drop_faces(head, lambda c, n: c[:, 0] > -0.1)
    drop_faces(ob, lambda c, n: c[:, 0] < -0.108)
    return uv_box(f.join([grimed(clay.reduce(o, n, angle=60), g, d, 0.01, 1.8) for o, n in ((ob, 640), (head, 520))], "lamb"))


def tomb_f():
    """A child's stone: a lamb asleep on it, and a jar of dead flowers."""
    random.seed("tomb-f")
    t, top, slot = 0.085, 0.56, "limestone.marble"
    g = clay.Grid((-0.34, -0.21, -0.12), (0.34, 0.21, top + 0.05), 0.0066)
    X, Z = axes(g)
    shape = box2(X, Z, 0, 0.22, 0.235, 0.34, 0.012)
    w = Weather(g, 34.4, 0.45, 0.006, salt=0.7, rough=0.8)
    shield = np.maximum(box2(X, Z, 0, 0.31, 0.19, 0.16, 0.05), -np.minimum(disc(X, Z, -0.19, 0.47, 0.045), disc(X, Z, 0.19, 0.47, 0.045)))
    relief = w.relief - 0.01 * step(-shield, 0.008) + roll(shield, 0.008, 0.01, 0.006)
    d = slab(g, shape, t, relief, back=grain(X, Z, seed=7.0))
    top_slab = clay.slabbox(g.p, (0, 0, top - 0.02), (0.265, 0.12, 0.024), 0.012)
    foot = clay.slabbox(g.p, (0, 0, 0.0), (0.29, 0.14, 0.1), 0.012)
    extra = np.minimum(top_slab, foot)
    d = np.minimum(d, close(extra, g.p, 0.03, lambda q: 0.006 * clay.fbm(q * 14, 3, 5)))
    bites(d, g, np.minimum(shape, box2(X, Z, 0, top - 0.02, 0.265, 0.024)), 0.11, 9, 45, (0.014, 0.036), 0.15)
    ob = standing(g, d, slot, 900)
    text = [("PETIT LOUIS", 0.044, 0, 0.375), ("3 ANS", 0.05, 0, 0.29), ("1868", 0.044, 0, 0.215)]
    ob = stain(carved(ob, w, text, slot), damp(top, 54.0, 0.4))
    skin = Skin(ob)
    lamb = f.place(_lamb(slot), (0.0, 0, top - 0.001), (0, 0, 3))
    stain(lamb, lambda c: 0.7 * max(0, 0.75 - (c.z - top) / 0.1 + 0.6 * noise.noise(c * 14)))
    around = box2(X, Z, 0, 0.24, 0.265, 0.345)
    ob = gather([ob, lamb, growth(g, d, around, top, 15.0, 260, 0.8, 0.17), *crusts(skin, (-0.2, 0.2), (0.12, 0.5), 9, 6, 3)])
    f.place(ob, rot=(-2, 1.5, 0))
    ob = gather([ob, *planted(0.29, 0.14, 15.0, 9)])
    return done(ob, "tomb-f", ao=0.35, samples=32)


PROPS = {
    "tomb-a": tomb_a,
    "tomb-b": tomb_b,
    "tomb-c": tomb_c,
    "tomb-d": tomb_d,
    "tomb-e": tomb_e,
    "tomb-f": tomb_f,
}
