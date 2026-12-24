# The extraction beacon: a wireless set of the signals on its folded legs, its
# cover thrown back. The operator hid under it. He is still there, one hand on
# the headphones and one on the key, and nobody told him to stop.
import functools, math, random
import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree, noise
import forge as f
import parts as P
import cloth as C
import technical as T
import office as O
import lamps
import altar as R
import locker as L
import shop as W
from parts import Prop, rnd

NEEDS = ("shop", "locker", "altar")

P.PALETTE.update({
    # It stands in the open, where torches are at their strongest, and all of
    # it faces whoever comes: nothing here is lighter than mud.
    "metal.field": ((0.088, 0.093, 0.045), 0.95, 1.2),
    "plaster.panel": ((0.0165, 0.0160, 0.0155), 1.0, 1.1),
    "burlap.lining": ((0.033, 0.034, 0.021), 1.0, 0.5),
    "paper.log": ((0.082, 0.063, 0.040), 1.0, 0.4),
    "paper.card": ((0.066, 0.056, 0.039), 1.0, 0.4),
    "skin.husk": ((0.100, 0.070, 0.047), 1.0, 0.3),
    "skin.band": ((0.032, 0.025, 0.020), 1.0, 0.3),
    "plaster.engraved": ((0.110, 0.102, 0.084), 1.0, 2.0),
    "plaster.stroke": ((0.130, 0.122, 0.104), 1.0, 2.0),
    "burlap.rag": ((0.090, 0.012, 0.010), 1.0, 0.5),
    "shroud.serge": ((0.036, 0.039, 0.044), 1.0, 0.4),
    "burlap.cuff": ((0.026, 0.027, 0.029), 1.0, 0.4),
    # Whatever is black still shines grey in a torch, except metal.
    "steel.hair": ((0.030, 0.021, 0.015), 1.0, 0.18),
    "shroud.tent": ((0.082, 0.081, 0.056), 1.0, 0.7),
    "linen.tent": ((0.082, 0.081, 0.056), 1.0, 0.7),
    "ceramic.cup": ((0.030, 0.024, 0.020), 0.8, 0.8),
    "ceramic.knob": ((0.020, 0.012, 0.009), 1.0, 0.8),
    # Lens of the lamp: only its reflections are seen.
    "glass.vial": ((0.024, 0.006, 0.005), 0.2, None),
    "oldwood.key": ((0.066, 0.049, 0.034), 0.95, 1.0),
    # Where there is nothing left to see.
    "leather.void": ((0.0045, 0.0032, 0.0028), 1.0, 0.4),
})

COAT, IRON, SKIN = "metal.field", "iron.cast", "skin.husk"
# The case: half its width, its front and back, its bottom and top.
HALF, FRONT, BACK, UNDER, TOP = 0.320, -0.170, 0.170, 0.690, 1.130
MIDDLE = (UNDER + TOP) / 2
# Its cover stands on the front edge of the top, leaning back a little.
LEAN = 5
# What moves: the hand of the meter, the lit scale, the crank, the foot of the
# aerial, the plug the handset hangs from, the mirror of the lamp.
METER, SCALE = Vector((0.200, FRONT - 0.026, 1.030)), Vector((-0.020, FRONT - 0.009, 1.040))
CRANK = Vector((0.440, 0.000, 0.345))
AERIAL = Vector((-0.235, 0.105, TOP + 0.074))
PLUG = Vector((-HALF - 0.022, -0.105, 0.830))
LAMP = Vector((HALF + 0.034, 0.060, 1.628))


# --------------------------------------------------------------------- the set
def trestle(p):
    """Two folding crosses. They were made for a table, not for this."""
    for s in (-1, 1):
        x = s * (HALF + 0.004)
        for side, foot, head in ((1, -0.300, 0.165), (-1, 0.300, -0.150)):
            q = x + side * s * 0.012
            ob = p.tube(IRON, [(q, foot, rnd(-0.004, 0.006)), (q, foot * 0.35 + head * 0.65 + rnd(-0.006, 0.006), 0.45), (q, head, UNDER - 0.012)], 0.0125, 6)
            P.sooty(ob, lambda v: 0.25 + 0.5 * noise.noise(v * 9) + 0.6 * max(0.0, 1 - v.z / 0.16))
            p.turn(IRON, [(0.030, 0), (0.026, 0.009), (0.013, 0.014)], 7, (q, foot, 0), smooth=35)
        p.rod("steel.dull", 0.0095, 0.048, (x - 0.024, 0.000, 0.352), (0, 90, 0), 6, b=0)
        # A strap keeps the feet from walking apart.
        strap = [(x + 0.022 * s, -0.196, 0.150), (x + 0.026 * s, -0.07, 0.118), (x + 0.024 * s, 0.07, 0.112), (x + 0.022 * s, 0.200, 0.142)]
        p.strap("burlap.web", strap, 0.030, 0.003, up=(1, 0, 0), smooth=2)
    for y, z in ((0.165, UNDER - 0.014), (-0.150, UNDER - 0.014), (0.262, 0.088)):
        p.tube(IRON, [(-HALF, y, z), (0, y, z + rnd(-0.004, 0.004)), (HALF, y, z)], 0.0105, 5)


