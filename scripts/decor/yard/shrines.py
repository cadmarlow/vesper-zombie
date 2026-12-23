# The three monuments of the churchyard: a plague cross on its steps, a chest
# tomb opened from the inside, the chapel of a family that is gone.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from craft import M, TAU, Skin, close, done, drop_faces, engrave, grimed, hollow, lichen, moss, rand, rectangle, seen_from, skirt, soak, tuft
from graves import Weather, axes, crusts, lancet, roll, slab, step
from outside import plate
from plants import Tubes
from portal import saint, weather
from railings import curl, rod, spear
from joinery import scroll
from stone import Arch, arch_loft, bond, build, crocket, gather, loft, masonry, moulding, pile, tint_faces, uv_box

NEEDS = ("graves", "plants", "railings", "fabric")
BORROWS = ("joinery", "outside", "portal")


def dressed(box, seed, slot, triangles=74, tread=0.0, loose=0.007):
    """Old dressed block (x0, x1, y0, y1, z0, z1) sculpted on its own, so that
    its joints stay open: arrises rubbed round, corners knocked off. tread:
    how deep feet and knees have hollowed its top."""
    rng = random.Random(seed)
    x0, x1, y0, y1, z0, z1 = box
    half = np.array(((x1 - x0) / 2 - 0.005, (y1 - y0) / 2 - 0.005, (z1 - z0) / 2), dtype=np.float32)
    g = clay.Grid(tuple(-half - 0.02), tuple(half + 0.02), 0.0135)
    p = g.p
    d = clay.slabbox(p, (0, 0, 0), tuple(half), 0.014)
    d = close(d, p, 0.05, lambda q: 0.012 * clay.fbm(q * 6 + seed, 3, seed) + 0.006 * np.maximum(0, clay.noise3(q * 26, seed + 3)))
    for _ in range(3):
        # Bites along the upper arrises, where carts and frost get hold.
        c = [rng.uniform(-1, 1) * half[0], rng.uniform(-1, 1) * half[1], half[2]]
        k = rng.randrange(2)
        c[k] = math.copysign(half[k], c[k])
        r = rng.uniform(0.02, 0.075)
        d = np.maximum(d, -(clay.blob(p, c, (r * 1.4, r, r * 0.8), (0, 0, rng.uniform(0, 90))) + r * 0.4 * clay.fbm(p * 14, 2, seed + r * 90)))
    if tread:
        d = np.maximum(d, p[..., 2] - half[2] + tread * np.exp(-(((p[..., 0] + (x0 + x1) / 2) / 0.3) ** 2)))
    ob = g.mesh(d, M(slot))
    drop_faces(ob, lambda c, n: (c[:, 2] < -half[2] + 0.02) & (n[:, 2] < -0.8))
    uv_box(tint_faces(clay.reduce(ob, triangles, angle=42), rng.random() * 0.35))
    return f.place(ob, ((x0 + x1) / 2 + rng.uniform(-loose, loose), (y0 + y1) / 2 + rng.uniform(-loose, loose), (z0 + z1) / 2 + rng.uniform(-1.4, 0.3) * loose),
                   tuple(rng.gauss(0, 0.7) for _ in range(3)))


def ring(half, z0, z1, wide, seed):
    """Square course of a flight of steps, cut in blocks."""
    rng = random.Random(seed)
    a, b = half, half - wide
    u, v = rng.uniform(-0.2, 0.2) * a, rng.uniform(-0.2, 0.2) * a
    return [(-a, u, -a, -b, z0, z1), (u, a, -a, -b, z0, z1), (-a, -v, b, a, z0, z1), (-v, a, b, a, z0, z1),
            (-a, -b, -b, v, z0, z1), (-a, -b, v, b, z0, z1), (b, a, -b, -u, z0, z1), (b, a, -u, b, z0, z1)]


# ---------------------------------------------------------------- plague cross
def crucified(p, d, at, s):
    """Christ of a village carver, features long gone. at: where the arms
    cross; s: height of the body."""
    q = (p - np.asarray(at, dtype=np.float32)) / s
    near = (np.abs(q[..., 0]) < 0.62) & (q[..., 2] > -1.05) & (q[..., 2] < 0.3) & (q[..., 1] < 0.12)
    q = q[near]
    b = clay.limb(q, (0, -0.13, -0.07), (0.012, -0.135, -0.33), 0.092, 0.066)
    b = clay.smin(b, clay.blob(q, (0, -0.155, -0.13), (0.1, 0.07, 0.1)), 0.03)
    # Starved ribs over a hollow belly.
    b = b + 0.007 * np.cos(q[:, 2] * 120) * np.exp(-((q[:, 2] + 0.15) / 0.07) ** 2) + 0.016 * np.exp(-((q[:, 2] + 0.27) / 0.045) ** 2) * (np.abs(q[:, 0]) < 0.07)
    b = clay.smin(b, clay.blob(q, (0.012, -0.135, -0.4), (0.098, 0.078, 0.085)), 0.025)
    b = clay.smin(b, clay.limb(q, (0.095, -0.14, -0.4), (0.13, -0.115, -0.53), 0.032, 0.042), 0.02)
    for e in (-1, 1):
        shoulder, elbow, hand = (e * 0.1, -0.115, -0.045), (e * 0.27, -0.12, 0.02), (e * 0.46, -0.09, 0.075)
        b = clay.smin(b, clay.limb(q, shoulder, elbow, 0.037, 0.028), 0.025)
        b = clay.smin(b, clay.limb(q, elbow, hand, 0.028, 0.02), 0.012)
        b = clay.smin(b, clay.blob(q, (e * 0.5, -0.095, 0.085), (0.035, 0.018, 0.022)), 0.012)
        knee, foot = (e * 0.026 + 0.035, -0.2, -0.63), (e * 0.012, -0.125, -0.86)
        b = clay.smin(b, clay.limb(q, (e * 0.05, -0.135, -0.43), knee, 0.056, 0.042), 0.02)
        b = clay.smin(b, clay.limb(q, knee, foot, 0.038, 0.027), 0.012)
    b = clay.smin(b, clay.limb(q, (0.0, -0.135, -0.88), (0.004, -0.185, -0.95), 0.03, 0.026), 0.015)
    # The head hangs on the right shoulder under a rope of thorns.
    b = clay.smin(b, clay.limb(q, (0, -0.125, -0.03), (-0.03, -0.165, 0.045), 0.04, 0.034), 0.02)
    b = clay.smin(b, clay.blob(q, (-0.045, -0.19, 0.075), (0.052, 0.06, 0.072), (16, -22, 0)), 0.018)
    b = clay.smin(b, clay.limb(q, (-0.05, -0.225, 0.02), (-0.045, -0.225, -0.01), 0.024, 0.014), 0.018)
    t = q - np.array((-0.05, -0.185, 0.11), dtype=np.float32)
    t = np.stack([t[:, 0] * 0.93 - t[:, 2] * 0.37, t[:, 1], t[:, 0] * 0.37 + t[:, 2] * 0.93], -1)
    b = clay.smin(b, np.hypot(np.hypot(t[:, 0], t[:, 1]) - 0.056, t[:, 2]) - 0.017 + 0.005 * np.sin(np.arctan2(t[:, 1], t[:, 0]) * 11), 0.008)
    d[near] = clay.smin(d[near], b * s, 0.008)
    return d


