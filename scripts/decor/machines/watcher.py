# « Œil du Veilleur »: what an oculist of VESPER made of his lens. The patient
# laid his chin in the rest; something looked back.
import math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)
FRONT, DECK = -0.17, 0.90
# Centre and lean of the great drum, its radius, the radius of the eye.
HEAD, LEAN, R, BALL = Vector((0, 0.115, 1.790)), 11, 0.445, 0.200
RINGS = [0.379, 0.355, 0.331, 0.307, 0.283, 0.262, 0.242]

P.PALETTE.update({
    "wax.sclera": ((0.330, 0.270, 0.195), 0.36, 0.3),
    "ceramic.iris": ((0.050, 0.075, 0.056), 0.35, 0.8),
    "ceramic.fibre": ((0.170, 0.135, 0.050), 0.35, 0.8),
    "ceramic.pupil": ((0.004, 0.004, 0.005), 0.12, 0.8),
    "ceramic.vein": ((0.200, 0.016, 0.012), 0.35, 0.8),
    "leather.lid": ((0.255, 0.145, 0.095), 0.75, 0.5),
    "ceramic.dusk": ((0.170, 0.155, 0.120), 0.8, 0.8),
})


def on_ball(r, a, e):
    """Point of a ball looking to -y: `e` degrees from its pole, at angle `a`."""
    a, e = math.radians(a), math.radians(e)
    return Vector((r * math.sin(e) * math.cos(a), -r * math.cos(e), r * math.sin(e) * math.sin(a)))


