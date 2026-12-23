# « Sang de fer »: a transfusion apparatus. Three jars hang from a gallows, a
# roller pump pushes what they hold through rubber, an arm is strapped beside.
import math
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)
FRONT = -0.14
PUMP, TRACK = Vector((0.115, FRONT - 0.010, 1.035)), 0.165


def around(r, degrees, y=0.0):
    a = math.radians(degrees)
    return Vector((math.cos(a) * r, y, math.sin(a) * r))


def jar(p, at, level=0.62, broken=False, r=0.112, h=0.37):
    """Glass carboy hung neck down in an iron cage; `at`: its hook. Returns
    where its tube begins."""
    with p.move(at, (rnd(-2, 2), rnd(-2, 2), rnd(0, 360))):
        top = -0.075
        wall = [(r * 0.55, top), (r * 0.93, top - 0.018), (r, top - 0.060), (r, top - h * 0.58), (r * 0.90, top - h * 0.70), (r * 0.46, top - h * 0.84), (r * 0.27, top - h * 0.92), (r * 0.27, top - h)]
        if broken:
            # The upper half is gone: a crown of thick glass over dry crust.
            n = 11
            ring = lambda rr, z: [(rr * math.cos(math.tau * i / n), rr * math.sin(math.tau * i / n), z) for i in range(n)]
            crown = [(x, y, top - h * (0.52 - 0.24 * abs(math.sin(i * 1.7)) * (i % 3 != 0))) for i, (x, y, _) in enumerate(ring(r, 0))]
            p.loft("glass.filth", [ring(r, top - h * 0.62), ring(r, top - h * 0.56), crown], start=False, end=False, smooth=60)
            z = top - h * 0.62
            fill = [(0, z - 0.012), (r * 0.5, z - 0.018), (r * 0.985, z)]
        else:
            z = top - h * (0.58 - 0.50 * level)
            p.turn("glass.filth", [(r * 0.55, top), (r * 0.93, top - 0.018), (r, top - 0.060), (r, z)] if z < top - 0.07 else [(r * 0.55, top), (r * 0.93, top - 0.018), (r, z)], 12, smooth=60)
            p.turn("iron.cast", [(r * 0.58, top - 0.004), (r * 0.58, top + 0.010), (0, top + 0.014)], 10, smooth=40)
            fill = [(0, z - 0.004), (r * 0.985, z)]
            # What the blood left on the glass when it went down.
            film = p.turn("ceramic.film", [(r * 0.965, z), (r * 0.965, z + rnd(0.03, 0.06))], 12, smooth=60)
            P.warp(film, lambda v: v + Vector((0, 0, 0.030 * noise.noise(Vector((v.x * 22, v.y * 22, 3))) if v.z > z + 0.01 else 0)))
        p.turn("ceramic.clot", [*fill, *([] if broken else [(r, top - h * 0.58)]), (r * 0.90, top - h * 0.70), (r * 0.46, top - h * 0.84), (r * 0.27, top - h * 0.92), (r * 0.27, top - h)], 10, smooth=60)
        # Stopper wired on.
        p.rod("rubber.hose", r * 0.36, 0.030, (0, 0, top - h - 0.022), sides=7, b=0)
        for z in (top - 0.045, top - h * 0.55):
            p.turn("iron.cast", [(r * 1.03, z - 0.010), (r * 1.03 + 0.005, z - 0.006), (r * 1.03 + 0.005, z + 0.006), (r * 1.03, z + 0.010)], 10, smooth=30)
        for i in range(4):
            c, s, q = math.cos(math.tau * i / 4), math.sin(math.tau * i / 4), r + 0.008
            line = [Vector((c * a, s * a, z)) for a, z in ((0.014, -0.020), (q * 0.72, top + 0.024), (q, top - 0.03), (q, top - h * 0.57), (q * 0.84, top - h * 0.74), (r * 0.40, top - h * 0.90))]
            p.add(P.worn(P.ribbon("iron.cast", line, [Vector((c, s, k)).normalized() for k in (1.5, 1.0, 0.1, -0.1, -0.7, -0.7)], 0.016, 0.0016), 0.3))
        p.turn("iron.cast", [(r * 0.49, top - h * 0.90 - 0.008), (r * 0.49, top - h * 0.90 + 0.008), (r * 0.42, top - h * 0.90 + 0.008)], 8, smooth=30)
        p.tube("iron.cast", [(0.016 * math.sin(math.tau * i / 5), 0, -0.010 - 0.016 * math.cos(math.tau * i / 5)) for i in range(5)], 0.0042, 3, closed=True)
    return Vector(at) + Vector((0, 0, top - h - 0.022))


