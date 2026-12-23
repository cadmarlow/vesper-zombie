# Couteau de combat Mle 87: a 176 mm clip-point blade with a fuller, a forged
# guard bent toward the blade, a grip of stacked leather washers, a pommel
# peened over the tang. The blade points down -z with its edge down; the back
# of the guard is the origin and the grip runs toward the shooter.
import math
import numpy as np
import gear
import kit
from arms.fields import bell, step
from gunkit import finish, mirrored
from kit import empty, loft, prism
from relief import LEFT, REAR, RIGHT, X, Y, Z, letters
from weapon_vigil import proof

GUARD = 4.6      # thickness of the guard
LENGTH = 176.0   # blade, from the guard to the tip
CLIP = 110.0     # where the back starts to fall
FULLER = (5.6, 4.0, 9.0, 101.0)  # height of its axis, half width, both ends
GRIP = 113.0
SIDES = 18


def back(s):
    t = max(0.0, (s - CLIP) / (LENGTH - CLIP))
    return 13.4 - s * 0.006 if t == 0 else 0.6 + 12.14 * (1 - t) ** 1.42


def edge(s):
    t = max(0.0, (s - 104) / (LENGTH - 104))
    return -14.6 - 1.1 * step(13, 18, s) + 16.0 * t ** 2.25


def half(s):
    return 2.25 - 1.5 * max(0.0, (s - 92) / (LENGTH - 92)) ** 1.3


def shoulder(s):
    """Top of the ground bevel; it rises in a curve behind the ricasso."""
    rise = step(13.5, 25, s) ** 0.6
    full = -0.6 + (back(s) * 0.5 + edge(s) * 0.5 + 0.6) * step(96, 150, s)
    return edge(s) + (full - edge(s)) * rise


def swedge(s):
    """Bottom of the false edge ground along the clip."""
    room = back(s) - shoulder(s)
    return back(s) - min(4.4 * step(CLIP + 1, CLIP + 22, s), room * 0.62)


def blade():
    rings = []
    cuts = (0, 13, 14.5, 16, 18, 20.5, 24, 30, 62, 92, 104, CLIP, 115, 120, 126, 132, 138, 144, 150, 155, 160, 164.5,
            168.5, 171.8, 174.3, LENGTH)
    for s in cuts:
        w, low, top, z = half(s), edge(s), back(s), -(GUARD + s)
        ground = step(13.5, 16, s)
        false = step(CLIP + 1, CLIP + 22, s)
        side = [(w - (w - 0.42) * ground, low + 0.02 + 1.95 * ground * min(1.0, (top - low) / 9)),
                (w, max(shoulder(s), low + 0.04 + 2.0 * ground * min(1.0, (top - low) / 9))),
                (w, swedge(s) - 0.02), (w - (w - 0.45) * false, top)]
        if s == LENGTH:
            side = [(0.03, low + 0.05), (0.04, low + 0.08), (0.04, low + 0.1), (0.03, low + 0.12)]
        ring = [(0, low)] + side + [(-x, y) for x, y in reversed(side)]
        rings.append([(x / 1000, y / 1000, z / 1000) for x, y in ring])
    ob = loft("blade", rings)
    # The grinds meet at angles of a few degrees and must stay crisp.
    return finish(ob, 0.00024, angle=4)


def guard():
    ob = prism("guard", mirrored([(4.4, -28.5, 4.2), (6.4, -19, 9), (10.6, -9, 8), (10.8, 8, 9), (7.4, 17, 8),
                                  (5.2, 23.5, 4.8)]), -GUARD / 1000, 0, "z")
    # The lower arm bends to the front to catch a finger, the upper one less.
    for v in ob.data.vertices:
        y = v.co.z * 1000
        v.co.y += (max(0, -y - 11) ** 2 * 0.0135 + max(0, y - 11) ** 2 * 0.012) / 1000
    return finish(ob, 0.0013, 1, angle=40)


def oval(a, b, z, square=2.35):
    """Section of the grip: an ellipse with flatter sides."""
    ring = []
    for i in range(SIDES):
        t = 2 * math.pi * (i + 0.5) / SIDES
        c, s = math.cos(t), math.sin(t)
        ring.append((a * abs(c) ** (2 / square) * math.copysign(1, c) / 1000,
                     b * abs(s) ** (2 / square) * math.copysign(1, s) / 1000, z / 1000))
    return ring


def swell(z):
    """Half width and half height of the grip along its length."""
    t = z / GRIP
    return 11.3 + 1.0 * math.sin(math.pi * t) ** 1.4, 13.4 + 1.5 * math.sin(math.pi * t) ** 1.2 + 0.5 * t


GROOVES = [14.5 + i * 16.8 for i in range(6)]


