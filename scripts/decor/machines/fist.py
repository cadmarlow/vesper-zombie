# « Main de fer »: a fly press of the armoury. Whoever wants the iron lays his
# hand on the anvil, and the screw fits it.
import math
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import cloth as C
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)
FRONT, BED = -0.24, 0.80
# Axis of the screw, height of the ram at rest, height of the flying bar.
AXIS, RAM, BAR = 0.02, 1.560, 2.125


def column(p, s):
    """Cast upright of the press with its ribbed foot and its slide."""
    with p.move((s * 0.275, AXIS + 0.02, BED)):
        ob = p.sweep("iron.cast", [(0, 0, z) for z in (0.0, 0.035, 0.09, 0.24, 0.56, 0.76, 0.86)], P.rrect(0.150, 0.092, 0.016, 1), up=(0, 1, 0), smooth=40,
                     scales=[1.5, 1.45, 1.10, 0.96, 0.92, 1.0, 1.2])
        P.sooty(ob, lambda v: 0.3 + 0.5 * noise.noise(v * 6))
        p.box("steel.dull", (0.020, 0.052, 0.72), (-s * 0.052, 0, 0.45), b=0.002, segments=1)
        for a in (-0.055, 0.055):
            p.turn("iron.cast", [(0.017, 0), (0.017, 0.016), (0.008, 0.017), (0.008, 0.030), (0, 0.030)], 6, (s * 0.086, a, 0.036), smooth=20)


def crosshead(p):
    """Bridge across the top of the columns: the nut of the screw is in it."""
    out = [(-0.385, 1.645), (-0.170, 1.645), (-0.115, 1.685), (0.115, 1.685), (0.170, 1.645), (0.385, 1.645), (0.385, 1.770), (0.330, 1.830), (0.215, 1.862), (0.125, 1.932), (-0.125, 1.932), (-0.215, 1.862), (-0.330, 1.830), (-0.385, 1.770)]
    ob = p.plate("metal.minium", out, 0.200, (0, AXIS, 0), b=0.014)
    f.dense(ob, 0.16)
    W.grimy(ob, 1.64, 1.94, 0.2, 0.7, 5)
    p.turn("brass.old", [(0.098, 1.660), (0.098, 1.692), (0.070, 1.700), (0.070, 1.940), (0.094, 1.944), (0.094, 1.982), (0.074, 1.996), (0.052, 1.996)], 8, (0, AXIS, 0), smooth=20)
    T.rivets(p, [((s * x, AXIS - 0.100, z), (0, -1, 0)) for s in (-1, 1) for x, z in ((0.352, 1.672), (0.352, 1.768))], 0.0135, "iron.cast", 6)


def finger(p, at, long, splay, curl, r=0.0185):
    """Finger of riveted sheet hanging along -z, bent toward -y."""
    with p.move(at, (0, splay, 0)):
        q, a = Vector((0, 0, 0)), curl[0]
        for i, k in enumerate((0.44, 0.32, 0.27)):
            d = Vector((0, -math.sin(math.radians(a)), -math.cos(math.radians(a))))
            w, h = r * (1.0 - 0.13 * i), long * k
            with p.move(tuple(q), (-a, 0, 0)):
                # Half shell: closed on the back of the hand, ragged on the palm.
                ring = lambda s, z: [(w * s * math.cos(math.radians(t)), w * s * math.sin(math.radians(t)), z) for t in range(-24, 205, 38)]
                rings = [ring(1.12, 0.006), ring(1.02, -h * 0.35), ring(0.94, -h * 0.96)]
                if i == 2:
                    rings.append(ring(0.42, -h * 1.10))
                p.add(P.outward(P.loft("iron.soot", rings, False, i == 2, 50, False), lambda c: Vector((c.x, c.y, 0))))
                p.box("leather.pad", (w * 1.1, w * 1.0, h * 0.98), (0, 0.001, -h * 0.5), b=0)
                p.rod("iron.cast", w * 0.40, w * 2.36, (-w * 1.18, 0.002, -0.002), (0, 90, 0), 6, b=0)
            q = q + d * h
            a += curl[min(i + 1, len(curl) - 1)]


