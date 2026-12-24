# The mass grave: open pits, thrown-up earth, coffins, the cart of the dead and
# the tools that were left behind when the diggers ran.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from bodies import LYING, Skin as Folds, blood, body, hand, slack, sleeve
from craft import M, TAU, Skin, bloodied, done, drop_faces, engrave, grimed, hollow, rand, soak, tones
from fabric import creased, drape, tuck
from graves import Weather, axes, bites, box2, disc, dome, grain, roll, slab, step
from joinery import bar, beam, snapped
from plants import Tubes
from stone import build, chip, gather, rock, stain, tint_faces, uv_box, uv_grain

NEEDS = ("graves", "plants", "fabric")
BORROWS = ("joinery", "bodies", "bones", "light")


class Heap:
    """Dug earth: a height map broken into clods."""

    def __init__(self, half, voxel=0.016, high=0.5, foot=-0.05):
        self.g = clay.Grid((-half[0], -half[1], foot - 0.02), (half[0], half[1], high), voxel)
        self.x, self.y = self.g.p[:, :, 0, 0], self.g.p[:, :, 0, 1]
        self.foot, self.half = foot, half

    def mesh(self, h, slot, triangles, seed, clods=1.0, slope=0.62, spare=None):
        self.h = h
        g, z = self.g, self.g.p[..., 2]
        d = (z - h[:, :, None]) * slope
        live = np.repeat((h > 0.015)[:, :, None], z.shape[2], axis=2)
        m = (np.abs(d) < 0.085) & live
        q = g.p[m]
        big, _ = clay.cells(q * 7.5, seed)
        small, _ = clay.cells(q * 17, seed + 3)
        d[m] -= clods * (0.075 * np.clip(0.52 - big, 0, 1) + 0.026 * np.clip(0.55 - small, 0, 1) + 0.012 * clay.fbm(q * 9, 3, seed) - 0.008)
        d = np.maximum(d, self.foot - z)
        ob = g.mesh(d, M(slot))
        # The walls of the box it was cut from would draw a frame on the ground.
        wall = lambda c: np.max(np.abs(c[:, :2]) / np.array(self.half), axis=1) > 1 - 2 * g.voxel / min(self.half)
        drop_faces(ob, lambda c, n: (c[:, 2] < -0.022) | wall(c) | ((c[:, 2] < 0.004) & (n[:, 2] > 0.95) & (self.over(c) < 0.006)))
        clay.crumbs(ob, 0.09)
        clay.reduce(ob, triangles, angle=48, spare=spare)
        return uv_box(ob)

    def over(self, c):
        """Height of the heap under some points."""
        i = np.clip(np.round((c[:, 0] - self.g.lo[0]) / self.g.voxel).astype(int), 0, self.h.shape[0] - 1)
        k = np.clip(np.round((c[:, 1] - self.g.lo[1]) / self.g.voxel).astype(int), 0, self.h.shape[1] - 1)
        return self.h[i, k]

    def at(self, x, y):
        return float(self.over(np.array([[x, y, 0.0]]))[0])


def pebbles(heap, count, reach, size=(0.014, 0.036), slot="limestone.old"):
    """Stones turned up by the spade, still caked."""
    out = []
    for _ in range(count):
        x, y = rand(-reach[0], reach[0]), rand(-reach[1], reach[1])
        h = heap.at(x, y)
        if h < 0.03:
            continue
        r = rand(*size)
        o = f.lathe(M(slot), [(0, -0.6), (0.8, -0.35), (1, 0.05), (0.62, 0.5), (0, 0.62)], 6, smooth=50)
        f.rough(o, 0.35, 1.3, rand(0, 90))
        f.place(o, scale=(r * rand(0.8, 1.5), r, r * rand(0.6, 0.9)))
        out.append(uv_box(tint_faces(f.place(o, (x, y, h + r * 0.1), (rand(-30, 30), rand(-30, 30), rand(0, 360))), rand(0.45, 0.8))))
    return out


def rope_over(heap, points, r=0.011, slot="burlap.rope", lift=0.012, sides=5):
    """Rope lying on the earth along (x, y) points."""
    path = []
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        n = max(1, round(math.dist((ax, ay), (bx, by)) / 0.075))
        path += [(ax + (bx - ax) * k / n, ay + (by - ay) * k / n) for k in range(n)]
    path.append(points[-1])
    pts = [Vector((x, y, max(0.004, heap.at(x, y)) + lift)) for x, y in path]
    for _ in range(2):
        pts = [pts[0]] + [Vector((q.x, q.y, max(q.z, (a.z + q.z + b.z) / 3))) for a, q, b in zip(pts, pts[1:], pts[2:])] + [pts[-1]]
    return f.tube(M(slot), pts, r, sides)


