# « Générateur »: a farm engine, a dynamo at the end of its belt, and the slate
# board of a house that had to have light at any price. Somebody threw the
# switch before: his boots are still on the mat, his arm is still on the bar.
import math
import bpy
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import cloth as C
import clutter as L
import imaging as I
import stock as S
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)

P.PALETTE.update({
    "metal.moss": ((0.110, 0.175, 0.082), 0.95, 1.2),
    "metal.wheel": ((0.300, 0.026, 0.018), 0.95, 1.2),
    "oldwood.bar": ((0.062, 0.034, 0.020), 0.8, 1.0),
    "brass.bus": ((0.205, 0.088, 0.046), 0.85, 0.4),
    "ceramic.porcelain": ((0.185, 0.165, 0.130), 0.5, 0.8),
    "leather.burnt": ((0.060, 0.047, 0.041), 0.95, 0.5),
    "leather.coal": ((0.0125, 0.0095, 0.0085), 0.8, 0.5),
    "burlap.coil": ((0.085, 0.040, 0.026), 0.9, 0.5),
    "bone.burnt": ((0.150, 0.110, 0.078), 0.95, 0.3),
    "mud.ash": ((0.30, 0.29, 0.28), 0.95, 1.0),
    "limestone.board": ((0.027, 0.028, 0.032), 0.9, 1.4),
    "plaster.chalk": ((0.300, 0.290, 0.265), 0.95, 2.0),
})

# Middle of the flywheel and of the pulley, (x, z), and the plane of the belt.
WHEEL, RIM = Vector((-0.36, 0.64)), 0.430
PULLEY, DRUM = Vector((0.47, 0.43)), 0.102
BELT = -0.262
# Front of the slate; the switch: its middle, its hinge, its clips.
FACE = 0.060
SWITCH, HINGE, CLIPS = 0.220, 1.200, 1.505
AXLE = FACE - 0.055
POLES = (-0.085, 0.0, 0.085)
# Along the blades, from the hinge to the bar one takes them by.
REACH = 0.365


# ---------------------------------------------------------------------- engine
def bed(p):
    """Two railway sleepers and a cast frame, soaked with twenty years of oil."""
    for y in (-0.14, 0.33):
        ob = p.box("oldwood.tie", (1.56, 0.18, 0.105), (rnd(-0.01, 0.01), y, 0.052), (0, 0, rnd(-0.6, 0.6)), b=0.008, segments=1, long=0, cell=0.55)
        P.sooty(ob, lambda v: 0.4 + 0.5 * noise.noise(v * 6))
    ob = p.box("iron.cast", (1.46, 0.66, 0.075), (0, 0.10, 0.142), b=0.007, segments=1, cell=0.5)
    P.sooty(ob, lambda v: 0.5 + 0.5 * noise.noise(v * 5))
    T.rivets(p, [((x, -0.232, 0.142), (0, -1, 0)) for x in (-0.66, -0.36, 0.06, 0.36, 0.66)], 0.013, "iron.cast", 6)