def ram():
    """Slide of the press and the iron hand bolted under it. Its origin is on
    the axis of the screw, where it carries it."""
    p = Prop("fer-ram")
    ob = p.box("iron.cast", (0.405, 0.125, 0.105), (0, 0, -0.052), b=0.008, segments=1, cell=0.10)
    P.sooty(ob, lambda v: 0.35 + 0.5 * noise.noise(v * 9))
    p.turn("brass.old", [(0.062, 0), (0.062, 0.020), (0.044, 0.034), (0, 0.034)], 8, smooth=20)
    for s in (-1, 1):
        p.box("brass.old", (0.012, 0.075, 0.090), (s * 0.207, 0, -0.052), b=0.002, segments=1)
        # Springs that lift the hand off its customer.
        turns = [(0.0145 + (0.0035 if i % 2 else -0.0015), -0.105 - 0.0052 * i) for i in range(13)][::-1]
        p.turn("steel.dull", turns, 7, (s * 0.150, 0, 0), smooth=70)
    # Wrist, back of the hand and its rivets; the palm looks at the anvil and
    # at whoever stands in front of it. Larger than any hand it will meet.
    with p.move((0, 0, 0.0312), scale=1.3):
        gauntlet(p)
    return W.finished(p, 0.12, False, 0.25)


def gauntlet(p):
    p.turn("iron.soot", [(0.030, -0.186), (0.036, -0.176), (0.036, -0.150), (0.026, -0.138), (0.026, -0.104)], 10, smooth=35)
    out = [(-0.032, -0.176), (0.032, -0.176), (0.050, -0.212), (0.053, -0.258), (0.046, -0.276), (-0.046, -0.276), (-0.053, -0.256), (-0.048, -0.210)]
    p.plate("iron.soot", out, 0.020, (0, 0.010, 0), b=0.004)
    p.plate("leather.pad", [(a * 0.84, -0.226 + (b + 0.226) * 0.84) for a, b in out], 0.016, (0, -0.006, 0), b=0.003)
    T.rivets(p, [((a, 0.020, b), (0, 1, 0)) for a in (-0.034, 0, 0.034) for b in (-0.200, -0.255)], 0.0065, "brass.old", 6)
    for i, (x, long, splay, curl) in enumerate(((-0.040, 0.098, 9, (14, 26, 30)), (-0.0135, 0.114, 3, (10, 22, 24)), (0.0135, 0.110, -3, (16, 30, 32)), (0.040, 0.086, -10, (8, 18, 22)))):
        finger(p, (x, 0.004, -0.272), long, splay, curl)
    finger(p, (0.056, -0.004, -0.222), 0.090, -46, (22, 16, 26), 0.0195)


def screw():
    """Screw and flying bar. Origin on the axis, at the height of the ram."""
    p = Prop("fer-screw")
    low, high, n = 0.020, 0.600, 15
    pitch = (high - low) / n
    turns = []
    for i in range(n):
        z = low + pitch * i
        turns += [(0.0325, z), (0.0420, z + pitch * 0.22), (0.0420, z + pitch * 0.50), (0.0325, z + pitch * 0.72)]
    ob = p.turn("steel.dull", [*turns, (0.0325, high)], 9, smooth=60)
    P.sooty(ob, lambda v: 0.5)
    top = BAR - RAM
    p.turn("iron.cast", [(0.034, top - 0.082), (0.066, top - 0.070), (0.074, top - 0.045), (0.074, top + 0.045), (0.060, top + 0.062), (0.030, top + 0.066), (0.030, top + 0.096), (0, top + 0.100)], 10, smooth=35)
    # Forged bar, swept a little up to its balls.
    reach = 0.495
    path = [Vector((x, 0, top + 0.030 * (abs(x) / reach) ** 2)) for x in (-reach, -0.30, -0.10, 0.10, 0.30, reach)]
    p.sweep("iron.cast", path, P.rrect(0.050, 0.036, 0.008, 1), up=(0, 0, 1), smooth=40, scales=[0.80, 0.95, 1.18, 1.18, 0.95, 0.80])
    for s in (-1, 1):
        ob = p.turn("metal.minium", [(0, -0.088), (0.040, -0.080), (0.074, -0.050), (0.090, 0.0), (0.074, 0.050), (0.040, 0.080), (0.024, 0.086), (0.024, 0.100), (0, 0.102)], 14, (s * reach, 0, top + 0.030), smooth=60)
        P.sooty(ob, lambda v: 0.45 + 0.6 * noise.noise(v * 8))
        P.worn(ob, lambda v: max(0.0, 0.3 + noise.noise(v * 13)))
    # Handle by which it was swung.
    with p.move((reach, 0, top - 0.055)):
        p.rod("iron.cast", 0.0105, 0.13, (0, 0, -0.125), sides=7, b=0)
        p.turn("varnish", [(0.012, -0.265), (0.020, -0.250), (0.0215, -0.180), (0.016, -0.118), (0.011, -0.112)], 9, smooth=60)
    return W.finished(p, 0.10, False)