def gallows(p, z0):
    """Two cast posts, a pointed arch of flat iron, a rail for the jars."""
    for s in (-1, 1):
        p.turn("iron.cast", [(0.040, 0), (0.040, 0.018), (0.020, 0.040), (0.017, 0.36), (0.026, 0.378), (0.026, 0.40), (0.016, 0.415), (0.015, 0.50)], 7, (s * 0.415, 0.16, z0), smooth=40)
    side = P.spline([Vector((x, 0.16, z0 + z)) for x, z in ((0.415, 0.49), (0.400, 0.60), (0.300, 0.71), (0.14, 0.775), (0.0, 0.835))], 2)
    path = side + [Vector((-q.x, q.y, q.z)) for q in side[-2::-1]]
    p.sweep("iron.cast", path, [(-0.004, -0.024), (0.004, -0.024), (0.004, 0.024), (-0.004, 0.024)], up=(1, 0, 0), smooth=50)
    rail = z0 + 0.635
    p.tube("iron.cast", [(-0.375, 0.16, rail), (0.375, 0.16, rail)], 0.0125, 7)
    for x in (-0.12, 0.12):
        p.tube("iron.cast", [(x, 0.16, rail), (x * 1.1, 0.16, z0 + 0.785)], 0.0055, 5)
    return rail


def pump(p, source):
    """The horseshoe in which the rollers crush the tube, from the manifold at
    `source` to the spout over the tray. The rotor is a prop of its own."""
    r = TRACK
    with p.move(tuple(PUMP)):
        p.turn("iron.cast", [(r * 1.34, 0.0), (r * 1.34, 0.018), (r * 1.24, 0.026), (0, 0.026)], 22, rot=(90, 0, 0), smooth=35)
        # Track open below, where the tube comes in and goes out.
        p.sweep("painted.black", [around(r * 1.16, a, -0.050) for a in range(-52, 233, 19)], [(-0.013, -0.027), (0.013, -0.027), (0.013, 0.027), (-0.013, 0.027)], up=(1, 0, 0), smooth=50)
        T.rivets(p, [(around(r * 1.16, a, -0.077), (0, -1, 0)) for a in (-40, 30, 90, 150, 220)], 0.0125, "brass.old", 6)
        p.rod("steel.dull", 0.026, 0.030, (0, -0.026, 0), (90, 0, 0), 8, b=0)
    y = FRONT
    into = P.spline([source, (-0.395, 0.0, source.z + 0.012), (-0.425, -0.110, source.z - 0.04), (-0.428, y - 0.026, source.z - 0.15), (-0.424, y - 0.030, 1.20), (-0.405, y - 0.032, 0.98),
                     (-0.290, y - 0.045, 0.850), (-0.110, y - 0.058, 0.842), PUMP + around(r * 1.015, 228, -0.052)], 2)
    out = P.spline([PUMP + around(r * 1.015, -48, -0.052), (0.268, y - 0.066, 0.815), (0.215, y - 0.074, 0.705), (0.080, y - 0.080, 0.682), (0.030, y - 0.090, 0.600)], 3)
    p.tube("rubber.hose", [*into, *(PUMP + around(r * 1.015, a, -0.052) for a in range(205, -47, -23)), *out], 0.0125, 5)
    p.turn("brass.old", [(0.0165, 0), (0.0165, 0.020), (0.009, 0.026), (0.007, 0.060), (0.005, 0.060)], 7, (0.030, y - 0.090, 0.606), (180, 0, 0), 35)
    for x, z in ((-0.424, 1.24), (-0.300, 0.854)):
        p.box("brass.old", (0.040, 0.034, 0.012), (x, y - 0.014, z), (0, 0 if z > 1 else 90, 0), b=0.002, segments=1)


