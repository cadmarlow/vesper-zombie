# Grenade defensive DF 37: a cast iron body cut in forty segments, olive enamel
# over the raw skin of the sand mould, a pressed steel fuse. The origin is the
# middle of the body, the fuse points up, the lever runs down the +z side and
# the ring hangs on the -x side. "lever" and "ring" are parts of their own:
# they leave the grenade before it leaves the hand.
import math
import numpy as np
import kit
from arms.fields import bell, step
from gunkit import finish, mm
from kit import empty, lathe, loft, prism, sweep
from relief import Y, Z, drawing, letters

COLUMNS = 8
CUTS = (-20.4, -6.6, 7.0, 20.0)  # heights of the grooves between the rows
LOW, HIGH = -34.5, 31.2          # where the segments start and stop
DEEP = 3.0
PIN = (56.6, 0.6)                # height and depth of the pin across the fuse


def girth(y):
    """Radius of the body over its segments."""
    return 28.6 * (1 - abs((y + 1.5) / 44.5) ** 2.3) ** 0.5


def body():
    luck = np.random.default_rng(37)
    push = luck.uniform(-0.8, 0.5, (len(CUTS) + 1, COLUMNS))
    # (height, how deep, which row of segments); a groove belongs to none.
    levels = [(-38.2, 3.6, None), (LOW, 0, 0)]
    for i, y in enumerate(CUTS):
        levels += [(y - 2.15, 0, i), (y, DEEP, None), (y + 2.15, 0, i + 1)]
    levels += [(HIGH, 0, len(CUTS)), (34.0, 4.4, None)]
    rings = []
    for y, deep, row in levels:
        ring = []
        for c in range(COLUMNS):
            for turn, cut in ((0, True), (4.7, False), (22.5, False), (40.3, False)):
                a = math.radians((c + 0.5) * 45 + turn)
                r = girth(y) - (max(deep, DEEP) if cut and row is not None else deep)
                if row is not None and not cut:
                    r += push[row][c] - 0.35 * abs(turn - 22.5) / 18
                ring.append((r * math.cos(a) / 1000, y / 1000, r * math.sin(a) / 1000))
        rings.append(ring)
    return finish(loft("body", rings), 0.00095, angle=24)


def fuse():
    tube = lathe("fuse", [(0, 32), (13.6, 32), (13.6, 38.6), (10.6, 39.4), (10.6, 41.2), (9.0, 42), (9.0, 52), (0, 52)],
                 segments=16, axis="y")
    for v in tube.data.vertices:
        v.co /= 1000
    head = prism("head", mm([(-9.6, 50.4), (9.4, 50.4), (9.4, 58.4), (5.6, 62.4), (-3.6, 62.4), (-3.6, 60), (-9.6, 60)]),
                 -0.0082, 0.0082)
    ears = [prism("ear", mm([(-9.6, 58), (-3.0, 58), (-3.0, 65.4), (-4.8, 67.4), (-8.2, 67.4), (-9.6, 65.8)]), a, b)
            for a, b in ((-0.0082, -0.0058), (0.0058, 0.0082))]
    hinge = lathe("hinge", [(1.35, -9.3), (1.35, 9.3)], (64.0, -6.4), 8, axis="x")
    for v in hinge.data.vertices:
        v.co /= 1000
    return [finish(tube, 0.0006, angle=26), finish(kit.join([head] + ears, "head"), 0.0006, angle=26),
            finish(hinge, 0.0003)]


# The lever: (depth, height, half width) along its middle.
SPOON = ((-7.4, 62.0, 4.9), (-7.0, 65.2, 4.9), (-3.0, 66.5, 5.0), (2.6, 66.4, 7.4), (8.6, 65.2, 7.7), (12.8, 61.4, 7.5),
         (15.8, 55.0, 7.0), (19.4, 45.0, 6.6), (23.7, 34.4, 6.3), (28.0, 23.0, 6.2), (31.2, 10.0, 6.1),
         (32.2, -4.0, 6.1), (31.0, -17.0, 6.2), (29.4, -25.6, 6.4), (30.9, -30.0, 6.5))


def lever():
    rings = []
    for i, (z, y, w) in enumerate(SPOON):
        a, b = SPOON[max(i - 1, 0)], SPOON[min(i + 1, len(SPOON) - 1)]
        dz, dy = b[0] - a[0], b[1] - a[1]
        long = math.hypot(dz, dy)
        out = (-dy / long, dz / long)  # away from the body, in (z, y)
        lip = 0.4 if i < 3 or i > 12 else 1.9
        section = [(-w, -lip), (-w + 1.0, 0.1), (0, 0.75), (w - 1.0, 0.1), (w, -lip), (w - 1.15, -lip), (0, -0.5),
                   (-w + 1.15, -lip)]
        rings.append([(x / 1000, (y + out[1] * h) / 1000, (z + out[0] * h) / 1000) for x, h in section])
    return finish(loft("lever-strip", rings), 0.0005, angle=28)