def cross_stone():
    """Cross of a plague year: its shaft is cut like a lopped trunk, whose
    stubs stand for the swellings of the sick."""
    random.seed("cross-stone")
    slot, top, cz = "limestone.shrine", 2.4, 2.02
    # Steps, hollowed by the knees of two hundred years.
    steps = [dressed(q, 3 + k, slot, tread=0.022 if q[3] < 0 else 0) for k, q in enumerate(ring(0.78, -0.12, 0.17, 0.4, 3))]
    steps += [dressed(q, 23 + k, slot, tread=0.018 if q[3] < 0 else 0) for k, q in enumerate(ring(0.55, 0.1, 0.345, 0.32, 5))]
    steps += [dressed(q, 43 + k, slot, 110) for k, q in enumerate(((-0.34, 0.02, -0.34, 0.34, 0.3, 0.52), (0.02, 0.34, -0.34, 0.34, 0.3, 0.52)))]
    base = gather(steps)
    # Moss creeps along the joints and up the shady side.
    g = clay.Grid((-0.84, -0.84, -0.1), (0.84, 0.84, 0.6), 0.0142)
    d = np.minimum.reduce([clay.slabbox(g.p, (0, 0, z1 - 0.2), (r, r, 0.2), 0.02) for r, z1 in ((0.775, 0.166), (0.545, 0.34), (0.335, 0.516))])
    d = close(d, g.p, 0.04, lambda q: 0.006 * clay.fbm(q * 9, 2, 5))
    inner = lambda q: np.minimum.reduce([np.abs(np.maximum(np.abs(q[:, 0]), np.abs(q[:, 1])) - r) + 3.0 * np.clip(q[:, 2] - z - 0.05, 0, 1) for r, z in ((0.55, 0.17), (0.34, 0.345))])
    step_moss = moss(g, d, lambda q: 0.1 + 0.6 * np.clip(q[:, 1] * 1.1 + 0.2, 0, 1) + 0.75 * np.exp(-(inner(q) / 0.05) ** 2) + 0.5 * (q[:, 2] < 0.05), 0.014, 460, seed=3.0, floor=-0.03)

    g = clay.Grid((-0.5, -0.25, 0.47), (0.5, 0.25, top + 0.03), 0.0082)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    die = clay.slabbox(p, (0, 0, 0.72), (0.17, 0.17, 0.2), 0.012)
    for half, z0, z1 in ((0.215, 0.5, 0.58), (0.192, 0.57, 0.625), (0.19, 0.87, 0.905), (0.215, 0.9, 0.955)):
        die = np.minimum(die, clay.slabbox(p, (0, 0, (z0 + z1) / 2), (half, half, (z1 - z0) / 2), 0.014))
    slope = np.maximum((np.maximum(np.abs(x), np.abs(y)) - 0.2) * 0.62 + (z - 0.955) * 0.78, 0.94 - z)
    die = clay.smin(die, slope, 0.012)
    # Trunk, arms and the stubs of their branches.
    wide = np.interp(z, [0.95, 1.02, 1.5, top], [0.092, 0.078, 0.07, 0.058])
    trunk = np.maximum(clay.smax(np.abs(x) - wide, np.abs(y) - wide * 0.9, 0.05), np.maximum(0.93 - z, z - top + 0.02))
    span = 0.4
    arms = np.maximum(clay.smax(np.abs(z - cz) - 0.06, np.abs(y) - 0.055, 0.045), np.abs(x) - span)
    wood = clay.smin(trunk, arms, 0.03)
    rng = random.Random(11)
    stubs = [((0, zz), (s, 0.75)) for zz, s in ((1.1, -1), (1.21, 1), (1.34, -1), (1.45, 1), (1.62, -1), (1.76, 1))]
    stubs += [((s * xx, cz), (s * 0.7, u)) for s in (-1, 1) for xx, u in ((0.24, 1), (0.32, -1))] + [((0, 2.2), (-1, 0.75)), ((0, 2.27), (1, 0.75))]
    for (sx, sz), (ux, uz) in stubs:
        u = Vector((ux, uz)).normalized()
        a, b = (sx, 0, sz), (sx + u.x * 0.118, rng.uniform(-0.02, 0.02), sz + u.y * 0.118)
        cut = (x - b[0]) * u.x + (z - b[2]) * u.y
        wood = clay.smin(wood, np.maximum(clay.limb(p, a, b, 0.036, 0.034), cut + 0.012), 0.014)
    for (ex, ez), (ux, uz) in (((0, top - 0.035), (0, 1)), ((-span, cz), (-1, 0))):
        wood = clay.smin(wood, clay.ball(p, (ex, 0, ez), 0.068), 0.02)
    # One end snapped off; the hand nailed there went with it.
    snap = np.where(z > cz - 0.25, (x * 0.96 - (z - cz) * 0.28 - 0.355) + 0.02 * clay.fbm(p * 22, 2, 8) * (np.abs(x - 0.36) < 0.12), -1)
    wood = np.maximum(wood, snap)
    d = clay.smin(die, wood, 0.01)
    d = crucified(p, d, (0, 0.022, cz - 0.03), 0.74)
    d = np.maximum(d, snap - 0.007)
    d = close(d, p, 0.03, lambda q: 0.0052 * clay.fbm(q * 13, 3, 4) + 0.0035 * np.maximum(0, clay.noise3(q * 40, 7)))
    # The rain eats what faces the sky.
    d = close(d, p, 0.02, lambda q: 0.006 * np.maximum(0, clay.fbm(q * (30, 30, 5), 2, 12)))
    ob = g.mesh(d, M(slot))
    drop_faces(ob, lambda c, n: (c[:, 2] < 0.5) & (n[:, 2] < -0.5))
    clay.crumbs(ob, 0.05)
    figure = f.copy(ob)
    body = lambda c: np.maximum.reduce([c[:, 1] + 0.035, np.abs(c[:, 0]) - 0.37, np.abs(c[:, 2] - 1.7) - 0.46])
    drop_faces(figure, lambda c, n: body(c) > 0)
    drop_faces(ob, lambda c, n: body(c) < -0.008)
    ob = uv_box(f.join([grimed(clay.reduce(ob, 1400, angle=52), g, d, much=1.3), grimed(clay.reduce(figure, 1500, angle=70), g, d, 0.014, 2.0)], "cross"))
    skin = Skin(ob)
    gone = lambda x_, z_: 0.55 * max(0, noise.noise(Vector((x_ * 9, z_ * 9, 3.3))) + 0.25)
    text = [("A PESTE", 0.045, 0, 0.795), ("LIBERA NOS", 0.034, 0, 0.735), ("DOMINE", 0.045, 0, 0.67), ("1722", 0.034, 0, 0.632)]
    ob = gather([ob, engrave(skin, text, M(slot), gone), base])
    soak(ob, lambda c: 0.85 * min(1, max(0, 1.05 - c.z / 0.5 + 0.7 * noise.noise(c * 4))) + 0.6 * max(0, noise.noise(Vector((c.x * 14, c.y * 9, c.z * 0.9))) + 0.12 + 0.2 * (c.y > 0.03)))
    skin = Skin(ob)
    green = moss(g, d, lambda q: np.clip((q[:, 1] + 0.01) / 0.1, -0.4, 0.55) + 0.45 * (np.abs(q[:, 2] - 0.96) < 0.05) + 0.4 * (q[:, 2] > cz + 0.03), 0.008, 330, seed=8.0, floor=0.5)
    dots = [((rand(-0.7, 0.7), rand(-0.7, 0.3), 3.0), (0, 0, -1), rand(0.012, 0.05)) for _ in range(16)]
    ob = gather([ob, step_moss, green, lichen(skin, dots), *crusts(skin, (-0.3, 0.3), (0.6, 2.3), 13, 9, 5),
                 skirt(rectangle(1.55, 1.55, 0.2), 0.1, 0.05, seed=5.0, deep=0.08),
                 tuft(12, 0.08, 0.36, (-0.72, -0.86)), tuft(9, 0.06, 0.3, (0.6, -0.84)), tuft(8, 0.05, 0.28, (0.9, 0.3)), tuft(7, 0.05, 0.2, (-0.55, -0.62)),
                 tuft(9, 0.08, 0.34, (-0.88, 0.4))])
    return done(ob, "cross-stone", ao=0.4, samples=32, wear=0.45, dirt=1.7)