def case(p):
    """Pressed steel, dropped more than once on the same corner."""
    ob = p.box(COAT, (2 * HALF, BACK - FRONT, TOP - UNDER), (0, (FRONT + BACK) / 2, MIDDLE), b=0.010, segments=1, cell=0.11)
    P.dent(ob, (HALF, -0.10, TOP), 0.14, (-0.020, 0.004, -0.024))
    P.dent(ob, (-HALF, -0.09, 0.80), 0.13, (0.016, 0, 0))
    P.dent(ob, (0.17, BACK, 0.80), 0.16, (0, -0.018, 0))
    W.grimy(ob, UNDER, TOP, 0.7, 0.6, 4)
    x, z0, z1 = HALF - 0.006, UNDER + 0.006, TOP - 0.006
    rim = [(-x, FRONT, z0), (x, FRONT, z0), (x, FRONT, z1), (-x, FRONT, z1)]
    ob = p.sweep(COAT, rim, [(-0.004, -0.005), (0.020, -0.005), (0.023, -0.002), (0.023, 0.007), (0.020, 0.010), (-0.004, 0.010)], closed=True, up=(0, -1, 0), smooth=30)
    P.dent(ob, (HALF, FRONT, TOP), 0.09, (-0.010, 0.006, -0.016))
    W.grimy(ob, UNDER, TOP, 0.5, 0.4, 2)
    p.sweep("rubber.black", rim, [(0.002, 0.010), (0.012, 0.010), (0.012, 0.016), (0.002, 0.016)], closed=True, up=(0, -1, 0))
    for s in (-1, 1):
        x = s * HALF
        for z in (UNDER + 0.075, TOP - 0.075):
            ob = p.box(COAT, (0.007, 0.270, 0.024), (x + s * 0.002, 0.010, z), b=0.003, segments=1)
            W.grimy(ob, UNDER, TOP, 0.5, 0.3, 3)
        # Latches of the cover, hanging open.
        for z in (UNDER + 0.045, TOP - 0.050):
            with p.move((x + s * 0.003, FRONT + 0.028, z), (rnd(-7, 7), 0, 0)):
                p.box("steel.lead", (0.006, 0.034, 0.030), (0, 0.004, 0), b=0)
                p.tube("steel.lead", [(s * 0.005, -0.008, 0.010), (s * 0.010, -0.010, -0.030), (s * 0.010, 0.010, -0.030), (s * 0.005, 0.010, 0.010)], 0.0026, 3)
        # Irons on its corners; the one it fell on has lost its own.
        studs = []
        for y, a in ((FRONT, -1), (BACK, 1)):
            for z, b in ((UNDER, 1), (TOP, -1)):
                if (s, a, b) == (1, -1, -1):
                    continue
                p.box(IRON, (0.004, 0.044, 0.044), (x + s * 0.0015, y - a * 0.022, z + b * 0.022), b=0)
                if a > 0:
                    p.box(IRON, (0.044, 0.004, 0.044), (x - s * 0.022, y + 0.0015, z + b * 0.022), b=0)
                studs += [((x + s * 0.0035, y - a * d, z + b * e), (s, 0, 0)) for d, e in ((0.012, 0.030), (0.032, 0.012))]
        T.rivets(p, studs, 0.0052, IRON)
    grip = [(-HALF - 0.004, 0.115, 0.985), (-HALF - 0.026, 0.105, 0.982), (-HALF - 0.034, 0.045, 0.962), (-HALF - 0.026, -0.015, 0.974), (-HALF - 0.004, -0.025, 0.980)]
    p.strap("skin.band", grip, 0.026, 0.005)
    with p.move((-HALF - 0.0024, 0.142, 0.932), (0, 0, -90)):
        p.add(W.scrawl("plaster.stroke", ("TSF",), 0.085, (0, 0, 0), stroke=0.15, seed=4, shaky=0.03))
    with p.move((0.250, BACK + 0.0022, 1.055), (0, 0, 180)):
        p.add(W.scrawl("plaster.stroke", ("SIGNAL",), 0.080, (0, 0, 0), stroke=0.15, seed=7, shaky=0.03))


def knob(p, x, z, r, turn, long=0.020):
    """Bar knob on its engraved skirt."""
    y = FRONT - 0.006
    with p.move((x, y, z), (0, turn, 0)):
        p.turn("ceramic.knob", [(r, 0), (r, 0.004), (r * 0.70, 0.008), (r * 0.66, long), (0, long + 0.001)], 8, rot=(90, 0, 0), smooth=35)
        p.box("ceramic.knob", (r * 0.42, long * 0.62, r * 1.56), (0, -long * 1.05, 0), b=0)
        p.add(W.flat("plaster.engraved", [[(0.0011 * a, -long * 1.375, r * b) for a, b in ((-1, 0.15), (1, 0.15), (1, 0.70), (-1, 0.70))]]))
    ticks = []
    for i in range(9):
        a = math.radians(-40 + 32.5 * i)
        u, v = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
        ticks.append([Vector((x, y - 0.0008, z)) + u * r * k + v * 0.0009 * t for k, t in ((1.16, -1), (1.16, 1), (1.42, 1), (1.42, -1))])
    p.add(W.flat("plaster.engraved", ticks))