def engine(p):
    x, y, top = WHEEL.x, 0.14, 1.045
    ob = p.box("metal.moss", (0.46, 0.50, 0.46), (x, y, 0.40), b=0.026, segments=1, cell=0.24)
    W.grimy(ob, 0.18, 0.63, 0.75, 0.15, 3)
    p.turn("iron.cast", [(0.112, 0), (0.112, 0.016), (0.080, 0.028), (0.060, 0.086), (0, 0.086)], 12, (x, y - 0.25, WHEEL.y), (90, 0, 0), 40)
    T.rivets(p, [((x + 0.094 * math.cos(a), y - 0.266, WHEEL.y + 0.094 * math.sin(a)), (0, -1, 0)) for a in [math.tau * i / 6 for i in range(6)]], 0.012, "iron.cast", 6)
    # Barrel in its cooling fins, one of them knocked off.
    fins = [(0, 0.62)]
    for i in range(6):
        z, r = 0.645 + 0.064 * i, 0.160 if i == 4 else 0.205
        fins += [(0.138, z), (r, z + 0.010), (r, z + 0.024)]
    ob = p.turn("iron.cast", [*fins, (0.138, top), (0, top)], 12, (x, y, 0), smooth=25)
    P.sooty(ob, lambda v: 0.35 + 0.5 * max(0.0, (v.z - 0.75) / 0.3))
    # Head, its nuts, two valves and the rocker that works them.
    ob = p.box("iron.cast", (0.33, 0.33, 0.085), (x, y, top + 0.040), b=0.012, segments=1, cell=0.17)
    P.sooty(ob, lambda v: 0.45 + 0.6 * noise.noise(v * 8))
    p.screws("iron.cast", [(x + a * 0.140, y + b * 0.140, top + 0.083) for a in (-1, 0, 1) for b in (-1, 1)], (0, 0, 1), 0.019)
    for s in (-1, 1):
        turns = [(0.0205 + (0.004 if i % 2 else -0.002), top + 0.085 + 0.0113 * i) for i in range(7)]
        p.turn("steel.dull", turns, 6, (x + s * 0.060, y - 0.055, 0), smooth=70)
        p.turn("brass.old", [(0.022, 0), (0.024, 0.008), (0, 0.014)], 7, (x + s * 0.060, y - 0.055, top + 0.153), smooth=40)
        # Rocker and its rod, which rises out of the crankcase.
        p.sweep("iron.cast", [(x + s * 0.060, y - 0.050, top + 0.172), (x + s * 0.075, y + 0.040, top + 0.182), (x + s * 0.090, y + 0.110, top + 0.168)], P.rrect(0.026, 0.018, 0.005, 1), up=(0, 0, 1), smooth=40, scales=[0.8, 1.2, 0.8])
        p.rod("steel.dull", 0.0085, 0.545, (x + s * 0.090, y + 0.235, 0.625), (12.5, 0, 0), 5, b=0)
    p.box("iron.cast", (0.200, 0.030, 0.100), (x, y + 0.042, top + 0.128), b=0)
    # What the governor turns on, at the side of the head.
    p.box("iron.cast", (0.120, 0.070, 0.018), (x + 0.195, y - 0.040, top + 0.070), b=0)
    # Maker's plate, and the door by which one looked at the crank.
    p.box("brass.old", (0.150, 0.004, 0.062), (x + 0.128, y - 0.252, 0.245), b=0.0012, segments=1)
    p.add(W.flat("paper.print", [[(x + 0.128 + a * 0.066, y - 0.2546, c), (x + 0.128 + b * 0.066, y - 0.2546, c), (x + 0.128 + b * 0.066, y - 0.2546, c + h), (x + 0.128 + a * 0.066, y - 0.2546, c + h)] for a, b, c, h in ((-0.90, 0.90, 0.254, 0.013), (-0.62, 0.62, 0.243, 0.004), (-0.90, -0.15, 0.227, 0.007), (0.05, 0.90, 0.227, 0.007))]))
    # Plug and its cloth lead.
    p.turn("ceramic.porcelain", [(0.017, 0), (0.017, 0.016), (0.011, 0.020), (0.009, 0.056), (0, 0.058)], 7, (x, y - 0.115, top + 0.083), (24, 0, 0), 45)
    p.tube("burlap.wire", P.spline([(x, y - 0.140, top + 0.134), (x + 0.030, y - 0.180, top + 0.150), (x + 0.130, y - 0.170, top + 0.060), (x + 0.205, y - 0.120, 0.90), (x + 0.215, y - 0.110, 0.62)], 2), 0.0058, 4)
    # Funnel for the oil, never closed since.
    p.turn("brass.old", [(0.010, 0), (0.010, 0.050), (0.034, 0.085), (0.031, 0.085), (0.008, 0.052)], 9, (x + 0.120, y - 0.080, top + 0.080), smooth=45)


def exhaust(p):
    """Stack bound in rope against the burns, under a cap that lost a leg."""
    x, y, z = WHEEL.x - 0.160, 0.140, 1.090
    p.turn("rust", [(0.062, -0.012), (0.062, 0.006), (0.036, 0.010)], 8, (x - 0.004, y, z), (0, -90, 0), 30)
    path = [(x, y, z), (x - 0.155, y, z), (x - 0.165, y + 0.11, z + 0.20), (x - 0.165, y + 0.13, 2.16)]
    ob = p.tube("rust", path, 0.034, 8, bend=0.07, steps=2, ends=True)
    P.sooty(ob, lambda v: 0.4 + 0.9 * max(0.0, (v.z - 1.9) / 0.26))
    a, b = Vector((x - 0.165, y + 0.112, z + 0.235)), Vector((x - 0.165, y + 0.125, 1.840))
    n = 15
    rope = p.tube("burlap.wire", [a.lerp(b, i / n) for i in range(n + 1)], 0.050, 6, scales=[1.0 if i % 2 else 0.86 for i in range(n + 1)], ends=True)
    P.sooty(rope, lambda v: 0.35 + 0.6 * noise.noise(v * 9))
    # An end of it came loose.
    p.tube("burlap.wire", P.spline([(b.x - 0.02, b.y - 0.045, b.z - 0.02), (b.x + 0.01, b.y - 0.066, b.z - 0.10), (b.x - 0.01, b.y - 0.058, b.z - 0.22), (b.x + 0.012, b.y - 0.074, b.z - 0.34)], 2), 0.0105, 4)
    with p.move((b.x, y + 0.13, 2.205), (13, -9, 0)):
        p.turn("rust", [(0.074, 0.0), (0.040, 0.030), (0, 0.044), (0, 0.040), (0.038, 0.026)], 10, smooth=50)
    for s in (-1, 1):
        p.box("rust", (0.012, 0.004, 0.090), (b.x + s * 0.034, y + 0.13, 2.175), (0, s * 9, 0), b=0)