# ------------------------------------------------------------------ chest tomb
def arcade(w, h, bays, slot, triangles, seed, thick=0.12, figures=True):
    """Side of a tomb: mourners walking under a row of arches, facing -Y."""
    g = clay.Grid((-w / 2 - 0.01, -thick / 2 - 0.05, -0.01), (w / 2 + 0.01, thick / 2 + 0.02, h + 0.01), 0.0078)
    X, Z = axes(g)
    p = g.p
    pitch = w / bays
    U = (X + w / 2) % pitch - pitch / 2
    half = pitch / 2 - 0.026
    spring, rise = h * 0.6, half * 1.25
    niche = np.maximum(lancet(U, Z, half, rise, spring), 0.035 - Z)
    # Cusps: the arch is cut into three lobes.
    lobes = np.minimum.reduce([np.hypot(U, Z - spring - rise * 0.42) - half * 0.52, np.hypot(np.abs(U) - half * 0.5, Z - spring + half * 0.05) - half * 0.55,
                               np.maximum(np.abs(U) - half * 0.86, Z - spring + half * 0.1)])
    void = np.maximum(niche, lobes)
    weather_ = Weather(g, seed, 0.3, 0.007, salt=0.5)
    relief = weather_.relief - 0.058 * step(-void, 0.012) - 0.014 * step(-niche, 0.008) + roll(np.maximum(lancet(U, Z, half, rise, spring), -Z), 0.012, 0.012, 0.01)
    shape = np.maximum(np.abs(X) - w / 2, np.abs(Z - h / 2) - h / 2)
    d = slab(g, shape, thick / 2, relief, 0.008)
    if figures:
        rng = random.Random(seed)
        for k in range(bays):
            if rng.random() < 0.12:
                continue
            x = (k + 0.5) * pitch - w / 2
            d = saint(p, d, (x, -thick / 2 + 0.03, 0.035), h * 0.72, seed + k * 3.7, headless=rng.random() < 0.45, halo=False, turn=rng.uniform(-16, 16), blend=0.01)
    d = weather(p, d, 0.005, seed + 2)
    ob = g.mesh(d, M(slot))
    drop_faces(ob, lambda c, n: (c[:, 1] > thick / 2 - 0.004) & (n[:, 1] > 0.9))
    clay.crumbs(ob, 0.04)
    return uv_box(grimed(clay.reduce(ob, triangles, angle=62), g, d, 0.014, 1.8))