def eye():
    """The eye itself, turning about its middle. Only what looks out exists."""
    p = Prop("veilleur-eye")
    sides = 26
    white = p.turn("wax.sclera", [(BALL * math.sin(math.radians(e)), BALL * math.cos(math.radians(e))) for e in (112, 96, 82, 68, 54, 42, 32, 25)], sides, rot=(90, 0, 0), smooth=80)
    # Red toward the corners, where the lids rub.
    P.bloody(white, lambda v: max(0.0, min(0.75, 1.3 * (Vector((v.x, 0, v.z * 0.7)).length / BALL - 0.62) + 0.5 * noise.noise(v * 24))))
    cap = lambda e, lift: (BALL * math.sin(math.radians(e)), BALL * math.cos(math.radians(e)) + lift)
    p.turn("ceramic.pupil", [cap(26.5, 0.0004), cap(23.0, 0.0018)], sides, rot=(90, 0, 0), smooth=80)
    p.turn("ceramic.iris", [cap(23.4, 0.0014), cap(17, 0.0022), cap(9.5, 0.0006)], sides, rot=(90, 0, 0), smooth=80)
    fibres = []
    for i in range(46):
        a, long, w = 360 * i / 46 + rnd(-3, 3), rnd(15.5, 22.5), rnd(0.7, 2.0)
        at = lambda e, d: on_ball(BALL + 0.0030, a + d, e)
        fibres.append([at(9.8, -w * 1.7), at(9.8, w * 1.7), at(long, w * 0.6), at(long, -w * 0.6)])
    p.add(W.flat("ceramic.fibre", fibres))
    p.turn("ceramic.pupil", [cap(10.6 + 0, 0.0034), (0, BALL + 0.0060)], 20, rot=(90, 0, 0), smooth=80)
    # Vessels: from the edge toward the iris, forking on the way.
    for i in range(15):
        a, e, width = 24 * i + rnd(-8, 8), rnd(78, 88), rnd(0.0016, 0.0030)
        stop, line = rnd(31, 48), []
        while e > stop:
            line.append((a, e))
            a, e = a + rnd(-9, 9), e - rnd(5, 9)
        lines = [line]
        if len(line) > 3:
            a, e = line[len(line) // 2]
            lines.append([(a, e), (a + rnd(6, 13) * random.choice((-1, 1)), e - 7), (a + rnd(9, 20) * random.choice((-1, 1)), e - 15)])
        for path in lines:
            pts = [on_ball(BALL + 0.0007, *q) for q in path]
            quads = []
            for k, (u, v) in enumerate(zip(pts, pts[1:])):
                side = (v - u).cross(u).normalized()
                w0, w1 = width * (1 - 0.8 * k / len(pts)), width * (1 - 0.8 * (k + 1) / len(pts))
                quads.append([u - side * w0, u + side * w0, v + side * w1, v - side * w1])
            p.add(W.flat("ceramic.vein", quads))
    return W.finished(p, 0.03, False, 0)


def lid():
    """Upper lid: leather sewn on an iron hoop, lashes of copper wire. Its edge
    lies on the horizon of the eye; it opens backwards, about x."""
    p = Prop("veilleur-lid")
    r = BALL + 0.0075
    rows = []
    for e in (0, 10, 24, 40, 58, 76):
        c, s = math.cos(math.radians(e)), math.sin(math.radians(e))
        rows.append([(r * math.sin(math.radians(q)), -r * math.cos(math.radians(q)) * c, r * math.cos(math.radians(q)) * s) for q in range(-90, 91, 15)])
    skin = P.outward(P.loft("leather.lid", rows, False, False, 70, False), lambda c: c)
    P.warp(skin, lambda v: v * (1 + 0.020 * noise.noise(v * 32) * min(1.0, abs(v.z) * 30)))
    P.sooty(skin, lambda v: 0.25 + 0.6 * abs(noise.noise(Vector((v.x * 10, v.z * 55, 2)))))
    P.bloody(skin, lambda v: max(0.0, min(1.0, 1.0 - v.z / 0.016)) * (0.5 + noise.noise(v * 40)))
    p.add(skin)
    edge = [Vector((r * math.sin(math.radians(q)), -r * math.cos(math.radians(q)), 0.0005)) for q in range(-90, 91, 15)]
    p.tube("leather.lid", edge, 0.0062, 5)
    for i in range(17):
        a = -72 + 9 * i + rnd(-2, 2)
        q = Vector((r * math.sin(math.radians(a)), -r * math.cos(math.radians(a)), 0.002))
        d = q.normalized()
        # Stitches behind the edge, and what they hold.
        s = Vector((r * math.sin(math.radians(a)), -r * math.cos(math.radians(a)) * 0.985, r * 0.15 * math.cos(math.radians(a))))
        p.tube("burlap.wire", [s * 1.012 + Vector((-0.003, 0, 0.006)), s * 1.022, s * 1.012 + Vector((0.003, 0, -0.006))], 0.0013, 3)
        if i % 8 != 5:
            p.tube("brass.copper", [q, q + d * 0.020 + Vector((0, 0, 0.005)), q + d * rnd(0.030, 0.040) + Vector((rnd(-0.004, 0.004), 0, rnd(0.016, 0.024)))], 0.0013, 3)
    return W.finished(p, 0.05, False)


def drum(p):
    """Great lens: a kettle of teal sheet, targets of black and grey enamel, a
    crown of small bulbs. Local z looks to the patient."""
    n = 28
    with p.move(tuple(HEAD), (90 + LEAN, 0, 0)):
        shell = p.turn("metal.teal", [(0, -0.235), (0.170, -0.225), (0.310, -0.170), (0.405, -0.085), (R - 0.006, 0.010), (R - 0.006, 0.060)], n, smooth=50)
        P.sooty(shell, lambda v: 0.4 + 0.6 * noise.noise(v * 5))
        rim = p.turn("iron.cast", [(R - 0.006, 0.050), (R + 0.010, 0.056), (R + 0.010, 0.096), (R - 0.012, 0.106), (R - 0.066, 0.100), (R - 0.068, 0.084)], n, smooth=30)
        P.sooty(rim, lambda v: 0.4)
        T.rivets(p, [((math.cos(math.tau * (i + 0.5) / 20) * (R + 0.010), math.sin(math.tau * (i + 0.5) / 20) * (R + 0.010), 0.077), (math.cos(math.tau * (i + 0.5) / 20), math.sin(math.tau * (i + 0.5) / 20), 0)) for i in range(20)], 0.0085, "iron.cast", 5)
        # The rings patients had to stare at, going down to the eye.
        for i, (a, b) in enumerate(zip([R - 0.066, *RINGS], RINGS)):
            depth = lambda r: 0.018 + 0.068 * (r - RINGS[-1]) / (R - 0.066 - RINGS[-1])
            ring = p.add(P.outward(P.turn("painted.black" if i % 2 else "ceramic.dusk", [(a, depth(a)), (b, depth(b))], n, smooth=80), (0, 0, 1)))
            P.sooty(ring, lambda v: max(0.0, 0.25 + 0.9 * noise.noise(v * 7)))
        # Socket: brass throat, darkness behind the ball.
        p.turn("brass.old", [(RINGS[-1] + 0.004, 0.016), (RINGS[-1] + 0.002, 0.036), (RINGS[-1] - 0.014, 0.036), (RINGS[-1] - 0.022, 0.006), (RINGS[-1] - 0.024, -0.060)], n, smooth=35)
        p.turn("ceramic.black", [(RINGS[-1] - 0.024, -0.060), (0, -0.075)], 14, smooth=35)
        for i in range(12):
            a = math.tau * (i + 0.5) / 12
            at = (math.cos(a) * (R - 0.033), math.sin(a) * (R - 0.033), 0.102)
            p.turn("brass.old", [(0.0175, 0), (0.0175, 0.010), (0.010, 0.014), (0, 0.014)], 7, at, smooth=35)
            if i in (1, 4, 5, 9):
                continue
            p.turn("bulb", [(0.0085, 0.012), (0.0150, 0.026), (0.0105, 0.040), (0, 0.044)], 6, at, smooth=80)


def yoke(p):
    """Turned pillar, and the fork in which the drum hangs."""
    y = HEAD.y + 0.030
    p.turn("iron.cast", [(0.175, 0.0), (0.175, 0.022), (0.110, 0.042), (0.070, 0.090), (0.056, 0.170), (0.066, 0.205), (0.085, 0.222), (0.085, 0.245), (0.060, 0.262), (0.056, 0.330), (0, 0.332)], 14, (0, y, DECK), smooth=40)
    T.rivets(p, [((math.cos(math.tau * i / 6) * 0.145, y + math.sin(math.tau * i / 6) * 0.145, DECK + 0.030), (0, 0, 1)) for i in range(6)], 0.014, "iron.cast", 6)
    reach = R + 0.052
    path = [Vector((math.cos(math.radians(a)) * reach, y, HEAD.z + math.sin(math.radians(a)) * reach)) for a in range(180, 361, 15)]
    path = [path[0] + Vector((0, 0, 0.060)), *path, path[-1] + Vector((0, 0, 0.060))]
    n = len(path) - 1
    ob = p.sweep("iron.cast", path, P.rrect(0.034, 0.066, 0.008, 1), up=(1, 0, 0), smooth=50, scales=[0.9 + 0.5 * math.sin(math.pi * i / n) for i in range(n + 1)])
    P.sooty(ob, lambda v: 0.35 + 0.5 * noise.noise(v * 6))
    for s in (-1, 1):
        with p.move((s * reach, y, HEAD.z), (0, s * 90, 0)):
            p.turn("brass.old", [(0.030, -0.070), (0.030, 0.012), (0.052, 0.016), (0.056, 0.030), (0.050, 0.044), (0.020, 0.048), (0, 0.048)], 9, smooth=30)


def rest(p):
    """Where the patient put his head: a cup for the chin, a band for the brow,
    a belt behind, and what kept his lids apart."""
    y, x = FRONT - 0.230, 0.128
    for s in (-1, 1):
        p.tube("steel.dull", [(s * x, FRONT + 0.03, DECK + 0.030), (s * x, y, DECK + 0.030), (s * x, y, 1.500)], 0.0090, 6, bend=0.045, steps=3)
        p.turn("brass.old", [(0.017, 0), (0.017, 0.034), (0, 0.036)], 7, (s * x, y, 1.205), smooth=30)
        p.turn("brass.old", [(0.015, 0), (0.015, 0.024), (0, 0.030)], 7, (s * x, y, 1.488), smooth=30)
    p.tube("steel.dull", [(-x, y, 1.222), (x, y, 1.222)], 0.0070, 6)
    # Cup, worn leather, stained by all the mouths above it.
    cup = p.grid("leather.pad", 0.110, 0.085, 6, 4, lambda a, b: (a, y - 0.004 + b, 1.250 + 3.4 * a * a + 2.2 * b * b))
    P.bloody(cup, P.blot((0.015, y - 0.02, 1.25), 0.05, 4, 0.5, 18))
    p.add(P.outward(P.plate("iron.cast", P.rrect(0.112, 0.088, 0.02, 1), 0.006, (0, y - 0.004, 1.236), (90, 0, 0), b=0.001), (0, 0, -1)))
    band = [Vector((a, y - 0.030 + 5.0 * a * a, 1.488)) for a in (-x, -0.085, -0.042, 0.0, 0.042, 0.085, x)]
    p.strap("leather.pad", band, 0.040, 0.007, (0, 1, 0))
    p.strap("leather.belt", [(-x, y + 0.012, 1.400), (-x - 0.018, y + 0.020, 1.396), (-x - 0.030, y + 0.022, 1.330), (-x - 0.024, y + 0.018, 1.235), (-x - 0.032, y + 0.020, 1.160)], 0.032, 0.004, (-1, 0, 0), 2)
    p.buckle((-x - 0.032, y + 0.020, 1.145), (90, 0, 90), 0.044, 0.034, "steel.dull")
    p.strap("leather.belt", [(x, y + 0.012, 1.400), (x + 0.016, y + 0.018, 1.392), (x + 0.022, y + 0.018, 1.300)], 0.032, 0.004, (1, 0, 0), 2)
    # Two wire specula on jointed arms, at the height of the eyes.
    for s in (-1, 1):
        p.tube("steel.dull", [(s * x, y, 1.440), (s * (x + 0.030), y - 0.030, 1.448), (s * 0.075, y - 0.058, 1.424), (s * 0.034, y - 0.046, 1.420)], 0.0030, 4)
        for k in (-1, 1):
            p.tube("steel.dull", [(s * 0.034, y - 0.046, 1.420), (s * 0.038, y - 0.040, 1.420 + k * 0.010), (s * 0.024, y - 0.030, 1.420 + k * 0.014), (s * 0.012, y - 0.036, 1.420 + k * 0.011)], 0.0018, 3)


def trial(p):
    """Trial lenses on a jointed arm, swung aside from the last patient."""
    a = Vector((R - 0.055, HEAD.y - 0.085, HEAD.z - 0.235))
    joints = [a, a + Vector((0.075, -0.080, -0.065)), a + Vector((0.050, -0.165, -0.150))]
    p.tube("brass.old", joints, 0.0075, 6)
    for q in joints:
        p.ball("brass.old", 0.0145, tuple(q), 7)
    end = joints[-1]
    for i, (turn, r) in enumerate(((-70, 0.046), (-22, 0.052), (28, 0.046), (80, 0.050))):
        t = math.radians(turn - 60)
        c = end + Vector((math.cos(t) * 0.095, -0.006 * i, math.sin(t) * 0.095))
        p.tube("brass.old", [tuple(end + Vector((0, -0.006 * i, 0))), tuple(end.lerp(c, 0.46) + Vector((0, -0.003 * i, 0)))], 0.0038, 4)
        p.turn("brass.old", [(r, -0.0045), (r + 0.0045, 0), (r, 0.0045), (r - 0.004, 0)], 12, tuple(c), (90, 0, 0), 60)
        if i != 2:
            p.add(f.place(W.flat("glass.filth", [[(math.cos(math.tau * k / 12) * r, 0, math.sin(math.tau * k / 12) * r) for k in range(12)]]), tuple(c)))


def glass_eyes(p, x, y, z):
    """Tray of glass eyes, one missing: they all look at the pane."""
    p.box("oldwood", (0.300, 0.060, 0.016), (x, y, z + 0.008), b=0.002, segments=1)
    for i in range(6):
        if i == 4:
            continue
        with p.move((x - 0.125 + 0.050 * i, y - 0.006, z + 0.036), (rnd(-10, 16), 0, rnd(-26, 26))):
            r = 0.0185
            p.ball("wax.sclera", r, sides=9)
            p.turn("ceramic.iris" if i % 2 else "ceramic.fibre", [(r * 0.56, 0), (0, r * 0.13)], 8, (0, -r * 0.855, 0), (90, 0, 0), 70)
            p.turn("ceramic.pupil", [(r * 0.26, 0), (0, r * 0.08)], 7, (0, -r * 0.955, 0), (90, 0, 0), 70)


def machine():
    p = Prop("oeil-du-veilleur")
    w, y0, y1, z0, z1 = 0.70, FRONT, 0.38, 0.20, DECK - 0.020
    x, z, a, b = 0.0, 0.590, 0.500, 0.205
    W.casing(p, "metal.teal", w, y0, y1, z0, z1, [W.mouth(x, z, a, b)], seed=11)
    W.band(p, -w / 2 + 0.036, w / 2 - 0.036, y0, 0.730)
    W.glazed(p, x, z, a, b, y0, 0.170, hub=(-0.12, 0.03), cuts=9, gone=(0, 1, 2, 3, 6, 8, 10, 13, 15))
    for i, q in enumerate((-0.195, -0.117, -0.039, 0.117, 0.195)):
        W.tonic(p, (q, y0 + 0.125 + rnd(-0.008, 0.008), z - b / 2), 0.172, 0.032, label=i != 1)
    glass_eyes(p, -0.02, y0 + 0.050, z - b / 2)
    for s in (-1, 1):
        W.paw(p, (s * 0.29, y0 + 0.06, 0), s, -1, z0)
        W.paw(p, (s * 0.29, y1 - 0.06, 0), s, 1, z0, plain=True)
    W.tray(p, 0.0, y0 - 0.001, 0.355, 0.36, 0.165, 0.072)
    yoke(p)
    drum(p)
    rest(p)
    trial(p)
    # Wheel that raised the pillar, and the drawer of the prescriptions.
    with p.move((-w / 2, 0.10, 0.60), (0, -90, 0)):
        p.turn("iron.cast", [(0.040, 0), (0.040, 0.012), (0.016, 0.018), (0.014, 0.055), (0, 0.055)], 9, smooth=30)
        T.handwheel(p, (0, 0, 0.055), (0, 0, 0), 0.105, "painted.black", 4, 0.2, 16)
    # From the drum to the pillar, from the cabinet to the wall.
    W.armoured(p, [HEAD + Vector((0.10, 0.215, -0.10)), HEAD + Vector((0.14, 0.300, -0.28)), Vector((0.12, 0.330, 1.22)), Vector((0.10, 0.300, DECK + 0.01))], 0.015, sides=5)
    W.armoured(p, [(0.24, 0.30, z0 + 0.01), (0.27, 0.34, 0.09), (0.40, 0.40, 0.022), (0.56, 0.48, 0.020), (0.66, 0.66, 0.018)], 0.018, sides=5)
    W.litter(p, [(-0.20, 0.24, DECK - 0.002, 0.10), (0.24, 0.02, DECK - 0.002, 0.07)], 9)
    return W.finished(p, 0.42)


PROPS = {"oeil-du-veilleur": machine, "veilleur-eye": eye, "veilleur-lid": lid,
         "veilleur-pane": lambda: W.backlight("veilleur-pane", 0.50, 0.205, 4)}