def grip():
    rings = []
    for z in [0.0] + [g + d for g in GROOVES for d in (-3.0, -0.9, 0.9, 3.0)] + [GRIP]:
        low = 1.5 if any(abs(z - g) < 1 for g in GROOVES) else 0
        a, b = swell(z)
        rings.append(oval(a - low, b - low, z))
    return finish(loft("grip", rings, cap=False), 0.0009, angle=26)


def pommel():
    a, b = swell(GRIP)
    rows = ((-0.2, 0.5), (0.7, 1.2), (8.6, 1.2), (11.6, 0.0), (12.8, -2.6), (13.0, -8.2), (14.4, -8.6), (14.9, -9.8))
    ob = loft("pommel", [oval(a + d, b + d, GRIP + z, 2.2) for z, d in rows])
    return finish(ob, 0.0006, angle=24)


def build():
    root = empty("knife", extras={"gear": "knife"})
    for ob, material in ((blade(), "parkerized"), (guard(), "parkerized"), (pommel(), "parkerized"),
                         (grip(), "leather")):
        kit.set_material(ob, material)
        ob.parent = root
    return root, {"ao": 0.014, "uv_tile": 0.03, "alone": (), "meta": {"length": LENGTH}}


def scar(s, a, b, width=0.3, bare=0.9, depth=0.05):
    """A scratch between two points, cut on purpose."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    on = s.around(np.minimum(a, b) - 1.5, np.maximum(a, b) + 1.5)
    way = b - a
    long = float(np.linalg.norm(way))
    way = way / long
    d = s.p[on] - a
    t = np.clip(d @ way, 0, long)
    off = d - t[:, None] * way
    off = off - s.flat[on] * (off * s.flat[on]).sum(1, keepdims=True)
    w = np.maximum(width / 2, s.grain[on] * 0.6)
    cut = bell(np.linalg.norm(off, axis=1), w) * (0.65 + 0.35 * step(0, 0.3, t / long))
    s.slope[on] += off * (depth * cut / (w * w))[:, None]
    s.wear[on] = np.maximum(s.wear[on], cut * bare)


def surface(s):
    p, metal = s.p, s.of("parkerized")
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    on_blade, on_guard, on_pommel, leather = s.part("blade"), s.part("guard"), s.part("pommel"), s.of("leather")
    along = -z - GUARD
    low = np.interp(along, np.linspace(0, LENGTH, 200), [edge(v) for v in np.linspace(0, LENGTH, 200)])
    top = np.interp(along, np.linspace(0, LENGTH, 200), [back(v) for v in np.linspace(0, LENGTH, 200)])
    mid = np.interp(along, np.linspace(0, LENGTH, 200), [shoulder(v) for v in np.linspace(0, LENGTH, 200)])
    slip = np.interp(along, np.linspace(0, LENGTH, 200), [swedge(v) for v in np.linspace(0, LENGTH, 200)])
    above = y - low
    keen = on_blade & (above < 2.0) & (along > 15)
    ground = on_blade & ~keen & (y < mid) & (along > 14.5)
    false = on_blade & (y > slip) & (along > CLIP + 2) & (np.abs(s.flat[:, 1]) < 0.92)
    flat = on_blade & ~keen & ~ground & ~false

    # Etched by the phosphate bath, over the marks of the belt.
    s.ripple(0.5, 0.075, 1, metal)
    s.lines(Z, 0.5, 0.03, 2, flat, 60)
    s.ripple(13, 0.012, 3, flat | ground, (1, 1, 2.5))
    # Bevels: ground across, the edge stoned by hand at an angle.
    s.lines(Y, 0.36, 0.075, 4, ground | false, 16)
    s.lines((0, 0.86, 0.5), 0.3, 0.09, 5, keen, 9)

    # Fuller: a round-bottomed groove.
    axis, wide, first, last = FULLER
    t = np.clip(along, first + wide, last - wide)
    off = np.stack([np.zeros_like(y), y - axis, -(along - t)], 1)
    r = np.linalg.norm(off, axis=1)
    hollow = flat & (r < wide) & (np.abs(s.flat[:, 0]) > 0.9)
    s.slope[hollow] += off[hollow] * (2 * 1.05 / wide ** 2)
    rim = flat & (np.abs(s.flat[:, 0]) > 0.9)
    lip = bell(r - wide, 0.35) * rim
    s.lines(Z, 0.7, 0.05, 6, hollow, 80)

    # Maker, model and inspection marks on the ricasso.
    left, right = -2.25, 2.25
    s.stamp(letters("MLE 87", "narrow", 2.9, 1.12), (left, -5.4, -GUARD - 7.4), (Y, -Z), 0.16, fill=0.55, bare=0.5)
    s.stamp(proof("13", 1.9), (right, -8.6, -GUARD - 6.8), RIGHT, 0.17, turn=6, fill=0.7)
    s.stamp(letters("MN", "serif", 2.3, 1.1), (right, -2.2, -GUARD - 6.8), RIGHT, 0.15, fill=0.6)
    s.stamp(letters("G 04417", "arial", 2.0, 1.12), (0.0, 13.36, -GUARD - 15), ((0, 0, 1), (1, 0, 0)), 0.12, fill=0.5)
    s.stamp(letters("13", "serif", 7.6, 0.95), (0, -0.6, GRIP + 13), REAR, 0.3, 0.1, reach=3.0)

    # Hands that held it before: a count kept with the point of a nail.
    x0 = -2.3
    for group, start in enumerate((104.0, 95.0, 86.5)):
        for i in range(4 if group < 2 else 2):
            a = start - i * 1.55 + 0.25 * math.sin(i * 5.1 + group)
            scar(s, (x0, 11.9 + 0.2 * math.sin(i * 2.7), -GUARD - a), (x0, 10.3, -GUARD - a + 0.35), 0.24)
        if group < 2:
            scar(s, (x0, 10.6, -GUARD - start - 1.0), (x0, 11.7, -GUARD - start + 5.9), 0.24)

    # The finish that is left: bare bevels, bright edge, polished back.
    fine = s.field(1.6, 3, 21)
    cloud = s.field(17, 3, 22, (1, 1, 2.2))
    streak = s.field(0.9, 2, 23, (1, 24, 1))
    s.wear[ground] = np.clip(0.42 + 0.22 * cloud + 0.16 * streak + 0.1 * fine
                             - 0.45 * bell(y - mid, 1.1) * step(-0.2, 0.5, cloud + fine * 0.5), 0.08, 0.86)[ground]
    s.wear[false] = np.clip(0.42 + 0.22 * cloud + 0.18 * streak, 0.05, 0.8)[false]
    s.wear[keen] = np.clip(0.97 - 0.12 * np.maximum(fine, 0), 0, 1)[keen]
    s.wear = np.maximum(s.wear, lip * np.clip(0.5 + 0.5 * cloud + 0.3 * fine, 0, 0.8))
    s.rub(1.15, metal & ~keen, seed=3)
    s.polish(flat, Z, 0.17 + 0.3 * step(60, 170, along), 1)
    s.polish(on_guard, Y, 0.3, 2)
    s.polish(on_pommel, X, 0.42, 3)
    s.scratches(75, flat | ground, Z, (10, 70), (0.03, 0.09), 0.025, seed=1, bare=0.75, spray=0.16)
    s.scratches(40, ground, Y, (4, 14), (0.03, 0.1), 0.03, seed=2, bare=0.9, spray=0.5)
    s.scratches(24, metal, None, (3, 13), (0.05, 0.13), 0.05, seed=3, bare=0.8)
    s.dents(16, keen, (0.35, 1.0), 0.22, 1, 0.2)
    s.dents(26, on_guard | on_pommel, (0.5, 1.6), 0.16, 2)
    s.dents(18, on_pommel & s.facing(Z, 0.6), (0.7, 2.0), 0.2, 3)

    # Leather washers: thin seams, each one tanned and worn its own way.
    turn = (z / 3.36).clip(0, GRIP / 3.36)
    index, part = np.floor(turn).astype(int), turn - np.floor(turn)
    seam = np.minimum(part, 1 - part) * 3.36
    side = np.where(part < 0.5, 1.0, -1.0)
    w = np.maximum(0.12, s.grain * 0.55)
    s.slope[leather] += (Z * (side * 0.34 * bell(seam, w) * np.minimum(1, 0.12 / w))[:, None])[leather]
    luck = np.random.default_rng(87).random(64)
    s.ripple(1.3, 0.07, 9, leather)
    s.ripple(5.0, 0.05, 10, leather)
    stain = s.field(11, 3, 24)
    blot = s.field(3.2, 3, 25)
    deep = 1 - s.near
    # Years of sweat: black where the palm closes, raw only near both ends.
    held = step(6, 24, z) * step(108, 84, z)
    s.tone[leather] = np.clip(0.5 + 0.62 * (luck[index % 64] - 0.5) + 0.34 * stain + 0.2 * blot - 0.34 * held
                              - 0.6 * step(0.1, 0.6, deep), 0, 1)[leather]
    s.dirt[leather] = np.maximum(bell(seam, 0.16) * 0.8, 0.55 * step(0.15, 0.75, deep + 0.4 * blot))[leather]
    s.polish(leather, X, 0.3 * step(0.55, 0.9, s.near), 5)
    s.rub(0.4, leather, seed=6)
    s.scratches(46, leather, None, (2, 10), (0.08, 0.22), 0.07, seed=6, bare=0.35)
    s.dents(30, leather, (0.5, 1.8), 0.2, 6, 0.25)

    # Dirt and old blood sit where a rag does not reach: the fuller, the
    # plunge of the grind, both faces of the guard, the seams of the pommel.
    s.soil(1.0)
    crust = s.field(3.4, 3, 31)
    grains = s.field(0.7, 2, 32)
    pool = np.zeros(len(p))
    bed = np.clip(1 - r / wide, 0, 1)
    pool = np.maximum(pool, rim * np.where(r < wide, 0.35 + 0.9 * bed ** 0.6, bell(r - wide, 0.5) * 0.7)
                      * (0.62 + 0.38 * step(70, 12, along)))
    pool = np.maximum(pool, on_blade * bell(along, 2.6) * 1.15)
    pool = np.maximum(pool, on_blade * bell(y - mid, 1.0) * step(40, 16, along) * 0.9)
    pool = np.maximum(pool, on_guard * step(0.95, 0.35, s.near) * 1.1)
    pool = np.maximum(pool, on_guard * s.facing(-Z, 0.5) * bell(np.hypot(x * 1.6, y) - 13, 4) * 0.75)
    pool = np.maximum(pool, on_pommel * step(0.9, 0.4, s.near))
    dried = step(0.42, 0.66, pool + 0.34 * crust + 0.16 * grains) * (pool > 0.05)
    spots = step(0.52, 0.6, s.field(2.6, 2, 33) + 0.3 * s.field(14, 2, 34)) * on_blade * step(120, 20, along)
    dried = np.maximum(dried, spots * 0.85)
    dried[keen] *= 0.15
    s.tone[metal] = np.minimum(s.tone, 1 - 0.94 * dried)[metal]
    s.wear[metal] *= (1 - 0.9 * dried)[metal]
    s.dirt[metal] = np.maximum(s.dirt * (1 - 0.6 * dried), 0.3 * dried)[metal]
    fresh_blood(s, along, r, wide, keen, on_blade, on_guard, leather)


def fresh_blood(s, along, r, wide, keen, on_blade, on_guard, leather):
    """What a blow leaves for a while: a film dragged along the blade, thick
    along the edge and in the fuller, beads, drops on the guard and the
    fingers' side of the grip. Colour and coverage, in the same atlas."""
    drag = s.field(2.2, 3, 41, (1, 1, 9))
    wide_drag = s.field(8, 3, 42, (1, 1, 4))
    fine = s.field(0.9, 2, 43, (1, 1, 5))
    reach = step(18, 120, along)
    film = 0.24 + 0.62 * reach + 0.42 * drag + 0.42 * wide_drag + 0.16 * fine
    film = film + 0.32 * (r < wide) * step(8, 40, along) + 0.12 * keen
    # Beads: round drops of a few sizes, scattered by a jittered lattice.
    beads = np.zeros(len(s.p))
    rng = np.random.default_rng(5)
    places = np.nonzero(on_blade | on_guard | leather)[0]
    weight = np.where(on_blade, 0.25 + reach, 0.5)[places]
    for i in rng.choice(places, 190, p=weight / weight.sum()):
        size = rng.uniform(0.2, 1.0) ** 2.4 * 1.5 + 0.2
        near = s.around(s.p[i] - size * 2, s.p[i] + size * 2)
        near = near[s.flat[near] @ s.flat[i] > 0.7]
        d = s.p[near] - s.p[i]
        d[:, 2] *= rng.uniform(0.55, 1.0)
        beads[near] = np.maximum(beads[near], step(1.05, 0.7, np.linalg.norm(d, axis=1) / size))
    cover = np.where(on_blade, step(0.34, 0.6, film), 0)
    splash = step(0.5, 0.62, s.field(5, 3, 44) + 0.35 * s.field(1.4, 2, 45))
    cover = np.maximum(cover, on_guard * splash)
    cover = np.maximum(cover, leather * splash * step(60, 10, s.p[:, 2]) * 0.9)
    thick = np.clip(0.55 * step(0.5, 1.15, film) * on_blade + 0.75 * beads + 0.25 * splash, 0, 1)
    alpha = np.clip(np.maximum(cover * (0.62 + 0.34 * thick), beads * 0.94), 0, 1)
    thin, deep = np.array([0.34, 0.02, 0.014]), np.array([0.12, 0.006, 0.006])
    colour = thin + (deep - thin) * np.clip(thick + 0.3 * wide_drag, 0, 1)[:, None]
    gear.layer(s, "fresh", np.concatenate([colour, alpha[:, None]], 1))
    gear.swelling(s, "fresh-normal", 0.16 * thick * cover + 0.3 * beads + 0.05 * (drag + fine) * cover)