def tank(p):
    """Petrol tank over the engine, dented, its glass bowl and copper pipe."""
    x, y, z = WHEEL.x + 0.045, 0.300, 1.520
    for s in (-1, 1):
        p.box("iron.cast", (0.034, 0.006, 0.86), (x + s * 0.120, y + 0.105, 1.02), b=0, long=2)
        p.box("iron.cast", (0.034, 0.215, 0.006), (x + s * 0.120, y, z - 0.108), b=0)
    with p.move((x - 0.200, y, z), (0, 90, 0)):
        ob = p.turn("metal.moss", [(0, -0.004), (0.082, 0), (0.108, 0.014), (0.108, 0.20), (0.108, 0.386), (0.082, 0.400), (0, 0.404)], 13, smooth=40)
    P.dent(ob, (x + 0.07, y - 0.10, z + 0.02), 0.11, (0, 0.024, -0.004))
    P.sooty(ob, lambda v: 0.10 + 0.5 * noise.noise(v * 6))
    for s in (-1, 1):
        ring = [(x + s * 0.120, y + 0.1105 * math.cos(a), z + 0.1105 * math.sin(a)) for a in [math.tau * i / 9 for i in range(9)]]
        p.sweep("iron.cast", ring, [(-0.0015, -0.013), (0.0015, -0.013), (0.0015, 0.013), (-0.0015, 0.013)], closed=True, up=(0, 1, 0), smooth=50)
    p.turn("brass.old", [(0.027, 0), (0.030, 0.006), (0.030, 0.020), (0, 0.024)], 9, (x - 0.02, y, z + 0.106), smooth=40)
    p.turn("ceramic.bottle", [(0, -0.052), (0.016, -0.050), (0.021, -0.040), (0.021, 0.0)], 8, (x - 0.010, y - 0.060, z - 0.105), smooth=50)
    p.turn("brass.old", [(0.026, 0.0), (0.026, 0.012), (0.010, 0.016), (0, 0.016)], 8, (x - 0.010, y - 0.060, z - 0.105), smooth=40)
    p.tube("brass.copper", P.spline([(x - 0.010, y - 0.084, z - 0.098), (x - 0.010, y - 0.150, z - 0.110), (x + 0.050, y - 0.170, z - 0.200), (x + 0.110, y - 0.180, 1.200), (x + 0.120, y - 0.160, 1.100)], 2), 0.0055, 5)


def dynamo(p):
    """Open at the front, as they were made then: four coils in their varnished
    cloth around a copper collector, and three arms to hold the shaft."""
    x, z = PULLEY
    shell = [(0, -0.360), (0.140, -0.360), (0.200, -0.335), (0.206, -0.275), (0.228, -0.268), (0.228, 0.052), (0.216, 0.060), (0.192, 0.060), (0.186, -0.020), (0, -0.020)]
    ob = p.turn("metal.moss", shell, 18, (x, 0, z), (90, 0, 0), 32)
    W.grimy(ob, z - 0.23, z + 0.23, 0.75, 0.05, 6)
    P.sooty(ob, lambda v: 0.95 if v.y > 0.01 and (v - Vector((x, v.y, z))).length < 0.19 else 0.2 + 0.5 * noise.noise(v * 6))
    p.turn("brass.bus", [(0.060, -0.02), (0.060, 0.030), (0.066, 0.034), (0.066, 0.092), (0, 0.092)], 13, (x, 0, z), (90, 0, 0), 25)
    for i in range(4):
        a = math.tau * (i + 0.5) / 4
        out = Vector((math.cos(a), 0, math.sin(a)))
        with p.move(tuple(Vector((x, -0.026, z)) + out * 0.130), (0, 90 - math.degrees(a), 0)):
            ob = p.box("burlap.coil", (0.150, 0.056, 0.082), b=0.020, segments=1)
            P.sooty(ob, lambda v: 0.4 + 0.8 * noise.noise(v * 12))
            p.box("iron.cast", (0.092, 0.062, 0.032), b=0)
    for i in range(3):
        a = math.tau * i / 3 + math.pi / 2
        out, along = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        path = [Vector((x, -0.052, z)) + out * 0.208, Vector((x, -0.108, z)) + out * 0.176, Vector((x, -0.128, z)) + out * 0.050]
        p.sweep("iron.cast", path, P.rrect(0.046, 0.020, 0.005, 1), up=tuple(along), smooth=40)
        T.rivets(p, [(tuple(path[0] + Vector((0, -0.010, 0)) + out * 0.008), (0, -1, 0))], 0.012, "iron.cast", 6)
    p.turn("iron.cast", [(0.056, 0.106), (0.056, 0.146), (0.036, 0.160), (0.018, 0.162), (0.018, 0.230)], 11, (x, 0, z), (90, 0, 0), 35)
    for s in (-1, 1):
        p.box("iron.cast", (0.105, 0.250, 0.060), (x + s * 0.120, 0.14, 0.208), b=0.006, segments=1)
        # Brush and its spring, on the collector.
        p.box("brass.old", (0.050, 0.026, 0.018), (x + s * 0.088, -0.066, z + s * 0.012), (0, s * 14, 0), b=0)
    p.tube("iron.cast", [(x - 0.030, 0.14, z + 0.226), (x - 0.024, 0.14, z + 0.262), (x, 0.14, z + 0.276), (x + 0.024, 0.14, z + 0.262), (x + 0.030, 0.14, z + 0.226)], 0.0085, 5)
    # Pulley on the end of the shaft.
    p.turn("iron.cast", [(0, -0.036), (0.096, -0.036), (DRUM, 0), (0.096, 0.038), (0.078, 0.032), (0.030, 0.032), (0.030, 0.058), (0, 0.062)], 15, (x, BELT, z), (90, 0, 0), 30)
    # Terminals, and the cables that climb to the board.
    p.box("ceramic.bakelite", (0.150, 0.110, 0.028), (x + 0.040, 0.225, z + 0.232), b=0.004, segments=1)
    for i, (a, b) in enumerate(((0.000, 0.62), (0.040, 0.54), (0.080, 0.68))):
        p.turn("brass.old", [(0.009, 0), (0.009, 0.026), (0, 0.030)], 6, (x + a, 0.225, z + 0.246), smooth=30)
        p.tube("rubber.black", P.spline([(x + a, 0.225, z + 0.262), (x + a + 0.01, 0.215, z + 0.34), (b + 0.01, 0.150, 0.86), (b, 0.115, 0.99)], 2), 0.0125, 5)