def ring():
    y, z = PIN
    away = np.array([-0.6, -0.8, 0.0])
    start = np.array([-13.4, y, z])
    centre = start + away * 13.6
    loop = [centre + 14.2 * (math.cos(t) * -away + math.sin(t) * Z) for t in np.arange(16) * math.pi / 8]
    pin = [(-14.4, y + 0.6, z), (-12.6, y, z), (9.4, y, z), (12.6, y - 1.2, z + 1.4)]
    scale = lambda points: [tuple(float(c) / 1000 for c in p) for p in points]
    return [finish(sweep("loop", scale(loop), 0.001, 4, closed=True), 0.0004, angle=95),
            finish(sweep("pin", scale(pin), 0.0011, 5), 0.0003, angle=80)]


def build():
    root = empty("grenade", extras={"gear": "grenade"})
    spoon = empty("lever", parent=root, extras={"part": "lever"})
    pull = empty("ring", parent=root, extras={"part": "ring"})
    for obs, material, parent in (([body()], "cast_iron", root), (fuse(), "parkerized", root),
                                  ([lever()], "parkerized", spoon), (ring(), "parkerized", pull)):
        for ob in obs:
            kit.set_material(ob, material)
            ob.parent = parent
    return root, {"ao": 0.016, "uv_tile": 0.03, "alone": ("lever", "ring"), "meta": {"radius": 28.6}}