def processional(slot, head):
    """Wheel cross of an abbot, in relief on the lid. head: the half with the
    wheel; the staff alone runs over the other one."""
    y, z, out = 0.5, 0.112, []
    tablet = lambda outline, h: uv_box(f.shade(f.apply(f.bevel(f.place(f.prism(M(slot), outline, 2 * h, b=0), rot=(-90, 0, 0)), 0.008, 1)), 30))
    if head:
        out.append(uv_box(f.lathe(M(slot), [(0.2, -0.01), (0.206, 0.013), (0.217, 0.02), (0.236, 0.02), (0.247, 0.013), (0.253, -0.01)], 26, (0, y, z), smooth=30)))
        out.append(uv_box(f.lathe(M(slot), [(0, 0.03), (0.03, 0.027), (0.052, 0.013), (0.055, -0.01)], 12, (0, y, z), smooth=40)))
        for k in range(4):
            reach = 0.33 if k != 2 else 0.24
            arm = tablet([(-0.022, 0.03), (0.022, 0.03), (0.03, 0.2), (0.072, reach), (0.03, reach - 0.022), (0, reach + 0.012), (-0.03, reach - 0.022), (-0.072, reach), (-0.03, 0.2)], 0.018)
            out.append(f.place(f.place(arm, rot=(0, 0, 90 * k)), (0, y, z)))
        out.append(f.place(tablet([(-0.024, -0.62), (0.024, -0.6), (0.024, -0.24), (-0.024, -0.24)], 0.016), (0, y, z)))
    else:
        out.append(f.place(tablet([(-0.024, -0.86), (0, -0.92), (0.024, -0.86), (0.024, -0.72), (-0.024, -0.735)], 0.016), (0, y, z)))
        # An open book under it: he taught.
        for e in (-1, 1):
            leaf = tablet([(e * 0.004, -1.12), (e * 0.15, -1.14), (e * 0.15, -0.95), (e * 0.004, -0.93)][::e], 0.014)
            out.append(f.place(f.place(leaf, rot=(0, 0, 0)), (0, y - 0.24, z)))
    for o in out:
        f.rough(o, 0.0035, 22, 5.0)
    return out


def rubble(slot, count, at):
    """Splinters of a broken slab. at: x, y, reach x, reach y."""
    out = []
    for _ in range(count):
        s = rand(0.02, 0.06) * (1.6 if random.random() < 0.2 else 1)
        o = f.box(M(slot), (s * rand(0.8, 1.7), s * rand(0.7, 1.2), s * rand(0.4, 0.8)), b=0)
        for v in o.data.vertices:
            v.co *= rand(0.65, 1.15)
        f.shade(o, 20)
        f.place(uv_box(tint_faces(o, rand(0, 0.4))), rot=(rand(-20, 20), rand(-20, 20), rand(0, 360)))
        out.append(f.place(o, (at[0] + rand(-1, 1) * at[2], at[1] + rand(-1, 1) * at[3], s * 0.1)))
    return out