def grave_open():
    """Open grave: a ragged rim of thrown-up earth round a hole without end.
    The ground of the map is flat, so the walls sink into plain black."""
    random.seed("grave-open")
    heap = Heap((1.16, 1.72), 0.0155, 0.5)
    X, Y = heap.x, heap.y
    q = np.stack([X, Y, 0 * X], axis=-1)
    s = box2(X, Y, 0, 0, 0.5, 1.05, 0.07) + 0.06 * clay.fbm(q * 2.7, 2, 3) + 0.022 * clay.noise3(q * 9, 5)
    a = np.arctan2(Y / 1.05, X / 0.5)
    around = clay.noise3(np.stack([np.cos(a) * 1.4, np.sin(a) * 1.4, 0 * a], axis=-1), 2)
    H = 0.235 + 0.07 * around + 0.07 * np.clip(-X / 0.5, 0, 1)
    # The front end was trodden down by what came out of it.
    H *= 1 - 0.5 * step(-Y - 0.86, 0.4) * step(0.45 - np.abs(X + 0.05), 0.3)
    wide = 0.4 + 0.1 * around
    out = np.clip((s - 0.09) / wide, 0, 1)
    h = np.where(s > 0.07, H * (1 - out * out * (3 - 2 * out)), H * np.clip((s + 0.05) / 0.12, 0, 1) ** 0.55)
    earth = heap.mesh(h, "mud.dark", 2300, 4.0)
    hole = lambda x, y: max(abs(x) - 0.5, abs(y) - 1.05)
    dark = lambda c: max(0, min(1, (0.21 - c.z) / 0.17)) ** 0.8 if hole(c.x, c.y) < 0.035 else 0.0
    tones(earth, dark)
    stain(earth, lambda c: 0.5 * max(0, 0.35 + noise.noise(c * 2.6)))
    floor = build([(-0.62, -1.17, 0.012), (0.62, -1.17, 0.012), (0.62, 1.17, 0.012), (-0.62, 1.17, 0.012)], [[0, 1, 2, 3]], M("steel.pit"))
    parts = [earth, hollow(floor)]
    # Roots cut by the spade hang out of the walls.
    t = Tubes("bark.dead")
    for k in range(15):
        side = random.choice((-1, 1))
        if k < 11:
            root, d = Vector((side * 0.56, rand(-0.95, 0.95), rand(0.1, 0.2))), Vector((-side, rand(-0.6, 0.6), 0.1))
        else:
            root, d = Vector((rand(-0.4, 0.4), 1.12, rand(0.1, 0.18))), Vector((rand(-0.6, 0.6), -1, 0.1))
        pts, r, p = [], rand(0.004, 0.011), root
        for i in range(5):
            pts.append(p.copy())
            d = (d + Vector((rand(-0.35, 0.35), rand(-0.35, 0.35), -0.32))).normalized()
            p = p + d * rand(0.05, 0.1)
            p.z = max(p.z, 0.02)
        t.add(pts, [r * (1 - 0.18 * i) for i in range(5)], 3, tip=True, tone=0.25)
    parts.append(t.done())
    parts += pebbles(heap, 26, (1.0, 1.5))
    # The bearers' ropes still run down into it, and their board is across.
    parts.append(rope_over(heap, [(1.1, 0.52), (0.86, 0.4), (0.66, 0.44), (0.44, 0.4), (0.4, 0.38)]))
    parts.append(rope_over(heap, [(-1.12, -0.32), (-0.98, -0.52), (-0.72, -0.44), (-0.5, -0.5), (-0.42, -0.47)]))
    plank = beam(M("oldwood.dark"), (1.72, 0.2, 0.034), b=0.005, warp=0.02, cuts=3)
    snapped(plank, 1, 0.05)
    parts.append(f.place(plank, (0.06, 0.8, 0.305), (3, -2.5, 7)))
    return done(gather(parts), "grave-open", ao=0.3, samples=32)


def dead_hand(at, rot, side=1, grip=0.9, arm=0.24, slot="flesh.dead", triangles=430):
    """Hand and forearm of a dead man, fingers up before the turn."""
    ob = hand(side, grip, slot, triangles, arm)
    f.place(ob, rot=(180, 0, 0))
    # Old blood round the nails, the skin grey with earth.
    stain(ob, lambda c: 0.5 * max(0, min(1, (c.z - 0.172) / 0.025)))
    tones(ob, lambda c: 0.25 + 0.3 * noise.noise(c * 22))
    return f.place(ob, at, rot)


def dirt_mound():
    """Earth of a common grave, with somebody in it."""
    random.seed("dirt-mound")
    heap = Heap((1.22, 0.86), 0.0165, 0.86)
    X, Y = heap.x, heap.y
    q = np.stack([X, Y, 0 * X], axis=-1)
    warp = 0.16 * clay.fbm(q * 1.7, 2, 6)
    r1 = np.hypot((X + 0.26) / 0.8, (Y - 0.03) / 0.62) + warp
    r2 = np.hypot((X - 0.4) / 0.72, (Y + 0.04) / 0.54) + warp
    cone = lambda r: np.clip(1 - np.abs(r) ** 1.45, 0, 1) ** 1.35
    h = np.maximum(0.62 * cone(r1), 0.5 * cone(r2)) + 0.05 * clay.fbm(q * 4, 2, 2) * (r1 < 0.95)
    h = np.clip(h, 0, None) * step(1.08 - np.minimum(r1, r2), 0.2)
    earth = heap.mesh(h, "mud.dark", 1750, 9.0, 1.15)
    stain(earth, lambda c: 0.55 * max(0, 0.3 + noise.noise(c * 2.2) + (0.2 - c.z)))
    parts = [earth, *pebbles(heap, 26, (0.95, 0.65))]
    parts.append(dead_hand((-0.56, -0.26, heap.at(-0.56, -0.26) + 0.03), (24, -16, 25), 1, 0.85, 0.24))
    # The end of a shroud, the feet still in it.
    feet = wrapped(LYING, 5.0, "burlap.shroud", 1500, ((-0.52, 0.1), (-0.76, 0.0)), ((0.0, -0.85, 0.16, 0.1, 0.7), (0.05, -0.45, 0.16, 0.1, 0.5)), only=-0.36)
    f.place(feet, (0, 0.36, 0), (10, 16, 33))
    parts.append(f.place(feet, (0.5, -0.22, 0.13)))
    sheet = drape("linen.mired", (1.0, 0.95), (0.06, -0.33, 0.035), 6, [earth], 640, seed=3.0, torn=0.2, holes=0.12, gather_=0.45, frames=45, laid=True, hold=0.16)
    tuck(sheet, (0.14, 1), 0.2, 0.08)
    # Trodden into the mud with the rest.
    creased(sheet, 0.011, lambda c: 0.18 + 0.7 * noise.noise(c * 6) + 0.9 * (0.2 - c.z))
    parts.append(bloodied(sheet, blood((-0.02, -0.42, 0.25, 0.17, 0.75), (0.1, -0.66, 0.05, 0.1, 0.6))))
    return done(gather(parts), "dirt-mound", ao=0.3, samples=32, least=0.06)


# ------------------------------------------------------------------- woodwork
def clip(poly, axis, limit, keep):
    """Part of a convex outline on one side of a line. keep: +1 or -1."""
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        ia, ib = (a[axis] - limit) * keep >= 0, (b[axis] - limit) * keep >= 0
        if ia:
            out.append(a)
        if ia != ib:
            t = (limit - a[axis]) / (b[axis] - a[axis])
            out.append(tuple(a[i] + (b[i] - a[i]) * t for i in range(2)))
    return out


def rotten(poly, bite=0.006, step_=0.24, jag=0.0, ends=()):
    """Outline (x, z) of a board gone soft: edges nibbled; the edges whose
    two ends lie past `ends` (low, high) in z are splintered by `jag`."""
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        long_ = math.dist(a, b)
        torn = ends and jag and ((a[1] <= ends[0] and b[1] <= ends[0]) or (a[1] >= ends[1] and b[1] >= ends[1]))
        n = max(1, round(long_ / (0.021 if torn else step_)))
        for i in range(n):
            t = i / n
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            if torn:
                inward = 1 if z <= ends[0] else -1
                z += inward * jag * random.random() ** 1.7
            elif i or not torn:
                x, z = x + rand(-bite, bite) * 0.6, z + rand(-bite, bite) * 0.6
            out.append((x, z))
    return out