def belt(p):
    """Open belt: it leaves both wheels at the same angle."""
    d = PULLEY - WHEEL
    base, turn = math.atan2(d.y, d.x), math.acos((RIM - DRUM) / d.length)
    pts, ups = [], []

    def around(mid, r, a0, a1, n):
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            out = Vector((math.cos(a), 0, math.sin(a)))
            pts.append(Vector((mid.x, BELT, mid.y)) + out * r)
            ups.append(out)
    around(WHEEL, RIM + 0.0035, base + turn, base + math.tau - turn, 22)
    around(PULLEY, DRUM + 0.0035, base - turn, base + turn, 7)
    # Its slack side hangs a little.
    a, b = pts[-1], pts[0]
    for i in range(1, 5):
        t = i / 5
        pts.append(a.lerp(b, t) - ups[-1] * 0.0)
        ups.append(ups[0])
        pts[-1] -= ups[0] * 0.016 * math.sin(math.pi * t)
    ob = p.add(P.ribbon("leather.belt", [*pts, pts[0]], [*ups, ups[0]], 0.058, 0.0055))
    P.sooty(ob, lambda v: 0.45 + 0.5 * noise.noise(v * 11))


# ----------------------------------------------------------------- switchboard
def slab(p):
    out = [(0.020, 0.980), (0.780, 0.980), (0.780, 1.795), (0.742, 1.838), (0.712, 1.846), (0.690, 1.905), (0.676, 1.940), (0.020, 1.940)]
    ob = p.plate("limestone.board", out, 0.034, (0, FACE + 0.017, 0), b=0.0035)
    f.dense(ob, 0.24)
    P.sooty(ob, lambda v: 0.15 + 0.4 * noise.noise(v * 5))
    # Chalked by those who came after, and left him there.
    p.add(W.scrawl("plaster.chalk", ("IL TIENT", "ENCORE"), 0.036, (0.345, FACE - 0.0010, 1.462), stroke=0.13, seed=3))
    for x in (0.040, 0.760):
        p.box("iron.cast", (0.040, 0.006, 1.82), (x, FACE + 0.040, 1.09), b=0, long=2, cell=0.7)
        p.box("iron.cast", (0.006, 0.050, 1.82), (x + (0.017 if x > 0.4 else -0.017), FACE + 0.066, 1.09), b=0, long=2, cell=0.7)
        # Stays, down to the back of the frame.
        p.box("iron.cast", (0.030, 0.006, 1.16), (x, 0.262, 0.690), (-16, 0, 0), b=0, long=2)
    p.screws("iron.cast", [(0.042, FACE, 1.010), (0.758, FACE, 1.010), (0.042, FACE, 1.910), (0.758, FACE, 1.750)], r=0.0135)
    # Iron crest: it carries the name and two lamps.
    crest = [(0.0, 1.950), (0.800, 1.950), (0.800, 2.010), (0.745, 2.050), (0.735, 2.110), (0.560, 2.150), (0.400, 2.190), (0.240, 2.150), (0.065, 2.110), (0.055, 2.050), (0.0, 2.010)]
    ob = p.plate("iron.cast", crest, 0.012, (0, FACE + 0.030, 0), b=0.003)
    P.sooty(ob, lambda v: 0.3 + 0.5 * noise.noise(v * 8))
    for x, lean, turn in ((0.105, 6, 8), (0.695, -9, -14)):
        p.turn("brass.old", [(0.026, 0), (0.026, 0.006), (0.012, 0.014)], 8, (x, FACE + 0.024, 2.075), (90, 0, 0), 40)
        p.tube("brass.old", P.spline([(x, FACE + 0.020, 2.075), (x, FACE - 0.050, 2.090), (x, FACE - 0.110, 2.190), (x, FACE - 0.200, 2.215), (x, FACE - 0.255, 2.150)], 2), 0.0085, 6)
        with p.move((x, FACE - 0.258, 2.142), (lean, turn, 0)):
            p.turn("metal.soot", [(0.016, 0.020), (0.022, 0.002), (0.050, -0.018), (0.092, -0.058), (0.046, -0.015), (0.014, -0.002)], 12, smooth=45)
            p.turn("bulb", [(0, -0.094), (0.022, -0.088), (0.032, -0.064), (0.020, -0.036), (0.015, -0.006)], 8, smooth=80)