def surface(s):
    p, iron, steel = s.p, s.of("cast_iron"), s.of("parkerized")
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    spoon, loop = s.part("lever-strip"), s.part("loop", "pin")
    works = steel & ~spoon & ~loop
    r = np.hypot(x, z)
    deep = 1 - s.near

    # The skin of the mould under two coats of enamel, laid by brush.
    s.ripple(1.6, 0.3, 1, iron, octaves=3)
    s.ripple(5.5, 0.17, 2, iron)
    s.ripple(16, 0.07, 3, iron)
    s.lines(Y, 0.6, 0.05, 4, iron, 14)
    s.dents(90, iron, (0.35, 1.1), -0.16, 11, 0)
    s.dents(60, iron, (0.4, 1.5), 0.3, 12, 0.1)
    # Both halves of the mould meet at z = 0: a flash of iron, half filed away.
    left = np.clip(0.45 + 1.1 * s.field(9, 2, 5, (1, 1.6, 1)), 0, 1) * iron * step(9, 13, r)
    w = np.maximum(0.42, s.grain * 0.7)
    s.slope += Z * (-z / (w * w) * 0.34 * bell(z, w) * left)[:, None]
    filed = bell(z, 2.2) * iron * (1 - left) * step(9, 13, r)
    s.lines((0.4, 0.7, 0.6), 0.42, 0.16, 6, filed > 0.3, 8)
    # Cast in: the foundry on one segment of each side.
    s.stamp(letters("13", "arial", 7.2, 1.0), (28.0, 0.2, 0), (-Z, Y), -0.5, 0.22, reach=4, fill=0, lip=0.7)
    s.stamp(letters("FT", "arial", 6.4, 1.0), (-28.0, -13.4, 0), (Z, Y), -0.45, 0.22, reach=4, fill=0, lip=0.7)
    # Filler plug under the body.
    s.ring((0, -38.2, 0), -Y, 9.0, 0.45, 0.25)
    s.groove([(-6.5, -38.2, 0), (6.5, -38.2, 0)], 1.6, 0.5, facing=-Y)

    # Yellow of the depot: a band over the top row, the lot on the front.
    # tone 0 is that paint, 1 the enamel.
    fine, cloud = s.field(1.2, 3, 21), s.field(8, 3, 22)
    sweep_ = s.field(3.5, 2, 23, (3, 0.4, 3))
    band = step(1.0, 0.4, np.abs(y - 27.2) - 1.3 - 0.4 * sweep_) * iron
    marks = np.zeros(len(p))
    for picture, at, turn in ((letters("DF 37", "narrow", 9.5, 1.1), (0, 0.2, -28), 1.5),
                              (letters("LOT 87-13", "narrow", 5.4, 1.12), (0, -13.3, -27), -1),
                              (letters("4,5 s", "narrow", 6.0, 1.1), (0, 13.6, -27), 2)):
        on, ink = s.stamp(picture, at, ((-1, 0, 0), (0, 1, 0)), 0.0, 0.12, reach=12, turn=turn, fill=0, lip=0)
        marks[on] = np.maximum(marks[on], ink)
    # The paint never reached the bottom of the grooves.
    yellow = np.maximum(band * step(0.5, 0.2, deep), marks * step(0.42, 0.2, deep))
    yellow = yellow * step(-0.42, 0.1, fine + 0.8 * cloud)
    s.tone[iron] = np.clip(1 - 0.92 * yellow, 0, 1)[iron]

    # Enamel knocked off the segments, down to iron that has rusted since.
    s.rub(1.12, iron, chip=1.9, seed=3)
    flake = 0.6 * s.field(6.5, 3, 31) + 0.42 * s.field(1.5, 3, 32) + 0.35 * np.minimum(s.crest, 0.6)
    lost = step(0.27, 0.35, flake) * iron * step(0.5, 0.2, deep)
    # Thin where thumbs have been, brown at the edge of every chip.
    thumb = step(0.05, 0.6, s.field(13, 2, 33)) * step(0.35, 0.05, deep) * iron
    s.wear = np.maximum(s.wear, np.maximum(lost * (0.72 + 0.25 * fine), 0.3 * thumb * (0.7 + 0.6 * fine)))
    s.dirt[iron] = np.maximum(s.dirt, 0.55 * bell(flake - 0.27, 0.05))[iron]
    s.dents(46, iron, (0.5, 1.9), 0.3, 13, 1.0)
    s.scratches(60, iron, None, (3, 16), (0.08, 0.24), 0.06, seed=4, bare=0.9)

    # Fuse: zinc gone grey, a knurled collar, the punch of the inspector.
    s.ripple(0.6, 0.06, 41, steel)
    s.lines((1, 0, 0), 0.4, 0.05, 42, works, 10)
    s.flutes(works & (y > 32.6) & (y < 38.2) & (r > 13.0), (0, 0, 0), Y, 44, 0.45, 0.5, 0.6)
    s.ring((8.2, PIN[0], PIN[1]), (1, 0, 0), 1.9, 0.4, 0.2)
    s.ring((-8.2, PIN[0], PIN[1]), (-1, 0, 0), 1.9, 0.4, 0.2)
    s.stamp(letters("FT 04-87", "arial", 2.0, 1.1), (8.2, 54.0, 0.4), (-Z, Y), 0.14, fill=0.6, bare=0.3)
    s.dents(40, works, (0.4, 1.3), 0.14, 43)

    # Lever: a bead pressed along its middle, a maker and a model, bent once.
    path = np.array([(a, b) for a, b, _ in SPOON])
    on = np.nonzero(spoon)[0]
    run = np.interp(np.arange(len(path)), np.arange(len(path)), np.concatenate(
        [[0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))]))
    gap = np.hypot(z[on][:, None] - path[None, :, 0], y[on][:, None] - path[None, :, 1])
    along = run[gap.argmin(1)]
    bead = step(20, 26, along) * step(84, 76, along)
    e = np.abs(x[on]) - 2.5
    s.slope[on] += np.array([1.0, 0, 0])[None] * (np.sign(x[on]) * -0.55 * bell(e, 0.45) * bead)[:, None]
    s.dirt[on] = np.maximum(s.dirt[on], bell(e - 0.4, 0.4) * bead * 0.5)
    s.stamp(letters("DF 37", "arial", 3.4, 1.15), (0, 60.0, 14.2), ((1, 0, 0), (0, 0.56, -0.83)), 0.2, reach=5, fill=0.8,
            bare=0.4)
    s.lines(Y, 0.6, 0.04, 45, spoon, 40)
    s.polish(spoon, Y, 0.5, 46)
    s.scratches(40, spoon, Y, (5, 30), (0.05, 0.14), 0.04, seed=5, bare=0.85, spray=0.4)
    s.dents(16, spoon, (0.5, 1.6), 0.16, 47)
    s.rub(0.95, steel, seed=6)
    # Rust starts where two pieces touch and along the bends.
    bloom = 0.5 * s.field(4.5, 3, 51) + 0.35 * s.field(1.1, 3, 52) + 0.55 * step(0.2, 0.7, deep)
    rust = step(0.36, 0.62, bloom)
    s.tone[steel] = np.minimum(s.tone, 1 - 0.85 * rust)[steel]
    s.wear[steel] *= (1 - 0.8 * rust)[steel]
    # The ring only knows fingers.
    s.wear[loop] = np.clip(0.42 + 0.25 * s.field(7, 2, 53), 0.1, 0.8)[loop]
    s.tone[loop] = 1

    # Mud of the pouch, packed in the grooves.
    s.soil(1.05)
    mud = step(0.28, 0.7, deep + 0.3 * s.field(6, 3, 61) + 0.12 * fine)
    s.dirt[iron] = np.maximum(s.dirt, 0.85 * mud)[iron]