def board(outline, thick, slot="oldwood.rot", tone=0.35, b=0.003, bow=0.0):
    """Board cut along an outline in the XZ plane, grain along Z. bow: how far
    it has warped, in metres, across its thickness."""
    ob = f.prism(M(slot), outline, thick, b=b, segments=1)
    if bow:
        seed, zs = rand(0, 50), [p[1] for p in outline]
        lo, hi = min(zs), max(zs)
        for v in ob.data.vertices:
            t = (v.co.z - lo) / max(1e-6, hi - lo)
            v.co.y += bow * (noise.noise(Vector((t * 1.9, seed, 0))) + 0.5 * noise.noise(Vector((t * 1.5, seed + 7, v.co.x * 5))))
    uv_grain(ob, 2)
    return tint_faces(ob, random.random() * tone)


def flat(ob):
    """From the XZ plane to the ground: front face up, top toward +Y."""
    return f.place(ob, rot=(-90, 0, 0))


def nail(at, normal=(0, 0, 1), r=0.007, slot="rust.dark"):
    n = Vector(normal).normalized()
    ob = f.lathe(M(slot), [(r, 0), (r * 0.8, r * 0.55), (0, r * 0.7)], 5, smooth=60)
    ob.data.transform(n.to_track_quat("Z", "Y").to_matrix().to_4x4())
    return uv_box(f.place(ob, at))


HEX = [(-0.165, -0.975), (0.165, -0.975), (0.325, 0.42), (0.215, 0.975), (-0.215, 0.975), (-0.325, 0.42)]


def scaled(poly, k):
    """Outline moved outward by k metres."""
    out, n = [], len(poly)
    for i in range(n):
        a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        u, v = (b - a).normalized(), (c - b).normalized()
        p, q = Vector((u.y, -u.x)), Vector((v.y, -v.x))
        m = (p + q).normalized()
        out.append(tuple(b + m * k / max(0.3, m.dot(p))))
    return out


def coffin_box(high=0.33, thick=0.022, gone=(), slot="oldwood.rot", planks=2):
    """Sides and floor of a shouldered coffin. gone: (side, plank) missing."""
    parts = []
    out, n = scaled(HEX, 0.0), len(HEX)
    for i in range(n):
        a, b = Vector(out[i]), Vector(out[(i + 1) % n])
        length, bearing = (b - a).length, math.degrees(math.atan2((b - a).y, (b - a).x))
        cuts = [0.0] + [high * (k + 1) / planks + rand(-0.02, 0.02) * (k + 1 < planks) for k in range(planks)]
        for k in range(planks):
            if (i, k) in gone:
                continue
            h = cuts[k + 1] - cuts[k] - 0.005
            o = beam(M(slot), (length + (0.02 if length > 0.5 else -0.012), thick, h), b=0.003, warp=0.006, cuts=3 if length > 0.5 else 0, tone=0.45)
            f.place(o, ((a.x + b.x) / 2, (a.y + b.y) / 2, 0.012 + cuts[k] + h / 2), (rand(-2, 2), 0, bearing))
            parts.append(o)
    for x0, x1 in ((-0.34, -0.115), (-0.108, 0.1), (0.107, 0.34)):
        poly = clip(clip(scaled(HEX, -0.012), 0, x0, 1), 0, x1, -1)
        parts.append(f.place(flat(board(poly, 0.02, slot, 0.5)), (0, 0, 0.016)))
    return parts


def coffin_a():
    """Closed, dug up: the boards have opened, the lid no longer fits."""
    random.seed("coffin-a")
    high = 0.33
    parts = coffin_box(high)
    lid = scaled(HEX, 0.022)
    cuts = [-0.36, -0.185, -0.006, 0.172, 0.36]
    for i in range(4):
        poly = clip(clip(lid, 0, cuts[i] + 0.004, 1), 0, cuts[i + 1] - 0.004, -1)
        if i == 2:
            # Rotted through over the chest.
            for lo, hi in ((-2, 0.18), (0.42, 2)):
                part = clip(clip(poly, 1, lo, 1), 1, hi, -1)
                part = rotten(part, 0.004, jag=0.13, ends=(0.42 + 1e-6, 2) if lo > -1 else (-2, 0.18 - 1e-6))
                parts.append(f.place(flat(board(part, 0.024, bow=0.012)), (0, 0, high + 0.027 + rand(-0.004, 0.004)), (rand(-0.4, 0.4), 0, 0)))
            continue
        o = flat(board(rotten(poly, 0.007), 0.024, bow=0.014))
        parts.append(f.place(o, (0, 0, high + 0.027), (rand(-0.8, 0.8), rand(-1.5, 1.5), 0)))
    # Dark inside, or the ground would show through the cracks.
    dark = flat(f.prism(M("steel.pit"), scaled(HEX, -0.014), 0.22))
    parts.append(hollow(f.place(dark, (0, 0, 0.15))))
    top = high + 0.04
    for y, w in ((0.62, 0.5), (-0.62, 0.36)):
        parts.append(beam(M("oldwood.rot"), (w, 0.075, 0.022), (rand(-0.01, 0.01), y, top + 0.01), (0, 0, rand(-2.5, 2.5)), b=0.004, tone=0.4))
        for x in (-0.36, -0.12, 0.13, 0.37):
            parts.append(nail((x * w * 1.15, y + rand(-0.015, 0.015), top + 0.021)))
    # A plain iron cross, and the finger that found the hole.
    iron = M("rust.dark")
    parts.append(f.box(iron, (0.028, 0.34, 0.006), (-0.012, -0.02, top + 0.004), (0, 0, 3), b=0.0015))
    parts.append(f.box(iron, (0.17, 0.028, 0.006), (-0.012, 0.055, top + 0.005), (0, 0, 3), b=0.0015))
    parts.append(dead_hand((0.095, 0.3, high - 0.015), (-22, 16, 40), 1, 0.7, 0.07, triangles=300))
    for k in range(6):
        i = k % 6
        a, b = Vector(HEX[i]), Vector(HEX[(i + 1) % 6])
        c, n = (a + b) / 2, Vector(((b - a).y, -(b - a).x)).normalized()
        if (b - a).length > 0.5:
            hoop = [Vector((c.x + n.x * (0.012 + 0.035 * math.sin(t)), c.y + n.y * (0.012 + 0.035 * math.sin(t)), 0.2 - 0.055 * math.sin(t))) + Vector(((b - a).x, (b - a).y, 0)).normalized() * 0.07 * math.cos(t) for t in np.linspace(0, math.pi, 7)]
            parts.append(f.tube(iron, hoop, 0.006, 5))
    ob = gather(parts)
    soak(ob, lambda c: max(0, 0.95 - c.z / 0.22 + 0.7 * noise.noise(c * 5)) + 0.5 * max(0, noise.noise(c * 2.1)))
    for v in ob.data.vertices:
        if v.co.z < 0.02:
            v.co.z -= 0.02
    ob = gather([ob, *clods_round(HEX, 9, 0.12)])
    return done(ob, "coffin-a", ao=0.25, samples=32)