def clip(p, x, z, deep=0.050):
    """Copper jaw on its porcelain foot."""
    p.turn("ceramic.porcelain", [(0.026, 0), (0.025, 0.010), (0.017, 0.015), (0.023, 0.024), (0, 0.030)], 6, (x, FACE, z), (90, 0, 0), 40)
    for s in (-1, 1):
        P.worn(p.box("brass.bus", (0.0045, 0.040, 0.052), (x + s * 0.0062, FACE - deep, z), (0, 0, s * 4), b=0), 0.25)
    P.worn(p.box("brass.bus", (0.036, 0.006, 0.044), (x, FACE - 0.031, z), b=0), 0.2)


def wiring(p):
    """Everything that is alive once the switch is up."""
    for i, x in enumerate(POLES):
        x += SWITCH
        clip(p, x, CLIPS)
        clip(p, x, HINGE)
        # From each clip to its own bus bar, over the others.
        z, y = 1.770 + 0.048 * i, FACE - 0.040
        p.box("brass.bus", (0.020, 0.0045, z - CLIPS - 0.02), (x, y + 0.006, (z + CLIPS + 0.02) / 2), b=0)
        ob = p.box("brass.bus", (0.660 - 0.085 * i, 0.0055, 0.026), (0.110 + 0.085 * i + (0.660 - 0.085 * i) / 2, y, z), b=0, cell=0.2)
        P.sooty(ob, lambda v: 0.35 + 0.6 * noise.noise(v * 14))
        p.box("brass.bus", (0.020, 0.0045, HINGE - 1.030), (x, y + 0.006, (HINGE + 1.010) / 2), b=0)
        p.screws("iron.cast", [(x, y - 0.003, z), (0.735, y - 0.003, z)], r=0.0090)
    # Ribbed posts the bars stand on.
    ribs = [(0.030, 0), (0.029, 0.008), (0.019, 0.012), (0.028, 0.019), (0.019, 0.024), (0.025, 0.031), (0, 0.035)]
    for x, z in ((0.420, 1.770), (0.420, 1.866), (0.705, 1.818)):
        p.turn("ceramic.porcelain", ribs, 8, (x, FACE, z), (90, 0, 0), 45)
    # Fuses. The last one was a nail.
    for i, x in enumerate((0.520, 0.600, 0.680)):
        for s in (-1, 1):
            p.box("brass.old", (0.032, 0.030, 0.022), (x, FACE - 0.015, 1.130 + s * 0.058), b=0)
        if i < 2:
            p.turn("ceramic.porcelain", [(0, -0.052), (0.019, -0.052), (0.021, 0.0), (0.019, 0.052), (0, 0.052)], 8, (x, FACE - 0.030, 1.130), smooth=30)
        else:
            p.rod("rust", 0.0032, 0.150, (x, FACE - 0.032, 1.052), (0, 3, 0), 5, b=0)
    for x in (0.520, 0.600, 0.680):
        p.add(W.flat("paper.old", [[(x - 0.030, FACE - 0.0008, 1.030), (x + 0.030, FACE - 0.0008, 1.030), (x + 0.030, FACE - 0.0008, 1.050), (x - 0.030, FACE - 0.0008, 1.050)]]))
    W.meter(p, (0.615, FACE, 1.600), r=0.088, ticks=11, red=0.2, sides=15)
    W.meter(p, (0.615, FACE, 1.345), r=0.066, ticks=9, red=0.3, sides=14)
    # Bell wire somebody added in a hurry.
    p.tube("burlap.wire", P.spline([(0.735, FACE - 0.044, 1.760), (0.752, FACE - 0.050, 1.640), (0.745, FACE - 0.030, 1.480), (0.768, FACE - 0.040, 1.250), (0.786, FACE + 0.030, 1.000), (0.774, 0.250, 0.55), (0.785, 0.420, 0.03)], 2), 0.0048, 3)