def anvil(p):
    """Block with the hollow of a hand, and what stayed in it."""
    y = AXIS - 0.045
    ob = p.box("iron.cast", (0.255, 0.235, 0.110), (0, y, BED + 0.055), b=0.010, segments=1, cell=0.07)
    P.bloody(ob, P.blot((0.02, y - 0.05, BED + 0.115), 0.125, 5, 0.5, 14, (1, 1.1, 1.3)))
    p.box("iron.cast", (0.330, 0.290, 0.030), (0, y, BED + 0.012), b=0.006, segments=1)
    p.screws("steel.dull", [(a, y + b, BED + 0.027) for a in (-0.147, 0.147) for b in (-0.125, 0.125)], (0, 0, 1), 0.011)
    top = BED + 0.110
    # A hand, palm up, under the belt that held its arm.
    up = Vector((0, 0, 1))
    hand = C.limb(["Bip01 R Hand", "Bip01 R Finger"], {**{f"Bip01 R {b}": up for b in ("UpperArm", "Forearm", "Hand")}}, triangles=420)
    hand.data.materials[0] = P.M("wax.skin")
    P.grain_uv(hand)
    co = [v.co for v in hand.data.vertices]
    low, mid = min(q.z for q in co), sum(co, Vector()) / len(co)
    f.place(hand, (-mid.x, -mid.y, -low))
    P.bloody(hand, lambda v: 1.0 if v.z < 0.035 else max(0.0, min(1.0, 0.75 + 1.5 * noise.noise(v * 26))))
    f.place(hand, rot=(84, 0, 0))
    f.place(hand, (0.010, y + 0.112, top + 0.026), (0, 0, 14))
    p.add(hand)
    w = 0.036
    p.strap("leather.belt", [(-0.128, y + 0.070, top - 0.055), (-0.130, y + 0.070, top - 0.004), (-0.105, y + 0.070, top + 0.012), (-0.040, y + 0.070, top + 0.047), (0.050, y + 0.070, top + 0.047), (0.105, y + 0.070, top + 0.012), (0.130, y + 0.070, top - 0.004), (0.128, y + 0.070, top - 0.055)], w, 0.0045, (0, 0, 1))
    p.buckle((0.078, y + 0.070, top + 0.034), (0, 30, 90), 0.050, 0.040, "steel.dull")
    p.strap("leather.belt", [(-0.128, y - 0.055, top - 0.050), (-0.136, y - 0.058, top - 0.002), (-0.150, y - 0.062, top - 0.030), (-0.156, y - 0.066, top - 0.110)], w, 0.0045, (-1, 0, 0.2), 2)


