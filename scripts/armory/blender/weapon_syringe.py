# The syringe of the aid posts: ten cubic centimetres of glass between two
# collars of nickelled brass, a flange for two fingers, a rod for the thumb,
# as hospitals boiled them for forty years. The origin is the middle of the
# flange, y points to the thumb, the needle to -y, the wings lie along x.
#
# "plunger" slides down by the depth of the dose, "sheath" is the red rubber
# pulled off the needle, "stain" the blood on it once it comes back, "bead" a
# drop of what it holds. The liquid is drawn by the game: src/armory/dose.js,
# whose cavity follows BORE, FLOOR and BRIM.
import math
import numpy as np
import kit
from arms.fields import bell, step
from gunkit import finish, mm
from kit import empty, lathe, loft, sweep
from relief import X, Y, Z, drawing, letters

GLASS = 9.4                    # outside of the barrel
BORE = 7.9                     # inside of it
SEEN = 9.15                    # how wide it looks from outside
FLOOR, BRIM = -80.0, -32.0     # where the liquid stands, full
HUB, TIP = -106.0, -150.0
TOP = 66.0                     # under the thumb, full
CC = (BRIM - FLOOR) / 9.4      # height of a cubic centimetre
LABEL = (-28.5, -11.5)         # the strip of paper, clear of the dose

kit.PRESETS.update({
    "syringe_glass": ((0.10, 0.11, 0.10), 0.0, 0.08),
    "nickel": ((0.55, 0.53, 0.49), 0.9, 0.33),
    "syringe_brass": ((0.52, 0.40, 0.20), 0.9, 0.42),
    "syringe_rubber": ((0.35, 0.08, 0.06), 0.0, 0.70),
    "syringe_label": ((0.66, 0.59, 0.43), 0.0, 0.93),
    "syringe_blood": ((0.20, 0.02, 0.01), 0.0, 0.15),
    "syringe_serum": ((0.62, 0.42, 0.12), 0.0, 0.10),
})


def turned(name, profile, segments=24, width=0.0004, angle=30):
    ob = lathe(name, profile, segments=segments, axis="y")
    for v in ob.data.vertices:
        v.co /= 1000
    return finish(ob, width, angle=angle)


def flange():
    """An oval plate, its two ends turned down over the fingers."""
    rings = []
    for y, more in ((-1.3, -0.5), (-0.7, 0), (0.7, 0), (1.3, -0.5)):
        ring = []
        for k in range(40):
            a = k * math.pi / 20
            c, s = math.cos(a), math.sin(a)
            # A stadium that swells around the barrel.
            r = 1 / (abs(c / (23.0 + more)) ** 2.6 + abs(s / (11.4 + more)) ** 2.6) ** (1 / 2.6)
            x, z = r * c, r * s
            dip = -2.4 * max(0, (abs(x) - 17.5) / 5.5) ** 2
            ring.append((x / 1000, (y + dip) / 1000, z / 1000))
        rings.append(ring)
    return finish(loft("flange", rings), 0.0004, angle=34)


def metal():
    collar = turned("collar", [(9.72, -9.0), (9.72, -1.0), (10.9, 0), (10.9, 5.6), (10.3, 7.6), (8.2, 8.6), (3.3, 8.6),
                               (3.3, 6.0)], 32)
    nose = turned("nose", [(9.7, -78.4), (10.35, -79.2), (10.35, -86.6), (9.6, -88.9), (7.4, -90.4), (4.3, -91.2),
                           (3.6, -92.6), (3.1, -99.0), (0, -99.0)], 32)
    return [collar, flange(), nose]


def hub():
    return [turned("hub", [(0, -95.4), (3.7, -95.4), (4.5, -96.2), (4.5, -98.6), (3.5, -99.6), (3.1, -103.4), (1.7, HUB),
                           (0, HUB)], 16)]


def needle():
    """Cut at a slant, twice, as a needle is ground."""
    r, sides = 0.78, 10
    rings = []
    for y in (HUB + 2, -128.0, TIP + 5.2):
        rings.append([(r * math.cos(k * math.tau / sides) / 1000, y / 1000, r * math.sin(k * math.tau / sides) / 1000)
                      for k in range(sides)])
    slant = []
    for k in range(sides):
        c, s = math.cos(k * math.tau / sides), math.sin(k * math.tau / sides)
        slant.append((r * c * (0.9 - 0.5 * max(0, -s)) / 1000, (TIP + 5.2 * (0.5 - 0.5 * s) ** 1.25) / 1000, r * s / 1000))
    rings.append(slant)
    return [finish(loft("needle", list(reversed(rings))), 0.0001, angle=50)]