def tomb_chest():
    """Chest tomb of an abbot. The lid was not moved by thieves."""
    random.seed("tomb-chest")
    slot, W, L = "limestone.ledger", 0.9, 1.98
    z0, h = 0.14, 0.5
    parts = []
    for turn, w, off, n, tris in ((0, W, L / 2, 2, 430), (180, W, L / 2, 2, 430), (90, L - 0.1, W / 2, 5, 1000), (-90, L - 0.1, W / 2, 5, 1000)):
        o = arcade(w, h, n, slot, tris, 3.0 + turn / 37)
        f.place(o, (0, -off + 0.06, z0))
        parts.append(f.place(o, rot=(0, 0, turn)))
    g = clay.Grid((-0.56, -1.12, -0.09), (0.56, 1.12, 0.19), 0.0135)
    foot = clay.slabbox(g.p, (0, 0, 0.0), (W / 2 + 0.07, L / 2 + 0.07, 0.085), 0.012)
    foot = np.minimum(foot, clay.slabbox(g.p, (0, 0, 0.1), (W / 2 + 0.03, L / 2 + 0.03, 0.055), 0.02))
    foot = close(foot, g.p, 0.04, lambda q: 0.012 * clay.fbm(q * 7, 3, 4))
    plinth = g.mesh(foot, M(slot))
    drop_faces(plinth, lambda c, n: (c[:, 2] < -0.05) | ((np.abs(c[:, 0]) < W / 2 - 0.1) & (np.abs(c[:, 1]) < L / 2 - 0.1)))
    parts.append(uv_box(clay.reduce(clay.crumbs(plinth, 0.05), 420, angle=50)))
    # Nothing to see inside, and that is the trouble.
    x, y, zt = W / 2 - 0.1, L / 2 - 0.1, z0 + h
    hole = build([(-x, -y, 0.2), (x, -y, 0.2), (x, y, 0.2), (-x, y, 0.2), (-x, -y, zt - 0.12), (x, -y, zt - 0.12), (x, y, zt - 0.12), (-x, y, zt - 0.12)],
                 [[0, 1, 2, 3], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], M("steel.pit"))
    parts.append(hollow(hole))
    inner = build([(-x, -y, zt - 0.12), (x, -y, zt - 0.12), (x, y, zt - 0.12), (-x, y, zt - 0.12), (-x, -y, zt - 0.01), (x, -y, zt - 0.01), (x, y, zt - 0.01), (-x, y, zt - 0.01)],
                  [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], M(slot), tone=[0.6] * 4)
    parts.append(uv_box(seen_from(inner, (0, 0, 2))))

    # Lid: a bevelled slab with a processional cross, cracked across.
    g = clay.Grid((-0.56, -1.12, -0.02), (0.56, 1.12, 0.16), 0.0105)
    p = g.p
    X, Y, Z = p[..., 0], p[..., 1], p[..., 2]
    a, b = W / 2 + 0.045, L / 2 + 0.045
    lid = clay.slabbox(p, (0, 0, 0.06), (a, b, 0.056), 0.01)
    edge = np.minimum(a - np.abs(X), b - np.abs(Y))
    lid = np.maximum(lid, (Z - 0.075 - edge * 0.75) * 0.8)
    lid = close(lid, p, 0.03, lambda q: 0.006 * clay.fbm(q * 9, 3, 6) + 0.003 * np.maximum(0, clay.noise3(q * 34, 7)))
    for c, r in (((-0.49, -0.95, 0.09), 0.1), ((0.5, 0.35, 0.08), 0.07), ((-0.5, 0.62, 0.02), 0.09)):
        lid = np.maximum(lid, -(clay.blob(p, c, (r, r * 1.3, r * 0.8), (20, 10, 30)) + 0.02 * clay.fbm(p * 18, 2, r * 50)))
    line = Y + 0.23 + 0.35 * X + 0.05 * clay.fbm(np.stack([X * 5, 0 * X, 0 * X + 2.0], -1), 3, 2)
    broken = []  # head, foot
    for s in (1, -1):
        half = np.maximum(lid, -s * line + 0.002 + 0.006 * np.abs(clay.noise3(p * 40, 3)))
        o = g.mesh(half, M(slot))
        o = uv_box(clay.reduce(clay.crumbs(o, 0.06), 640 if s > 0 else 420, angle=58))
        o = gather([o, *processional(slot, s > 0)])
        skin = Skin(o)
        above = lambda x_, y_: skin.cast((x_, y_, 1), (0, 0, -1))
        # Nails that wanted out: they went over the edge and dragged.
        rakes = []
        for cx, cy, turn_, n in ((-0.36, 0.22, 187, 4), (0.36, 0.02, 15, 5), (-0.2, -0.33, 100, 4), (0.18, -0.36, 80, 4)):
            u = Vector((math.cos(math.radians(turn_)), math.sin(math.radians(turn_))))
            for k in range(n):
                q = Vector((cx, cy)) + Vector((-u.y, u.x)) * (k - n / 2) * 0.021
                long_ = rand(0.09, 0.2)
                rakes.append(([tuple(q - u * long_ * i / 6 + Vector((-u.y, u.x)) * 0.006 * math.sin(i + k)) for i in range(7)], rand(0.0022, 0.0042)))
        broken.append(gather([o, engrave(skin, [], M("limestone.black"), cut=above, rakes=rakes)]))
    # The foot half only turned a little; the head half was thrown off and
    # leans against the side, face to the sky.
    f.place(broken[1], (0, 0.6, 0))
    f.place(broken[1], rot=(0, 0, 5))
    parts.append(f.place(broken[1], (0.02, -0.63, zt + 0.004)))
    f.place(broken[0], (0.495, -0.42, 0))
    f.place(broken[0], rot=(0, -49, -7))
    parts.append(f.place(broken[0], (-W / 2 - 0.5, 0.36, -0.005)))
    parts += rubble(slot, 9, (-0.75, -0.2, 0.3, 0.32))
    ob = gather(parts)
    soak(ob, lambda c: 0.8 * min(1, max(0, 1.0 - c.z / 0.3 + 0.7 * noise.noise(c * 5))) + 0.45 * max(0, noise.noise(Vector((c.x * 6, c.y * 6, c.z * 2))) + 0.1))
    skin = Skin(ob)
    spots = [((rand(-0.7, 0.35), rand(-1, 1), 2.0), (0, 0, -1), rand(0.01, 0.036)) for _ in range(18)]
    dust = [((-3, rand(-0.9, 0.9), rand(0.15, 0.6)), (1, 0, 0), rand(0.008, 0.026)) for _ in range(10)]
    ob = gather([ob, lichen(skin, spots), lichen(skin, dust), lichen(skin, spots[::3], "bone.crust"),
                 skirt(rectangle(2 * W / 2 + 0.16, L + 0.16, 0.2), 0.05, 0.03, seed=9.0, deep=0.08)])
    return done(ob, "tomb-chest", ao=0.35, samples=40, wear=0.45, dirt=1.7)