def label(x, z, w, h):
    return [(x + a * w / 2, z + b * h / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def panel(p):
    """The front: scale, signal, loudspeaker."""
    y = FRONT - 0.006
    sheet = p.add(f.place(W.skin("plaster.panel", -0.304, 0.304, UNDER + 0.016, TOP - 0.016, cell=0.1), (0, y, 0)))
    P.sooty(sheet, lambda v: 0.3 + 0.6 * noise.noise(v * 9))
    p.screws("steel.dull", [(x, y, z) for x, z in ((-0.290, UNDER + 0.03), (0, UNDER + 0.03), (0.290, UNDER + 0.03), (-0.290, TOP - 0.03), (0.290, TOP - 0.03))], r=0.0055)
    # Handles, to pull the set out of its case.
    for s in (-1, 1):
        x = s * 0.284
        p.tube(IRON, [(x, y, 0.835), (x, y - 0.034, 0.835), (x, y - 0.034, 0.985), (x, y, 0.985)], 0.0055, 5, bend=0.012, steps=1)
    # Loudspeaker.
    cx, cz, r = -0.198, 1.036, 0.058
    p.turn(IRON, [(r * 1.12, 0), (r * 1.06, 0.007), (r * 0.95, 0.002)], 16, (cx, y, cz), (90, 0, 0), 50)
    P.sooty(p.turn("plaster.panel", [(r * 0.96, 0.002), (0, 0.006)], 16, (cx, y, cz), (90, 0, 0), 60), lambda v: 0.4)
    holes = []
    for ring, n in ((0, 1), (0.30, 6), (0.58, 12), (0.82, 16)):
        for i in range(n):
            a = math.tau * (i + 0.5 * (n == 12)) / n
            u, w, deep = cx + math.cos(a) * r * ring, cz + math.sin(a) * r * ring, y - 0.0066 + 0.004 * ring
            holes.append([(u + 0.0046 * math.cos(a + math.tau * k / 5), deep, w + 0.0046 * math.sin(a + math.tau * k / 5)) for k in range(5)])
    P.sooty(p.add(W.flat("ceramic.black", holes)), lambda v: 1.0)
    # Frame of the lit scale, and the signal it waits for.
    p.plate(IRON, P.rrect(0.190, 0.092, 0.012, 1), 0.008, (SCALE.x, y - 0.002, SCALE.z), b=0, holes=[P.rrect(0.160, 0.062, 0.006, 1)])
    W.meter(p, (METER.x, y + 0.002, METER.z), r=0.050, slot=IRON, ticks=9, red=0.24, sides=16, face="paper.card")
    with p.move((SCALE.x, y, 0.890)):
        p.turn(IRON, [(0.050, 0), (0.049, 0.004), (0.037, 0.006)], 16, rot=(90, 0, 0), smooth=35)
        ob = p.turn("ceramic.knob", [(0.037, 0.004), (0.037, 0.024), (0.033, 0.030), (0, 0.028)], 12, rot=(90, 0, 0), smooth=30)
        P.sooty(ob, lambda v: 0.6 * noise.noise(v * 40))
        p.turn("ceramic.knob", [(0.0085, 0.026), (0.0070, 0.042), (0.0085, 0.050), (0, 0.054)], 7, (0.021, 0, 0.013), (90, 0, 0), 60)
    knob(p, 0.140, 0.895, 0.021, -35)
    knob(p, 0.236, 0.895, 0.021, 62)
    knob(p, -0.236, 0.900, 0.018, 18)
    for x, tilt in ((0.090, 24), (0.140, -24), (0.190, 24)):
        p.turn("steel.dull", [(0.0095, 0), (0.0085, 0.005), (0, 0.006)], 6, (x, y, 0.785), (90, 0, 0), 30)
        p.rod("steel.dull", 0.0034, 0.022, (x, y - 0.004, 0.785), (90 + tilt, 0, 0), 5, b=0, r2=0.0048)
    for x in (-0.172, -0.122, -0.072):
        p.turn("brass.old", [(0.0115, 0), (0.0080, 0.006), (0.0050, 0.001), (0, 0.001)], 7, (x, y, 0.785), (90, 0, 0), 35)
    # Plug of the headphones, still in.
    p.turn("ceramic.knob", [(0.0060, 0), (0.0085, 0.004), (0.0080, 0.024), (0.0040, 0.030), (0, 0.030)], 7, (-0.172, y - 0.002, 0.785), (90, 0, 0), 50)
    plates = [(-0.198, 0.958, 0.052), (0.200, 0.958, 0.052), (0.140, 0.848, 0.040), (0.236, 0.848, 0.040), (-0.122, 0.752, 0.110), (0.140, 0.752, 0.110)]
    p.add(W.flat("plaster.engraved", [[(a, y - 0.0007, b) for a, b in label(x, z, w, 0.010)] for x, z, w in plates]))
    p.add(W.flat("paper.print", [[(a, y - 0.0012, b) for a, b in label(x - w / 2 + 0.007 + i * 0.0074, z, 0.0048, 0.005)] for x, z, w in plates for i in range(int((w - 0.008) / 0.0074))]))


def wiring(p):
    """Diagram of the set, on card."""
    card = p.add(W.skin("paper.card", -0.112, 0.112, -0.082, 0.082, cell=0.08))
    P.sooty(card, lambda v: 0.35 + 0.6 * noise.noise(v * 11 + Vector((4, 0, 0))))
    ink = []

    def line(x0, z0, x1, z1, t=0.0011):
        a, b = Vector((x0, -0.0014, z0)), Vector((x1, -0.0014, z1))
        n = Vector((z0 - z1, 0, x1 - x0)).normalized() * t
        ink.append([a - n, b - n, b + n, a + n])
    for z in (-0.054, 0.056):
        line(-0.096, z, 0.096, z)
    for k in range(6):
        x, up = -0.080 + 0.032 * k, 0.016 + 0.006 * (k % 2)
        line(x, -0.054, x, -0.020)
        line(x, up, x, 0.056)
        for s in (-1, 1):
            line(x + s * 0.009, -0.020, x + s * 0.009, up, 0.0009)
        for z in (-0.020, up):
            line(x - 0.009, z, x + 0.009, z, 0.0009)
        if k in (0, 2, 3):
            line(x, 0.036, x + 0.032, 0.036)
    p.add(W.flat("paper.print", ink))


def cover(p):
    """Its front, thrown back: the wiring, the orders, and his log."""
    with p.move((0, FRONT - 0.002, TOP + 0.006), (-LEAN, 0, 0)):
        ob = p.box(COAT, (2 * HALF, 0.018, 0.428), (0, 0.030, 0.216), b=0.006, segments=1, cell=0.13)
        P.dent(ob, (-0.250, 0.03, 0.42), 0.13, (0.004, 0.014, -0.022))
        W.grimy(ob, 0, 0.43, 0.3, 0.8, 6)
        x = HALF - 0.004
        ob = p.sweep(COAT, [(-x, 0.022, 0.006), (x, 0.022, 0.006), (x, 0.022, 0.426), (-x, 0.022, 0.426)], [(-0.002, -0.004), (0.028, -0.004), (0.030, -0.001), (0.030, 0.005), (-0.002, 0.005)], closed=True, up=(0, -1, 0), smooth=30)
        P.dent(ob, (-0.250, 0.03, 0.42), 0.13, (0.004, 0.010, -0.022))
        W.grimy(ob, 0, 0.43, 0.3, 0.6, 1)
        inner = p.add(f.place(W.skin("burlap.lining", -HALF + 0.008, HALF - 0.008, 0.008, 0.420, cell=0.11), (0, 0.0205, 0)))
        P.sooty(inner, lambda v: 0.35 + 0.7 * noise.noise(v * 7) + 0.5 * max(0.0, 1 - v.z / 0.08))
        # The log: one word a night, and then another one.
        with p.move((-0.128, 0.0165, 0.158), (0, -2.5, 0)):
            sheet = p.add(W.skin("paper.log", -0.104, 0.104, -0.134, 0.134, cell=0.052))
            P.warp(sheet, lambda v: v + Vector((0, -0.010 * max(0.0, -v.z / 0.134 - 0.35) ** 2, 0)))
            P.sooty(sheet, lambda v: 0.25 + 0.6 * noise.noise(v * 13) + 0.5 * max(0.0, abs(v.x) / 0.104 - 0.7))
            stain = P.blot((0.075, 0, -0.105), 0.05, 5, 0.5, 14)
            P.bloody(sheet, lambda v: 0.45 * stain(v))
            p.add(W.scrawl("paper.print", ("RIEN", "RIEN", "RIEN", "RIEN"), 0.026, (-0.086, -0.0020, 0.118), stroke=0.10, seed=5))
            p.add(W.scrawl("paper.alarm", ("ILS", "REPONDENT"), 0.0275, (-0.094, -0.0066, -0.038), stroke=0.16, seed=9, shaky=0.09))
            p.screws("steel.lead", [(-0.092, -0.0015, 0.124), (0.090, -0.0015, 0.126)], r=0.0055)
        with p.move((0.158, 0.0180, 0.176), (0, 1.5, 0)):
            wiring(p)
        p.add(W.scrawl("plaster.stroke", ("NE PAS", "COUPER"), 0.022, (0.062, 0.0185, 0.074), stroke=0.12, seed=6))
    for x in (-0.215, 0.215):
        p.rod("steel.lead", 0.0075, 0.080, (x - 0.040, FRONT + 0.002, TOP + 0.006), (0, 90, 0), 6, b=0)
        p.box("steel.lead", (0.036, 0.003, 0.026), (x + 0.020, FRONT - 0.0235, TOP - 0.012), b=0)
    # The stay that keeps it from falling on whoever reads it.
    top = Vector((HALF - 0.012, FRONT + 0.050, TOP + 0.25))
    p.tube("steel.lead", [(HALF - 0.012, 0.060, TOP + 0.004), top], 0.0035, 5)
    p.screws("steel.lead", [(HALF - 0.012, 0.060, TOP + 0.002)], (0, 0, 1), 0.008)


def mast(p):
    """The lamp, as high as the set allows, and the cable that feeds it."""
    x, y, z0 = LAMP
    P.sooty(p.rod(IRON, 0.0145, z0 - 0.780, (x, y, 0.780), sides=8, b=0.002), lambda v: 0.3 + 0.5 * noise.noise(v * 11))
    for z in (0.835, 1.060):
        p.turn("steel.lead", [(0.0140, -0.013), (0.0215, -0.013), (0.0215, 0.013), (0.0140, 0.013)], 8, (x, y, z), smooth=30)
        p.box("steel.lead", (0.030, 0.052, 0.024), (HALF + 0.009, y, z), b=0)
        T.rivets(p, [((HALF + 0.024, y + s * 0.021, z), (1, 0, 0)) for s in (-1, 1)], 0.0055, "steel.lead")
    wrap = [(x + 0.021 * math.cos(1.45 * i - 1.9), y + 0.021 * math.sin(1.45 * i - 1.9), 0.965 + 0.062 * i) for i in range(10)]
    lamps.cable(p, [(HALF + 0.004, y - 0.080, 0.950), (x - 0.006, y - 0.045, 0.930), *wrap, (x + 0.030, y - 0.012, z0 - 0.030), (x + 0.020, y, z0 - 0.004)], 0.0050, "rubber.black", 2, 3)
    with p.move((x, y, z0)):
        ob = p.turn(IRON, [(0.016, -0.030), (0.046, -0.014), (0.075, -0.010), (0.076, 0.004), (0.058, 0.012), (0, 0.013)], 12, smooth=35)
        P.sooty(ob, lambda v: 0.4 + 0.5 * noise.noise(v * 20))
        p.turn("bulb", [(0.016, 0.014), (0.022, 0.030), (0.030, 0.058), (0.025, 0.084), (0, 0.098)], 9, smooth=80)
        p.turn("glass.vial", [(0.055, 0.010), (0.058, 0.026), (0.057, 0.074), (0.046, 0.105), (0.024, 0.122), (0, 0.126)], 12, smooth=80)
        with p.move((0, 0, 0.004), (180, 0, 14)):
            lamps.cage(p, 0.071, 0.150, 3, IRON, 0.0033, 1)


def aerial_base(p):
    x, y, _ = AERIAL
    p.turn("steel.lead", [(0.040, 0), (0.040, 0.005), (0.026, 0.009)], 10, (x, y, TOP), smooth=30)
    p.turn("ceramic.shed", [(0.020, 0.006), (0.032, 0.016), (0.019, 0.026), (0.030, 0.036), (0.017, 0.047), (0.013, 0.062), (0, 0.062)], 9, (x, y, TOP), smooth=60)
    p.rod("brass.old", 0.008, 0.016, (x, y, TOP + 0.060), sides=6, b=0)
    lamps.cable(p, [(x + 0.012, y - 0.004, TOP + 0.066), (x + 0.060, y - 0.030, TOP + 0.050), (x + 0.090, y - 0.040, TOP + 0.002)], 0.0030, "rubber.black", 2, 3)


def dynamo(p):
    """One man used to turn it while the other one keyed."""
    x, slot = CRANK.x, COAT
    with p.move((0, CRANK.y, CRANK.z)):
        drum = p.turn(slot, [(0, -0.044), (0.062, -0.044), (0.080, -0.038), (0.084, -0.028), (0.084, 0.026), (0.078, 0.036), (0.050, 0.042), (0.020, 0.046), (0, 0.046)], 13, (x - 0.044, 0, 0), (0, 90, 0), 35)
        P.sooty(drum, lambda v: 0.3 + 0.6 * noise.noise(v * 12) + 0.5 * max(0.0, -v.z / 0.08))
        for k in (-0.020, -0.002, 0.016):
            p.turn(slot, [(0.0800, -0.005), (0.0905, 0), (0.0800, 0.005)], 13, (x - 0.044 + k, 0, 0), (0, 90, 0), 30)
        p.box(slot, (0.052, 0.074, 0.050), (x - 0.052, 0.012, 0.094), b=0.005, segments=1)
        T.rivets(p, [((x - 0.006, 0.062 * math.cos(a), 0.062 * math.sin(a)), (1, 0, 0)) for a in [math.tau * i / 6 + 0.3 for i in range(6)]], 0.0058, "steel.lead")
    top = CRANK.z + 0.118
    lamps.cable(p, [(x - 0.052, 0.012, top), (x - 0.050, 0.020, top + 0.070), (x - 0.036, 0.080, top + 0.180), (HALF + 0.030, 0.118, 0.755), (HALF - 0.004, 0.118, 0.790)], 0.0085, "rubber.black", 3, 5)


def balise():
    p = Prop("balise")
    random.seed("balise")
    trestle(p)
    case(p)
    panel(p)
    cover(p)
    mast(p)
    aerial_base(p)
    dynamo(p)
    # Where the handset is plugged in.
    p.turn("ceramic.knob", [(0.016, 0), (0.016, 0.006), (0.010, 0.010), (0.010, 0.022), (0, 0.022)], 8, (-HALF, PLUG.y, PLUG.z), (0, -90, 0), 35)
    W.litter(p, [(-0.10, 0.02, TOP, 0.075), (0.15, 0.08, TOP, 0.060)], 21)
    return W.finished(p, 0.38, wear=0.28)


# --------------------------------------------------------------------- operator
WHO, HEAD = "Military_Male_03", "Sports_Male_04"
SMALL, SEAT = 0.93, Vector((0.0, 0.150, 0.0))
B_ = "Bip01 "
CURLED = {
    B_ + "Spine": (36, 0, 0), B_ + "Spine1": (28, 0, 0), B_ + "Spine2": (18, 0, 0), B_ + "Neck": (-16, 0, 6), B_ + "Head": (-56, -14, 10),
    B_ + "L Thigh": Vector((0.26, 0.90, 0.36)), B_ + "R Thigh": Vector((-0.20, 0.90, 0.38)),
    B_ + "L Calf": Vector((-0.06, -0.99, 0.02)), B_ + "R Calf": Vector((0.03, -0.99, 0.06)),
    B_ + "L Foot": (4, 0, 0), B_ + "R Foot": (4, 0, 0),
    B_ + "L UpperArm": Vector((0.42, -0.62, 0.66)), B_ + "R UpperArm": Vector((-0.34, -0.88, 0.26)),
    B_ + "L Forearm": Vector((-0.52, 0.84, 0.08)), B_ + "R Forearm": Vector((0.10, -0.33, 0.92)),
    B_ + "L Hand": Vector((-0.30, 0.92, -0.16)), B_ + "R Hand": Vector((0.12, -0.26, 0.96)),
    # One finger is still straight.
    **{f"{B_}R Finger{n}{j}": (0, -bend, 0) for n, bends in (("1", (10, 14, 8)), ("2", (24, 28, 18)), ("3", (32, 34, 22)), ("4", (36, 38, 24))) for j, bend in zip(("", "1", "2"), bends)},
}


@functools.lru_cache(None)
def man():
    """The curled up avatar, boots on the ground: his vertices, his triangles,
    the piece each belongs to, what share of a bone they follow, the ground."""
    rest, tris, rig = C.pose({}, WHO)
    verts = C.pose(CURLED, WHO, True)[0]
    share = lambda *roots: rig["weights"][:, L.under(rig, *(B_ + r for r in roots))].sum(1)
    ground = verts[share("L Foot", "R Foot") > 0.5][:, 2].min()
    verts = (verts - np.array([0, 0, ground])) * SMALL + np.array(SEAT)
    return verts, tris, L.islands(rest, tris), share, ground


def joint(bone):
    """Where the skin of a limb begins to follow `bone`."""
    verts, tris, part, share, _ = man()
    w = share(bone)
    return Vector(verts[np.isin(np.arange(len(verts)), tris[part == 0]) & (w > 0.3) & (w < 0.7)].mean(0))


def fingertip():
    """Lowest point of the finger he keys with."""
    verts, tris, part, share, _ = man()
    tip = verts[np.isin(np.arange(len(verts)), tris[part == 0]) & (share("R Finger12") > 0.5)]
    return Vector(tip[tip[:, 2].argmin()])


def headed():
    """From the frame of his head, between the eyes, to the frame of the set."""
    rest, tris, rig = C.pose({}, HEAD)
    held = rig["weights"][:, L.under(rig, B_ + "Head")].sum(1) > 0.98
    a, b = rest[held], C.pose(CURLED, HEAD, True)[0][held]
    u, _, vt = np.linalg.svd((a - a.mean(0)).T @ (b - b.mean(0)))
    turn = (u @ vt).T
    eyes = rest[np.unique(tris[L.islands(rest, tris) == 1])].mean(0) * np.array([0, 1, 1])
    at = (turn @ (eyes - a.mean(0)) + b.mean(0) - np.array([0, 0, man()[4]])) * SMALL + np.array(SEAT)
    return Matrix.Translation(Vector(at)) @ Matrix(turn.tolist()).to_4x4() @ Matrix.Scale(SMALL, 4)


def cuff(p, side):
    """Hem of a sleeve, where the skin of the hand begins."""
    elbow, root = joint(side + " Forearm"), joint(side + " Hand")
    way = (root - elbow).normalized()
    rot = [math.degrees(a) for a in way.to_track_quat("Z", "Y").to_euler()]
    ob = p.turn("burlap.cuff", [(0.030, 0.010), (0.041, 0.008), (0.043, -0.004), (0.041, -0.034), (0.036, -0.062)], 9, root, rot, 60)
    P.sooty(P.warp(ob, lambda v: v + way * 0.008 * noise.noise(v * 45)), lambda v: 0.5 + 0.5 * noise.noise(v * 20))


def strand(path, toward):
    """Lock of hair through (point, half its width as a vector)."""
    return W.flat("steel.hair", [[q - w, q + w, r + u, r - u] for (q, w), (r, u) in zip(path, path[1:])], toward)


def hair(p, face):
    """What is left of it, matted, in patches."""
    ob = p.add(f.link(bpy.data.objects.new("hair", face.data.copy())))
    ob.data.materials[0] = P.M("steel.hair")
    bald = lambda c: (
        c.y < 0.030 - 0.45 * (c.z - 0.055)
        or c.z < 0.052 - 0.75 * max(0.0, c.y - 0.055)
        or c.z < -0.075
        or noise.noise(c * 26 + Vector((3, 0, 0))) > 0.34
    )
    P.keep_faces(ob, [g.index for g in ob.data.polygons if not bald(g.center)])
    P.warp(ob, lambda v: v + (v - Vector((0, 0.085, 0.020))).normalized() * (0.0035 + 0.0045 * (0.5 + noise.noise(v * 60))))
    # Wet strands of it stick to his brow.
    bvh, parts = C.tree([face]), [ob]
    for i in range(15):
        a, long = -0.066 + 0.0094 * i + rnd(-0.004, 0.004), rnd(0.35, 1.0)
        path = []
        for k in range(5):
            x, z = a * (1 + 0.10 * k) + 0.004 * math.sin(i * 2.3 + k * 1.4), 0.088 - 0.021 * k * long
            at = bvh.ray_cast(Vector((x, -0.3, z)), Vector((0, 1, 0)))[0]
            if at and at.y < 0.075:
                path.append((at - Vector((0, 0.0035 + 0.002 * (k % 2), 0)), 0.0050 * (1 - k / 4.4)))
        parts.append(strand([(q, Vector((w, 0, 0))) for q, w in path], (0, -1, 0.3)))
    # The others hang the way he leans.
    down, heart = headed().to_3x3().inverted() @ Vector((0, 0, -1)), Vector((0, 0.085, 0.0))
    roots = [g.center.copy() for g in ob.data.polygons]
    for i in range(48):
        at = roots[random.randrange(len(roots))]
        stray, path, side = Vector((rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))) * 0.55, [], at - heart
        for k in range(4):
            out = (at - heart).normalized()
            way = (down + stray - out * (down + stray).dot(out)).normalized()
            path.append((at + out * (0.004 + 0.0035 * k), way.cross(out) * (0.0062, 0.0066, 0.0046, 0.0008)[k]))
            at = bvh.find_nearest(at + way * 0.021)[0]
        parts.append(strand(path, side))
    ob = f.join(parts)
    P.sooty(P.worn(ob, 0), lambda v: 0.4 + 0.6 * noise.noise(v * 30))


def head(p):
    """What came out from under the headphones is dry too."""
    first = len(p.parts)
    face = p.add(R.scream(HEAD, 620, True))
    face.data.materials[0] = P.M(SKIN)
    ears = [P.blot((s * 0.078, 0.080, -0.055), 0.060, 3 + s, 0.8, 16, (1, 1, 1.9)) for s in (-1, 1)]
    P.sooty(face, lambda v: 0.30 + 0.6 * noise.noise(v * 18) + 0.5 * max(0.0, (v.z - 0.02) / 0.10))
    P.bloody(P.worn(face, 0), lambda v: 0.55 * max(e(v) for e in ears))
    hair(p, face)
    # Nothing is behind the eyes, nor in the throat.
    void = len(face.data.materials)
    face.data.materials.append(P.M("leather.void"))
    for g in face.data.polygons:
        x, y, z = g.center
        inside = abs(x) < 0.016 or g.normal.x * x < 0
        if g.material_index == 0 and inside and abs(x) < 0.034 and 0.010 < y < 0.090 and -0.190 < z < -0.060:
            g.material_index = void
    p.ball("leather.void", 0.056, (0, 0.070, -0.004), 7)
    for s in (-1, 1):
        with p.move((s * 0.074, 0.086, -0.012), (0, s * 90, 0)):
            p.turn("skin.band", [(0.034, -0.004), (0.041, 0.004), (0.040, 0.014), (0.030, 0.018)], 11, smooth=60)
            p.turn("ceramic.cup", [(0.034, 0.014), (0.035, 0.026), (0.028, 0.034), (0.012, 0.036), (0, 0.035)], 11, smooth=40)
        p.tube("steel.dull", [(s * 0.110, 0.066, -0.012), (s * 0.118, 0.070, 0.022), (s * 0.110, 0.086, 0.046), (s * 0.114, 0.104, 0.020), (s * 0.110, 0.106, -0.012)], 0.0024, 3)
    arch = [(math.cos(a) * 0.106, 0.086 + 0.006 * math.sin(3 * a), 0.040 + math.sin(a) * 0.084) for a in [math.pi * i / 11 for i in range(12)]]
    p.strap("skin.band", arch, 0.015, 0.003, up=(0, 1, 0))
    p.strap("skin.band", arch[3:9], 0.027, 0.009, up=(0, 1, 0))
    where = headed()
    for ob in p.parts[first:]:
        ob.data.transform(where)
    return where


def key(p, tip):
    """Morse key on the plank it was screwed to, under his finger."""
    top = tip.z - 0.002
    with p.move((tip.x, tip.y, 0), (0, 0, 7)):
        plank = p.box("oldwood.key", (0.110, 0.235, 0.016), (0.004, 0.060, 0.010), (0, 1.5, 0), b=0.002, segments=1)
        P.sooty(plank, lambda v: 0.4 + 0.6 * noise.noise(v * 14))
        p.box("ceramic.bakelite", (0.062, 0.130, 0.008), (0, 0.055, 0.022), b=0.002, segments=1)
        p.tube("brass.old", [(0, 0.000, top - 0.012), (0, 0.030, top - 0.010), (0, 0.062, 0.044), (0, 0.108, 0.040)], 0.0042, 5)
        for s in (-1, 1):
            p.box("brass.old", (0.005, 0.014, 0.026), (s * 0.014, 0.060, 0.036), b=0.001, segments=1)
            p.turn("brass.old", [(0.0062, 0.024), (0.0062, 0.036), (0.0040, 0.040), (0, 0.041)], 6, (s * 0.021, 0.112, 0), smooth=35)
        p.rod("steel.dull", 0.0026, 0.036, (-0.018, 0.060, 0.045), (0, 90, 0), 5, b=0)
        p.turn("ceramic.black", [(0.0170, top - 0.012), (0.0185, top - 0.006), (0.0150, top - 0.001), (0, top)], 9, smooth=50)
        for y in (0.004, 0.106):
            p.turn("brass.old", [(0.0055, 0.024), (0.0055, 0.034), (0, 0.035)], 6, (0, y, 0), smooth=35)
    x = -HALF
    lamps.cable(p, [(tip.x + 0.010, tip.y + 0.112, 0.030), (tip.x - 0.030, tip.y + 0.190, 0.008), (x - 0.010, -0.170, 0.012), (x - 0.030, -0.040, 0.022), (x - 0.026, 0.090, 0.220), (x - 0.022, 0.010, 0.420), (x - 0.026, 0.060, 0.620), (x + 0.004, 0.090, 0.735)], 0.0042, "rubber.black", 3, 4)


def folds(ob):
    """fn(position): how deep it lies in a fold of this cloth, 0 to 1."""
    me = ob.data
    lean, met = [0.0] * len(me.vertices), [0] * len(me.vertices)
    for e in me.edges:
        a, b = (me.vertices[i] for i in e.vertices)
        way = (b.co - a.co).normalized()
        for v, s in ((a, 1), (b, -1)):
            lean[v.index] += s * way.dot(v.normal)
            met[v.index] += 1
    near = kdtree.KDTree(len(lean))
    for v in me.vertices:
        near.insert(v.co, v.index)
    near.balance()
    deep = [max(0.0, min(1.0, 5 * q / max(1, n))) for q, n in zip(lean, met)]
    return lambda v: deep[near.find(v)[1]]


def faithful(ob, matted, most=30):
    """Thinned cloth keeps the normals of its finest folds. Those that look away
    from their own face turn it black in a torch: bend them back. What is `matted`
    (a material index) takes the light in locks, and never looks up: dust would
    settle there, and turn it grey."""
    me, most = ob.data, math.radians(most)
    normals = [n.vector.copy() for n in me.corner_normals]
    for g in me.polygons:
        for i in g.loop_indices:
            if g.material_index == matted:
                lock = normals[i] + 1.1 * noise.noise_vector(me.vertices[me.loops[i].vertex_index].co * 90)
                lock.z = min(lock.z, 0.4 * lock.xy.length)
                normals[i] = lock.normalized()
                continue
            stray = normals[i].angle(g.normal, 0)
            if stray > most:
                normals[i] = g.normal.slerp(normals[i], most / stray, g.normal)
    me.normals_split_custom_set(normals)
    return ob


def tent():
    """The canvas he had pulled over his shoulders. As linen, it is made of a
    single layer: see operator()."""
    verts, tris = man()[:2]
    body = L.piece("linen.tent", verts, tris, 4000)
    ob = P.grid("linen.tent", 1.50, 1.28, 60, 52)
    start = C.coords(ob).copy()
    x, long = start[:, 0].copy(), start[:, 1] - start[:, 1].min()
    start[:, 1] = long - 0.205
    start[:, 2] = 0.672 + 0.008 * np.sin(x * 21 + 3 * long) + 0.006 * np.sin(long * 27 + 4 * x)
    # Its edge comes down on them first, and stays there.
    bvh, held = C.tree([body]), {}
    for i in np.flatnonzero((long < 0.03) & (abs(x) < 0.25)):
        at = bvh.ray_cast(Vector((x[i], start[i, 1], 2)), Vector((0, 0, -1)))[0]
        held[int(i)] = (at.z if at else 0.30) + 0.010

    def lower(frame, co):
        for i, z in held.items():
            co[i, 2] += (z - co[i, 2]) * min(1.0, frame / 24)
        return co
    C.simulate(ob, [body], 70, start=start, pins=dict.fromkeys(held, 1.0), moves=lower, fabric="canvas", friction=30, gravity=1.6, quality=6)
    C.relax(ob, 1)
    # The legs of the set hold it in.
    P.warp(ob, lambda v: Vector((math.copysign(min(abs(v.x), 0.292 + 0.1 * max(0.0, abs(v.x) - 0.292)), v.x), v.y, v.z)) if v.y > -0.09 else v)
    deep = folds(ob)
    C.skin(ob, 900, 0.004, [body])
    C.scrap([body])
    return P.sooty(ob, lambda v: 0.15 + 0.9 * deep(v) + 0.7 * noise.noise(v * 6) + 0.7 * max(0.0, 1 - v.z / 0.20))


def operator():
    """He went under the set when they came, and took the key with him."""
    p = Prop("balise-operateur")
    random.seed("balise-operateur")
    verts, tris, part, share, _ = man()
    size, main = np.bincount(part), part == 0
    of = lambda *roots: share(*roots)[tris].mean(1)
    skull, hands, boots = of("Head"), of("L Hand", "R Hand"), of("L Foot", "R Foot")
    cloth = p.add(L.piece("shroud.serge", verts, tris[main & (skull < 0.5) & (hands < 0.55) & (boots < 0.55)], 1450, 0.0025))
    # Wet wool hangs in folds.
    P.warp(cloth, lambda v: v + Vector([noise.noise(v * 13 + Vector((9 * i, 0, 0))) for i in range(3)]) * 0.008)
    gear = p.add(P.worn(L.piece("burlap.web", verts, tris[~main & (skull < 0.5) & (size[part] > 180)], 520), 0.15))
    # Most of him is under the canvas.
    cover = p.add(tent())
    bvh = C.tree([cover])
    hidden = lambda c: c.y > 0.05 or (c.y > -0.165 and bvh.ray_cast(c - Vector((0, 0, 0.025)), Vector((0, 0, 1)), 0.30)[0])

    def under(v):
        lid = bvh.ray_cast(Vector((v.x, v.y, 2)), Vector((0, 0, -1)))[0]
        return Vector((v.x, v.y, min(v.z, lid.z - 0.014))) if lid else v
    for ob in (cloth, gear):
        P.warp(ob, under)
        P.keep_faces(ob, [g.index for g in ob.data.polygons if not hidden(g.center)])
    P.sooty(p.add(P.worn(L.piece("mud.boot", verts, tris[main & (boots > 0.3)], 210), 0.1)), lambda v: 0.7)
    p.add(P.worn(L.piece(SKIN, verts, tris[main & (of("L Hand") > 0.3)], 230), 0))
    for side in "LR":
        cuff(p, side)
    where = head(p)
    # The neck, dry as a root, from the collar to the skull.
    collar, nape = joint("Head"), where @ Vector((0, 0.092, -0.070))
    ob = p.tube(SKIN, [collar + (collar - nape) * 0.7, collar, nape], 0.043, 9, scales=[1.15, 0.98, 1.05])
    P.sooty(ob, lambda v: 0.5 + 0.4 * noise.noise(v * 30))
    drip = P.blot(tuple(nape + Vector((0, -0.02, -0.07))), 0.17, 8, 0.8, 9, (1.25, 1, 1.3))
    P.bloody(cover, lambda v: 0.42 * drip(v))
    for ob in (cloth, gear):
        deep = folds(ob)
        P.sooty(ob, lambda v: 0.15 + deep(v) + 0.8 * noise.noise(v * 9) + 0.5 * max(0.0, 1 - v.z / 0.22) + 0.5 * drip(v))
        P.bloody(ob, lambda v: 0.36 * drip(v))
    key(p, fingertip())
    # From the headphones up to their plug.
    cup = where @ Vector((-0.100, 0.080, -0.048))
    lamps.cable(p, [cup, cup + Vector((-0.030, -0.010, -0.070)), cup + Vector((-0.070, 0.030, -0.030)), (-0.196, FRONT - 0.075, 0.650), (-0.176, FRONT - 0.050, 0.760), (-0.172, FRONT - 0.034, 0.785)], 0.0034, "rubber.black", 3, 4)
    ob = W.finished(p, 0.32, True, 0.3)
    slots = [m.name.split(".0")[0] for m in ob.data.materials]
    # The game draws both sides of a shroud too, and it is the more creased.
    ob.data.materials[slots.index("linen.tent")] = P.M("shroud.tent")
    locks, plank = slots.index("steel.hair"), slots.index("oldwood.key")
    layer = ob.data.color_attributes["Col"].data
    for g in ob.data.polygons:
        for i in g.loop_indices:
            r, worn, soot, blood = layer[i].color
            if g.material_index == locks:
                # Soot dulls metal too, and what lies in the shade counts as soot.
                layer[i].color = (1, 0, 0, blood)
            elif g.material_index == plank:
                # No dust under his hand.
                layer[i].color = (min(r, 0.4), worn, soot, blood)
    return faithful(ob, locks)


def hand():
    """The one that keys. Origin at the wrist."""
    p = Prop("balise-main")
    verts, tris, part, share, _ = man()
    ob = L.piece(SKIN, verts, tris[(part == 0) & (share("R Hand")[tris].mean(1) > 0.3)], 330)
    P.sooty(ob, lambda v: 0.25 + 0.6 * noise.noise(v * 30))
    p.add(P.worn(f.place(ob, tuple(-joint("R Hand"))), 0))
    return W.finished(p, 0.10, False, 0.2)


# ------------------------------------------------------------------ what moves
def whip():
    """Three lengths of steel, no longer straight, and the rag he tied there to
    be seen from the air. Origin at its foot."""
    p = Prop("balise-fouet")
    random.seed("fouet")
    p.tube("steel.dull", [(0.0075 * math.cos(math.tau * k / 5), 0.0075 * math.sin(math.tau * k / 5), 0.002 + 0.0042 * k) for k in range(15)], 0.0017, 3)
    line = P.spline([(0, 0, 0), (0.004, 0, 0.20), (0.000, 0.004, 0.62), (-0.022, 0.012, 1.02), (-0.070, 0.020, 1.38)], 3)
    P.sooty(p.tube("steel.lead", line, 0.0042, 5, scales=[1.0 - 0.62 * i / (len(line) - 1) for i in range(len(line))]), lambda v: 0.3)
    for z, x, y in ((0.42, 0.003, 0.002), (0.84, -0.010, 0.008)):
        p.rod("brass.old", 0.0056, 0.034, (x, y, z), sides=6, b=0)
    # Knotted once, both ends hanging.
    p.turn("burlap.rag", [(0.0050, -0.016), (0.0130, -0.008), (0.0120, 0.010), (0.0050, 0.016)], 6, (-0.013, 0.009, 0.890), smooth=70)
    for s, long in ((1, 0.215), (-1, 0.150)):
        rows = []
        for i, w in enumerate((0.010, 0.020, 0.027, 0.031, 0.034, 0.030, 0.020)):
            x, y, z = -0.013 - 0.008 * i - 0.004 * math.sin(i * 1.7 + s), 0.009 - s * (0.010 + 0.006 * math.sin(i * 1.3)), 0.890 - long * i / 6
            rows.append(((x - w * 0.55, y + w * 0.5 * s, z), (x + w * 0.55, y - w * 0.5 * s, z + (0.012 if i == 6 else 0))))
        ob = p.add(W.flat("burlap.rag", [[a[0], a[1], b[1], b[0]] for a, b in zip(rows, rows[1:])], (0.7, -0.7 * s, 0)))
        P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 25))
    return W.finished(p, 0.05, False, 0.25)