# -------------------------------------------------------------- what is left
def boot(p, at, rot, cut, seed):
    """Boot with what stayed in it. Toe toward -y."""
    with p.move(at, rot):
        L.shoe(p, "leather.burnt")
        rings = []
        for z, y, rx, ry in ((0.050, 0.060, 0.040, 0.072), (0.095, 0.074, 0.043, 0.058), (0.160, 0.080, 0.049, 0.058), (cut, 0.082, 0.055, 0.062)):
            ragged = 0.022 if z == cut else 0.003
            rings.append([(math.cos(a) * rx, y + math.sin(a) * ry, z + ragged * noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, seed + z * 9)))) for a in [math.tau * i / 10 for i in range(10)]])
        ob = p.add(P.outward(P.loft("leather.burnt", rings, False, False, 60), lambda c: Vector((c.x, c.y - 0.078, 0))))
        P.sooty(ob, lambda v: 0.5 + 0.5 * noise.noise(v * 30))
        ob = p.turn("leather.coal", [(0.046, cut - 0.060), (0.040, cut - 0.018), (0.024, cut + 0.004), (0, cut + 0.010)], 8, (0, 0.080, 0), smooth=50)
        P.warp(ob, lambda v: v + Vector((0, 0, 0.022 * noise.noise(v * 60))))
        P.sooty(ob, lambda v: 0.8)
        P.bloody(ob, lambda v: 0.25 + 0.9 * noise.noise(v * 50))
        for x, y, r, h in ((-0.008, 0.070, 0.0135, 0.075), (0.022, 0.096, 0.0070, 0.046)):
            shaft = p.turn("bone.burnt", [(r, cut - 0.03), (r * 0.92, cut + h * 0.6), (r * 1.02, cut + h), (0, cut + h * 0.82)], 5, (x, y, 0), (rnd(-5, 5), rnd(-5, 5), 0), 50)
            P.warp(shaft, lambda v: v + Vector((0, 0, 0.02 * noise.noise(v * 90) if v.z > cut + h * 0.7 else 0)))


def last_one(p):
    """The mat that was supposed to keep him alive."""
    ob = p.box("rubber.black", (0.62, 0.40, 0.012), (0.170, -0.520, 0.006), (0, 0, 3), b=0, cell=0.155)
    P.warp(ob, lambda v: v + Vector((0, 0, 0.055 * max(0.0, (v.x - 0.34) / 0.14) ** 2 * max(0.0, (-v.y - 0.50) / 0.2))))
    boot(p, (0.055, -0.500, 0.012), (0, 0, 186), 0.215, 1)
    boot(p, (0.255, -0.545, 0.012), (0, 0, 158), 0.190, 2)
    p.add(S.mound("mud.ash", 0.170, 0.110, 0.030, 5, 3, 12, 0.5, 1.4, (0.150, -0.500, 0.012)))
    ob = p.add(S.mound("mud.ash", 0.105, 0.075, 0.016, 8, 3, 10, 0.6, 1.4, (0.345, -0.455, 0.012)))
    P.sooty(ob, lambda v: 0.6)


def machine():
    p = Prop("groupe-electrogene")
    bed(p)
    engine(p)
    exhaust(p)
    tank(p)
    dynamo(p)
    belt(p)
    slab(p)
    wiring(p)
    last_one(p)
    p.tube("rubber.black", P.spline([(0.300, 0.110, 0.985), (0.290, 0.170, 0.86), (0.220, 0.300, 0.50), (0.130, 0.420, 0.12), (0.060, 0.560, 0.022), (0.020, 0.740, 0.020)], 2), 0.019, 5)
    # Oil can on the frame, the rag beside it.
    p.turn("brass.old", [(0.040, 0), (0.042, 0.004), (0.042, 0.040), (0.012, 0.072), (0.006, 0.080), (0.0035, 0.170), (0, 0.171)], 9, (0.095, -0.170, 0.180), (0, 9, 0), 45)
    return W.finished(p, 0.42)