# ------------------------------------------------------------- funerary chapel
def pinnacle(at, base, high, slot, broken=False):
    """Little spire on a buttress, with a bud on each arris."""
    x, y = at
    out = []
    r = 0.165
    out.append(uv_box(f.lathe(M(slot), [(r * 1.5, 0), (r * 1.62, 0.03), (r * 1.62, 0.07), (r * 1.2, 0.12), (r * 1.12, 0.12)], 4, smooth=25)))
    if broken:
        stub = f.lathe(M(slot), [(r * 1.12, 0.11), (r * 0.92, 0.3), (0.0, 0.33)], 4, smooth=25)
        for v in stub.data.vertices:
            if v.co.z > 0.25:
                v.co += Vector((rand(-0.03, 0.03), rand(-0.03, 0.03), rand(-0.1, 0.05)))
        out.append(uv_box(stub))
    else:
        out.append(uv_box(f.lathe(M(slot), [(r * 1.12, 0.11), (r * 0.13, high - 0.07), (r * 0.42, high - 0.05), (r * 0.5, high - 0.01), (r * 0.2, high + 0.05), (0, high + 0.08)], 4, smooth=25)))
        for k in range(4):
            for z, w in ((0.22, 0.07), (0.46, 0.058)):
                b = 90 * k
                reach = r * 1.12 * (1 - (z - 0.11) / (high - 0.18) * 0.88)
                out.append(crocket(M(slot), b, reach * 0.96, z, z + 0.07, w * 0.7, 0.05, bud=False, stations=4))
    ob = gather(out)
    f.place(ob, rot=(0, 0, 45))
    return f.place(tint_faces(ob, rand(0.05, 0.3)), (x, y, base))


def worn_head(slot, seed):
    """Weeper at the end of a hood mould: a veil, two hollows, no face left."""
    g = clay.Grid((-0.09, -0.14, -0.12), (0.09, 0.03, 0.1), 0.0085)
    d = clay.blob(g.p, (0, -0.045, 0), (0.058, 0.068, 0.082))
    d = clay.smin(d, clay.blob(g.p, (0, -0.02, -0.03), (0.078, 0.05, 0.085)), 0.02)
    for e in (-1, 1):
        d = clay.smax(d, -clay.ball(g.p, (e * 0.024, -0.108, 0.012), 0.017), 0.012)
    d = clay.smax(d, -clay.blob(g.p, (0, -0.112, -0.04), (0.016, 0.014, 0.02)), 0.01)
    d = d + 0.006 * clay.fbm(g.p * 20, 2, seed * 7.0)
    return uv_box(grimed(clay.reduce(g.mesh(d, M(slot)), 130, angle=70), g, d, 0.014, 2.0))