def plunger():
    rod = turned("rod", [(0, BRIM + 3), (2.6, BRIM + 3), (2.6, TOP - 6.4), (3.6, TOP - 5.0), (4.3, TOP - 2.7), (9.3, TOP - 2.5),
                         (10.0, TOP - 1.7), (10.0, TOP - 0.7), (9.2, TOP), (7.6, TOP - 0.25), (3.0, TOP - 0.9), (0, TOP - 1.0)], 28)
    # Two leather washers screwed together: the lower one opens like a cup. The
    # glass is a lens: whatever touches its bore is seen from edge to edge.
    piston = turned("piston", [(0, BRIM + 0.9), (6.0, BRIM + 0.7), (7.0, BRIM), (SEEN, BRIM + 0.3), (SEEN, BRIM + 3.6),
                               (6.9, BRIM + 4.2), (6.9, BRIM + 5.0), (SEEN, BRIM + 5.5), (SEEN, BRIM + 8.6),
                               (6.6, BRIM + 9.2), (0, BRIM + 9.2)], 28)
    nut = turned("nut", [(0, BRIM + 9.0), (4.6, BRIM + 9.0), (4.6, BRIM + 11.4), (0, BRIM + 11.4)], 6, 0.0002, 20)
    return rod, piston, nut


def build():
    root = empty("syringe", extras={"gear": "syringe"})
    slide = empty("plunger", parent=root, extras={"part": "plunger"})
    pulled = empty("sheath", parent=root, extras={"part": "sheath"})
    red = empty("stain", parent=root, extras={"part": "stain"})
    drop = empty("bead", parent=root, extras={"part": "bead"})
    rod, piston, nut = plunger()
    sheath = turned("rubber", [(3.2, -96.6), (4.9, -96.6), (5.4, -97.8), (4.9, -99.4), (4.6, -103), (3.0, -112), (2.7, -132), (2.6, -154),
                               (2.0, -156.4), (0.9, -157.2), (0, -157.2)], 18)
    stain = turned("wet", [(0.86, -128), (1.0, -131), (0.95, -138), (1.08, -143), (0.98, TIP + 1.4), (0.5, TIP - 0.1), (0, TIP - 0.25)], 10)
    bead = turned("bead-drop", [(0, -1), (0.5, -0.87), (0.87, -0.5), (1, 0), (0.87, 0.5), (0.5, 0.87), (0, 1)], 12, 0.0001, 60)
    glass = turned("barrel", [(GLASS, FLOOR - 0.4), (GLASS, -60), (GLASS, -34), (GLASS, -7.4)], 40, 0.0002)
    strip = turned("strip", [(GLASS + 0.02, LABEL[0]), (GLASS + 0.14, LABEL[0] + 0.02), (GLASS + 0.14, LABEL[1] - 0.02), (GLASS + 0.02, LABEL[1])],
                   40, 0.0001)
    for obs, material, parent in ((metal(), "nickel", root), (needle(), "steel_bright", root), (hub(), "syringe_brass", root), ([glass], "syringe_glass", root),
                                  ([strip], "syringe_label", root), ([rod, nut], "nickel", slide), ([piston], "rubber", slide),
                                  ([sheath], "syringe_rubber", pulled), ([stain], "syringe_blood", red), ([bead], "syringe_serum", drop)):
        for ob in obs:
            kit.set_material(ob, material)
            ob.parent = parent
    return root, {"ao": 0.012, "uv_tile": 0.03, "alone": ("sheath", "stain", "bead", "plunger"),
                  "gone": ("sheath", "stain", "bead"),
                  "meta": {"bore": BORE, "floor": FLOOR, "brim": BRIM, "tip": TIP, "top": TOP}}