def rotor():
    p = Prop("sang-rotor")
    r, y = TRACK, -0.052
    for s in (-1, 1):
        out = []
        for k in range(3):
            a = 90 + 120 * k
            c = around(r * 0.76, a)
            out += P.arc(0.030, a - 80, a + 80, 3, (c.x, c.z))
            hollow = around(r * 0.30, a + 60)
            out.append((hollow.x, hollow.z))
        p.plate("iron.cast", out, 0.007, (0, y + s * 0.026, 0), b=0.0012 if s < 0 else 0)
    for k in range(3):
        at = around(r * 0.76, 90 + 120 * k, y)
        p.turn("rubber.black", [(0.022, -0.021), (0.029, -0.014), (0.029, 0.014), (0.022, 0.021)], 9, at, (90, 0, 0), 50)
        p.rod("brass.old", 0.0085, 0.010, at + Vector((0, -0.029, 0)), (90, 0, 0), 6, b=0)
    p.turn("brass.old", [(0.036, 0), (0.036, 0.012), (0.020, 0.022), (0.018, 0.034), (0, 0.036)], 10, (0, y - 0.028, 0), (90, 0, 0), 40)
    # A finger guard was welded on, after someone lost his.
    p.tube("iron.cast", [around(r * 0.52, a, y - 0.036) for a in range(20, 351, 33)], 0.0042, 4)
    return W.finished(p, 0.08, False)


def armrest(p, x):
    """Gutter of leather on a bracket, two belts, a stand for the needle."""
    z, y0, y1, r, n = 0.985, -0.44, 0.05, 0.078, 6
    stations = [y0 + (y1 - y0) * i / 6 for i in range(7)]
    with p.move((x, 0, z)):
        hollow = P.arc(r, 180, 360, n) + P.arc(r + 0.014, 360, 180, n)
        pad = p.loft("leather.pad", [[(a, y, b) for a, b in hollow] for y in stations], smooth=60)
        P.warp(pad, lambda v: v + Vector((0, 0, 0.007 * noise.noise(v * 11))))
        P.bloody(pad, P.blot((0.01, -0.22, -r), 0.12, 3, 0.4, 9, (1, 1.5, 1)))
        p.add(P.outward(P.loft("iron.cast", [[(a, y, b) for a, b in P.arc(r + 0.018, 180, 360, n)] for y in stations[::3]], False, False, 60, False), lambda c: Vector((c.x, 0, c.z))))
        T.rivets(p, [((s * (r + 0.007), y0 + 0.02 + 0.055 * i, 0.003), (0, 0, 1)) for i in range(9) for s in (-1, 1)], 0.0062, "brass.old", 5)
        w = 0.040
        # One belt undone in a hurry, both ends hanging; the other still closed.
        p.strap("leather.belt", [(-r - 0.010, -0.34, 0.012), (-r - 0.045, -0.345, 0.024), (-r - 0.062, -0.350, -0.050), (-r - 0.060, -0.356, -0.150), (-r - 0.070, -0.352, -0.215)], w, 0.004, (-1, 0, 0.3), 2)
        p.strap("leather.belt", [(r + 0.010, -0.34, 0.012), (r + 0.036, -0.34, 0.012), (r + 0.036, -0.34, -0.100)], w, 0.004, (1, 0, 0.3), 2)
        p.buckle((r + 0.037, -0.34, -0.118), (90, 0, 90), 0.052, 0.040, "steel.dull")
        p.strap("leather.belt", [(-r - 0.014, -0.10, -0.03), (-r - 0.008, -0.10, 0.018), (-0.04, -0.10, 0.036), (0.04, -0.10, 0.032), (r + 0.008, -0.10, 0.016), (r + 0.014, -0.10, -0.03)], w, 0.004, (0, 0, 1), 2)
        p.buckle((0.012, -0.10, 0.040), (0, 0, 90), 0.052, 0.044, "steel.dull")
        for y in (-0.03, -0.30):
            p.sweep("iron.cast", P.spline([(0, y, -r - 0.016), (0.02, y + 0.03, -0.20), (0.14, 0.02, -0.33)], 2), P.rrect(0.026, 0.014, 0, 1), up=(0, 1, 0), smooth=50)
        # Needle on its hose, clipped above the wrist.
        p.tube("steel.dull", [(0.130, 0.00, -0.02), (0.130, 0.00, 0.17), (0.10, -0.06, 0.205), (0.055, -0.14, 0.205)], 0.0055, 5)
        p.tube("rubber.hose", P.spline([(0.150, 0.030, 0.30), (0.115, -0.07, 0.265), (0.060, -0.150, 0.235), (0.043, -0.182, 0.150)], 3), 0.0070, 5)
        p.turn("brass.old", [(0.0085, 0), (0.0085, 0.012), (0.0022, 0.034), (0.0009, 0.040), (0, 0.105)], 6, (0.043, -0.182, 0.152), (180, 0, 0), 40)