def clods_round(outline, count, reach, slot="mud.dark", size=(0.03, 0.075)):
    """Lumps of earth fallen beside something."""
    out, n = [], len(outline)
    for _ in range(count):
        i = random.randrange(n)
        a, b = Vector(outline[i]), Vector(outline[(i + 1) % n])
        e = (b - a).normalized()
        q = a.lerp(b, random.random()) + Vector((e.y, -e.x)) * rand(0.0, reach)
        r = rand(*size)
        o = f.lathe(M(slot), [(1.05, -0.25), (0.95, 0.12), (0.6, 0.5), (0, 0.66)], 7, smooth=60)
        f.rough(o, 0.4, 1.4, rand(0, 90))
        f.place(o, scale=(r * rand(0.8, 1.4), r, r * rand(0.6, 1.0)))
        out.append(uv_box(tint_faces(f.place(o, (q.x, q.y, -0.004), (0, 0, rand(0, 360))), rand(0, 0.25))))
    return out


def coffin_b():
    """Burst open from the inside; what lay in it took part of the shroud."""
    random.seed("coffin-b")
    high = 0.33
    parts = coffin_box(high, gone=((2, 1),))
    lid = scaled(HEX, 0.022)
    # The foot half of the lid holds, snapped where the knees came up.
    for i, (x0, x1) in enumerate(((-0.36, -0.12), (-0.112, 0.118), (0.126, 0.36))):
        cut = (-0.3, -0.12, -0.42)[i]
        poly = clip(clip(clip(lid, 0, x0, 1), 0, x1, -1), 1, cut, -1)
        o = flat(board(rotten(poly, 0.005, jag=0.16, ends=(-2, cut - 1e-6)), 0.024, bow=0.012))
        f.place(o, (0, 0.975, 0), ((5, 11, 3)[i], 0, 0))
        parts.append(f.place(o, (0, -0.975, high + 0.027)))
    parts.append(beam(M("oldwood.rot"), (0.36, 0.07, 0.022), (0, -0.7, high + 0.085), (6, 0, 1.5), b=0.004, tone=0.4))
    # The head half flew off and leans on the side.
    for i, (x0, x1, y0, turn) in enumerate(((-0.36, -0.12, -0.2, 0), (-0.112, 0.118, 0.0, 5))):
        poly = clip(clip(clip(lid, 0, x0, 1), 0, x1, -1), 1, y0, 1)
        o = flat(board(rotten(poly, 0.005, jag=0.17, ends=(y0 + 1e-6, 2)), 0.024, bow=0.014))
        f.place(o, (-(x0 + x1) / 2, -0.4, 0))
        parts.append(f.place(o, (-0.5 - 0.11 * i, 0.33 - 0.3 * i, 0.15 + 0.03 * i), (rand(-3, 3), -56 + 8 * i, turn + rand(-4, 4))))
    # Splinters on the ground and standing out of the edges.
    for k in range(13):
        l = rand(0.09, 0.28)
        s = f.box(M("oldwood.pale"), (0.012, l, 0.007), b=0)
        for v in s.data.vertices:
            if v.co.y > 0:
                v.co.x *= 0.15
                v.co.z *= 0.3
        a = rand(0, TAU)
        r = rand(0.45, 0.75)
        parts.append(f.place(uv_grain(s, 1), (r * math.cos(a) * 0.95, r * math.sin(a) * 1.1, 0.012), (rand(-4, 4), 0, rand(0, 360))))
    wood = gather(parts)
    # The shroud went out with him, over the broken side.
    sheet = drape("linen.shroud", (0.95, 1.5), (0.3, 0.22, 0.52), 78, [wood], 520, seed=7.0, torn=0.12, holes=0.06, gather_=0.62)
    bloodied(sheet, blood((0.0, 0.42, 0.08, 0.26, 0.95), (0.33, 0.3, 0.3, 0.15, 0.8), (0.62, 0.35, 0.02, 0.13, 0.6), (0.02, 0.02, 0.08, 0.16, 0.6)))
    soak(wood, lambda c: max(0, 0.8 - c.z / 0.2 + 0.7 * noise.noise(c * 5)) + 0.5 * max(0, noise.noise(c * 2.1)))
    for v in wood.data.vertices:
        if v.co.z < 0.004:
            v.co.z -= 0.015
    ob = gather([wood, sheet, *clods_round(HEX, 8, 0.2)])
    return done(ob, "coffin-b", ao=0.25, samples=32, least=0.08)