# ----------------------------------------------------------------------- props
def wheel():
    """Flywheel, turning about y. A lump of iron balances the piston: one can
    see it turn."""
    p = Prop("power-wheel")
    ob = p.turn("metal.wheel", [(0.372, -0.034), (0.422, -0.039), (RIM, -0.030), (RIM, 0.030), (0.422, 0.039), (0.372, 0.034), (0.372, -0.034)], 26, rot=(90, 0, 0), smooth=35)
    # The belt keeps the tread bright.
    P.sooty(ob, lambda v: 0 if v.length > RIM - 0.002 else 0.25 + 0.5 * noise.noise(v * 7))
    for i in range(6):
        a = math.tau * i / 6
        path = []
        for t in (0.0, 0.3, 0.62, 1.0):
            r, q = 0.050 + 0.330 * t, a + 0.34 * math.sin(math.pi * t) * (1 - 0.35 * t)
            path.append((r * math.cos(q), 0, r * math.sin(q)))
        ob = p.sweep("metal.wheel", path, [(0.015 * math.cos(b), 0.024 * math.sin(b)) for b in [math.tau * k / 6 for k in range(6)]], up=(0, 1, 0), smooth=60, scales=[1.45, 1.0, 0.86, 1.15])
        P.sooty(ob, lambda v: 0.2 + 0.7 * max(0.0, 1 - v.length / 0.2))
    weight = P.arc(0.374, 196, 254, 6) + P.arc(0.262, 254, 196, 5)
    p.plate("metal.wheel", weight, 0.052, b=0.004)
    p.turn("iron.cast", [(0, -0.050), (0.060, -0.050), (0.068, -0.040), (0.068, 0.040), (0.046, 0.056), (0.026, 0.058), (0.026, 0.084), (0.012, 0.086), (0, 0.080)], 11, rot=(90, 0, 0), smooth=35)
    # Peg to swing it by hand, at the end of a spoke.
    c = Vector((math.cos(math.tau / 6), 0, math.sin(math.tau / 6))) * 0.340
    p.rod("iron.cast", 0.011, 0.060, tuple(c), (90, 0, 0), 6, b=0)
    p.turn("oldwood.bar", [(0.012, 0), (0.019, 0.008), (0.021, 0.050), (0.015, 0.092), (0, 0.098)], 8, (c.x, -0.052, c.z), (90, 0, 0), 60)
    return W.finished(p, 0.10, False, 0.5)


def governor():
    """Two brass balls that hold the engine back, turning about z."""
    p = Prop("power-governor")
    p.rod("iron.cast", 0.0085, 0.235, (0, 0, 0), sides=6, b=0)
    p.turn("iron.cast", [(0.030, 0), (0.030, 0.012), (0.014, 0.020), (0.014, 0.050)], 8, smooth=30)
    p.turn("brass.old", [(0.010, 0.196), (0.022, 0.204), (0.022, 0.222), (0, 0.240)], 8, smooth=50)
    for s in (-1, 1):
        ball = Vector((s * 0.098, 0, 0.128))
        p.tube("iron.cast", [(s * 0.012, 0, 0.212), tuple(ball)], 0.0050, 4)
        p.tube("iron.cast", [(s * 0.012, 0, 0.052), (s * 0.058, 0, 0.158)], 0.0040, 4)
        p.ball("brass.old", 0.0300, tuple(ball), 7)
    return W.finished(p, 0.06, False, 0.3)


def lever():
    """The switch: three copper blades under one bar, long enough for two hands.
    Origin on its hinge, the blades up, as when the current passes."""
    p = Prop("power-lever")
    for x in POLES:
        ob = p.box("brass.bus", (0.0060, 0.036, 0.378), (x, 0, 0.165), b=0, long=2, cell=0.10)
        P.sooty(P.worn(ob, 0.2), lambda v: 0.25 + 1.2 * max(0.0, (v.z - 0.24) / 0.1))
        p.rod("iron.cast", 0.0085, 0.030, (x - 0.015, 0, 0), (0, 90, 0), 6, b=0)
        P.worn(p.box("brass.old", (0.026, 0.050, 0.036), (x, 0, REACH - 0.006), b=0.003, segments=1), 0.3)
    bar = [(0, -0.152), (0.015, -0.150), (0.0220, -0.140), (0.0180, -0.125), (0.0180, 0.130), (0.0220, 0.150), (0.0165, 0.166), (0.0165, 0.236), (0.0215, 0.262), (0.017, 0.280), (0, 0.283)]
    P.worn(p.turn("oldwood.bar", bar, 9, (0, 0, REACH), (0, 90, 0), 60), 0.15)
    return W.finished(p, 0.05, False, 0.7)