def machine():
    p = Prop("sang-de-fer")
    w, y0, y1, z0, z1 = 0.92, FRONT, 0.50, 0.21, 1.46
    x, z, a, b = 0.0, 0.640, 0.66, 0.205
    W.casing(p, "metal.blood", w, y0, y1, z0, z1, [W.mouth(x, z, a, b)], seed=1)
    for q in (0.786, 1.300):
        W.band(p, -w / 2 + 0.036, w / 2 - 0.036, y0, q)
    W.glazed(p, x, z, a, b, y0, 0.15, hub=(0.07, 0.015), cuts=9, gone=(0, 2, 3, 4, 6, 8, 10, 12))
    for i, q in enumerate((-0.265, -0.175, -0.085, 0.09, 0.18)):
        W.tonic(p, (q, y0 + rnd(0.055, 0.085), z - b / 2), 0.172, 0.032, label=i != 3)
    # One fell over long ago, its neck toward the hole of the pane.
    W.tonic(p, (0.292, y0 + 0.035, z - b / 2 + 0.031), 0.172, 0.032, rot=(-90, 0, -14))
    for s in (-1, 1):
        W.paw(p, (s * 0.40, y0 + 0.06, 0), s, -1, z0)
        W.paw(p, (s * 0.40, y1 - 0.06, 0), s, 1, z0, plain=True)
    W.tray(p, 0.0, y0 - 0.001, 0.415, 0.46, 0.18, 0.072)
    # Enamel basin under everything that ever dripped.
    p.turn("painted.bone", [(0.10, 0.0), (0.145, 0.055), (0.167, 0.060), (0.167, 0.066), (0.143, 0.064), (0.098, 0.010)], 16, (0.03, -0.255, 0.0), smooth=45)
    p.turn("ceramic.clot", [(0.128, 0.040), (0.06, 0.037), (0, 0.036)], 12, (0.03, -0.255, 0.0), smooth=60)
    rail = gallows(p, z1 + 0.02)
    necks = [jar(p, (q, 0.16, rail + 0.004), level, broken) for q, level, broken in ((-0.262, 0.40, False), (0.0, 0.78, False), (0.262, 0, True))]
    # Three tubes into one brass manifold on the lid; the last was cut and left
    # to drip down the front.
    zm = z1 + 0.095
    p.tube("brass.old", [(-0.33, 0.03, zm), (0.30, 0.03, zm)], 0.0165, 8, ends=True)
    for q in (-0.23, 0.23):
        p.rod("brass.old", 0.012, 0.075, (q, 0.03, z1 + 0.02), sides=6, b=0)
    for i, (n, q) in enumerate(zip(necks, (-0.19, 0.0, 0.19))):
        W.tap(p, (q + 0.045, 0.018, zm))
        p.rod("brass.old", 0.0085, 0.040, (q, 0.03, zm + 0.008), sides=6, b=0)
        end = [(q + 0.02, 0.055, zm + 0.075), (q, 0.03, zm + 0.040)] if i < 2 else [n + Vector((0.010, -0.17, -0.085)), n + Vector((0.014, -0.315, -0.105)), n + Vector((0.016, -0.330, -0.200))]
        p.tube("rubber.hose", P.spline([n, n + Vector((0.004, -0.02, -0.038)), *end], 3), 0.0085, 4)
    pump(p, Vector((-0.335, 0.03, zm)))
    # Pressure of the donor, and the two taps nobody dared to close.
    W.meter(p, (-0.285, y0 - 0.002, 1.185), r=0.078, red=0.3)
    p.tube("brass.old", [(-0.285, y0 - 0.012, 1.095), (-0.285, y0 - 0.012, 0.935)], 0.0075, 6)
    for q in (0.965, 1.035):
        W.tap(p, (-0.285, y0 - 0.012, q), long=0.030)
    armrest(p, -0.605)
    # Quadrant of the lever, on the right side.
    with p.move((w / 2, 0.02, 0.98)):
        p.plate("iron.cast", [(-0.09, -0.11), (0.09, -0.11), (0.10, 0.06), *P.arc(0.115, 30, 150, 5), (-0.10, 0.06)], 0.014, (0.008, 0, 0), (0, 0, 90), b=0.0025)
        p.rod("steel.dull", 0.021, 0.034, (0.012, 0, 0), (0, 90, 0), 8, b=0)
        p.screws("steel.dull", [(0.0155, c, d) for c in (-0.07, 0.07) for d in (-0.09, 0.05)], (1, 0, 0), 0.0075)
    W.jar_lamp(p, (-0.375, -0.055, z1 + 0.022))
    W.jar_lamp(p, (0.375, -0.055, z1 + 0.022), broken=True)
    # Louvres of the motor, then what feeds it and what drains it.
    for i in range(5):
        p.box("iron.soot", (0.20, 0.016, 0.005), (0.27, y0 - 0.006, 0.262 + 0.022 * i), (38, 0, 0), b=0)
    p.add(W.flat("ceramic.black", [[(q, y0 - 0.0022, 0.250 + 0.022 * i + k) for q, k in ((0.17, 0), (0.37, 0), (0.37, 0.012), (0.17, 0.012))] for i in range(5)]))
    W.armoured(p, [(0.40, 0.30, 0.215), (0.43, 0.34, 0.10), (0.55, 0.36, 0.022), (0.68, 0.46, 0.020), (0.74, 0.62, 0.018)], 0.018)
    W.armoured(p, [(w / 2 + 0.01, 0.30, 0.55), (w / 2 + 0.09, 0.30, 0.50), (w / 2 + 0.12, 0.33, 0.25), (w / 2 + 0.17, 0.42, 0.022), (w / 2 + 0.20, 0.60, 0.020)], 0.015, sides=5)
    p.tube("iron.cast", [(-0.30, 0.10, 0.215), (-0.30, 0.10, 0.10), (-0.30, 0.20, 0.050), (-0.30, 0.62, 0.050)], 0.022, 6)
    W.litter(p, [(-0.10, 0.34, z1 + 0.018, 0.15), (0.33, 0.24, z1 + 0.018, 0.09)], 3)
    return W.finished(p, 0.45)


def lever():
    """Cast lever, its axis along x: thrown toward the player."""
    p = Prop("sang-lever")
    p.rod("iron.cast", 0.034, 0.026, (0.020, 0, 0), (0, 90, 0), 10, b=0.003)
    p.sweep("iron.cast", P.spline([(0.034, 0, 0), (0.036, 0.004, 0.10), (0.040, 0.0, 0.22), (0.052, 0, 0.315)], 2), P.rrect(0.026, 0.014, 0.005, 1), up=(0, 1, 0), smooth=50, scales=[1.4 - 0.08 * i for i in range(7)])
    p.turn("ceramic.bakelite", [(0.010, 0), (0.018, 0.012), (0.019, 0.045), (0.022, 0.085), (0.017, 0.108), (0, 0.114)], 9, (0.052, 0, 0.300), smooth=60)
    return W.finished(p, 0.06, False)


PROPS = {"sang-de-fer": machine, "sang-rotor": rotor, "sang-lever": lever,
         "sang-needle": lambda: W.needle("sang-needle", 0.078), "sang-pane": lambda: W.backlight("sang-pane", 0.66, 0.205, 1)}