def surface(s):
    x, y, z = s.p.T
    nickel, brass, glass = s.of("nickel"), s.of("syringe_brass"), s.of("syringe_glass")
    paper, gum, washer = s.of("syringe_label"), s.of("syringe_rubber"), s.of("rubber")
    r, turn = np.hypot(x, z), np.arctan2(x, z)
    fine, cloud = s.field(1.1, 3, 21), s.field(8, 3, 22)
    pin = s.of("steel_bright")
    plate, collar, nose, rod = s.part("flange"), s.part("collar"), s.part("nose"), s.part("rod")

    # Nickel: turned, polished, then boiled ten thousand times.
    round_ = nickel & ~plate
    s.ripple(7, 0.035, 1, nickel)
    s.ripple(1.3, 0.02, 2, nickel)
    s.lines(Y, 0.35, 0.03, 3, rod & (y < 58), 30)
    s.lines(X, 0.4, 0.03, 4, plate, 20)
    s.flutes(collar & (y > 0.6) & (y < 5.2) & (r > 10.4), (0, 0, 0), Y, 56, 0.35, 0.5, 0.55)
    s.flutes(rod & (y > TOP - 1.9) & (r > 9.6), (0, 0, 0), Y, 48, 0.3, 0.5, 0.5)
    s.ring((0, 0, 0), Y, 8.0, 0.22, 0.12)
    for up in (-80.8, -85.2):
        s.slope[nose] += (Y * (-(y - up) / 0.2 * 0.4 * bell(y - up, 0.2))[:, None])[nose]
        s.dirt[nose] = np.maximum(s.dirt, 0.6 * bell(y - up, 0.22))[nose]
    # Under the thumb: circles of the lathe, nearly gone.
    for size in (2.6, 4.4, 6.2, 8.0):
        s.ring((0, TOP, 0), Y, size, 0.24, 0.10, reach=2.4, dirt=0.35)
    s.stamp(letters("RECORD", "arial", 2.5, 1.1), (16.4, 1.3, 0), (Z, X), 0.2, fill=0.75, bare=0.2, reach=2.6)
    s.stamp(letters("10 CC", "arial", 2.5, 1.1), (-16.4, 1.3, 0), (-Z, -X), 0.2, fill=0.75, bare=0.2, reach=2.6)
    s.stamp(letters("PARIS", "arial", 1.7, 1.15), (0, 4.0, 10.9), (X, Y), 0.0, fill=0.0, bare=0.0, lip=0, reach=2)
    # The plating goes first where it is held: brass shows through.
    s.rub(1.15, nickel, chip=1.3, seed=5)
    held = np.maximum(plate * step(9, 16, np.abs(x)), rod * step(TOP - 4, TOP - 1, y))
    s.wear[nickel] = np.maximum(s.wear, held * np.clip(0.30 + 0.75 * cloud + 0.35 * fine, 0, 0.85))[nickel]
    s.dents(46, nickel, (0.3, 1.1), 0.10, 6, 0.6)
    s.scratches(90, round_ & ~rod, None, (2, 9), (0.04, 0.10), 0.03, seed=7, bare=0.35)
    s.scratches(60, rod, Y, (6, 34), (0.04, 0.10), 0.03, seed=8, bare=0.5)
    # It blackens in patches, and pits where disinfectant was left on it.
    tarnish = step(0.05, 0.62, cloud + 0.4 * fine) * 0.55 + 0.35 * step(0.42, 0.6, s.field(1.6, 3, 31)) + 0.5 * step(0.4, 0.85, 1 - s.near)
    s.tone[nickel] = np.clip(1 - 0.75 * tarnish, 0.1, 1)[nickel]
    s.lines(Y, 0.3, 0.03, 9, pin, 12)
    s.tone[pin] = np.clip(1 - 0.6 * step(-111, HUB, y + 2 * cloud), 0.2, 1)[pin]
    s.soil(1.0, where=nickel | brass)

    s.flutes(brass & (y > -98.7) & (y < -96.1) & (r > 4.2), (0, 0, 0), Y, 14, 0.5, 0.5, 0.6)
    s.rub(0.9, brass, seed=9)
    s.tone[brass] = np.clip(1 - 0.7 * step(0.0, 0.5, cloud + 0.3 * fine), 0.1, 1)[brass]

    # Glass: blown, ground inside, the scale burnt in with black enamel.
    s.ripple(16, 0.05, 11, glass, (1, 1.8, 1))
    s.ripple(4, 0.02, 12, glass)
    ink = np.zeros(len(s.p))
    for way in (0, math.pi):  # read from either side
        across = (np.angle(np.exp(1j * (turn - way)))) * GLASS
        for half in range(0, 20):
            up = FLOOR + half * CC / 2
            long = 6.2 if half % 10 == 0 else 5.0 if half % 2 == 0 else 2.9
            w = np.maximum(0.17, s.grain * 0.55)
            line = step(w + 0.08, w - 0.08, np.abs(y - up)) * step(0.15, -0.15, np.abs(across + 1.8 - long / 2) - long / 2)
            ink = np.maximum(ink, line * 0.95)
        rail = step(0.24, 0.1, np.abs(across + 1.8)) * (y > FLOOR) * (y < FLOOR + 9.5 * CC)
        ink = np.maximum(ink, rail * 0.95)
    for side in (1, -1):
        for cc in range(2, 10, 2):
            on, seen = s.stamp(letters(str(cc), "arial", 3.0, 1.0), (side * -4.6, FLOOR + cc * CC, side * GLASS), (side * X, Y), 0.0, 0.05, reach=5,
                               fill=0, lip=0)
            ink[on] = np.maximum(ink[on], seen)
        on, seen = s.stamp(letters("cc", "arial", 2.2, 1.0), (side * -4.8, FLOOR + 1.0 * CC, side * GLASS), (side * X, Y), 0.0, 0.05, reach=5, fill=0,
                           lip=0)
        ink[on] = np.maximum(ink[on], seen)
    # Enamel flakes; what was left to dry in the corners did too.
    ink = ink * step(-0.52, -0.3, fine + 0.6 * cloud)
    dried = 0.8 * bell(y - FLOOR + 0.2, 0.9) * step(-0.2, 0.4, fine + cloud) + 0.55 * step(0.55, 0.7, s.field(2.0, 3, 41)) * step(-62, -78, y)
    s.tone[glass] = np.clip(1 - np.maximum(ink, dried), 0, 1)[glass]
    smear = step(0.1, 0.6, s.field(3.0, 2, 42, (1, 9, 1)))
    s.dirt[glass] = np.clip(0.05 + 0.05 * cloud + 0.10 * smear + 0.4 * bell(y + 8, 1.6), 0, 1)[glass]
    s.scratches(60, glass, None, (3, 18), (0.04, 0.09), 0.0, seed=13, bare=0.55)
    s.scratches(40, glass, Y, (10, 50), (0.04, 0.08), 0.0, seed=14, bare=0.4)
    s.wear[glass] *= (1 - ink)[glass]

    # A strip of paper, typed, stamped, handled with wet gloves.
    around = np.angle(np.exp(1j * (turn - 0.35)))
    s.ripple(0.6, 0.10, 51, paper)
    s.tone[paper] = 1
    second = np.zeros(len(s.p))
    for a, words, high, up in ((0.35, "SERUM", 3.3, -16.0), (0.35, "DON N 13", 2.5, -20.6), (0.35, "O RH -", 2.5, -24.8),
                               (0.35 + math.pi, "10 CC I.M.", 2.5, -16.4), (0.35 + math.pi, "A 37", 3.0, -23.6)):
        out, right = X * math.sin(a) + Z * math.cos(a), X * math.cos(a) - Z * math.sin(a)
        at = out * (GLASS + 0.14) + Y * up
        on, seen = s.stamp(letters(words, "narrow", high, 1.05), at, (right, Y), 0.05, 0.05, reach=5, turn=1.2, fill=0, lip=0)
        s.tone[on] = np.minimum(s.tone[on], 1 - 0.92 * seen * step(-0.6, -0.2, fine[on]))
    # The red cross of the depot, a little beside its place.
    a = 0.35 + 1.75
    out, right = X * math.sin(a) + Z * math.cos(a), X * math.cos(a) - Z * math.sin(a)
    cross = drawing(lambda u, v: ((np.abs(u) < 1.5) & (np.abs(v) < 4.4)) | ((np.abs(v) < 1.5) & (np.abs(u) < 4.4)), 12, 12)
    on, seen = s.stamp(cross, out * (GLASS + 0.14) + Y * -20.2, (right, Y), 0.0, 0.06, reach=5, turn=-7, fill=0, lip=0)
    second[on] = seen
    s.wear[paper] = np.clip(second * step(-0.5, 0.0, fine + 0.4 * cloud), 0, 1)[paper]
    edge = np.minimum(y - LABEL[0], LABEL[1] - y) + 0.6 * fine
    stain_ = 0.10 + 0.30 * step(3, 0, edge) + 0.32 * step(0.05, 0.5, cloud) + 0.3 * bell(np.abs(around) - 2.9, 0.08) + 0.12 * fine
    s.dirt[paper] = np.clip(stain_, 0, 0.8)[paper]

    # Red rubber: perished, chalky, cracked where it bends.
    s.ripple(2.4, 0.10, 61, gum)
    s.ribs(gum & (y > -101), Y, 1.5, 0.3, 0.5, dirt=0.4)
    s.lines(Y, 0.9, 0.07, 62, gum, 9)
    crack = step(0.06, 0.02, np.abs(s.field(3.6, 3, 63, (2.2, 0.6, 2.2)))) * step(0.0, 0.4, cloud)
    s.dirt[gum] = np.clip(0.16 + 0.6 * crack + 0.2 * cloud, 0, 0.9)[gum]
    s.wear[gum] = np.clip(0.45 * step(0.1, 0.6, s.field(2.2, 3, 64)) + 0.5 * s.crest, 0, 0.8)[gum]
    s.soil(0.6, where=gum | washer)
    s.dirt[washer] = np.maximum(s.dirt, 0.2 + 0.2 * cloud)[washer]