def arm():
    """What held the bar last: a forearm burnt to the bone, its fingers still
    hooked over it. Origin on the axis of the bar, x along it."""
    p = Prop("power-arm")
    hand, up = "Bip01 R ", Vector((0, 0, 1))
    turns = {hand + b: up for b in ("UpperArm", "Forearm", "Hand")}
    for n, tight in zip("1234", (0.92, 1.0, 1.04, 1.10)):
        for joint, bend in (("", 62), ("1", 74), ("2", 38)):
            turns[f"{hand}Finger{n}{joint}"] = (0, -bend * tight, 0)
    turns[hand + "Finger0"], turns[hand + "Finger01"] = (0, -24, 10), (0, -26, 0)
    hook = C.limb([f"{hand}Finger{n}" for n in "1234"], turns, triangles=0)
    axis = sum((v.co for v in hook.data.vertices), Vector()) / len(hook.data.vertices)
    bpy.data.objects.remove(hook)
    ob = C.limb([hand + b for b in ("Hand", "Finger", "Forearm")], turns, triangles=0)
    f.place(ob, tuple(-axis))
    # The man faced the board: one sees the back of his hand.
    f.place(ob, rot=(0, 0, 180))
    end = min(v.co.z for v in ob.data.vertices)
    P.grain_uv(ob)
    C.tear(ob, lambda c: c.z < end + 0.055 + 0.030 * noise.noise(c * 24), 4)
    P.warp(ob, lambda v: v + Vector((0.0035 * noise.noise(v * 70), 0.0035 * noise.noise(v * 70 + Vector((4, 0, 0))), 0)))
    f.decimate(ob, 520)
    f.shade(ob, 70)
    ob.data.materials[0] = P.M("leather.coal")
    P.grain_uv(ob)
    # Burnt matt, and where the crust split it is still red under it.
    P.sooty(ob, lambda v: 0.9 - 0.4 * abs(noise.noise(v * 40)))
    P.bloody(P.worn(ob, 0), lambda v: max(0.0, 1.5 - 9 * abs(noise.noise(v * 30 + Vector((9, 1, 0))))) * (0.4 + 0.6 * noise.noise(v * 9)))
    p.add(ob)
    low = [v.co for v in ob.data.vertices if v.co.z < end + 0.10]
    x, y = sum(v.x for v in low) / len(low), sum(v.y for v in low) / len(low)
    z = end + 0.085
    flesh = p.turn("leather.coal", [(0, z - 0.030), (0.018, z - 0.026), (0.034, z - 0.004), (0.040, z + 0.030)], 9, (x, y, 0), smooth=60)
    P.warp(flesh, lambda v: v + Vector((0, 0, 0.020 * noise.noise(v * 55))))
    P.bloody(flesh, lambda v: 0.75)
    for dx, r, long in ((-0.013, 0.0100, 0.085), (0.016, 0.0085, 0.052)):
        bone = p.turn("bone.burnt", [(0, z - long), (r * 0.5, z - long * 0.94), (r * 1.05, z - long * 0.86), (r, z - 0.01)], 6, (x + dx, y, 0), (rnd(-4, 4), rnd(-5, 5), 0), 55)
        P.warp(bone, lambda v: v + Vector((0, 0, 0.016 * noise.noise(v * 120) if v.z < z - long * 0.8 else 0)))
    return W.finished(p, 0.05, False, 0.2)


def arc():
    """Flash-over between the three clips; its middle one is the origin. It
    climbs, as arcs do, and throws out a few threads."""
    p = Prop("power-arc")

    def bolt(a, b, high, thick, n, wild):
        a, b, line = Vector(a), Vector(b), []
        for i in range(n + 1):
            t = i / n
            swell = math.sin(math.pi * t) ** 0.55
            shake = Vector((rnd(-1, 1), rnd(-1.4, 0.3), rnd(-0.8, 0.8))) * wild * min(1.0, 4 * t, 4 * (1 - t) + 0.4 * (high == 0))
            line.append(a.lerp(b, t) + Vector((0, -0.18 * high * swell, high * swell)) + shake)
        p.sweep("bulb", line, P.disc(thick, 3), scales=[1.0 if i % 3 else 0.6 for i in range(n)] + [0.3])
        return line
    main = bolt((-0.085, 0, 0.022), (0.085, 0, 0.022), 0.235, 0.0046, 15, 0.022)
    bolt((-0.085, 0, 0.020), (0, 0, 0.022), 0.085, 0.0034, 8, 0.012)
    bolt((0, 0, 0.022), (0.085, 0, 0.020), 0.115, 0.0030, 8, 0.014)
    for i, to in ((4, (-0.100, -0.05, 0.030)), (9, (0.030, -0.04, 0.115)), (12, (0.110, -0.03, -0.010))):
        bolt(main[i], main[i] + Vector(to), 0, 0.0022, 4, 0.016)
    for x in POLES:
        p.ball("bulb", 0.0115, (x, -0.004, 0.018), 4)
    return W.finished(p, 0.02, False, 0)


PROPS = {"groupe-electrogene": machine, "power-wheel": wheel, "power-governor": governor, "power-lever": lever, "power-arm": arm, "power-arc": arc,
         "power-volts": lambda: W.needle("power-volts", 0.088), "power-amps": lambda: W.needle("power-amps", 0.066)}