def mausoleum():
    """Chapel of a family: steep stone roof, black door, the gate left ajar."""
    random.seed("mausoleum")
    slot = "limestone.wall"
    W, D, H, ridge = 1.32, 1.42, 2.02, 3.2
    front = -D
    parts = []
    # Socle and step.
    parts += pile(M(slot), 2 * W + 0.34, 2 * D + 0.34, -0.12, 0.2, course=(0.3, 0.34), length=(0.6, 1.0), b=0.02)
    parts += pile(M(slot), 1.5, 0.42, -0.12, 0.1, course=(0.2, 0.24), length=(0.7, 0.9), at=(0, front - 0.36), b=0.02)
    door = Arch(0.5, 0.6, 1.34)
    # The gables run up into the roof, or the moon would show between them.
    corner = lambda s: [(s * W, H + 0.07), (s * (W + 0.02), H + 0.07), (s * (W + 0.02), ridge + 0.09), (0.0, ridge + 0.09), (0.0, ridge + 0.05)]
    wall = masonry(M(slot), bond(-W, W, 0.2, ridge + 0.09, (0.26, 0.36), (0.42, 0.7)), y=front, holes=[door.outline(0.16, 0.2, 8), corner(-1), corner(1)], worn=0.12, chips=0.2, tone=0.4)
    parts.append(wall)
    back = masonry(M(slot), bond(-W, W, 0.2, ridge + 0.09, (0.44, 0.6), (0.8, 1.3)), y=D, back=True, holes=[corner(-1), corner(1)], worn=0.16, chips=0.08, tone=0.4)
    parts.append(back)
    for s in (-1, 1):
        # A slit of a window: the glass went long ago.
        slit = Arch(0.13, 0.24, 1.42)
        sides = [masonry(M(slot), bond(-D, D, 0.2, H, (0.32, 0.42), (0.55, 0.95)), y=-W, holes=[slit.outline(0.1, 0.82, 4)], worn=0.14, chips=0.2, tone=0.4)]
        splay = arch_loft(M(slot), slit, [(-0.02, -W + 0.22), (0.0, -W + 0.12), (0.09, -W + 0.0), (0.1, -W - 0.016), (0.13, -W - 0.016), (0.13, -W + 0.02)], base=0.82, stones=2, tone=0.3, jamb=0.3)
        sides.append(seen_from(splay, (0, -W - 2, 1.3)))
        shape = slit.outline(0.0, 0.82, 4)
        sides.append(hollow(seen_from(build([(x, -W + 0.2, z) for x, z in shape], [list(range(len(shape)))], M("steel.pit")), (0, -W - 2, 1.3))))
        sill = [(-W - 0.05, 0.74), (-W - 0.05, 0.78), (-W + 0.2, 0.86)]
        sides.append(moulding(M(slot), sill, -0.3, 0.3, stone=1.0))
        cornice = [(-W + 0.01, H - 0.2), (-W - 0.03, H - 0.17), (-W - 0.045, H - 0.12), (-W - 0.09, H - 0.08), (-W - 0.1, H - 0.02), (-W, H + 0.0)]
        sides.append(moulding(M(slot), cornice, -D, D, stone=0.8, tone=0.3))
        parts += [f.place(o, rot=(0, 0, 90 * s)) for o in sides]
    # Doorway: three orders of mouldings running down to the step.
    order = [(0.0, 0.2), (0.0, 0.05), (0.022, 0.03), (0.03, 0.05), (0.05, 0.055), (0.062, 0.02), (0.085, 0.008), (0.1, 0.03), (0.11, 0.028), (0.125, -0.012), (0.17, -0.022)]
    eye = (0, front - 3, 1.2)
    parts.append(seen_from(arch_loft(M(slot), door, [(u, front + y) for u, y in order], base=0.2, stones=5, tone=0.35, jamb=0.36), eye))
    hood = [(0.17, 0.02), (0.17, -0.06), (0.2, -0.085), (0.235, -0.075), (0.25, -0.03), (0.25, 0.02)]
    parts.append(seen_from(arch_loft(M(slot), door, [(u, front + y) for u, y in hood], stones=5, tone=0.3), eye))
    for s in (-1, 1):
        # The hood dies on two worn heads.
        parts.append(f.place(worn_head(slot, s), (s * 0.71, front, 1.33)))
    # What waits behind: a threshold, then nothing.
    black = [(x, z) for x, z in door.outline(0.03, 0.18, 8)]
    pit = build([(x, front + 0.62, z) for x, z in black], [list(range(len(black)))], M("steel.pit"))
    parts.append(hollow(seen_from(pit, eye)))
    tunnel = [[Vector((x, front + y, z)) for x, z in door.outline(0.012, 0.18, 8)] for y in (0.17, 0.64)]
    vault = loft(M("limestone.black"), tunnel, closed=False, smooth=40, tones=[0.65])
    parts.append(seen_from(vault, (0, front + 0.3, 1.2)))
    # Name of the family over the arch.
    gone = lambda x, z: 0.5 * max(0, noise.noise(Vector((x * 5, z * 5, 8.8))) + 0.2)
    tablet = plate(M("limestone.marble"), [(-0.52, 2.2), (0.52, 2.2), (0.52, 2.47), (-0.52, 2.47)], 0.07, [], 0.012, y=front - 0.02)
    parts.append(tablet)
    parts.append(engrave(Skin(tablet), [("FAMILLE", 0.066, 0, 2.375), ("DE MORTEVAL", 0.09, 0, 2.245)], M("limestone.marble"), gone))
    # Blind foil in the gable.
    foil = [[(cx + 0.075 * math.cos(TAU * k / 8), cz + 0.075 * math.sin(TAU * k / 8)) for k in range(8)] for cx, cz in ((0, 2.79), (-0.075, 2.66), (0.075, 2.66))]
    rose = plate(M(slot), [(0.2 * math.cos(TAU * k / 14), 2.7 + 0.2 * math.sin(TAU * k / 14)) for k in range(14)], 0.05, foil, 0.01, y=front - 0.015)
    parts.append(rose)
    disc_ = build([(0.17 * math.cos(TAU * k / 12), front - 0.004, 2.7 + 0.17 * math.sin(TAU * k / 12)) for k in range(12)], [list(range(12))], M("limestone.black"), tone=[0.7])
    parts.append(uv_box(seen_from(disc_, eye)))

    # Stone roof: courses that overlap, cut in lengths.
    n = 5
    run = math.hypot(W + 0.12, ridge - H + 0.06)
    lean = math.atan2(ridge - H + 0.1, W + 0.14)
    for s in (-1, 1):
        for k in range(n):
            a, b = k / n, (k + 1) / n
            low, high = run * (1 - a), run * (1 - b) - 0.05
            # Distance down the slope from the ridge, thickness above it.
            prof = [(low, -0.02), (low + 0.008, 0.045), (low - 0.02, 0.062), (high, 0.03)]
            points = [(-(t * math.cos(lean) + q * math.sin(lean)), ridge + 0.05 - t * math.sin(lean) + q * math.cos(lean)) for t, q in prof]
            course = moulding(M(slot), points, -D - 0.02, D + 0.02, stone=rand(0.5, 0.75), gap=0.012, tone=0.5, jitter=0.008, smooth=25)
            parts.append(f.place(course, rot=(0, 0, 90 * s)))
        # Coping of the gables, with crockets climbing it.
        for y in (front, D):
            face = -1 if y < 0 else 1
            for k in range(4):
                a, b = k / 4, (k + 1) / 4 - 0.012
                d = Vector((-s * math.cos(lean), 0, math.sin(lean)))
                o = Vector((s * (W + 0.17), y + face * 0.02, H - 0.05))
                block = uv_box(f.box(M(slot), ((b - a) * (run + 0.06), 0.2, 0.12), b=0.018, segments=1))
                f.place(block, rot=(0, -math.degrees(lean) * -s, 0))
                parts.append(tint_faces(f.place(block, o + d * (a + b) / 2 * (run + 0.06) + Vector((s * math.sin(lean), 0, math.cos(lean))) * 0.05), random.random() * 0.4))
                if face < 0 and 0 < k:
                    c = crocket(M(slot), 0 if s > 0 else 180, 0, 0, 0.13, 0.06, 0.07, stations=5)
                    parts.append(f.place(c, o + d * a * (run + 0.06) + Vector((s * math.sin(lean), 0, math.cos(lean))) * 0.1))
    ridge_ = uv_box(f.prism(M(slot), [(-0.1, 0), (-0.06, 0.09), (0.0, 0.12), (0.06, 0.09), (0.1, 0)], 2 * D + 0.1, (0, 0, ridge + 0.02), b=0))
    parts.append(ridge_)
    # Buttresses at the corners.
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
        at = (sx * (W + 0.02), sy * (D + 0.02))
        parts += pile(M(slot), 0.34, 0.34, 0.2, H + 0.02, course=(0.26, 0.4), length=(0.5, 0.6), at=at, b=0.016, chips=0.2, tone=0.4)
        if sy < 0 or sx > 0:
            parts.append(pinnacle(at, H + 0.02, 0.86, slot, broken=i == 1))
    # Finial cross on the front gable.
    shape = [(-0.03, 0), (0.03, 0), (0.026, 0.12), (0.13, 0.1), (0.13, 0.19), (0.026, 0.17), (0.035, 0.3), (-0.035, 0.3), (-0.026, 0.17), (-0.09, 0.185), (-0.075, 0.13), (-0.026, 0.12)]
    parts.append(plate(M(slot), [(x * 1.25, ridge + 0.13 + z * 1.1) for x, z in shape], 0.07, [], 0.012, y=front + 0.02))

    # Gate, off its latch.
    leaf = []
    for x in (0.02, 0.92):
        leaf.append(rod((0.03, 0.03, 1.32), (x, 0, 0.69)))
    for z in (0.08, 0.5, 1.12):
        leaf.append(rod((0.9, 0.016, 0.034), (0.47, 0, z)))
    for k in range(6):
        x = 0.02 + 0.9 * (k + 1) / 7
        crown = 1.27 + 0.27 * math.sin(math.pi * (k + 1) / 7)
        leaf.append(rod((0.016, 0.016, crown - 0.08), (x, 0, (crown + 0.08) / 2)))
        leaf.append(spear((x, 0, crown), 0.85))
        if k % 2 == 0:
            for s in (-1, 1):
                leaf.append(curl(scroll((x + 0.064, 0.4 + s * 0.047), 0.045, -90 * s, 290, 6, 0.6), 0.013, 0.006))
    leaf.append(uv_box(f.box(M("rust.sheet"), (0.88, 0.006, 0.36), (0.47, 0.004, 0.26), b=0)))
    leaf.append(uv_box(f.box(M("rust.dark"), (0.09, 0.04, 0.12), (0.86, -0.01, 0.92), b=0.006)))
    leaf = gather(leaf)
    f.place(leaf, rot=(0, 1.6, -36))
    parts.append(f.place(leaf, (-0.47, front - 0.01, 0.2)))

    ob = gather(parts)
    soak(ob, lambda c: 0.8 * min(1, max(0, 1.05 - c.z / 0.7 + 0.7 * noise.noise(c * 3))) + 0.75 * max(0, noise.noise(Vector((c.x * 6, c.y * 6, c.z * 0.7))) + 0.05 + 0.18 * (c.z > 1.7)))
    skin = Skin(ob)
    spots = []
    for _ in range(17):
        x, z = rand(-1.3, 1.3), rand(0.3, 2.9)
        if abs(x) > 0.62 or z > 2.05:
            spots.append(((x, -4, z), (0, 1, 0), rand(0.012, 0.045)))
        spots.append(((rand(-1.3, 1.3), rand(-1.4, 1.4), 6), (0, 0, -1), rand(0.015, 0.06)))
    extra = [lichen(skin, spots), lichen(skin, spots[1::5], "bone.crust")]
    extra.append(ivy(skin))
    extra.append(skirt(rectangle(2 * W + 0.36, 2 * D + 0.36, 0.4), 0.12, 0.07, seed=2.0, deep=0.08))
    for x, y, n_ in ((-1.45, -1.72, 12), (1.3, -1.75, 11), (-1.65, 0.3, 9), (1.65, -0.6, 10)):
        extra.append(tuft(n_, 0.09, 0.42, (x, y)))
    return done(gather([ob, *extra]), "mausoleum", ao=0.6, samples=32, wear=0.7, dirt=1.3)