def shovel():
    """Digger's spade left standing in the ground."""
    random.seed("shovel")
    parts = []
    # Blade: a dished sheet, its shoulders turned over for the boot.
    rows, cols, verts, faces = 7, 7, [], []
    for side in (0.0, 0.0028):
        for i in range(rows):
            t = i / (rows - 1)
            half = 0.104 * (1 - 0.72 * max(0, t - 0.6) ** 1.7 / 0.4 ** 1.7 * 0.62)
            for k in range(cols):
                u = k / (cols - 1) * 2 - 1
                x = u * half
                verts.append((x, 0.02 * u * u + 0.012 * math.sin(t * 2.4) + side + 0.0016 * noise.noise(Vector((x * 30, t * 7, 1))), 0.3 * (1 - t) - 0.17 - 0.03 * (1 - u * u) * t))
    m = rows * cols
    for i in range(rows - 1):
        for k in range(cols - 1):
            q = i * cols + k
            faces += [[q, q + cols, q + cols + 1, q + 1], [m + q, m + q + 1, m + q + cols + 1, m + q + cols]]
    rim = [k for k in range(cols)] + [i * cols + cols - 1 for i in range(1, rows)] + [m - 1 - k for k in range(1, cols)] + [i * cols for i in range(rows - 2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        faces.append([a, b, m + b, m + a])
    blade = f.shade(build(verts, faces, M("rust.dark")), 45)
    parts.append(uv_box(blade))
    parts.append(f.lathe(M("rust.dark"), [(0.0, 0.02), (0.012, 0.03), (0.0235, 0.09), (0.024, 0.3), (0.0, 0.302)], 9, smooth=40))
    for s in (-1, 1):
        parts.append(f.tube(M("rust.dark"), [(0.012 * s, -0.004, 0.115), (0.06 * s, 0.006, 0.137), (0.104 * s, 0.022, 0.128)], 0.0065, 5))
    pts = [Vector((0.004 * math.sin(z * 5), 0.006 * math.sin(z * 2.6 + 1), z)) for z in np.linspace(0.27, 1.06, 8)]
    shaft = f.tube(M("wood.worn"), pts, 0.0185, 8, radii=[0.021, 0.0195, 0.0185, 0.018, 0.018, 0.0178, 0.018, 0.0195])
    parts.append(shaft)
    grip = f.tube(M("wood.worn"), [(-0.062, 0, 1.072), (-0.03, 0, 1.075), (0.03, 0, 1.075), (0.062, 0, 1.072)], 0.0165, 8, radii=[0.014, 0.017, 0.017, 0.014])
    parts.append(grip)
    parts.append(f.lathe(M("rust.dark"), [(0.0, 0.985), (0.0215, 0.988), (0.0215, 1.012), (0.0, 1.015)], 8, smooth=40))
    ob = gather(parts)
    f.place(ob, rot=(9, 8, 17))
    # Wet earth on the blade.
    for v in ob.data.vertices:
        v.co.z = max(v.co.z, -0.16)
    lump = f.lathe(M("mud.dark"), [(0.17, -0.03), (0.15, 0.018), (0.1, 0.05), (0.045, 0.066), (0, 0.07)], 12, smooth=70)
    f.rough(lump, 0.05, 9, 3)
    f.place(lump, (0.01, 0.0, 0), scale=(1.1, 0.75, 1))
    ob = gather([ob, uv_box(lump), *clods_round([(-0.12, -0.1), (0.12, -0.1), (0.12, 0.1), (-0.12, 0.1)], 5, 0.09, size=(0.018, 0.04))])
    return done(ob, "shovel", ao=0.15, samples=32)


def brushed(outline, y):
    """Lime cross of the quarantine: the two strokes that cross a board.
    outline: (x, z) of the board."""
    out = []
    x0, x1 = min(p[0] for p in outline) + 0.003, max(p[0] for p in outline) - 0.003
    z0, z1 = min(p[1] for p in outline), max(p[1] for p in outline)
    if min(abs(x0), abs(x1)) > 0.8:
        return out
    for s in (1, -1):
        n, half = 5, 0.075
        line = [(x0 + (x1 - x0) * i / n, 1.42 + s * 0.86 * (x0 + (x1 - x0) * i / n)) for i in range(n + 1)]
        low = [(x, z - half + rand(-0.016, 0.014)) for x, z in line]
        high = [(x, z + half + rand(-0.014, 0.016)) for x, z in reversed(line)]
        if random.random() < 0.55:
            # Too much lime on the brush: it ran.
            i = random.randrange(1, n)
            low[i] = (low[i][0], low[i][1] - rand(0.1, 0.32))
        shape = clip(clip(low + high, 1, z0 + 0.01, 1), 1, z1 - 0.01, -1)
        if len(shape) > 2:
            o = build([(x, y - (0.0012 if s > 0 else 0), z) for x, z in shape], [list(range(len(shape)))], M("plaster.lime"))
            out.append(uv_box(tint_faces(o, rand(0, 0.3))))
    return out


def panel():
    """Boards nailed over a doorway: both faces are seen once it falls."""
    random.seed("planks")
    wood, lime, x, k, front, thick = [], [], -1.31, 0, -0.014, 0.027
    while x < 1.2:
        w = rand(0.19, 0.27)
        w = min(w, 1.31 - x)
        z0, z1 = rand(0.0, 0.05), 2.55 - rand(0.0, 0.16)
        gap, lean, off = rand(0.004, 0.02), rand(-0.006, 0.006), rand(-0.004, 0.004)
        poly = [(x + gap, z0), (x + w, z0), (x + w + lean, z1), (x + gap + lean, z1)]
        pieces = [(poly, None)]
        if k in (3, 8):
            # Something hit it hard: the board is snapped, its halves gape.
            cut = (1.42, 0.95)[k == 8]
            pieces = [(clip(poly, 1, cut + 0.05, -1), "low"), (clip(poly, 1, cut + 0.13, 1), "high")]
        for outline, half in pieces:
            zs = [p[1] for p in outline]
            ends = (min(zs) + 0.03 if half != "low" else -9, max(zs) - 0.03 if half != "high" else 9)
            if half:
                ends = (min(zs) + 0.03, 9) if half == "high" else (-9, max(zs) - 0.03)
            jagged = rotten(outline, 0.005, 0.5, 0.12 if half else 0.03, ends)
            o = board(jagged, thick, "oldwood.rot" if k % 4 else "oldwood.dark", 0.5, b=0, bow=0.0 if half else 0.01)
            paint = brushed(outline, -thick / 2 - 0.004)
            tilt, pivot = {"low": (3.0, z0), "high": (-3.4, z1)}.get(half, (0, 0))
            for q in (o, *paint):
                f.place(q, (0, 0, -pivot))
                f.place(q, (0, front + off, pivot), (tilt, 0, 0))
            wood.append(o)
            lime += paint
        x += w
        k += 1
    for z in (0.42, 2.1):
        wood.append(beam(M("oldwood.rot"), (2.62, 0.045, 0.13), (0, 0.024, z), (0, rand(-1.2, 1.2), 0), b=0.005, warp=0.01, tone=0.4))
    wood.append(beam(M("oldwood.dark"), (2.75, 0.04, 0.12), (0, 0.026, 1.26), (0, 33, 0), b=0.005, warp=0.008, tone=0.3))
    for z in (0.42, 2.1):
        at = -1.2
        while at < 1.25:
            wood.append(nail((at, front - 0.0155, z + rand(-0.035, 0.035)), (rand(-0.2, 0.2), -1, 0), 0.0085))
            wood.append(nail((at + 0.05, 0.047, z + rand(-0.035, 0.035)), (0, 1, 0), 0.0085))
            at += rand(0.2, 0.27)
    ob = gather(wood)
    soak(ob, lambda c: max(0, 0.7 - c.z / 0.5 + 0.6 * noise.noise(c * 4)) + 0.45 * max(0, noise.noise(Vector((c.x * 7, 0, c.z * 0.8)))))
    return done(gather([ob, *lime]), "planks", ao=0.2, samples=24)


def trapdoor():
    """Ledger of a monk dead of the plague, pushed aside from below."""
    random.seed("trapdoor")
    slot, t, half, long_ = "limestone.ledger", 0.05, 0.42, 1.84
    g = clay.Grid((-0.47, -0.1, -0.05), (0.47, 0.1, long_ + 0.05), 0.0074)
    X, Z = axes(g)
    shape = box2(X, Z, 0, long_ / 2, half, long_ / 2, 0.01)
    w = Weather(g, 41.7, 0.34, 0.007, salt=0.0, rough=0.8)
    # Eight centuries of sandals wore the middle down.
    trod = 0.011 * np.exp(-(X / 0.2) ** 2) * (0.6 + 0.4 * np.sin(Z * 2.1 + 0.6))
    border = roll(shape, -0.045, 0.012, 0.006) - 0.004 * step(-shape - 0.06, 0.01)
    long_cross = np.minimum(np.minimum(box2(X, Z, 0, 0.42, 0.022, 0.32), box2(X, Z, 0, 0.6, 0.15, 0.022)),
                            np.minimum.reduce([disc(X, Z, *c, 0.036) for c in ((0, 0.755), (0.155, 0.6), (-0.155, 0.6))]))
    calvary = np.minimum(box2(X, Z, 0, 0.1, 0.16, 0.022), box2(X, Z, 0, 0.14, 0.1, 0.022))
    relief = 0.8 * w.relief + border + dome(np.minimum(long_cross, calvary), 0.012, 0.012) - trod
    d = slab(g, shape, t, relief, 0.012, back=grain(X, Z, 6))
    bites(d, g, shape, t, 16, 12, (0.02, 0.06), -1)
    # One corner went when it was thrown over.
    p = g.p
    d = np.maximum(d, (p[..., 0] * 0.62 + p[..., 2] * 0.78 - 1.6) + 0.02 * clay.fbm(p * 16, 3, 3) + 0.2 * p[..., 1])
    ob = clay.reduce(clay.crumbs(g.mesh(d, M(slot)), 0.05), 1250, angle=50)
    skin = Skin(uv_box(ob))
    text = [("HIC IACET", 0.066, 0, 1.6), ("FRATER", 0.058, 0, 1.49), ("ANSELMUS", 0.074, 0, 1.365), ("PESTE OBIIT", 0.05, 0, 1.26), ("MCCCXLVIII", 0.06, 0, 1.15), ("ORATE PRO EO", 0.048, 0, 1.05)]
    # Nails broke on this stone.
    rakes = []
    for cx, cz, a, l in ((0.24, 0.3, 72, 0.2), (0.12, 0.86, 100, 0.15), (-0.27, 0.72, 80, 0.17)):
        for k in range(4):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            o, m = (k - 1.5) * 0.022, l * rand(0.7, 1.1)
            rakes.append(([(cx - s * o + c * m * (i / 4 - 0.5) + rand(-0.002, 0.002), cz + c * o + s * m * (i / 4 - 0.5)) for i in range(5)], 0.0022))
    ob = gather([ob, engrave(skin, text, M(slot), w.eaten, rakes=rakes)])
    flat(ob)
    f.place(ob, (0, -long_ / 2, t))
    # Its head end rides on a broken stone, the opening gapes on the left.
    f.place(ob, (0.27, 0.04, 0.045), (4.2, 1.5, -9))
    parts = [stain(ob, lambda c: 0.6 * max(0, noise.noise(c * 3.1) + 0.12))]
    parts.append(f.place(rock(M(slot), (0.24, 0.2, 0.13), 2), (0.36, 0.76, 0.055), (4, 8, 33)))
    wide, deep = 0.36, 0.84
    for (sx, sy), at in (((0.13, 1.94), (-wide - 0.06, 0)), ((0.13, 1.94), (wide + 0.06, 0)), ((2 * wide, 0.13), (0, deep + 0.06)), ((2 * wide, 0.13), (0, -deep - 0.06))):
        n = 3 if sy > 1 else 1
        for k in range(n):
            size = (sx - 0.006, sy / n - 0.006, 0.07)
            q = f.box(M("limestone.dark"), size, b=0.008)
            chip(q, 0.25, 0.02)
            parts.append(tint_faces(uv_box(f.place(q, (at[0], at[1] + (k - (n - 1) / 2) * sy / n, -0.018 + rand(-0.003, 0.003)), (rand(-0.4, 0.4), rand(-0.6, 0.6), 0))), rand(0, 0.3)))
    parts.append(hollow(build([(-wide - 0.02, -deep - 0.02, 0.004), (wide + 0.02, -deep - 0.02, 0.004), (wide + 0.02, deep + 0.02, 0.004), (-wide - 0.02, deep + 0.02, 0.004)], [[0, 1, 2, 3]], M("steel.pit"))))
    parts += clods_round([(-0.5, -0.9), (0.4, -0.95), (0.6, 0.8), (-0.45, 0.95)], 9, 0.1, "limestone.dark", (0.012, 0.035))
    return done(gather(parts), "trapdoor", ao=0.3, samples=32)


def hatch():
    """Cellar hatch, its bar torn off, held a hand's breadth open."""
    random.seed("hatch")
    parts = []
    W, D = 1.3, 1.0
    for size, at in (((W, 0.11, 0.09), (0, -D / 2 + 0.055, 0.035)), ((W, 0.11, 0.09), (0, D / 2 - 0.055, 0.035)), ((0.11, D - 0.22, 0.09), (-W / 2 + 0.055, 0, 0.033)), ((0.11, D - 0.22, 0.09), (W / 2 - 0.055, 0, 0.033))):
        parts.append(beam(M("oldwood.dark"), size, at, b=0.007, warp=0.004, cuts=2, tone=0.3))
    leaf, x, k = [], -W / 2 + 0.08, 0
    while x < W / 2 - 0.12:
        w = min(rand(0.17, 0.24), W / 2 - 0.08 - x)
        poly = rotten([(x + 0.004, 0.0), (x + w - 0.004, 0.0), (x + w - 0.004, D - 0.17), (x + 0.004, D - 0.17)], 0.004, 0.2, 0.05 if k == 2 else 0.012, (0.02, D - 0.19))
        leaf.append(flat(board(poly, 0.03, "oldwood.rot", 0.45, bow=0.008)))
        x += w
        k += 1
    for y in (0.17, 0.62):
        leaf.append(beam(M("oldwood.rot"), (W - 0.2, 0.09, 0.028), (0, y, -0.03), b=0.004, tone=0.3))
    iron = M("rust.dark")
    for s in (-1, 1):
        pts = [(s * 0.4 + rand(-0.003, 0.003), (D - 0.13) - 0.62 * i / 4) for i in range(5)]
        o = flat(bar(iron, pts, [0.05, 0.048, 0.044, 0.038, 0.012], -0.0155, 0.006))
        leaf.append(uv_box(o))
        leaf += [nail((s * 0.4, D - 0.2 - 0.14 * i, 0.022), r=0.009) for i in range(4)]
    leaf += [f.place(q, (0, 0.12, 0.016)) for q in (f.lathe(iron, [(0.045, 0), (0.045, 0.004), (0.02, 0.012), (0, 0.014)], 10), f.tube(iron, [(0.058 * math.cos(a), 0.058 * math.sin(a) * 0.98 - 0.052, 0.012 + 0.008 * math.cos(a)) for a in np.linspace(0, TAU, 14, endpoint=False)], 0.0075, 6, closed=True))]
    lid = gather(leaf)
    f.place(lid, (0, -(D - 0.12), 0))
    f.place(lid, rot=(-11, 0, 0.8))
    parts.append(f.place(lid, (0, D / 2 - 0.05, 0.1)))
    # The bar that held it down, bent like a straw.
    parts.append(f.tube(iron, [(-0.86, -0.56, 0.018), (-0.45, -0.62, 0.02), (-0.2, -0.65, 0.05), (0.02, -0.63, 0.026), (0.2, -0.57, 0.018)], 0.0135, 6))
    parts.append(hollow(build([(-0.56, -0.41, 0.006), (0.56, -0.41, 0.006), (0.56, 0.41, 0.006), (-0.56, 0.41, 0.006)], [[0, 1, 2, 3]], M("steel.pit"))))
    ob = gather(parts)
    soak(ob, lambda c: 0.75 * max(0, 0.25 + noise.noise(c * 3.3) - 2 * max(0, c.z - 0.1)))
    return done(ob, "hatch", ao=0.25, samples=32)


# ---------------------------------------------------------------------- cart
def wheel(r=0.475, w=0.024, spokes=12, lost=()):
    """Wheel of a hand cart, axle along Y."""
    wood, iron = M("wood.worn"), M("rust.dark")
    parts = [f.lathe(wood, [(r - 0.062, -w), (r - 0.007, -w), (r - 0.007, w), (r - 0.062, w), (r - 0.062, -w)], 24, smooth=30),
             f.lathe(iron, [(r - 0.012, -w - 0.003), (r, -w - 0.002), (r, w + 0.002), (r - 0.012, w + 0.003)], 24, smooth=30),
             f.lathe(wood, [(0, -0.125), (0.04, -0.125), (0.05, -0.085), (0.076, -0.035), (0.076, 0.035), (0.05, 0.085), (0.04, 0.125), (0, 0.125)], 10, smooth=35)]
    for z in (-0.105, 0.105):
        parts.append(f.lathe(iron, [(0.043, z - 0.013), (0.0515, z - 0.013), (0.0515, z + 0.013), (0.043, z + 0.013)], 10, smooth=30))
    for o in parts:
        uv_box(o)
    for k in range(spokes):
        if k in lost:
            continue
        o = f.box(wood, (0.032, 0.021, r - 0.115), b=0)
        for v in o.data.vertices:
            v.co.x *= 1.15 if v.co.z < 0 else 0.86
        uv_grain(o, 2)
        f.place(o, (0, 0, 0.055 + (r - 0.115) / 2), (0, 0, 90))
        parts.append(tint_faces(f.place(o, rot=(90, 0, 0)), random.random() * 0.3))
        f.place(parts[-1], rot=(0, 0, 360 * k / spokes + rand(-1, 1)))
    return f.place(gather(parts), rot=(90, 0, 0))


def cord_round(skin, c, n, r=0.0085, steps=11, slot="burlap.rope"):
    """One turn of rope drawn tight on a wrapped body."""
    c, n = Vector(c), Vector(n).normalized()
    x = n.orthogonal().normalized()
    y = n.cross(x)
    pts = [skin.toward(c + (x * math.cos(TAU * k / steps) + y * math.sin(TAU * k / steps)) * 0.6, c, 0.002) for k in range(steps)]
    return f.tube(M(slot), pts, r, 3, closed=True)


def wrapped(joints, seed, slot, triangles, ropes, marks, voxel=0.0098, only=0.96):
    """Body sewn in a sheet, head toward +Y (see abbey/bodies.py). only: the
    part below that line, the rest being under the ground."""
    g = clay.Grid((-0.36, -1.06, -0.03), (0.36, only, 0.4), voxel)
    p = g.p
    ropes = [((0, y, 0.1), (lean, 1, 0), 0.4) for y, lean in ropes]
    seam = p[..., 0] - 0.05 - 0.05 * np.sin(p[..., 1] * 4 + seed) - 0.012 * clay.noise3(p * 9, seed)
    d = body(p, joints, 0.085) - slack(p, ropes, (0, 1, 0), seed, loose=0.034, seam=np.where(p[..., 2] > 0.1, seam, -1))
    d = sleeve(p, d, (0, 0.8, 0.09), (0.1, 1, -0.15), 0.1, 0.04, seed)
    cloth = g.mesh(d, M(slot))
    if only < 0.9:
        drop_faces(cloth, lambda c, n: c[:, 1] > only - 0.012)
    s = Folds(cloth)
    parts = []
    for c, n, _ in ropes:
        parts.append(cord_round(s, c, n))
    cloth = uv_box(grimed(clay.reduce(clay.crumbs(cloth, 0.1), triangles * (0.45 if only < 0.9 else 1), angle=65), g, d, 0.016, 1.5))
    return gather([bloodied(cloth, blood(*marks)), *parts])


def cart():
    """Hand cart of the dead, left with its load."""
    random.seed("cart")
    wood, dark, iron = "oldwood.rot", "oldwood.dark", M("rust.dark")
    parts = []
    axle, ax, floor = 0.475, 0.16, 0.565
    for s in (-1, 1):
        o = wheel(lost=(3, 4) if s > 0 else (8,))
        f.place(o, rot=(0, 17 * s + 40, 0))
        parts.append(f.place(o, (ax, s * 0.52, axle), (s * 1.6, 0, rand(-1, 1))))
    parts.append(uv_box(f.cylinder(iron, 0.017, 1.32, (ax, 0.66, axle), (90, 0, 0), 7)))
    parts.append(beam(M(dark), (0.085, 0.86, 0.075), (ax, 0, axle + 0.035), b=0.006))
    # Two poles carry the floor and run out as shafts.
    for s in (-1, 1):
        pts = [Vector((0.93, s * 0.33, floor - 0.045)), Vector((0.2, s * 0.335, floor - 0.043)), Vector((-0.6, s * 0.33, floor - 0.045)), Vector((-0.95, s * 0.285, floor - 0.02)), Vector((-1.27, s * 0.262, floor + 0.03))]
        parts.append(f.tube(M("wood.shaft"), pts, 0.031, 8, radii=[0.034, 0.036, 0.034, 0.026, 0.0205]))
        leg = beam(M(dark), (0.045, 0.045, 0.53), (-0.63, s * 0.3, 0.262), (s * 3, 5, 0), b=0.005, tone=0.3)
        parts.append(leg)
    parts.append(f.tube(M("wood.shaft"), [(-1.2, -0.31, floor + 0.022), (-1.2, 0.31, floor + 0.022)], 0.0185, 8))
    parts.append(beam(M(dark), (0.035, 0.62, 0.05), (-0.63, 0, 0.3), b=0.004))
    for x in (-0.52, 0.52, 0.86):
        parts.append(beam(M(dark), (0.06, 0.8, 0.045), (x, 0, floor - 0.02), b=0.005, tone=0.3))
    y = -0.4
    while y < 0.36:
        w = min(rand(0.11, 0.165), 0.4 - y)
        x0, x1 = -0.62 + rand(-0.02, 0.03), 0.94 + rand(-0.05, 0.04)
        o = beam(M(wood), (x1 - x0, w - 0.009, 0.021), ((x0 + x1) / 2, y + w / 2, floor + 0.013), (rand(-0.8, 0.8), rand(-0.3, 0.3), 0), b=0.003, warp=0.007, cuts=2, tone=0.45)
        parts.append(snapped(o, 1, 0.03) if random.random() < 0.35 else o)
        y += w
    # Racks: slats leaning outward, a rail on top; the left one gave way.
    for s in (-1, 1):
        for k in range(6):
            x = -0.55 + 0.285 * k
            if s < 0 and k in (3, 4):
                if k == 3:
                    parts.append(snapped(beam(M(wood), (0.036, 0.022, 0.15), (x, s * 0.42, floor + 0.075), (0, 0, 0), b=0.003, tone=0.4), 1, 0.03, axis=2))
                continue
            parts.append(beam(M(wood), (0.036, 0.022, 0.33), (x + rand(-0.01, 0.01), s * 0.445, floor + 0.15), (-s * 10, rand(-2, 2), 0), b=0, tone=0.4))
        if s > 0:
            parts.append(beam(M(wood), (1.56, 0.03, 0.055), (0.16, s * 0.468, floor + 0.3), (-s * 10, 0.6, 0), b=0.005, warp=0.012, cuts=4))
        else:
            o = beam(M(wood), (0.92, 0.03, 0.055), b=0.005, warp=0.012, cuts=3)
            parts.append(f.place(snapped(o, 1, 0.09), (-0.16, s * 0.468, floor + 0.29), (10, -1.2, 0)))
            o = beam(M(wood), (0.6, 0.03, 0.055), b=0.005, warp=0.012, cuts=2)
            parts.append(f.place(snapped(o, -1, 0.09), (0.68, s * 0.56, floor + 0.13), (24, 25, -6)))
    frame = gather(parts)
    soak(frame, lambda c: 0.8 * max(0, 0.9 - c.z / 0.45 + 0.6 * noise.noise(c * 5)) + 0.55 * max(0, noise.noise(c * 2.6)))
    first = wrapped(LYING, 5.0, "burlap.shroud", 1000, ((0.565, 0.05), (0.02, -0.08), (-0.52, 0.1)), ((0.02, 0.68, 0.22, 0.1, 0.85), (-0.05, 0.27, 0.24, 0.14, 0.7), (0.1, -0.3, 0.1, 0.1, 0.5)))
    f.place(first, rot=(2, 0, 90))
    f.place(first, (0.17, -0.185, floor + 0.022))
    twist = dict(LYING, front=(0.35, 0, 0.94), front2=(0.55, 0, 0.83), knee=((-0.05, -0.45, 0.15), (0.1, -0.44, 0.1)), ankle=((-0.08, -0.8, 0.1), (0.03, -0.79, 0.05)), toe=((-0.02, -0.86, 0.2), (0.1, -0.85, 0.14)), hand=((0.03, 0.2, 0.235), (0.2, 0.1, 0.12)))
    second = wrapped(twist, 11.0, "linen.shroud", 1050, ((0.56, -0.08), (-0.05, 0.12), (-0.64, 0.0)), ((-0.03, 0.66, 0.2, 0.12, 0.9), (0.08, 0.2, 0.22, 0.15, 0.75), (0.16, 0.45, 0.1, 0.12, 0.6)))
    f.place(second, rot=(-3, 13, 96))
    f.place(second, (0.23, 0.14, floor + 0.1))
    # An arm fell out over the rack.
    arm = hand(-1, 0.55, "flesh.dead", 420, 0.34)
    f.place(arm, rot=(0, -24, 0))
    f.place(arm, rot=(0, 0, 118))
    f.place(arm, (-0.33, 0.535, floor + 0.05))
    bloodied(arm, blood((-0.3, 0.58, floor - 0.12, 0.07, 0.6)))
    return done(gather([frame, first, second, arm]), "cart", ao=0.3, samples=32, least=0.08)


PROPS = {
    "grave-open": grave_open,
    "dirt-mound": dirt_mound,
    "coffin-a": coffin_a,
    "coffin-b": coffin_b,
    "shovel": shovel,
    "cart": cart,
    "planks": panel,
    "trapdoor": trapdoor,
    "hatch": hatch,
}