def machine():
    p = Prop("main-de-fer")
    w, y0, y1, z0, z1 = 0.90, FRONT, 0.34, 0.11, BED - 0.020
    x, z, a, b = -0.140, 0.455, 0.440, 0.300
    # Plinth cast in one piece, bolted to the stones.
    ob = p.box("iron.cast", (w + 0.10, y1 - y0 + 0.10, 0.105), (0, (y0 + y1) / 2, 0.052), b=0.014, segments=1, cell=0.24)
    P.sooty(ob, lambda v: 0.45 + 0.4 * noise.noise(v * 5))
    for s in (-1, 1):
        p.turn("iron.cast", [(0.026, 0), (0.026, 0.024), (0.012, 0.025), (0.012, 0.044), (0, 0.044)], 6, (s * (w / 2 + 0.018), y0 - 0.012, 0.105), smooth=20)
    W.casing(p, "metal.minium", w, y0, y1, z0, z1, [W.mouth(x, z, a, b)], seed=7)
    W.band(p, -w / 2 + 0.036, w / 2 - 0.036, y0, 0.668)
    W.glazed(p, x, z, a, b, y0, 0.215, hub=(0.10, 0.05), cuts=9, gone=(0, 1, 2, 4, 5, 6, 8, 11, 12, 14, 16))
    # Bottles stacked like shells, caps toward the breech; some have been fired.
    r, floor = 0.0345, z - b / 2
    for row, slots in enumerate(((0, 1, 2, 3, 4, 5), (0, 1, 3, 4), (1, 3))):
        for k in slots:
            W.tonic(p, (x + (k - 2.5) * r * 2.03 + row * r, y0 + 0.202, floor + r + row * r * 1.75), 0.172, 0.0325, rot=(90, 0, rnd(-3, 3)), label=False)
    W.tray(p, x, y0 - 0.001, 0.165, 0.44, 0.17, 0.080)
    # Tons on the screw, the cock of the oil, the count of the pieces made.
    W.meter(p, (0.270, y0 - 0.002, 0.500), r=0.092, ticks=9, red=0.35)
    p.tube("brass.old", [(0.270, y0 - 0.012, 0.390), (0.270, y0 - 0.012, 0.205), (0.330, y0 - 0.012, 0.205), (0.330, y0 + 0.02, 0.205)], 0.0085, 6)
    W.tap(p, (0.270, y0 - 0.012, 0.300), long=0.032)
    for s in (-1, 1):
        column(p, s)
    crosshead(p)
    anvil(p)
    # Work lamp over the anvil, on a flexible arm; its twin was torn off.
    arm = P.spline([Vector((-0.355, AXIS - 0.095, 1.700)), Vector((-0.400, AXIS - 0.190, 1.710)), Vector((-0.355, AXIS - 0.290, 1.660)), Vector((-0.265, AXIS - 0.315, 1.585))], 4)
    p.tube("brass.old", arm, 0.0095, 6)
    with p.move(tuple(arm[-1]), (-18, -32, 0)):
        p.turn("metal.soot", [(0.018, 0.018), (0.024, 0.004), (0.058, -0.034), (0.075, -0.066), (0.071, -0.064), (0.053, -0.032), (0.016, -0.002)], 14, smooth=40)
        p.turn("bulb", [(0.014, -0.004), (0.018, -0.030), (0.029, -0.058), (0.021, -0.084), (0, -0.090)][::-1], 8, smooth=80)
    p.tube("brass.old", [(0.355, AXIS - 0.095, 1.700), (0.385, AXIS - 0.150, 1.710), (0.392, AXIS - 0.175, 1.660)], 0.0095, 6)
    for i in range(3):
        p.tube("burlap.wire", [(0.392, AXIS - 0.175, 1.664), (0.392 + 0.008 * (i - 1), AXIS - 0.182, 1.630), (0.392 + 0.022 * (i - 1), AXIS - 0.200 - 0.006 * i, 1.595)], 0.0022, 3)
    W.jar_lamp(p, (0.330, y0 + 0.055, BED + 0.002), r=0.024, h=0.080)
    # Pieces waiting for their hand, on a hook at the side.
    p.tube("iron.cast", [(w / 2, -0.10, 0.620), (w / 2 + 0.050, -0.10, 0.615), (w / 2 + 0.058, -0.10, 0.640)], 0.006, 5)
    for i, (dy, long, lean) in enumerate(((-0.006, 0.100, 6), (0.012, 0.088, -9), (0.002, 0.112, -2))):
        with p.move((w / 2 + 0.030 + 0.011 * i, -0.10 + dy, 0.608 - 0.012 * i), (lean, 0, 90 + 20 * i)):
            p.tube("steel.dull", [(0, 0, 0.012), (0, 0, -0.045)], 0.0018, 3)
            finger(p, (0, 0, -0.045), long, 0, (4, 12, 16), 0.0170)
    W.armoured(p, [(-w / 2 - 0.005, 0.22, 0.42), (-w / 2 - 0.075, 0.23, 0.36), (-w / 2 - 0.105, 0.27, 0.15), (-w / 2 - 0.150, 0.36, 0.022), (-w / 2 - 0.190, 0.60, 0.020)], 0.019, sides=5)
    W.litter(p, [(-0.34, 0.20, BED - 0.002, 0.10), (0.24, 0.27, BED - 0.002, 0.11)], 7)
    return W.finished(p, 0.42)


PROPS = {"main-de-fer": machine, "fer-ram": ram, "fer-screw": screw,
         "fer-needle": lambda: W.needle("fer-needle", 0.092), "fer-pane": lambda: W.backlight("fer-pane", 0.44, 0.30, 3)}