def ivy(skin, seed=4):
    """Dead ivy on a corner: stems as thick as a wrist, still holding on."""
    rng = random.Random(seed)
    t = Tubes("bark.dead")
    leaves, faces = [], []
    for k in range(5):
        x, z = rng.uniform(0.95, 1.42), -0.02
        path, r = [], rng.uniform(0.012, 0.026)
        while z < rng.uniform(1.3, 2.6) and len(path) < 26:
            hit = skin.front(x, max(z, 0.02), -4)
            if hit and hit[0].y < -1.1:
                path.append(hit[0] + hit[1] * r * 0.6)
            x += rng.gauss(-0.02, 0.055)
            x = max(0.72, min(1.46, x))
            z += rng.uniform(0.07, 0.13)
        if len(path) < 4:
            continue
        n = len(path)
        t.add(path, [r * (1 - 0.75 * i / n) for i in range(n)], 4, tip=True, tone=0.25)
        for q in path[3:]:
            for _ in range(2):
                hit = skin.front(q.x + rng.gauss(0, 0.07), q.z + rng.gauss(0, 0.06), -4)
                if not hit or hit[0].y > -1.1:
                    continue
                c, m = hit[0] + hit[1] * rng.uniform(0.012, 0.045), (hit[1] + Vector((rng.gauss(0, 0.5), 0, rng.gauss(-0.2, 0.4)))).normalized()
                u = m.cross(Vector((0, 0, 1))).normalized()
                w, s = m.cross(u), rng.uniform(0.02, 0.036)
                a = rng.uniform(-0.8, 0.8)
                u, w = u * math.cos(a) + w * math.sin(a), w * math.cos(a) - u * math.sin(a)
                i = len(leaves)
                # Three lobes, curled as dead leaves are.
                leaves += [c + (u * a_ + w * b_) * s + m * h for a_, b_, h in ((0, -0.8, 0), (0.95, -0.45, 0.012), (0.42, 0.05, 0.002), (0, 1.15, 0.014), (-0.42, 0.05, 0.002), (-0.95, -0.45, 0.012))]
                faces += [[i, i + 1, i + 2], [i, i + 2, i + 4], [i + 2, i + 3, i + 4], [i, i + 4, i + 5]]
    out = [t.done()]
    if faces:
        out.append(uv_box(tint_faces(build(leaves, faces, M("linen.nettle")), 0.3)))
    return gather(out)


PROPS = {"cross-stone": cross_stone, "tomb-chest": tomb_chest, "mausoleum": mausoleum}