def crank():
    """Turns about x, by itself. Origin on its axle."""
    p = Prop("balise-manivelle")
    p.turn("steel.lead", [(0, -0.006), (0.0150, -0.006), (0.0150, 0.014), (0.0090, 0.018), (0, 0.018)], 8, rot=(0, 90, 0), smooth=35)
    p.box("steel.lead", (0.0080, 0.021, 0.136), (0.008, 0, 0.058), b=0.002, segments=1)
    p.rod("steel.dull", 0.0055, 0.095, (0.008, 0, 0.116), (0, 90, 0), 6, b=0)
    p.turn("oldwood.key", [(0.0090, 0.018), (0.0145, 0.026), (0.0165, 0.052), (0.0145, 0.082), (0.0080, 0.092), (0, 0.092)], 8, (0.008, 0, 0.116), (0, 90, 0), 60)
    return W.finished(p, 0.05, False, 0.3)


def receiver():
    """Handset off its hook, at the end of its cord. Origin at the plug."""
    p = Prop("balise-combine")
    random.seed("combine")
    low = -0.285
    p.tube("rubber.black", O.coil((0, 0, 0), (0, 0, low), 10, 0.0125, 0, 5), 0.0032, 3)
    with p.move((0, 0, low - 0.092), (0, 84, 24)):
        path = P.spline([(-0.086, 0, -0.010), (-0.052, 0, 0.012), (0, 0, 0.018), (0.052, 0, 0.012), (0.086, 0, -0.010)], 2)
        n = len(path) - 1
        p.sweep("ceramic.knob", path, P.rrect(0.020, 0.028, 0.008, 1), up=(0, 0, 1), smooth=60, scales=[1.12 - 0.26 * math.sin(math.pi * i / n) for i in range(n + 1)])
        for s in (-1, 1):
            cap = p.turn("ceramic.knob", [(0, 0.018), (0.016, 0.015), (0.026, 0.002), (0.025, -0.014), (0.017, -0.020), (0, -0.016)], 9, (s * 0.088, 0, -0.010), (0, s * 16, 0), 50)
            P.bloody(cap, lambda v: 0.5 * (s < 0))
    return W.finished(p, 0.05, False, 0.2)


def dial():
    """The lit scale: the only warm thing left in the churchyard."""
    p = Prop("balise-cadran")
    random.seed("cadran")
    w, h = 0.166, 0.068
    p.add(W.skin("bulb", -w / 2, w / 2, -h / 2, h / 2, cell=0.2))
    ink = [[(x, -0.0010, z) for x, z in label(0, z, 0.148, 0.0012)] for z in (0.012, -0.013)]
    for z, up in ((0.012, 1), (-0.013, -1)):
        for i in range(21):
            long = 0.0095 if i % 5 == 0 else 0.0050
            ink.append([(x, -0.0010, y) for x, y in label(-0.070 + 0.007 * i, z + up * long / 2, 0.0011, long)])
    # Its corners are burnt: the lamp behind it is a small one.
    for sx in (-1, 1):
        for sz in (-1, 1):
            c = Vector((sx * w / 2, -0.0016, sz * h / 2))
            ink.append([c, *(c - Vector((sx * math.cos(a) * 0.040 * rnd(0.7, 1.2), 0, sz * math.sin(a) * 0.022 * rnd(0.7, 1.2))) for a in [math.pi / 2 * i / 4 for i in range(5)])])
    P.sooty(p.add(W.flat("paper.print", ink)), lambda v: 1.0)
    # The frequency nobody else was on.
    p.add(W.flat("paper.alarm", [[(x, -0.0022, z) for x, z in label(0.0325, 0, 0.0024, 0.058)]]))
    return W.finished(p, 0.02, False, 0)


def mirror():
    """Half a cylinder of bright steel behind the bulb. It looks to -y; when
    somebody has answered, it turns. Origin at the foot of the bulb."""
    p = Prop("balise-miroir")
    path = [(0.047 * math.cos(a), 0.047 * math.sin(a), 0) for a in [math.radians(8 + 164 * i / 7) for i in range(8)]]
    p.sweep("steel.dull", path, [(0.006, -0.0012), (0.092, -0.0012), (0.092, 0.0012), (0.006, 0.0012)], up=(0, 0, 1), smooth=60)
    return W.finished(p, 0.05, False, 0.2)


PROPS = {
    "balise": balise,
    "balise-operateur": operator,
    "balise-main": hand,
    "balise-fouet": whip,
    "balise-manivelle": crank,
    "balise-combine": receiver,
    "balise-cadran": dial,
    "balise-miroir": mirror,
    "balise-aiguille": lambda: W.needle("balise-aiguille", 0.050),
}
